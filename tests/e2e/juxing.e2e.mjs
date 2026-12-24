// 英语句型（juxing.html）从头走到尾，用 WebKit。单独跑：node --test tests/e2e/juxing.e2e.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { launch, open, serve, until, ROOT } from './kit.mjs';
const require = createRequire(import.meta.url), JX = require('../../js/juxing-core.js'), JZ = require('../../js/juzi-core.js');
const DATA = JSON.parse(readFileSync(ROOT + '/data/english-3a-juxing.json', 'utf8')), ALL = JX.items(DATA), by = Object.fromEntries(ALL.map(x => [x.id, x]));
const K = 'juxing-v1', R = K + '-run', DAY = '2026-12-14', LAND = { width: 1024, height: 768 }, PORT = { width: 768, height: 1024 }, cards = { yn: true, wh: true, same: true };
let W, B; before(async () => { W = await serve(); B = await launch(); }); after(async () => { await B.close(); W.close(); });
const url = (d = DAY) => W.url + 'juxing.html?today=' + d, base = o => ({ [K]: { ...JX.DEF(), unit: 3, cards, ...o } });
const runOf = (ids, o) => ({ [R]: { v: 1, day: DAY, only: '', unit: 9, mode: 'type', ids, i: 0, phase: 'ask', sub: 'ask', tries: 0, typed: '', wrongTyped: '', note: '', first: {}, marks: {}, card: null, open: true, ...o } });
const cur = async p => { const r = await p.get(R); return r && by[r.ids[r.i]]; };
const type = async (p, s) => { await p.keyboard.type(JZ.bare(s)); await p.keyboard.press('Enter'); };
const ses = p => p.text('#ses');
const over = p => p.evaluate(() => {
  const bad = []; if (document.documentElement.scrollWidth > innerWidth) bad.push('左右能滑');
  const m = document.querySelector('.s-mid'); if (m && !m.querySelector('.chk') && m.scrollHeight > m.clientHeight + 1) bad.push('中间放不下 ' + m.scrollHeight + '/' + m.clientHeight);
  document.querySelectorAll('#ses button:not(:disabled), #ses .q, #ses .sl, #ses .itip').forEach(e => { if (e.closest('.chk')) return; const r = e.getBoundingClientRect(); if (r.left < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1) bad.push('出界 ' + e.className); });
  const a = Array.from(document.querySelectorAll('#ses .s-mid > *, #ses .kb, #ses .s-bot')).map(e => [e, e.getBoundingClientRect()]).filter(x => x[1].height);
  for (let i = 1; i < a.length; i++) if (a[i][1].top < a[i - 1][1].bottom - 1) bad.push('挡住了 ' + a[i - 1][0].className + ' / ' + a[i][0].className);
  return bad;
});
// 过方法卡：先故意点错一下，再点对的
async function passCard(p, t) {
  const C = JX.CARDS[t];
  for (const s of C.steps) { assert.ok((await ses(p)).includes(s.say), s.say); await p.act('cardNext'); await p.waitForTimeout(60); }
  assert.ok(await p.locator('[data-a="cardGo"]').isDisabled(), '没点对之前不能开始');
  const words = C.tap.q.split(' '), wrong = words.findIndex(x => x !== C.tap.ok);
  await p.act('tapw', `[data-i="${wrong}"]`); assert.ok(await p.locator('[data-a="cardGo"]').isDisabled(), '点错了还不能开始');
  await p.act('tapw', `[data-i="${words.indexOf(C.tap.ok)}"]`); await p.act('cardGo');
}
// 做完一整轮。plan(题) 返回这一题错几次（0、1、2）
async function doAll(p, plan = () => 0) {
  const seen = [], shown = [];
  for (;;) {
    const r = await p.get(R); if (!r) break;
    const it = by[r.ids[r.i]];
    if (r.phase === 'card') { shown.push(r.card.t); await passCard(p, r.card.t); continue; }
    if (r.sub === 'right') { await p.waitForTimeout(80); continue; }
    seen.push(it.id); const bad = plan(it, seen.length - 1), copy = [it.w, ...it.alt].map(JZ.bare);
    assert.ok(await p.evaluate(() => document.body.classList.contains('in-ses')));
    for (let k = 0; k < bad; k++) {
      await type(p, k ? ' x' : JX.plain(it.q)); const tx = await ses(p), an = copy.some(c => tx.includes(c));
      if (k === 0) { assert.equal(an, false, '第一次错不给答案：' + tx); for (const h of JX.hint(it, DATA.tips)) assert.ok(tx.includes(h), '给方法：' + h); }
      else { assert.equal(an, true, '第二次错给答案：' + tx); assert.ok(tx.includes('照着打一遍')); assert.ok(await p.locator('.sl.model b').count(), '标出不同的词'); }
    }
    if (bad === 1) for (let i = 0; i < 90; i++) await p.keyboard.press('Backspace');
    await type(p, it.w);
    await until(async () => { const x = await p.get(R); return !x || x.i !== r.i || x.phase !== 'ask'; }, 6000, '下一题');
  }
  return { seen, shown };
}

test('第一次用：选单元 → 每类先看方法卡 → 6 题 → 结果页（对了几题、要多练哪类、鼓励、星星）', async () => {
  const p = await open(B, url(), {}, LAND);
  await p.act('start'); assert.ok((await p.text('#toast')).includes('先选')); assert.equal(await p.get(R), null, '没选单元不开始');
  await p.act('unit', '[data-v="3"]'); await p.act('start');
  const { seen, shown } = await doAll(p, it => (it.t === 'wh' ? 2 : 0));
  assert.equal(seen.length, 6); assert.deepEqual([...shown].sort(), ['same', 'wh', 'yn']);
  const tx = await ses(p), st = await p.get(K), nwh = seen.filter(id => by[id].t === 'wh').length, r = 6 - nwh, s = JX.starsFor(6, r);
  assert.ok(tx.includes(`6 题，一次做对 ${r} 题`), tx); assert.ok(tx.includes('要多练：对划线部分提问'), tx); assert.ok((await p.text('.cheer')).length > 4);
  assert.equal(st.stars, s); assert.equal(await p.locator('.stars span:not(.no)').count(), s); assert.equal(Object.keys(st.reviews).length, nwh); assert.deepEqual(st.cards, cards);
  await p.act('close'); assert.equal(await p.evaluate(() => document.body.classList.contains('in-ses')), false); assert.ok((await p.text('#app')).includes('今天的 6 题做完了')); assert.deepEqual(p.errs, []); await p.context().close();
});

test('写在本子上：从头到尾，错的点红，给方法；答案里的问号有颜色', async () => {
  const p = await open(B, url(), base({ mode: 'paper' }), PORT); await p.act('start');
  const ids = (await p.get(R)).ids; for (let i = 0; i < 6; i++) { const tx = await ses(p), it = by[ids[i]]; assert.ok(tx.includes('第 ' + (i + 1) + ' 题')); assert.ok(tx.includes(it.zh)); assert.ok(![it.w, ...it.alt].some(a => tx.includes(JZ.bare(a))), '没提前露答案'); if (i === 2) { await p.act('pprev'); assert.ok((await ses(p)).includes('第 2 题')); await p.act('pnext'); } await p.act('pnext'); }
  const q = ids.filter(id => by[id].t !== 'same'), bad = q[0]; assert.ok((await ses(p)).includes('对答案')); await p.act('mark', `[data-id="${bad}"]`);
  assert.ok((await ses(p)).includes(JX.hint(by[bad], DATA.tips)[0])); assert.equal(await p.locator('.crow .en .qm').count(), ids.filter(id => by[id].w.endsWith('?')).length);
  const c = await p.evaluate(() => [getComputedStyle(document.querySelector('.crow .qm')).color, getComputedStyle(document.querySelector('.crow .en')).color]); assert.notEqual(c[0], c[1]);
  await p.act('checked'); assert.ok((await ses(p)).includes('一次做对 5 题')); const st = await p.get(K); assert.deepEqual(Object.keys(st.reviews), [bad]); assert.equal(st.stars, 2); assert.deepEqual(p.errs, []); await p.context().close();
});

test('单独练一类：6 题都是这一类；随时能看方法，看完回到原题，写了一半的还在', async () => {
  for (const [t, size] of [['yn', LAND], ['wh', PORT], ['same', LAND]]) {
    const p = await open(B, url(), base({ unit: 9 }), size); await p.act('start', `[data-v="${t}"]`); const ids = (await p.get(R)).ids; assert.equal(ids.length, 6); assert.ok(ids.every(id => by[id].t === t));
    await p.keyboard.type('Wha'); await p.act('how'); assert.ok((await ses(p)).includes(JX.CARDS[t].steps[0].say)); assert.ok((await ses(p)).includes(JX.hint(by[ids[0]], DATA.tips)[0])); await p.act('cardNext'); await p.act('cardBack');
    assert.equal(await p.text('#typed'), 'Wha'); assert.equal((await cur(p)).id, ids[0]); assert.deepEqual((await p.get(K)).reviews, {}, '看方法不算错'); assert.deepEqual(p.errs, []); await p.context().close();
  }
});

test('82 道题一道道打开（横屏、竖屏）：划线的有下划线、没有方括号、同义句有提示词；做错两次也不挡、不出界', { timeout: 6e5 }, async () => {
  await Promise.all([LAND, PORT].map(async size => {
    const p = await open(B, url(), { ...base({ unit: 9 }), ...runOf(ALL.map(x => x.id), {}) }, size);
    for (let i = 0; i < ALL.length; i++) {
      const it = ALL[i]; assert.equal((await cur(p)).id, it.id); const tx = await ses(p); assert.ok(!/[[\]]/.test(tx), it.id + ' 有方括号'); assert.ok(tx.includes(it.zh), it.id);
      assert.equal(await p.text('.q'), JX.plain(it.q)); const u = await p.locator('.q u').allInnerTexts(); assert.deepEqual(u, it.t === 'wh' ? [it.q.match(/\[(.+)\]/)[1]] : [], it.id);
      if (u.length) assert.ok((await p.evaluate(() => getComputedStyle(document.querySelector('.q u')).textDecorationLine)).includes('underline'));
      if (it.t === 'same') assert.ok(tx.includes(it.k), it.id + ' 提示词');
      const o = [await over(p)]; await type(p, JX.plain(it.q)); o.push(await over(p)); await type(p, ' x'); o.push(await over(p)); assert.deepEqual(o, [[], [], []], it.id + ' ' + size.width);
      assert.ok((await p.text('.sl.model')).includes(it.w)); await type(p, it.w);
    }
    assert.ok((await ses(p)).includes('82 题，一次做对 0 题')); assert.deepEqual(p.errs, []); await p.context().close();
  }));
});

test('选第 3 单元用假日期连做：只出 Unit 1–3，每天三类都有；错的 3 题第 1、2、4、7 天出现，之后不再出', { timeout: 6e5 }, async () => {
  const p = await open(B, url(), base({ cards: {} }), LAND), log = []; let bad = null;
  // 「写对啦」本来停 1.5 秒，12 天要等两分钟，这里缩短（真的时长第一条测试走过）
  await p.addInitScript(() => { const t = window.setTimeout; window.setTimeout = (f, ms, ...a) => t(f, ms === 1500 || ms === 3000 ? 20 : ms, ...a); }); await p.reload(); await until(() => p.locator('[data-a="unit"].on').count(), 5000, '题库');
  for (let i = 0; i < 12; i++) {
    const d = JX.addDays(DAY, i); if (i) { await p.goto(url(d)); await p.waitForSelector('[data-a="start"]'); await until(() => p.locator('[data-a="unit"].on').count(), 5000, '题库'); }
    await p.act('start'); const { seen } = await doAll(p, (it, k) => (i === 0 && k < 3 ? 2 : 0)); if (!i) bad = seen.slice(0, 3); log.push(seen); await p.act('close');
  }
  log.forEach((ids, i) => { assert.equal(ids.length, 6); assert.ok(ids.every(id => by[id].u <= 3), i + ' ' + ids); assert.equal(new Set(ids.map(id => by[id].t)).size, 3, '第 ' + i + ' 天 ' + ids); });
  for (const id of bad) assert.deepEqual(log.map((x, i) => (i && x.includes(id) ? i : 0)).filter(x => x && x <= 7), [1, 2, 4, 7], id);
  for (const i of [1, 2, 4, 7]) assert.deepEqual([...log[i].slice(0, 3)].sort(), [...bad].sort(), '错题先出');
  const st = await p.get(K); assert.deepEqual(st.reviews, {}, '第 7 天答对就毕业了'); assert.equal(Object.keys(st.days).length, 12); assert.deepEqual(p.errs, []); await p.context().close();
});

test('做到一半刷新、锁屏、退出再进来：还在原来那一题，写了一半的字也在', async () => {
  for (const mode of ['type', 'paper']) {
    const p = await open(B, url(), base({ mode }), LAND); await p.act('start'); const ids = (await p.get(R)).ids;
    if (mode === 'type') { await type(p, by[ids[0]].w); await until(async () => (await p.get(R)).i === 1, 6000, '第 2 题'); await p.keyboard.type('Is he'); } else await p.act('pnext');
    const same = async what => { const r = await p.get(R); assert.equal(r.i, 1, what); assert.deepEqual(r.ids, ids, what); const tx = await ses(p); assert.ok(tx.includes(by[ids[1]].zh), what); if (mode === 'type') assert.equal(await p.text('#typed'), 'Is he', what); };
    await p.evaluate(() => { T.leave(true); T.leave(false); }); await same('锁屏');
    await p.reload(); await until(() => p.locator('#ses .s-wrap').count(), 5000, '自己回到题目'); await same('刷新');
    await p.act('quit'); await p.locator('#dlg-yes').click(); assert.ok((await p.text('#app')).includes('上次没做完')); await p.goto(W.url + 'index.html?today=' + DAY); await p.waitForSelector('#tabs button'); await p.goto(url()); await until(() => p.locator('[data-a="resume"]').count(), 5000, '接着做'); await p.act('resume'); await same('退出再进来');
    if (mode === 'type') { await type(p, ' x'); await type(p, ' x'); await p.reload(); await until(() => p.locator('.sl.model').count(), 5000, '回到照着打'); assert.ok((await ses(p)).includes('照着打一遍')); assert.deepEqual(Object.keys((await p.get(K)).reviews), [ids[1]]); }
    assert.deepEqual(p.errs, []); await p.context().close();
  }
});

test('坏掉的记录不会报错，也不会盖掉原来的进度；题目没加载出来能再试', async () => {
  for (const bad of ['坏的', '{"v":2}', '{"v":1,"reviews":[]}']) { const p = await open(B, url(), { [K]: bad }, LAND); await until(() => p.locator('[data-a="unit"]').count(), 5000, '题库'); await p.act('unit', '[data-v="2"]'); assert.equal(await p.evaluate(k => localStorage.getItem(k), K), bad); assert.ok((await p.text('#app')).includes('存不了进度')); assert.deepEqual(p.errs, []); await p.context().close(); }
  for (const r of [{ v: 1 }, { v: 1, ids: ['没有这题'] }, '坏的', { ...runOf(['1-yn1'], { phase: 'card' })[R] }, { ...runOf(['1-yn1'], { i: 5 })[R] }]) { const p = await open(B, url(), { ...base(), [R]: r }, LAND); await until(() => p.locator('[data-a="unit"]').count(), 5000, '题库'); assert.equal(await p.locator('#ses .s-wrap').count(), 0); assert.deepEqual(p.errs, []); await p.context().close(); }
});

test('写了另一种也算对的写法：画面上是自己写的那句，标准答案写在下面', async () => {
  const p = await open(B, url(), { ...base({ unit: 9 }), ...runOf(['1-wh2', '1-yn1']) }, LAND); await p.waitForTimeout(200);
  await type(p, 'where does he come from');
  assert.equal(await p.text('.sl.ok'), 'Where does he come from?'); assert.ok((await ses(p)).includes('这样写也对。标准答案是：Where is he from?'));
  assert.deepEqual((await p.get(K)).reviews, {}); assert.deepEqual(p.errs, []); await p.context().close();
});
