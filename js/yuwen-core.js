/* 语文听写：和页面无关的纯逻辑。yuwen.html 和 tests/ 共用这一份。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.YW = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const HAN = /\p{Script=Han}/u;
  const charsIn = w => Array.from(w).filter(c => HAN.test(c));
  const sylls = py => String(py).trim().split(/\s+/).filter(Boolean);

  /* ---------- 词语表 ---------- */
  // 词语表文件：{ lessons: [{ id, name, words: [[词, 拼音], ...] }] }
  const allWords = data => data.lessons.flatMap(l => l.words.map(([w, py]) => ({ w, py, l: l.id })));
  const charsOf = data => Array.from(new Set(allWords(data).flatMap(x => charsIn(x.w))));
  // 笔顺文件按字的编码起名（hanzi/5c71.json），网址里不用出现汉字
  const charFile = ch => ch.codePointAt(0).toString(16) + '.json';
  // 朗读音频也按编码起名（audio/5c71-5761.m4a 是「山坡」）
  const audioFile = w => Array.from(w).map(c => c.codePointAt(0).toString(16)).join('-') + '.m4a';
  // 生成音频时实际念的文字：多音字容易念错的，换成同音字（只影响念法，不影响显示）
  const ttsText = (data, w) => (data.ttsText && data.ttsText[w]) || w;

  // 检查词语表本身有没有录错的地方，返回问题清单（空数组 = 没问题）
  function checkData(data) {
    const bad = [], seen = new Set(), ids = new Set();
    for (const l of data.lessons) {
      if (!l.id || ids.has(l.id)) bad.push('课次编号重复或为空：' + l.id);
      ids.add(l.id);
      for (const [w, py] of l.words) {
        if (seen.has(w)) bad.push('词语重复：' + w);
        seen.add(w);
        const cs = charsIn(w);
        if (!cs.length || cs.length !== Array.from(w).length) bad.push('词语里有不是汉字的东西：' + w);
        if (sylls(py).length !== cs.length) bad.push(`拼音音节数和字数对不上：${w}（${py}）`);
      }
    }
    return bad;
  }

  // 选了哪些课，就按课本顺序取出这些课的词
  const pickWords = (data, ids) => {
    const want = new Set(ids);
    return allWords(data).filter(x => want.has(x.l));
  };
  // 错词本里的词，按课本顺序
  const errWords = (data, err) => allWords(data).filter(x => err && err[x.w]);

  // 打乱顺序（rand 可以换成固定的随机数，方便测试）
  function shuffled(list, rand) {
    const a = list.slice(), r = rand || Math.random;
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }

  /* ---------- 屏幕手写的判分 ---------- */
  // 每个字记 { hinted: 某一笔连错到出了提示, gaveUp: 点了「不会写」, misses: 错了几笔 }
  // 一个词里所有字都没出提示、没点「不会写」，这个词算写对
  const charOk = c => !!c && !c.hinted && !c.gaveUp;
  const wordOk = chars => chars.length > 0 && chars.every(charOk);

  /* ---------- 错词本 ----------
     err = { 词: { n: 一共错过几次, ok: 写错以后连续写对了几次, okAt: 最近一次算写对的日期, at: 最近一次写错的日期, l: 课次 } }
     规则：写错一次就进来（已经在里面就 n+1、ok 清零）；
           在错词本里的词写对一次 ok+1，同一天写对多次只算一次；
           ok 到 GRAD（2）就移出，也就是要在不同的两天各写对一次，中间没再错。 */
  const GRAD = 2;
  const copy = err => { const e = {}; for (const k in err) e[k] = Object.assign({}, err[k]); return e; };

  // results: [{ w, l, ok }]，返回新的错词本和这次新进来、移出去的词（不改原来的对象）
  function applyResults(err, results, day) {
    const e = copy(err || {}), added = [], graduated = [];
    for (const r of results) {
      const cur = e[r.w];
      if (!r.ok) {
        if (!cur) added.push(r.w);
        e[r.w] = { n: (cur ? cur.n : 0) + 1, ok: 0, okAt: '', at: day, l: r.l || (cur && cur.l) || '' };
      } else if (cur && cur.okAt !== day) {
        const ok = cur.ok + 1;
        if (ok >= GRAD) { delete e[r.w]; graduated.push(r.w); } else { cur.ok = ok; cur.okAt = day; }
      }
    }
    return { err: e, added, graduated };
  }

  // 家长手动把学校听写错的词加进来
  function addManual(err, w, l, day) {
    return applyResults(err, [{ w, l, ok: false }], day).err;
  }
  function removeWord(err, w) { const e = copy(err || {}); delete e[w]; return e; }

  // 结果页的星星：全对 3 颗，错得不多 2 颗，其他 1 颗（写完就有）
  const starsFor = (total, wrong) => (wrong === 0 ? 3 : wrong * 5 <= total ? 2 : 1);

  // 家长在框里填的数字（读几遍、隔几秒）：全角数字也认；超出范围就取最近的边；不是整数返回 null
  const numIn = (raw, min, max) => {
    const s = String(raw == null ? '' : raw).trim().replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
    if (!/^\d{1,6}$/.test(s)) return null;
    return Math.min(max, Math.max(min, parseInt(s, 10)));
  };
  const REPS = [1, 10], GAP = [0, 120];   // 每个词读 1–10 遍；读完隔 0–120 秒报下一个（0 = 不自动）

  // 写到一半退出：把这一轮存下来，下次接着写。只存能原样恢复的东西
  const packRun = (S, day) => ({
    v: 1, day, list: S.list.map(x => ({ w: x.w, py: x.py, l: x.l })), i: S.i, from: S.from, mode: S.mode, write: S.write,
    res: S.list.map((_, k) => S.res[k] === true ? true : S.res[k] === false ? false : null), phase: S.phase === 'check' ? 'check' : 'q'
  });
  // 读回来时检查一遍：词还在词语表里、位置没越界，不对就当没有
  const unpackRun = (o, data) => {
    if (!o || o.v !== 1 || !Array.isArray(o.list) || !o.list.length) return null;
    const known = new Map(allWords(data).map(x => [x.w, x]));
    if (!o.list.every(x => x && known.has(x.w))) return null;
    const n = o.list.length, i = Number.isInteger(o.i) ? o.i : -1;
    if (o.phase === 'q' ? !(i >= 0 && i < n) : o.phase !== 'check') return null;
    if (!['listen', 'pinyin'].includes(o.mode) || !['paper', 'screen'].includes(o.write)) return null;
    const res = o.list.map((_, k) => (Array.isArray(o.res) && typeof o.res[k] === 'boolean' ? o.res[k] : undefined));
    return { list: o.list.map(x => ({ w: x.w, py: known.get(x.w).py, l: x.l || known.get(x.w).l })), i: o.phase === 'check' ? n : i, from: o.from === 'err' ? 'err' : 'sel', mode: o.mode, write: o.write, res, phase: o.phase, day: o.day || '' };
  };

  return { HAN, charsIn, sylls, allWords, charsOf, charFile, audioFile, ttsText, checkData, pickWords, errWords, shuffled, charOk, wordOk, GRAD, applyResults, addManual, removeWord, starsFor, numIn, REPS, GAP, packRun, unpackRun };
});
