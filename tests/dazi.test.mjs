// 打字练习的逻辑（js/dazi-core.js）：文字变成要按的键、分小节、注音、成绩、保存
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), require = createRequire(import.meta.url);
const DZ = require('../js/dazi-core.js'), PP = require('../vendor/pinyin-pro.min.js');
const json = f => JSON.parse(readFileSync(join(root, f), 'utf8'));
const DATA = { guina: json('data/english-3a-guina.json'), juzi: json('data/english-3a-juzi.json'), yuwen: json('data/yuwen-g3-shang-ciyu.json') };
const B = DZ.builtin(DATA), ALL = B.en.flatMap(u => u.arts).concat(B.zh);
const keys = words => DZ.keyString(DZ.zhWords(words));
const segment = t => [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(t)].map(x => x.segment);
const note = t => DZ.annotate(t, { pinyin: PP.pinyin, segment });
// 第 n 个「c」注成了什么
const read = (t, c) => { const py = note(t).split('|').flatMap(w => w.split(' ')), hz = [...t].filter(DZ.isHan); return hz.map((x, i) => (x === c ? py[i] : '')).filter(Boolean); };

test('拼音变成要按的键：去掉声调，ü 按 V，词和词之间一个空格，结尾没有空格', () => {
  assert.equal(keys([['山坡', 'shān pō']]), 'shanpo');
  assert.equal(keys([['旅行', 'lǚ xíng']]), 'lvxing');
  assert.equal(keys([['翠绿', 'cuì lǜ']]), 'cuilv');
  assert.equal(keys([['山坡', 'shān pō'], ['热闹', 'rè nao'], ['女儿', 'nǚ ér']]), 'shanpo renao nver');
});

test('拼音照样带声调显示，一个字母一格', () => {
  assert.deepEqual(DZ.splitPinyin('lǜ').map(c => c.show + c.key), ['ll', 'ǜv']);
  assert.deepEqual(DZ.splitPinyin('ɡuɑ̄').map(c => c.key), ['g', 'u', 'a']);   // 有的字体、网页用的是另一种 a、g
});

test('语文 20 组 250 个词：字数和音节数一致，每个字母键盘上都有，拼音就是文件里的', () => {
  assert.equal(B.zh.length, 20);
  let n = 0;
  for (const l of DATA.yuwen.lessons) for (const [w, py] of l.words) {
    n++; assert.equal([...w].length, py.split(' ').length, w);
    const k = keys([[w, py]]); assert.match(k, /^[a-z]+$/, w + ' ' + k); for (const c of k) assert.ok(c in DZ.FINGER, w);
  }
  assert.equal(n, 250);
  const first = B.zh[0]; assert.equal(first.name, '第 1 课');
  assert.deepEqual(first.secs[0].blocks[0].units.map(u => [u.bot, u.top.map(c => c.show).join('')]), [['山', 'shān'], ['坡', 'pō']]);
});

test('英文：每个单元三项（词组、句型、范文），跟着数据走；省略号去掉；全都打得出来', () => {
  assert.deepEqual(B.en.map(u => u.u), DATA.guina.units.map(u => u.u));
  for (const u of B.en) assert.deepEqual(u.arts.map(a => a.name), ['词组', '句型', '范文']);
  const more = { ...DATA, guina: { units: [...DATA.guina.units, { u: 10, words: [], phrases: [{ w: 'hot dog', m: '热狗' }] }] }, juzi: { units: [...DATA.juzi.units, { u: 10, name: 'Food', sents: [{ en: 'I like it.', zh: '我喜欢。' }] }] } };
  assert.deepEqual(DZ.builtin(more).en.at(-1).arts.map(a => a.id), ['en-10-p', 'en-10-s']);   // 没有范文就不出现
  const p1 = DZ.keyString(B.en[0].arts[0].secs.flatMap(s => s.blocks)); assert.match(p1, /want to time for study/);
  for (const a of B.en.flatMap(u => u.arts)) for (const s of a.secs) for (const c of DZ.cellsOf(s.blocks)) assert.ok(c.key, a.id + ' 有打不出来的 ' + c.show);
});

test('编号不重复，每一节都不超长（中文 60 字、英文 200 个字母），每一节都有字可打', () => {
  assert.equal(new Set(ALL.map(a => a.id)).size, ALL.length);
  for (const a of ALL) { assert.ok(a.secs.length, a.id); for (const s of a.secs) { assert.ok(s.n > 0 && s.n <= (a.lang === 'zh' ? 60 : 200), a.id + ' ' + s.n); assert.ok(!/^ | $| {2}/.test(DZ.keyString(s.blocks)), a.id); } }
});

test('英文按键：标点要打，键盘上没有的跳过；大写和 ? ! 记着要按 Shift', () => {
  const c = DZ.cellsOf(DZ.enPieces(["What's café 好?"]));
  assert.equal(c.filter(x => x.key).map(x => x.key).join(''), "what's caf /");
  assert.deepEqual(c.filter(x => !x.key && x.show !== ' ').map(x => x.show), ['é', '好']);
  assert.deepEqual(DZ.enCell('W'), { show: 'W', key: 'w', shift: true });
  assert.deepEqual(DZ.enCell('?'), { show: '?', key: '/', shift: true });
  assert.deepEqual(DZ.enCell(';'), { show: ';', key: ';', shift: false });
});

test('整个词都打不了（表情）：前后不用多按一次空格，结尾也不用', () => {
  assert.equal(DZ.keyString(DZ.enPieces(['I 😀 am 😀'])), 'i am');
  assert.equal(DZ.keyString(DZ.enPieces(['😀 I am'])), 'i am');
});

test('每句另起一行，中文意思跟着第一行', () => {
  const b = DZ.enPieces([{ en: 'I am.', zh: '我是。' }, { en: 'You are.', zh: '' }]);
  assert.deepEqual(b.map(x => [x.br, x.trans]), [[true, '我是。'], [false, ''], [true, ''], [false, '']]);
});

test('中文标点只显示、不用打；开头的引号跟着后面的词；换段另起一行', () => {
  const b = DZ.zhBlocks(DZ.tokens('他说：“好！”\n　　我笑了。', 'tā|shuō|hǎo|wǒ|xiào le'));
  assert.equal(DZ.keyString(b), 'ta shuo hao wo xiaole');
  assert.equal(b.map(x => x.units.map(u => u.bot).join('')).join('|'), '他|说：|“好！”|我|笑了。');
  assert.equal(b[3].br, true); assert.equal(b[1].br, false);
});

test('中文里的数字和字母要打', () => {
  const t = 'A4纸，2026年'; assert.equal(DZ.keyString(DZ.zhBlocks(DZ.tokens(t, note(t)))), 'a4 zhi 2026 nian');
});

test('地：慢慢地走 → de，大地上 → dì；例外的词照原来的读', () => {
  assert.deepEqual(read('他慢慢地走在大地上', '地'), ['de', 'dì']);
  assert.deepEqual(read('他高兴地说', '地'), ['de']);
  assert.deepEqual(read('他得意地笑了', '地'), ['de']);
  // 分词器把「地」和后面的字连在一起（高高兴兴/地上/学），叠着的词后面照样读 de
  for (const t of ['她高高兴兴地上学去', '风呼呼地吹', '花瓣大片大片地飘下来', '圆满地完成了任务']) assert.deepEqual(read(t, '地'), ['de'], t);
  for (const t of ['小草从地里钻出来', '落叶铺满了一地', '满地都是落叶', '这里是我们的目的地', '这是革命根据地', '他在这块地里种菜', '他坐在地上']) assert.deepEqual(read(t, '地'), ['dì'], t);
});

test('得：玩得高兴 → de，你得早点 → děi，得到 → dé；例外的词照原来的读', () => {
  assert.deepEqual(read('我们玩得很高兴，你得早点回家', '得'), ['de', 'děi']);
  assert.deepEqual(read('他得到了一本书，觉得很开心', '得'), ['dé', 'de']);
  assert.deepEqual(read('他获得了奖状', '得'), ['dé']);
  for (const t of ['他得意地笑了', '这样的机会很难得', '她得奖了', '值得我们学习']) assert.deepEqual(read(t, '得'), ['dé'], t);
  for (const t of ['我看得出来', '这件事他做得到', '我觉得意外', '他记得了']) assert.deepEqual(read(t, '得'), ['de'], t);
});

test('一只是 yī zhī（不变调），按词连写', () => {
  assert.equal(note('一只小鸟').replace(/\|/g, ' '), 'yī zhī xiǎo niǎo');
  assert.ok(note('我们高兴').split('|').includes('wǒ men'));
});

test('文字和拼音对得上才能用：少一个音节、多一个音节都不行', () => {
  assert.deepEqual(DZ.tokens('山坡，好', 'shān pō|hǎo').map(t => t.w), ['山坡', '，', '好']);
  assert.equal(DZ.tokens('山坡好', 'shān pō'), null);
  assert.equal(DZ.tokens('山坡', 'shān pō|hǎo'), null);
  assert.equal(DZ.tokens('山，坡', 'shān pō'), null);   // 一个词中间不能隔着标点
  const t = '山坡，好'; assert.equal(DZ.pinyinOf(DZ.tokens(t, 'shān pō|hǎo')), 'shān pō|hǎo');
});

const ZH = '春天来了，小草从地里钻出来，嫩嫩的，绿绿的。园子里，田野里，瞧去，一大片一大片满是的！坐着，躺着，打两个滚，踢几脚球，赛几趟跑，捉几回迷藏。你喜欢吗？“喜欢！”他说。……\n\n小鸟在树上唱歌。';
const LONG = '我们一起走在长长的小路上看见了很多很多漂亮的花和草还有蝴蝶在飞来飞去'.repeat(4);
test('中文分小节：不超过 60 字，在句号、问号、感叹号处切，拼回去一模一样', () => {
  for (const t of [ZH, ZH.repeat(5), LONG, LONG + '，' + LONG + '。', '。。。你好', '好'.repeat(3000), 'a'.repeat(500) + '好']) {
    const secs = DZ.splitZh(DZ.tokens(t, note(t)), 60);
    assert.equal(secs.flat().map(x => x.w).join(''), t);
    for (const s of secs) { const n = DZ.countZh(s.map(x => x.w).join('')); assert.ok(n > 0 && n <= 60, n + ' ' + t.slice(0, 10)); }
  }
  for (const s of DZ.splitZh(DZ.tokens(ZH.repeat(5), note(ZH.repeat(5))), 60)) assert.match(s.map(x => x.w).join('').trim(), /[。！？…”]$/);
  // 一句话就超长：在逗号处切
  const half = LONG.slice(0, 50), t2 = half + '，' + half + '。', two = DZ.splitZh(DZ.tokens(t2, note(t2)), 60);
  assert.deepEqual(two.map(s => s.map(x => x.w).join('')), [half + '，', half + '。']);
});

const EN = "My name is Tom. I'm nine years old! Do you like No.1 School? \"Yes, I do.\" It costs 3.5 yuan.\nWe go there every day, and we play.  Good.";
test('英文分小节：不超过 200 个字母，拼回去一模一样；No.1、3.5 中间不切', () => {
  for (const t of [EN, EN.repeat(9), 'word '.repeat(300), 'word, '.repeat(300), 'a'.repeat(900), '... hi']) {
    const secs = DZ.splitEn(t, 200);
    assert.equal(secs.flat().join(''), t);
    for (const s of secs) { const n = DZ.countEn(s.join('')); assert.ok(n > 0 && n <= 200, n + ' ' + t.slice(0, 10)); }
  }
  const lines = DZ.splitEn(EN, 200)[0].map(s => s.trim());
  assert.deepEqual(lines, ['My name is Tom.', "I'm nine years old!", 'Do you like No.1 School?', '"Yes, I do."', 'It costs 3.5 yuan.', 'We go there every day, and we play.', 'Good.']);
});

test('很长的一串字母拆成几段显示，中间不多出空格', () => {
  const b = DZ.enPieces(['a'.repeat(50) + ' b']); assert.equal(DZ.keyString(b), 'a'.repeat(50) + ' b'); assert.ok(b[0].units.length > 1);
});

test('英文收拾一下：弯引号、长破折号、中文标点换成键盘上有的', () => {
  assert.equal(DZ.normEn('“It’s — ok…” – yes，好 '), "\"It's - ok...\" - yes,好");
  assert.equal(DZ.normEn('a\r\nb\u00a0c\t d\n\n\ne'), 'a\nb c d\ne');
});

test('自动认中文还是英文', () => {
  assert.equal(DZ.detect('春天来了。'), 'zh'); assert.equal(DZ.detect('Spring is here.'), 'en');
  assert.equal(DZ.detect('I like 饺子 very much.'), 'en'); assert.equal(DZ.detect('我有一只猫叫 Tom。'), 'zh');
});

test('自己输入读音：带声调符号、数字声调都行，乱写的不收', () => {
  for (const [a, b] of [['zhòng', 'zhòng'], ['zhong4', 'zhòng'], ['lv4', 'lǜ'], ['lü3', 'lǚ'], ['de', 'de'], ['de5', 'de'], ['LIAO3', 'liǎo'], ['gui4', 'guì'], ['liu2', 'liú']]) assert.equal(DZ.toPinyin(a), b.normalize('NFC'), a);
  for (const a of ['', '4', 'zh ong', '<b>', 'zhong6', 'abcdefgh', '重', 'bcd']) assert.equal(DZ.toPinyin(a), '', a);
});

test('标准指法：每个键都分给了一根手指；按键认位置，不看输入法', () => {
  for (const k of "abcdefghijklmnopqrstuvwxyz0123456789-=;',./ ") assert.ok(DZ.FINGER[k] >= 0, k);
  assert.deepEqual(['a', 's', 'd', 'f', 'j', 'k', 'l', ';', ' ', 'v', 'b', 'y', 'p'].map(k => DZ.FINGER[k]), [0, 1, 2, 3, 6, 7, 8, 9, 5, 3, 3, 6, 9]);
  assert.equal(DZ.keyOf({ code: 'KeyQ', key: 'Process' }), 'q'); assert.equal(DZ.keyOf({ code: 'KeyQ', key: 'ㄆ' }), 'q');
  assert.equal(DZ.keyOf({ code: 'Digit4', key: '$' }), '4'); assert.equal(DZ.keyOf({ code: 'Space', key: ' ' }), ' ');
  assert.equal(DZ.keyOf({ code: '', key: 'A' }), 'a'); for (const c of ['ShiftLeft', 'Enter', 'Tab', 'F5']) assert.equal(DZ.keyOf({ code: c, key: c }), null);
});

test('成绩：第一次就按对才算；星星只看准确率，不看速度', () => {
  const r = (total, wrong, ms) => DZ.result({ total, wrong, ms, n: 60, miss: { a: 3, ' ': 1, b: 2, c: 1 } });
  assert.deepEqual([r(100, 0, 6e4).stars, r(100, 5, 6e4).stars, r(100, 6, 6e4).stars, r(100, 15, 6e4).stars, r(100, 16, 6e4).stars, r(100, 100, 6e4).stars], [3, 3, 2, 2, 1, 1]);
  assert.equal(r(100, 5, 6e6).stars, 3);
  assert.equal(r(1000, 1, 6e4).acc, 99);   // 错过一个就不显示 100%
  assert.equal(r(1000, 51, 6e4).acc, 94); assert.equal(r(1000, 51, 6e4).stars, 2);   // 显示 94% 就是 2 颗，不会写着 95% 却少一颗
  assert.equal(r(100, 0, 12e4).speed, 30); assert.deepEqual(r(100, 0, 6e4).hard, ['a', 'b', ' ']);
});

/* ---------- 保存 ---------- */
function mem(o = {}) { const m = { ...o }; return { m, getItem: k => (k in m ? m[k] : null), setItem(k, v) { if (this.full) throw new Error('QuotaExceeded'); m[k] = String(v); }, removeItem: k => { delete m[k]; } }; }
const good = { v: 1, settings: { sfx: false, shift: true }, seq: 3, arts: [{ id: 'my-2', title: 'T', lang: 'en', text: 'Hi.', source: 'paste', at: '2026-12-23' }], best: { 'zh-1': { 0: { a: 97, s: 3 } } } };

test('存的数据坏了：不覆盖原来的，说存不了；没有存过是正常的', () => {
  for (const bad of ['坏的', '5', '[]', '{}', JSON.stringify({ ...good, v: 2 }), JSON.stringify({ ...good, arts: null }), JSON.stringify({ ...good, best: [] }), JSON.stringify({ ...good, arts: [{ id: 'my-1' }] })]) {
    const s = mem({ 'dazi-v1': bad }), db = DZ.open(s);
    assert.equal(db.ok(), false, bad.slice(0, 40)); db.setBest('zh-1', 0, { acc: 90, stars: 2 }); db.addArticle({ title: 'a', lang: 'en', text: 'Hi.' });
    assert.equal(s.m['dazi-v1'], bad);
  }
  assert.equal(DZ.open(mem()).ok(), true);
  const s = mem({ 'dazi-v1': JSON.stringify(good) }), db = DZ.open(s); assert.equal(db.ok(), true); assert.deepEqual(db.st, good);
});

test('最好成绩：只留最高的一次', () => {
  const s = mem(), db = DZ.open(s);
  db.setBest('zh-1', 0, { acc: 96, stars: 3 }); db.setBest('zh-1', 0, { acc: 80, stars: 1 }); db.setBest('zh-1', 1, { acc: 88, stars: 2 });
  assert.deepEqual(JSON.parse(s.m['dazi-v1']).best, { 'zh-1': { 0: { a: 96, s: 3 }, 1: { a: 88, s: 2 } } });
});

test('打到一半：每篇各记各的，另一篇不影响；文章改过、对不上就从这一节开头来', () => {
  const s = mem(), db = DZ.open(s), art = B.zh[0], other = B.zh[1];
  db.setRun(art, 0, { pos: 7, wrong: [2], miss: { a: 1 }, ms: 900 }); db.setRun(other, 0, { pos: 3, wrong: [], miss: {}, ms: 5 });
  assert.deepEqual(DZ.open(s).run(art), { sec: 0, pos: 7, wrong: [2], miss: { a: 1 }, ms: 900 });
  db.clearRun(other.id); assert.equal(DZ.open(s).run(other), null); assert.equal(DZ.open(s).run(art).pos, 7);
  assert.equal(DZ.open(s).run({ ...art, secs: other.secs }), null);
  s.m['dazi-v1-run'] = '坏的'; assert.equal(DZ.open(s).run(art), null); assert.equal(DZ.open(s).ok(), true);
  for (const r of [{ sec: 9 }, { sec: '0' }, { pos: -1 }, { pos: 1e9 }, { wrong: 5 }, { miss: null }, { ms: 'x' }]) { s.m['dazi-v1-run'] = JSON.stringify({ v: 1, runs: { [art.id]: { sec: 0, pos: 7, wrong: [], miss: {}, ms: 1, sig: DZ.sigOf(art.secs[0]), ...r } } }); assert.equal(DZ.open(s).run(art), null, JSON.stringify(r)); }
});

test('加文章：英文、中文都走 addArticle；存下来的能变成能打的文章', () => {
  const s = mem(), db = DZ.open(s);
  const a = db.addArticle({ title: ' 我的 ', lang: 'en', text: '“Hi — Tom”', source: 'paste' }); assert.equal(a.ok, true);
  const b = db.addArticle({ title: '春天', lang: 'zh', text: '山坡，好。', pinyin: 'shān pō|hǎo' }); assert.equal(b.ok, true);
  const again = DZ.open(s), [x, y] = again.st.arts; assert.notEqual(x.id, y.id); assert.equal(x.title, '我的'); assert.equal(x.text, '"Hi - Tom"');
  assert.equal(DZ.keyString(DZ.article(x).secs[0].blocks), "'hi - tom'"); assert.equal(DZ.keyString(DZ.article(y).secs[0].blocks), 'shanpo hao');
  assert.equal(y.pinyin, 'shān pō|hǎo');
});

test('加文章：没名字、没字、太长、满 50 篇、拼音对不上、存不下，都不收，说清楚为什么', () => {
  const s = mem(), db = DZ.open(s), no = (o, re) => { const r = db.addArticle({ title: 'a', lang: 'en', text: 'Hi.', ...o }); assert.equal(r.ok, false); assert.match(r.why, re); assert.equal(db.st.arts.length, 0); };
  no({ title: ' ' }, /名字/); no({ text: ' \n' }, /文字/); no({ text: '😀😀' }, /能打/); no({ text: 'a'.repeat(3001) }, /3000/); no({ lang: 'zh', text: '山坡', pinyin: '' }, /拼音/); no({ lang: 'fr' }, /中文/);
  no({ lang: 'zh', text: '山坡', pinyin: 'shān <b>' }, /拼音/);
  s.full = true; no({}, /存不下/); s.full = false;
  for (let i = 0; i < 50; i++) assert.equal(db.addArticle({ title: 'a', lang: 'en', text: 'Hi.' }).ok, true);
  const r = db.addArticle({ title: 'a', lang: 'en', text: 'Hi.' }); assert.equal(r.ok, false); assert.match(r.why, /50/); assert.equal(db.st.arts.length, 50);
});

test('改名、重新校对、删除：删了成绩和打到一半的一起清；编号不再给别的文章用', () => {
  const s = mem(), db = DZ.open(s), { id } = db.addArticle({ title: 'a', lang: 'zh', text: '地', pinyin: 'dì' });
  assert.equal(db.rename(id, ' b ').ok, true); assert.equal(db.rename(id, '').ok, false); assert.equal(db.setPinyin(id, 'de').ok, true); assert.equal(db.setPinyin(id, 'de|de').ok, false);
  const a = DZ.open(s).st.arts[0]; assert.deepEqual([a.title, a.pinyin], ['b', 'de']);
  db.setBest(id, 0, { acc: 90, stars: 2 }); db.setRun(DZ.article(a), 0, { pos: 1, wrong: [], miss: {}, ms: 1 }); db.removeArticle(id);
  const o = JSON.parse(s.m['dazi-v1']); assert.deepEqual([o.arts, o.best], [[], {}]); assert.deepEqual(JSON.parse(s.m['dazi-v1-run']).runs, {});
  assert.notEqual(db.addArticle({ title: 'c', lang: 'en', text: 'Hi.' }).id, id);
});

test('50 篇 3000 字的中文文章，存得下（Safari 一个网站大约 5 MB）', () => {
  const s = mem(), db = DZ.open(s), text = LONG.repeat(30).slice(0, 3000), pinyin = note(text);
  for (let i = 0; i < 50; i++) assert.equal(db.addArticle({ title: '长文' + i, lang: 'zh', text, pinyin }).ok, true);
  assert.ok(s.m['dazi-v1'].length * 2 < 3e6, s.m['dazi-v1'].length * 2 + ' 字节');
});

test('注音工具常注错的多音字，校对时都要标黄（家长一眼看得到）', () => {
  // 句子里要看的字、正确的读音。注错了没关系，但一定要标黄
  const S = [['钻出来', '钻', 'zuān'], ['扎辫子', '扎', 'zā'], ['撒了一地种子', '撒', 'sǎ'], ['弯弯曲曲的小路', '曲', 'qū'], ['露出笑脸', '露', 'lòu'], ['缝衣服', '缝', 'féng'], ['铺满落叶', '铺', 'pū'],
    ['盛饭', '盛', 'chéng'], ['果实累累', '累', 'léi'], ['旋风', '旋', 'xuàn'], ['切菜', '切', 'qiē'], ['夹着', '夹', 'jiā'], ['湖泊', '泊', 'pō'], ['系鞋带', '系', 'jì']];
  assert.deepEqual(S.filter(([t, c, py]) => read(t, c).some(x => x !== py) && !DZ.POLY.includes(c)).map(([t]) => t), []);
  // 点开这个字，正确的读音就在里面，不用自己打
  assert.deepEqual(S.filter(([, c, py]) => !PP.pinyin(c, { multiple: true, type: 'array' }).includes(py)).map(([t]) => t), []);
  assert.equal(new Set(DZ.POLY).size, [...DZ.POLY].length, '名单里没有重复的字');
});

/* ---------- 收集箱「加课文」：和「我的文章」是同一份；点词去听写、拆句子 ---------- */
const QIU = { text: '秋天的雨，清凉温柔。\n我们荡秋千。', pinyin: 'qiū tiān|de|yǔ|qīng liáng|wēn róu|wǒ men|dàng|qiū qiān' };
const at = (toks, w) => toks.findIndex(t => t.w === w);

test('点词去听写：点一个就是一个词，拼音用校对过的；标点、没点的不算；同一个词只留一次', () => {
  const t = DZ.tokens(QIU.text, QIU.pinyin), on = new Set(['秋天', '清凉', '温柔', '秋千'].map(w => at(t, w)));
  assert.deepEqual(DZ.pickedWords(t, on, new Set()), [['秋天', 'qiū tiān'], ['清凉', 'qīng liáng'], ['温柔', 'wēn róu'], ['秋千', 'qiū qiān']], '挨着的「清凉」「温柔」是两个词');
  on.add(at(t, '，')); assert.equal(DZ.pickedWords(t, on, new Set()).length, 4, '标点点不上');
  const two = DZ.tokens('雨，雨', 'yǔ|yǔ'); assert.deepEqual(DZ.pickedWords(two, new Set([0, 2]), new Set()), [['雨', 'yǔ']]);
  assert.deepEqual(DZ.pickedWords(t, new Set(), new Set()), []);
});

test('点词去听写：分词分碎了的，两个都点上再连起来就是一个词；中间隔着标点、没点的连不上；最长 8 个字', () => {
  const t = DZ.tokens(QIU.text, QIU.pinyin), dang = at(t, '荡'), qian = at(t, '秋千');
  assert.deepEqual(DZ.pickedWords(t, new Set([dang, qian]), new Set()), [['荡', 'dàng'], ['秋千', 'qiū qiān']]);
  assert.deepEqual(DZ.pickedWords(t, new Set([dang, qian]), new Set([qian])), [['荡秋千', 'dàng qiū qiān']]);
  assert.deepEqual(DZ.runs(t, new Set([dang, qian]), new Set([qian])).map(r => [r.from, r.to]), [[dang, qian]]);
  assert.deepEqual(DZ.pickedWords(t, new Set([qian]), new Set([qian])), [['秋千', 'qiū qiān']], '前一个没点，连不上');
  const yu = at(t, '雨'), liang = at(t, '清凉'); assert.equal(DZ.pickedWords(t, new Set([yu, liang]), new Set([liang])).length, 2, '隔着逗号');
  const long = DZ.tokens('一二三四五六七八九十', 'yī èr|sān sì|wǔ liù|qī bā|jiǔ shí'), all = new Set([0, 1, 2, 3, 4]);
  assert.deepEqual(DZ.pickedWords(long, all, new Set([1, 2, 3, 4])).map(x => x[0]), ['一二三四五六七八', '九十']);
});

test('点词去听写：再打开时，以前选的标回课文上；课文里标不出来的也留着，不会悄悄丢掉', () => {
  const t = DZ.tokens(QIU.text, QIU.pinyin), words = [['秋天', 'qiū tiān'], ['荡秋千', 'dàng qiū qiān'], ['温柔', 'wēn róu'], ['没有', 'méi yǒu']];
  const s = DZ.pickState(t, words);
  assert.deepEqual([...s.on].sort((a, b) => a - b), [at(t, '秋天'), at(t, '温柔'), at(t, '荡'), at(t, '秋千')].sort((a, b) => a - b));
  assert.deepEqual([...s.join], [at(t, '秋千')]); assert.deepEqual(s.lost, [['没有', 'méi yǒu']]);
  assert.deepEqual(DZ.pickedWords(t, s.on, s.join, s.lost), [['秋天', 'qiū tiān'], ['温柔', 'wēn róu'], ['荡秋千', 'dàng qiū qiān'], ['没有', 'méi yǒu']]);
  assert.deepEqual(DZ.pickState(t, undefined), { on: new Set(), join: new Set(), lost: [] });
});

test('存要听写的词：只收汉字和对得上的拼音，最多 60 个；存在这一篇上，课文和拼音不动', () => {
  const s = mem(), db = DZ.open(s), { id } = db.addArticle({ title: '秋', lang: 'zh', ...QIU, source: 'shouji' }), en = db.addArticle({ title: 'E', lang: 'en', text: 'Hi.' }).id;
  const r = db.setWords(id, [['秋天', 'qiū tiān'], ['秋天', 'qiū tiān'], ['温柔', ' wēn  róu '], ['<b>', 'x'], ['雨', 'yǔ yǔ'], ['雨', ''], ['abc', 'a b c'], '雨', null, ['清凉', 'qīng liáng', '多的']]);
  assert.deepEqual(r, { ok: true, id, n: 3 });
  const a = JSON.parse(s.m['dazi-v1']).arts[0]; assert.deepEqual(a.words, [['秋天', 'qiū tiān'], ['温柔', 'wēn róu'], ['清凉', 'qīng liáng']]); assert.equal(a.text, QIU.text); assert.equal(a.pinyin, QIU.pinyin); assert.equal(a.source, 'shouji');
  assert.equal(db.setWords(en, [['雨', 'yǔ']]).ok, false, '英文课文没有听写的词'); assert.equal(db.setWords('my-99', []).ok, false);
  const many = Array.from({ length: 61 }, (_, i) => [String.fromCodePoint(0x4e00 + i), 'yī']); assert.match(db.setWords(id, many).why, /最多选 60 个词/); assert.equal(db.st.arts[0].words.length, 3, '没收的不改原来的');
  assert.deepEqual(db.setWords(id, []), { ok: true, id, n: 0 }); assert.deepEqual(JSON.parse(s.m['dazi-v1']).arts[0].words, []);
  assert.ok(DZ.valid(JSON.parse(s.m['dazi-v1'])), '多了 words 这一项，打字练习照样读得出来'); assert.ok(DZ.article(DZ.open(s).st.arts[0]));
});

test('重新校对拼音：选好的词跟着改；课文里还有这个读音的那一处就不动', () => {
  const s = mem(), db = DZ.open(s), { id } = db.addArticle({ title: '长', lang: 'zh', text: '长大，很长', pinyin: 'cháng dà|hěn|cháng' });
  db.setWords(id, [['长大', 'cháng dà'], ['长', 'cháng']]);
  assert.equal(db.setPinyin(id, 'zhǎng dà|hěn|cháng').ok, true);
  assert.deepEqual(DZ.open(s).st.arts[0].words, [['长大', 'zhǎng dà'], ['长', 'cháng']]);
  assert.deepEqual(DZ.repin('长大', 'zhǎng dà', [['没有', 'méi yǒu']]), [['没有', 'méi yǒu']], '课文里没有的词不动');
});

test('存拆好的句子：只收有英文的，中文意思可以不填、最多 100 个字；最多 80 句；中文课文没有句子', () => {
  const s = mem(), db = DZ.open(s), { id } = db.addArticle({ title: 'My Day', lang: 'en', text: 'I get up. I go to school.' }), zh = db.addArticle({ title: '秋', lang: 'zh', ...QIU }).id;
  assert.deepEqual(db.setSents(id, [{ en: ' I get up. ', zh: ' 我 起床。 ' }, { en: 'I go to school.' }, { en: '' }, { zh: '没有英文' }, null, 'x', { en: 'x'.repeat(161) }, { en: 'Hi.', zh: '好'.repeat(120) }]), { ok: true, id, n: 3 });
  const a = JSON.parse(s.m['dazi-v1']).arts[0]; assert.deepEqual(a.sents.slice(0, 2), [{ en: 'I get up.', zh: '我 起床。' }, { en: 'I go to school.', zh: '' }]); assert.equal([...a.sents[2].zh].length, 100);
  assert.equal(db.setSents(id, Array.from({ length: 90 }, (_, i) => ({ en: 'Line ' + i + '.' }))).n, 80);
  assert.equal(db.setSents(zh, [{ en: 'Hi.' }]).ok, false); assert.equal(db.setSents('my-9', []).ok, false);
  assert.ok(DZ.valid(JSON.parse(s.m['dazi-v1']))); assert.equal(db.setSents(id, []).n, 0);
});

test('两个页面改同一份：打字练习、收集箱同时开着，后改的不会把先改的盖掉', () => {
  const s = mem(), dazi = DZ.open(s), shouji = DZ.open(s);
  const a = shouji.addArticle({ title: 'A', lang: 'en', text: 'Hi.' }).id;       // 收集箱加了一篇
  assert.equal(dazi.setBest('zh-1', 0, { acc: 90, stars: 2 }), true);              // 打字页这时候记成绩
  let o = JSON.parse(s.m['dazi-v1']); assert.deepEqual(o.arts.map(x => x.id), [a]); assert.equal(o.best['zh-1'][0].a, 90);
  const b = dazi.addArticle({ title: 'B', lang: 'en', text: 'Yo.' }).id; assert.notEqual(a, b, '编号不撞');
  assert.equal(shouji.setSents(a, [{ en: 'Hi.' }]).ok, true); dazi.setOpt('shift', true); shouji.rename(b, 'B2');
  o = JSON.parse(s.m['dazi-v1']); assert.deepEqual(o.arts.map(x => [x.id, x.title]), [[a, 'A'], [b, 'B2']]); assert.equal(o.arts[0].sents.length, 1); assert.equal(o.settings.shift, true); assert.equal(o.best['zh-1'][0].a, 90);
  assert.equal(dazi.sync(), true, '别人改过：读进来'); assert.equal(dazi.sync(), false, '没变就不用重画');
  shouji.removeArticle(a); assert.equal(dazi.setWords(a, []).ok, false, '那边删了，这边不会又写回去'); assert.deepEqual(JSON.parse(s.m['dazi-v1']).arts.map(x => x.id), [b]);
  // 那一份在别处被写坏了：这边马上停手，不盖
  s.m['dazi-v1'] = '坏的'; assert.equal(dazi.setBest('zh-1', 1, { acc: 99, stars: 3 }), false); assert.equal(dazi.ok(), false); assert.equal(s.m['dazi-v1'], '坏的');
  // 首页导入了备份（整份换掉）：读进来，接着用
  s.m['dazi-v1'] = JSON.stringify(good); assert.equal(dazi.sync(), true); assert.equal(dazi.ok(), true); assert.deepEqual(dazi.st.arts.map(x => x.id), ['my-2']);
});

test('收集箱和打字练习用的是同一份、同一套校对拼音：不另存、不另写', () => {
  const page = f => readFileSync(join(root, f), 'utf8'), sj = page('shouji.html'), dz = page('dazi.html'), kw = page('js/kewen.js');
  for (const h of [sj, dz]) { assert.match(h, /<script src="js\/kewen\.js(\?v=[0-9a-f]+)?"><\/script>/); assert.match(h, /KEWEN\.proofHtml\(W\)/); assert.match(h, /KEWEN\.annotate\(/); assert.match(h, /KEWEN\.pinyinOf\(W, toast\)/); assert.match(h, /KEWEN\.delMsg\(/); }
  for (const h of [sj, dz]) assert.doesNotMatch(h, /pinyin-pro|Intl\.Segmenter|DZ\.annotate\(/, '注音只在 js/kewen.js 里');
  assert.match(kw, /vendor\/pinyin-pro\.min\.js/); assert.match(kw, /DZ\.annotate\(/);
  assert.match(sj, /DZ\.open\(/); assert.match(sj, /db\.addArticle\(/);
  // 课文只在 dazi-v1 里：收集箱页面自己不往别的地方存课文，也不把课文交到网上
  const keys = [...sj.matchAll(/setItem\(['"]([^'"]+)['"]/g)].map(m => m[1]); assert.deepEqual(keys, []);
  assert.doesNotMatch(sj, /api\.post\([^)]*(text|title|W\.)/); assert.doesNotMatch(sj, /yuwen-tingxie-v1|juzi-v1/, '语文听写、英语句子的进度由它们自己的页面管');
});
