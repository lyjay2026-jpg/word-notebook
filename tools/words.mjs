/* 背单词页的词，一次列全：课本单词和拓展词、短语（去掉重复的一共 340 个）。录音脚本和清单、测试都从这里取。
   node tools/words.mjs 印出 JSON：[{ w, m, say（英文怎么念）, zh（中文怎么念）, tip, en: [英文录音的编号] }] */
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const ASK = createRequire(import.meta.url)('../js/ask-core.js');
// 课本单词写在 index.html 里（const BOOK）：每项「*英文=中文=配图」
export function book(html) {
  const s = html.slice(html.indexOf('const BOOK = ['), html.indexOf('].map(([u, s])', html.indexOf('const BOOK = [')));
  return [...s.matchAll(/^\['(Unit \d+)', '(.*)'\],?$/gm)].flatMap(([, u, l]) => l.replace(/\\'/g, "'").split('|').map(p => { const [w, m] = p.split('='); return { w: w.replace(/^\*/, ''), m, u }; }));
}
export function words(root = ROOT) {
  const G = JSON.parse(readFileSync(join(root, 'data/english-3a-guina.json'), 'utf8')), A = JSON.parse(readFileSync(join(root, 'data/english-3a-ask.json'), 'utf8'));
  const ph = G.units.flatMap(U => U.phrases.map((x, i) => ({ ...x, id: 'p' + U.u + '-' + (i + 1) }))), out = new Map();
  for (const x of [...book(readFileSync(join(root, 'index.html'), 'utf8')), ...G.units.flatMap(U => U.words), ...ph]) {
    const k = ASK.lc(x.w); if (out.has(k)) continue;
    const mine = ph.filter(p => ASK.lc(p.w) === k), q = ASK.prompt(A, x);
    out.set(k, { w: x.w, m: x.m, say: (mine.find(p => p.say) || {}).say || x.w, zh: q.say, tip: q.tip, en: mine.length ? mine.map(p => p.id) : ['w-' + ASK.slug(x.w)] });
  }
  return [...out.values()];
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) console.log(JSON.stringify(words()));
