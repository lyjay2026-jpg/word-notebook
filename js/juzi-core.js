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

  return { sections, allItems, audioFile, zhAudioFile, checkData, norm, bare, judge, namesIn, digitsIn, parseLines, NAMES };
});
