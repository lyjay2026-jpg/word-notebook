// 收集箱，用苹果的 WebKit 跑：后端是真的代码，Blob 是假的。node --test tests/e2e/shouji.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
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
let cut = () => false, puts = 0;   // cut(请求)：返回 true 就当网断了
before(async () => {
  site = await serve({ api: (q, r) => { if (q.method === 'PUT') puts++; if (cut(q)) return q.socket.destroy(); return apiHandle(inbox, q, r); } }); browser = await launch();
  const p = await open(browser, site.url); PAPER = Buffer.from(await p.evaluate(paper, 0), 'base64'); NOISE = Buffer.from(await p.evaluate(paper, 90), 'base64'); await p.context().close();
});
let PAPER, NOISE;
// 画一张像归纳纸的「照片」，4032×3024。noise：加多少噪点（噪点多的压不小）
function paper(noise) {
  const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = 4032; c.height = 3024;
  x.fillStyle = '#b9a88c'; x.fillRect(0, 0, 4032, 3024); x.fillStyle = '#fdfcf7'; x.fillRect(260, 160, 3500, 2700); x.fillStyle = '#222'; x.font = 'bold 170px sans-serif'; x.fillText('3A Unit 9 归纳', 1200, 480);
  x.font = '110px sans-serif'; ['season 季节', 'spring 春天   summer 夏天', 'autumn 秋天   winter 冬天', 'What is your favourite season?', 'My favourite season is spring.', 'I can fly a kite in spring.'].forEach((t, i) => { x.fillText((i + 1) + '. ' + t, 460, 820 + i * 330); x.fillRect(460, 870 + i * 330, 3000, 4); });
  if (noise) { const d = x.getImageData(0, 0, 4032, 3024), a = d.data; let s = 7; for (let i = 0; i < a.length; i++) if (i % 4 < 3) { s = s * 1103515245 + 12345 & 0x7fffffff; a[i] += (s >> 16) % (noise * 2) - noise; } x.putImageData(d, 0, 0); }
  return c.toDataURL('image/jpeg', .92).split(',')[1];
}
// 塞进 iPhone 那样的附加信息：横着拍的（方向 6），带定位（0x8825 是定位那一组，里面是北纬 31°13′49″）
function exif(jpg) {
  const u16 = n => [n >> 8, n & 255], u32 = n => [0, 0, ...u16(n)], tag = (t, ty, c, v) => [...u16(t), ...u16(ty), ...u32(c), ...v];
  const t = [0x4d, 0x4d, 0, 42, ...u32(8), ...u16(2), ...tag(0x0112, 3, 1, [0, 6, 0, 0]), ...tag(0x8825, 4, 1, u32(38)), ...u32(0), ...u16(2), ...tag(1, 2, 2, [0x4e, 0, 0, 0]), ...tag(2, 5, 3, u32(68)), ...u32(0), ...[31, 1, 13, 1, 49, 1].flatMap(u32)];
  const b = [...Buffer.from('Exif\0\0'), ...t]; return Buffer.concat([jpg.subarray(0, 2), Buffer.from([0xff, 0xe1, ...u16(b.length + 2), ...b]), jpg.subarray(2)]);
}
// 照片里所有附加信息的标签号（连同里面的小组）
function tagsOf(b) {
  const out = []; for (let i = 2; b[i + 1] !== 0xda; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] === 0xe1) {
    const t = b.subarray(i + 10, i + 2 + b.readUInt16BE(i + 2)), le = t[0] === 0x49, r2 = o => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), r4 = o => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
    const dir = o => { for (let k = 0, n = r2(o); k < n; k++) { const q = o + 2 + 12 * k; out.push(r2(q)); if ([0x8769, 0x8825].includes(r2(q))) dir(r4(q + 8)); } }; dir(r4(4));
  } return out;
}
const file = (n, buffer = PAPER) => ({ name: `IMG_${n}.jpg`, mimeType: 'image/jpeg', buffer }), files = n => Array.from({ length: n }, (_, i) => file(i));
const sizeOf = b => { for (let i = 2; i < b.length;) { const m = b[i + 1], n = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + n; } };
const HOME = (cx = browser, size, more = {}) => open(cx, site.url + 'shouji.html', { 'shouji-key-v1': FAMILY, ...more }, size), MINE = size => open(browser, site.url + 'shouji-admin.html', { 'shouji-admin-key-v1': ADMIN }, size);
const pickAll = async (p, list, n = list.length) => { await p.locator('#file').setInputFiles(list); await until(() => p.locator('.pic').count().then(c => c === n), 40000, n + ' 张处理好'); await until(() => p.locator('[data-a="submit"]').isEnabled(), 5000, '能交'); };
const kind = (p, v, k = 'kind') => p.act('pick', `[data-k="${k}"][data-v="${v}"]`), items = () => store.keys('items/').length;
const flat = async (p, what) => { for (const [width, height] of [[390, 844], [820, 1180], [1180, 820]]) { await p.setViewportSize({ width, height }); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${what} ${width} 宽要左右滑`); } };
const wipe = () => { store.m.clear(); cut = () => false; puts = 0; };
after(async () => { await browser?.close(); site?.close(); });
const ask = (key, method, path, body) => fetch(site.url + 'api/inbox' + path, { method, headers: { 'X-Key': key }, body: body && JSON.stringify(body) });

test('首页：收集箱在最后一张；没存口令不去问服务器，也没有红点', async () => {
  const p = await open(browser, site.url), at = site.net.log.length;
  const cards = await p.locator('a.ywl').evaluateAll(a => a.map(x => x.getAttribute('href')));
  assert.deepEqual(cards, ['juzi.html', 'dazi.html', 'yuwen.html', 'jisuan.html', 'shuxue.html', 'shouji.html'], '入口一个不少，收集箱在最后');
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

test('家里：没口令时只说「请用家里发的链接打开一次」；用链接打开就好了，地址栏里不留口令', async () => {
  wipe(); const p = await open(browser, site.url + 'shouji.html'); assert.match(await p.text('#lock h2'), /请用家里发的链接打开一次/); assert.ok(await p.locator('#main').isHidden());
  await p.locator('#k').fill('乱写'); await p.act('key'); assert.match(await p.text('#toast'), /不对/);
  await p.evaluate(k => { location.hash = 'k=' + k; }, FAMILY); await p.locator('#form').waitFor(); assert.equal(await p.evaluate(() => location.href), site.url + 'shouji.html');
  await p.reload(); await p.locator('#form').waitFor();   // 存住了
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.locator('#k').fill(site.url + 'shouji.html#k=' + FAMILY); await p.act('key'); await p.locator('#form').waitFor();
  // 试用时两个链接一起粘贴一次，管理页也跟着能用
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.locator('#k').fill(`${site.url}shouji.html#k=${FAMILY} ${site.url}shouji-admin.html#k=${ADMIN}`); await p.act('key'); await p.locator('#form').waitFor();
  // 贴好以后输入框里不留口令：留着的话，js/fresh.js 会以为正在打字，一直不换新版
  assert.equal(await p.locator('#k').count(), 0); assert.ok(!(await p.content()).includes(FAMILY));
  await p.goto(site.url + 'shouji-admin.html'); await p.locator('#lock').waitFor({ state: 'hidden' }); await p.locator('#list').waitFor();
  await p.evaluate(() => localStorage.clear()); await p.reload(); await p.locator('#k').fill(site.url + 'shouji-admin.html#k=' + ADMIN); await p.act('key'); await p.locator('#list').waitFor(); assert.equal(await p.locator('#k').count(), 0);
  assert.deepEqual(p.errs, []); await p.context().close();
  const q = await open(browser, site.url + 'shouji.html#k=' + FAMILY); await q.locator('#form').waitFor(); assert.equal(await q.evaluate(() => location.href), site.url + 'shouji.html'); await q.context().close();
  const w = await open(browser, site.url + 'shouji.html', { 'shouji-key-v1': 'x'.repeat(43) }); await until(async () => /口令换过了/.test(await w.text('#lock')), 5000, '说口令换过了'); await w.context().close();
});

test('家里：选照片、交上去。照片缩到 2200、不超过 1.2MB、转正了、没有定位', { timeout: 6e4 }, async () => {
  wipe(); const p = await HOME(); await p.act('submit'); assert.match(await p.text('#toast'), /这是什么/); await kind(p, '归纳纸'); await p.act('submit'); assert.match(await p.text('#toast'), /还没有照片/);
  await pickAll(p, [file(1), file(2, exif(PAPER)), file(3, NOISE)]); await p.locator('#note').fill('第 9 单元的'); await p.act('submit');
  await until(async () => /归纳纸 · 3 张/.test(await p.text('#list')), 30000, '交好'); assert.match(await p.text('#list'), /交上去了.*第 9 单元的/); assert.equal(await p.locator('.pic').count(), 0); assert.equal(await p.locator('#note').inputValue(), '');
  const got = store.keys('photos/').map(k => store.m.get(k)); assert.deepEqual(got.map(sizeOf), [[2200, 1650], [1650, 2200], [2200, 1650]]);
  for (const b of got) { assert.ok(b.length <= 1.2 * 1024 * 1024, b.length + ' 字节'); assert.deepEqual([...b.subarray(0, 3)], [255, 216, 255]); assert.deepEqual(tagsOf(b).filter(t => ![0x8769, 0xa001, 0xa002, 0xa003].includes(t)), [], '只许剩下色彩和宽高'); }
  assert.ok(tagsOf(exif(PAPER)).includes(0x8825), '放进去的那张是带定位的');
  assert.ok(NOISE.length > 3e6); assert.deepEqual(p.errs, []); await p.context().close();
});

test('家里：传到第 3 张断网，关掉浏览器，再打开接着传：只有一条，一张不少', { timeout: 9e4 }, async t => {
  wipe(); const dir = mkdtempSync(join(tmpdir(), 'shouji-')); t.after(() => rmSync(dir, { recursive: true, force: true }));
  let cx = await launchDisk(dir), p = await HOME(cx); await kind(p, '语文课文'); await pickAll(p, files(5)); cut = q => q.method === 'PUT' && puts >= 3; await p.act('submit');
  await until(async () => /有 1 份还没交上去/.test(await p.text('#pend')), 20000, '说没交上去'); assert.match(await p.text('#pend'), /语文课文 · 5 张.*网断了/); assert.equal(store.keys('photos/').length, 2); assert.equal(items(), 0);
  await cx.close(); cut = () => false; puts = 0; cx = await launchDisk(dir); p = await HOME(cx);
  await until(async () => /有 1 份还没交上去/.test(await p.text('#pend')), 5000, '再打开还记得'); await p.act('go'); await until(async () => /语文课文 · 5 张/.test(await p.text('#list')), 20000, '交好');
  assert.equal(puts, 3, '传好的两张不重传'); assert.equal(items(), 1); assert.equal(store.keys('photos/').length, 5); assert.equal(await p.locator('#pend .card').count(), 0);
  assert.equal(await p.evaluate(async () => (await SHOUJI.makeBox(indexedDB).all()).length), 0, '交好以后设备上清掉'); assert.deepEqual(p.errs, []); await cx.close();
});

test('家里：连点两下「交上去」，只收到一条', { timeout: 6e4 }, async () => {
  wipe(); const p = await HOME(); await kind(p, '其他'); await pickAll(p, files(1)); await p.evaluate(() => { const b = document.querySelector('[data-a="submit"]'); b.click(); b.click(); document.querySelector('[data-a="submit"]').click(); });
  await until(async () => /其他 · 1 张/.test(await p.text('#list')), 20000, '交好'); await p.waitForTimeout(500); assert.equal(items(), 1); assert.equal(store.keys('photos/').length, 1); await p.context().close();
});

test('家里：上一份还在传，又填了一份点「交上去」：说一声，填的还在，传完再点就行', { timeout: 6e4 }, async () => {
  wipe(); const p = await HOME(); let go; const hold = new Promise(ok => { go = ok; }); await p.route('**/api/inbox/photo*', async r => { await hold; await r.continue(); });
  await kind(p, '归纳纸'); await pickAll(p, files(1)); await p.act('submit'); await until(async () => /正在传第 1 \/ 1 张/.test(await p.text('#pend')), 5000, '正在传'); assert.equal(await p.evaluate(() => document.body.classList.contains('in-ses')), true, '传的时候不自己刷新');
  await kind(p, '语文课文'); await pickAll(p, files(1)); await p.act('submit'); assert.match(await p.text('#toast'), /上一份还在传/); assert.equal(await p.locator('.pic').count(), 1); go();
  await until(async () => /归纳纸 · 1 张/.test(await p.text('#list')), 10000, '第一份交好'); await p.act('submit'); await until(() => items() === 2, 10000, '第二份交好'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('家里：照片选好、字写了一半就关掉，再打开都还在；最多 9 张；能去掉一张', { timeout: 9e4 }, async () => {
  wipe(); const p = await HOME(); await kind(p, '归纳纸'); await pickAll(p, files(2)); await p.locator('#note').fill('写到一半'); await p.waitForTimeout(700); await p.reload(); await p.locator('.pic').first().waitFor();
  assert.equal(await p.locator('.pic').count(), 2); assert.equal(await p.locator('#note').inputValue(), '写到一半'); assert.equal(await p.locator('.opts .on').innerText(), '📄 归纳纸'); assert.equal(items(), 0); assert.equal(await p.locator('#pend .card').count(), 0, '没点交上去的，不算没交完');
  await pickAll(p, files(10), 9); assert.match(await p.text('#toast'), /最多 9 张/); assert.equal(await p.locator('#file').count(), 0);
  await p.act('del', '[data-i="0"]'); assert.equal(await p.locator('.pic').count(), 8); await flat(p, '放了 8 张照片'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('家里：正在处理照片时打字，键盘不会被收走', { timeout: 6e4 }, async () => {
  wipe(); const p = await HOME(); await p.locator('#file').setInputFiles(files(4)); await p.locator('#note').focus(); await p.keyboard.type('abc'); await until(() => p.locator('.pic').count().then(c => c === 4), 30000, '处理好');
  assert.equal(await p.evaluate(() => document.activeElement.id), 'note'); assert.equal(await p.locator('#note').inputValue(), 'abc'); await p.context().close();
});

test('提意见：选「没声音」附上最近 20 条声音日志，选别的不附；看得到会附上什么', async () => {
  wipe(); const log = Array.from({ length: 25 }, (_, i) => ({ t: Date.parse('2026-12-22T10:00:00') + i * 1000, p: '语文', w: '词' + i, k: '录音', ok: i % 2 === 0, ms: 300 })), p = await HOME(browser, null, { 'sound-log-v1': log });
  await p.act('tab', '[data-v="idea"]'); await p.act('submit'); assert.match(await p.text('#toast'), /哪个地方/); await kind(p, '语文听写', 'module'); await kind(p, '内容有错'); assert.doesNotMatch(await p.locator('details').textContent(), /声音记录/);
  await p.act('submit'); assert.match(await p.text('#toast'), /写一写/); await p.locator('#note').fill('山坡的坡写错了'); await p.act('submit'); await until(() => items() === 1, 5000, '交好');
  await until(async () => /语文听写 · 内容有错/.test(await p.text('#list')), 5000, '列表里有'); await kind(p, '背单词', 'module'); await kind(p, '没声音'); assert.match(await p.locator('details').textContent(), /声音记录 20 条.*词24/); await p.locator('#note').fill('没声音'); await p.act('submit'); await until(() => items() === 2, 5000, '交好');
  const got = store.keys('items/').map(k => JSON.parse(store.m.get(k))), by = k => got.find(x => x.kind === k); assert.equal(by('内容有错').info.log.length, 0); assert.equal(by('没声音').info.log.length, 20); assert.match(by('没声音').info.log[19], /语文 · 词24 · 录音 · 有声 · 300 毫秒/); assert.match(by('没声音').info.ver, /^[0-9a-f]{8}$/); assert.match(by('没声音').info.screen, /820×1180/); assert.match(by('没声音').info.device, /AppleWebKit/);
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('管理：看照片、按规定的名字下载、改进度、回复、删除；家里那边看得到', { timeout: 9e4 }, async () => {
  wipe(); const h = await HOME(); await kind(h, '单词、词语'); await pickAll(h, files(2)); await h.act('submit'); await until(() => items() === 1, 20000, '交好');
  const p = await MINE(); await p.evaluate(() => { navigator.canShare = undefined; }); await until(() => p.locator('.pic img').count().then(c => c === 2), 10000, '照片出来'); assert.match(await p.locator('.pic img').first().getAttribute('src'), /^blob:/);
  const day = new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10), names = []; p.on('download', d => names.push(d.suggestedFilename())); await p.act('save'); await until(() => names.length === 2, 10000, '下载两张'); assert.deepEqual(names, [`${day}_单词、词语_1.jpg`, `${day}_单词、词语_2.jpg`]);
  await p.act('big', '[data-n="1"]'); await p.locator('#big img').waitFor(); assert.match(await p.text('#big'), new RegExp(`${day}_单词、词语_1.jpg`)); await p.act('go'  , '[data-d="1"]'); await until(async () => /_2\.jpg/.test(await p.text('#big')), 3000, '下一张'); await p.act('close'); assert.ok(await p.locator('#big').isHidden());
  await p.act('status', '[data-v="doing"]'); await until(async () => /在做了/.test(await p.text('.st')), 5000, '在做了'); await p.locator('.it textarea').fill('收到，今晚放进去'); await p.act('reply'); await until(async () => /回复好了/.test(await p.text('#toast')), 5000, '回复好');
  const i = await open(browser, site.url, { 'shouji-key-v1': FAMILY }); await i.locator('.sj .dot').waitFor(); await i.context().close();
  await h.reload(); await until(async () => /在做了.*收到，今晚放进去/.test(await h.text('#list')), 5000, '家里看到'); assert.equal(await h.locator('.it.new').count(), 1); await h.goto(site.url); await h.waitForTimeout(500); assert.equal(await h.locator('.sj .dot').count(), 0, '看过就灭');
  await p.act('status', '[data-v="done"]'); await until(async () => /已经放进去了/.test(await p.text('.st')), 5000, '放进去了'); await p.reload(); await p.locator('.it.done').waitFor(); assert.equal(await p.locator('.pic').count(), 0, '做完的收起来'); await p.act('fold'); await until(() => p.locator('.pic img').count().then(c => c === 2), 10000, '点开还能看');
  await p.act('remove'); assert.match(await p.text('#dlg'), /2 张照片.*找不回来/); await p.locator('#dlg-no').click(); assert.equal(items(), 1); await p.act('remove'); await p.locator('#dlg-yes').click(); await until(() => items() === 0, 5000, '删掉'); assert.deepEqual(store.keys('photos/'), []);
  assert.deepEqual(p.errs, []); assert.deepEqual(h.errs, []); await p.context().close(); await h.context().close();
});

test('管理：iPhone 上用系统的分享存照片，名字也对', { timeout: 6e4 }, async () => {
  wipe(); const id = randomUUID(); for (const n of [1, 2]) await fetch(`${site.url}api/inbox/photo?id=${id}&n=${n}`, { method: 'PUT', headers: { 'X-Key': FAMILY }, body: PAPER.length < 1.2e6 ? PAPER : Buffer.from([255, 216, 255, 1]) }); await ask(FAMILY, 'POST', '', { id, type: 'photo', kind: '归纳纸', n: 2, note: '' });
  const p = await MINE({ width: 390, height: 844 }); await p.locator('.it').waitFor(); if (!await p.evaluate(() => navigator.maxTouchPoints > 1)) { await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'maxTouchPoints', { get: () => 5 })); await p.reload(); await p.locator('.it').waitFor(); }
  await p.evaluate(() => { navigator.canShare = () => true; navigator.share = async o => { window.SHARED = o.files.map(f => f.name + ' ' + f.type); }; }); await p.act('save'); await until(() => p.evaluate(() => window.SHARED), 5000, '分享'); assert.match((await p.evaluate(() => SHARED)).join(), /_归纳纸_1\.jpg image\/jpeg,.*_归纳纸_2\.jpg image\/jpeg/); await p.context().close();
});

test('两个页面：说明、回复、设备信息里夹代码，都只显示成文字；长串字母也不会撑出去', async () => {
  wipe(); const evil = '<img src=x onerror=alert(1)>', id = randomUUID(), long = 'W'.repeat(300);
  assert.equal((await ask(FAMILY, 'POST', '', { id, type: 'idea', module: '其他', kind: '其他', n: 0, note: evil, info: { ver: evil, device: evil, screen: evil, log: [evil] } })).status, 200); assert.equal((await ask(ADMIN, 'PATCH', '', { id, reply: evil })).status, 200);
  const two = randomUUID(); await ask(FAMILY, 'POST', '', { id: two, type: 'idea', module: '其他', kind: '其他', n: 0, note: long, info: { device: long } }); await ask(ADMIN, 'PATCH', '', { id: two, reply: long });
  for (const [p, name] of [[await HOME(), '家里'], [await MINE(), '管理']]) {
    const events = []; p.on('dialog', d => { events.push(d.message()); d.dismiss(); }); await p.locator('.note').nth(1).waitFor(); assert.ok((await p.locator('.note').allInnerTexts()).includes(evil));
    if (name === '家里') { assert.ok((await p.locator('.reply').allInnerTexts()).includes(evil)); await p.locator('#note').fill(evil); await p.act('tab', '[data-v="idea"]'); await p.act('tab', '[data-v="photo"]'); assert.equal(await p.locator('#note').inputValue(), evil); await p.act('tab', '[data-v="idea"]'); }
    else { assert.ok((await p.locator('.it textarea').evaluateAll(a => a.map(x => x.value))).includes(evil)); for (const d of await p.locator('summary').all()) await d.click(); assert.match((await p.locator('details').allInnerTexts()).join(), /<img src=x/); }
    await p.waitForTimeout(200); assert.equal(await p.locator('img[src="x"], [onerror]').count(), 0); assert.deepEqual(events, []); await flat(p, name); assert.deepEqual(p.errs, []); await p.context().close();
  }
});

test('服务器不收时说得出原因，照片还在；「不要了」要再问一次', { timeout: 6e4 }, async () => {
  wipe(); for (let i = 0; i < 40; i++) store.m.set(`quota/${new Date(Date.now() + 8 * 36e5).toISOString().slice(0, 10)}/photo/${randomUUID()}/1`, Buffer.from('1'));
  const p = await HOME(); await kind(p, '归纳纸'); await pickAll(p, files(1)); await p.act('submit'); await until(async () => /今天的 40 张照片用完了，明天再传/.test(await p.text('#pend')), 10000, '说原因'); assert.equal(await p.evaluate(async () => (await SHOUJI.makeBox(indexedDB).all()).length), 1);
  await p.act('drop'); await p.locator('#dlg-no').click(); assert.equal(await p.locator('#pend .card').count(), 1); await p.act('drop'); await p.locator('#dlg-yes').click(); await until(() => p.locator('#pend .card').count().then(c => !c), 3000, '去掉'); assert.equal(await p.evaluate(async () => (await SHOUJI.makeBox(indexedDB).all()).length), 0); await p.context().close();
});

test('口令不进首页的备份；页面上的选项和后端收的一样；管理页不让搜索、首页没有它的入口', async () => {
  const p = await open(browser, site.url, { 'shouji-key-v1': FAMILY, 'shouji-admin-key-v1': ADMIN }); await p.act('tab', '[data-v="settings"]'); const [d] = await Promise.all([p.waitForEvent('download'), p.act('exportData')]), text = readFileSync(await d.path(), 'utf8'); assert.ok(!text.includes(FAMILY) && !text.includes(ADMIN)); assert.equal(await p.locator('a[href*="admin"]').count(), 0); await p.context().close();
  const h = await HOME(), vals = k => h.locator(`[data-k="${k}"]`).evaluateAll(a => a.map(x => x.dataset.v)); assert.deepEqual(await vals('kind'), KINDS.photo); await h.act('tab', '[data-v="idea"]'); assert.deepEqual(await vals('module'), KINDS.modules); assert.deepEqual(await vals('kind'), KINDS.problems); await h.context().close();
  const m = await MINE(); assert.match(await m.locator('meta[name=robots]').getAttribute('content'), /noindex/); await m.context().close();
});
