// 语文每天的安排：第一次设置、一个「开始」做到底、第二天的复习和错词、旧数据和旧备份。跑法：npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serve, launch, open, until } from './kit.mjs';

let B, W; before(async () => { W = await serve(); B = await launch(); }); after(async () => { await B.close(); W.close(); });
const YK = 'yuwen-tingxie-v1', LES = JSON.parse(readFileSync(join(ROOT, 'data/yuwen-g3-shang-ciyu.json'), 'utf8')).lessons;
const openYw = (day, store, size) => open(B, W.url + 'yuwen.html?today=' + day, store, size);
const set = { mode: 'listen', write: 'paper', order: 'seq', reps: 1, gap: 0, sfx: true, voice: 'tt', perDay: 10, intervals: [1, 2, 4, 7, 15, 30] };
const blank = { [YK]: { v: 1, seq: 1, settings: set, queue: [], groups: [], sel: [], err: {}, log: [], stars: 0 } };
// 把眼前这一轮写完：wrong 里的词标成错。返回这一轮的词
async function write(p, wrong = []) {
  if (await p.locator('#ses [data-a="lookOk"]').count()) await p.act('lookOk');
  while (!(await p.locator('#ses .chk').count())) { await p.locator('#ses [data-a="next"]').waitFor(); await p.act('next'); }
  const ws = await p.locator('.crow .cw').allInnerTexts();
  for (const w of wrong) await p.locator('.crow', { hasText: w }).click();
  await p.act('finish'); await p.locator('#ses .res-h').waitFor(); return ws;
}
const dump = async p => { const o = {}; for (const k of [YK]) o[k] = await p.get(k); return o; };
const first10 = LES.flatMap(l => l.words.map(x => x[0])).slice(0, 10);

test('第一次打开：一步排好 250 个词；一个「开始」学完 10 个新词；第二天复习、错词、新词一路接下去', { timeout: 12e4 }, async () => {
  let p = await openYw('2026-12-14', blank);
  assert.match(await p.text('#app'), /每天自动安排.*一共 250 个新词，每天 10 个，25 天学完（1月7日/);
  await p.act('setup'); assert.match(await p.text('.day0'), /今天要做的.*今天的新词 10 个.*开始/);
  assert.equal(await p.locator('.day0 button').count(), 1, '只有一个大按钮'); assert.equal((await p.get(YK)).queue.length, 250);
  await p.act('goDay'); assert.deepEqual(await write(p, [first10[0]]), first10);
  assert.equal(await p.locator('[data-a="nextStep"]').count(), 0, '今天没别的了'); await p.act('close');
  assert.match(await p.text('#app'), /今天的任务全部完成.*今天已完成.*学了 10 个新词.*写对 9\/10 ⭐⭐.*明天：复习 10 个词 \+ 新词 10 个/);
  let s = await p.get(YK); assert.equal(s.queue.length, 240); assert.equal(s.stars, 2); assert.equal(s.err[first10[0]].n, 1);
  const store = await dump(p); await p.context().close();

  p = await openYw('2026-12-15', store); assert.match(await p.text('.day0'), /到期复习 10 个.*今天的新词 10 个/);
  await p.act('goDay'); assert.deepEqual(await write(p), first10);
  assert.ok(await p.locator('.cf').count() > 0, '全对撒花'); assert.match(await p.text('[data-a="nextStep"]'), /接着：今天的新词 10 个/);
  await p.act('nextStep'); const two = await write(p); assert.equal(two.length, 10); assert.ok(two.every(w => !first10.includes(w)));
  await p.act('close'); assert.match(await p.text('#app'), /今天的任务全部完成/);
  s = await p.get(YK); assert.equal(s.err[first10[0]].ok, 1, '错词隔天写对算 1 次'); assert.equal(s.queue.length, 230); assert.equal(s.groups.length, 2); assert.deepEqual(p.errs, []);
  await p.act('tab', '[data-v="plan"]'); await p.act('tab', '[data-v="err"]'); assert.match(await p.text('#app'), /对了 1 次，还差 2 次/); assert.deepEqual(p.errs, []);
  await p.context().close();
});

test('做到一半退出：再进来先「接着写」，写完回到今天剩下的', { timeout: 6e4 }, async () => {
  const p = await openYw('2026-12-14', blank); await p.act('setup'); await p.act('goDay'); await p.act('lookOk'); await p.act('next'); await p.act('next');
  await p.reload(); await p.waitForSelector('[data-a="resume"]'); assert.equal(await p.locator('[data-a="goDay"]').count(), 0, '只留「接着写」一个主按钮');
  await p.act('resume'); await until(async () => /第 3 个/.test(await p.text('#ses')), 5000, '回到第 3 个'); assert.equal((await write(p)).length, 10); assert.equal((await p.get(YK)).queue.length, 240); await p.context().close();
});

test('从后面的课开始：前面的不排，词表里还能补', { timeout: 6e4 }, async () => {
  const p = await openYw('2026-12-14', blank); await p.locator('#from').selectOption('24'); assert.match(await p.text('#fromtip'), /一共 38 个新词.*4 天学完（12月17日/);
  await p.act('setup'); assert.equal((await p.get(YK)).queue.length, 38);
  await p.act('tab', '[data-v="list"]'); await p.act('addLes', '[data-id="1"]'); assert.equal((await p.get(YK)).queue.length, 38 + LES[0].words.length); assert.deepEqual(p.errs, []); await p.context().close();
});

test('已经练过的：错词本、记录、星星都在，错词不当新词，明天进复习', { timeout: 6e4 }, async () => {
  const old = structuredClone(blank); Object.assign(old[YK], { stars: 21, sel: ['1'], err: { 山坡: { n: 2, ok: 1, okAt: '2026-12-12', at: '2026-12-10', l: '1' }, 学校: { n: 1, ok: 0, okAt: '', at: '2026-12-12', l: '1' } }, log: [{ d: '2026-12-12', n: 6, bad: 1, m: 'listen', w: 'paper' }] });
  const p = await openYw('2026-12-14', old); assert.match(await p.text('#fromtip'), /一共 248 个新词.*错词本里的 2 个词练过了/);
  await p.act('setup'); const s = await p.get(YK); assert.deepEqual([s.stars, s.log.length, Object.keys(s.err)], [21, 1, ['山坡', '学校']]); assert.ok(s.queue.every(x => x.w !== '山坡' && x.w !== '学校'));
  assert.deepEqual(s.groups.map(g => [g.ws, g.due]), [[['山坡', '学校'], '2026-12-15']]); assert.match(await p.text('.day0'), /错词加练 2 个.*今天的新词 10 个/);
  await p.act('tab', '[data-v="plan"]'); assert.match(await p.text('#app'), /以前练过的词/); assert.deepEqual(p.errs, []); await p.context().close();
});

test('上个版本排好的安排（组里只记一课）照样接着用', { timeout: 6e4 }, async () => {
  const ws = LES[0].words.map(x => x[0]), old = structuredClone(blank);
  Object.assign(old[YK], { seq: 2, queue: LES[1].words.map(x => ({ w: x[0], l: '2' })), groups: [{ id: 'g1', date: '2026-12-13', l: '1', ws, stage: 0, last: '2026-12-13', due: '2026-12-14', hist: [{ d: '2026-12-13', r: ws.length, n: ws.length }] }], log: [{ d: '2026-12-13', n: ws.length, bad: 0, m: 'listen', w: 'paper', k: 'new', gd: '2026-12-13', rd: 0 }], stars: 3 });
  const p = await openYw('2026-12-14', old); assert.equal(await p.locator('[data-a="setup"]').count(), 0); assert.match(await p.text('.day0'), new RegExp(`到期复习 ${ws.length} 个.*今天的新词 10 个`));
  await p.act('tab', '[data-v="plan"]'); assert.match(await p.text('#app'), /第 1 课/); await p.act('tab', '[data-v="home"]');
  await p.act('goDay'); assert.deepEqual(await write(p), ws); assert.equal((await p.get(YK)).groups[0].due, '2026-12-15'); assert.deepEqual(p.errs, []); await p.context().close();
});

// 学过前几课、待学的空了（以前一课一课加的，或者清空过）
const ranOut = n => { const o = structuredClone(blank), ws = LES.slice(0, n).flatMap(l => l.words.map(x => x[0])); Object.assign(o[YK], { seq: 2, stars: 9, groups: [{ id: 'g1', date: '2026-12-10', l: '1', ls: LES.slice(0, n).map(l => l.id), ws, stage: 2, last: '2026-12-12', due: '2026-12-14', hist: [{ d: '2026-12-10', r: ws.length, n: ws.length }] }], err: { 山坡: { n: 1, ok: 2, okAt: '2026-12-13', at: '2026-12-09', l: '1' } }, log: [{ d: '2026-12-12', n: ws.length, bad: 0, m: 'listen', w: 'paper', k: 'rev', gd: '2026-12-10', rd: 2 }] }); return [o, ws]; };
test('学过几课、待学的空了：今天的复习照样在最上面，下面一步把后面的课接着排好', { timeout: 6e4 }, async () => {
  const [store, ws] = ranOut(2), p = await openYw('2026-12-14', store); assert.match(await p.text('.day0'), new RegExp(`到期复习 ${ws.length} 个`));
  assert.match(await p.text('.ob'), /新词用完了.*从哪一课开始/); assert.equal(await p.locator('#from').inputValue(), LES[2].id, '默认接着上次学到的地方'); assert.ok(await p.evaluate(() => document.querySelector('.day0').compareDocumentPosition(document.querySelector('.ob')) & 4), '复习在上面');
  assert.match(await p.text('#fromtip'), new RegExp(`一共 ${250 - ws.length} 个新词`)); await p.act('setup'); const s = await p.get(YK);
  assert.equal(s.queue.length, 250 - ws.length); assert.ok(s.queue.every(x => !ws.includes(x.w)), '学过的不再当新词'); assert.equal(s.groups.length, 1); assert.deepEqual([s.stars, s.log.length, s.err.山坡.n], [9, 1, 1]);
  assert.equal(await p.locator('.ob').count(), 0); assert.match(await p.text('.day0'), /今天的新词 10 个/); assert.deepEqual(p.errs, []); await p.context().close();
});
test('待学的空了：选到一课后面都学过了，就不让点；全部学完了不再出这张卡', { timeout: 6e4 }, async () => {
  const [store] = ranOut(2); store[YK].groups[0].ws = LES.slice(1).flatMap(l => l.words.map(x => x[0])); let p = await openYw('2026-12-14', store); assert.equal(await p.locator('#from').inputValue(), LES[0].id);
  await p.locator('#from').selectOption(LES[4].id); assert.match(await p.text('#fromtip'), /都学过了/); assert.ok(await p.locator('[data-a="setup"]').isDisabled());
  await p.act('tab', '[data-v="list"]'); await p.act('tab', '[data-v="home"]'); assert.ok(await p.locator('[data-a="setup"]').isDisabled(), '去别的标签再回来，还是灰的'); await p.locator('#from').selectOption(LES[0].id); assert.ok(await p.locator('[data-a="setup"]').isEnabled()); assert.deepEqual(p.errs, []); await p.context().close();
  p = await openYw('2026-12-14', ranOut(LES.length)[0]); assert.equal(await p.locator('.ob').count(), 0); assert.ok(!/去词表加一些/.test(await p.text('#app')), '没有可加的了，就不叫人去加'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('从后面的课开始、错词本里又有好几个词：照样提醒前面还有没排的', { timeout: 3e4 }, async () => {
  const o = structuredClone(blank); for (const x of LES[0].words.slice(1)) o[YK].err[x[0]] = { n: 1, ok: 0, okAt: '', at: '2026-12-13', l: '1' };   // 第 1 课只剩 1 个词没练过
  const p = await openYw('2026-12-14', o); assert.ok(!/前面的课不排/.test(await p.text('#fromtip'))); await p.locator('#from').selectOption(LES[1].id); assert.match(await p.text('#fromtip'), /前面的课不排/); await p.context().close();
});

test('自己选课听写在词表里，写完不动每天的安排', { timeout: 6e4 }, async () => {
  const p = await openYw('2026-12-14', blank); await p.act('setup'); assert.equal(await p.locator('[data-a="go"]').count(), 0, '首页上没有了');
  await p.act('tab', '[data-v="list"]'); await p.locator('.free summary').click(); assert.match(await p.text('.free'), /自己选课听写 不影响每天的安排/);
  await p.act('les', '[data-id="5"]'); await p.act('go'); assert.deepEqual(await write(p), LES[2].words.map(x => x[0])); assert.equal(await p.locator('[data-a="nextStep"]').count(), 0);
  const s = await p.get(YK); assert.equal(s.queue.length, 250); assert.equal(s.groups.length, 0); assert.deepEqual(p.errs, []); await p.context().close();
});

test('备份：导出再导入，四科都回得来；以前没有语文的旧备份，导入后语文不动', { timeout: 6e4 }, async () => {
  const p = await openYw('2026-12-14', { ...blank, 'juzi-v1': { v: 1, seq: 1, settings: {}, queue: [], groups: [], sents: {}, days: {}, stars: 5 } }); await p.act('setup'); const before = await p.get(YK);
  const imp = async raw => { await p.goto(W.url + 'index.html?today=2026-12-14#settings'); await p.locator('#file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(raw)) }); await p.locator('#dlg-yes').click(); await p.waitForTimeout(500); };
  const st = { v: 1, seq: 2, settings: { perDay: 10, accent: 'uk', mode: 'type', sfx: true, intervals: [1, 2, 4, 7, 15, 30] }, queue: [{ id: 'w1', w: 'apple', m: '苹果', u: '' }], groups: [], words: {}, days: {}, stars: 8 };
  await imp({ app: 'danci-xiaoben', st, pics: {} }); assert.equal((await p.get('danci-xiaoben-v1')).stars, 8); assert.deepEqual(await p.get(YK), before, '旧备份没有语文，就不动');
  const yw = { ...before, stars: 99 }; await imp({ app: 'danci-xiaoben', st, pics: {}, yuwen: yw, juzi: { ...(await p.get('juzi-v1')), stars: 6 } });
  assert.equal((await p.get(YK)).stars, 99); assert.equal((await p.get('juzi-v1')).stars, 6); await p.goto(W.url + 'yuwen.html?today=2026-12-14'); await p.waitForSelector('.day0'); assert.deepEqual(p.errs, []); await p.context().close();
});

for (const size of [{ width: 375, height: 667 }, { width: 820, height: 1180 }]) test(`六个页面、每个标签都打得开，不横向溢出（${size.width} 宽）`, { timeout: 9e4 }, async () => {
  for (const pg of ['index.html', 'juzi.html', 'juxing.html', 'yuwen.html', 'shuxue.html', 'dazi.html']) {
    const p = await open(B, W.url + pg + '?today=2026-12-14', blank, size);
    for (let i = 0, n = await p.locator('#tabs button').count(); i < n; i++) { await p.locator('#tabs button').nth(i).click(); await p.waitForTimeout(150); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), `${pg} 第 ${i + 1} 个标签溢出`); }
    assert.deepEqual(p.errs, [], pg); await p.context().close();
  }
});
