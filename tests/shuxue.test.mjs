// 数学的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const SX = createRequire(import.meta.url)(join(root, 'js/shuxue-core.js'));

test('周长和面积', () => {
  assert.equal(SX.perimeter(6, 4), 20);
  assert.equal(SX.perimeter(1, 1), 4);
  assert.equal(SX.perimeter(10, 8), 36);
  assert.equal(SX.squarePerimeter(5), 20);
  assert.equal(SX.area(6, 4), 24);
  // 三种算法结果一样：长+宽+长+宽 = 长×2+宽×2 = (长+宽)×2
  for (let l = 1; l <= 10; l++) for (let w = 1; w <= 8; w++) {
    assert.equal(l + w + l + w, SX.perimeter(l, w));
    assert.equal(l * 2 + w * 2, SX.perimeter(l, w));
  }
});

test('随机数：同一个种子出同一套题', () => {
  const a = SX.makeSet(['rect', 'square', 'side'], 9, 42), b = SX.makeSet(['rect', 'square', 'side'], 9, 42);
  assert.deepEqual(a, b);
  assert.notDeepEqual(a, SX.makeSet(['rect', 'square', 'side'], 9, 43));
});

test('出题：都是整数、在范围里、答案算得对、同一组不重复', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const set = SX.makeSet(['rect', 'square', 'side', 'sqside', 'area', 'judge'], 12, seed);
    assert.equal(set.length, 12);
    const keys = new Set();
    for (const q of set) {
      assert.ok(q.text && q.text.length > 8);
      if (q.type === 'judge') { assert.ok(['peri', 'area'].includes(q.answer)); continue; }
      assert.ok(Number.isInteger(q.answer) && q.answer > 0, JSON.stringify(q));
      assert.ok(q.l >= 1 && q.l <= 10 && q.w >= 1 && q.w <= 8, JSON.stringify(q));
      if (q.type === 'rect') { assert.ok(q.w < q.l); assert.equal(q.answer, 2 * (q.l + q.w)); }
      if (q.type === 'square') assert.equal(q.answer, 4 * q.a);
      if (q.type === 'side') { assert.equal(q.p, 2 * (q.l + q.w)); assert.equal(q.answer, q.p / 2 - q.l); }
      if (q.type === 'sqside') assert.equal(q.answer * 4, q.p);
      if (q.type === 'area') { assert.equal(q.answer, q.l * q.w); assert.match(q.unit, /^平方/); }
      if (q.type !== 'area') assert.ok(SX.LEN.includes(q.unit));
      assert.ok(q.text.includes(String(q.type === 'side' || q.type === 'sqside' ? q.p : q.l)));
      const k = q.type + [q.l, q.w, q.p];
      assert.ok(!keys.has(k), '同一组里重复了'); keys.add(k);
    }
  }
});

test('出题：不会出「错误答案正好等于正确答案」的题（比如 4×4 和周长都是 16）', () => {
  for (let seed = 1; seed <= 300; seed++) {
    for (const q of SX.makeSet(['rect', 'square', 'side', 'area'], 8, seed)) {
      if (q.type === 'rect') assert.notEqual(q.l * q.w, q.answer);
      if (q.type === 'square') assert.notEqual(q.a * q.a, q.answer);
      if (q.type === 'area') assert.notEqual(SX.perimeter(q.l, q.w), q.answer);
    }
  }
});

const rect = { type: 'rect', l: 6, w: 4, unit: '厘米', answer: 20 };
test('判分：数和单位都对才算对', () => {
  assert.deepEqual(SX.grade(rect, { value: 20, unit: '厘米' }), { ok: true, code: 'ok' });
  assert.deepEqual(SX.grade(rect, { value: 20, unit: '米' }), { ok: false, code: 'unit' });
  assert.deepEqual(SX.grade(rect, { value: '', unit: '厘米' }), { ok: false, code: 'empty' });
});

test('找错因：长方形周长', () => {
  const c = v => SX.grade(rect, { value: v, unit: '厘米' }).code;
  assert.equal(c(10), 'half', '只加了长和宽，忘了 ×2');
  assert.equal(c(16), 'onex2', '长×2 + 宽');
  assert.equal(c(14), 'onex2', '长 + 宽×2');
  assert.equal(c(24), 'area', '算成面积');
  assert.equal(c(21), 'other');
  // 数错了，单位也错了：先说数的问题
  assert.equal(SX.grade(rect, { value: 24, unit: '米' }).code, 'area');
});

test('找错因：正方形周长', () => {
  const q = { type: 'square', a: 5, l: 5, w: 5, unit: '米', answer: 20 };
  const c = v => SX.grade(q, { value: v, unit: '米' }).code;
  assert.equal(c(5), 'sqOne');
  assert.equal(c(10), 'sqTwo');
  assert.equal(c(25), 'area');
});

test('找错因：已知周长求宽', () => {
  const q = { type: 'side', l: 9, w: 6, p: 30, unit: '厘米', answer: 6 };
  const c = v => SX.grade(q, { value: v, unit: '厘米' }).code;
  assert.equal(c(6), 'ok');
  assert.equal(c(21), 'sideNoHalf', '30 − 9，没先 ÷2');
  assert.equal(c(15), 'sideHalfOnly', '只算到半圈');
  assert.equal(c(12), 'sideTwoW', '30 − 18 是两条宽');
});

test('找错因：正方形求边长、面积、判断题', () => {
  const sq = { type: 'sqside', a: 6, p: 24, unit: '厘米', answer: 6 };
  assert.equal(SX.grade(sq, { value: 12, unit: '厘米' }).code, 'sqsideDiv2');
  const ar = { type: 'area', l: 7, w: 3, unit: '平方米', answer: 21 };
  assert.equal(SX.grade(ar, { value: 20, unit: '平方米' }).code, 'peri');
  assert.equal(SX.grade(ar, { value: 10, unit: '平方米' }).code, 'areaAdd');
  assert.equal(SX.grade(ar, { value: 21, unit: '米' }).code, 'unit');
  const j = { type: 'judge', answer: 'peri' };
  assert.equal(SX.grade(j, { choice: 'peri' }).ok, true);
  assert.equal(SX.grade(j, { choice: 'area' }).code, 'judge');
});

test('每种错因都有提示，讲解算式写对了', () => {
  for (const code of ['empty', 'unit', 'half', 'onex2', 'area', 'sqOne', 'sqTwo', 'sideNoHalf', 'sideHalfOnly', 'sideTwoW', 'sideDiv4', 'sqsideDiv2', 'sqsideMinus', 'peri', 'areaAdd', 'other'])
    assert.ok(SX.hint(rect, code).length > 5, code);
  assert.deepEqual(SX.solution(rect), ['6 + 4 + 6 + 4 = 20（厘米）', '也可以算：（6 + 4）× 2 = 20（厘米）']);
  assert.deepEqual(SX.solution({ type: 'side', l: 9, w: 6, p: 30, unit: '厘米', answer: 6 }), ['长 + 宽 = 30 ÷ 2 = 15（厘米）', '宽 = 15 − 9 = 6（厘米）']);
});

test('背单词的备份会带上数学进度；首页有数学入口', async () => {
  const { readFileSync } = await import('node:fs');
  const html = readFileSync(join(root, 'index.html'), 'utf8');
  assert.match(html, /shuxue: shuxueData\(\)/);
  assert.match(html, /localStorage\.setItem\(SKEY/);
  assert.match(html, /const SKEY = 'shuxue-v1'/);
  assert.match(html, /href="shuxue\.html"/);
  const sx = readFileSync(join(root, 'shuxue.html'), 'utf8');
  assert.match(sx, /const KEY = 'shuxue-v1'/);
  assert.match(sx, /<script src="js\/shuxue-core\.js"><\/script>/);
});

test('沿着边飞的是酷洛米（透明底图片），不再是蚂蚁', async () => {
  const { readFileSync, existsSync } = await import('node:fs');
  const sx = readFileSync(join(root, 'shuxue.html'), 'utf8');
  assert.match(sx, /const RIDER = 'img\/kuromi\.png'/);
  assert.ok(existsSync(join(root, 'img/kuromi.png')));
  const png = readFileSync(join(root, 'img/kuromi.png'));
  assert.equal(png.readUInt32BE(16), 240, '图宽 240');
  assert.equal(png.readUInt32BE(20), 207, '图高 207，和 RIDER_AR 对上');
  assert.match(sx, /RIDER_AR = 207 \/ 240/);
  assert.doesNotMatch(sx, /蚂蚁|🐜/);
  assert.doesNotMatch(readFileSync(join(root, 'index.html'), 'utf8'), /小蚂蚁走一圈/);
});

test('星星', () => {
  assert.equal(SX.starsFor(10, 10), 3);
  assert.equal(SX.starsFor(10, 7), 2);
  assert.equal(SX.starsFor(10, 6), 1);
});
