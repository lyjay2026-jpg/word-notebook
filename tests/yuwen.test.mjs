// 语文听写的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const YW = require(join(root, 'js/yuwen-core.js'));
const DATA = JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'));

test('词语表：16 课 + 4 个语文园地，一共 250 个词，和课本表底的数一致', () => {
  assert.equal(DATA.lessons.length, 20);
  assert.equal(DATA.lessons.filter(l => l.id.startsWith('y')).length, 4);
  assert.equal(YW.allWords(DATA).length, 250);
  assert.deepEqual(DATA.lessons.map(l => l.id), ['1', '2', '5', '6', '8', 'y8', '11', '12', 'y12', '14', '15', '16', '17', '18', '21', '22', 'y22', '24', '25', 'y25']);
  assert.deepEqual(DATA.lessons.map(l => l.words.length), [11, 10, 14, 14, 14, 8, 14, 16, 5, 8, 11, 16, 17, 16, 16, 17, 5, 18, 15, 5]);
});

test('词语表：没有重复的词，每个词的拼音音节数和字数一样', () => {
  assert.deepEqual(YW.checkData(DATA), []);
});

test('checkData 能查出录错的地方', () => {
  const bad = { lessons: [{ id: '1', words: [['山坡', 'shān'], ['山坡', 'shān pō'], ['ab', 'a b']] }] };
  const p = YW.checkData(bad);
  assert.ok(p.some(x => x.includes('音节数')));
  assert.ok(p.some(x => x.includes('重复')));
  assert.ok(p.some(x => x.includes('不是汉字')));
});

test('每个字都有笔顺文件，笔画和中线数一样多', () => {
  const chars = YW.charsOf(DATA);
  assert.equal(chars.length, 406);
  for (const ch of chars) {
    const f = join(root, 'hanzi', YW.charFile(ch));
    assert.ok(existsSync(f), '缺笔顺文件：' + ch);
    const d = JSON.parse(readFileSync(f, 'utf8'));
    assert.ok(Array.isArray(d.strokes) && d.strokes.length > 0, ch);
    assert.equal(d.strokes.length, d.medians.length, ch);
  }
  assert.ok(existsSync(join(root, 'vendor/hanzi-writer.min.js')));
  assert.ok(existsSync(join(root, 'hanzi/ARPHICPL.TXT')));
});

test('每个词都有朗读音频；「朝阳」生成音频时换成同音字念', () => {
  for (const { w } of YW.allWords(DATA)) assert.ok(existsSync(join(root, 'audio', YW.audioFile(w))), '缺音频：' + w);
  assert.equal(YW.audioFile('山坡'), '5c71-5761.m4a');
  assert.equal(YW.ttsText(DATA, '朝阳'), '招阳');
  assert.equal(YW.ttsText(DATA, '山坡'), '山坡');
  for (const [w, t] of Object.entries(DATA.ttsText)) assert.equal(Array.from(w).length, Array.from(t).length, w);
});

test('笔顺文件按字的编码起名', () => {
  assert.equal(YW.charFile('山'), '5c71.json');
  assert.equal(YW.charFile('一'), '4e00.json');
});

test('选课：按课本顺序取词；错词本也按课本顺序', () => {
  const w = YW.pickWords(DATA, ['2', '1']);
  assert.equal(w.length, 21);
  assert.equal(w[0].w, '山坡'); assert.equal(w[11].w, '轰响');
  assert.deepEqual(w[0], { w: '山坡', py: 'shān pō', l: '1' });
  const e = YW.errWords(DATA, { '耳闻目睹': {}, '学校': {}, '不在表里': {} });
  assert.deepEqual(e.map(x => x.w), ['学校', '耳闻目睹']);
});

test('打乱顺序：词还是那些词，原来的列表不变', () => {
  const list = YW.pickWords(DATA, ['5']);
  let seed = 7; const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const s = YW.shuffled(list, rand);
  assert.equal(s.length, list.length);
  assert.deepEqual([...s].map(x => x.w).sort(), list.map(x => x.w).sort());
  assert.notDeepEqual(s.map(x => x.w), list.map(x => x.w));
  assert.equal(list[0].w, '秋风');
});

test('屏幕手写判分：出了提示或点了「不会写」的字算错，一个字错整个词就错', () => {
  const ok = { hinted: false, gaveUp: false, misses: 2 };
  assert.equal(YW.charOk(ok), true, '错了几笔但没到提示，还算对');
  assert.equal(YW.charOk({ hinted: true, gaveUp: false }), false);
  assert.equal(YW.charOk({ hinted: false, gaveUp: true }), false);
  assert.equal(YW.wordOk([ok, ok]), true);
  assert.equal(YW.wordOk([ok, { hinted: true }]), false);
  assert.equal(YW.wordOk([]), false);
});

test('错词本：写错就进来，再错次数加一、写对的次数清零', () => {
  let r = YW.applyResults({}, [{ w: '山坡', l: '1', ok: false }, { w: '学校', l: '1', ok: true }], '2026-12-08');
  assert.deepEqual(r.added, ['山坡']);
  assert.deepEqual(r.err, { '山坡': { n: 1, ok: 0, okAt: '', at: '2026-12-08', l: '1' } });
  r = YW.applyResults(r.err, [{ w: '山坡', l: '1', ok: true }], '2026-12-09');
  assert.equal(r.err['山坡'].ok, 1);
  r = YW.applyResults(r.err, [{ w: '山坡', l: '1', ok: false }], '2026-12-10');
  assert.deepEqual(r.added, [], '已经在错词本里，不算新进来');
  assert.equal(r.err['山坡'].n, 2);
  assert.equal(r.err['山坡'].ok, 0);
});

test('错词本：不同的两天各写对一次才移出，同一天写对多次只算一次', () => {
  let e = YW.applyResults({}, [{ w: '湿润', l: '2', ok: false }], '2026-12-08').err;
  let r = YW.applyResults(e, [{ w: '湿润', l: '2', ok: true }], '2026-12-08');
  assert.equal(r.err['湿润'].ok, 1, '写错当天再写对，算 1 次');
  r = YW.applyResults(r.err, [{ w: '湿润', l: '2', ok: true }], '2026-12-08');
  assert.equal(r.err['湿润'].ok, 1, '同一天再对，不加');
  assert.deepEqual(r.graduated, []);
  r = YW.applyResults(r.err, [{ w: '湿润', l: '2', ok: true }], '2026-12-09');
  assert.deepEqual(r.graduated, ['湿润']);
  assert.equal(r.err['湿润'], undefined);
});

test('错词本：不改传进来的对象', () => {
  const e = { '风笛': { n: 1, ok: 0, okAt: '', at: '2026-12-01', l: '2' } };
  const snap = JSON.stringify(e);
  YW.applyResults(e, [{ w: '风笛', ok: true }], '2026-12-08');
  YW.addManual(e, '狂欢', '2', '2026-12-08');
  YW.removeWord(e, '风笛');
  assert.equal(JSON.stringify(e), snap);
});

test('家长手动加错词、移出错词', () => {
  let e = YW.addManual({}, '功课', '2', '2026-12-08');
  assert.deepEqual(e['功课'], { n: 1, ok: 0, okAt: '', at: '2026-12-08', l: '2' });
  e = YW.addManual(e, '功课', '2', '2026-12-09');
  assert.equal(e['功课'].n, 2);
  e = YW.removeWord(e, '功课');
  assert.deepEqual(e, {});
});

test('星星：全对 3 颗，错得不超过五分之一 2 颗，其余 1 颗', () => {
  assert.equal(YW.starsFor(10, 0), 3);
  assert.equal(YW.starsFor(10, 2), 2);
  assert.equal(YW.starsFor(10, 3), 1);
  assert.equal(YW.starsFor(1, 1), 1);
});

test('背单词的备份会带上语文听写的进度', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /yuwen: yuwenData\(\)/);
  assert.match(html, /localStorage\.setItem\(YKEY/);
  assert.match(html, /const YKEY = 'yuwen-tingxie-v1'/);
  const yw = readFileSync(join(root, 'yuwen.html'), 'utf8');
  assert.match(yw, /const KEY = 'yuwen-tingxie-v1'/);
});
