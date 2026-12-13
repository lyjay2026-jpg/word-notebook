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
const doNew = (st, day, wrong = []) => { const c = YW.plan(st)[0]; const ws = st.queue.slice(c.s, c.s + c.n).map(x => x.w); return Object.assign({}, st, YW.finishGroup(st, { kind: 'new' }, ws.map(w => ({ w, l: c.l, ok: !wrong.includes(w) })), day)); };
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

test('每天一组：同一课放一起，超过每天的量就平均分（第 1 课 11 个，每天 10 个 → 6 + 5）', () => {
  const st = start(['1', '2']);
  const p = YW.plan(st);
  assert.deepEqual(p.map(c => [c.l, c.n, c.p, c.of]), [['1', 6, 1, 2], ['1', 5, 2, 2], ['2', 10, 1, 1]]);
  assert.equal(p.reduce((n, c) => n + c.n, 0), 21);
});

test('每天一组：全部 250 个词排下来一个不多一个不少，每组都不超过每天的量', () => {
  for (const per of [3, 5, 10, 15, 30]) {
    const st = start(DATA.lessons.map(l => l.id), per), p = YW.plan(st);
    assert.equal(p.reduce((n, c) => n + c.n, 0), 250);
    let s = 0;
    for (const c of p) { assert.ok(c.n >= 1 && c.n <= per, `${per}：${c.n}`); assert.equal(c.s, s); s += c.n; assert.ok(st.queue.slice(c.s, c.s + c.n).every(x => x.l === c.l)); }
  }
});

test('学完第一部分以后，第二部分还是「第 2 部分，共 2 部分」', () => {
  let st = start(['1', '2']);
  st = doNew(st, '2026-12-13');
  assert.deepEqual([YW.plan(st)[0].n, YW.plan(st)[0].p, YW.plan(st)[0].of], [5, 2, 2]);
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
  assert.equal(T.due.length, 0); assert.equal(T.fresh.length, 6); assert.equal(T.learnedToday, false);
  st = doNew(st, '2026-12-13');
  T = YW.tasks(st, DATA, '2026-12-13');
  assert.equal(T.learnedToday, true); assert.equal(T.due.length, 0);
  T = YW.tasks(st, DATA, '2026-12-14');
  assert.equal(T.due.length, 1); assert.equal(T.learnedToday, false); assert.equal(T.fresh.length, 5);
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
  assert.deepEqual([f[1].review, f[1].fresh], [6, 5], '明天：复习 6 个 + 新词 5 个');
  assert.deepEqual([f[2].review, f[2].fresh], [11, 10], '后天：第一组第 2 次 6 个 + 第二组第 1 次 5 个');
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
  assert.match(HTML, /seq: 1, queue: \[\], groups: \[\], sel: \[\], err: \{\}, log: \[\], stars: 0/);
});

test('页面：今天、计划表、词表、错词本、设置都在；自己选课听写也还在', () => {
  for (const t of ["['home', '今天']", "['plan', '计划表']", "['list', '词表']", "['err', '错词本']", "['set', '设置']"]) assert.ok(HTML.includes(t), t);
  for (const a of ['goNew', 'goRev', 'goErr', 'go', 'addLes', 'addAll', 'per', 'preset']) assert.match(HTML, new RegExp(`data-a="${a}"`), a);
  assert.match(HTML, /自己选课听写/);
});

test('三科对功能：每天几个、复习节奏、计划表，英语单词、英语句子、语文都要有', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    for (const x of ['data-a="per"', 'data-a="preset"', '计划表', 'intervals: [1, 2, 4, 7, 15, 30]', '未来两周']) assert.ok(h.includes(x), `${f} 少了 ${x}`);
  }
});
