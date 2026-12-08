/* 数学：和页面无关的纯逻辑（算周长面积、出题、判分、找错因）。shuxue.html 和 tests/ 共用这一份。
   只用整数。题目情境都是自己编的，不抄教材。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SX = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- 算 ---------- */
  const perimeter = (l, w) => 2 * (l + w);          // 长方形周长 =（长 + 宽）× 2
  const area = (l, w) => l * w;                     // 长方形面积 = 长 × 宽
  const squarePerimeter = a => 4 * a;               // 正方形周长 = 边长 × 4

  /* ---------- 随机数：给同一个种子出同一套题，方便测试 ---------- */
  function rng(seed) {
    let s = (seed >>> 0) || 1;
    return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  }
  const int = (r, a, b) => a + Math.floor(r() * (b - a + 1));
  const pick = (r, arr) => arr[Math.floor(r() * arr.length)];

  const LEN = ['厘米', '分米', '米'];
  const SQ = { '厘米': '平方厘米', '分米': '平方分米', '米': '平方米' };

  /* ---------- 题目情境（原创） ---------- */
  const CTX = {
    rect: [
      { u: '米', t: (l, w) => `给一个长方形花坛围一圈小篱笆。花坛长 ${l} 米，宽 ${w} 米。篱笆一共有多长？` },
      { u: '米', t: (l, w) => `奶奶的长方形菜地长 ${l} 米，宽 ${w} 米。沿着菜地边走一圈，一共走了多少米？` },
      { u: '分米', t: (l, w) => `一个长方形相框长 ${l} 分米，宽 ${w} 分米。沿着相框的边贴一圈彩带，彩带有多长？` },
      { u: '分米', t: (l, w) => `一张长方形书桌，桌面长 ${l} 分米，宽 ${w} 分米。给桌面四周包一圈边条，边条有多长？` },
      { u: '厘米', t: (l, w) => `小红做了一张长方形贺卡，长 ${l} 厘米，宽 ${w} 厘米。沿着贺卡的边描一圈金线，金线有多长？` },
      { u: '米', t: (l, w) => `一个长方形水池长 ${l} 米，宽 ${w} 米。小鸭子贴着池边游了一圈，游了多少米？` }
    ],
    square: [
      { u: '厘米', t: a => `一块正方形手帕，边长 ${a} 厘米。给手帕四周缝一圈花边，花边有多长？` },
      { u: '分米', t: a => `一块正方形地垫，边长 ${a} 分米。它的周长是多少分米？` },
      { u: '米', t: a => `一块正方形草坪，边长 ${a} 米。小狗绕着草坪跑了一圈，跑了多少米？` }
    ],
    side: [
      { u: '分米', t: (p, l) => `一个长方形相框的周长是 ${p} 分米，长是 ${l} 分米。它的宽是多少分米？` },
      { u: '米', t: (p, l) => `用 ${p} 米长的篱笆正好围成一个长方形菜园，菜园长 ${l} 米。宽是多少米？` },
      { u: '分米', t: (p, l) => `一块长方形木板的周长是 ${p} 分米，长 ${l} 分米。宽是多少分米？` }
    ],
    sqside: [
      { u: '厘米', t: p => `用一根 ${p} 厘米长的铁丝，正好围成一个正方形。正方形的边长是多少厘米？` },
      { u: '米', t: p => `一个正方形花园的周长是 ${p} 米。它的边长是多少米？` }
    ],
    area: [
      { u: '厘米', t: (l, w) => `一张长方形便利贴，长 ${l} 厘米，宽 ${w} 厘米。它的面积是多少平方厘米？` },
      { u: '米', t: (l, w) => `一块长方形草地，长 ${l} 米，宽 ${w} 米。要在上面铺满草皮，草地的面积是多少平方米？` },
      { u: '分米', t: (l, w) => `一块长方形黑板，长 ${l} 分米，宽 ${w} 分米。黑板的面积是多少平方分米？` }
    ],
    // 判断题：求的是周长还是面积
    judge: [
      { k: 'peri', t: '给花坛围一圈篱笆，要知道篱笆多长。' },
      { k: 'peri', t: '沿着操场的跑道跑一圈，要知道跑了多远。' },
      { k: 'peri', t: '给相框的四条边贴彩带，要知道彩带多长。' },
      { k: 'peri', t: '用丝带沿着礼物盒盖的边绕一圈，要知道丝带多长。' },
      { k: 'area', t: '给房间的地面铺地砖，要知道地面有多大。' },
      { k: 'area', t: '给墙面刷油漆，要知道要刷多大一片。' },
      { k: 'area', t: '在草地上铺满草皮，要知道草地有多大。' },
      { k: 'area', t: '用彩纸把桌面盖满，要知道桌面有多大。' }
    ]
  };

  /* ---------- 出题 ----------
     每道题：{ type, text, unit(答案单位), answer, l, w, a, p, fig(画图用) }
     数都不大：长 2–10，宽 1–8，三年级口算范围内。
     会让错因对不上号的数（比如 4×4=16 正好等于周长 16）直接换一组，免得判错。 */
  function distinct(arr) { return new Set(arr).size === arr.length; }
  function make(type, r) {
    for (let tries = 0; tries < 200; tries++) {
      if (type === 'rect') {
        const l = int(r, 3, 10), w = int(r, 1, Math.min(8, l - 1)), c = pick(r, CTX.rect), p = perimeter(l, w);
        if (!distinct([p, l + w, area(l, w), 2 * l + w, l + 2 * w])) continue;
        return { type, text: c.t(l, w), unit: c.u, answer: p, l, w, fig: { l, w, top: `${l} ${c.u}`, side: `${w} ${c.u}` } };
      }
      if (type === 'square') {
        const a = int(r, 2, 8), c = pick(r, CTX.square), p = squarePerimeter(a);
        if (!distinct([p, a, 2 * a, a * a])) continue;
        return { type, text: c.t(a), unit: c.u, answer: p, l: a, w: a, a, fig: { l: a, w: a, top: `${a} ${c.u}`, side: '' } };
      }
      if (type === 'side') {
        const l = int(r, 4, 10), w = int(r, 1, Math.min(8, l - 1)), c = pick(r, CTX.side), p = perimeter(l, w);
        if (!distinct([w, p - l, p / 2, p - 2 * l, p / 4])) continue;
        return { type, text: c.t(p, l), unit: c.u, answer: w, l, w, p, fig: { l, w, top: `${l} ${c.u}`, side: '?', total: `${p} ${c.u}` } };
      }
      if (type === 'sqside') {
        const a = int(r, 2, 8), c = pick(r, CTX.sqside), p = squarePerimeter(a);
        if (!distinct([a, p / 2, p - 4])) continue;
        return { type, text: c.t(p), unit: c.u, answer: a, l: a, w: a, a, p, fig: { l: a, w: a, top: '?', side: '', total: `${p} ${c.u}` } };
      }
      if (type === 'area') {
        const l = int(r, 3, 9), w = int(r, 2, Math.min(8, l - 1)), c = pick(r, CTX.area), s = area(l, w);
        if (!distinct([s, perimeter(l, w), l + w])) continue;
        return { type, text: c.t(l, w), unit: SQ[c.u], answer: s, l, w, fig: { l, w, top: `${l} ${c.u}`, side: `${w} ${c.u}`, fill: true } };
      }
      if (type === 'judge') {
        const c = pick(r, CTX.judge);
        return { type, text: c.t + '这是求周长还是求面积？', answer: c.k, unit: '' };
      }
      throw new Error('不认识的题型：' + type);
    }
    throw new Error('出不了题：' + type);
  }
  // 出一组题：题型轮着来，同一组里不出两道一模一样的数
  function makeSet(types, n, seed) {
    const r = rng(seed), out = [], seen = new Set();
    for (let i = 0; out.length < n && i < n * 50; i++) {
      const q = make(types[out.length % types.length], r);
      const key = q.type + ':' + (q.type === 'judge' ? q.text : [q.l, q.w, q.p].join(','));
      if (seen.has(key)) continue;
      seen.add(key); out.push(q);
    }
    return out;
  }

  /* ---------- 判分和找错因 ----------
     res = { value: 整数, unit: '厘米' 等 }（判断题 res = { choice: 'peri' | 'area' }）
     返回 { ok, code }，code 说明错在哪，hint(q, code) 给出对应的提示 */
  function grade(q, res) {
    if (q.type === 'judge') return { ok: res.choice === q.answer, code: res.choice === q.answer ? 'ok' : 'judge' };
    const raw = res.value, v = Number(raw), u = res.unit;
    if (raw === '' || raw == null || !Number.isInteger(v)) return { ok: false, code: 'empty' };
    const unitOk = u === q.unit;
    if (v === q.answer) return unitOk ? { ok: true, code: 'ok' } : { ok: false, code: 'unit' };
    const { l, w, a, p } = q;
    let code = 'other';
    if (q.type === 'rect') {
      if (v === l + w) code = 'half';                       // 只加了长和宽（半圈），忘了 ×2
      else if (v === 2 * l + w || v === l + 2 * w) code = 'onex2';   // 只有一条边乘了 2
      else if (v === area(l, w)) code = 'area';             // 算成面积了
    } else if (q.type === 'square') {
      if (v === a) code = 'sqOne';                          // 只写了一条边
      else if (v === 2 * a) code = 'sqTwo';                 // 只算了两条边
      else if (v === a * a) code = 'area';
    } else if (q.type === 'side') {
      if (v === p - l) code = 'sideNoHalf';                 // 没先 ÷2
      else if (v === p / 2) code = 'sideHalfOnly';          // 半圈 = 长+宽，还没减长
      else if (v === p - 2 * l) code = 'sideTwoW';          // 减掉两条长，得到的是两条宽
      else if (v === p / 4) code = 'sideDiv4';              // 当成正方形了
    } else if (q.type === 'sqside') {
      if (v === p / 2) code = 'sqsideDiv2';
      else if (v === p - 4) code = 'sqsideMinus';
    } else if (q.type === 'area') {
      if (v === perimeter(l, w)) code = 'peri';             // 算成周长了
      else if (v === l + w) code = 'areaAdd';
    }
    return { ok: false, code };
  }

  const HINT = {
    empty: () => '先在下面输入一个数。',
    unit: q => `数算对了！再看看单位：这道题要用「${q.unit}」。`,
    half: () => '长 + 宽 只是走了半圈。一圈有两条长、两条宽，还要 × 2。',
    onex2: () => '长方形有两条长、两条宽。是不是有一条边忘了乘 2？',
    area: () => '这是把长和宽乘起来，算的是面积（一大片）。周长是一条线：把四条边加起来。',
    sqOne: () => '这只是一条边。正方形有 4 条一样长的边，要 × 4。',
    sqTwo: () => '这是两条边的长度。正方形有 4 条边，要 × 4。',
    sideNoHalf: () => '周长是一整圈。先 ÷ 2 得到半圈（长 + 宽），再减去长。',
    sideHalfOnly: () => '这是半圈，也就是 长 + 宽。还要再减去长，才是宽。',
    sideTwoW: () => '周长减去两条长，剩下的是两条宽，还要 ÷ 2。',
    sideDiv4: () => '÷ 4 是正方形的算法。这是长方形，先 ÷ 2 得到 长 + 宽，再减去长。',
    sqsideDiv2: () => '÷ 2 只分成了两份。正方形有 4 条一样长的边，要 ÷ 4。',
    sqsideMinus: () => '正方形有 4 条一样长的边，周长 ÷ 4 就是一条边。',
    peri: () => '这是四条边加起来，是周长（一条线）。面积是一大片：长 × 宽。',
    areaAdd: () => '面积不是把长和宽加起来。想想一排有几个小方格、有几排：长 × 宽。',
    judge: q => q.answer === 'peri' ? '想一想：要的是边上一圈的长度（一条线），还是里面一大片？这里只管边上一圈。' : '想一想：要的是边上一圈的长度，还是里面一大片？这里要把里面盖满。',
    other: q => ({
      rect: '先想清楚：长方形有几条边？每条多长？把一圈都加起来。',
      square: '正方形 4 条边一样长，一圈就是 边长 × 4。',
      side: '先把周长 ÷ 2，得到 长 + 宽，再减去长。',
      sqside: '正方形 4 条边一样长，周长 ÷ 4 就是边长。',
      area: '数一数：一排有几个 1 平方的小格，一共有几排？长 × 宽。'
    })[q.type] || '再想一想。'
  };
  const hint = (q, code) => (HINT[code] || HINT.other)(q);

  // 讲解：答对之后、或者第二次答错时给的完整算式
  function solution(q) {
    const { l, w, a, p, unit: u } = q;
    if (q.type === 'rect') return [`${l} + ${w} + ${l} + ${w} = ${q.answer}（${u}）`, `也可以算：（${l} + ${w}）× 2 = ${q.answer}（${u}）`];
    if (q.type === 'square') return [`${a} + ${a} + ${a} + ${a} = ${q.answer}（${u}）`, `也可以算：${a} × 4 = ${q.answer}（${u}）`];
    if (q.type === 'side') return [`长 + 宽 = ${p} ÷ 2 = ${p / 2}（${u}）`, `宽 = ${p / 2} − ${l} = ${w}（${u}）`];
    if (q.type === 'sqside') return [`边长 = ${p} ÷ 4 = ${a}（${u}）`];
    if (q.type === 'area') return [`${l} × ${w} = ${q.answer}（${u}）`];
    if (q.type === 'judge') return [q.answer === 'peri' ? '要的是边上一圈的长度，是周长。' : '要的是里面一大片有多大，是面积。'];
    return [];
  }

  // 题目要用到的单位按钮
  const unitsFor = q => (q.type === 'area' ? ['平方厘米', '平方分米', '平方米', '厘米'] : LEN);

  // 星星：一次就做对的题占多少
  const starsFor = (total, firstTry) => (firstTry === total ? 3 : firstTry * 10 >= total * 7 ? 2 : 1);

  return { perimeter, area, squarePerimeter, rng, make, makeSet, grade, hint, solution, unitsFor, starsFor, LEN, CTX };
});
