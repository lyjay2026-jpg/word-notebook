/* 背单词「怎么出题」（听英文 / 听中文 / 看中文）：和页面无关的纯逻辑。index.html、tools/ 和 tests/ 共用这一份。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.ASK = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const lc = w => String(w == null ? '' : w).replace(/[’‘`]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

  /* ---------- 录音文件名：「ask ... for help」→ w-ask-for-help.m4a ---------- */
  const slug = w => lc(w).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const file = w => 'w-' + slug(w) + '.m4a';

  /* ---------- 中文怎么念 ----------
     data/english-3a-ask.json 里专门写了的照写的念；没写的用原来的意思：去掉括号，按「；」取前两段，用逗号连起来。
     意思里要是混着这个英文词，去掉，免得露出答案 */
  function fromMeaning(m, w) {
    let t = String(m == null ? '' : m).replace(/（[^（）]*）|\([^()]*\)/g, '');
    if (w) { const e = lc(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); if (e) t = t.replace(new RegExp('(^|[^a-z])' + e + '(?![a-z])', 'gi'), '$1'); }
    return t.split(/[；;]/).map(s => s.trim()).filter(Boolean).slice(0, 2).join('，');
  }
  // {w, m} → { say, tip }；没有中文的 say 是空的
  function prompt(data, x) {
    const own = data && data.words && Object.prototype.hasOwnProperty.call(data.words, lc(x.w)) ? data.words[lc(x.w)] : null;
    return own ? { say: own.say, tip: own.tip || '' } : { say: fromMeaning(x.m, x.w), tip: '' };
  }

  /* ---------- 意思一样的另一个词 ----------
     「听中文 / 看中文」时，中文对得上、英文写成了另一个词（要 study 写了 learn），不算错，提示再写一次。
     意思按「；，、」分成一段一段，去掉括号、省略号，有一段一样就算一样。typed：孩子写的；list：认得的词 [{ w, m, say }] */
  const bare = w => lc(w).replace(/\.{2,}|…/g, ' ').replace(/[?!.,;:]/g, '').replace(/\s+/g, ' ').trim();
  const segs = (...ts) => new Set(ts.flatMap(t => String(t || '').replace(/（[^（）]*）|\([^()]*\)/g, '').split(/[；;，,、]/)).map(x => x.replace(/[…。？！?!.\s]/g, '')).filter(Boolean));
  function twin(it, typed, list) {
    const k = bare(typed); if (!k || k === bare(it.w)) return null;
    const mine = segs(it.m, it.say);
    for (const x of list) if (bare(x.w) === k) { const same = [...segs(x.say, x.m)].find(g => mine.has(g)); if (same) return { w: x.w, m: same }; }
    return null;
  }
  // 「learn 也是学习，这次要写 s 开头的那个」。开头一样的用提示分（加 ing、一个、2 个词），没有提示就说几个字母
  function twinSay(it, t) {
    const a = bare(it.w)[0], b = bare(t.w)[0], tip = it.tip || '';
    const which = /开头/.test(tip) ? ' ' + tip + '的那个' : a !== b ? ' ' + String(it.w).trim()[0] + ' 开头的那个' : tip ? '「' + tip + '」的那个' : ' ' + bare(it.w).replace(/[^a-z0-9]/g, '').length + ' 个字母的那个';
    return t.w + ' 也是' + t.m + '，这次要写' + which;
  }

  /* ---------- 录音清单（audio-en/manifest.json，格式见 docs/audio.md）：网址带内容哈希，换了录音网址就变 ---------- */
  function readManifest(o) {
    if (!o || o.v !== 1) return null;
    const part = p => new Map(Object.entries(p && typeof p === 'object' ? p : {}).filter(([, x]) => x && /^[a-z0-9-]+\.m4a$/.test(x.file) && /^[0-9a-f]{8}$/.test(x.hash)));
    return { en: part(o.en), zh: part(o.zh) };
  }
  const recUrl = (man, w, zh) => { const x = man && man[zh ? 'zh' : 'en'].get(lc(w)); return x ? (zh ? 'audio-zh/' : 'audio-en/') + x.file + '?v=' + x.hash : ''; };

  return { lc, slug, file, fromMeaning, prompt, bare, segs, twin, twinSay, readManifest, recUrl };
});
