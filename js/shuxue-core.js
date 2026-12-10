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
    // 不规则图形（数都写在图上，题目里只说情境）
    stairs: [
      { u: '分米', t: (n, a, b) => `体育馆门口有 ${n} 级台阶，每级宽 ${a} 分米、高 ${b} 分米。下图是台阶的侧面，侧面的周长是多少分米？` },
      { u: '厘米', t: (n, a, b) => `乐乐用积木搭了一个 ${n} 级的小楼梯，每级宽 ${a} 厘米、高 ${b} 厘米。从侧面看是下图的样子，周长是多少厘米？` },
      { u: '分米', t: (n, a, b) => `舞台边上有 ${n} 级台阶，每级宽 ${a} 分米、高 ${b} 分米。沿着台阶侧面的边贴一圈彩灯，彩灯有多长？` }
    ],
    corner: [
      { u: '米', t: () => '一块长方形草坪，一个角上建了小亭子，剩下的草坪是下图的样子。沿着草坪的边走一圈，要走多少米？' },
      { u: '厘米', t: () => '一张长方形彩纸剪掉了一个角，剩下的是下图的样子。剩下这张纸的周长是多少厘米？' },
      { u: '米', t: () => '小区里一块菜地的形状像下图。给菜地围一圈篱笆，篱笆有多长？' }
    ],
    bump: [
      { u: '厘米', t: () => '用硬纸板剪了一个「凸」字形，尺寸见下图。它的周长是多少厘米？' },
      { u: '米', t: () => '一块空地的形状像下图。沿着它的边围一圈栏杆，栏杆有多长？' },
      { u: '分米', t: () => '领奖台从侧面看是下图的样子。沿着侧面的边贴一圈彩带，彩带有多长？' }
    ],
    notch: [
      { u: '分米', t: () => '一块长方形木板，上边锯掉了一块，变成下图的样子。木板现在的周长是多少分米？' },
      { u: '米', t: () => '一个「凹」字形的花坛，尺寸见下图。绕着花坛的边走一圈，要走多少米？' },
      { u: '厘米', t: () => '一张长方形卡纸，上边剪掉了一个小缺口（见下图）。卡纸现在的周长是多少厘米？' }
    ],
    join: [
      { u: '厘米', t: (a, b) => `4 张一样的长方形卡片，每张长 ${a} 厘米、宽 ${b} 厘米。按下图拼成一个大长方形，大长方形的周长是多少厘米？` },
      { u: '分米', t: (a, b) => `用 4 块一样的长方形瓷砖拼成下图的样子，每块长 ${a} 分米、宽 ${b} 分米。拼成的大长方形周长是多少分米？` },
      { u: '厘米', t: (a, b) => `4 张一样的照片，每张长 ${a} 厘米、宽 ${b} 厘米，按下图贴成一个大长方形。沿着外边描一圈，描的线有多长？` }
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

  /* ---------- 横竖边围成的图形（楼梯、缺一角、凸字、凹槽、拼卡片） ----------
     图形 = { kind, W, H, segs }：W、H 是外框，也就是拉成的长方形的长和宽。
     segs 按顺时针排，每条 { x1, y1, x2, y2, len, to, stay, lab }：
       to：这条边往外拉，拉到哪条线上（横边是 y，竖边是 x）；没有 to 的边本来就在外框上。
       stay：凹槽两边的短边，拉不到外框上，周长里要另外加上。
       lab：题目图上这条边标的数（不标就没有）。 */
  function sg(x1, y1, x2, y2, o) { return Object.assign({ x1, y1, x2, y2, len: Math.abs(x2 - x1) + Math.abs(y2 - y1) }, o); }
  // n 级台阶，每级宽 a、高 b：从左上角往右下走下去
  function stairs(n, a, b) {
    const segs = [];
    for (let i = 0; i < n; i++) {
      segs.push(sg(i * a, i * b, (i + 1) * a, i * b, i ? { to: 0 } : {}));                     // 横着的（踏面），拉到上边
      segs.push(sg((i + 1) * a, i * b, (i + 1) * a, (i + 1) * b, i < n - 1 ? { to: n * a } : {}));   // 竖着的，拉到右边
    }
    segs.push(sg(n * a, n * b, 0, n * b), sg(0, n * b, 0, 0));
    return { kind: 'stairs', W: n * a, H: n * b, segs };
  }
  // 长 l、宽 w 的长方形，右上角缺了横 a、竖 b 的一块
  function corner(l, w, a, b) {
    return { kind: 'corner', W: l, H: w, segs: [
      sg(0, 0, l - a, 0), sg(l - a, 0, l - a, b, { to: l }), sg(l - a, b, l, b, { to: 0 }),
      sg(l, b, l, w), sg(l, w, 0, w), sg(0, w, 0, 0)] };
  }
  // 凸字：上面凸出来宽 t、高 h1，两边肩膀 s1、s2，下面一段高 h2
  function bump(s1, t, s2, h1, h2) {
    const W = s1 + t + s2, H = h1 + h2;
    return { kind: 'bump', W, H, segs: [
      sg(0, h1, s1, h1, { to: 0 }), sg(s1, h1, s1, 0, { to: 0 }), sg(s1, 0, s1 + t, 0),
      sg(s1 + t, 0, s1 + t, h1, { to: W }), sg(s1 + t, h1, W, h1, { to: 0 }),
      sg(W, h1, W, H), sg(W, H, 0, H), sg(0, H, 0, h1)] };
  }
  // 凹槽：上边从左数 x，挖进去宽 w、深 d，右边还剩 r；高 h
  function notch(x, w, r, d, h) {
    const W = x + w + r;
    return { kind: 'notch', W, H: h, segs: [
      sg(0, 0, x, 0), sg(x, 0, x, d, { stay: true }), sg(x, d, x + w, d, { to: 0 }), sg(x + w, d, x + w, 0, { stay: true }),
      sg(x + w, 0, W, 0), sg(W, 0, W, h), sg(W, h, 0, h), sg(0, h, 0, 0)] };
  }
  // 左右翻（fx）、上下翻（fy）：缺的角、凸出来的方向换一换
  function flip(sh, fx, fy) {
    const X = v => (fx ? sh.W - v : v), Y = v => (fy ? sh.H - v : v);
    let segs = sh.segs.map(g => {
      const o = Object.assign({}, g, { x1: X(g.x1), y1: Y(g.y1), x2: X(g.x2), y2: Y(g.y2) });
      if (g.to != null) o.to = g.y1 === g.y2 ? Y(g.to) : X(g.to);
      return o;
    });
    if (!fx !== !fy) segs = segs.reverse().map(g => Object.assign({}, g, { x1: g.x2, y1: g.y2, x2: g.x1, y2: g.y1 }));   // 翻一次方向就反了，倒过来还是顺时针
    return Object.assign({}, sh, { segs });
  }
  const shapePerimeter = sh => sh.segs.reduce((s, g) => s + g.len, 0);
  // 4 张长 a、宽 b 的卡片：row 排成一排（短边挨短边），two 拼成两排，stack 摞起来（长边挨长边）
  const JOIN = { row: [4, 1], two: [2, 2], stack: [1, 4] };
  function join(a, b, arr) {
    const [nx, ny] = JOIN[arr], cards = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) cards.push({ x: i * a, y: j * b, w: a, h: b });
    return { kind: 'join', arr, W: nx * a, H: ny * b, cards };
  }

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
      if (type === 'stairs') {
        const n = int(r, 3, 7), a = int(r, 2, 5), b = int(r, 1, 4), c = pick(r, CTX.stairs), P = 2 * n * (a + b);
        if (!distinct([P, n * (a + b), a + b, 2 * (a + b)])) continue;
        const sh = stairs(n, a, b); sh.segs[2 * n - 2].lab = a; sh.segs[2 * n - 1].lab = b;   // 只在最下面一级标数
        return { type, text: c.t(n, a, b), unit: c.u, answer: P, v: { n, a, b }, sh };
      }
      if (type === 'corner') {
        const l = int(r, 6, 10), w = int(r, 4, Math.min(8, l - 1)), a = int(r, 2, l - 3), b = int(r, 1, w - 2), c = pick(r, CTX.corner), P = 2 * (l + w);
        if (!distinct([P, l + w, l + w + a + b, P - a - b, P - 2 * (a + b)])) continue;
        let sh = corner(l, w, a, b);
        [[1, b], [2, a], [4, l], [5, w]].forEach(([i, x]) => { sh.segs[i].lab = x; });   // 标整条的长和宽，还有缺口的两条边
        sh = flip(sh, r() < .5, r() < .5);
        return { type, text: c.t(), unit: c.u, answer: P, v: { l, w, a, b }, sh };
      }
      if (type === 'bump') {
        const s1 = int(r, 2, 5), t = int(r, 2, 6), s2 = r() < .6 ? s1 : int(r, 2, 5), h1 = int(r, 2, 5), h2 = int(r, 2, 6), c = pick(r, CTX.bump);
        const X = s1 + t + s2, Y = h1 + h2, P = 2 * (X + Y);
        if (!distinct([P, X + Y, P - X])) continue;
        const sh = bump(s1, t, s2, h1, h2);
        [[0, s1], [1, h1], [2, t], [4, s2], [5, h2]].forEach(([i, x]) => { sh.segs[i].lab = x; });   // 下边、左下、右上的竖边不标
        return { type, text: c.t(), unit: c.u, answer: P, v: { s1, t, s2, h1, h2, X, Y }, sh };
      }
      if (type === 'notch') {
        const x = int(r, 2, 5), w = int(r, 2, 4), rr = int(r, 2, 5), d = int(r, 1, 3), h = int(r, d + 2, 7), c = pick(r, CTX.notch);
        const W = x + w + rr, R = 2 * (W + h), P = R + 2 * d;
        if (!distinct([P, R, R + d, x + rr + d + h + W])) continue;
        const sh = notch(x, w, rr, d, h);
        [[0, x], [1, d], [4, rr], [6, W], [7, h]].forEach(([i, v]) => { sh.segs[i].lab = v; });   // 凹槽的底不标
        return { type, text: c.t(), unit: c.u, answer: P, v: { x, w, r: rr, d, h, W }, sh };
      }
      if (type === 'join') {
        const a = int(r, 3, 8), b = int(r, 1, Math.min(5, a - 1)), arr = pick(r, ['row', 'two', 'stack']), c = pick(r, CTX.join);
        if (a === 3 && b === 1) continue;   // 照片里那道题用的是 3 × 1，换别的数
        const sh = join(a, b, arr), P = 2 * (sh.W + sh.H);
        // 拼成两排时，半圈（长 + 宽）正好等于一张卡片的周长，这两个错因不用分开
        if (!distinct(arr === 'two' ? [P, 8 * (a + b), sh.W + sh.H] : [P, 8 * (a + b), 2 * (a + b), sh.W + sh.H])) continue;
        return { type, text: c.t(a, b), unit: c.u, answer: P, v: { a, b, arr, L: sh.W, H: sh.H }, sh };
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
      const key = q.type + ':' + (q.type === 'judge' ? q.text : q.v ? JSON.stringify(q.v) : [q.l, q.w, q.p].join(','));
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
    } else if (q.type === 'stairs') {
      const V = q.v;
      if (v === V.n * (V.a + V.b)) code = 'stHalf';          // 只算了台阶那一边（半圈）
      else if (v === V.a + V.b || v === 2 * (V.a + V.b)) code = 'stOne';   // 只算了一级
    } else if (q.type === 'corner') {
      const V = q.v, P = q.answer;
      if (v === V.l + V.w) code = 'mvHalf';
      else if (v === V.l + V.w + V.a + V.b) code = 'labels';   // 只把标出来的数加起来
      else if (v === P - V.a - V.b || v === P - 2 * (V.a + V.b)) code = 'cutLess';   // 以为缺了角周长就变短
    } else if (q.type === 'bump') {
      const V = q.v;
      if (v === V.X + V.Y) code = 'mvHalf';                 // 标出来的数加起来正好是半圈
      else if (v === q.answer - V.X) code = 'missEdge';      // 下面那条没标数的长边忘了
    } else if (q.type === 'notch') {
      const V = q.v, R = 2 * (V.W + V.h);
      if (v === R) code = 'notchForget';                    // 凹槽两边的短边忘了加
      else if (v === R + V.d) code = 'notchOne';            // 只加了一条
      else if (v === V.x + V.r + V.d + V.h + V.W) code = 'labels';
    } else if (q.type === 'join') {
      const V = q.v;
      if (v === V.L + V.H) code = 'mvHalf';
      else if (v === 8 * (V.a + V.b)) code = 'sumSmall';     // 4 张卡片的周长加起来
      else if (v === 2 * (V.a + V.b)) code = 'oneCard';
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
    stHalf: () => '台阶那一边拉直了，只是上边和右边，是半圈。还有左边和下边，要 × 2。',
    stOne: q => `这只算了一级台阶。一共有 ${q.v.n} 级：横着的边有 ${q.v.n} 条，竖着的边也有 ${q.v.n} 条。`,
    mvHalf: () => '拉成长方形以后，长 + 宽只是半圈，还要 × 2。',
    cutLess: () => '缺了一个角，周长没有变短：把缺口的两条边拉出去，正好补成原来的长方形。',
    labels: () => '标了数的只是一部分边，没标数的边也要算。把边拉成长方形再算。',
    missEdge: () => '下面那条长边没有标数，也要算上：它和上面几段连起来一样长。',
    notchForget: () => '凹进去的地方有两条短边，拉不到外面去，要另外加上。',
    notchOne: () => '凹进去的地方左右各有一条短边，一共两条，要加两次。',
    sumSmall: () => '拼在一起以后，挨着的边藏到里面去了，不算周长。只算外面一圈。',
    oneCard: () => '这是一张卡片的周长。先算出拼成的大长方形长多少、宽多少。',
    judge: q => q.answer === 'peri' ? '想一想：要的是边上一圈的长度（一条线），还是里面一大片？这里只管边上一圈。' : '想一想：要的是边上一圈的长度，还是里面一大片？这里要把里面盖满。',
    other: q => ({
      rect: '先想清楚：长方形有几条边？每条多长？把一圈都加起来。',
      square: '正方形 4 条边一样长，一圈就是 边长 × 4。',
      side: '先把周长 ÷ 2，得到 长 + 宽，再减去长。',
      sqside: '正方形 4 条边一样长，周长 ÷ 4 就是边长。',
      area: '数一数：一排有几个 1 平方的小格，一共有几排？长 × 宽。',
      stairs: '把横着的边都拉到上面、竖着的边都拉到右边，就变成了长方形。',
      corner: '把缺口的两条边拉出去，补成长方形再算。',
      bump: '两个肩膀拉到上面，中间的两条竖边拉到两边，就变成了长方形。',
      notch: '凹槽的底拉到上面变成长方形，再加上拉不走的两条短边。',
      join: '先算出拼成的大长方形长多少、宽多少，再算周长。'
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
    if (q.type === 'stairs') {
      const V = q.v;
      return [`横着的 ${V.n} 条边拉到上面：${Array(V.n).fill(V.a).join(' + ')} = ${V.n} × ${V.a} = ${V.n * V.a}（${u}）`,
        `竖着的 ${V.n} 条边拉到右边：${V.n} × ${V.b} = ${V.n * V.b}（${u}）`,
        `拉成长方形：（${V.n * V.a} + ${V.n * V.b}）× 2 = ${q.answer}（${u}）`];
    }
    if (q.type === 'corner') return [`缺口的两条边拉出去，正好补成长 ${q.v.l}、宽 ${q.v.w} 的长方形`, `（${q.v.l} + ${q.v.w}）× 2 = ${q.answer}（${u}）`];
    if (q.type === 'bump') {
      const V = q.v;
      return [`长：${V.s1} + ${V.t} + ${V.s2} = ${V.X}（${u}）`, `宽：${V.h1} + ${V.h2} = ${V.Y}（${u}）`, `（${V.X} + ${V.Y}）× 2 = ${q.answer}（${u}）`];
    }
    if (q.type === 'notch') {
      const V = q.v, R = 2 * (V.W + V.h);
      return [`拉成长方形：（${V.W} + ${V.h}）× 2 = ${R}（${u}）`, `拉不走的两条短边：${V.d} × 2 = ${2 * V.d}（${u}）`, `${R} + ${2 * V.d} = ${q.answer}（${u}）`];
    }
    if (q.type === 'join') {
      const V = q.v;
      const lw = V.arr === 'row' ? `长：${V.a} × 4 = ${V.L}（${u}），宽：${V.b}（${u}）`
        : V.arr === 'two' ? `长：${V.a} × 2 = ${V.L}（${u}），宽：${V.b} × 2 = ${V.H}（${u}）`
        : `长：${V.a}（${u}），宽：${V.b} × 4 = ${V.H}（${u}）`;
      return [lw, `（${V.L} + ${V.H}）× 2 = ${q.answer}（${u}）`];
    }
    if (q.type === 'judge') return [q.answer === 'peri' ? '要的是边上一圈的长度，是周长。' : '要的是里面一大片有多大，是面积。'];
    return [];
  }

  // 题目要用到的单位按钮
  const unitsFor = q => (q.type === 'area' ? ['平方厘米', '平方分米', '平方米', '厘米'] : LEN);

  // 星星：一次就做对的题占多少
  const starsFor = (total, firstTry) => (firstTry === total ? 3 : firstTry * 10 >= total * 7 ? 2 : 1);

  return { perimeter, area, squarePerimeter, rng, make, makeSet, grade, hint, solution, unitsFor, starsFor, LEN, CTX,
    stairs, corner, bump, notch, flip, join, shapePerimeter };
});
