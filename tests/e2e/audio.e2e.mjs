// 换了新录音，孩子那边马上就是新的：录音在浏览器里存一年也不怕。跑法：npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT, serve, launch, launchDisk, open, until } from './kit.mjs';
import { hashOf } from '../../tools/audio-manifest.mjs';

let B, W; before(async () => { W = await serve(); B = await launch(); }); after(async () => { await B.close(); W.close(); });
const F = 'audio/5c71-5761.m4a', NEW = readFileSync(join(ROOT, 'audio/5b66-6821.m4a')), H0 = hashOf(readFileSync(join(ROOT, F))), H1 = hashOf(NEW);
const url = () => W.url + 'yuwen.html?today=2026-12-17';
// 山坡换了一个新录音：文件名一样，内容和清单变了
const swap = (p, b) => (p === F ? NEW : p === 'audio/manifest.json' ? String(b).replace(H0, H1) : b);
const heard = async p => (await p.logs()).filter(x => x.ok).length;
const listen = async p => { const n = await heard(p); await p.act('tab', '[data-v="set"]'); await p.act('say', '[data-w="山坡"]'); await until(async () => (await heard(p)) > n, 8000, '读出来'); };
const asked = () => W.net.log.filter(x => x.startsWith(F));

test('录音和清单都让浏览器存一年：换了录音，关掉再打开，听到的是新的', { timeout: 6e4 }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wk-')); W.net.age = 31536000; W.net.patch = null; W.net.log.length = 0;
  let cx = await launchDisk(dir), p = await open(cx, url()); await listen(p); await p.waitForTimeout(1200); await cx.close(); assert.equal(asked().length, 1);
  cx = await launchDisk(dir); p = await open(cx, url()); await listen(p); await p.waitForTimeout(300); await cx.close(); assert.equal(asked().length, 1, '没换录音：用存着的，不重新下载');
  W.net.patch = swap; cx = await launchDisk(dir); p = await open(cx, url()); await listen(p); await cx.close();
  assert.deepEqual(asked(), [F + '?v=' + H0, F + '?v=' + H1], '换了以后，去拿了新的'); W.net.patch = null; W.net.age = 0; rmSync(dir, { recursive: true, force: true });
});

test('网页一直开着：离开再回来，也会看一眼清单，读的是新录音', { timeout: 3e4 }, async () => {
  W.net.patch = null; W.net.log.length = 0; const p = await open(B, url()); await listen(p); W.net.patch = swap;
  await p.evaluate(() => { T.leave(true); T.leave(false); }); await p.waitForTimeout(500); await listen(p);
  assert.equal(asked().at(-1), F + '?v=' + H1); assert.deepEqual(p.errs, []); await p.context().close(); W.net.patch = null;
});

test('清单拿不到：按老办法用文件名读，不会没声音', { timeout: 3e4 }, async () => {
  for (const how of ['404', '坏的', '一直不回']) {
    W.net.log.length = 0; 
    const cx = await B.newContext({ hasTouch: true, locale: 'zh-CN' }); await cx.route('**/audio/manifest.json', r => (how === '404' ? r.fulfill({ status: 404 }) : how === '坏的' ? r.fulfill({ body: '<html>' }) : undefined));
    const q = await open(cx, url()); await listen(q); assert.deepEqual(asked(), [F], how); assert.deepEqual(q.errs, [], how); await cx.close();
  }
});
