/* 本地预览收集箱：npm run preview，再打开 http://localhost:4180/preview
   跑的是真的后端代码，只是 Blob 换成这台电脑上的一个文件（.preview/，不进仓库）。
   只有这台电脑打得开。口令是预览专用的，每次启动都是新的，和正式的没关系。 */
import http from 'node:http';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { makeInbox } from '../cloud-functions/_lib/inbox.js';
import { fakeBlob } from './fake-blob.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const TYPE = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.m4a': 'audio/mp4', '.png': 'image/png', '.jpg': 'image/jpeg' };

// 把 Node 的请求交给后端（后端用的是标准的 Request / Response，和 EdgeOne 上一样）。/api/inbox 以外的都不管
export async function apiHandle(inbox, q, r) {
  const url = new URL(q.url, 'http://localhost'), run = { '/api/inbox': inbox.items, '/api/inbox/photo': inbox.photo }[url.pathname];
  if (!run) { r.writeHead(404); return r.end(); }
  const parts = []; for await (const c of q) parts.push(c);
  const body = Buffer.concat(parts), res = await run(new Request(url, { method: q.method, headers: new Headers(Object.entries(q.headers).filter(([, v]) => typeof v === 'string')), body: ['GET', 'HEAD'].includes(q.method) || !body.length ? undefined : body }), q.socket.remoteAddress);
  res.headers.forEach((v, k) => r.setHeader(k, v));
  r.writeHead(res.status); r.end(Buffer.from(await res.arrayBuffer()));
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const port = +process.env.PORT || 4180, env = { FAMILY_KEY: randomBytes(32).toString('base64url'), ADMIN_KEY: randomBytes(32).toString('base64url') };
  const blob = fakeBlob(join(ROOT, '.preview')), inbox = makeInbox({ store: () => blob, env }), rule = JSON.parse(readFileSync(join(ROOT, 'edgeone.json'), 'utf8')).headers[0].headers;
  http.createServer(async (q, r) => {
    for (const { key, value } of rule) if (key !== 'Strict-Transport-Security') r.setHeader(key, value);
    const path = decodeURIComponent(new URL(q.url, 'http://localhost').pathname);
    if (path.startsWith('/api/')) return apiHandle(inbox, q, r);
    if (path === '/preview') { r.writeHead(200, { 'Content-Type': TYPE['.html'], 'Cache-Control': 'no-store' }); return r.end(`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>收集箱预览</title><body style="font:18px/2 -apple-system,sans-serif;padding:24px"><h1>收集箱本地预览</h1><p><a href="/shouji.html#k=${env.FAMILY_KEY}">家里看到的</a></p><p><a href="/shouji-admin.html#k=${env.ADMIN_KEY}">你看到的</a></p><p><a href="/index.html">首页</a></p>`); }
    const f = join(ROOT, path === '/' ? 'index.html' : path);
    if (!f.startsWith(ROOT) || /\/(\.|node_modules|cloud-functions|package)/.test(path) || !existsSync(f) || statSync(f).isDirectory()) { r.writeHead(404); return r.end('404'); }
    r.writeHead(200, { 'Content-Type': TYPE[extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); r.end(readFileSync(f));
  }).listen(port, '127.0.0.1', () => console.log(`收集箱预览：http://localhost:${port}/preview`));
}
