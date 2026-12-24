// 归纳纸上的拓展单词和短语（data/english-3a-guina.json，单词页「词库」里的两张卡）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const D = JSON.parse(readFileSync(join(root, 'data/english-3a-guina.json'), 'utf8'));
const HTML = readFileSync(join(root, 'index.html'), 'utf8');
// 课本单词表（index.html 里的 BOOK），只取英文
const bookSrc = HTML.slice(HTML.indexOf('const BOOK = [') + 13, HTML.indexOf('].map(([u, s])', HTML.indexOf('const BOOK = [')) + 1);
const BOOK = new Set(eval(bookSrc).flatMap(([, l]) => l.split('|').map(p => p.split('=')[0].replace(/^\*/, '').toLowerCase())));
const PH = D.units.flatMap(U => U.phrases.map((x, i) => Object.assign({ id: `p${U.u}-${i + 1}`, u: U.u }, x)));
const WD = D.units.flatMap(U => U.words.map(x => Object.assign({ u: U.u }, x)));

test('Unit 1–9，每个单元的拓展单词和短语条数', () => {
  assert.deepEqual(D.units.map(U => U.u), [1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(D.units.map(U => U.words.length), [0, 14, 8, 1, 3, 4, 14, 2, 2]);
  assert.deepEqual(D.units.map(U => U.phrases.length), [14, 10, 18, 14, 25, 12, 13, 22, 24]);
});

test('拓展单词：课本单词表里没有，前面单元出现过的也不再放', () => {
  const seen = new Set();
  for (const x of WD) {
    const k = x.w.toLowerCase();
    assert.ok(!BOOK.has(k), `Unit ${x.u} 的 ${x.w} 课本单词表里已经有了`);
    assert.ok(!seen.has(k), `${x.w} 重复了`); seen.add(k);
  }
  for (const w of ['running', 'dancing', 'myself', 'sunflower', 'strawberries', 'air', 'helper', 'herself', 'taikonaut', 'interview', 'notice', 'first']) assert.ok(seen.has(w), '少了 ' + w);
});

test('每条都有英文、自己写的中文；一个单元里不重复；只有两条带数字，读法写好了', () => {
  for (const U of D.units) for (const k of ['words', 'phrases']) {
    const s = new Set();
    for (const x of U[k]) {
      assert.ok(x.w && /[一-龥]/.test(x.m), JSON.stringify(x));
      assert.ok(!s.has(x.w.toLowerCase()), `Unit ${U.u} 的 ${x.w} 重复了`); s.add(x.w.toLowerCase());
      assert.ok(!/\//.test(x.w), x.w + '：left/right 这种要拆成两条');
    }
  }
  assert.deepEqual(PH.filter(x => /\d/.test(x.w)).map(x => [x.w, x.say]), [["at 9 o'clock", "at nine o'clock"], ['help an old man find Shanghai No.1 School', 'help an old man find Shanghai Number One School']]);
  for (const x of PH.filter(x => x.w.includes('...'))) assert.ok(x.say && !x.say.includes('...'), x.w + ' 要写 say，不念省略号');
  assert.equal(PH.find(x => x.w === "Minmin's goal").m, '旻旻的目标');
  for (const w of ['turn left', 'turn right', 'on your left', 'on your right', 'give them my old toys', 'give my old toys to them', 'make a plan and follow it']) assert.ok(PH.some(x => x.w === w), '少了 ' + w);
});

test('不放孩子的个人信息', () => {
  const raw = readFileSync(join(root, 'data/english-3a-guina.json'), 'utf8');
  assert.doesNotMatch(raw, /学号|班级|姓名|陈/);
});

test('每条短语都有做好的朗读（audio-en/p…），来源记在 picks-word-en.json 里（没重录的还在 picks-en.json）', () => {
  const [old, now] = ['picks-en.json', 'picks-word-en.json'].map(f => JSON.parse(readFileSync(join(root, 'tools/voice', f), 'utf8'))), picks = { ...old, ...now };
  for (const x of PH) {
    const f = join(root, 'audio-en', x.id + '.m4a');
    assert.ok(existsSync(f) && statSync(f).size > 3000, '缺朗读：' + x.id);
    assert.ok(picks[x.id], '没有记录 ' + x.id);
    assert.ok(!(old[x.id] && now[x.id]), x.id + ' 两边都记了，旧的那条该删');
  }
  assert.deepEqual(Object.keys(picks).filter(k => /^p\d/.test(k)).sort(), PH.map(x => x.id).sort());
});

test('单词页：读进来、两张卡、加入按钮、短语先放做好的音频、带数字的才出数字键', () => {
  assert.ok(HTML.includes("fetch('data/english-3a-guina.json'"));
  assert.ok(HTML.includes("PH_AUDIO[lk] = 'audio-en/p' + U.u + '-' + (i + 1) + '.m4a';"));
  assert.ok(HTML.includes("vBook(per, have) + vMore('words', per, have) + vMore('phrases', per, have)"));
  assert.ok(HTML.includes('📗 拓展单词') && HTML.includes('📙 短语'));
  assert.ok(HTML.includes('addMore(el) {') && HTML.includes('addMoreAll(el) {'));
  assert.ok(HTML.includes("ASK.recUrl(MAN, k) || PH_AUDIO[k] || 'audio-en/' + ASK.file(k)"), '照清单放做好的录音，清单没拿到就按文件名');
  assert.ok(HTML.includes("if (url) return { w, srcs: [{ k: '录音', url, pre: true, rate }]"), '有录音的词不走有道');
  assert.ok(HTML.includes("${num ? `<div class=\"kr\">${row('1234567890')}</div>` : ''}"));
  assert.ok(HTML.includes("READY = Promise.all([loadGuina(), loadAsk(), loadRecs()])"), "打开页面就读：拓展词和短语、中文念法、录音清单");
});

test('判对错：No.1 写成 No1、No 1 都算对；标点和省略号不用写', () => {
  const src = HTML.match(/const norm = .*\n/)[0] + HTML.match(/const key = s => norm.*\n/)[0];
  const key = new Function(src + 'return key;')();
  const same = (a, b) => key(a).toLowerCase() === key(b).toLowerCase();
  const sh = 'help an old man find Shanghai No.1 School';
  assert.ok(same('help an old man find shanghai No1 school', sh));
  assert.ok(same('help an old man find shanghai no 1 school', sh));
  assert.ok(same("at 9 o'clock", "at 9 o'clock"));
  assert.ok(same('want to', 'want to ...'));
  assert.ok(same('grow for', 'grow ... for ...'));
  assert.ok(same('in rivers lakes and seas', 'in rivers, lakes and seas'));
  assert.ok(!same('help an old man find shanghai no 2 school', sh));
  assert.ok(same('beautiful', 'beautiful') && !same('beautful', 'beautiful'));
});

test('「听中文」里 Minmin 照归纳纸念「旻旻」', () => {
  const J = JSON.parse(readFileSync(join(root, 'data/english-3a-juzi.json'), 'utf8'));
  assert.equal(J.zhNames.Minmin, '旻旻');
});

test('Unit 9：拓展单词只有 festival、wait（miss、visit、celebrate、holiday、when 课本单词表里已经有）', () => {
  assert.deepEqual(D.units.find(U => U.u === 9).words.map(x => x.w), ['festival', 'wait']);
  for (const w of ['miss', 'visit', 'celebrate', 'holiday', 'when']) assert.ok(BOOK.has(w), '课本单词表里没有 ' + w);
});

test('页面上的「Unit 1–几」跟着数据走，不写死；两份归纳纸数据最后一个单元一样', () => {
  const J = JSON.parse(readFileSync(join(root, 'data/english-3a-juzi.json'), 'utf8')), JUZI = readFileSync(join(root, 'juzi.html'), 'utf8');
  const last = D.units.at(-1).u;
  assert.equal(J.units.at(-1).u, last);
  // 课本单词表是写在 index.html 里的 10 个单元，不算
  const fixed = s => (s.replace(/Unit 1–10/g, '').match(/Unit 1 ?[–→] ?\d+/g) || []);
  for (const [f, s] of [['index.html', HTML], ['juzi.html', JUZI], ['guina about', D.about], ['juzi about', J.about]]) assert.deepEqual(fixed(s.replace('（Unit 1 → 10）', '')), [], f + ' 里还有写死的单元范围');
  const src = HTML.match(/const uRange = .*\n/)[0];
  assert.equal(new Function('uLast', src + 'return uRange();')(last), 'Unit 1–' + last);
  assert.equal(new Function('uLast', src + 'return uRange();')(0), '');
});
