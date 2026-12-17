/* 生成 audio/manifest.json：每个词用哪个录音文件、内容哈希是多少。格式见 docs/audio.md。
   换过 audio/ 或 audio-override/ 里的录音以后跑一下：npm run audio:manifest。忘了跑，npm test 会报错。 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FILE = 'audio/manifest.json';
const YW = createRequire(import.meta.url)(join(ROOT, 'js/yuwen-core.js'));
export const hashOf = b => createHash('sha256').update(b).digest('hex').slice(0, 8);

export function build(root = ROOT) {
  const ws = YW.allWords(JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'))).map(x => x.w);   // 按课本顺序
  const list = dir => Object.fromEntries(ws.map(w => [w, YW.audioFile(w)]).filter(([, f]) => existsSync(join(root, dir, f))).map(([w, f]) => [w, { file: f, hash: hashOf(readFileSync(join(root, dir, f))) }]));
  const words = list('audio'), miss = ws.filter(w => !words[w]);
  if (miss.length) throw new Error(`audio/ 里少了 ${miss.length} 个词的录音：${miss.slice(0, 10).join('、')}`);
  return { v: 1, words, override: list('audio-override') };
}
// 一个词一行：换了哪几个录音，git 里一眼看得出
export function textOf(m) {
  const part = o => { const ks = Object.keys(o); return ks.length ? '{\n' + ks.map(w => `    ${JSON.stringify(w)}: ${JSON.stringify(o[w])}`).join(',\n') + '\n  }' : '{}'; };
  return `{\n  "v": ${m.v},\n  "words": ${part(m.words)},\n  "override": ${part(m.override)}\n}\n`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    const f = join(ROOT, FILE), m = build(), now = textOf(m), old = existsSync(f) ? readFileSync(f, 'utf8') : '';
    if (now !== old) writeFileSync(f, now);
    const was = YW.readManifest(old ? JSON.parse(old) : null), diff = Object.keys(m.words).filter(w => !was || !was.words[w] || was.words[w].hash !== m.words[w].hash).length;
    console.log(`${FILE} ${now === old ? '没变' : `写好了，换了 ${diff} 个词的录音`}：${Object.keys(m.words).length} 个词，真人录音 ${Object.keys(m.override).length} 个，录音版本 ${YW.recVer(m)}`);
  } catch (e) { console.error('停下了：' + e.message); process.exitCode = 1; }
}
