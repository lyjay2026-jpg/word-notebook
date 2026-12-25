/* 给页面里引用的 js 盖版本号（内容变了号就变），再给整页盖一个版本号。
   改过 js/ 或者页面以后跑一下：npm run stamp。忘了跑，npm test 会报错。 */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const PAGES = ['index.html', 'juzi.html', 'juxing.html', 'yuwen.html', 'shuxue.html', 'jisuan.html', 'dazi.html', 'shouji.html', 'shouji-admin.html'];
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 8);
export function stamp(html, read) {
  html = html.replace(/<script src="([^"?:]+\.js)(?:\?v=[^"]*)?"><\/script>/g, (_, f) => `<script src="${f}?v=${hash(read(f))}"></script>`);
  const V = /<meta name="ver" content="[^"]*">/;
  return html.replace(V, `<meta name="ver" content="${hash(html.replace(V, ''))}">`);
}
// https://pages.edgeone.ai/zh/document/edgeone-json 每个 header 的值最多 1000 字符。
export function withCsp(config, pages) {
  const header = config.headers.find(h => h.source === '/*').headers.find(h => h.key === 'Content-Security-Policy');
  const hashes = new Set();
  for (const html of pages) {
    for (const [, attrs, code] of html.replace(/\r\n?/g, '\n').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
      if (!/\ssrc\s*=/i.test(attrs)) hashes.add("'sha256-" + createHash('sha256').update(code).digest('base64') + "'");
    }
  }
  const pattern = /\bscript-src\s+[^;]*/gi;
  if (header.value.match(pattern)?.length !== 1) throw new Error('请检查 CSP script-src');
  header.value = header.value.replace(pattern, "script-src 'self' " + [...hashes].join(' '));
  if (header.value.length > 1000) throw new Error('CSP 超过 1000 字符');
  return config;
}

function main() {
  for (const f of PAGES) {
    const old = readFileSync(join(root, f), 'utf8'), now = stamp(old, p => readFileSync(join(root, p)));
    if (now !== old) writeFileSync(join(root, f), now);
    console.log(f, now === old ? '没变' : '盖了新版本号');
  }
  const path = join(root, 'edgeone.json');
  const config = withCsp(JSON.parse(readFileSync(path, 'utf8')), PAGES.map(f => readFileSync(join(root, f), 'utf8')));
  writeFileSync(path, JSON.stringify(config, null, 2) + '\n');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
