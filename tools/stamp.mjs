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
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) for (const f of PAGES) {
  const old = readFileSync(join(root, f), 'utf8'), now = stamp(old, p => readFileSync(join(root, p)));
  if (now !== old) writeFileSync(join(root, f), now);
  console.log(f, now === old ? '没变' : '盖了新版本号');
}
