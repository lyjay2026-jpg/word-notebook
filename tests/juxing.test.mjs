// 英语句型（juxing.html）：题库、判对错、每天出题、错题排期。跑：node --test tests/juxing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url), JX = require('../js/juxing-core.js'), JZ = require('../js/juzi-core.js');
const read = p => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const DATA = JSON.parse(read('data/english-3a-juxing.json')), ALL = JX.items(DATA), by = Object.fromEntries(ALL.map(x => [x.id, x])), html = read('juxing.html');

test('82 道题：yn 31、wh 28、same 23，编号按单元和序号', () => {
  assert.deepEqual(JX.TYPES.map(t => ALL.filter(x => x.t === t).length), [31, 28, 23]);
  assert.equal(new Set(ALL.map(x => x.id)).size, 82); assert.equal(ALL[0].id, '1-yn1'); assert.equal(by['9-same2'].w, "I'm happy to see you again.");
  assert.deepEqual(JX.checkData(DATA), []);
});

test('标准答案、每个也算对的写法都判对（不打标点、全小写也对）；抄原句都判错', () => {
  let n = 0;
  for (const x of ALL) {
    for (const a of [x.w, ...x.alt]) { n++; for (const s of [a, JZ.bare(a), JZ.bare(a).toLowerCase()]) assert.equal(JX.judge(s, x).ok, true, x.id + ' ' + s); }
    for (const s of [JX.plain(x.q), JZ.bare(JX.plain(x.q)), JX.plain(x.q).replace(/\.$/, '?')]) assert.equal(JX.judge(s, x).ok, false, x.id + ' 抄原句 ' + s);
  }
  assert.equal(n, 116);
  for (const x of ALL) for (const a of [x.w, ...x.alt]) assert.equal(JX.wrote(JZ.bare(a), x), a, '写对以后显示自己写的那种：' + x.id);
});

test('yn 题漏掉 Do / Does、动词没变回原形：判错，方法里说清楚', () => {
  const V = { has: 'have', comes: 'come', likes: 'like', brings: 'bring' }; let miss = 0, verb = 0;
  for (const x of ALL.filter(x => x.t === 'yn' && /^(do|does)$/.test(x.k))) {
    for (const a of [x.w, ...x.alt]) { miss++; assert.equal(JX.judge(a.replace(/^(Do|Does) /, ''), x).ok, false, x.id + ' 漏了 ' + a); assert.equal(JX.judge(a.replace(/^Do /, 'Does ').replace(/^Does /, m => (/^Do /.test(a) ? m : 'Do ')), x).ok, false, x.id + ' Do / Does 用反'); }
    if (x.k === 'does') { const w = Object.keys(V).find(v => new RegExp('\\b' + v + '\\b').test(x.q)); assert.ok(w, x.q); verb++; const s = x.w.replace(new RegExp('\\b' + V[w] + '\\b'), w); assert.notEqual(s, x.w); assert.equal(JX.judge(s, x).ok, false, s); }
    const h = JX.hint(x, DATA.tips); assert.match(h[0], x.k === 'does' ? /请 Does 放最前面，动词变回原样/ : /请 Do 放最前面/);
  }
  assert.deepEqual([miss, verb], [14, 4]);
});

test('第一次错给的方法：不带答案；题里有 I、we、my 的多说一句', () => {
  for (const x of ALL) {
    const h = JX.hint(x, DATA.tips); assert.ok(h[0].length > 4, x.id);
    for (const a of [x.w, ...x.alt]) assert.ok(!h.join('').includes(JZ.bare(a)), x.id + ' 方法里有答案');
    assert.equal(h.length === 2, x.t !== 'same' && /\b(I|I'm|We|We're|we|my|My)\b/.test(x.q), x.id + ' ' + x.q);
    if (h[1]) assert.equal(h[1], '问别人的时候，I 和 we 变成 you，my 变成 your。');
  }
});

test('划线：wh 每题正好一处，画出来没有方括号；别的题没有', () => {
  for (const x of ALL) { const p = JX.parts(x.q), u = p.filter(y => y.ul); assert.equal(u.length, x.t === 'wh' ? 1 : 0, x.id); assert.ok(!/[[\]]/.test(p.map(y => y.s).join('')), x.id); assert.equal(p.map(y => y.s).join(''), JX.plain(x.q)); if (x.t === 'wh') assert.ok(u[0].s.trim()); }
});

test('第二次错：标出不同的词', () => {
  const bad = (a, b) => JX.diff(a, b).filter(x => x.bad).map(x => x.s);
  assert.deepEqual(bad('You want to speak English well', 'Do you want to speak English well?'), ['Do']);
  assert.deepEqual(bad('Does it has green leaves?', 'Does it have green leaves?'), ['have']);
  assert.deepEqual(bad('is this james', 'Is this James?'), []);
  assert.deepEqual(bad('', 'Is this ice?'), ['Is', 'this', 'ice?']);
});

test('方法卡：三步，最后一步就是对的句子，要点的词在句子里只有一个', () => {
  const S = w => w.map(x => x[1]).join(' ').replace(/ ([.?])$/, '$1'), want = { yn: 'Is he good at running?', wh: 'Where is he from?', same: 'I can see lots of flowers.' };
  for (const t of JX.TYPES) { const C = JX.CARDS[t]; assert.equal(C.steps.length, 3); assert.equal(S(C.steps[2].w), want[t]); assert.equal(C.tap.q.split(' ').filter(x => x === C.tap.ok).length, 1); C.steps.forEach(s => { assert.equal(new Set(s.w.map(x => x[0])).size, s.w.length, '词的编号不重复'); s.hot.forEach(k => assert.ok(s.w.some(x => x[0] === k), k)); }); }
});

const days = (st, unit, n, wrong = () => false, from = '2026-12-14') => { const out = []; for (let i = 0, d = from; i < n; i++, d = JX.addDays(d, 1)) { const ids = JX.pick(ALL, st, d, unit); out.push({ d, ids }); ids.forEach(id => JX.mark(st, id, !wrong(id, i), d)); st.n++; } return out; };

test('选第 3 单元连做 7 天：每天 6 题、不重复、只有 Unit 1–3、三类都有', () => {
  for (const f of [() => false, () => true, (id, i) => (id.length + i) % 3 === 0]) for (const x of days(JX.DEF(), 3, 7, f)) {
    assert.equal(new Set(x.ids).size, 6, x.d); assert.ok(x.ids.every(id => by[id].u <= 3), x.ids.join()); assert.equal(new Set(x.ids.map(id => by[id].t)).size, 3, x.d + ' ' + x.ids.join());
  }
  for (let u = 1; u <= 9; u++) for (const x of days(JX.DEF(), u, 3)) { assert.equal(new Set(x.ids.map(id => by[id].t)).size, 3); assert.ok(x.ids.every(id => by[id].u <= u)); assert.equal(x.ids.length, 6); }
});

test('故意错 3 题：第 1、2、4、7 天出现，排在最前面，第 7 天答对就不再出', () => {
  const st = JX.DEF(), bad = JX.pick(ALL, st, '2026-12-14', 3).slice(1, 4), log = days(st, 3, 15, (id, i) => i === 0 && bad.includes(id));
  for (const id of bad) assert.equal(st.reviews[id], undefined);
  const seen = log.map((x, i) => (i && bad.every(id => x.ids.slice(0, 3).includes(id)) ? i : 0)).filter(Boolean); assert.deepEqual(seen, [1, 2, 4, 7]);
  // 第 7 天以前，没到日子的那几天不出
  for (const i of [3, 5, 6]) assert.ok(!log[i].ids.some(id => bad.includes(id)), '第 ' + i + ' 天');
  // 又做错：从头排
  const s2 = JX.DEF(); JX.mark(s2, '1-yn1', false, '2026-12-14'); JX.mark(s2, '1-yn1', true, '2026-12-15'); assert.deepEqual(s2.reviews['1-yn1'], { due: '2026-12-16', stage: 1 }); JX.mark(s2, '1-yn1', false, '2026-12-16'); assert.deepEqual(s2.reviews['1-yn1'], { due: '2026-12-17', stage: 0 });
  // 没到日子提前练对了，不动排期；跨年日期也对
  JX.mark(s2, '1-yn1', true, '2026-12-16'); assert.deepEqual(s2.reviews['1-yn1'], { due: '2026-12-17', stage: 0 }); assert.equal(JX.addDays('2026-12-31', 1), '2027-01-01');
});

test('单独选一类：只出这一类；星星和计算练习一样；要多练的是错得最多的那一类', () => {
  for (const t of JX.TYPES) { const ids = JX.pick(ALL, JX.DEF(), '2026-12-14', 2, t); assert.equal(ids.length, 6); assert.ok(ids.every(id => by[id].t === t && by[id].u <= 2)); }
  const SX = require('../js/shuxue-core.js'); for (let n = 1; n <= 6; n++) for (let r = 0; r <= n; r++) assert.equal(JX.starsFor(n, r), SX.starsFor(n, r));
  const L = (...a) => a.map(([t, ok]) => ({ t, ok })); assert.deepEqual(JX.weak(L(['yn', 1], ['yn', 1], ['wh', 0], ['wh', 1], ['same', 0], ['same', 0])), ['same']); assert.deepEqual(JX.weak(L(['yn', 1])), []); assert.deepEqual(JX.weak(L(['yn', 0], ['wh', 0], ['same', 1])), ['yn', 'wh']);
});

test('存的进度：键名、格式检查', () => {
  assert.ok(html.includes("const KEY = 'juxing-v1', RKEY = KEY + '-run'"));
  assert.equal(JX.valid(JX.DEF()), true); const st = JX.DEF(); days(st, 3, 5, (id, i) => i < 2); assert.equal(JX.valid(JSON.parse(JSON.stringify(st))), true);
  for (const bad of [null, [], {}, { v: 1 }, { ...JX.DEF(), v: 2 }, { ...JX.DEF(), reviews: [] }, { ...JX.DEF(), reviews: { a: { due: 'x', stage: 0 } } }, { ...JX.DEF(), reviews: { a: { due: '2026-12-14', stage: 9 } } }, { ...JX.DEF(), mode: 'x' }, { ...JX.DEF(), days: { a: 1 } }, { ...JX.DEF(), stars: '3' }]) assert.equal(JX.valid(bad), false, JSON.stringify(bad));
  assert.equal(Object.keys(JX.DEF()).join(), 'v,unit,mode,cards,seen,reviews,days,stars,n');
});
