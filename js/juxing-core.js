/* 英语句型（改成一般疑问句、对划线部分提问、同义句）：和页面无关的纯逻辑。juxing.html 和 tests/ 共用这一份。
   判对错用 js/juzi-core.js 的 JZ.judge：标点不用打，大小写不一样只提醒，缩写写全了也算对。 */
(function (root, factory) {
  const api = factory(typeof module === 'object' && module.exports ? require('./juzi-core.js') : root.JZ);
  if (typeof module === 'object' && module.exports) module.exports = api; else root.JX = api;
})(typeof self !== 'undefined' ? self : this, function (JZ) {
  'use strict';
  const TYPES = ['yn', 'wh', 'same'], NAME = { yn: '改成一般疑问句', wh: '对划线部分提问', same: '同义句' };
  const DAILY = 6, OFF = [1, 2, 4, 7];   // 每天几题；错题第几天再出（和计算练习一样）

  /* ---------- 题库（data/english-3a-juxing.json）----------
     { units: [{ u: 1, yn: [{ k: 方法, q: 题目, zh, a: [标准答案, 也算对的写法……] }], wh: […], same: […] }] }
     每题一个编号：1-yn1 = Unit 1 改成一般疑问句第 1 题。以后加单元，只改数据。同义句的 k 是提示词 */
  const items = data => data.units.flatMap(U => TYPES.flatMap(t => (U[t] || []).map((x, i) => ({ id: U.u + '-' + t + (i + 1), u: U.u, t, k: x.k, q: x.q, zh: x.zh, w: x.a[0], alt: x.a.slice(1) }))));
  const plain = q => q.replace(/[[\]]/g, '');
  // 题目分成几段：划线的那段 ul = true。页面照着画下划线，不显示方括号
  const parts = q => q.split(/(\[[^\]]*\])/).filter(Boolean).map(s => (s[0] === '[' ? { s: s.slice(1, -1), ul: true } : { s, ul: false }));

  /* ---------- 判对错 ---------- */
  function judge(typed, it) {
    const r = JZ.judge(typed, it);
    if (r.ok && /^(这样写也对|也对)/.test(r.note)) r.note = '这样写也对。标准答案是：' + it.w;
    return r;
  }
  // 写对了：写的是哪一种写法。画面上显示孩子自己写的那种，不换成标准答案
  const wrote = (typed, it) => [it.w, ...it.alt].find(w => JZ.judge(typed, { w }).ok) || it.w;
  // 第一次做错给的方法，不带答案。题里有 I、we、my 的问句，再加一句
  function hint(it, tips) {
    if (it.t === 'same') return ['意思不变，换一种说法，' + it.k + '。'];
    const out = [tips[it.t][it.k]];
    if (/\b(I|we|my)\b/i.test(plain(it.q))) out.push('问别人的时候，I 和 we 变成 you，my 变成 your。');
    return out;
  }
  // 第二次做错：标准答案里哪几个词和写的不一样。返回 [{ s: 词, bad }]，按词比，大小写和标点不计较
  function diff(typed, target) {
    const key = s => JZ.bare(s).toLowerCase(), a = JZ.norm(typed).split(' ').filter(x => key(x)), b = target.split(' '), n = a.length, m = b.length;
    const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) dp[i][j] = key(a[i]) === key(b[j]) ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    const same = new Set(); let i = 0, j = 0;
    while (i < n && j < m) { if (key(a[i]) === key(b[j])) { same.add(j); i++; j++; } else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++; }
    return b.map((s, x) => ({ s, bad: !same.has(x) }));
  }

  /* ---------- 方法卡 ----------
     一个例子分三步变过去。每一步是一排词：[编号, 字]，编号一样的词会从老位置移到新位置；写在 hot 里的是这一步的关键词。
     [编号, 字, 1] 是划线的。最后 tap：让孩子自己点一下该动哪个词 */
  const row = (s, over = {}) => s.split(' ').map(x => { const ul = /^_/.test(x), k = x.replace(/^_/, ''), t = over[k] || k; return ul ? [k.toLowerCase(), t, 1] : [k.toLowerCase(), t]; });
  const CARDS = {
    yn: {
      from: row('He is good at running .'),
      steps: [
        { say: '找一找，句子里有 is。', w: row('He is good at running .'), hot: ['is'] },
        { say: '把 is 搬到最前面。', w: row('is He good at running .', { He: 'he' }), hot: ['is'] },
        { say: '第一个字母大写，最后换成问号。', w: row('is He good at running .', { is: 'Is', He: 'he', '.': '?' }), hot: ['is', '.'] }
      ],
      tap: { q: 'It is a sunflower .', ask: '改成问句，该搬哪个词？点一点', ok: 'is', done: 'Is it a sunflower?' }
    },
    wh: {
      from: row('He is from _New _Zealand .'),
      steps: [
        { say: '划线的是「地方」，换成 Where。', w: row('He is from Where .', { Where: 'where' }), hot: ['where'] },
        { say: '把 Where 搬到最前面。', w: row('Where He is from .', { He: 'he' }), hot: ['where'] },
        { say: 'is 跟着搬到 Where 后面，最后换成问号。', w: row('Where is He from .', { He: 'he', '.': '?' }), hot: ['is', '.'] }
      ],
      tap: { q: 'Where the library is ?', ask: 'Where 已经在最前面了，还要搬哪个词？点一点', ok: 'is', done: 'Where is the library?' }
    },
    same: {
      from: row('I can see many flowers .'),
      steps: [
        { say: '看提示词：lots of，意思是「很多」。', w: row('I can see many flowers .'), hot: [], tip: 1 },
        { say: 'many 也是「很多」，就换它。', w: row('I can see many flowers .'), hot: ['many'], tip: 1 },
        { say: 'many 换成 lots of，别的不动。', w: row('I can see lots of flowers .'), hot: ['lots', 'of'], tip: 1 }
      ],
      tip: '用 lots of', tap: { q: 'You can read many books .', ask: '还是用 lots of，该换哪个词？点一点', ok: 'many', done: 'You can read lots of books.' }
    }
  };

  /* ---------- 日期 ---------- */
  const pad = n => String(n).padStart(2, '0');
  const addDays = (s, n) => { const [y, m, d] = s.split('-').map(Number), x = new Date(y, m - 1, d + n); return x.getFullYear() + '-' + pad(x.getMonth() + 1) + '-' + pad(x.getDate()); };

  /* ---------- 错题 ----------
     第一次就做错的进错题：第 1、2、4、7 天再出；到期做对了排下一次，第 7 天做对就不再出；又错了从头来 */
  function mark(st, id, ok, date) {
    const r = st.reviews[id];
    if (!ok) st.reviews[id] = { due: addDays(date, OFF[0]), stage: 0 };
    else if (r && r.due <= date) {
      r.stage++;
      if (r.stage >= OFF.length) delete st.reviews[id]; else r.due = addDays(date, OFF[r.stage] - OFF[r.stage - 1]);
    }
    st.seen[id] = (st.seen[id] || 0) + 1;
  }

  /* ---------- 今天出哪几题 ----------
     只出 unit 和它前面的。到期的错题排最前面；三类都要有；其余先出做得少的。only：只练这一类 */
  function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; }; }
  const seedOf = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
  function pick(all, st, date, unit, only) {
    const pool = all.filter(x => x.u <= unit && (!only || x.t === only)), rnd = rng(seedOf(date + (only || '') + (st.n || 0))), order = new Map(pool.map(x => [x.id, rnd()]));
    const need = TYPES.filter(t => pool.some(x => x.t === t)), out = [], isDue = x => st.reviews[x.id] && st.reviews[x.id].due <= date;
    const due = pool.filter(isDue).sort((a, b) => (st.reviews[a.id].due < st.reviews[b.id].due ? -1 : st.reviews[a.id].due > st.reviews[b.id].due ? 1 : order.get(a.id) - order.get(b.id)));
    // 到期错题先进来，但要给还没有的那几类各留一个位置
    for (const x of due) { const left = need.filter(t => t !== x.t && !out.some(y => y.t === t)).length; if (out.length + 1 + left <= DAILY) out.push(x); }
    const fresh = t => pool.filter(x => x.t === t && !out.includes(x) && !isDue(x)).sort((a, b) => (!!st.reviews[a.id] - !!st.reviews[b.id]) || (st.seen[a.id] || 0) - (st.seen[b.id] || 0) || order.get(a.id) - order.get(b.id));
    while (out.length < DAILY) {
      // 哪一类少就补哪一类；错题还没到日子的，实在没别的题了才用
      const c = need.map(t => ({ t, n: out.filter(x => x.t === t).length, x: fresh(t)[0] })).filter(y => y.x && (!st.reviews[y.x.id] || y.n === 0)).sort((a, b) => a.n - b.n);
      if (!c.length) break; out.push(c[0].x);
    }
    return out.map(x => x.id);
  }
  // 星星：和计算练习一样（shuxue-core.js 的 starsFor），全对 3 颗，七成 2 颗，做完就有 1 颗
  const starsFor = (total, first) => (first === total ? 3 : first * 10 >= total * 7 ? 2 : 1);
  // 哪类要多练：一次做对的比例最低、而且有做错的那一类
  function weak(list) {
    const c = TYPES.map(t => { const a = list.filter(x => x.t === t); return { t, bad: a.filter(x => !x.ok).length, n: a.length }; }).filter(x => x.bad).sort((a, b) => b.bad / b.n - a.bad / a.n || b.bad - a.bad);
    return c.length ? c.filter(x => x.bad / x.n === c[0].bad / c[0].n).map(x => x.t) : [];
  }

  /* ---------- 存的进度 ---------- */
  const DEF = () => ({ v: 1, unit: 0, mode: 'type', cards: {}, seen: {}, reviews: {}, days: {}, stars: 0, n: 0 });
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x), day = s => /^\d{4}-\d\d-\d\d$/.test(s);
  const valid = d => obj(d) && d.v === 1 && Number.isInteger(d.unit) && ['type', 'paper'].includes(d.mode) && Number.isFinite(d.stars) && obj(d.cards) && obj(d.seen) && obj(d.days) && Object.values(d.days).every(Array.isArray)
    && obj(d.reviews) && Object.values(d.reviews).every(r => obj(r) && day(r.due) && Number.isInteger(r.stage) && r.stage >= 0 && r.stage < OFF.length);

  /* ---------- 查题库有没有录错 ---------- */
  function checkData(data) {
    const bad = [], tips = data.tips || {};
    data.units.forEach((U, i) => { if (U.u !== i + 1) bad.push('单元编号不连续：' + U.u); });
    items(data).forEach(x => {
      const at = x.id + ' ' + x.q, ul = (x.q.match(/\[[^\]]+\]/g) || []).length;
      if (x.t === 'wh' ? ul !== 1 : /[[\]]/.test(x.q)) bad.push('划线不对：' + at);
      if (x.t !== 'same' && !(tips[x.t] || {})[x.k]) bad.push('没有这种方法的提示：' + at);
      if (x.t === 'same' && !/^用 /.test(x.k)) bad.push('同义句没有提示词：' + at);
      if (!/\p{Script=Han}/u.test(x.zh)) bad.push('没有中文：' + at);
      [x.w, ...x.alt].forEach(a => { if (!/^[A-Z][A-Za-z0-9 ,.'?!-]*[.?]$/.test(a) || (x.t !== 'same' && !a.endsWith('?'))) bad.push('答案写法不对：' + at + ' → ' + a); if (!judge(a, x).ok) bad.push('答案自己判错：' + at + ' → ' + a); });
      if (judge(plain(x.q), x).ok) bad.push('抄原句也判对：' + at);
    });
    return bad;
  }

  return { TYPES, NAME, CARDS, DAILY, OFF, items, plain, parts, judge, wrote, hint, diff, addDays, mark, pick, starsFor, weak, DEF, valid, checkData };
});
