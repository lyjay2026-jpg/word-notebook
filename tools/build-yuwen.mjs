// 开发用：把语文听写要用的第三方文件拷进网站目录。网站本身不需要构建。
//   npm install && npm run build:yuwen
// 1. vendor/hanzi-writer.min.js（田字格手写，MIT 许可）
// 2. hanzi/<字的编码>.json：只拷词语表里用到的字的笔顺数据（Arphic 许可），放在自己网站上，国内也打得开
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, rmSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const YW = require(join(root, 'js/yuwen-core.js'));

const nm = join(root, 'node_modules');
const data = JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'));
const chars = YW.charsOf(data);

mkdirSync(join(root, 'vendor'), { recursive: true });
copyFileSync(join(nm, 'hanzi-writer/dist/hanzi-writer.min.js'), join(root, 'vendor/hanzi-writer.min.js'));
copyFileSync(join(nm, 'hanzi-writer/LICENSE'), join(root, 'vendor/hanzi-writer-LICENSE.txt'));

const out = join(root, 'hanzi');
if (existsSync(out)) for (const f of readdirSync(out)) if (f.endsWith('.json')) rmSync(join(out, f));
mkdirSync(out, { recursive: true });
const missing = [];
let bytes = 0;
for (const ch of chars) {
  const src = join(nm, 'hanzi-writer-data', ch + '.json');
  if (!existsSync(src)) { missing.push(ch); continue; }
  // 只留 hanzi-writer 要用的字段，文件小一点
  const d = JSON.parse(readFileSync(src, 'utf8'));
  const s = JSON.stringify({ strokes: d.strokes, medians: d.medians, radStrokes: d.radStrokes });
  writeFileSync(join(out, YW.charFile(ch)), s);
  bytes += Buffer.byteLength(s);
}
copyFileSync(join(nm, 'hanzi-writer-data/ARPHICPL.TXT'), join(out, 'ARPHICPL.TXT'));

console.log(`词语 ${YW.allWords(data).length} 个，用到 ${chars.length} 个字，笔顺数据 ${(bytes / 1024).toFixed(0)} KB`);
if (missing.length) { console.error('这些字没有笔顺数据：' + missing.join(' ')); process.exit(1); }
