/* 生成 audio/manifest.json（语文词语）和 audio-en/manifest.json（背单词的英文、中文录音）：每个词用哪个录音文件、内容哈希是多少。格式见 docs/audio.md。
   换过 audio/、audio-override/，或者 audio-en/、audio-zh/ 里 w-、p 开头的录音以后跑一下：npm run audio:manifest。忘了跑，npm test 会报错。 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { words as allEn } from './words.mjs';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..'), FILE = 'audio/manifest.json', EN_FILE = 'audio-en/manifest.json';
const YW = createRequire(import.meta.url)(join(ROOT, 'js/yuwen-core.js')), ASK = createRequire(import.meta.url)(join(ROOT, 'js/ask-core.js'));
export const hashOf = b => createHash('sha256').update(b).digest('hex').slice(0, 8);

export function build(root = ROOT) {
  const ws = YW.allWords(JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'))).map(x => x.w);   // 按课本顺序
  const list = dir => Object.fromEntries(ws.map(w => [w, YW.audioFile(w)]).filter(([, f]) => existsSync(join(root, dir, f))).map(([w, f]) => [w, { file: f, hash: hashOf(readFileSync(join(root, dir, f))) }]));
  const words = list('audio'), miss = ws.filter(w => !words[w]);
  if (miss.length) throw new Error(`audio/ 里少了 ${miss.length} 个词的录音：${miss.slice(0, 10).join('、')}`);
  return { v: 1, words, override: list('audio-override') };
}
// 背单词的 340 个词：英文和中文各一个录音
export function buildEn(root = ROOT, ws = allEn(root)) {
  const miss = [], one = (dir, f) => { const p = join(root, dir, f); if (!existsSync(p)) { miss.push(dir + '/' + f); return null; } return { file: f, hash: hashOf(readFileSync(p)) }; };
  const list = (dir, name) => Object.fromEntries(ws.map(x => [ASK.lc(x.w), one(dir, name(x))]));
  const en = list('audio-en', x => x.en[0] + '.m4a'), zh = list('audio-zh', x => ASK.file(x.w));
  if (miss.length) throw new Error(`背单词少了 ${miss.length} 个录音：${miss.slice(0, 10).join('、')}`);
  return { v: 1, en, zh };
}
// 一个词一行：换了哪几个录音，git 里一眼看得出
const part = o => { const ks = Object.keys(o); return ks.length ? '{\n' + ks.map(w => `    ${JSON.stringify(w)}: ${JSON.stringify(o[w])}`).join(',\n') + '\n  }' : '{}'; };
export const textEn = m => `{\n  "v": ${m.v},\n  "en": ${part(m.en)},\n  "zh": ${part(m.zh)}\n}\n`;
export function textOf(m) {
  return `{\n  "v": ${m.v},\n  "words": ${part(m.words)},\n  "override": ${part(m.override)}\n}\n`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  try {
    const f = join(ROOT, FILE), m = build(), now = textOf(m), old = existsSync(f) ? readFileSync(f, 'utf8') : '';
    if (now !== old) writeFileSync(f, now);
    const was = YW.readManifest(old ? JSON.parse(old) : null), diff = Object.keys(m.words).filter(w => !was || !was.words[w] || was.words[w].hash !== m.words[w].hash).length;
    console.log(`${FILE} ${now === old ? '没变' : `写好了，换了 ${diff} 个词的录音`}：${Object.keys(m.words).length} 个词，真人录音 ${Object.keys(m.override).length} 个，录音版本 ${YW.recVer(m)}`);
    const f2 = join(ROOT, EN_FILE), m2 = buildEn(), now2 = textEn(m2), old2 = existsSync(f2) ? readFileSync(f2, 'utf8') : '', was2 = old2 ? JSON.parse(old2) : { en: {}, zh: {} };
    if (now2 !== old2) writeFileSync(f2, now2);
    const n2 = ['en', 'zh'].reduce((a, k) => a + Object.keys(m2[k]).filter(w => !was2[k][w] || was2[k][w].hash !== m2[k][w].hash).length, 0);
    console.log(`${EN_FILE} ${now2 === old2 ? '没变' : `写好了，换了 ${n2} 个录音`}：英文 ${Object.keys(m2.en).length} 个词，中文 ${Object.keys(m2.zh).length} 个词`);
  } catch (e) { console.error('停下了：' + e.message); process.exitCode = 1; }
}
