// 先检查整份备份，再按原格式写入。不要用默认值替换损坏的记录。
const Progress = (() => {
  const obj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const list = (x, check) => Array.isArray(x) && x.every(check);
  const dict = (x, check) => obj(x) && Object.values(x).every(check);
  const text = x => typeof x === 'string';
  const count = x => Number.isSafeInteger(x) && x >= 0;
  const date = x => text(x) && /^\d{4}-\d\d-\d\d$/.test(x) && Number.isFinite(Date.parse(x)) && new Date(x).toISOString().slice(0, 10) === x;
  const stars = n => count(n) && n <= 3;
  function safe(x, depth = 0) {
    if (depth > 24) return false;
    if (!x || typeof x !== 'object') return typeof x !== 'number' || Number.isFinite(x);
    // 单词图片按单词存，prototype、constructor 也是单词：可以当键，下面只能是字或数，不能再套一层。
    return Object.keys(x).every(k => k !== '__proto__' && (!['constructor', 'prototype'].includes(k) || !x[k] || typeof x[k] !== 'object') && safe(x[k], depth + 1));
  }
  function settings(s) {
    return obj(s) && (s.perDay === undefined || (count(s.perDay) && s.perDay > 0))
      && (s.name === undefined || text(s.name))
      && (s.intervals === undefined || (s.intervals?.length > 0 && list(s.intervals, (n, i, a) => count(n) && n > (a[i - 1] || 0) && n <= 365)));
  }
  const group = g => obj(g) && text(g.id) && date(g.date) && date(g.last) && count(g.stage) && (g.due === null || date(g.due))
    && list(g.hist, h => obj(h) && date(h.d) && count(h.r) && count(h.n)) && g.hist.length > 0;
  const word = x => obj(x) && text(x.w) && (x.m === undefined || text(x.m)) && (x.u === undefined || text(x.u));
  function english(d, words) {
    return list(d.queue, q => word(q) && text(q.id))
      && dict(words, x => word(x) && (x.err == null || (obj(x.err) && count(x.err.streak) && date(x.err.due))))
      && list(d.groups, g => group(g) && list(g.wids, id => text(id) && Object.prototype.hasOwnProperty.call(words, id)) && g.wids.length > 0)
      && obj(d.days) && Object.entries(d.days).every(([day, x]) => date(day) && obj(x) && list(x.s, r => obj(r) && count(r.n) && count(r.r) && stars(r.st)))
      && (d.lastBackup === undefined || date(d.lastBackup));
  }
  function chinese(d) {
    // 早期听写没有每日计划、待学队列和声音标记。
    return list(d.sel, text) && list(d.log, r => obj(r) && date(r.d) && count(r.n) && count(r.bad))
      && dict(d.err, e => obj(e) && count(e.n) && count(e.ok) && date(e.at) && (!e.ok || date(e.okAt)))
      && (d.badSnd === undefined || list(d.badSnd, text))
      && ((d.queue === undefined && d.groups === undefined) ||
        (list(d.queue, x => word(x) && text(x.l)) && list(d.groups, g => group(g) && list(g.ws, text) && g.ws.length > 0 && (g.ls === undefined || list(g.ls, text)))));
  }
  function calculation(d) {
    const y = d.day;
    return dict(d.reviews, r => obj(r) && date(r.due) && count(r.stage)) && (y === null ||
      (obj(y) && date(y.date) && count(y.i) && y.i < 12 && count(y.step) && list(y.values, text) && y.step === y.values.length
        && text(y.input) && list(y.missed, text) && count(y.first) && typeof y.done === 'boolean' && (!y.done || stars(y.stars))
        && list(y.qs, q => obj(q) && ['oral', 'div', 'mul', 'story', 'order'].includes(q.kind) && text(q.type)
          && count(q.a) && count(q.b) && count(q.answer) && ['+', '−', '×', '÷'].includes(q.op)
          && (q.kind !== 'story' || (text(q.text) && text(q.unit))) && (q.kind !== 'order' || (count(q.c) && text(q.op2))))
        && y.qs.length === 12));
  }
  // 和 js/juxing-core.js 的 valid() 同一套规矩：那一页读到不认的进度会停掉保存。
  function patterns(d) {
    return Number.isInteger(d.unit) && ['type', 'paper'].includes(d.mode) && Number.isFinite(d.stars) && obj(d.cards) && obj(d.seen)
      && dict(d.days, Array.isArray) && dict(d.reviews, r => obj(r) && date(r.due) && Number.isInteger(r.stage) && r.stage >= 0 && r.stage < 4);
  }
  function valid(field, d) {
    if (field === 'pics') return dict(d, text);
    if (!obj(d) || d.v !== 1 || (d.settings !== undefined && !settings(d.settings)) || (d.seq !== undefined && (!count(d.seq) || !d.seq))) return false;
    if (field === 'dazi') return dict(d.best, b => dict(b, r => obj(r) && count(r.a) && stars(r.s)))
      && list(d.arts, a => obj(a) && /^my-\d+$/.test(a.id) && text(a.title) && text(a.text) && (a.lang === 'en' || (a.lang === 'zh' && text(a.pinyin))));
    if (field === 'juxing') return patterns(d);
    if (!count(d.stars)) return false;
    if (field === 'st') return english(d, d.words);
    if (field === 'juzi') return english(d, d.sents);
    if (field === 'yuwen') return chinese(d);
    if (field === 'jisuan') return calculation(d);
    return field === 'shuxue' && obj(d.lab) && count(d.lab.l) && count(d.lab.w)
      && (d.mv === undefined || (obj(d.mv) && dict(d.mv.n, count)))
      && list(d.log, r => obj(r) && date(r.d) && count(r.n) && count(r.first) && stars(r.stars) && (r.miss === undefined || list(r.miss, text)));
  }
  function restore(storage, changes) {
    const written = [];
    const failure = new Error();
    // 先缩小再扩大。倒序还原时同样先腾出空间。
    const delta = x => x.value.length - (x.old || '').length;
    try {
      for (const x of changes.sort((a, b) => delta(a) - delta(b))) {
        failure.field = x.field;
        if (storage.getItem(x.key) !== x.old) { failure.changed = true; throw failure; }
        if (x.old === x.value) continue;
        storage.setItem(x.key, x.value);
        written.push(x);
      }
    } catch {
      for (const { key, old, value } of written.reverse()) {
        try {
          if (storage.getItem(key) !== value) { failure.incomplete = true; continue; }
          if (old === null) storage.removeItem(key);
          else storage.setItem(key, old);
        } catch { failure.incomplete = true; }
      }
      throw failure;
    }
  }
  return { safe, valid, restore };
})();
