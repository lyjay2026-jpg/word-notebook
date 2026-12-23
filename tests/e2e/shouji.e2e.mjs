// 收集箱，用苹果的 WebKit 跑：后端是真的代码，Blob 是假的。node --test tests/e2e/shouji.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { serve, launch, launchDisk, open, until } from './kit.mjs';
import { fakeBlob } from '../../tools/fake-blob.mjs';
import { apiHandle } from '../../tools/preview.mjs';
import { newKey } from '../../tools/inbox-keys.mjs';
import { makeInbox, KINDS } from '../../cloud-functions/_lib/inbox.js';

const FAMILY = newKey(), ADMIN = newKey(), store = fakeBlob(), inbox = makeInbox({ store: () => store, env: { FAMILY_KEY: FAMILY, ADMIN_KEY: ADMIN }, log() {} });
let site, browser;
before(async () => { site = await serve({ api: (q, r) => apiHandle(inbox, q, r) }); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });
const ask = (key, method, path, body) => fetch(site.url + 'api/inbox' + path, { method, headers: { 'X-Key': key }, body: body && JSON.stringify(body) });

test('首页：收集箱在最后一张；没存口令不去问服务器，也没有红点', async () => {
  const p = await open(browser, site.url), at = site.net.log.length;
  const cards = await p.locator('a.ywl').evaluateAll(a => a.map(x => x.getAttribute('href')));
  assert.equal(cards.at(-1), 'shouji.html'); assert.equal(cards.length, 5);
  assert.equal(await p.text('.sj .tx'), '收集箱 拍照交新内容 · 提意见'); assert.equal(await p.locator('.sj .dot').count(), 0);
  assert.ok(!site.net.log.some(u => u.startsWith('api/'))); assert.ok(at > 0); assert.deepEqual(p.errs, []);
  await p.context().close();
});

test('首页：有新进度亮红点，看过就灭；手机和 iPad 都不用左右滑', async () => {
  const id = randomUUID(); assert.equal((await ask(FAMILY, 'POST', '', { id, type: 'idea', module: KINDS.modules[0], kind: KINDS.problems[0], n: 0, note: 'x' })).status, 200);
  const p = await open(browser, site.url, { 'shouji-key-v1': FAMILY }, { width: 390, height: 844 });
  await until(() => site.net.log.some(u => u.startsWith('api/inbox?news')), 5000, '去问有没有新的'); assert.equal(await p.locator('.sj .dot').count(), 0);
  assert.equal((await ask(ADMIN, 'PATCH', '', { id, status: 'doing' })).status, 200);
  await p.reload(); await p.locator('.sj .dot').waitFor();
  for (const [width, height] of [[390, 844], [820, 1180], [1180, 820]]) { await p.setViewportSize({ width, height }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), width + ' 宽要左右滑'); }
  await p.evaluate(() => SHOUJI.seen(localStorage, Date.now())); await p.reload(); await p.waitForSelector('.sj'); await p.waitForTimeout(300); assert.equal(await p.locator('.sj .dot').count(), 0);
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('照片存进设备：关掉浏览器再打开还在，内容一个字节不差', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'shouji-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let cx = await launchDisk(dir), p = await open(cx, site.url);
  await p.evaluate(async () => { const b = new Uint8Array(1.1e6).map((_, i) => i * 7 % 251); await SHOUJI.makeBox(indexedDB).put({ id: 'a', at: 2, item: { note: '你好' }, photos: [{ buf: b.buffer, ok: true }, { buf: b.buffer.slice(0, 9), ok: false }] }); });
  await cx.close(); cx = await launchDisk(dir); p = await open(cx, site.url);
  const got = await p.evaluate(async () => { const B = SHOUJI.makeBox(indexedDB), [x] = await B.all(), u = new Uint8Array(x.photos[0].buf); const r = { note: x.item.note, len: u.length, same: u.every((v, i) => v === i * 7 % 251), ok: x.photos.map(p => p.ok) }; await B.del('a'); r.left = (await B.all()).length; return r; });
  assert.deepEqual(got, { note: '你好', len: 1.1e6, same: true, ok: [true, false], left: 0 });
  await cx.close();
});
