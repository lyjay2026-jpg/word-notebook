/* 部署以后核对：线上的录音是不是和本地一样（步骤见 docs/部署.md）。
     npm run check:live                          查 https://sandyisthebest.cn
     npm run check:live -- https://别的网址/
   从线上拿清单，再照清单里带哈希的网址把录音全部下载下来，一个一个比内容。有一个不一样就报错。
   再看收集箱：后端源码、package.json 直接打开都要是 404；没带口令的请求都要是 401。 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { FILE, ROOT, hashOf } from './audio-manifest.mjs';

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
  const todo = [['audio/', m.words], ['audio-override/', m.override]].flatMap(([dir, o]) => Object.entries(o).map(([w, x]) => ({ w, path: dir + x.file + '?v=' + x.hash, hash: x.hash }))), n = todo.length;
  const one = async () => { for (let x; (x = todo.shift());) { const why = await down(x.path, x.hash); if (why) bad.push({ w: x.w, why, url: base + x.path }); } };
  await Promise.all(Array.from({ length: 8 }, one));
  return { ok: !bad.length, n, bad };
}
// 不能让人打开的东西。写 401 的是接口：没口令、口令不对都要拦住
const HIDE = ['cloud-functions/api/inbox/index.js', 'cloud-functions/api/inbox/photo.js', 'cloud-functions/_lib/inbox.js', 'cloud-functions/_lib/pages-blob.cjs', '_lib/inbox.js', 'api/inbox/index.js', 'api/inbox/photo.js', 'package.json', 'package-lock.json', 'node_modules/@edgeone/pages-blob/package.json', '.edgeone/project.json', 'photos/', 'items/'];
const ID = '00000000-0000-4000-8000-000000000000', LOCK = [['GET', 'api/inbox'], ['GET', 'api/inbox?news=1'], ['POST', 'api/inbox'], ['PATCH', 'api/inbox'], ['DELETE', 'api/inbox?id=' + ID], ['PUT', `api/inbox/photo?id=${ID}&n=1`], ['GET', `api/inbox/photo?id=${ID}&n=1`]];
export async function checkPrivate(site, get = fetch) {
  const base = site.replace(/\/?$/, '/'), bad = [];
  const one = async (want, method, path, key) => {
    let got; try { const r = await get(base + path, { method, cache: 'no-store', redirect: 'follow', headers: key ? { 'X-Key': key } : {}, body: /POST|PUT|PATCH/.test(method) ? '{}' : undefined }); got = r.status; if (r.headers.get('access-control-allow-origin')) got += '，还允许别的网站来访问'; await r.arrayBuffer(); } catch (e) { got = '没连上'; }
    if (got !== want) bad.push({ w: method + (key ? ' 错的口令' : ''), why: `应该是 ${want}，实际是 ${got}`, url: base + path });
  };
  await Promise.all([...HIDE.map(p => one(404, 'GET', p)), ...LOCK.flatMap(([m, p]) => [one(401, m, p), one(401, m, p, 'x'.repeat(43))])]);
  return { ok: !bad.length, n: HIDE.length + LOCK.length * 2, bad };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const site = process.argv[2] || SITE, [r, p] = await Promise.all([checkLive(site), checkPrivate(site)]);
  if (r.ok) console.log(`✓ ${site}：清单和 ${r.n} 个录音都和本地一样`);
  if (p.ok) console.log(`✓ ${site}：收集箱的 ${p.n} 处都拦住了（源码 404，没口令 401）`);
  const bad = [...r.bad, ...p.bad];
  if (bad.length) { console.error(`✗ ${site}：有 ${bad.length} 处不对\n` + bad.slice(0, 20).map(x => `  ${x.w}：${x.why}\n    ${x.url}`).join('\n') + '\n  下一步看 docs/部署.md 的「核对没过怎么办」'); process.exitCode = 1; }
}
