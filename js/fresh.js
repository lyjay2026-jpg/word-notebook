/* 网站更新以后，家里人什么都不用管：
   - 页面里的每个 js 都带着版本号（?v=…，npm run stamp 盖上去），新页面一定配新文件，不会新旧混着用；
   - 打开网页时、离开 5 分钟以上再回来时，悄悄问一句线上是不是换了新的，换了就自己刷新一次。
   正在写、开着小窗、打了字还没存，都不刷新，等下次回来再说。断网、网慢就当没问过。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  const doc = root.document, meta = doc.querySelector('meta[name="ver"]');
  const F = api.makeFresh({
    ver: meta ? meta.content : '', now: () => Date.now(),
    get: () => root.fetch(root.location.pathname, { cache: 'no-cache' }).then(r => (r.ok ? r.text() : '')),
    busy: () => doc.body.classList.contains('in-ses') || Array.from(doc.querySelectorAll('#dlg, #modal')).some(e => !e.hidden)
      || Array.from(doc.querySelectorAll('textarea, input[type="text"]')).some(e => e.value !== e.defaultValue),
    tried: v => { try { if (v === undefined) return root.sessionStorage.getItem('fresh'); root.sessionStorage.setItem('fresh', v); return root.sessionStorage.getItem('fresh'); } catch (e) { return null; } },
    reload: () => root.location.reload()
  });
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', F.check); else F.check();
  doc.addEventListener('visibilitychange', () => { if (doc.hidden) F.away(); else F.back(); });
  root.addEventListener('pageshow', e => { if (e.persisted) F.check(); });
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const AWAY = 3e5, LATE = 15e3;   // 离开多久再回来才问；问了多久没回就算了（人可能已经开始用了）
  const verOf = html => (/<meta name="ver" content="([^"]+)">/.exec(html || '') || [])[1] || '';
  function makeFresh(env) {
    let left = 0;
    function check() {
      if (!env.ver) return Promise.resolve(false);
      const t = env.now();
      return Promise.resolve().then(env.get).then(html => {
        const v = verOf(html);
        if (!v || v === env.ver || env.now() - t > LATE || env.busy()) return false;
        // 同一个新版本只刷新一次；记不住刷没刷过（无痕模式）就不刷，免得一直转圈
        if (env.tried() === v || env.tried(v) !== v) return false;
        env.reload(); return true;
      }).catch(() => false);
    }
    return { check, away() { left = env.now(); }, back() { const gone = left ? env.now() - left : 0; left = 0; return gone >= AWAY ? check() : Promise.resolve(false); } };
  }
  return { makeFresh, verOf, AWAY, LATE };
});
