/* 收集箱（shouji.html、shouji-admin.html）和首页小红点共用的东西，不碰页面。
   - 家里人不用口令。这台设备交过哪几条，只记编号（猜不到的随机串），凭编号取回进度和回复；不进首页的备份
   - 管理页的口令：从链接的 #k= 里拿出来存进这台设备，马上从地址栏去掉；不进首页的备份
   - 要交的照片：先整份存进 IndexedDB，全部交好才删；断了下次接着传，传好的不重传 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.SHOUJI = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const KEY = { family: 'shouji-key-v1', admin: 'shouji-admin-key-v1' }, SEEN = 'shouji-seen-v1', MINE = 'shouji-mine-v1';   // family：以前发给家里的口令，现在不用了，存着的也不删
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, TOP = 100;   // 最多记 100 条，和后端一次能问的一样多
  const LONG = 2200, QUALITY = .82, BIG = 1200000;   // 长边、画质、每张最多多少字节（服务器收到 1.2MB，这里留一点余地）
  const okKey = k => /^[A-Za-z0-9_-]{32,200}$/.test(k || '');

  /* ---------- 口令 ---------- */
  const get = (store, k) => { try { return store.getItem(k) || ''; } catch (e) { return ''; } };
  const put = (store, k, v) => { try { store.setItem(k, v); return store.getItem(k) === v; } catch (e) { return false; } };
  // 从地址栏拿口令：不管对不对，先把 # 后面的去掉，免得留在地址栏、历史记录和截图里
  function keyFromUrl(loc, history, store, who) {
    const m = /[#&]k=([^&]*)/.exec(loc.hash || ''); if (!m) return get(store, KEY[who]);
    history.replaceState(null, '', loc.pathname + loc.search);
    let k = ''; try { k = decodeURIComponent(m[1]); } catch (e) {}
    if (okKey(k)) put(store, KEY[who], k);
    return okKey(k) ? k : get(store, KEY[who]);
  }
  // 粘贴口令的地方：整个链接贴进来也认得
  function keyFromText(text, store, who) {
    const t = String(text || '').trim(), m = /[#&]k=([A-Za-z0-9_-]+)/.exec(t), k = m ? m[1] : t;
    // 试用时两个链接一起粘贴：各存各的，贴一次两个页面都能用
    const f = /\/shouji\.html#k=([\w-]+)/.exec(t), a = /\/shouji-admin\.html#k=([\w-]+)/.exec(t);
    if (f && a && okKey(f[1]) && okKey(a[1])) { put(store, KEY.family, f[1]); put(store, KEY.admin, a[1]); return (who === 'admin' ? a : f)[1]; }
    if (!okKey(k)) return ''; put(store, KEY[who], k); return k;
  }
  // 家里以前收到的链接带着 #k=口令：现在用不着了，照样能打开，只把它从地址栏去掉
  function dropKey(loc, history) { if (!/[#&]k=/.test(loc.hash || '')) return false; history.replaceState(null, '', loc.pathname + loc.search); return true; }

  /* ---------- 旧网址 ---------- */
  // 旧网址（GitHub Pages）只放得了网页，没有收集箱的后台，交什么都交不上去：给出新网址上的收集箱。别的网址给 ''
  const LIVE = 'https://sandyisthebest.cn/shouji.html';
  function moved(loc) { return /\.github\.io$/i.test(loc.hostname || '') ? LIVE : ''; }
  // 从旧网址点过来的链接带着 #idea（提意见）或 #photo（拍照发过来）：说出要打开哪一页，再从地址栏去掉
  function landing(loc, history) { const m = /^#(idea|photo)$/.exec(loc.hash || ''); if (!m) return ''; history.replaceState(null, '', loc.pathname + loc.search); return m[1]; }

  /* ---------- 这台设备交过的 ---------- */
  function mine(store) { let a = []; try { a = JSON.parse(get(store, MINE)); } catch (e) {} return (Array.isArray(a) ? a : []).filter(x => typeof x === 'string' && UUID.test(x)).slice(-TOP); }
  // 点「交上去」的时候就记：就算回答没收到，下次也找得到这一条
  function remember(store, id) { if (!UUID.test(id || '')) return false; return put(store, MINE, JSON.stringify(mine(store).filter(x => x !== id).concat(id).slice(-TOP))); }

  /* ---------- 和服务器说话 ---------- */
  // 出错都变成 { code, msg }：off 没连上；其他照服务器说的
  function makeApi(env) {
    const base = 'api/inbox', wait = env.wait || 90000;
    async function call(method, path, body, type) {
      const c = new AbortController(), t = setTimeout(() => c.abort(), wait);
      let r, o = null;
      try {
        const k = env.key ? env.key() : '';   // 只有管理页带口令
        r = await env.fetch(base + path, { method, headers: { ...(k ? { 'X-Key': k } : {}), ...(type ? { 'Content-Type': type } : {}) }, body, cache: 'no-store', signal: c.signal });
        if (r.ok && /^image\//.test(r.headers.get('content-type') || '')) return await r.blob();
        o = await r.json().catch(() => null);
      } catch (e) { throw { code: 'off', msg: '网断了，等一会儿再试' }; } finally { clearTimeout(t); }
      if (r.ok && o) return o;
      throw { code: (o && o.error) || 'server', msg: (o && o.msg) || '网站那边出了点问题，等一会儿再试', missing: o && o.missing };
    }
    const J = 'application/json';
    return {
      photo: (id, n, buf) => call('PUT', `/photo?id=${id}&n=${n}`, buf, 'image/jpeg'),
      look: (id, n) => call('GET', `/photo?id=${id}&n=${n}`),
      post: item => call('POST', '', JSON.stringify(item), J),
      list: before => call('GET', before ? '?before=' + before : ''),
      mine: ids => (ids.length ? call('GET', '?ids=' + ids.join(',')) : Promise.resolve({ items: [] })),   // 凭编号拿自己交的那几条
      news: () => call('GET', '?news=1').then(o => +o.news || 0),
      patch: o => call('PATCH', '', JSON.stringify(o), J),
      remove: id => call('DELETE', '?id=' + id)
    };
  }

  /* ---------- 没交上去的，存在这台设备上 ---------- */
  // 一份 = { id, at, item, photos: [{ buf, ok }] }。照片存成 ArrayBuffer：老的 Safari 存 Blob 会丢
  function makeBox(idb) {
    let db = null;
    const open = () => db || (db = new Promise((ok, no) => {
      const q = idb.open('shouji', 1);
      q.onupgradeneeded = () => q.result.createObjectStore('box', { keyPath: 'id' });
      q.onsuccess = () => { q.result.onclose = () => { db = null; }; ok(q.result); }; q.onerror = () => { db = null; no(q.error); };
    }));
    // 等整个事务落了盘才算存好
    const run = async (mode, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction('box', mode), q = f(t.objectStore('box')); t.oncomplete = () => ok(q.result); t.onabort = t.onerror = () => no(t.error); }); };
    return {
      put: x => run('readwrite', s => s.put(x)), del: id => run('readwrite', s => s.delete(id)),
      all: async () => (await run('readonly', s => s.getAll())).sort((a, b) => a.at - b.at)
    };
  }

  /* ---------- 交上去 ---------- */
  // 一张一张传，传好一张就记下来；都好了再交这一条；最后才从设备上删掉
  async function send(x, { api, box, step }) {
    for (let round = 0; ; round++) {
      for (let i = 0; i < x.photos.length; i++) {
        if (x.photos[i].ok) continue;
        step && step(i + 1, x.photos.length);
        await api.photo(x.id, i + 1, x.photos[i].buf);
        x.photos[i].ok = true; await box.put(x);
      }
      try { await api.post(x.item); break; } catch (e) {
        // 放了好几天才接着交，服务器上没交成的照片可能清掉了：缺哪张补哪张
        if (e.code !== 'missing' || round >= 2 || !Array.isArray(e.missing)) throw e;
        e.missing.forEach(n => { if (x.photos[n - 1]) x.photos[n - 1].ok = false; });
        await box.put(x);
      }
    }
    await box.del(x.id);
  }

  /* ---------- 照片缩小 ---------- */
  function fit(w, h) { const k = Math.min(1, LONG / Math.max(w, h)); return [Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k))]; }
  // draw(质量, 缩放) 给出一个 Blob。先降画质，画质低到看不清了就再缩小
  async function squeeze(draw) {
    for (const [q, k] of [[QUALITY, 1], [.7, 1], [.58, 1], [.58, .8], [.5, .65], [.45, .5]]) { const b = await draw(q, k); if (b && b.size <= BIG) return b; }
    return null;
  }

  /* ---------- 杂 ---------- */
  const uuid = c => { if (c.randomUUID) return c.randomUUID(); const b = c.getRandomValues(new Uint8Array(16)); b[6] = b[6] & 15 | 64; b[8] = b[8] & 63 | 128; const h = Array.from(b, x => (x + 256).toString(16).slice(1)).join(''); return [h.slice(0, 8), h.slice(8, 12), h.slice(12, 16), h.slice(16, 20), h.slice(20)].join('-'); };
  const dayOf = t => new Date(t + 8 * 36e5).toISOString().slice(0, 10);   // 上海的日期：我在伦敦下载，文件名也和家里交的那天一样
  const fileName = (it, n) => `${dayOf(it.at)}_${it.kind}_${n}.jpg`;
  // 这几条里最新的进度或回复是什么时候（刚交上去的不算）
  const newsOf = items => (items || []).reduce((m, it) => (it && it.up > it.at && it.up > m ? it.up : m), 0);
  // 首页小红点：这台设备交过东西、连得上、上次打开收集箱以后有新进度或新回复，才亮
  async function hasNews(store, fetch) {
    const ids = mine(store); if (!ids.length) return false;
    try { return newsOf((await makeApi({ fetch, wait: 15000 }).mine(ids)).items) > seenAt(store); } catch (e) { return false; }
  }
  const seenAt = store => +get(store, SEEN) || 0;
  const seen = (store, t) => { if (t > seenAt(store)) put(store, SEEN, String(t)); };

  // 进度怎么说：意见是「改好了」，内容是「已经放进去了」
  const say = (type, status) => ({ new: '交上去了', doing: '在做了', done: type === 'idea' ? '改好了' : '已经放进去了' }[status] || '');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const p2 = n => String(n).padStart(2, '0');
  // js/voice.js 记的声音日志，拿最后 20 条，一条一行（不加载 voice.js：它一点屏幕就会去开声音）
  function sounds(store) {
    let a = []; try { a = JSON.parse(get(store, 'sound-log-v1')); } catch (e) {}
    return (Array.isArray(a) ? a : []).slice(-20).map(x => { const d = new Date(+(x && x.t) || 0); return x && [`${d.getMonth() + 1}/${d.getDate()} ${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`, x.p, x.w, x.k, x.ok ? '有声' : '没声', (+x.ms || 0) + ' 毫秒', x.c && '通道 ' + x.c, x.err].filter(Boolean).join(' · ').slice(0, 300); }).filter(Boolean);
  }

  return { say, esc, sounds, seenAt, KEY, SEEN, MINE, LONG, QUALITY, BIG, okKey, keyFromUrl, keyFromText, dropKey, moved, landing, mine, remember, newsOf, makeApi, makeBox, send, fit, squeeze, uuid, dayOf, fileName, hasNews, seen };
});
