// 英语句子听写 / 默写的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const JZ = require(join(root, 'js/juzi-core.js'));
const RAW = readFileSync(join(root, 'data/english-3a-juzi.json'), 'utf8');
const DATA = JSON.parse(RAW);
const ALL = JZ.allItems(DATA);
const one = sid => ALL.find(x => x.sid === sid);

test('句子表：Unit 1–9，每个单元的主要句型和范文句数和归纳纸一致', () => {
  assert.deepEqual(DATA.units.map(u => u.u), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(DATA.units.map(u => u.sents.length), [11, 10, 11, 11, 11, 11, 9, 13, 9]);
  assert.deepEqual(DATA.units.map(u => u.essay.length), [5, 6, 5, 5, 6, 7, 6, 9, 5]);
  assert.equal(ALL.length, 150);
  // Unit 2 归纳纸上的句型全是加粗的重点句
  assert.ok(DATA.units[1].sents.every(s => s.core));
});

test('句子表本身没有录错的地方（字符、大写开头、标点位置、中文意思、不重复）', () => {
  assert.deepEqual(JZ.checkData(DATA), []);
});

test('checkData 能查出录错的地方', () => {
  const bad = { units: [{ u: 1, sents: [{ en: 'it is good.', zh: '好' }, { en: 'It is good.', zh: 'good' }, { en: 'It is good .', zh: '好' }, { en: 'It is good.', zh: '好' }], essay: [] }] };
  const p = JZ.checkData(bad);
  assert.ok(p.some(x => x.includes('大写')));
  assert.ok(p.some(x => x.includes('中文')));
  assert.ok(p.some(x => x.includes('标点')));
  assert.ok(p.some(x => x.includes('重复')));
});

test('编号：1-3 是 Unit 1 第 3 句，1-f2 是 Unit 1 范文第 2 句；句型和范文分成两块', () => {
  assert.equal(one('1-3').w, "We're back at school.");
  assert.equal(one('1-f2').w, 'I want to speak English well.');
  assert.equal(one('1-f2').u, 'Unit 1 范文');
  assert.equal(one('1-3').u, 'Unit 1');
  assert.deepEqual(JZ.sections(DATA).slice(0, 4).map(s => s.u), ['Unit 1', 'Unit 1 范文', 'Unit 2', 'Unit 2 范文']);
  assert.equal(JZ.audioFile('5-6'), 'audio-en/5-6.m4a');
});

test('归纳纸上订正过的地方：keep food nice（不是 grow）、两种都对的写法', () => {
  assert.equal(one('4-2').w, 'I can be ice to keep food nice.');
  assert.deepEqual(one('5-10').alt, ['I can give my old toys to them.']);
  assert.deepEqual(one('2-1').alt, ['I am good at using the computer.']);
});

test('判对错：标点、空格不计较；大小写不对算对但提醒', () => {
  const it = one('5-7');   // Oh, it's just over there.
  assert.deepEqual(JZ.judge("Oh, it's just over there.", it), { ok: true, note: '' });
  assert.deepEqual(JZ.judge("Oh  it's just over there", it), { ok: true, note: '' });
  const r = JZ.judge("oh it's just over there", it);
  assert.equal(r.ok, true); assert.match(r.note, /大小写/);
  assert.equal(JZ.judge('Oh its just over there', it).ok, false);
  assert.equal(JZ.judge('Oh it is just over', it).ok, false);
  assert.equal(JZ.judge('', it).ok, false);
});

test('判对错：No.1 写成 No 1、No1 都算对；缩写写全了算对但提醒书上的写法', () => {
  const school = one('5-6');
  for (const t of ['Excuse me, where is Shanghai No.1 School?', 'Excuse me where is Shanghai No 1 School', 'Excuse me where is Shanghai No1 School']) assert.equal(JZ.judge(t, school).ok, true, t);
  assert.equal(JZ.judge('Excuse me where is Shanghai School', school).ok, false);
  const r = JZ.judge('What is your goal I want to speak English well', one('1-1'));
  assert.equal(r.ok, true); assert.match(r.note, /缩写/);
  assert.equal(JZ.judge('It does not matter', one('2-8')).ok, true);
  assert.equal(JZ.judge('Whats wrong', one('2-7')).ok, false);   // 少了撇号就不对
});

test('判对错：归纳纸上「也可以写成」的另一种写法也算对', () => {
  const r = JZ.judge('I can give my old toys to them.', one('5-10'));
  assert.equal(r.ok, true); assert.match(r.note, /也对/);
  assert.equal(JZ.judge('I am good at English', one('2-2')).ok, true);
});

test('听写提示：拼音人名给出拼法；键盘只在句子里有数字时加数字键', () => {
  assert.deepEqual(JZ.namesIn(one('2-f3').w), ['Xiaopu']);
  assert.deepEqual(JZ.namesIn(one('7-7').w), ['Tiangong']);
  assert.deepEqual(JZ.namesIn(one('1-1').w), []);
  assert.deepEqual(['9-1', '9-8', '9-f5'].map(k => JZ.namesIn(one(k).w)), [['Yonghua'], ['Xiaopu', 'Xiaotian', 'Chongyang'], ['hongbao']]);
  assert.deepEqual(JZ.digitsIn(one('5-6').w), ['1']);
  assert.deepEqual(JZ.digitsIn(one('1-1').w), []);
});

test('家长自己加句子：一行一句，英文在前中文在后，看不懂的行挑出来', () => {
  const { out, bad } = JZ.parseLines('1. I like apples. 我喜欢苹果。\nHow are you?\n你好\n2、Good morning! 早上好\nhow are you');
  assert.deepEqual(out, [{ w: 'I like apples.', m: '我喜欢苹果。' }, { w: 'How are you?', m: '' }, { w: 'Good morning!', m: '早上好' }]);
  assert.deepEqual(bad, ['你好']);
});

test('每句都有朗读音频，来源记在 picks-en.json 里', () => {
  const picks = JSON.parse(readFileSync(join(root, 'tools/voice/picks-en.json'), 'utf8'));
  for (const x of ALL) {
    const f = join(root, JZ.audioFile(x.sid));
    assert.ok(existsSync(f), '缺音频：' + x.sid);
    assert.ok(statSync(f).size > 3000, '音频太小：' + x.sid);
    assert.ok(picks[x.sid], 'picks-en.json 里没有：' + x.sid);
  }
  // 「本周一句」（week-…）和归纳纸短语（p…）的音频也记在这里，由 tests/weekly.test.mjs、tests/guina.test.mjs 检查
  assert.deepEqual(Object.keys(picks).filter(k => !k.startsWith('week-') && !/^p\d/.test(k)).sort(), ALL.map(x => x.sid).sort());
});

test('句子页面：脚本没有语法错误，用的是共用逻辑和句子表', () => {
  const html = readFileSync(join(root, 'juzi.html'), 'utf8');
  assert.ok(html.includes('<script src="js/juzi-core.js?v='));
  assert.ok(html.includes("fetch('data/english-3a-juzi.json'"));
  const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(code));
  assert.ok(html.includes("const KEY = 'juzi-v1'"));
});

test('背单词页：首页有英语句子的入口，备份时把句子进度一起导出、导入；背单词自己的数据不变', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('href="juzi.html"'));
  assert.ok(html.includes('href="yuwen.html"') && html.includes('href="shuxue.html"'));
  assert.ok(html.includes("const JKEY = 'juzi-v1'"));
  assert.ok(html.includes('juzi: juziData()'));
  assert.ok(html.includes("['juzi', JKEY]") && html.includes('Progress.restore(localStorage, changes)'));
  assert.ok(html.includes("const KEY = 'danci-xiaoben-v1'"));
  const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(code));
});

test('句子表里没有孩子的个人信息（班级、学号、姓名）', () => {
  assert.doesNotMatch(RAW, /班|学号|姓名|三\s*[（(]/);
});

test('Unit 8 Finding places：13 句主要句型（加粗的标 ★），范文一句一条、按原来的顺序', () => {
  const u8 = DATA.units.find(u => u.u === 8);
  assert.equal(u8.name, 'Finding places');
  assert.equal(one('8-1').w, 'There is a new library in the city.');
  assert.equal(one('8-4').w, 'Walk along Sunny Road. Turn left at Rainbow Road.');
  assert.equal(one('8-13').w, 'Would you please call our mum?');
  assert.deepEqual(u8.sents.map((s, i) => s.core ? i + 1 : 0).filter(Boolean), [1, 3, 4, 5, 6, 7, 8, 9, 10, 13]);
  assert.equal(u8.essay.map(s => s.en).join(' '), "There is a library in the city. Look at the map. I can find the way to the library. It's on Garden Road. Walk along Sunny Road. Turn left at Garden Road. The library is on the right. I can read books there. I'm happy.");
  assert.equal(JZ.judge('It is on Garden Road', one('8-f4')).ok, true);
  assert.equal(JZ.judge("Let's just stay here and wait for mum", one('8-12')).ok, true);   // 只错大小写：算对，提醒
});

test('Unit 9 Special days in China：范文还没拍全，只有 5 句，标着 TODO；后面补的只能往末尾加', () => {
  const u9 = DATA.units.find(u => u.u === 9);
  assert.equal(u9.name, 'Special days in China');
  assert.match(u9.todo, /^TODO：范文只拍到第一页/);
  assert.ok(u9.sents.every(s => s.core));
  assert.deepEqual(u9.essay.slice(0, 5).map(s => s.en), ['My favourite festival is the Spring Festival.', "It's in January or February.", 'People usually put up the Spring Festival couplets on their doors.', "On New Year's Eve, my family always get together for a big dinner.", 'I can get hongbao.']);
});

test('听中文：每句的中文意思都有朗读（audio-zh/），来源记在 picks-zh.json 里', () => {
  const picks = JSON.parse(readFileSync(join(root, 'tools/voice/picks-zh.json'), 'utf8'));
  for (const x of ALL) {
    const f = join(root, JZ.zhAudioFile(x.sid));
    assert.ok(existsSync(f), '缺中文朗读：' + x.sid);
    assert.ok(statSync(f).size > 3000, '中文朗读太小：' + x.sid);
    assert.ok(picks[x.sid], 'picks-zh.json 里没有：' + x.sid);
  }
  assert.deepEqual(Object.keys(picks).sort(), ALL.map(x => x.sid).sort());
});

test('听中文：中文里出现的英文名字都有读法（zhNames），并且标了 TODO 要人核对', () => {
  const zh = DATA.zhNames;
  for (const x of ALL) for (const w of (x.m.match(/[A-Za-z]{2,}/g) || [])) assert.ok(zh[w], x.sid + ' 的中文里有 ' + w + '，zhNames 里没有它的读法');
  assert.match(DATA.zhNamesTodo, /^TODO/);
});

test('出题方式三选一：听英文、听中文、看中文；听中文读中文意思，没有中文的句子只能听英文', () => {
  const h = readFileSync(join(root, 'juzi.html'), 'utf8');
  assert.ok(h.includes("[['hear', '🎧 听英文'], ['hearzh', '👂 听中文'], ['zh', '📝 看中文']]"));
  assert.ok(h.includes("const qMode = it => (S.ask === 'zh' || S.ask === 'hearzh') && it.m ? S.ask : 'hear';"));
  assert.ok(h.includes("const sayQ = (it, times, onDone, onFail) => speak(it, times, onDone, qMode(it) === 'hearzh', onFail);"));
  assert.ok(h.includes("(zh ? JZ.zhAudioFile(it.sid) : JZ.audioFile(it.sid))"));
  assert.ok(h.includes("const text = zh ? it.m : (X(it).say || it.w), url = recUrl(it, zh), rate = zh ? 1 : RATE();"), '中文不变速，英文按设置的语速');
  assert.equal(JZ.zhAudioFile('8-1'), 'audio-zh/8-1.m4a');
});

/* ---------- 我的课文：家长在收集箱里加的英文课文 ---------- */
const stJ = () => ({ queue: [], sents: {}, groups: [], seq: 1 });
const MYDAY = { id: 'my-1', lang: 'en', title: 'My Day', text: '…', sents: [{ en: 'I get up at seven.', zh: '我七点起床。' }, { en: 'I go to school.', zh: '' }, { en: 'Good night!', zh: '' }] };
const syncJ = (st, arts, match) => { const r = JZ.syncMy(st, arts, match); Object.assign(st, { queue: r.queue, my: r.my, sents: r.sents, seq: r.seq }); return r; };

test('拆句子：在句号、问号、感叹号和换行的地方断开；称呼、小数、序号中间不断；重复的只留一句', () => {
  const s = JZ.splitText('My Day\nI get up at 7:00. Mr. Li says: "Good morning!" It is No.1; I am 3.5 kg… OK?\nHello, hello\nI get up at 7:00.\n\n  \n');
  assert.deepEqual(s.map(x => x.en), ['My Day', 'I get up at 7.00.', 'Mr. Li says, Good morning!', 'It is No.1, I am 3.5 kg', 'OK?', 'Hello, hello']);
  assert.ok(s.every(x => x.zh === ''));
  assert.deepEqual(JZ.splitText('Is it a cat? Yes! It’s Tom’s cat.').map(x => x.en), ['Is it a cat?', 'Yes!', "It's Tom's cat."]);
  assert.deepEqual(JZ.splitText(''), []); assert.deepEqual(JZ.splitText('。！？ 123 …'), [], '没有英文字母的不算句子'); assert.deepEqual(JZ.splitText(null), []);
});

test('拆句子：拆出来的每一句都是默写时打得出来的字符，不超过 160 个；很长的在逗号处再分；脚本标签只剩下字', () => {
  const long = Array.from({ length: 40 }, (_, i) => 'word' + i).join(', ') + '.', s = JZ.splitText(long + ' <img src=x onerror=alert(1)> “Hi” — café naïve 你好 ok.');
  assert.ok(s.length > 2); for (const x of s) { assert.ok(JZ.OK_CHARS.test(x.en), x.en); assert.ok(x.en.length <= 160, x.en.length + ''); assert.doesNotMatch(x.en, /[<>"=()]/); }
  assert.ok(s.some(x => /img src x onerror alert 1/.test(x.en)));
  assert.equal(s.map(x => x.en).join(' ').match(/word\d+/g).length, 40, '一个词都没丢');
});

test('我的课文：句子在句库里单独成一组，名字是课文名，排在待学的最前面；中文意思可以没有', () => {
  const st = stJ(); st.queue = [{ id: 's1', w: 'This is my bag.', m: '这是我的书包。', sid: 'u1-1', u: 'Unit 1' }]; st.seq = 2;
  const r = syncJ(st, [MYDAY, { id: 'my-2', lang: 'zh', title: '秋', words: [] }]);
  assert.equal(r.added, 3); assert.equal(r.changed, true);
  assert.deepEqual(st.queue.map(q => [q.id, q.w, q.m, q.u, q.kw]), [['s2', 'I get up at seven.', '我七点起床。', 'My Day', 'my-1'], ['s3', 'I go to school.', '', 'My Day', 'my-1'], ['s4', 'Good night!', '', 'My Day', 'my-1'], ['s1', 'This is my bag.', '这是我的书包。', 'Unit 1', undefined]]);
  assert.equal(st.seq, 5); assert.deepEqual(st.my, { 'my-1': { name: 'My Day', ks: ['i get up at seven', 'i go to school', 'good night'] } });
  assert.equal(syncJ(st, [MYDAY]).changed, false, '再来拿一次，什么都不变');
  assert.equal(syncJ(stJ(), [{ ...MYDAY, title: 'Unit 3' }]).queue[0].u, '我的 Unit 3', '和课本的单元撞名就加两个字');
});

test('我的课文：课本里有的句子配上课本的录音；句库里已经有的不放第二遍', () => {
  const book = en => (en === 'I go to school.' ? { sid: 'u2-5', w: 'I go to school.', m: '我去上学。' } : null);
  const st = stJ(); st.sents = { s9: { w: 'Good night!', m: '晚安！', gid: 'g1' } }; st.seq = 10;
  syncJ(st, [MYDAY], book);
  assert.deepEqual(st.queue.map(q => [q.w, q.m, q.sid]), [['I get up at seven.', '我七点起床。', undefined], ['I go to school.', '我去上学。', 'u2-5']]);
  assert.equal(st.my['my-1'].ks.length, 3, '三句都记着放过了');
});

test('我的课文：改了名字、补了中文意思会跟上；去掉的句子、删掉的课文，还没学的撤掉，学过的留着', () => {
  const st = stJ(); syncJ(st, [MYDAY]);
  // 学了第一句
  const done = st.queue.shift(); st.sents[done.id] = { w: done.w, m: done.m, gid: 'g1', u: done.u, kw: done.kw }; st.groups = [{ id: 'g1', ids: [done.id] }];
  let r = syncJ(st, [{ ...MYDAY, title: 'My Busy Day', sents: [{ en: 'I get up at seven.', zh: '我七点钟起床。' }, { en: 'I go to school.', zh: '我去上学。' }] }]);   // 改名、补中文、去掉 Good night!
  assert.equal(r.changed, true); assert.deepEqual(st.queue.map(q => [q.w, q.m, q.u]), [['I go to school.', '我去上学。', 'My Busy Day']]);
  assert.equal(st.sents[done.id].m, '我七点钟起床。'); assert.equal(st.my['my-1'].name, 'My Busy Day');
  // 家长在句库里删掉了「I go to school.」：不会自己又回来
  st.queue = []; assert.equal(syncJ(st, [{ ...MYDAY, sents: [{ en: 'I get up at seven.', zh: '' }, { en: 'I go to school.', zh: '' }] }]).added, 0); assert.deepEqual(st.queue, []);
  // 课文删了
  st.queue = [{ id: 's8', w: 'Good night!', m: '', u: 'My Day', kw: 'my-1' }, { id: 's1', w: 'Hi.', m: '', u: 'Unit 1' }];
  r = syncJ(st, []); assert.deepEqual(st.queue.map(q => q.id), ['s1']); assert.deepEqual(st.my, {}); assert.ok(st.sents[done.id], '学过的记录不删'); assert.equal(st.groups.length, 1);
});

test('我的课文：那一份读不出来就什么都不动；乱写的、打不出来的句子不要', () => {
  const st = stJ(); syncJ(st, [MYDAY]); const before = JSON.stringify(st);
  for (const bad of [null, undefined, 'x', {}, 5]) assert.equal(JZ.syncMy(st, bad).changed, false);
  assert.equal(JSON.stringify(st), before);
  const r = syncJ(stJ(), [{ id: 'my-5', lang: 'en', title: 'T', sents: [{ en: '<img src=x onerror=alert(1)>' }, { en: '你好' }, { en: '' }, null, { en: 'x'.repeat(161) }, { en: 'Hi.', zh: 5 }] }, { id: '../x', lang: 'en', title: 'x', sents: [{ en: 'No.' }] }, { id: 'my-6', lang: 'en', title: '没拆过' }]);
  assert.deepEqual(r.queue.map(q => [q.w, q.m]), [['Hi.', '']]);
});

test('我的课文：页面上接好了——只来拿不改那一份；学完进复习的那一组带着课文名', () => {
  const h = readFileSync(join(root, 'juzi.html'), 'utf8');
  assert.match(h, /JZ\.syncMy\(st, myArts\(\), BOOK\.length \? bookMatch : null\)/); assert.match(h, /localStorage\.getItem\('dazi-v1'\)/); assert.doesNotMatch(h, /setItem\('dazi-v1'/);
  assert.match(h, /x\.kw \? \{ kw: x\.kw \} : \{\}/); assert.match(h, /it\.kw \? \{ kw: it\.kw \} : \{\}/); assert.match(h, /\/\^#\(my-\\d\+\)\$\/\.exec\(location\.hash\)/);
  assert.match(h, /if \(!S\) \{ syncMy\(\); render\(\); \}/, '从收集箱回来就拿一次');
});
