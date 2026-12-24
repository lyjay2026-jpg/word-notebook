// 背单词「怎么出题」：听英文 / 听中文 / 看中文（js/ask-core.js、data/english-3a-ask.json、audio-en/、audio-zh/）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { words } from '../tools/words.mjs';
import { buildEn, textEn } from '../tools/audio-manifest.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), read = f => readFileSync(join(root, f), 'utf8'), json = f => JSON.parse(read(f));
const ASK = createRequire(import.meta.url)(join(root, 'js/ask-core.js'));
const W = words(), D = json('data/english-3a-ask.json'), HTML = read('index.html');
const by = w => { const x = W.find(x => x.w === w); assert.ok(x, '没有 ' + w); return { w: x.w, m: x.m, say: x.zh, tip: x.tip }; };
const LIST = W.map(x => ({ w: x.w, m: x.m, say: x.zh }));

test('一共 340 个词；152 个另写了念法，都在这 340 个里', () => {
  assert.equal(W.length, 340); assert.equal(new Set(W.map(x => ASK.lc(x.w))).size, 340);
  const ks = Object.keys(D.words); assert.equal(ks.length, 152);
  for (const k of ks) { assert.equal(k, ASK.lc(k)); assert.ok(W.some(x => ASK.lc(x.w) === k), k + ' 不是这 340 个里的'); assert.ok(D.words[k].say); assert.ok(Object.keys(D.words[k]).every(f => ['say', 'tip'].includes(f))); }
});

test('念法加提示，340 个里没有两个完全一样', () => {
  const seen = new Map();
  for (const x of W) { const k = x.zh.replace(/[，。？！\s]/g, '') + '#' + x.tip; assert.ok(!seen.has(k), `${x.w} 和 ${seen.get(k)} 念法、提示都一样：${k}`); seen.set(k, x.w); }
});

test('念法和提示里没有答案：没有英文词（「加 ing」「s 开头」这种提示除外），没有括号', () => {
  for (const x of W) {
    assert.ok(x.zh && !/[A-Za-z（）()…]/.test(x.zh), `${x.w} 念「${x.zh}」`);
    assert.doesNotMatch(x.tip.replace(/加 ing|\b(the|[a-zA-Z]) 开头/g, ''), /[A-Za-z]/, `${x.w} 的提示「${x.tip}」`);
  }
});

test('没写念法的，用原来的意思：去掉括号，按「；」取前两段，用逗号连起来；家长写的意思里混着英文词，去掉', () => {
  assert.equal(ASK.fromMeaning('（打招呼）欢迎（某人的到来）'), '欢迎'); assert.equal(ASK.fromMeaning('教师；老师；先生'), '教师，老师');
  assert.equal(ASK.fromMeaning('面条（复数 noodles）', 'noodle'), '面条'); assert.equal(ASK.fromMeaning('苹果 apple', 'apple'), '苹果'); assert.equal(ASK.fromMeaning('', 'x'), '');
  assert.deepEqual(ASK.prompt(D, { w: 'Study', m: '学习' }), { say: '学习', tip: 's 开头' }); assert.deepEqual(ASK.prompt(null, { w: 'study', m: '学习' }), { say: '学习', tip: '' });
  assert.deepEqual(ASK.prompt(D, { w: 'constructor', m: '构造' }), { say: '构造', tip: '' });
});

test('意思一样的另一个词：不算错，说清楚要写哪个；意思不一样、拼错的不管', () => {
  const say = (w, typed) => { const it = by(w), t = ASK.twin(it, typed, LIST); return t && ASK.twinSay(it, t); };
  assert.equal(say('study', 'learn'), 'learn 也是学习，这次要写 s 开头的那个'); assert.equal(say('learn', 'Study'), 'study 也是学习，这次要写 l 开头的那个');
  assert.equal(say('draw', 'drawing'), 'drawing 也是画画，这次要写「不加 ing」的那个'); assert.equal(say('tomatoes', 'tomato'), 'tomato 也是番茄，这次要写「不止一个」的那个');
  assert.equal(say('Chinese New Year', 'the spring festival'), 'the Spring Festival 也是春节，这次要写 C 开头，3 个词的那个');
  assert.equal(say('want', 'want to'), 'want to ... 也是想要，这次要写「1 个词」的那个');
  for (const [w, t] of [['study', 'study'], ['study', 'studdy'], ['study', 'book'], ['study', ''], ['hot', 'cold'], ['their', 'they']]) assert.equal(say(w, t), null, w + ' ← ' + t);
  for (const x of W) for (const y of W) { const t = ASK.twin(by(x.w), y.w, LIST); if (t) assert.ok(!ASK.twinSay(by(x.w), t).toLowerCase().split('这次要写')[1].includes(x.w.toLowerCase() + ' '), x.w + ' 的提示露了答案'); }
});

test('340 个词的中文、英文录音一个不缺，文件名不撞', () => {
  assert.equal(new Set(W.map(x => ASK.file(x.w))).size, 340);
  for (const x of W) for (const f of [...x.en.map(e => 'audio-en/' + e + '.m4a'), 'audio-zh/' + ASK.file(x.w)]) assert.ok(existsSync(join(root, f)) && statSync(join(root, f)).size > 3000, '缺 ' + f);
  assert.equal(W.filter(x => x.en[0].startsWith('w-')).length, 189);
});

test('仓库里的清单和录音对得上（换了录音忘了跑 npm run audio:manifest，这里会报错）；网址带哈希', () => {
  assert.ok(read('audio-en/manifest.json') === textEn(buildEn(root)), 'audio-en/manifest.json 旧了，跑一下 npm run audio:manifest');
  const m = ASK.readManifest(json('audio-en/manifest.json')); assert.equal(m.en.size, 340); assert.equal(m.zh.size, 340);
  assert.match(ASK.recUrl(m, 'Read'), /^audio-en\/w-read\.m4a\?v=[0-9a-f]{8}$/); assert.match(ASK.recUrl(m, 'read', true), /^audio-zh\/w-read\.m4a\?v=[0-9a-f]{8}$/); assert.match(ASK.recUrl(m, 'a new start'), /^audio-en\/p1-1\.m4a\?v=/);
  for (const bad of [null, {}, { v: 2 }, []]) assert.equal(ASK.readManifest(bad), null);
  assert.equal(ASK.recUrl(ASK.readManifest({ v: 1, en: { read: { file: '../x', hash: 'zz' } } }), 'read'), ''); assert.equal(ASK.recUrl(null, 'read'), '');
});

test('录音是怎么做的都记着，念的字和现在的念法一样（改了念法忘了重录，这里会报错）', () => {
  const en = json('tools/voice/picks-word-en.json'), zh = json('tools/voice/picks-word-zh.json');
  for (const x of W) { const z = zh['w-' + ASK.slug(x.w)]; assert.ok(z, '没有记录 ' + x.w); assert.equal(z.say, x.zh, x.w); assert.ok(z.sec >= .6); }
  for (const x of W.filter(x => x.en[0].startsWith('w-'))) assert.ok(en[x.en[0]], '没有记录 ' + x.w);
});

test('旧数据没有 ask、speed：默认听英文、慢；没做完的那一轮记住当时选的', () => {
  assert.match(HTML, /mode: 'type', ask: 'hear', speed: 'slow'/); assert.match(HTML, /RUN_FIELDS = \[.*'mode', 'ask', 'phase'/);
  assert.ok(HTML.includes("if (!['hear', 'hearzh', 'zh'].includes(o.ask)) o.ask = 'hear';"));
});

test('英语句子听中文：分不清「他」「她」的 7 句有小标签', () => {
  const J = json('data/english-3a-juzi.json'), JZ = createRequire(import.meta.url)(join(root, 'js/juzi-core.js')), who = Object.fromEntries(JZ.allItems(J).filter(x => x.who).map(x => [x.sid, x.who]));
  assert.deepEqual(who, { '2-5': '男孩', '2-6': '女孩', '2-f4': '男孩', '7-f2': '男孩', '7-f4': '女孩', '7-f6': '男孩', '8-10': '女孩' });
  for (const x of JZ.allItems(J)) if (x.who) assert.ok(x.m.includes(x.who === '男孩' ? '他' : '她'), x.sid);
  assert.match(read('juzi.html'), /qMode\(it\) === 'hearzh' && X\(it\)\.who/);
});
