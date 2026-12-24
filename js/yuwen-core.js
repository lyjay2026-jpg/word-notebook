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
  /* 录音的版本清单（audio/manifest.json，格式见 docs/audio.md）：网址带上内容哈希，换了录音网址就变，哪一层缓存都不会再放旧的 */
  const isMap = o => !!o && typeof o === 'object' && !Array.isArray(o);
  const readManifest = o => (isMap(o) && o.v === 1 && isMap(o.words) ? { v: 1, words: o.words, override: isMap(o.override) ? o.override : {} } : null);   // 不认识的就当没有
  const recOf = (dir, map, w) => { const x = map[w]; return x && /^[0-9a-f-]+\.m4a$/.test(x.file) && /^[0-9a-f]{8}$/.test(x.hash) ? dir + x.file + '?v=' + x.hash : ''; };
  // 这个词有哪些录音，先放哪个：真人录音 → 合成的。清单没拿到，就按老办法用文件名
  const recSrcs = (m, w) => [{ k: '真人录音', url: m ? recOf('audio-override/', m.override, w) : '' }, { k: '录音', url: (m && recOf('audio/', m.words, w)) || 'audio/' + audioFile(w) }].filter(x => x.url);
  // 录音版本号：所有哈希合成一个短号，声音日志里用
  function recVer(m) {
    if (!m) return '';
    let h = 0x811c9dc5; for (const c of JSON.stringify([m.words, m.override])) h = Math.imul(h ^ c.codePointAt(0), 0x01000193) >>> 0;
    return h.toString(16).padStart(8, '0');
  }
  // 家长记下的「读音不对」的词，写成一张能直接发出去的清单
  function sndReport(data, bad, voice, day) {
    const set = new Set(bad), ls = data.lessons.map(l => ({ n: l.name, ws: l.words.filter(x => set.has(x[0])) })).filter(l => l.ws.length), n = ls.reduce((k, l) => k + l.ws.length, 0);
    return n ? `读音不对的词 ${n} 个（${voice}，${day}）\n` + ls.map(l => `${l.n}：${l.ws.map(([w, py]) => `${w} ${py}`).join('、')}`).join('\n') : '';
  }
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

  /* ---------- 错词本（和背单词、英语句子同一套规则） ----------
     err = { 词: { n: 一共错过几次, ok: 写错以后连续写对了几次, okAt: 最近一次算写对的日期, at: 最近一次写错的日期, l: 课次 } }
     规则：写错一次就进来（已经在里面就 n+1、ok 清零），第二天加练；
           写对一次 ok+1，再隔 2 天、4 天各练一次，连续写对 GRAD（3）次就移出；
           同一天写对多次只算一次，写错当天订正的不算。 */
  const GRAD = 3;
  const errDue = e => (e.ok >= 1 && e.okAt ? addDays(e.okAt, e.ok === 1 ? 2 : 4) : addDays(e.at, 1));   // 哪天加练
  const copy = err => { const e = {}; for (const k in err) e[k] = Object.assign({}, err[k]); return e; };

  // results: [{ w, l, ok }]，返回新的错词本和这次新进来、移出去的词（不改原来的对象）
  function applyResults(err, results, day) {
    const e = copy(err || {}), added = [], graduated = [];
    for (const r of results) {
      const cur = e[r.w];
      if (!r.ok) {
        if (!cur) added.push(r.w);
        e[r.w] = { n: (cur ? cur.n : 0) + 1, ok: 0, okAt: '', at: day, l: r.l || (cur && cur.l) || '' };
      } else if (cur && cur.okAt !== day && cur.at !== day) {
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

  /* ---------- 每天几个词 + 到日子复习（艾宾浩斯，和背单词、英语句子同一套规则） ----------
     st.queue  = [{ w, l }]           还没学的词，按加进来的顺序排队
     st.groups = [{ id, date, l, ls, ws, stage, last, due, hist, old }]   每天学的一组：哪天学的、哪几课（以前存的只有 l）、哪些词、复习了几次、下次哪天；old = 用每天安排之前就练过的词
     st.settings.perDay 每天几个新词；st.settings.intervals 学完后第几天复习 */
  const PER = [3, 30], OFF = [1, 2, 4, 7, 15, 30];
  const dnum = d => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
  const addDays = (d, n) => new Date((dnum(d) + n) * 864e5).toISOString().slice(0, 10);
  const diffDays = (a, b) => dnum(a) - dnum(b);

  // 把几课的词排进去：按课本顺序，已经在排队的、学过的跳过
  function enqueue(data, st, ids) {
    const have = new Set(st.queue.map(x => x.w));
    st.groups.forEach(g => g.ws.forEach(w => have.add(w)));
    const add = pickWords(data, ids).filter(x => !have.has(x.w)).map(x => ({ w: x.w, l: x.l }));
    return { queue: st.queue.concat(add), added: add.length };
  }
  // 待学的词怎么分成每天一组：按课本顺序，每天凑满 perDay 个，相邻的课可以拼在一天（250 个词、每天 10 个 → 正好 25 天）
  function plan(st) {
    const q = st.queue, per = st.settings.perDay, out = [];
    for (let s = 0; s < q.length; s += per) { const x = q.slice(s, s + per); out.push({ s, n: x.length, ls: Array.from(new Set(x.map(y => y.l))) }); }
    return out;
  }
  const lesOf = g => g.ls || (g.l ? [g.l] : []);
  const learnedOn = (st, day) => st.groups.some(g => g.date === day && !g.old);   // 这天学过新词没有
  /* 第一次设置：从第 fromId 课开始，后面的课按课本顺序全部排进去，前面的不排。
     错词本里的词算学过，不再当新词：每 perDay 个一组，从明天起一天一组进复习 */
  function setup(data, st, fromId, day) {
    const ids = data.lessons.map(l => l.id), known = errWords(data, st.err), per = st.settings.perDay; let seq = st.seq || 1;
    const had = new Set(st.groups.flatMap(g => g.ws)), old = known.filter(x => !had.has(x.w)), add = [];
    for (let s = 0; s < old.length; s += per) {
      const x = old.slice(s, s + per), last = addDays(day, s / per), g = { id: 'g' + seq++, date: day, l: x[0].l, ls: Array.from(new Set(x.map(y => y.l))), ws: x.map(y => y.w), stage: 0, last, due: null, hist: [{ d: day, r: 0, n: x.length }], old: true };
      g.due = nextDue(g, st.settings.intervals); add.push(g);
    }
    const groups = st.groups.concat(add);
    return { queue: enqueue(data, { queue: st.queue, groups }, ids.slice(Math.max(0, ids.indexOf(fromId)))).queue, groups, seq };
  }
  // 还没学过的词：不在学过的组里，也不在错词本里（错过的算练过了）
  const unlearned = (data, st) => { const had = new Set(st.groups.flatMap(g => g.ws)); return allWords(data).filter(x => !had.has(x.w) && !(st.err && st.err[x.w])); };
  // 待学的空了，接着从哪一课排：学到的最后一课起，第一个还有新词的课；后面没有了，就回到前面没学过的；全学过了是空的
  function nextLesson(data, st) {
    const ids = data.lessons.map(l => l.id), left = new Set(unlearned(data, st).map(x => x.l)), had = new Set(st.groups.filter(g => !g.old).flatMap(g => g.ws));
    const last = data.lessons.reduce((k, l, i) => (l.words.some(([w]) => had.has(w)) ? i : k), 0);
    return ids.slice(last).concat(ids).find(id => left.has(id)) || '';
  }
  // 下次复习是哪天。晚了几天再默，后面的日期跟着顺延，不会一下子堆出好几次
  const nextDue = (g, off) => (g.stage >= off.length ? null : addDays(g.last, off[g.stage] - (g.stage ? off[g.stage - 1] : 0)));

  // 今天要做的：该复习的组、该加练的错词、今天的新词
  function tasks(st, data, day) {
    const due = st.groups.filter(g => g.due && g.due <= day).sort((a, b) => (a.due < b.due ? -1 : a.due > b.due ? 1 : 0));
    const c = plan(st)[0] || null, fresh = c ? st.queue.slice(c.s, c.s + c.n) : [], learnedToday = learnedOn(st, day);
    // 今天反正要写的词（到期的组、今天的新词），错词加练里不重复出
    const inDay = new Set(due.flatMap(g => g.ws).concat(learnedToday ? [] : fresh.map(x => x.w)));
    const err = errWords(data, st.err).filter(x => errDue(st.err[x.w]) <= day && !inDay.has(x.w));
    return { due, err, c, fresh, learnedToday, done: st.log.filter(x => x.d === day) };
  }
  // 今天还剩哪几项，按做的顺序：复习一组一组来，再错词，再新词
  const steps = T => T.due.map(g => ({ k: 'rev', gid: g.id, n: g.ws.length })).concat(T.err.length ? { k: 'err', n: T.err.length } : [], T.fresh.length && !T.learnedToday ? { k: 'new', n: T.fresh.length } : []);
  // 一组默完了：新词 → 变成一组，排好第一次复习；复习 → 次数加一，排下一次。返回 { queue, groups, seq, g }（不改原来的）
  function finishGroup(st, run, results, day) {
    const off = st.settings.intervals, h = { d: day, r: results.filter(x => x.ok).length, n: results.length };
    let queue = st.queue, groups = st.groups, seq = st.seq || 1, g = null;
    if (run.kind === 'new') {
      const ws = results.map(x => x.w), out = new Set(ws);
      const ls = Array.from(new Set(queue.filter(x => ws.includes(x.w)).map(x => x.l)));   // 按课本顺序，不管写的时候打没打乱
      g = { id: 'g' + seq++, date: day, l: ls[0] || results[0].l, ls: ls.length ? ls : [results[0].l], ws, stage: 0, last: day, due: null, hist: [h] };
      g.due = nextDue(g, off);
      queue = queue.filter(x => !out.has(x.w)); groups = groups.concat(g);
    } else if (run.kind === 'review') {
      groups = groups.map(x => {
        if (x.id !== run.gid) return x;
        g = Object.assign({}, x, { stage: x.stage + 1, last: day, hist: x.hist.concat(h) });
        g.due = nextDue(g, off); return g;
      });
    }
    return { queue, groups, seq, g };
  }
  // 往后 n 天，每天要复习几个、新学几个
  function forecast(st, data, day, n) {
    const off = st.settings.intervals, days = Array.from({ length: n }, (_, i) => ({ d: addDays(day, i), review: 0, fresh: 0, c: null }));
    const add = (d, c) => { const i = diffDays(d, day); if (i >= 0 && i < n) days[i].review += c; };
    st.groups.forEach(g => {
      if (!g.due) return;
      let d = g.due < day ? day : g.due; add(d, g.ws.length);
      for (let s = g.stage + 1; s < off.length; s++) { d = addDays(d, off[s] - off[s - 1]); add(d, g.ws.length); }
    });
    const cs = plan(st);
    for (let i = learnedOn(st, day) ? 1 : 0, k = 0; i < n && k < cs.length; i++, k++) {
      days[i].fresh = cs[k].n; days[i].c = cs[k]; off.forEach(o => add(addDays(days[i].d, o), cs[k].n));
    }
    return days;
  }
  const parseIntervals = text => Array.from(new Set(String(text).split(/[^\d]+/).filter(Boolean).map(Number).filter(n => n >= 1 && n <= 365))).sort((a, b) => a - b).slice(0, 10);
  // 换复习节奏：看已经复习到「学后第几天」，新节奏里不晚于这一天的都算做过
  function reschedule(groups, old, off) {
    return groups.map(g0 => {
      const g = Object.assign({}, g0), p = g.stage ? old[Math.min(g.stage, old.length) - 1] : 0;
      g.stage = off.filter(o => o <= p).length;
      g.hist = [g.hist[0]].concat(g.stage ? g.hist.slice(1).slice(-g.stage) : []);
      g.due = g.stage >= off.length ? null : addDays(g.last, Math.max(1, off[g.stage] - p));
      return g;
    });
  }
  // 连续打卡几天：今天还没做，从昨天往前数
  function streak(log, day) {
    const has = new Set(log.map(x => x.d)); let d = day, n = 0;
    if (!has.has(d)) d = addDays(d, -1);
    while (has.has(d)) { n++; d = addDays(d, -1); }
    return n;
  }

  /* ---------- 我的课文：家长在收集箱里加的课文、点出来要听写的词 ----------
     课文和选的词存在打字练习那一份里（dazi-v1 的 arts，格式见 js/dazi-core.js）。这里只来拿，不改那边。
     st.my = [{ id: 'my-3', name: 课文名, words: [[词, 拼音], …] }]：自己留一份，课文删了，学过的词照样有拼音、照样复习。
     每篇在词语表里单独成一课，名字是「我的课文 · 课文名」，排进每天的安排，学完到日子复习，和课本的词一样。
     syncMy 的规矩：新选的词排到待学的最前面；不选了的、课文删了的，还没学的撤掉，学过的（在组里、在错词本里）留着。
     arts 不是数组（那一份读不出来）就什么都不动。返回 { my, queue, added: 新排进去几个, changed } */
  const MY = /^my-\d+$/, myName = n => '我的课文 · ' + n;
  const okWord = x => Array.isArray(x) && typeof x[0] === 'string' && typeof x[1] === 'string' && charsIn(x[0]).length > 0 && charsIn(x[0]).length === Array.from(x[0]).length && sylls(x[1]).length === charsIn(x[0]).length;
  const okMy = l => !!l && MY.test(l.id) && typeof l.name === 'string' && Array.isArray(l.words);
  const cleanWords = list => { const seen = new Set(); return (Array.isArray(list) ? list : []).filter(x => okWord(x) && !seen.has(x[0]) && seen.add(x[0])).map(x => [x[0], sylls(x[1]).join(' ')]); };
  const myOf = st => (Array.isArray(st.my) ? st.my.filter(okMy).map(l => ({ id: l.id, name: l.name, words: cleanWords(l.words) })) : []);
  // 课本的词语表后面接上我的课文。和前面重复的词（课本里有、前一篇课文里有）不再列一次：一个词只归一课
  function withMy(book, my) {
    const seen = new Set(allWords(book).map(x => x.w));
    return Object.assign({}, book, { lessons: book.lessons.concat(myOf({ my }).map(l => ({ id: l.id, name: myName(l.name), my: true, words: l.words.filter(([w]) => !seen.has(w) && seen.add(w)) }))) });
  }
  function syncMy(st, arts, book) {
    const old = myOf(st);
    if (!Array.isArray(arts)) return { my: old, queue: st.queue, added: 0, changed: false };
    const learned = new Set(st.groups.flatMap(g => g.ws).concat(Object.keys(st.err || {})));
    const want = new Map(); arts.forEach(a => { if (a && a.lang === 'zh' && MY.test(a.id) && Array.isArray(a.words)) want.set(a.id, { name: String(a.title || ''), words: cleanWords(a.words) }); });
    const my = [], fresh = new Map(); let queue = st.queue.slice();   // fresh：新选的词 → 是哪篇课文选的
    for (const id of Array.from(new Set(old.map(l => l.id).concat(Array.from(want.keys()))))) {
      const was = old.find(l => l.id === id), now = want.get(id), had = was ? was.words : [], pick = now ? now.words : [], on = new Set(pick.map(x => x[0]));
      const gone = new Set(had.filter(x => !on.has(x[0]) && !learned.has(x[0])).map(x => x[0]));
      if (gone.size) queue = queue.filter(q => !((q.l === id || q.by === id) && gone.has(q.w)));
      const words = pick.concat(had.filter(x => !on.has(x[0]) && learned.has(x[0])));
      pick.forEach(x => { if (!had.some(y => y[0] === x[0]) && !learned.has(x[0]) && !fresh.has(x[0])) fresh.set(x[0], id); });
      if (words.length) my.push({ id, name: now ? now.name : was.name, words });
    }
    // 新选的词排到最前面。这个词归哪一课：课本里有就是课本那一课，不然是第一篇选了它的课文。
    // 课本里的词是因为课文才排进来的，记一笔 by（哪篇课文）：以后课文删了、这个词不选了，还没学的话跟着撤掉。本来就在排队的不记，也不撤
    const owner = new Map(); allWords(withMy(book, my)).forEach(x => owner.set(x.w, x.l));
    const add = Array.from(fresh.keys()).filter(w => owner.has(w)), front = new Set(add);
    const inQ = new Map(queue.map(q => [q.w, q]));
    queue = add.map(w => inQ.get(w) || (owner.get(w) === fresh.get(w) ? { w, l: owner.get(w) } : { w, l: owner.get(w), by: fresh.get(w) })).concat(queue.filter(q => !front.has(q.w)));
    return { my, queue, added: add.length, changed: JSON.stringify([my, queue]) !== JSON.stringify([Array.isArray(st.my) ? st.my : [], st.queue]) };
  }

  // 写到一半退出：把这一轮存下来，下次接着写。只存能原样恢复的东西
  const packRun = (S, day) => ({
    v: 1, day, list: S.list.map(x => ({ w: x.w, py: x.py, l: x.l })), i: S.i, from: S.from, gid: S.gid || '', stage0: S.stage0 || 0, mode: S.mode, write: S.write,
    res: S.list.map((_, k) => S.res[k] === true ? true : S.res[k] === false ? false : null), phase: S.phase === 'check' || S.phase === 'look' ? S.phase : 'q'
  });
  // 读回来时检查一遍：词还在词语表里、位置没越界；学新词的还在排队、复习的那一次还没做过。不对就当没有
  const FROM = ['sel', 'err', 'new', 'rev'];
  const unpackRun = (o, data, st) => {
    if (!o || o.v !== 1 || !Array.isArray(o.list) || !o.list.length) return null;
    const known = new Map(allWords(data).map(x => [x.w, x]));
    if (!o.list.every(x => x && known.has(x.w))) return null;
    const n = o.list.length, i = Number.isInteger(o.i) ? o.i : -1;
    if (o.phase === 'q' || o.phase === 'look' ? !(i >= 0 && i < n) : o.phase !== 'check') return null;
    const from = FROM.includes(o.from) ? o.from : 'sel';
    if (from === 'new' && !(st && o.list.every(x => st.queue.some(q => q.w === x.w)))) return null;
    if (from === 'rev' && !(st && st.groups.some(g => g.id === o.gid && g.stage === o.stage0))) return null;
    if (!['listen', 'pinyin'].includes(o.mode) || !['paper', 'screen'].includes(o.write)) return null;
    const res = o.list.map((_, k) => (Array.isArray(o.res) && typeof o.res[k] === 'boolean' ? o.res[k] : undefined));
    return { list: o.list.map(x => ({ w: x.w, py: known.get(x.w).py, l: x.l || known.get(x.w).l })), i: o.phase === 'check' ? n : i, from, gid: o.gid || '', stage0: o.stage0 || 0, mode: o.mode, write: o.write, res, phase: o.phase, day: o.day || '' };
  };

  return { HAN, charsIn, sylls, allWords, charsOf, charFile, audioFile, readManifest, recSrcs, recVer, sndReport, ttsText, checkData, pickWords, errWords, shuffled, charOk, wordOk, GRAD, applyResults, addManual, removeWord, starsFor, numIn, REPS, GAP, packRun, unpackRun, PER, OFF, addDays, diffDays, errDue, enqueue, plan, lesOf, learnedOn, setup, unlearned, nextLesson, steps, nextDue, tasks, finishGroup, forecast, parseIntervals, reschedule, streak, myName, withMy, syncMy };
});
