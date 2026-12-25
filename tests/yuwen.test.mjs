// 语文听写的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const YW = require(join(root, 'js/yuwen-core.js'));
const DATA = JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'));

test('词语表：16 课 + 4 个语文园地，一共 250 个词，和课本表底的数一致', () => {
  assert.equal(DATA.lessons.length, 20);
  assert.equal(DATA.lessons.filter(l => l.id.startsWith('y')).length, 4);
  assert.equal(YW.allWords(DATA).length, 250);
  assert.deepEqual(DATA.lessons.map(l => l.id), ['1', '2', '5', '6', '8', 'y8', '11', '12', 'y12', '14', '15', '16', '17', '18', '21', '22', 'y22', '24', '25', 'y25']);
  assert.deepEqual(DATA.lessons.map(l => l.words.length), [11, 10, 14, 14, 14, 8, 14, 16, 5, 8, 11, 16, 17, 16, 16, 17, 5, 18, 15, 5]);
});

test('词语表：没有重复的词，每个词的拼音音节数和字数一样', () => {
  assert.deepEqual(YW.checkData(DATA), []);
});

test('checkData 能查出录错的地方', () => {
  const bad = { lessons: [{ id: '1', words: [['山坡', 'shān'], ['山坡', 'shān pō'], ['ab', 'a b']] }] };
  const p = YW.checkData(bad);
  assert.ok(p.some(x => x.includes('音节数')));
  assert.ok(p.some(x => x.includes('重复')));
  assert.ok(p.some(x => x.includes('不是汉字')));
});

test('每个字都有笔顺文件，笔画和中线数一样多', () => {
  const chars = YW.charsOf(DATA);
  assert.equal(chars.length, 406);
  for (const ch of chars) {
    const f = join(root, 'hanzi', YW.charFile(ch));
    assert.ok(existsSync(f), '缺笔顺文件：' + ch);
    const d = JSON.parse(readFileSync(f, 'utf8'));
    assert.ok(Array.isArray(d.strokes) && d.strokes.length > 0, ch);
    assert.equal(d.strokes.length, d.medians.length, ch);
  }
  assert.ok(existsSync(join(root, 'vendor/hanzi-writer.min.js')));
  assert.ok(existsSync(join(root, 'hanzi/ARPHICPL.TXT')));
});

test('每个词都有朗读音频；「朝阳」生成音频时换成同音字念', () => {
  for (const { w } of YW.allWords(DATA)) assert.ok(existsSync(join(root, 'audio', YW.audioFile(w))), '缺音频：' + w);
  assert.equal(YW.audioFile('山坡'), '5c71-5761.m4a');
  assert.equal(YW.ttsText(DATA, '朝阳'), '招阳');
  assert.equal(YW.ttsText(DATA, '山坡'), '山坡');
  for (const [w, t] of Object.entries(DATA.ttsText)) assert.equal(Array.from(w).length, Array.from(t).length, w);
});

test('朗读音频的来源都记下了：每个词用了哪个声音、识别程序听准了', async () => {
  const { readFileSync } = await import('node:fs');
  const picks = JSON.parse(readFileSync(join(root, 'tools/voice/picks.json'), 'utf8'));
  for (const { w } of YW.allWords(DATA)) {
    const p = picks[w];
    assert.ok(p, '没记录：' + w);
    assert.ok(['F', 'ZipVoice', 'Kokoro'].includes(p.voice), w);
    assert.ok(p.score >= 2, '识别程序没听准，要人听过再改：' + w);
  }
  const html = readFileSync(join(root, 'yuwen.html'), 'utf8');
  assert.match(html, /segBtn\('voice', 'tt', '标准女声'\)/);
  assert.doesNotMatch(html, /婷婷（慢）/);
});

test('笔顺文件按字的编码起名', () => {
  assert.equal(YW.charFile('山'), '5c71.json');
  assert.equal(YW.charFile('一'), '4e00.json');
});

test('选课：按课本顺序取词；错词本也按课本顺序', () => {
  const w = YW.pickWords(DATA, ['2', '1']);
  assert.equal(w.length, 21);
  assert.equal(w[0].w, '山坡'); assert.equal(w[11].w, '轰响');
  assert.deepEqual(w[0], { w: '山坡', py: 'shān pō', l: '1' });
  const e = YW.errWords(DATA, { '耳闻目睹': {}, '学校': {}, '不在表里': {} });
  assert.deepEqual(e.map(x => x.w), ['学校', '耳闻目睹']);
});

test('打乱顺序：词还是那些词，原来的列表不变', () => {
  const list = YW.pickWords(DATA, ['5']);
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const s = YW.shuffled(list, rand);
  assert.equal(s.length, list.length);
  assert.deepEqual([...s].map(x => x.w).sort(), list.map(x => x.w).sort());
  assert.notDeepEqual(s.map(x => x.w), list.map(x => x.w));
  assert.equal(list[0].w, '秋风');
});

test('屏幕手写判分：出了提示或点了「不会写」的字算错，一个字错整个词就错', () => {
  const ok = { hinted: false, gaveUp: false, misses: 2 };
  assert.equal(YW.charOk(ok), true, '错了几笔但没到提示，还算对');
  assert.equal(YW.charOk({ hinted: true, gaveUp: false }), false);
  assert.equal(YW.charOk({ hinted: false, gaveUp: true }), false);
  assert.equal(YW.wordOk([ok, ok]), true);
  assert.equal(YW.wordOk([ok, { hinted: true }]), false);
  assert.equal(YW.wordOk([]), false);
});

test('错词本：写错就进来，再错次数加一、写对的次数清零', () => {
  let r = YW.applyResults({}, [{ w: '山坡', l: '1', ok: false }, { w: '学校', l: '1', ok: true }], '2026-12-08');
  assert.deepEqual(r.added, ['山坡']);
  assert.deepEqual(r.err, { '山坡': { n: 1, ok: 0, okAt: '', at: '2026-12-08', l: '1' } });
  r = YW.applyResults(r.err, [{ w: '山坡', l: '1', ok: true }], '2026-12-09');
  assert.equal(r.err['山坡'].ok, 1);
  r = YW.applyResults(r.err, [{ w: '山坡', l: '1', ok: false }], '2026-12-10');
  assert.deepEqual(r.added, [], '已经在错词本里，不算新进来');
  assert.equal(r.err['山坡'].n, 2);
  assert.equal(r.err['山坡'].ok, 0);
});

test('错词本和英语一样：写错第二天加练，连续写对 3 次才移出，中间隔 2 天、4 天', () => {
  const ok = (e, day) => YW.applyResults(e, [{ w: '湿润', l: '2', ok: true }], day);
  let e = YW.applyResults({}, [{ w: '湿润', l: '2', ok: false }], '2026-12-08').err;
  assert.equal(YW.errDue(e['湿润']), '2026-12-09');
  let r = ok(e, '2026-12-08'); assert.equal(r.err['湿润'].ok, 0, '写错当天订正，不算');
  r = ok(r.err, '2026-12-09'); assert.equal(r.err['湿润'].ok, 1); assert.equal(YW.errDue(r.err['湿润']), '2026-12-11');
  r = ok(r.err, '2026-12-09'); assert.equal(r.err['湿润'].ok, 1, '同一天再对，不加');
  r = ok(r.err, '2026-12-11'); assert.equal(r.err['湿润'].ok, 2); assert.equal(YW.errDue(r.err['湿润']), '2026-12-15'); assert.deepEqual(r.graduated, []);
  const back = YW.applyResults(r.err, [{ w: '湿润', l: '2', ok: false }], '2026-12-15').err['湿润'];
  assert.deepEqual([back.ok, back.n, YW.errDue(back)], [0, 2, '2026-12-16'], '中间写错就从头数');
  r = ok(r.err, '2026-12-15'); assert.deepEqual(r.graduated, ['湿润']); assert.equal(r.err['湿润'], undefined);
});

test('错词本：以前存的照样认，已经对过的次数留着', () => {
  const old = { 山坡: { n: 2, ok: 1, okAt: '2026-12-12', at: '2026-12-10', l: '1' } };
  assert.equal(YW.errDue(old['山坡']), '2026-12-14');
  assert.equal(YW.applyResults(old, [{ w: '山坡', ok: true }], '2026-12-14').err['山坡'].ok, 2);
});

test('错词本：不改传进来的对象', () => {
  const e = { '风笛': { n: 1, ok: 0, okAt: '', at: '2026-12-01', l: '2' } };
  const snap = JSON.stringify(e);
  YW.applyResults(e, [{ w: '风笛', ok: true }], '2026-12-08');
  YW.addManual(e, '狂欢', '2', '2026-12-08');
  YW.removeWord(e, '风笛');
  assert.equal(JSON.stringify(e), snap);
});

test('家长手动加错词、移出错词', () => {
  let e = YW.addManual({}, '功课', '2', '2026-12-08');
  assert.deepEqual(e['功课'], { n: 1, ok: 0, okAt: '', at: '2026-12-08', l: '2' });
  e = YW.addManual(e, '功课', '2', '2026-12-09');
  assert.equal(e['功课'].n, 2);
  e = YW.removeWord(e, '功课');
  assert.deepEqual(e, {});
});

test('星星：全对 3 颗，错得不超过五分之一 2 颗，其余 1 颗', () => {
  assert.equal(YW.starsFor(10, 0), 3);
  assert.equal(YW.starsFor(10, 2), 2);
  assert.equal(YW.starsFor(10, 3), 1);
  assert.equal(YW.starsFor(1, 1), 1);
});

test('背单词的备份会带上语文听写的进度', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /yuwen: yuwenData\(\)/);
  assert.ok(html.includes("['yuwen', YKEY]") && html.includes('Progress.restore(localStorage, changes)'));
  assert.match(html, /const YKEY = 'yuwen-tingxie-v1'/);
  const yw = readFileSync(join(root, 'yuwen.html'), 'utf8');
  assert.match(yw, /const KEY = 'yuwen-tingxie-v1'/);
});

test('读几遍、隔几秒：家长填的数字', () => {
  assert.equal(YW.numIn('3', 1, 10), 3);
  assert.equal(YW.numIn(' 7 ', 0, 120), 7);
  assert.equal(YW.numIn('３', 1, 10), 3, '全角数字也认');
  assert.equal(YW.numIn('15', 1, 10), 10, '太大取最大');
  assert.equal(YW.numIn('0', 1, 10), 1, '太小取最小');
  assert.equal(YW.numIn('0', 0, 120), 0, '隔 0 秒 = 不自动');
  for (const bad of ['', '  ', 'abc', '2.5', '-1', '1e3', null, undefined]) assert.equal(YW.numIn(bad, 0, 120), null, String(bad));
  assert.deepEqual(YW.REPS, [1, 10]);
  assert.deepEqual(YW.GAP, [0, 120]);
});

test('报词节奏：两个页面都有「读几遍」「隔几秒」，老用户默认还是原来的样子', () => {
  const en = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(en, /name: '', reps: 1, gap: 0 \}/, '背单词默认读 1 遍、不自动');
  assert.match(en, /data-n="\$\{k\}"/);
  assert.match(en, /drawSes\(\);\s+if \(qMode\(curItem\(\)\) !== 'zh'\) sayQ\(curItem\(\), nReps\(\)\); else stopSpeak\(\);/, '打字默写也按读几遍；看中文时不出声');
  const yw = readFileSync(join(root, 'yuwen.html'), 'utf8');
  assert.match(yw, /reps: 2, gap: 0,/, '语文默认读 2 遍、不自动');
  assert.match(yw, /data-n="\$\{k\}"/);
  assert.doesNotMatch(yw, /data-a="reps"/, '旧的 −/+ 按钮去掉了');
});

test('英文默写只给声音：问的时候不显示图片和中文', () => {
  const en = readFileSync(join(root, 'index.html'), 'utf8');
  const paper = en.slice(en.indexOf('function sPaper()'), en.indexOf('function sCheck()'));
  assert.match(paper, /qRow\(it\)/);
  assert.doesNotMatch(paper, /askRow|it\.m|picHtml/);
  assert.match(en, /S\.sub === 'ask' \? qRow\(it\) : askRow\(it\)/, '打字默写：答之前只看题，答完再看意思');
  const hear = en.slice(en.indexOf('const hearRow'), en.indexOf('const zhRow'));
  assert.match(hear, /const zh = qMode\(it\) === 'hearzh'/); assert.match(hear, /zh && S\.peek|S\.peek/, '听中文时点了「看一眼中文」才显示中文');
  assert.doesNotMatch(hear, /it\.m\b|picHtml|esc\(it\.w\)/);
});

test('写到一半退出：存下来，下次原样接着写', () => {
  const list = YW.pickWords(DATA, ['1']);
  const S = { list, i: 4, from: 'sel', mode: 'listen', write: 'paper', res: [true, true, true, true], phase: 'q', tok: 9, cs: [{}] };
  const o = JSON.parse(JSON.stringify(YW.packRun(S, '2026-12-08')));
  assert.equal(o.tok, undefined, '不存手写中间状态');
  const r = YW.unpackRun(o, DATA);
  assert.equal(r.i, 4); assert.equal(r.list.length, list.length); assert.equal(r.list[0].w, '山坡');
  assert.deepEqual(r.res.slice(0, 5), [true, true, true, true, undefined]);
  assert.equal(r.phase, 'q'); assert.equal(r.mode, 'listen'); assert.equal(r.day, '2026-12-08');
  // 对答案页也能接着
  const c = YW.unpackRun(JSON.parse(JSON.stringify(YW.packRun({ ...S, i: list.length, res: list.map((_, k) => k !== 2), phase: 'check' }))), DATA);
  assert.equal(c.phase, 'check'); assert.equal(c.res[2], false);
});

test('存的记录不对就不接着写', () => {
  const S = { list: YW.pickWords(DATA, ['1']), i: 0, from: 'sel', mode: 'listen', write: 'paper', res: [], phase: 'q' };
  const ok = YW.packRun(S);
  assert.ok(YW.unpackRun(ok, DATA));
  assert.equal(YW.unpackRun(null, DATA), null);
  assert.equal(YW.unpackRun({ ...ok, v: 2 }, DATA), null);
  assert.equal(YW.unpackRun({ ...ok, list: [] }, DATA), null);
  assert.equal(YW.unpackRun({ ...ok, i: 99 }, DATA), null, '位置越界');
  assert.equal(YW.unpackRun({ ...ok, list: [{ w: '不在表里' }] }, DATA), null, '词不在词语表里');
  assert.equal(YW.unpackRun({ ...ok, mode: 'xx' }, DATA), null);
});

test('写到一半退出：两个页面都先问、都存、首页能接着做', () => {
  const en = readFileSync(join(root, 'index.html'), 'utf8');
  const yw = readFileSync(join(root, 'yuwen.html'), 'utf8');
  for (const [name, h] of [['背单词', en], ['语文', yw]]) {
    assert.match(h, /const RKEY = KEY \+ '-run'/, name);
    assert.match(h, /addEventListener\('popstate'/, name + '：返回手势先问');
    assert.match(h, /ask\(quitMsg\(\), '先退出'/, name + '：点 ✕ 先问');
    assert.match(h, /data-a="resume"/, name + '：首页有「接着」');
    assert.match(h, /clearRun\(\)/, name);
    assert.doesNotMatch(h, /这一轮不会记下来|这次就不算了/, name + '：旧的「不算了」提示去掉了');
  }
});

test('确认框画在页面里：三个页面都不用浏览器自带的 confirm（有的手机内置浏览器不弹，会直接当成取消，就出不去了）', () => {
  for (const f of ['index.html', 'yuwen.html', 'shuxue.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    assert.doesNotMatch(h, /confirm\(/, f);
    assert.match(h, /<div id="dlg" hidden>/, f);
    assert.match(h, /function ask\(msg, yes, no, warn\)/, f);
  }
  const en = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(en, /\.x\{width:44px;height:44px;/, '左上角的 ✕ 够大，好点');
});

/* ---------- 我的课文：家长在收集箱里加的课文、点出来要听写的词 ---------- */
const MINI = { lessons: [{ id: '1', name: '第一课', words: [['山坡', 'shān pō'], ['学校', 'xué xiào']] }, { id: '2', name: '第二课', words: [['早晨', 'zǎo chén']] }] };
const fresh = () => ({ queue: [], groups: [], err: {}, sel: [], log: [], seq: 1, settings: { perDay: 10, intervals: YW.OFF.slice() } });
const QIU = { id: 'my-1', lang: 'zh', title: '秋天的雨', text: '…', pinyin: '…', words: [['清凉', 'qīng liáng'], ['温柔', 'wēn róu'], ['钥匙', 'yào shi']] };
const sync = (st, arts, book = MINI) => { const r = YW.syncMy(st, arts, book); st.my = r.my; st.queue = r.queue; return r; };

test('我的课文：选好的词单独成一课，名字是「我的课文 · 课文名」，排在待学的最前面，照每天几个来安排', () => {
  const st = fresh(); st.queue = [{ w: '山坡', l: '1' }, { w: '学校', l: '1' }];
  const r = sync(st, [QIU, { id: 'my-2', lang: 'en', title: 'E', text: 'Hi.', sents: [] }]);
  assert.equal(r.added, 3); assert.equal(r.changed, true);
  assert.deepEqual(st.queue.map(x => [x.w, x.l]), [['清凉', 'my-1'], ['温柔', 'my-1'], ['钥匙', 'my-1'], ['山坡', '1'], ['学校', '1']]);
  assert.deepEqual(st.my, [{ id: 'my-1', name: '秋天的雨', words: QIU.words }]);
  const data = YW.withMy(MINI, st.my), mine = data.lessons[2];
  assert.equal(mine.name, '我的课文 · 秋天的雨'); assert.equal(YW.myName('秋天的雨'), '我的课文 · 秋天的雨'); assert.equal(mine.id, 'my-1'); assert.equal(mine.my, true); assert.deepEqual(mine.words, QIU.words);
  assert.equal(MINI.lessons.length, 2, '课本的词语表不动');
  st.settings.perDay = 2; const T = YW.tasks(st, data, '2026-12-24');
  assert.deepEqual(T.fresh.map(x => x.w), ['清凉', '温柔'], '今天的新词就是它们'); assert.deepEqual(YW.plan(st).map(c => c.ls), [['my-1'], ['my-1', '1'], ['1']]);
  assert.equal(sync(st, [QIU]).changed, false, '再来拿一次，什么都不变');
});

test('我的课文：学完变成一组，第二天回来复习，和课本的词一样；写错的进错词本', () => {
  const st = fresh(); sync(st, [QIU]);
  const data = YW.withMy(MINI, st.my), res = [{ w: '清凉', l: 'my-1', ok: true }, { w: '温柔', l: 'my-1', ok: false }, { w: '钥匙', l: 'my-1', ok: true }];
  const f = YW.finishGroup(st, { kind: 'new' }, res, '2026-12-24'); Object.assign(st, { queue: f.queue, groups: f.groups, seq: f.seq });
  assert.deepEqual(st.queue, []); assert.deepEqual(f.g.ws, ['清凉', '温柔', '钥匙']); assert.deepEqual(f.g.ls, ['my-1']); assert.equal(f.g.due, '2026-12-25');
  assert.equal(YW.tasks(st, data, '2026-12-24').due.length, 0); assert.deepEqual(YW.tasks(st, data, '2026-12-25').due.map(g => g.id), [f.g.id]);
  st.err = { 温柔: { l: 'my-1', at: '2026-12-24', ok: 0 } }; assert.deepEqual(YW.errWords(data, st.err).map(x => [x.w, x.py]), [['温柔', 'wēn róu']]);
  const again = sync(st, [QIU]); assert.equal(again.added, 0, '学过的不会再排一次'); assert.equal(again.changed, false);
});

test('我的课文：又多选了几个词，只把新的排进去；去掉的词，还没学的撤掉，学过的留着照样复习', () => {
  const st = fresh(); sync(st, [QIU]);
  const f = YW.finishGroup(st, { kind: 'new' }, [{ w: '清凉', l: 'my-1', ok: true }], '2026-12-24'); Object.assign(st, { queue: f.queue, groups: f.groups, seq: f.seq });
  const r = sync(st, [{ ...QIU, words: [['温柔', 'wēn róu'], ['气味', 'qì wèi']] }]);   // 去掉了「清凉」（学过）、「钥匙」（没学），加了「气味」
  assert.equal(r.added, 1); assert.deepEqual(st.queue.map(x => x.w), ['气味', '温柔']);
  assert.deepEqual(st.my[0].words.map(x => x[0]), ['温柔', '气味', '清凉'], '学过的「清凉」留着拼音');
  assert.deepEqual(st.groups[0].ws, ['清凉']);
  // 家长在词表里把「温柔」从待学里拿掉了：不会自己又回来
  st.queue = st.queue.filter(x => x.w !== '温柔'); sync(st, [{ ...QIU, words: [['温柔', 'wēn róu'], ['气味', 'qì wèi']] }]); assert.deepEqual(st.queue.map(x => x.w), ['气味']);
});

test('我的课文：课文删了，还没学的词撤掉；学过的词、它们的拼音和这一课的名字都还在', () => {
  const st = fresh(); st.queue = [{ w: '山坡', l: '1' }]; sync(st, [QIU]);
  const f = YW.finishGroup(st, { kind: 'new' }, [{ w: '清凉', l: 'my-1', ok: true }, { w: '温柔', l: 'my-1', ok: false }], '2026-12-24'); Object.assign(st, { queue: f.queue, groups: f.groups, seq: f.seq }); st.err = { 温柔: { l: 'my-1', at: '2026-12-24', ok: 0 } };
  const r = sync(st, []);   // 那一份里没有这篇了
  assert.equal(r.changed, true); assert.deepEqual(st.queue, [{ w: '山坡', l: '1' }]); assert.deepEqual(st.my, [{ id: 'my-1', name: '秋天的雨', words: [['清凉', 'qīng liáng'], ['温柔', 'wēn róu']] }]);
  assert.equal(st.groups.length, 1, '学过的记录不删'); const data = YW.withMy(MINI, st.my); assert.equal(data.lessons[2].name, '我的课文 · 秋天的雨');
  assert.deepEqual(YW.tasks(st, data, '2026-12-25').due[0].ws, ['清凉', '温柔']);
  // 一个都没学就删：这一课整个没了
  const st2 = fresh(); sync(st2, [QIU]); sync(st2, []); assert.deepEqual([st2.my, st2.queue], [[], []]);
});

test('我的课文：那一份读不出来就什么都不动；乱写的词、拼音对不上的不要', () => {
  const st = fresh(); sync(st, [QIU]); const before = JSON.stringify(st);
  for (const bad of [null, undefined, 'x', {}, 5]) { const r = YW.syncMy(st, bad, MINI); assert.equal(r.changed, false); assert.equal(r.queue, st.queue); }
  assert.equal(JSON.stringify(st), before);
  const st2 = fresh(), r = sync(st2, [{ id: 'my-3', lang: 'zh', title: '<img src=x onerror=alert(1)>', words: [['雨', 'yǔ'], ['雨', 'yǔ'], ['abc', 'a b c'], ['雨水', 'yǔ'], '雨', null, ['<b>', 'x']] }, { id: '../x', lang: 'zh', title: 'x', words: [['风', 'fēng']] }, null, { id: 'my-4', lang: 'zh', title: '没选词' }]);
  assert.deepEqual(st2.queue, [{ w: '雨', l: 'my-3' }]); assert.equal(r.added, 1); assert.equal(st2.my[0].name, '<img src=x onerror=alert(1)>', '名字原样存着，显示的时候再转');
});

test('我的课文：选的词课本里也有，算课本那一课的，只是提到最前面；两篇课文选了同一个词，只听写一次', () => {
  const st = fresh(); st.queue = [{ w: '山坡', l: '1' }, { w: '学校', l: '1' }, { w: '早晨', l: '2' }];
  sync(st, [{ ...QIU, words: [['早晨', 'zǎo chén'], ['清凉', 'qīng liáng']] }, { id: 'my-2', lang: 'zh', title: '二', words: [['清凉', 'qīng liáng'], ['大地', 'dà dì']] }]);
  assert.deepEqual(st.queue.map(x => [x.w, x.l]), [['早晨', '2'], ['清凉', 'my-1'], ['大地', 'my-2'], ['山坡', '1'], ['学校', '1']]);
  const data = YW.withMy(MINI, st.my), all = YW.allWords(data).map(x => x.w); assert.equal(new Set(all).size, all.length, '词语表里一个词只出现一次');
  assert.deepEqual(data.lessons.slice(2).map(l => l.words.map(x => x[0])), [['清凉'], ['大地']]);
});

test('我的课文：课本里也有的词是因为课文才排进来的，课文删了或者不选它了，还没学就跟着撤掉；本来就在排队的不动', () => {
  const art = ws => [{ ...QIU, words: ws }], st = fresh(); st.queue = [{ w: '山坡', l: '1' }];
  sync(st, art([['早晨', 'zǎo chén'], ['山坡', 'shān pō'], ['清凉', 'qīng liáng']]));
  assert.deepEqual(st.queue, [{ w: '早晨', l: '2', by: 'my-1' }, { w: '山坡', l: '1' }, { w: '清凉', l: 'my-1' }]);
  sync(st, art([['山坡', 'shān pō'], ['清凉', 'qīng liáng']])); assert.deepEqual(st.queue, [{ w: '山坡', l: '1' }, { w: '清凉', l: 'my-1' }], '不选「早晨」了');
  sync(st, art([['早晨', 'zǎo chén'], ['山坡', 'shān pō'], ['清凉', 'qīng liáng']])); assert.deepEqual(st.queue[0], { w: '早晨', l: '2', by: 'my-1' });
  sync(st, []); assert.deepEqual(st.queue, [{ w: '山坡', l: '1' }], '课文删了：它排进来的都撤掉，本来就在排队的「山坡」还在'); assert.deepEqual(st.my, []);
  // 学过的不撤，照样复习
  const two = fresh(); sync(two, art([['早晨', 'zǎo chén']])); two.groups = [{ id: 'g1', date: '2026-12-23', l: '2', ls: ['2'], ws: ['早晨'], stage: 0, last: '2026-12-23', due: '2026-12-24', hist: [] }]; two.queue = [];
  sync(two, []); assert.deepEqual(two.groups[0].ws, ['早晨']); assert.deepEqual(two.my.map(l => l.words.map(x => x[0])), [['早晨']]);
});

test('我的课文：页面上接好了——只来拿不改那一份；没有录音用设备自带的中文读；屏幕上写不了的字改成写在本子上', () => {
  const h = readFileSync(join(root, 'yuwen.html'), 'utf8');
  assert.match(h, /YW\.syncMy\(st, myArts\(\), BOOK\)/); assert.match(h, /localStorage\.getItem\('dazi-v1'\)/); assert.doesNotMatch(h, /setItem\('dazi-v1'/);
  assert.match(h, /if \(!WORDSET\.has\(w\) && CAN_TTS\) return \{ w, srcs: \[\], tts \}/); assert.match(h, /lang: 'zh-CN'/);
  assert.match(h, /noStroke \? 'paper' : s\.write/); assert.match(h, /\/\^#\(my-\\d\+\)\$\/\.exec\(location\.hash\)/);
  assert.match(h, /if \(!S\) \{ loadMan\(\); syncMy\(\);/, '从收集箱回来就拿一次');
});
