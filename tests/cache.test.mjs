// 缓存规则（edgeone.json）：带版本号的脚本和录音让浏览器存一年，不用每次都问服务器；网页、清单、数据每次都问。node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES } from '../tools/stamp.mjs';
import { FRESH, LONG, cacheOf } from '../tools/check-live.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), read = f => readFileSync(join(root, f), 'utf8');
const config = JSON.parse(read('edgeone.json')), cache = path => cacheOf(config, path);
const audio = JSON.parse(read('audio/manifest.json')), en = JSON.parse(read('audio-en/manifest.json'));
// 清单里的录音：网页都是带着内容哈希去拿的（…m4a?v=哈希）
const versioned = [['audio/', audio.words], ['audio-override/', audio.override], ['audio-en/', en.en], ['audio-zh/', en.zh]].flatMap(([dir, o]) => Object.values(o).map(x => '/' + dir + x.file));
// 页面里用到的脚本：<script src> 和 js 里临时加载的
const scripts = [...PAGES.map(read), ...readdirSync(join(root, 'js')).map(f => read('js/' + f))].flatMap(s => [...s.matchAll(/<script src="([^"]+)"|\.src = '([^']+\.js[^']*)'/g)].map(m => m[1] || m[2]));

test('脚本：页面里每一个都带着版本号，都存一年', () => {
  assert.ok(scripts.length > 30);
  for (const src of scripts) {
    assert.match(src, /^(js|vendor)\/[\w.-]+\.js\?v=[\w.]+$/, src);
    assert.equal(cache('/' + src.split('?')[0]), LONG, src);
  }
  for (const f of readdirSync(join(root, 'js'))) assert.equal(cache('/js/' + f), LONG, f);
});

test('录音：清单里带哈希的 930 个都存一年', () => {
  assert.equal(versioned.length, 250 + 340 + 340);
  for (const p of versioned) assert.equal(cache(p), LONG, p);
});

test('没有版本号的不存：网页、清单、数据、英语句子的录音、本周一句、笔顺、图片、接口', () => {
  const sentences = readdirSync(join(root, 'audio-en')).filter(f => /^\d/.test(f) || f.startsWith('week-'));
  assert.ok(sentences.length > 100);
  const fresh = ['/', ...PAGES.map(p => '/' + p), '/audio/manifest.json', '/audio-en/manifest.json', ...readdirSync(join(root, 'data')).map(f => '/data/' + f),
    ...sentences.flatMap(f => ['/audio-en/' + f, '/audio-zh/' + f]), '/hanzi/4e00.json', '/img/kuromi.png', '/vendor/hanzi-writer-LICENSE.txt', '/api/inbox', '/api/inbox/photo', '/edgeone.json'];
  for (const p of fresh) assert.ok(['', FRESH].includes(cache(p)), p + ' 没有版本号，内容换了网址不变，不能让浏览器一直存着');
});

// 2026-12-25 在线上查到的：平台看文件名里有数字（english-3a-juzi.json、week-2026-12-07.m4a），就当成带哈希的，让浏览器存一年
test('名字里带数字、平台会猜错的：数据文件和本周一句的录音，明写「每次都问」', () => {
  for (const f of readdirSync(join(root, 'data'))) assert.equal(cache('/data/' + f), FRESH, f);
  for (const f of readdirSync(join(root, 'audio-en')).filter(f => f.startsWith('week-'))) assert.equal(cache('/audio-en/' + f), FRESH, f);
  assert.match(FRESH, /max-age=0/);
});

test('存一年的录音，除了清单里的，只有重复的短语（清单用的是另一个文件）', () => {
  const inList = new Set(versioned), guina = JSON.parse(read('data/english-3a-guina.json'));
  const twin = new Set(guina.units.flatMap(U => (U.phrases || []).map((x, i) => [x.w.toLowerCase(), `/audio-en/p${U.u}-${i + 1}.m4a`])).filter(([w, f]) => en.en[w] && !inList.has(f)).map(([, f]) => f));
  const extra = ['audio', 'audio-en', 'audio-zh'].flatMap(d => readdirSync(join(root, d)).map(f => `/${d}/${f}`)).filter(p => cache(p) === LONG && !inList.has(p));
  assert.deepEqual(extra.filter(p => !twin.has(p)), [], '这些录音会被存一年，可是网页去拿的时候不带版本号：先加进清单（npm run audio:manifest）');
});

test('规则写法在 EdgeOne 的限制以内，安全头还在 /* 上', () => {
  const all = config.headers.flatMap(r => r.headers);
  assert.ok(all.length <= 30, '响应头最多 30 个');
  for (const r of config.headers) { assert.match(r.source, /^\/[^*]*\*?[^*]*$/, r.source); for (const h of r.headers) { assert.ok(h.value.length <= 1000); assert.match(h.value, /^[\x20-\x7e]+$/); } }
  const top = config.headers.find(r => r.source === '/*').headers.map(h => h.key);
  assert.deepEqual(top, ['Content-Security-Policy', 'X-Content-Type-Options', 'Referrer-Policy', 'Permissions-Policy', 'Strict-Transport-Security', 'X-Frame-Options']);
  assert.ok(!top.includes('Cache-Control'), '网页不设缓存，照平台默认的每次都问');
});

/* ---------- 上线以后核对（tools/check-live.mjs 的 checkHeaders）：拿一个假网站试，好的要过，每种毛病都要报出来 ---------- */
import { checkHeaders } from '../tools/check-live.mjs';
const CSP = config.headers.find(r => r.source === '/*').headers.find(h => h.key === 'Content-Security-Policy').value;
// 假网站：照 edgeone.json 发文件；fix(路径, 响应头, 内容) 可以把某个回答改坏
const fake = (fix = () => {}) => async (url, o = {}) => {
  const path = new URL(url).pathname, file = path === '/' ? 'index.html' : decodeURIComponent(path.slice(1));
  let body; try { body = readFileSync(join(root, file)); } catch { return new Response('', { status: 404 }); }
  const headers = { 'cache-control': cacheOf(config, path) || 'public,max-age=0,must-revalidate', 'content-security-policy': CSP };
  const out = fix(path, headers, body) || {};
  return new Response(o.method === 'HEAD' ? null : out.body || body, { status: out.status || 200, headers });
};
const check = fix => checkHeaders('https://x.test', { fetch: fake(fix) });

test('上线核对：网页、脚本、清单、数据、每个带哈希的录音都看过，好的网站通过', async () => {
  const r = await check();
  assert.deepEqual(r.bad, []); assert.equal(r.ok, true);
  assert.ok(r.n > 930 + scripts.length, '看了 ' + r.n + ' 个网址');
});

test('上线核对：脚本、录音没有存一年，要报出来', async () => {
  const r = await check((p, h) => { if (p.startsWith('/js/') || p.startsWith('/audio-zh/w-')) h['cache-control'] = 'public,max-age=0,must-revalidate'; });
  assert.equal(r.ok, false);
  assert.ok(r.bad.some(x => /js\/voice\.js/.test(x.url) && /存一年/.test(x.why)));
  assert.equal(r.bad.filter(x => /audio-zh\/w-/.test(x.url)).length, 340);
});

test('上线核对：网页、清单、没带版本号的录音被存住了，要报出来', async () => {
  for (const hit of ['/yuwen.html', '/', '/audio/manifest.json', '/data/weekly.json', '/audio-en/1-1.m4a']) {
    const r = await check((p, h) => { if (p === hit) h['cache-control'] = 'public, max-age=31536000, immutable'; });
    assert.deepEqual(r.bad.map(x => new URL(x.url).pathname), [hit]); assert.match(r.bad[0].why, /不该存/);
  }
});

test('上线核对：CSP 还有 unsafe-inline、没有 CSP、网页里的脚本不在 CSP 里（页面会打不开），都要报出来', async () => {
  const loose = await check((p, h) => { if (p === '/juzi.html') h['content-security-policy'] = CSP.replace("script-src 'self'", "script-src 'self' 'unsafe-inline'"); });
  assert.deepEqual(loose.bad.map(x => x.why), ['CSP 的 script-src 还有 unsafe-inline']);
  const none = await check((p, h) => { if (p === '/dazi.html') delete h['content-security-policy']; });
  assert.match(none.bad[0].why, /没有 CSP/);
  // 网页换了、响应头还是旧的：网页里那段脚本的哈希不在 CSP 里，浏览器不会运行它
  const stale = await check((p, h, b) => (p === '/jisuan.html' ? { body: String(b).replace('<script>\n', '<script>\n/* 新的一版 */') } : null));
  assert.ok(stale.bad.some(x => /jisuan/.test(x.url) && /不在 CSP 里/.test(x.why)), JSON.stringify(stale.bad));
  // 样式的 unsafe-inline 不算：页面里的样式是写在标签上的，它跑不了代码
  assert.match(CSP, /style-src 'self' 'unsafe-inline'/);
});

test('上线核对：线上的网页、脚本不是这一版，打不开，连不上，都不算通过', async () => {
  const old = await check((p, h, b) => (p === '/js/sound.js' ? { body: b + '\n// 旧的' } : null));
  assert.deepEqual(old.bad.map(x => x.why.replace(/（.*/, '')), ['内容不一样']);
  const gone = await check(p => (p === '/shouji.html' ? { status: 404 } : null));
  assert.match(gone.bad[0].why, /404/);
  const down = await checkHeaders('https://x.test', { fetch: async () => { throw new Error('连不上'); } });
  assert.equal(down.ok, false); assert.ok(down.bad.length > 900);
});
