/* 部署以后核对：线上的录音是不是和本地一样（步骤见 docs/部署.md）。
     npm run check:live                          查 https://sandyisthebest.cn
     npm run check:live -- https://别的网址/
   从线上拿清单，再照清单里带哈希的网址把录音全部下载下来，一个一个比内容。有一个不一样就报错。
   再看收集箱：后端源码、package.json 直接打开都要是 404；没有 ADMIN_KEY 去看全部、看照片、改进度、删除都要是 401；
   交东西不用口令，但乱交的要被挡回去（400、415），带着不存在的编号只拿到空的。
   最后看缓存和 CSP（checkHeaders）：带版本号的脚本、录音存一年；网页、清单、数据不存；网页的 CSP 没有 unsafe-inline，和网页里的脚本对得上。 */
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EN_FILE, FILE, ROOT, hashOf } from './audio-manifest.mjs';
import { PAGES, inlineHashes } from './stamp.mjs';

export const SITE = 'https://sandyisthebest.cn/';
export async function checkLive(site, o = {}) {
  const root = o.root || ROOT, get = o.fetch || fetch, base = site.replace(/\/?$/, '/'), bad = [];
  const down = async (path, want) => {
    try {
      const r = await get(base + path, { cache: 'no-store', redirect: 'follow' }); if (!r.ok) return '打不开（' + r.status + '）';
      const h = hashOf(Buffer.from(await r.arrayBuffer())); return h === want ? '' : `内容不一样（线上 ${h}，本地 ${want}）`;
    } catch (e) { return '没连上（' + ((e.cause && e.cause.code) || e.message) + '）'; }
  };
  const raw = readFileSync(join(root, FILE)), m = JSON.parse(raw), why = await down(FILE, hashOf(raw));
  if (why) bad.push({ w: FILE, why: '清单' + why, url: base + FILE });
  // 背单词的英文、中文录音（audio-en/manifest.json）一样查
  const has = existsSync(join(root, EN_FILE)), raw2 = has ? readFileSync(join(root, EN_FILE)) : null, m2 = has ? JSON.parse(raw2) : { en: {}, zh: {} }, why2 = has ? await down(EN_FILE, hashOf(raw2)) : '';
  if (why2) bad.push({ w: EN_FILE, why: '清单' + why2, url: base + EN_FILE });
  const todo = [['audio/', m.words], ['audio-override/', m.override], ['audio-en/', m2.en], ['audio-zh/', m2.zh]].flatMap(([dir, o]) => Object.entries(o).map(([w, x]) => ({ w, path: dir + x.file + '?v=' + x.hash, hash: x.hash }))), n = todo.length;
  const one = async () => { for (let x; (x = todo.shift());) { const why = await down(x.path, x.hash); if (why) bad.push({ w: x.w, why, url: base + x.path }); } };
  await Promise.all(Array.from({ length: 8 }, one));
  return { ok: !bad.length, n, bad };
}
/* ---------- 缓存和 CSP：带版本号的脚本、录音要让浏览器存一年；网页、清单、数据、没带版本号的录音不能存；
   网页的 CSP 不能有 unsafe-inline，网页里那段脚本的哈希要在同一次回答的 CSP 里（不在，浏览器不运行它，页面打不开） ---------- */
export const LONG = 'public, max-age=31536000, immutable', FRESH = 'public, max-age=0, must-revalidate';   // FRESH：明写「每次都问」，给平台按文件名会猜错的那几种用
// edgeone.json 的 source 只比网址的路径（? 后面的不看）；* 匹配任意内容，一条规则最多一个
const hit = (source, path) => { const i = source.indexOf('*'); return i < 0 ? path === source : path.length >= source.length - 1 && path.startsWith(source.slice(0, i)) && path.endsWith(source.slice(i + 1)); };
// 照规则，这个路径的 Cache-Control 是什么；没写就是 ''，用平台默认的「每次都问服务器」
export const cacheOf = (config, path) => config.headers.filter(r => hit(r.source, path)).flatMap(r => r.headers).filter(h => h.key === 'Cache-Control').map(h => h.value).at(-1) || '';
export async function checkHeaders(site, o = {}) {
  const root = o.root || ROOT, get = o.fetch || fetch, base = site.replace(/\/?$/, '/'), bad = [], read = f => readFileSync(join(root, f));
  const config = JSON.parse(read('edgeone.json')), m = JSON.parse(read(FILE)), m2 = JSON.parse(read(EN_FILE));
  const scripts = [...new Set(PAGES.flatMap(p => [...String(read(p)).matchAll(/<script src="([^"]+)"/g)].map(x => x[1])))];
  const recs = [['audio/', m.words], ['audio-override/', m.override], ['audio-en/', m2.en], ['audio-zh/', m2.zh]].flatMap(([dir, x]) => Object.values(x).map(r => dir + r.file + '?v=' + r.hash));
  const listed = new Set(recs.map(p => p.split('?')[0])), plain = ['audio-en', 'audio-zh'].flatMap(d => readdirSync(join(root, d)).filter(f => f.endsWith('.m4a')).map(f => d + '/' + f)).filter(p => !listed.has(p) && cacheOf(config, '/' + p) !== LONG);
  // 网页、脚本、清单、数据：整个拿下来，内容也要和本地一样。录音的内容 checkLive 已经比过，这里只看响应头
  const todo = [{ path: '', file: 'index.html', page: true }, ...PAGES.map(p => ({ path: p, file: p, page: true })), ...scripts.map(p => ({ path: p, file: p.split('?')[0] })),
    ...[FILE, EN_FILE, ...readdirSync(join(root, 'data')).map(f => 'data/' + f)].map(p => ({ path: p, file: p })), ...[...recs, ...plain].map(p => ({ path: p, head: true }))], n = todo.length;
  const one = async x => {
    const url = base + x.path, long = cacheOf(config, '/' + x.path.split('?')[0]) === LONG, no = why => bad.push({ w: x.path || '首页', why, url });
    let r; try { r = await get(url, { method: x.head ? 'HEAD' : 'GET', cache: 'no-store', redirect: 'follow' }); } catch (e) { return no('没连上（' + ((e.cause && e.cause.code) || e.message) + '）'); }
    if (!r.ok) return no('打不开（' + r.status + '）');
    const cc = r.headers.get('cache-control') || '';
    if (long && !/max-age=31536000/.test(cc)) no(`没有让浏览器存一年（现在是 ${cc || '没写'}）`);
    if (!long && /max-age=[1-9]/.test(cc)) no(`不该存着：内容换了网址不变（现在是 ${cc}）`);
    if (x.head) return;
    const body = Buffer.from(await r.arrayBuffer()), h = hashOf(body), want = hashOf(read(x.file));
    if (h !== want) no(`内容不一样（线上 ${h}，本地 ${want}）`);
    if (!x.page) return;
    const src = (/(?:^|;)\s*script-src ([^;]*)/.exec(r.headers.get('content-security-policy') || '') || [])[1];
    if (src === undefined) return no('没有 CSP');
    if (src.includes("'unsafe-inline'")) no('CSP 的 script-src 还有 unsafe-inline');
    else if (inlineHashes(String(body)).some(x => !src.includes(x))) no('网页里的脚本不在 CSP 里，浏览器不会运行它，页面打不开');
  };
  const go = async () => { for (let x; (x = todo.shift());) await one(x); };
  await Promise.all(Array.from({ length: 8 }, go));
  return { ok: !bad.length, n, bad };
}
// 不能让人打开的东西。LOCK 是只有 ADMIN_KEY 能用的接口：没口令、口令不对都要是 401。
// OPEN 是不用口令的：乱写的内容要被挡回去（说明后端在、检查也在），不存在的编号拿到的是空的
const HIDE = ['cloud-functions/api/inbox/index.js', 'cloud-functions/api/inbox/photo.js', 'cloud-functions/_lib/inbox.js', 'cloud-functions/_lib/places.js', 'cloud-functions/_lib/pages-blob.cjs', '_lib/inbox.js', '_lib/places.js', 'api/inbox/index.js', 'api/inbox/photo.js', 'package.json', 'package-lock.json', 'node_modules/@edgeone/pages-blob/package.json', '.edgeone/project.json', 'photos/', 'items/'];
const ID = '00000000-0000-4000-8000-000000000000', LOCK = [['GET', 'api/inbox'], ['GET', 'api/inbox?news=1'], ['GET', 'api/inbox?before=2099-01-01'], ['PATCH', 'api/inbox'], ['DELETE', 'api/inbox?id=' + ID], ['GET', `api/inbox/photo?id=${ID}&n=1`]];
const OPEN = [[400, 'POST', 'api/inbox'], [415, 'PUT', `api/inbox/photo?id=${ID}&n=1`], [200, 'GET', 'api/inbox?ids=' + ID, '{"items":[]}']];
export async function checkPrivate(site, get = fetch) {
  const base = site.replace(/\/?$/, '/'), bad = [];
  const one = async (want, method, path, key, body) => {
    let got; try { const r = await get(base + path, { method, cache: 'no-store', redirect: 'follow', headers: key ? { 'X-Key': key } : {}, body: /POST|PUT|PATCH/.test(method) ? '{}' : undefined }); got = r.status; if (r.headers.get('access-control-allow-origin')) got += '，还允许别的网站来访问'; const t = Buffer.from(await r.arrayBuffer()).toString(); if (body && got === want && t !== body) got += '，内容不是 ' + body; } catch (e) { got = '没连上'; }
    if (got !== want) bad.push({ w: method + (key ? ' 错的口令' : ''), why: `应该是 ${want}，实际是 ${got}`, url: base + path });
  };
  await Promise.all([...HIDE.map(p => one(404, 'GET', p)), ...LOCK.flatMap(([m, p]) => [one(401, m, p), one(401, m, p, 'x'.repeat(43))]), ...OPEN.map(([want, m, p, body]) => one(want, m, p, '', body))]);
  return { ok: !bad.length, n: HIDE.length + LOCK.length * 2 + OPEN.length, bad };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const site = process.argv[2] || SITE, [r, p, c] = await Promise.all([checkLive(site), checkPrivate(site), checkHeaders(site)]);
  if (r.ok) console.log(`✓ ${site}：清单和 ${r.n} 个录音都和本地一样`);
  if (c.ok) console.log(`✓ ${site}：${c.n} 个网址的缓存都对（带版本号的脚本、录音存一年，网页、清单、数据每次都问），${PAGES.length} 个网页的 CSP 没有 unsafe-inline，内容和本地一样`);
  if (p.ok) console.log(`✓ ${site}：收集箱的 ${p.n} 处都对（源码 404，没有管理口令 401，乱交的挡回去）`);
  const bad = [...r.bad, ...p.bad, ...c.bad];
  if (bad.length) { console.error(`✗ ${site}：有 ${bad.length} 处不对\n` + bad.slice(0, 20).map(x => `  ${x.w}：${x.why}\n    ${x.url}`).join('\n') + '\n  下一步看 docs/部署.md 的「核对没过怎么办」'); process.exitCode = 1; }
}
