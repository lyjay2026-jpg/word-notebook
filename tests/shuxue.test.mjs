// 数学的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { readFileSync } from 'node:fs';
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
  assert.ok(html.includes("['shuxue', SKEY]") && html.includes('Progress.restore(localStorage, changes)'));
  assert.match(html, /const SKEY = 'shuxue-v1'/);
  assert.match(html, /href="shuxue\.html"/);
  const sx = readFileSync(join(root, 'shuxue.html'), 'utf8');
  assert.match(sx, /const KEY = 'shuxue-v1'/);
  assert.match(sx, /<script src="js\/shuxue-core\.js\?v=/);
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

/* ---------- 不规则图形：拉成长方形 ---------- */
const MOVE = ['stairs', 'corner', 'bump', 'notch', 'join'];
const isH = g => g.y1 === g.y2;
// 拉好以后：有 to 的边挪到 to 那条线上；stay 的边留在里面
function afterPull(sh) {
  const on = [], stay = [];
  for (const g of sh.segs) {
    if (g.stay) { stay.push(g); continue; }
    const p = g.to == null ? g : isH(g) ? { ...g, y1: g.to, y2: g.to } : { ...g, x1: g.to, x2: g.to };
    on.push(p);
  }
  return { on, stay };
}
// 拉好的边正好铺满外框一圈：每条都在外框上，四条边各自不重不漏
function coversFrame(sh) {
  const { on } = afterPull(sh), sides = { top: [], bottom: [], left: [], right: [] };
  for (const g of on) {
    if (isH(g)) { const k = g.y1 === 0 ? 'top' : g.y1 === sh.H ? 'bottom' : null; if (!k) return false; sides[k].push([Math.min(g.x1, g.x2), Math.max(g.x1, g.x2)]); }
    else { const k = g.x1 === 0 ? 'left' : g.x1 === sh.W ? 'right' : null; if (!k) return false; sides[k].push([Math.min(g.y1, g.y2), Math.max(g.y1, g.y2)]); }
  }
  for (const [k, iv] of Object.entries(sides)) {
    const full = k === 'top' || k === 'bottom' ? sh.W : sh.H;
    iv.sort((a, b) => a[0] - b[0]);
    let at = 0;
    for (const [a, b] of iv) { if (a !== at) return false; at = b; }
    if (at !== full) return false;
  }
  return true;
}
// 边首尾相连、只有横竖
function closedPath(sh) {
  return sh.segs.every((g, i) => { const n = sh.segs[(i + 1) % sh.segs.length]; return g.x2 === n.x1 && g.y2 === n.y1 && (g.x1 === g.x2) !== (g.y1 === g.y2); });
}

test('不规则图形：边长加起来就是周长；能拉的边拉到外框上正好铺满长方形，凹槽两边的短边多出来', () => {
  for (let n = 2; n <= 7; n++) for (let a = 1; a <= 5; a++) for (let b = 1; b <= 4; b++) {
    const sh = SX.stairs(n, a, b);
    assert.ok(closedPath(sh));
    assert.equal(SX.shapePerimeter(sh), 2 * (n * a + n * b));
    assert.ok(coversFrame(sh), `stairs ${n} ${a} ${b}`);
    assert.equal(sh.segs.filter(g => g.to != null).length, 2 * n - 2, '第一级的横边、最后一级的竖边本来就在外框上');
  }
  for (const [l, w, a, b] of [[8, 6, 3, 2], [9, 5, 4, 3], [7, 7, 3, 4], [10, 4, 7, 2]]) {
    for (const [fx, fy] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const sh = SX.flip(SX.corner(l, w, a, b), !!fx, !!fy);
      assert.ok(closedPath(sh)); assert.ok(coversFrame(sh));
      assert.equal(SX.shapePerimeter(sh), 2 * (l + w), '缺一个角，周长不变');
    }
  }
  for (const [s1, t, s2, h1, h2] of [[3, 4, 3, 3, 3], [2, 5, 3, 2, 4], [3, 2, 3, 4, 2], [5, 6, 2, 5, 6]]) {
    const sh = SX.bump(s1, t, s2, h1, h2);
    assert.ok(closedPath(sh)); assert.ok(coversFrame(sh));
    assert.equal(SX.shapePerimeter(sh), 2 * ((s1 + t + s2) + (h1 + h2)));
  }
  for (const [x, w, r, d, h] of [[3, 3, 2, 2, 5], [2, 4, 3, 1, 6], [3, 2, 3, 3, 5]]) {
    const sh = SX.notch(x, w, r, d, h);
    assert.ok(closedPath(sh)); assert.ok(coversFrame(sh));
    const { stay } = afterPull(sh);
    assert.equal(stay.length, 2);
    assert.equal(stay.reduce((s, g) => s + g.len, 0), 2 * d);
    assert.equal(SX.shapePerimeter(sh), 2 * (x + w + r + h) + 2 * d, '凹进去：长方形的周长再加两条短边');
  }
  for (const [arr, W, H] of [['row', 12, 2], ['two', 6, 4], ['stack', 3, 8]]) {
    const j = SX.join(3, 2, arr);
    assert.deepEqual([j.W, j.H], [W, H]);
    assert.equal(j.cards.length, 4);
  }
  // 实验室里的 3×2 卡片：三种拼法 28、20、22
  assert.deepEqual(['row', 'two', 'stack'].map(k => { const j = SX.join(3, 2, k); return 2 * (j.W + j.H); }), [28, 20, 22]);
});

test('不规则图形出题：整数、答案算得对、图上标的数和题目对得上、同一组不重复', () => {
  for (let seed = 1; seed <= 300; seed++) {
    const set = SX.makeSet(MOVE, 10, seed), keys = new Set();
    assert.equal(set.length, 10);
    for (const q of set) {
      assert.ok(Number.isInteger(q.answer) && q.answer > 0 && q.answer < 1000, JSON.stringify(q.v));
      assert.ok(SX.LEN.includes(q.unit));
      assert.ok(q.text.length > 10);
      const V = q.v;
      if (q.type === 'join') {
        assert.equal(q.answer, 2 * (q.sh.W + q.sh.H));
        assert.ok(q.text.includes(String(V.a)) && q.text.includes(String(V.b)));
        assert.ok(V.a > V.b);
      } else {
        assert.ok(closedPath(q.sh) && coversFrame(q.sh), q.type);
        assert.equal(SX.shapePerimeter(q.sh), q.answer, '答案就是所有边加起来');
        const labs = q.sh.segs.filter(g => g.lab != null);
        for (const g of labs) assert.equal(g.lab, g.len, '标的数就是这条边的长');
        if (q.type === 'stairs') { assert.equal(q.answer, 2 * V.n * (V.a + V.b)); assert.ok(q.text.includes(V.n + ' 级')); assert.ok(V.n <= 9 && V.a <= 9 && V.b <= 9, '乘法口诀里'); }
        if (q.type === 'corner') assert.equal(q.answer, 2 * (V.l + V.w));
        if (q.type === 'bump') assert.equal(q.answer, 2 * (V.X + V.Y));
        if (q.type === 'notch') assert.equal(q.answer, 2 * (V.W + V.h) + 2 * V.d);
        // 不标数的边，靠标了数的边能推出来：外框的长和宽都能从标的数算出来
        if (q.type !== 'stairs') assert.ok(labs.length >= 4);
      }
      const k = q.type + JSON.stringify(V);
      assert.ok(!keys.has(k), '同一组里重复了'); keys.add(k);
    }
  }
});

test('不规则图形：常见错法认得出来，提示和讲解都有，错因不会正好等于答案', () => {
  const st = SX.make('stairs', SX.rng(5)), V = st.v;
  const c = (q, v) => SX.grade(q, { value: v, unit: q.unit }).code;
  assert.equal(c(st, st.answer), 'ok');
  assert.equal(c(st, V.n * (V.a + V.b)), 'stHalf');
  assert.equal(c(st, V.a + V.b), 'stOne');
  assert.equal(SX.grade(st, { value: st.answer, unit: st.unit === '米' ? '厘米' : '米' }).code, 'unit');
  const co = { type: 'corner', unit: '米', answer: 28, v: { l: 8, w: 6, a: 3, b: 2 } };
  assert.equal(c(co, 14), 'mvHalf'); assert.equal(c(co, 19), 'labels'); assert.equal(c(co, 23), 'cutLess'); assert.equal(c(co, 18), 'cutLess');
  const bu = { type: 'bump', unit: '厘米', answer: 32, v: { s1: 3, t: 4, s2: 3, h1: 3, h2: 3, X: 10, Y: 6 } };
  assert.equal(c(bu, 16), 'mvHalf'); assert.equal(c(bu, 22), 'missEdge');
  const no = { type: 'notch', unit: '分米', answer: 30, v: { x: 3, w: 3, r: 2, d: 2, h: 5, W: 8 } };
  assert.equal(c(no, 26), 'notchForget'); assert.equal(c(no, 28), 'notchOne'); assert.equal(c(no, 20), 'labels');
  const jo = { type: 'join', unit: '厘米', answer: 28, v: { a: 3, b: 2, arr: 'row', L: 12, H: 2 } };
  assert.equal(c(jo, 14), 'mvHalf'); assert.equal(c(jo, 40), 'sumSmall'); assert.equal(c(jo, 10), 'oneCard');
  for (const code of ['stHalf', 'stOne', 'mvHalf', 'cutLess', 'labels', 'missEdge', 'notchForget', 'notchOne', 'sumSmall', 'oneCard'])
    assert.ok(SX.hint(st, code).length > 8, code);
  for (const t of MOVE) assert.ok(SX.hint({ type: t, v: V }, 'other').length > 8, t);
  // 楼梯的讲解里有「n 个 a 相加 = n × a」
  assert.deepEqual(SX.solution({ type: 'stairs', unit: '分米', answer: 40, v: { n: 4, a: 3, b: 2 } }),
    ['横着的 4 条边拉到上面：3 + 3 + 3 + 3 = 4 × 3 = 12（分米）', '竖着的 4 条边拉到右边：4 × 2 = 8（分米）', '拉成长方形：（12 + 8）× 2 = 40（分米）']);
  assert.deepEqual(SX.solution(no), ['拉成长方形：（8 + 5）× 2 = 26（分米）', '拉不走的两条短边：2 × 2 = 4（分米）', '26 + 4 = 30（分米）']);
  // 300 组题里，常见错法算出来的数都不等于答案（不会把对的判成错）
  for (let seed = 1; seed <= 300; seed++) for (const q of SX.makeSet(MOVE, 10, seed)) {
    const V = q.v, wrong = q.type === 'stairs' ? [V.n * (V.a + V.b), V.a + V.b, 2 * (V.a + V.b)]
      : q.type === 'corner' ? [V.l + V.w, V.l + V.w + V.a + V.b, q.answer - V.a - V.b]
      : q.type === 'bump' ? [V.X + V.Y, q.answer - V.X]
      : q.type === 'notch' ? [2 * (V.W + V.h), 2 * (V.W + V.h) + V.d]
      : [V.L + V.H, 8 * (V.a + V.b)];
    for (const x of wrong) assert.notEqual(x, q.answer, q.type + JSON.stringify(V));
  }
});

test('题目是自己编的：不用照片里那几道原题的数', () => {
  const src = readFileSync(join(root, 'js/shuxue-core.js'), 'utf8') + readFileSync(join(root, 'shuxue.html'), 'utf8');
  assert.doesNotMatch(src, /小海/);
  assert.doesNotMatch(src, /一共有\s*8\s*级/);
  for (let seed = 1; seed <= 300; seed++) for (const q of SX.makeSet(['stairs', 'join'], 6, seed)) {
    if (q.type === 'stairs') assert.ok(!(q.v.n === 8 && q.v.a === 3 && q.v.b === 2));
    if (q.type === 'join') assert.ok(!(q.v.a === 3 && q.v.b === 1));
  }
});

test('页面：有「变长方形」标签和 5 种图形；练习多了「拉成长方形再算」，原来的周长练习题型没变', () => {
  const sx = readFileSync(join(root, 'shuxue.html'), 'utf8');
  assert.ok(sx.includes("const TABS = [['lab', '周长实验室'], ['move', '变长方形'], ['prac', '练习'], ['set', '设置']];"));
  assert.ok(sx.includes("const MV = [['stairs', '楼梯'], ['corner', '缺一角'], ['bump', '凸出来'], ['notch', '凹进去'], ['join', '拼一拼']];"));
  assert.ok(sx.includes("const PRAC_TYPES = ['rect', 'square', 'rect', 'side', 'rect', 'sqside'];"), '原来那组题不动');
  assert.ok(sx.includes("move: { types: ['stairs', 'corner', 'bump', 'notch', 'join', 'stairs', 'bump', 'notch'], n: 8 }"));
  assert.ok(sx.includes('data-a="pracGo" data-v="move"'));
  assert.ok(sx.includes("st.log.unshift({ d: today(), k: S.kind,"));
  // 实验室里的预设都放得进 10 × 8 的方格板，楼梯每级至少 2 格（箭头不挤）
  const MV_SET = { stairs: [[3, 3, 2], [4, 2, 2], [2, 4, 3]], corner: [[8, 6, 3, 2], [9, 5, 4, 3], [7, 7, 3, 4]], bump: [[3, 4, 3, 3, 3], [2, 5, 3, 2, 4], [3, 2, 3, 4, 2]], notch: [[3, 3, 2, 2, 5], [2, 4, 3, 1, 6], [3, 2, 3, 3, 5]] };
  for (const [k, list] of Object.entries(MV_SET)) {
    assert.ok(sx.includes(`${k}: ${JSON.stringify(list).replace(/,/g, ', ')}`), k + ' 预设和页面里一样');
    for (const P of list) {
      const sh = SX[k](...P);
      assert.ok(sh.W <= 10 && sh.H <= 8, k + P);
      if (k === 'stairs') assert.ok(P[1] >= 2 && P[2] >= 2);
      assert.ok(coversFrame(sh));
    }
  }
  // 每种错因在「常错」里都有名字
  for (const code of ['stHalf', 'stOne', 'mvHalf', 'cutLess', 'labels', 'missEdge', 'notchForget', 'notchOne', 'sumSmall', 'oneCard']) assert.match(sx, new RegExp(code + ": '"));
});
