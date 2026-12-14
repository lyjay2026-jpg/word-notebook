/* 真人录音：个别合成实在读不对的词，用录音代替。录音文件用词起名（热闹.m4a；m4a、mp3、wav 都行）：
     npm run voice:record -- ~/Desktop/录音            整个文件夹
     npm run voice:record -- ~/Desktop/录音/热闹.m4a    一个
   会去掉头尾空白、调到和别的词一样响，放进 audio-override/，网页优先放这里的。
   不想用了：把 audio-override/ 里那个文件删掉，再跑一遍 npm run voice:record。 */
import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { basename, dirname, extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { fromFile, tidy, toM4a } from './wav.mjs';
import { loadWords } from './tencent.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), DIR = join(ROOT, 'audio-override');
const YW = createRequire(import.meta.url)(join(ROOT, 'js/yuwen-core.js'));
// 清单永远照文件夹里实际有的来
export function listOf(files, words) { const by = new Map(words.map(x => [YW.audioFile(x.w), x.w])); return files.filter(f => by.has(f)).map(f => by.get(f)).sort(); }
export function record(paths, dir = DIR, words = loadWords()) {
  const files = paths.flatMap(p => (statSync(p).isDirectory() ? readdirSync(p).map(f => join(p, f)) : [p])).filter(f => /\.(m4a|mp3|wav|aac|aiff?|caf)$/i.test(f)), log = [];
  for (const f of files) {
    const w = basename(f, extname(f)).normalize('NFC').trim();
    if (!words.some(x => x.w === w)) { log.push(`✗ ${basename(f)}：词语表里没有「${w}」，文件名要正好是这个词`); continue; }
    const a = tidy(fromFile(f), .2, true); toM4a(a, join(dir, YW.audioFile(w)));
    log.push(`✓ ${w}（${a.sec.toFixed(1)} 秒）` + (a.sec < .5 || a.sec > 3 ? '  长度不太对，听一下' : ''));
  }
  const ws = listOf(readdirSync(dir), words); writeFileSync(join(dir, 'list.json'), JSON.stringify(ws) + '\n');
  return { log, ws };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try { const r = record(process.argv.slice(2)); if (r.log.length) console.log(r.log.join('\n')); console.log(`现在用真人录音的词 ${r.ws.length} 个：${r.ws.join('、') || '没有'}`); } catch (e) { console.error('停下了：' + e.message); process.exitCode = 1; }
}
