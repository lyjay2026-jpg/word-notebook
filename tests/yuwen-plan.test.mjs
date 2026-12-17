// 语文「每天几个词 + 到日子复习」的测试（和背单词、英语句子同一套规则）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const YW = createRequire(import.meta.url)(join(root, 'js/yuwen-core.js'));
const DATA = JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'));
const HTML = readFileSync(join(root, 'yuwen.html'), 'utf8');
const OFF = [1, 2, 4, 7, 15, 30];
const lesson = id => YW.pickWords(DATA, [id]).map(x => x.w);
const start = (ids, per) => ({ seq: 1, queue: YW.enqueue(DATA, { queue: [], groups: [] }, ids).queue, groups: [], err: {}, log: [], settings: { perDay: per || 10, intervals: OFF.slice() } });
// 做完一轮：全对，或者给出写错的词
const doNew = (st, day, wrong = []) => { const c = YW.plan(st)[0]; const ws = st.queue.slice(c.s, c.s + c.n).map(x => x.w); return Object.assign({}, st, YW.finishGroup(st, { kind: 'new' }, st.queue.slice(c.s, c.s + c.n).map(x => ({ w: x.w, l: x.l, ok: !wrong.includes(x.w) })), day)); };
const doRev = (st, gid, day) => { const g = st.groups.find(x => x.id === gid); return Object.assign({}, st, YW.finishGroup(st, { kind: 'review', gid }, g.ws.map(w => ({ w, l: g.l, ok: true })), day)); };

test('日期：跨月、跨年都对', () => {
  assert.equal(YW.addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(YW.addDays('2027-02-28', 1), '2027-03-01');
  assert.equal(YW.diffDays('2027-01-02', '2026-12-30'), 3);
});

test('加进安排：按课本顺序，重复加会跳过；已经学过的也不再加', () => {
  let r = YW.enqueue(DATA, { queue: [], groups: [] }, ['2', '1']);
  assert.equal(r.added, 21);
  assert.deepEqual(r.queue[0], { w: '山坡', l: '1' });
  assert.equal(r.queue[11].w, '轰响');
  r = YW.enqueue(DATA, { queue: r.queue, groups: [] }, ['1']);
  assert.equal(r.added, 0); assert.equal(r.queue.length, 21);
  r = YW.enqueue(DATA, { queue: [], groups: [{ l: '1', ws: ['山坡', '学校'] }] }, ['1']);
  assert.equal(r.added, 9, '学过的 2 个不再排');
});

test('每天一组：按课本顺序凑满每天的量，相邻的课可以拼在一天', () => {
  const p = YW.plan(start(['1', '2']));
  assert.deepEqual(p.map(c => [c.n, c.ls]), [[10, ['1']], [10, ['1', '2']], [1, ['2']]]);
});

test('每天一组：全部 250 个词，每天 10 个正好 25 天；一个不多一个不少', () => {
  for (const per of [3, 5, 10, 15, 30]) {
    const st = start(DATA.lessons.map(l => l.id), per), p = YW.plan(st);
    assert.equal(p.length, Math.ceil(250 / per), `每天 ${per} 个`);
    let s = 0;
    for (const c of p) { assert.equal(c.s, s); s += c.n; assert.deepEqual(c.ls, [...new Set(st.queue.slice(c.s, c.s + c.n).map(x => x.l))]); }
    assert.equal(s, 250);
  }
  assert.equal(YW.addDays('2026-12-14', 24), '2027-01-07');
});

test('学完一天，拼在一起的两课都记在这一组上；以前存的组（只记一课）照样认', () => {
  let st = start(['1', '2']); st = doNew(st, '2026-12-13'); st = doNew(st, '2026-12-14');
  assert.deepEqual(st.groups.map(g => g.ls), [['1'], ['1', '2']]); assert.equal(st.groups[1].l, '1');
  assert.deepEqual(YW.lesOf({ l: '5', ws: ['x'] }), ['5']);
});

test('第一次设置：从第几课开始，后面的按课本顺序全部排好，前面的不排', () => {
  const st = start([]), r = YW.setup(DATA, st, '24', '2026-12-13');
  assert.deepEqual([r.queue.length, r.queue[0].l, r.queue.at(-1).l], [38, '24', 'y25']); assert.deepEqual(r.groups, []);
  assert.equal(YW.setup(DATA, st, '1', '2026-12-13').queue.length, 250);
});

test('第一次设置：错词本里的词算学过，不当新词，明天起进复习；太多就分几天', () => {
  const st = start([]), ws = lesson('1').concat(['轰响', '汉字']);
  ws.forEach(w => { st.err[w] = { n: 1, ok: 0, okAt: '', at: '2026-12-10', l: '1' }; });
  const n = YW.errWords(DATA, st.err).length, r = YW.setup(DATA, st, '1', '2026-12-13');
  assert.equal(r.queue.length, 250 - n); assert.ok(r.queue.every(x => !st.err[x.w]));
  assert.equal(r.groups.reduce((k, g) => k + g.ws.length, 0), n);
  assert.deepEqual(r.groups.map(g => [g.ws.length, g.due, g.old]), [[10, '2026-12-14', true], [n - 10, '2026-12-15', true]]);
  const s2 = { ...st, ...r };
  assert.equal(YW.tasks(s2, DATA, '2026-12-13').learnedToday, false, '今天的新词照样发');
  assert.equal(YW.tasks(s2, DATA, '2026-12-13').fresh.length, 10);
  assert.equal(new Set(r.groups.map(g => g.id)).size, r.groups.length); assert.equal(r.seq, 3);
  assert.equal(st.groups.length, 0, '不改传进来的');
});

test('今天按顺序做：先复习，再错词，再新词；做完一项接下一项，都做完就没有了', () => {
  let st = start(['1', '2']); st = doNew(st, '2026-12-12', ['山坡']);
  st.err = YW.applyResults({}, [{ w: lesson('5')[0], l: '5', ok: false }], '2026-12-12').err;
  const D = '2026-12-13', ks = () => YW.steps(YW.tasks(st, DATA, D)).map(x => x.k);
  assert.deepEqual(ks(), ['rev', 'err', 'new']);
  st = doRev(st, st.groups[0].id, D); assert.deepEqual(ks(), ['err', 'new']);
  st.err = YW.applyResults(st.err, [{ w: lesson('5')[0], l: '5', ok: true }], D).err; assert.deepEqual(ks(), ['new']);
  st = doNew(st, D); assert.deepEqual(ks(), []);
});

test('复习日期和英语一样：学完第 1、2、4、7、15、30 天各默一次，然后毕业', () => {
  let st = doNew(start(['1']), '2026-12-13');
  const id = st.groups[0].id, days = [];
  for (let k = 0; k < 6; k++) { const d = st.groups[0].due; days.push(YW.diffDays(d, '2026-12-13')); st = doRev(st, id, d); }
  assert.deepEqual(days, OFF);
  assert.equal(st.groups[0].due, null); assert.equal(st.groups[0].hist.length, 7);
});

test('晚了几天再默：后面的日期顺延，不会堆在一起', () => {
  let st = doNew(start(['1']), '2026-12-13');
  assert.equal(st.groups[0].due, '2026-12-14');
  st = doRev(st, st.groups[0].id, '2026-12-17');
  assert.equal(st.groups[0].due, '2026-12-18');
});

test('今天要做什么：先复习，再错词，再新词；学完新词今天就不再发', () => {
  let st = start(['1', '2']);
  let T = YW.tasks(st, DATA, '2026-12-13');
  assert.equal(T.due.length, 0); assert.equal(T.fresh.length, 10); assert.equal(T.learnedToday, false);
  st = doNew(st, '2026-12-13');
  T = YW.tasks(st, DATA, '2026-12-13');
  assert.equal(T.learnedToday, true); assert.equal(T.due.length, 0);
  T = YW.tasks(st, DATA, '2026-12-14');
  assert.equal(T.due.length, 1); assert.equal(T.learnedToday, false); assert.equal(T.fresh.length, 10);
});

test('错词加练：今天刚写错的明天才练；今天已经写对过的不再出；整组要复习的不重复出', () => {
  const st = start([]);
  st.err = YW.applyResults({}, [{ w: '山坡', l: '1', ok: false }, { w: '轰响', l: '2', ok: false }], '2026-12-13').err;
  assert.deepEqual(YW.tasks(st, DATA, '2026-12-13').err, []);
  assert.deepEqual(YW.tasks(st, DATA, '2026-12-14').err.map(x => x.w), ['山坡', '轰响']);
  st.err = YW.applyResults(st.err, [{ w: '轰响', l: '2', ok: true }], '2026-12-14').err;
  assert.deepEqual(YW.tasks(st, DATA, '2026-12-14').err.map(x => x.w), ['山坡']);
  st.groups = [{ id: 'g1', l: '1', ws: ['山坡'], stage: 0, last: '2026-12-13', due: '2026-12-14', date: '2026-12-13', hist: [{}] }];
  assert.deepEqual(YW.tasks(st, DATA, '2026-12-14').err, []);
  // 今天的新词里有的，也不重复出
  const s2 = start(['1']); s2.err = YW.applyResults({}, [{ w: '山坡', l: '1', ok: false }, { w: '轰响', l: '2', ok: false }], '2026-12-13').err;
  assert.deepEqual(YW.tasks(s2, DATA, '2026-12-14').err.map(x => x.w), ['轰响']);
});

test('未来两周：复习和新词的数对得上', () => {
  let st = doNew(start(['1', '2']), '2026-12-13');
  const f = YW.forecast(st, DATA, '2026-12-13', 14);
  assert.equal(f.length, 14);
  assert.deepEqual([f[0].review, f[0].fresh], [0, 0]);
  assert.deepEqual([f[1].review, f[1].fresh], [10, 10], '明天：复习 10 个 + 新词 10 个');
  assert.deepEqual([f[2].review, f[2].fresh], [20, 1], '后天：第一组第 2 次 10 个 + 第二组第 1 次 10 个，新词剩 1 个');
});

test('换复习节奏：已经默过的换算过去，不从头来', () => {
  let st = doNew(start(['1']), '2026-12-13');
  st = doRev(st, st.groups[0].id, '2026-12-14'); st = doRev(st, st.groups[0].id, '2026-12-15');   // 已到第 2 天
  const g = YW.reschedule(st.groups, OFF, [2, 7, 15, 30])[0];
  assert.equal(g.stage, 1); assert.equal(g.due, '2026-12-20');
  assert.equal(st.groups[0].stage, 2, '不改原来的');
});

test('复习节奏的填法：逗号、顿号、空格都行，去重排序，乱写的不收', () => {
  assert.deepEqual(YW.parseIntervals('1，3、7 14,30'), [1, 3, 7, 14, 30]);
  assert.deepEqual(YW.parseIntervals('7,1,1'), [1, 7]);
  assert.deepEqual(YW.parseIntervals('abc'), []);
});

test('连续打卡：今天还没做也不断，隔了一天就重新数', () => {
  const log = ['2026-12-12', '2026-12-11', '2026-12-09'].map(d => ({ d }));
  assert.equal(YW.streak(log, '2026-12-12'), 2);
  assert.equal(YW.streak(log, '2026-12-13'), 2);
  assert.equal(YW.streak(log, '2026-12-14'), 0);
});

test('写到一半退出再接着：记得是学新词还是第几次复习；那一组已经变了就不接', () => {
  let st = start(['1']);
  const c = YW.plan(st)[0], list = YW.pickWords(DATA, ['1']).slice(0, c.n);
  const S = { list, i: 0, from: 'new', mode: 'listen', write: 'paper', res: [], phase: 'look' };
  const o = JSON.parse(JSON.stringify(YW.packRun(S, '2026-12-13')));
  assert.equal(YW.unpackRun(o, DATA, st).phase, 'look'); assert.equal(YW.unpackRun(o, DATA, st).from, 'new');
  st = doNew(st, '2026-12-13');
  assert.equal(YW.unpackRun(o, DATA, st), null, '这组新词已经学完了');
  const g = st.groups[0], R = { ...S, from: 'rev', gid: g.id, stage0: 0, phase: 'q', i: 2 };
  const r = JSON.parse(JSON.stringify(YW.packRun(R, '2026-12-14')));
  assert.equal(YW.unpackRun(r, DATA, st).gid, g.id);
  st = doRev(st, g.id, '2026-12-14');
  assert.equal(YW.unpackRun(r, DATA, st), null, '这次复习已经做过了');
});

test('老用户的进度照样能用：以前存的没有排期，打开后错词本、星星都在', () => {
  assert.match(HTML, /const KEY = 'yuwen-tingxie-v1'/);
  assert.match(HTML, /perDay: 10, intervals: \[1, 2, 4, 7, 15, 30\]/);
  assert.match(HTML, /seq: 1, queue: \[\], groups: \[\], sel: \[\], err: \{\}, log: \[\], badSnd: \[\], stars: 0/);
});

test('页面：今天、计划表、词表、错词本、设置都在；自己选课听写也还在', () => {
  for (const t of ["['home', '今天']", "['plan', '计划表']", "['list', '词表']", "['err', '错词本']", "['set', '设置']"]) assert.ok(HTML.includes(t), t);
  for (const a of ['setup', 'goDay', 'nextStep', 'goNew', 'goErr', 'go', 'addLes', 'addAll', 'per', 'preset']) assert.match(HTML, new RegExp(`data-a="${a}"`), a);
  assert.match(HTML, /自己选课听写/);
});

test('三科对功能：每天几个、复习节奏、计划表，英语单词、英语句子、语文都要有', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    for (const x of ['data-a="per"', 'data-a="preset"', '计划表', 'intervals: [1, 2, 4, 7, 15, 30]', '未来两周']) assert.ok(h.includes(x), `${f} 少了 ${x}`);
  }
});

test('待学的空了：接着排从哪一课开始（学过的最后一课后面，第一个还有新词的课）', () => {
  const L = DATA.lessons, g = ids => ({ queue: [], groups: [{ id: 'g1', ws: L.filter(l => ids.includes(l.id)).flatMap(l => l.words.map(x => x[0])) }] }), all = L.map(l => l.id);
  assert.equal(YW.nextLesson(DATA, { queue: [], groups: [] }), all[0], '什么都没学过：第 1 课');
  assert.equal(YW.nextLesson(DATA, g(all.slice(0, 3))), all[3], '学了前 3 课：第 4 个');
  assert.equal(YW.nextLesson(DATA, g([all[5]])), all[6], '从中间学起的：接着往后');
  assert.equal(YW.nextLesson(DATA, g([all.at(-1)])), all[0], '后面没有了：回到前面没学过的');
  const half = g([all[0]]); half.groups[0].ws.pop(); assert.equal(YW.nextLesson(DATA, half), all[0], '这一课还剩几个：从这一课接着');
  assert.equal(YW.nextLesson(DATA, g(all)), '', '全部学过了');
});
