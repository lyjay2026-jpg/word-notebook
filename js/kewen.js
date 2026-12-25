/* 加课文时两个页面共用的画面：打字练习的「我的文章」（dazi.html）、收集箱的「加课文」（shouji.html）。
   注音、校对拼音只有这一份；纯逻辑在 js/dazi-core.js（要先加载）。
   页面要有：<div id="modal" hidden></div>，自己的 .btn、.card 样式，--ink、--bad 这些颜色；
   点击照 data-a 分发的，把 KEWEN.acts(...) 给的 pick、usePy 接进去。 */
(function (root) {
  'use strict';
  const DZ = root.DZ, $ = s => document.querySelector(s);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // 样式跟着这个文件走，两页一样
  const css = `
.proof{display:flex;flex-wrap:wrap;align-items:flex-end;row-gap:10px}
.proof .w{display:inline-flex;margin-right:9px}
.proof .nl{flex-basis:100%;height:0}
.proof .p{font-size:24px;line-height:36px;margin-right:9px;color:var(--muted);overflow-wrap:anywhere;min-width:0}
.zi{border:2px solid transparent;border-radius:9px;background:none;padding:1px 3px 3px;cursor:pointer;text-align:center;min-width:44px;font-family:inherit;color:inherit}
.zi i{display:block;font-style:normal;font-size:15px;line-height:20px;color:#3C5F8A}
.zi b{display:block;font-weight:500;font-size:25px;line-height:34px}
.zi.poly{background:#FFE58A}
.zi.none{background:var(--badbg);border-color:var(--bad)}
.zi:hover{border-color:var(--ink)}
.foot{position:sticky;bottom:0;padding:12px 0 calc(12px + env(safe-area-inset-bottom));background:linear-gradient(transparent,var(--paper) 30%);display:flex;gap:10px;justify-content:flex-end;flex-wrap:wrap}
#modal{position:fixed;inset:0;z-index:35;background:rgba(35,48,74,.45);display:grid;place-items:center;padding:16px}
.mbox{background:#fff;border:2px solid var(--ink);border-radius:18px;box-shadow:0 5px 0 var(--ink);padding:18px;width:100%;max-width:380px;display:flex;flex-direction:column;gap:14px}
.mbox .row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.mbox .row .btn{min-width:74px}
.mbox input{flex:1;min-width:0}
#dlg-msg{white-space:pre-line}`;
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));

  /* ---------- 注音 ---------- */
  // pinyin-pro 有 320 KB，要注音的时候才加载
  let lib = null;
  function loadLib() {
    return lib || (lib = new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = 'vendor/pinyin-pro.min.js?v=3.29.5';
      s.onload = () => (root.pinyinPro ? ok(root.pinyinPro) : no()); s.onerror = no; document.head.append(s);
    }).catch(e => { lib = null; throw e || new Error('没加载出来'); }));
  }
  const segment = s => (root.Intl && Intl.Segmenter ? Array.from(new Intl.Segmenter('zh', { granularity: 'word' }).segment(s), x => x.segment) : [...s]);
  // 给文字，返回分好词、注好音的 toks。工具没加载出来会 throw
  async function annotate(text) { const p = await loadLib(); return DZ.tokens(text, DZ.annotate(text, { pinyin: p.pinyin, segment })); }
  const WHY = '注音的工具没加载出来，检查一下网络再点一次';

  /* ---------- 校对拼音的画面 ----------
     W = { toks 分好词注好音的, dirty 改过没有 }。画的时候在 W.zi 里记下每个字是哪个词的第几个字 */
  function ziHtml(W, i) {
    const { t, k } = W.zi[i], c = [...t.w][k], py = t.py[k];
    return `<button class="zi${py === '?' ? ' none' : DZ.POLY.includes(c) ? ' poly' : ''}" data-a="pick" data-i="${i}"><i>${esc(py)}</i><b>${esc(c)}</b></button>`;
  }
  function proofHtml(W) {
    W.zi = [];
    const body = W.toks.map(t => {
      if (!t.py) return (t.w.replace(/\s/g, '') ? `<span class="p">${esc(t.w.replace(/\s/g, ''))}</span>` : '') + (t.w.includes('\n') ? '<span class="nl"></span>' : '');
      return '<span class="w">' + t.py.map((_, k) => { W.zi.push({ t, k }); return ziHtml(W, W.zi.length - 1); }).join('') + '</span>';
    }).join('');
    return `<div class="card"><p>标黄的字有好几种读音，请家长看一眼。读音不对，点那个字改。</p></div><div class="card proof">${body}</div><div class="foot"><button class="btn pri" data-a="proofSave">拼音没问题，保存</button></div>`;
  }
  function pickHtml(W, i, list) {
    const { t, k } = W.zi[i], c = [...t.w][k];
    return `<div class="mbox" role="dialog" aria-modal="true"><h3>「${esc(c)}」读什么？</h3><div class="row">${list.map(p => `<button class="btn${p === t.py[k] ? ' pri' : ''}" data-a="usePy" data-i="${i}" data-v="${esc(p)}">${esc(p)}</button>`).join('')}</div><div class="row" style="flex-wrap:nowrap"><input type="text" id="py" placeholder="自己输入，比如 zhong4" autocomplete="off" autocapitalize="off" spellcheck="false"><button class="btn" data-a="usePy" data-i="${i}">用这个</button></div></div>`;
  }
  const modal = () => $('#modal');
  const closeModal = () => { modal().hidden = true; modal().innerHTML = ''; };
  if (modal()) {
    modal().addEventListener('click', e => { if (e.target.id === 'modal') closeModal(); });
    modal().addEventListener('keydown', e => { if (e.key === 'Escape') closeModal(); else if (e.key === 'Enter' && e.target.id === 'py' && !e.isComposing) { e.preventDefault(); $('#modal [data-a="usePy"]:not([data-v])').click(); } });
  }
  /* 接到页面的点击表里。get() 给出现在正在校对的 W（没在校对就给 null） */
  function acts(get, toast) {
    return {
      async pick(el) {
        const W0 = get(); if (!W0 || !W0.toks) return;
        const i = +el.dataset.i, c = [...W0.zi[i].t.w][W0.zi[i].k]; let list = [];
        try { list = (await loadLib()).pinyin(c, { multiple: true, type: 'array' }).map(DZ.toPinyin).filter(Boolean); } catch (e) {}
        const W = get(); if (W !== W0 || !W.toks) return;
        const now = W.zi[i].t.py[W.zi[i].k]; if (now !== '?' && !list.includes(now)) list.unshift(now);
        modal().innerHTML = pickHtml(W, i, list); modal().hidden = false;
      },
      usePy(el) {
        const W = get(); if (!W || !W.toks) return;
        const i = +el.dataset.i, p = el.dataset.v || DZ.toPinyin($('#py').value);
        if (!p) return toast('这个读音不对，比如 zhong4、lü4');
        const { t, k } = W.zi[i]; t.py[k] = p; W.dirty = true; closeModal();
        $(`.zi[data-i="${i}"]`).outerHTML = ziHtml(W, i);
      }
    };
  }
  // 保存之前：还有没读音的字，就指给家长看，返回 ''；都好了返回拼音
  function pinyinOf(W, toast) {
    const bad = W.zi.findIndex(z => z.t.py[z.k] === '?');
    if (bad >= 0) { $(`.zi[data-i="${bad}"]`).scrollIntoView({ block: 'center' }); toast('红框的字还没有读音，点一下填上', 4000); return ''; }
    return DZ.pinyinOf(W.toks);
  }

  /* ---------- 删一篇课文之前要说清楚的话 ----------
     这一篇点出来的词、拆好的句子里，还有几个没学过（语文听写、英语句子下次打开时自己撤掉它们；这里只看，不改那两份） */
  function left(store, a) {
    const read = k => { try { const d = JSON.parse(store.getItem(k)); return d && typeof d === 'object' ? d : {}; } catch (e) { return {}; } };
    const obj = x => (x && typeof x === 'object' ? x : {});
    if (a.lang === 'zh') {
      const y = read('yuwen-tingxie-v1'), done = new Set((Array.isArray(y.groups) ? y.groups : []).flatMap(g => (g && Array.isArray(g.ws) ? g.ws : [])).concat(Object.keys(obj(y.err))));
      // 课本里本来就有、而且早就在排队的词（不是这篇课文排进去的）不算：删课文不会动它
      const other = new Set((Array.isArray(y.queue) ? y.queue : []).filter(q => q && q.l !== a.id && q.by !== a.id).map(q => q.w));
      return (Array.isArray(a.words) ? a.words : []).filter(x => !done.has(x[0]) && !other.has(x[0])).length;
    }
    const key = s => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, ''), done = new Set(Object.values(obj(read('juzi-v1').sents)).map(w => key(w && w.w)));
    return (Array.isArray(a.sents) ? a.sents : []).filter(x => x && !done.has(key(x.en))).length;
  }
  function delMsg(store, a) {
    const n = store ? left(store, a) : 0, more = !n ? '' : a.lang === 'zh' ? `、语文听写里还没学的 ${n} 个词` : `、英语句子里还没学的 ${n} 句`;
    return `删除「${a.title}」？\n会一起删掉：打字练习里的这一篇和它的成绩${more}。\n已经学过的记录不删。删了不能恢复。`;
  }

  root.KEWEN = { annotate, WHY, proofHtml, acts, pinyinOf, closeModal, loadLib, delMsg, left };
})(self);
