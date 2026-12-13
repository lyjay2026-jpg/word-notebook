// 网站更新以后，家里人什么都不用做：打开就是新的，新旧文件不混，正在写的时候不打断
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serve, launch, open, until } from './kit.mjs';
import { stamp, PAGES } from '../../tools/stamp.mjs';

let B, W; before(async () => { W = await serve(); B = await launch(); }); after(async () => { await B.close(); W.close(); });
// 第 n 版：每个 js 末尾记一下自己是第几版，页面照样盖版本号
const release = n => {
  const js = (p, b) => (/^js\//.test(p) ? b + `\n;(window.REL = window.REL || {})['${p}'] = ${n};` : b);
  W.net.age = 600; W.net.patch = (p, b) => (PAGES.includes(p) ? stamp(String(b), f => js(f, readFileSync(join(ROOT, f)))) : js(p, b));
};
const rel = p => p.evaluate(() => [...new Set(Object.values(window.REL))].join()).catch(() => '');
const later = p => p.evaluate(() => { T.leave(true); const n = Date.now; Date.now = () => n() + 6e5; T.leave(false); });
const url = pg => W.url + pg + '?today=2026-12-14', YK = 'yuwen-tingxie-v1';
// 数一共加载了几次页面
const loads = p => { const c = { n: 0 }; p.on('load', () => c.n++); return c; };

for (const pg of PAGES) test(`${pg}：刚更新就打开，自己换成新的，所有文件都是新的，只刷新一次`, { timeout: 3e4 }, async () => {
  release(1); const p = await open(B, url(pg)); await until(async () => (await rel(p)) === '1', 5000, '旧版');
  release(2); const c = loads(p); await p.goto(url(pg)); await until(async () => (await rel(p)) === '2', 8000, '新版'); await p.waitForTimeout(1200);
  assert.ok(c.n <= 2, '加载了 ' + c.n + ' 次'); assert.equal(await rel(p), '2'); assert.ok(await p.locator('#tabs button').count() > 0); assert.deepEqual(p.errs, []); await p.context().close();
});

test('网页一直开着：离开一会儿回来不动，离开久了回来自己换新', { timeout: 3e4 }, async () => {
  release(1); const p = await open(B, url('yuwen.html')); await p.waitForTimeout(500); release(2);
  await p.evaluate(() => { T.leave(true); T.leave(false); }); await p.waitForTimeout(800); assert.equal(await rel(p), '1');
  await later(p); await until(async () => (await rel(p)) === '2', 8000, '新版'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('正在听写：不打断；写到哪还在哪，退出以后下次回来再换，进度不丢', { timeout: 4e4 }, async () => {
  release(1); const p = await open(B, url('yuwen.html'), { [YK]: { v: 1, seq: 1, settings: { mode: 'listen', write: 'paper', order: 'seq', reps: 1, gap: 0, sfx: true, voice: 'tt', perDay: 10, intervals: [1, 2, 4, 7, 15, 30] }, queue: [], groups: [], sel: [], err: {}, log: [], stars: 7 } });
  await p.act('setup'); await p.act('goDay'); await p.act('lookOk'); await p.act('next'); await p.act('next'); release(2);
  await later(p); await p.waitForTimeout(1200); assert.equal(await rel(p), '1'); assert.match(await p.text('#ses'), /第 3 个/);
  await p.act('quit'); await p.locator('#dlg-yes').click(); await later(p); await until(async () => (await rel(p)) === '2', 8000, '新版');
  await p.act('resume'); await until(async () => /第 3 个/.test(await p.text('#ses')), 5000, '还在第 3 个'); const s = await p.get(YK); assert.equal(s.stars, 7); assert.equal(s.queue.length, 250); assert.deepEqual(p.errs, []); await p.context().close();
});

test('打了字还没存：不刷新，字还在', { timeout: 3e4 }, async () => {
  release(1); const p = await open(B, url('index.html')); await p.waitForTimeout(500);
  for (let i = 0, n = await p.locator('#tabs button').count(); i < n && !(await p.locator('textarea').count()); i++) await p.locator('#tabs button').nth(i).click();
  await p.locator('textarea').first().fill('umbrella 伞'); release(2); await later(p); await p.waitForTimeout(1200);
  assert.equal(await rel(p), '1'); assert.equal(await p.locator('textarea').first().inputValue(), 'umbrella 伞'); await p.context().close();
});
