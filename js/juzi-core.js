/* 英语句子听写 / 默写：和页面无关的纯逻辑。juzi.html 和 tests/ 共用这一份。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.JZ = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- 句子表 ----------
     文件：{ units: [{ u: 1, name, sents: [{ en, zh, core?, alt?, tip?, say?, who? }], essay: [...] }] }
     每句一个编号：1-3 = Unit 1 主要句型第 3 句，1-f2 = Unit 1 范文第 2 句。朗读音频按编号起名。 */
  const uLabel = (u, essay) => 'Unit ' + u + (essay ? ' 范文' : '');
  const item = (U, s, id, essay) => ({ sid: id, w: s.en, m: s.zh, u: uLabel(U.u, essay), core: !!s.core, alt: s.alt || [], tip: s.tip || '', say: s.say || '', who: s.who || '' });
  // 按单元分好的几块：Unit 1、Unit 1 范文、Unit 2……
  function sections(data) {
    const out = [];
    data.units.forEach(U => {
      out.push({ u: uLabel(U.u), name: U.name || '', essay: false, list: U.sents.map((s, i) => item(U, s, U.u + '-' + (i + 1), false)) });
      if (U.essay && U.essay.length) out.push({ u: uLabel(U.u, true), name: U.name || '', essay: true, list: U.essay.map((s, i) => item(U, s, U.u + '-f' + (i + 1), true)) });
    });
    return out;
  }
  const allItems = data => sections(data).flatMap(s => s.list);
  const audioFile = sid => 'audio-en/' + sid + '.m4a';
  // 「听中文」用的中文意思朗读
  const zhAudioFile = sid => 'audio-zh/' + sid + '.m4a';

  // 检查句子表有没有录错的地方，返回问题清单（空数组 = 没问题）
  const OK_CHARS = /^[A-Za-z0-9 ,.'?!\-]+$/;
  function checkData(data) {
    const bad = [], seen = new Set(), ids = new Set();
    data.units.forEach((U, k) => { if (U.u !== k + 1) bad.push('单元编号不连续：' + U.u); });
    sections(data).forEach(sec => sec.list.forEach(it => {
      if (ids.has(it.sid)) bad.push('编号重复：' + it.sid);
      ids.add(it.sid);
      const where = it.sid + ' ' + it.w;
      if (!OK_CHARS.test(it.w)) bad.push('英文里有奇怪的字符：' + where);
      if (!/^[A-Z]/.test(it.w)) bad.push('句子开头不是大写字母：' + where);
      if (/\s{2}|\s[,?!]|\s\.(?!\.)|[,?!](?=[A-Za-z])/.test(it.w)) bad.push('空格或标点的位置不对：' + where);
      if (!/\p{Script=Han}/u.test(it.m)) bad.push('没有中文意思：' + where);
      if (it.say && !OK_CHARS.test(it.say)) bad.push('朗读文字里有奇怪的字符：' + where);
      it.alt.forEach(a => { if (!OK_CHARS.test(a) || bare(a) === bare(it.w)) bad.push('另一种写法不对：' + where); });
      // 主要句型之间不能重复（范文里的句子可以和句型一样，加进来时会跳过已有的）
      if (!sec.essay) { const k = bare(it.w).toLowerCase(); if (seen.has(k)) bad.push('句子重复：' + where); seen.add(k); }
    }));
    return bad;
  }

  /* ---------- 判对错 ----------
     屏幕上打字时：标点不用打，空格多少不计较；大小写不一样算对，但会提醒。
     What's 写成 What is 这种（缩写写全了）也算对，提醒书上的写法。 */
  const norm = s => String(s == null ? '' : s).replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ').trim();
  function bare(s) {
    return norm(s).replace(/\.{2,}|…/g, ' ').replace(/[?!.,;:"“”]/g, ' ').replace(/\s+/g, ' ').trim()
      .replace(/\b(No) (\d)/gi, '$1$2');   // No.1、No 1、No1 都一样
  }
  const FULL = [
    [/\bcan't\b/g, 'cannot'], [/\bcan not\b/g, 'cannot'], [/\bdon't\b/g, 'do not'], [/\bdoesn't\b/g, 'does not'],
    [/\bisn't\b/g, 'is not'], [/\baren't\b/g, 'are not'], [/\bi'm\b/g, 'i am'], [/\b(you|we|they)'re\b/g, '$1 are'],
    [/\b(what|it|he|she|that|where|who|there)'s\b/g, '$1 is'], [/\blet's\b/g, 'let us']
  ];
  const full = s => FULL.reduce((a, [re, to]) => a.replace(re, to), bare(s).toLowerCase());
  // 返回 { ok, note }：note 是答对了但要提醒的话
  function judge(typed, it) {
    const t = bare(typed);
    if (!t) return { ok: false, note: '' };
    const forms = [it.w].concat(it.alt || []);
    for (let k = 0; k < forms.length; k++) {
      const f = bare(forms[k]);
      const other = k ? '这样写也对。书上的句子是：' + it.w : '';
      if (t === f) return { ok: true, note: other };
      if (t.toLowerCase() === f.toLowerCase()) return { ok: true, note: other || '注意大小写：' + forms[k] };
    }
    for (const f of forms) if (full(typed) === full(f)) return { ok: true, note: '也对。书上用的是缩写：' + it.w };
    return { ok: false, note: '' };
  }

  /* ---------- 听写时的提示 ----------
     拼音人名、天宫这种词光听是写不出的，听写时把拼法给出来 */
  const NAMES = ['Xiaopu', 'Shenshen', 'Minmin', 'Yaoyao', 'Xinxin', 'Tiangong', 'Yonghua', 'Xiaotian', 'Chongyang', 'hongbao'];
  const namesIn = s => NAMES.filter(n => new RegExp('\\b' + n + '\\b').test(s));
  // 自带键盘上要不要加数字键（只加这句里有的数字）
  const digitsIn = s => Array.from(new Set(String(s).match(/\d/g) || [])).sort();

  /* ---------- 家长自己加的句子 ----------
     一行一句：英文在前，中文在后（中文可以不写）。 */
  function parseLines(text) {
    const out = [], bad = [], seen = new Set();
    String(text || '').split(/\r?\n/).forEach(raw => {
      const l = norm(raw.replace(/　/g, ' ')).replace(/^\d+\s*[、)）:：]\s*/, '').replace(/^\d+\.\s+/, '');
      if (!l) return;
      const ci = l.search(/[\p{Script=Han}（(【]/u);
      const en = (ci === -1 ? l : l.slice(0, ci)).replace(/[\s=—–|/]+$/, '').trim();
      const zh = ci === -1 ? '' : l.slice(ci).trim();
      if (!/[A-Za-z]/.test(en) || !OK_CHARS.test(en) || en.length > 160) { bad.push(l); return; }
      const k = bare(en).toLowerCase(); if (seen.has(k)) return; seen.add(k);
      out.push({ w: en, m: zh });
    });
    return { out, bad };
  }

  /* ---------- 我的课文：家长在收集箱里加的英文课文 ----------
     课文和拆好的句子存在打字练习那一份里（dazi-v1 的 arts，格式见 js/dazi-core.js）。这里只来拿，不改那边。 */
  // 一篇课文拆成一句一句：在 . ! ? 和换行的地方断开；句子里只留默写时打得出来的字符（和句子表一样），太长的在逗号处再分
  const MAXLEN = 160, keyOf = w => bare(w).toLowerCase();
  function splitText(text) {
    const out = [], seen = new Set();
    const tidy = s => norm(s).replace(/(\d):(?=\d)/g, '$1.').replace(/["“”„()\[\]{}<>«»*_#~^|\\/]+/g, ' ').replace(/[;:]/g, ',').replace(/[^A-Za-z0-9 ,.'?!\-]/g, ' ').replace(/\s+/g, ' ').replace(/\s+([,.?!])/g, '$1').replace(/^[\s,.\-]+/, '').replace(/[\s,\-]+$/, '').trim();
    const push = s => { const en = tidy(s); if (!/[A-Za-z]/.test(en)) return; const k = keyOf(en); if (!k || seen.has(k)) return; seen.add(k); out.push({ en, zh: '' }); };
    String(text || '').replace(/\r\n?/g, '\n').split('\n').forEach(line => {
      // 一行里按句号、问号、感叹号断开；Mr. Mrs. Ms. Dr. 后面不算一句完，No.1、3.5 中间也不断
      const parts = []; let from = 0; const re = /[.!?…]+["”')\]]*\s+/g; let m;
      while ((m = re.exec(line))) { if (/(?:^|\s)(?:Mr|Mrs|Ms|Dr|St)\.\s+$/.test(line.slice(0, m.index + m[0].length))) continue; parts.push(line.slice(from, m.index + m[0].length)); from = m.index + m[0].length; }
      parts.push(line.slice(from));
      parts.forEach(p => {
        if (tidy(p).length <= MAXLEN) return push(p);
        let cur = ''; p.split(/(?<=[,;:])\s+/).forEach(c => { if (cur && tidy(cur + ' ' + c).length > MAXLEN) { push(cur); cur = c; } else cur = cur ? cur + ' ' + c : c; });
        tidy(cur).length <= MAXLEN ? push(cur) : (tidy(cur).match(/.{1,150}(?:\s|$)/g) || []).forEach(push);
      });
    });
    return out;
  }
  /* 英语句子页打开时来拿：每篇课文的句子在句库里单独成一组，名字是课文名，排到待学的最前面，学完到日子复习，和课本句子一样。
     st.my = { 'my-3': { name, ks: [句子的 key…] } }：这篇的哪些句子放进来过（家长在句库里删掉的，不会自己又回来）。
     课文删了、句子不要了：还没学的从待学里撤掉，学过的留着。arts 不是数组（那一份读不出来）就什么都不动。
     match(英文) 找课本里一样的句子（有录音）。返回 { queue, my, sents, seq, added, changed } */
  function syncMy(st, arts, match) {
    const my0 = st.my && typeof st.my === 'object' && !Array.isArray(st.my) ? st.my : {};
    if (!Array.isArray(arts)) return { queue: st.queue, my: my0, sents: st.sents, seq: st.seq, added: 0, changed: false };
    const before = JSON.stringify([st.queue, my0, st.sents]);
    let queue = st.queue.map(q => Object.assign({}, q)), seq = st.seq || 1; const my = {}, sents = {}, front = [];
    Object.keys(st.sents).forEach(id => { sents[id] = Object.assign({}, st.sents[id]); });
    const have = new Set(queue.map(q => keyOf(q.w))); Object.values(sents).forEach(w => have.add(keyOf(w.w)));
    const want = new Map(); arts.forEach(a => { if (a && a.lang === 'en' && /^my-\d+$/.test(a.id) && Array.isArray(a.sents)) want.set(a.id, a); });
    // 课文没了的：还没学的撤掉
    queue = queue.filter(q => !q.kw || want.has(q.kw));
    want.forEach((a, id) => {
      const title = String(a.title || ''), u = /^Unit \d+/i.test(title) ? '我的 ' + title : title, was = my0[id] && Array.isArray(my0[id].ks) ? my0[id].ks : [];
      const list = a.sents.filter(x => x && typeof x.en === 'string' && OK_CHARS.test(x.en) && /[A-Za-z]/.test(x.en) && x.en.length <= MAXLEN), zh = new Map(list.map(x => [keyOf(x.en), typeof x.zh === 'string' ? x.zh : '']));
      queue = queue.filter(q => q.kw !== id || zh.has(keyOf(q.w)));   // 这一句不要了
      queue.forEach(q => { if (q.kw === id) { q.u = u; if (!q.sid) q.m = zh.get(keyOf(q.w)); } });
      Object.values(sents).forEach(w => { if (w.kw === id && !w.sid && zh.get(keyOf(w.w))) w.m = zh.get(keyOf(w.w)); });
      const ks = was.filter(k => zh.has(k));
      list.forEach(x => {
        const k = keyOf(x.en); if (ks.includes(k)) return; ks.push(k);
        if (have.has(k)) return; have.add(k);
        const b = match ? match(x.en) : null;
        front.push(Object.assign({ id: 's' + (seq++), w: b ? b.w : x.en, m: b ? b.m : zh.get(k) }, b ? { sid: b.sid } : {}, { u, kw: id }));
      });
      my[id] = { name: title, ks };
    });
    queue = front.concat(queue);
    return { queue, my, sents, seq, added: front.length, changed: JSON.stringify([queue, my, sents]) !== before };
  }

  return { sections, allItems, audioFile, zhAudioFile, checkData, norm, bare, judge, namesIn, digitsIn, parseLines, NAMES, OK_CHARS, splitText, syncMy };
});
