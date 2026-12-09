// 英语句子听写 / 默写的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const JZ = require(join(root, 'js/juzi-core.js'));
const RAW = readFileSync(join(root, 'data/english-3a-juzi.json'), 'utf8');
const DATA = JSON.parse(RAW);
const ALL = JZ.allItems(DATA);
const one = sid => ALL.find(x => x.sid === sid);

test('句子表：Unit 1–7，每个单元的主要句型和范文句数和归纳纸一致', () => {
  assert.deepEqual(DATA.units.map(u => u.u), [1, 2, 3, 4, 5, 6, 7]);
  assert.deepEqual(DATA.units.map(u => u.sents.length), [11, 10, 11, 11, 11, 11, 9]);
  assert.deepEqual(DATA.units.map(u => u.essay.length), [5, 6, 5, 5, 6, 7, 6]);
  assert.equal(ALL.length, 114);
  // Unit 2 归纳纸上的句型全是加粗的重点句
  assert.ok(DATA.units[1].sents.every(s => s.core));
});

test('句子表本身没有录错的地方（字符、大写开头、标点位置、中文意思、不重复）', () => {
  assert.deepEqual(JZ.checkData(DATA), []);
});

test('checkData 能查出录错的地方', () => {
  const bad = { units: [{ u: 1, sents: [{ en: 'it is good.', zh: '好' }, { en: 'It is good.', zh: 'good' }, { en: 'It is good .', zh: '好' }, { en: 'It is good.', zh: '好' }], essay: [] }] };
  const p = JZ.checkData(bad);
  assert.ok(p.some(x => x.includes('大写')));
  assert.ok(p.some(x => x.includes('中文')));
  assert.ok(p.some(x => x.includes('标点')));
  assert.ok(p.some(x => x.includes('重复')));
});

test('编号：1-3 是 Unit 1 第 3 句，1-f2 是 Unit 1 范文第 2 句；句型和范文分成两块', () => {
  assert.equal(one('1-3').w, "We're back at school.");
  assert.equal(one('1-f2').w, 'I want to speak English well.');
  assert.equal(one('1-f2').u, 'Unit 1 范文');
  assert.equal(one('1-3').u, 'Unit 1');
  assert.deepEqual(JZ.sections(DATA).slice(0, 4).map(s => s.u), ['Unit 1', 'Unit 1 范文', 'Unit 2', 'Unit 2 范文']);
  assert.equal(JZ.audioFile('5-6'), 'audio-en/5-6.m4a');
});

test('归纳纸上订正过的地方：keep food nice（不是 grow）、两种都对的写法', () => {
  assert.equal(one('4-2').w, 'I can be ice to keep food nice.');
  assert.deepEqual(one('5-10').alt, ['I can give my old toys to them.']);
  assert.deepEqual(one('2-1').alt, ['I am good at using the computer.']);
});

test('判对错：标点、空格不计较；大小写不对算对但提醒', () => {
  const it = one('5-7');   // Oh, it's just over there.
  assert.deepEqual(JZ.judge("Oh, it's just over there.", it), { ok: true, note: '' });
  assert.deepEqual(JZ.judge("Oh  it's just over there", it), { ok: true, note: '' });
  const r = JZ.judge("oh it's just over there", it);
  assert.equal(r.ok, true); assert.match(r.note, /大小写/);
  assert.equal(JZ.judge('Oh its just over there', it).ok, false);
  assert.equal(JZ.judge('Oh it is just over', it).ok, false);
  assert.equal(JZ.judge('', it).ok, false);
});

test('判对错：No.1 写成 No 1、No1 都算对；缩写写全了算对但提醒书上的写法', () => {
  const school = one('5-6');
  for (const t of ['Excuse me, where is Shanghai No.1 School?', 'Excuse me where is Shanghai No 1 School', 'Excuse me where is Shanghai No1 School']) assert.equal(JZ.judge(t, school).ok, true, t);
  assert.equal(JZ.judge('Excuse me where is Shanghai School', school).ok, false);
  const r = JZ.judge('What is your goal I want to speak English well', one('1-1'));
  assert.equal(r.ok, true); assert.match(r.note, /缩写/);
  assert.equal(JZ.judge('It does not matter', one('2-8')).ok, true);
  assert.equal(JZ.judge('Whats wrong', one('2-7')).ok, false);   // 少了撇号就不对
});

test('判对错：归纳纸上「也可以写成」的另一种写法也算对', () => {
  const r = JZ.judge('I can give my old toys to them.', one('5-10'));
  assert.equal(r.ok, true); assert.match(r.note, /也对/);
  assert.equal(JZ.judge('I am good at English', one('2-2')).ok, true);
});

test('听写提示：拼音人名给出拼法；键盘只在句子里有数字时加数字键', () => {
  assert.deepEqual(JZ.namesIn(one('2-f3').w), ['Xiaopu']);
  assert.deepEqual(JZ.namesIn(one('7-7').w), ['Tiangong']);
  assert.deepEqual(JZ.namesIn(one('1-1').w), []);
  assert.deepEqual(JZ.digitsIn(one('5-6').w), ['1']);
  assert.deepEqual(JZ.digitsIn(one('1-1').w), []);
});

test('家长自己加句子：一行一句，英文在前中文在后，看不懂的行挑出来', () => {
  const { out, bad } = JZ.parseLines('1. I like apples. 我喜欢苹果。\nHow are you?\n你好\n2、Good morning! 早上好\nhow are you');
  assert.deepEqual(out, [{ w: 'I like apples.', m: '我喜欢苹果。' }, { w: 'How are you?', m: '' }, { w: 'Good morning!', m: '早上好' }]);
  assert.deepEqual(bad, ['你好']);
});

test('每句都有朗读音频，来源记在 picks-en.json 里', () => {
  const picks = JSON.parse(readFileSync(join(root, 'tools/voice/picks-en.json'), 'utf8'));
  for (const x of ALL) {
    const f = join(root, JZ.audioFile(x.sid));
    assert.ok(existsSync(f), '缺音频：' + x.sid);
    assert.ok(statSync(f).size > 3000, '音频太小：' + x.sid);
    assert.ok(picks[x.sid], 'picks-en.json 里没有：' + x.sid);
  }
  // 「本周一句」的音频也记在这里（week-…），由 tests/weekly.test.mjs 检查
  assert.deepEqual(Object.keys(picks).filter(k => !k.startsWith('week-')).sort(), ALL.map(x => x.sid).sort());
});

test('句子页面：脚本没有语法错误，用的是共用逻辑和句子表', () => {
  const html = readFileSync(join(root, 'juzi.html'), 'utf8');
  assert.ok(html.includes('<script src="js/juzi-core.js"></script>'));
  assert.ok(html.includes("fetch('data/english-3a-juzi.json')"));
  const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(code));
  assert.ok(html.includes("const KEY = 'juzi-v1'"));
});

test('背单词页：首页有英语句子的入口，备份时把句子进度一起导出、导入；背单词自己的数据不变', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.ok(html.includes('href="juzi.html"'));
  assert.ok(html.includes('href="yuwen.html"') && html.includes('href="shuxue.html"'));
  assert.ok(html.includes("const JKEY = 'juzi-v1'"));
  assert.ok(html.includes('juzi: juziData()'));
  assert.ok(html.includes('localStorage.setItem(JKEY, JSON.stringify(raw.juzi))'));
  assert.ok(html.includes("const KEY = 'danci-xiaoben-v1'"));
  const code = html.match(/<script>\n([\s\S]*?)<\/script>/)[1];
  assert.doesNotThrow(() => new Function(code));
});

test('句子表里没有孩子的个人信息（班级、学号、姓名）', () => {
  assert.doesNotMatch(RAW, /班|学号|姓名|三\s*[（(]/);
});
