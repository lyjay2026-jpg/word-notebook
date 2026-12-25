// 离线回归使用本地录音替代有道响应。LIVE_YOUDAO=1 时由 WebKit 直接播放有道的实际响应。
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, serve, launch, ipad } from './kit.mjs';

let site, browser;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const live = process.env.LIVE_YOUDAO === '1';
const policy = JSON.parse(readFileSync(join(ROOT, 'edgeone.json'))).headers.find(h => h.source === '/*')
  .headers.find(h => h.key === 'Content-Security-Policy').value;
assert.match(policy, /script-src 'self'( 'sha256-[A-Za-z0-9+/]{43}=')+;/);
const headers = {
  'content-security-policy': policy,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'permissions-policy': 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()',
  'strict-transport-security': 'max-age=31536000',
  'x-frame-options': 'DENY'
};
test('首页、脚本、分段录音和 404 响应都带六个安全头', async () => {
  for (const [path, status] of [['', 200], ['js/voice.js', 200], ['audio/5c71-5761.m4a', 206], ['missing', 404]]) {
    const r = await fetch(site.url + path, status === 206 ? { headers: { Range: 'bytes=0-9' } } : {});
    assert.equal(r.status, status);
    for (const [key, value] of Object.entries(headers)) assert.equal(r.headers.get(key), value, path + ' ' + key);
    await r.body.cancel();
  }
});

async function pageFor(t, path) {
  const p = await browser.newPage({ viewport: { width: 820, height: 1180 }, isMobile: true, hasTouch: true, locale: 'zh-CN' });
  p.setDefaultTimeout(10000);
  const errors = [];
  t.after(async () => { await p.context().close(); assert.deepEqual(errors, []); });
  p.on('pageerror', e => errors.push(String(e)));
  p.on('console', m => {
    if (/Content.Security.Policy|CSP|Refused to (load|execute|connect|apply)/i.test(m.text())) errors.push(m.text());
  });
  await p.exposeFunction('reportViolation', message => errors.push(message));
  await p.addInitScript(() => document.addEventListener('securitypolicyviolation', e =>
    window.reportViolation(e.effectiveDirective + ' ' + e.blockedURI)));
  await p.addInitScript(ipad);
  const response = await p.goto(site.url + path + '?today=2026-12-14');
  assert.equal(response.status(), 200);
  assert.equal(response.headers()['content-security-policy'], headers['content-security-policy']);
  return p;
}
const tab = (p, v) => p.locator('#tabs [data-v="' + v + '"]').tap();
async function play(p, selector, source) {
  const n = await p.evaluate(() => VOICE.logs().length);
  await p.locator(selector).tap();
  await p.waitForFunction(n => VOICE.logs().length > n, n);
  const log = await p.evaluate(() => VOICE.logs().at(-1));
  assert.equal(log.k, source, JSON.stringify(log));
  assert.ok(log.ok, JSON.stringify(log));
  assert.ok(await p.evaluate(() => T.played > 0 && !T.spoke.length), '须实际播放音频，不能靠设备朗读兜底');
}

for (const [name, path, settings, selector, word] of [
  ['单词', 'index.html', 'settings', '[data-a="hear"][data-w="apple"]', 'apple'],
  ['语文', 'yuwen.html', 'set', '[data-k="voice"][data-v="yd"]', '山坡']
]) test(name + (live ? '：联网实播有道' : '：有道地址允许播放（离线替身）') + '且不发送 Referer', async t => {
  const p = await pageFor(t, path);
  await tab(p, settings);
  const requests = [];
  p.on('request', r => { if (r.url().startsWith('https://dict.youdao.com/dictvoice?')) requests.push(r); });
  if (!live) await p.route('https://dict.youdao.com/**', r => r.fulfill({ path: join(ROOT, 'audio/5c71-5761.m4a'), contentType: 'audio/mp4' }));
  await play(p, selector, '有道');
  assert.ok(requests.length > 0);
  for (const r of requests) {
    assert.equal(new URL(r.url()).searchParams.get('audio'), word);
    assert.equal(await r.headerValue('referer'), null);
  }
});

test('句子：从句库到设置，播放本地英文和中文录音', async t => {
  const p = await pageFor(t, 'juzi.html');
  await tab(p, 'lib');
  await p.locator('.urow summary').first().waitFor();
  await tab(p, 'settings');
  await play(p, '[data-a="hear"]:not([data-zh])', '录音');
  await play(p, '[data-a="hear"][data-zh]', '录音（中文）');
});

test('语文：试听本地录音，开始听写，田字格读取站内笔顺', async t => {
  const p = await pageFor(t, 'yuwen.html');
  await tab(p, 'set');
  await play(p, '[data-a="say"][data-w="山坡"]', '录音');
  await tab(p, 'home');
  await p.locator('[data-k="write"][data-v="screen"]').tap();
  for (const a of ['setup', 'goDay', 'lookOk']) await p.locator('[data-a="' + a + '"]').tap();
  await p.locator('#hw svg path').first().waitFor({ state: 'attached' });
});

test('周长：调整长方形并打开练习', async t => {
  const p = await pageFor(t, 'shuxue.html');
  await p.locator('[data-a="dim"][data-k="l"][data-d="1"]').tap();
  assert.equal(await p.locator('#vl').innerText(), '7 厘米');
  await tab(p, 'prac');
  await p.locator('[data-a="pracGo"][data-v="basic"]').tap();
  await p.locator('#ses').waitFor();
});

// 计算还在独立分支。合并之前可以用 SITE_ROOT 指向含五页的临时目录。
test('计算：开始今天的练习并返回', { skip: !process.env.SITE_ROOT && !existsSync(join(ROOT, 'jisuan.html')) && '本分支尚无计算页' }, async t => {
  const p = await pageFor(t, 'jisuan.html');
  await p.locator('[data-a="start"]').tap();
  await p.locator('[data-view="play"] .paper').waitFor();
  await p.locator('[data-a="quit"]').tap();
  await p.locator('[data-view="home"]').waitFor();
});

test('打字：打几个字；加中文文章时注音的工具装得上', async t => {
  const p = await pageFor(t, 'dazi.html');
  await p.locator('[data-id="en-1-p"]').tap(); await p.keyboard.press('Space'); await p.locator('#ready').waitFor({ state: 'hidden' });
  await p.locator('#leave').tap(); await tab(p, 'my'); await p.locator('[data-a="add"]').tap();
  await p.locator('#ttl').fill('春天'); await p.locator('#txt').fill('山坡'); await p.locator('[data-a="next"]').tap(); await p.locator('.zi').first().waitFor();
});

test('备份：下载真实文件，在另一个浏览器上下文中导入并逐项比对', async t => {
  const p = await pageFor(t, 'index.html');
  await p.locator('[data-a="addBook"]').tap();
  await tab(p, 'settings');
  const other = { 'danci-xiaoben-v1-pics': { apple: '🍎' }, 'juzi-v1': { v: 1, stars: 7, seq: 1, settings: {}, queue: [], groups: [], sents: {}, days: {} },
  'shuxue-v1': { v: 1, stars: 8, settings: {}, lab: { l: 6, w: 4 }, log: [], seed: 0 },
  'yuwen-tingxie-v1': { v: 1, stars: 9, settings: {}, sel: ['1'], err: { 山坡: { n: 1, ok: 1, okAt: '2026-12-16', at: '2026-12-15', l: '1' } }, log: [] } };
  await p.evaluate(data => { for (const [k,v] of Object.entries(data)) localStorage.setItem(k, JSON.stringify(v)); }, other);
  await p.reload();
  await tab(p, 'settings');
  const [file] = await Promise.all([p.waitForEvent('download'), p.locator('[data-a="exportData"]').tap()]);
  const path = await file.path();
  const data = JSON.parse(readFileSync(path, 'utf8'));
  assert.equal(data.app, 'danci-xiaoben');
  assert.ok(data.st.queue.length > 0);
  const q = await pageFor(t, 'index.html');
  await tab(q, 'settings');
  const [chooser] = await Promise.all([q.waitForEvent('filechooser'), q.locator('[data-a="importData"]').tap()]);
  await chooser.setFiles({ name: file.suggestedFilename(), mimeType: 'application/json', buffer: readFileSync(path) });
  await q.locator('#dlg-yes').tap();
  await q.getByText('已恢复备份').waitFor();
  for (const [key, expected] of Object.entries({ ...other, 'danci-xiaoben-v1': data.st })) {
    assert.deepEqual(await q.evaluate(k => JSON.parse(localStorage.getItem(k)), key), expected, key);
  }
});
