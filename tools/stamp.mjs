/* 给页面里引用的 js 盖版本号（内容变了号就变），再给整页盖一个版本号。
   改过 js/ 或者页面以后跑一下：npm run stamp。忘了跑，npm test 会报错。 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
// 有哪些练习页只写在 js/modules.js；收集箱的两页不算练习，单独加上
const MODULES = createRequire(import.meta.url)(join(root, 'js/modules.js'));
export const PAGES = [...MODULES.LIST.map(x => x.page), 'shouji.html', 'shouji-admin.html'];
// 后台认哪些「地方」：照 js/modules.js 生成一份放进 cloud-functions（后台打包时拿不到 js/ 里的文件）
export const PLACES_FILE = 'cloud-functions/_lib/places.js';
export const placesFile = mod => `// 收集箱「哪个地方」的名单。npm run stamp 照 js/modules.js 生成的，不要手改。\nexport const PLACES = ${JSON.stringify(mod.places())};\n`;
const hash = s => createHash('sha256').update(s).digest('hex').slice(0, 8);
export function stamp(html, read) {
  html = html.replace(/<script src="([^"?:]+\.js)(?:\?v=[^"]*)?"><\/script>/g, (_, f) => `<script src="${f}?v=${hash(read(f))}"></script>`);
  const V = /<meta name="ver" content="[^"]*">/;
  return html.replace(V, `<meta name="ver" content="${hash(html.replace(V, ''))}">`);
}
// https://pages.edgeone.ai/zh/document/edgeone-json 每个 header 的值最多 1000 字符。
// 网页里直接写的每一段脚本的哈希，CSP 里要用的写法
export function inlineHashes(html) {
  const out = [];
  for (const [, attrs, code] of html.replace(/\r\n?/g, '\n').matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (!/\ssrc\s*=/i.test(attrs)) out.push("'sha256-" + createHash('sha256').update(code).digest('base64') + "'");
  }
  return out;
}
export function withCsp(config, pages) {
  const header = config.headers.find(h => h.source === '/*').headers.find(h => h.key === 'Content-Security-Policy');
  const hashes = new Set(pages.flatMap(inlineHashes));
  const pattern = /\bscript-src\s+[^;]*/gi;
  if (header.value.match(pattern)?.length !== 1) throw new Error('请检查 CSP script-src');
  header.value = header.value.replace(pattern, "script-src 'self' " + [...hashes].join(' '));
  if (header.value.length > 1000) throw new Error('CSP 超过 1000 字符：EdgeOne 一个响应头最多这么长，页面太多放不下每页的哈希了。把几页里直接写的脚本挪到 js/ 里（外面的脚本不占哈希）');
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
  const file = join(root, PLACES_FILE), now = placesFile(MODULES), same = existsSync(file) && readFileSync(file, 'utf8') === now;
  if (!same) writeFileSync(file, now);
  console.log(PLACES_FILE, same ? '没变' : '照 js/modules.js 写好了');
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) main();
