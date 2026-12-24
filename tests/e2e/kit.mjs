/* 用苹果的 WebKit 引擎跑真的页面（Playwright）。全程不出声。
   Mac 上的 WebKit 没有 iPad 那两条限制，所以在这里照着加上：
   - 播放器没在点击里放过东西，就不准出声（每个播放器各算各的）
   - 设备朗读没在点击里叫过，就直接忽略：没有事件、也不报错 */
import http from 'node:http';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join, extname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { webkit } from 'playwright';

export const ROOT = process.env.SITE_ROOT || join(dirname(fileURLToPath(import.meta.url)), '../..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.m4a': 'audio/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

// net.mode：ok 正常，off 断线，404 找不到，slow 一直不回。只影响录音
// net.patch(路径, 内容)：假装线上换了新文件；net.age：让浏览器把文件存多少秒（GitHub Pages 是 600）
// api：给了就把 /api/ 的请求交给它（收集箱的后端），没给就是 404
export async function serve({ api } = {}) {
  const net = { mode: 'ok', hits: 0, patch: null, age: 0, log: [] };   // log：服务器收到的每个网址（浏览器用存着的，就不会来问）
  const srv = http.createServer((q, r) => {
    net.log.push(q.url.slice(1));
    if (api && q.url.startsWith('/api/')) return api(q, r);
    const f = join(ROOT, decodeURIComponent(new URL(q.url, 'http://x').pathname).replace(/\/$/, '/index.html')), ext = extname(f);
    if (ext === '.m4a') { net.hits++; if (net.mode === 'off') return q.socket.destroy(); if (net.mode === 'slow') return; if (net.mode === '404') { r.writeHead(404); return r.end(); } }
    if (!f.startsWith(ROOT) || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
    const p = f.slice(ROOT.length + 1), b = net.patch ? Buffer.from(net.patch(p, readFileSync(f))) : readFileSync(f), h = { 'Content-Type': TYPE[ext] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Cache-Control': net.age ? 'max-age=' + net.age : 'no-store' }, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (!m) { r.writeHead(200, { ...h, 'Content-Length': b.length }); return r.end(b); }
    const s = +m[1], e = m[2] ? Math.min(+m[2], b.length - 1) : b.length - 1;
    r.writeHead(206, { ...h, 'Content-Range': `bytes ${s}-${e}/${b.length}`, 'Content-Length': e - s + 1 }); r.end(b.subarray(s, e + 1));
  });
  // 与站点共用 /* 规则。先设置响应头，保证分段音频和 404 也带上它们。
  const config = JSON.parse(readFileSync(join(ROOT, 'edgeone.json'), 'utf8'));
  const rule = config.headers.find(h => h.source === '/*');
  srv.prependListener('request', (_, res) => {
    for (const { key, value } of rule.headers) res.setHeader(key, value);
  });
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok));
  return { net, url: `http://127.0.0.1:${srv.address().port}/`, close: () => { srv.closeAllConnections(); srv.close(); } };
}

export function ipad() {
  const T = window.T = { tts: 'ok', rec: 'ok', played: 0, spoke: [], players: 0, hidden: false };
  let tap = false; const openP = new WeakSet(), seen = new WeakSet(); let openS = false;
  ['click', 'touchend', 'keydown'].forEach(k => window.addEventListener(k, e => { if (!e.isTrusted) return; tap = true; setTimeout(() => { tap = false; }, 0); }, true));
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function () {
    if (!seen.has(this)) { seen.add(this); T.players++; this.addEventListener('playing', () => { if (!/^data:/.test(this.src)) T.played++; }); }
    if (tap) openP.add(this);
    if (!openP.has(this)) return Promise.reject(new DOMException('要先点一下', 'NotAllowedError'));
    if (T.rec === 'bad' && !/^data:/.test(this.src)) { setTimeout(() => this.dispatchEvent(new Event('error')), 20); return Promise.reject(new DOMException('x', 'NotSupportedError')); }
    this.volume = 0; return play.call(this);
  };
  // 改在原型上：改单个对象会因为对象被回收而失效，真的读出声来（2026-12-13 出过一次）
  SpeechSynthesis.prototype.speak = function (u) {
    if (tap) openS = true;
    if (!openS || u.volume === 0) return;
    T.spoke.push(u.text); if (T.tts !== 'ok') return;
    setTimeout(() => u.dispatchEvent(new Event('start')), 30); setTimeout(() => u.dispatchEvent(new Event('end')), 400);
  };
  // 提示音通道：接到音量 0 上
  const P = (window.BaseAudioContext || window.AudioContext).prototype, d = Object.getOwnPropertyDescriptor(P, 'destination');
  Object.defineProperty(P, 'destination', { get() { if (!this._mute) { this._mute = this.createGain(); this._mute.gain.value = 0; this._mute.connect(d.get.call(this)); } return this._mute; } });
  // 假装切出去、切回来
  Object.defineProperty(Document.prototype, 'hidden', { get: () => T.hidden });
  T.leave = v => { T.hidden = v; document.dispatchEvent(new Event('visibilitychange')); };
}

export const launch = () => webkit.launch();
// 带硬盘缓存的浏览器，和真的 Safari 一样：关掉再开，存着的文件还在。平时测试用的是临时的，录音不进缓存
export const launchDisk = dir => webkit.launchPersistentContext(dir, VIEW());
const VIEW = size => ({ viewport: size || { width: 820, height: 1180 }, hasTouch: true, locale: 'zh-CN' });
export const READY = '#tabs button, [data-a="start"], [data-ready]';   // 页面画好了：有底部标签，计算页没有标签，看「开始」按钮，收集箱看 data-ready
export async function open(browser, url, store = {}, size) {
  const cx = browser.newContext ? await browser.newContext(VIEW(size)) : browser;   // 也可以直接给一个 launchDisk 开的
  const p = await cx.newPage(), errs = []; p.errs = errs;
  p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  await p.addInitScript(ipad);
  await p.addInitScript(s => { if (sessionStorage.getItem('put')) return; sessionStorage.setItem('put', '1'); for (const k in s) localStorage.setItem(k, typeof s[k] === 'string' ? s[k] : JSON.stringify(s[k])); }, store);
  await p.goto(url); await p.waitForSelector(READY);
  // 都用手指点（touchend + click），和 iPad 一样。Mac 锁着屏时 WebKit 收不到鼠标点击，触摸照样行
  Object.getPrototypeOf(p.locator('body')).click = function (o) { return this.tap(o); };
  p.get = k => p.evaluate(k => JSON.parse(localStorage.getItem(k)), k);
  p.logs = async () => (await p.get('sound-log-v1')) || [];
  p.text = async s => (await p.locator(s).innerText()).replace(/\s+/g, ' ').trim();
  p.act = (a, more = '') => p.locator(`[data-a="${a}"]${more}`).first().click();
  return p;
}
export const until = async (f, ms, what) => { const t = Date.now(); for (;;) { const v = await f(); if (v) return v; if (Date.now() - t > ms) throw new Error('等了 ' + ms + ' 毫秒也没等到：' + what); await new Promise(r => setTimeout(r, 60)); } };
