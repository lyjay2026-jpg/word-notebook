/* 收集箱的后端。家里交照片、提意见不用口令，交过的只能凭那一条的编号（猜不到的随机串）取回进度和回复；
   看全部、看照片、改进度、回复、删除都要 ADMIN_KEY。
   Blob 里放的东西：
     photos/{id}/{n}.jpg            照片
     items/{日期}/{id}.json         一条记录（照片都传齐了才写）
     quota/{日期}/photo/{id}/{n}    哪天传了哪张：数每天的限量，也用来找传到一半没交的照片
     quota/{日期}/item/{id}         哪天交了哪条
     rate/{网络地址的哈希}/{时刻}-{id}  这个网络地址什么时候交了哪条：数每小时的限量（不存地址本身）
     meta/news.json、meta/clean.json  上次有新进度的时间、上次自动清理的日期
   Blob 没有「不存在才写」（SDK 注明 onlyIfNew 不起作用），所以不用计数器：
   先记一笔再数笔数，超了就撤掉，同时传也不会超。日期都按上海时间，用服务器的钟。 */
import { createHash, timingSafeEqual } from 'node:crypto';
import { PLACES } from './places.js';

export const MAX = { bytes: 1258291, body: 65536, text: 500, perItem: { photo: 9, idea: 3 }, photosDay: 40, itemsDay: 20, ipHour: 10, ids: 100, photos: 500, page: 50, log: 20 };   // bytes 是 1.2MB
export const KINDS = {
  photo: ['归纳纸', '语文课文', '单词、词语', '其他'],
  modules: PLACES,   // 「哪个地方」：名单在 js/modules.js，npm run stamp 生成 places.js，这里不另写
  problems: ['没声音', '读得不对', '内容有错', '打不开', '想加东西', '其他']
};
export const STATUS = ['new', 'doing', 'done'];
const DAY = 864e5, HOUR = 36e5, KEEP_DONE = 30, KEEP_HALF = 7;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, DATE = /^\d{4}-\d\d-\d\d$/;

export const dayOf = t => new Date(t + 8 * 36e5).toISOString().slice(0, 10);
class Stop extends Error { constructor(status, error, msg, more) { super(error); Object.assign(this, { status, out: { error, msg, ...more } }); } }
const J = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const bad = msg => new Stop(400, 'bad', msg || '内容不对');
const NOKEY = () => J(401, { error: 'key', msg: '口令不对' });
const sha = s => createHash('sha256').update(String(s)).digest();
const str = (v, max) => { if (typeof v !== 'string' || v.length > max) throw bad('文字最多 ' + max + ' 个字'); return v; };
const cut = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
async function each(list, f, n = 10) { const todo = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (todo.length) await f(todo.shift()); })); }

const posting = new Map();   // 同一条同时交好几次，排着队来

export function makeInbox({ store, env = {}, now = Date.now, log = console.error, fetch: send = fetch }) {
  // 只认 ADMIN_KEY。没填、太短，或者和以前发给家里的口令一样，都当没有：宁可我自己也进不来
  function isAdmin(req) {
    const A = env.ADMIN_KEY || '', a = timingSafeEqual(sha(req.headers.get('X-Key') || ''), sha(A));
    return a && A.length >= 32 && A !== env.FAMILY_KEY;
  }
  // allow[方法] = [要不要 ADMIN_KEY, 做什么]。ip：来访者的网络地址，平台给的（EdgeOne 的 context.clientIp）
  const wrap = allow => async (req, ip) => {
    try {
      const who = isAdmin(req) ? 'admin' : '', [admin, run] = allow[req.method] || [];
      if (!run) return who ? J(405, { error: 'method', msg: '不能这样用' }) : NOKEY();
      if (admin && !who) return NOKEY();
      return await run(req, new URL(req.url).searchParams, who, store(), String(ip || ''));
    } catch (e) {
      if (e instanceof Stop) return J(e.status, e.out);
      if (e && e.code === 'QUOTA_EXCEEDED') return J(507, { error: 'full', msg: '收集箱满了' });
      log('inbox', req.method, (e && (e.code || e.name)) || 'Error');   // 只记代号：原话里可能有路径
      return J(500, { error: 'server', msg: '网站那边出了点问题，等一会儿再试' });
    }
  };
  const idOf = v => { if (typeof v !== 'string' || !UUID.test(v)) throw bad(); return v; };
  const nOf = v => { if (!/^[1-9]$/.test(v || '')) throw bad(); return +v; };
  const keys = async (st, prefix) => (await st.list({ prefix })).blobs.map(b => b.key);
  const idIn = k => k.split('/').pop().slice(0, -5);
  const find = async (st, id) => (await keys(st, 'items/')).filter(k => idIn(k) === id).sort();
  async function json(req) {
    if (+req.headers.get('content-length') > MAX.body) throw new Stop(413, 'big', '内容太多了');
    const t = await req.text(); if (t.length > MAX.body) throw new Stop(413, 'big', '内容太多了');
    let o; try { o = JSON.parse(t); } catch { throw bad(); }
    if (!o || typeof o !== 'object' || Array.isArray(o)) throw bad();
    return o;
  }
  // 先记一笔再数。超了把自己这笔撤掉
  async function take(st, kind, key, max, msg) {
    const p = `quota/${dayOf(now())}/${kind}/`;
    await st.set(p + key, '1');
    if ((await keys(st, p)).length <= max) return;
    await st.delete(p + key); throw new Stop(429, 'today', msg);
  }

  // 同一个网络地址一小时里最多交 MAX.ipHour 条。也是先记一笔再数；拿不到地址的都算在一起
  async function takeIp(st, ip, id) {
    const t = now(), p = `rate/${sha(ip).toString('hex').slice(0, 24)}/`, key = p + String(t).padStart(15, '0') + '-' + id;
    await st.set(key, '1');
    const mine = await keys(st, p), fresh = mine.filter(k => +k.slice(p.length, p.length + 15) > t - HOUR);
    await each(mine.filter(k => !fresh.includes(k)), k => st.delete(k));
    if (fresh.length <= MAX.ipHour) return key;
    await st.delete(key); throw new Stop(429, 'hour', `这一个小时交了 ${MAX.ipHour} 条了，过一会儿再交`);
  }

  async function putPhoto(req, q, who, st) {
    const id = idOf(q.get('id')), n = nOf(q.get('n')), key = `photos/${id}/${n}.jpg`, big = () => new Stop(413, 'big', '照片太大了');
    if (+req.headers.get('content-length') > MAX.bytes) throw big();
    const b = await req.arrayBuffer(), h = new Uint8Array(b, 0, Math.min(3, b.byteLength));
    if (b.byteLength > MAX.bytes) throw big();
    if (h[0] !== 0xff || h[1] !== 0xd8 || h[2] !== 0xff) throw new Stop(415, 'type', '只能传照片');
    const all = await keys(st, 'photos/');
    if (all.includes(key)) return J(200, { ok: true });   // 传过了：重试时不另外算数，也不换掉
    if (all.length >= MAX.photos) throw new Stop(507, 'full', '收集箱满了');
    await take(st, 'photo', `${id}/${n}`, MAX.photosDay, `今天的 ${MAX.photosDay} 张照片用完了，明天再传`);
    await st.set(key, b);
    return J(200, { ok: true });
  }
  async function getPhoto(req, q, who, st) {
    const b = await st.get(`photos/${idOf(q.get('id'))}/${nOf(q.get('n'))}.jpg`, { type: 'arrayBuffer' });
    if (!b) throw new Stop(404, 'none', '没有这张照片');
    return new Response(b, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'no-store' } });
  }

  function check(o) {
    const it = { id: idOf(o.id), type: o.type, kind: o.kind, module: '', n: o.n, note: str(o.note, MAX.text).trim() };
    if (it.type !== 'photo' && it.type !== 'idea') throw bad();
    if (!(it.type === 'photo' ? KINDS.photo : KINDS.problems).includes(it.kind)) throw bad();
    if (!Number.isInteger(it.n) || it.n < (it.type === 'photo' ? 1 : 0) || it.n > MAX.perItem[it.type]) throw bad();
    if (it.type === 'idea') {
      if (!KINDS.modules.includes(o.module)) throw bad();
      it.module = o.module;
      const i = o.info && typeof o.info === 'object' ? o.info : {};
      it.info = { ver: cut(i.ver, 40), device: cut(i.device, 300), screen: cut(i.screen, 40), log: (Array.isArray(i.log) ? i.log : []).slice(-MAX.log).map(x => cut(x, 300)) };
    }
    return it;
  }
  async function post(req, q, who, st, ip) {
    const it = check(await json(req)), before = posting.get(it.id);
    const job = (async () => { await (before || Promise.resolve()).catch(() => {}); return save(st, it, ip); })();
    posting.set(it.id, job);
    try { return await job; } finally { if (posting.get(it.id) === job) posting.delete(it.id); }
  }
  async function save(st, it, ip) {
    if ((await find(st, it.id)).length) return J(200, { ok: true });   // 交过了：不写第二条，也不盖掉改过的进度
    const have = new Set(await keys(st, `photos/${it.id}/`)), missing = [];
    for (let n = 1; n <= it.n; n++) if (!have.has(`photos/${it.id}/${n}.jpg`)) missing.push(n);
    if (missing.length) throw new Stop(409, 'missing', '还有照片没传好', { missing });
    const mark = await takeIp(st, ip, it.id);
    try { await take(st, 'item', it.id, MAX.itemsDay, `今天交了 ${MAX.itemsDay} 条了，明天再交`); } catch (e) { await st.delete(mark); throw e; }   // 没交成的不占这一小时的名额
    const t = now();
    await st.setJSON(`items/${dayOf(t)}/${it.id}.json`, { ...it, status: 'new', reply: '', at: t, up: t });
    await notify(it.type === 'photo' ? `收到 ${it.n} 张${it.kind}` : '收到 1 条意见');
    return J(200, { ok: true });
  }
  // 提醒我：NOTIFY_URL 里写了 {msg} 就把话放进网址，没写就当正文发过去。发不出去不要紧
  async function notify(msg) {
    const url = env.NOTIFY_URL; if (!url) return;
    try {
      const o = { redirect: 'error', signal: AbortSignal.timeout(3000) };
      await (url.includes('{msg}') ? send(url.replace('{msg}', encodeURIComponent(msg)), o) : send(url, { ...o, method: 'POST', headers: { 'Content-Type': 'text/plain; charset=utf-8' }, body: msg }));
    } catch (e) { log('inbox notify', (e && e.name) || 'Error'); }
  }

  const show = who => ({ id, type, kind, module, n, note, status, reply, at, up, ...mine }) => ({ id, type, kind, module, n, note, status, reply, at, up, ...(who === 'admin' ? { info: mine.info, gone: mine.gone } : {}) });
  /* 看列表。没有 ADMIN_KEY 只能带着编号来（?ids=a,b,c），拿回这几条自己交的；编号不对的就是没有，不说为什么。
     全部列表、?news 只有 ADMIN_KEY 能看 */
  async function list(req, q, who, st) {
    if (q.has('ids')) {
      const ids = q.get('ids').split(',').filter(Boolean); if (!ids.length || ids.length > MAX.ids) throw bad(); ids.forEach(idOf);
      const want = new Set(ids), seen = new Set(), got = [];
      await clean(st).catch(e => log('inbox clean', (e && (e.code || e.name)) || 'Error'));
      await each((await keys(st, 'items/')).sort().filter(k => { const id = idIn(k); if (!want.has(id) || seen.has(id)) return false; seen.add(id); return true; }), async k => { const it = await read(st, k); if (it) got.push(it); });
      return J(200, { items: got.sort((a, b) => b.at - a.at).map(show(who)) });
    }
    if (!who) return NOKEY();
    const news = async () => ((await st.get('meta/news.json', { type: 'json' })) || {}).at || 0;
    if (q.has('news')) return J(200, { news: await news() });
    const before = q.get('before'); if (before !== null && !DATE.test(before)) throw bad();
    await clean(st).catch(e => log('inbox clean', (e && (e.code || e.name)) || 'Error'));
    // 新的日期在前。一次至少拿够一页，同一天的不拆开；同一个 id 只算最早那份
    const seen = new Set(), days = new Map();
    for (const k of (await keys(st, 'items/')).sort()) { const d = k.split('/')[1], id = idIn(k); if (seen.has(id)) continue; seen.add(id); days.set(d, (days.get(d) || []).concat(k)); }
    const todo = [...days.keys()].filter(d => before === null || d < before).sort().reverse(), pick = []; let last = null;
    while (todo.length && pick.length < MAX.page) { last = todo.shift(); pick.push(...days.get(last)); }
    const got = [];
    await each(pick, async k => { const it = await read(st, k); if (it) got.push(it); });
    got.sort((a, b) => b.at - a.at);
    return J(200, { items: got.map(show(who)), more: todo.length ? last : null, news: await news() });
  }
  const read = async (st, k) => { try { const it = await st.get(k, { type: 'json' }); return it && it.id === idIn(k) ? it : null; } catch (e) { if (e instanceof SyntaxError) return null; throw e; } };

  async function patch(req, q, who, st) {
    const o = await json(req), id = idOf(o.id), set = {};
    if (o.status !== undefined) { if (!STATUS.includes(o.status)) throw bad(); set.status = o.status; }
    if (o.reply !== undefined) set.reply = str(o.reply, MAX.text).trim();
    if (!Object.keys(set).length) throw bad();
    const [k] = await find(st, id), it = k && await read(st, k);
    if (!it) throw new Stop(404, 'none', '没有这一条');
    const t = now(), done = (set.status || it.status) === 'done';
    await st.setJSON(k, { ...it, ...set, up: t, doneAt: done ? (it.status === 'done' && it.doneAt) || t : 0 });
    await st.setJSON('meta/news.json', { at: t });
    return J(200, { ok: true });
  }
  async function remove(req, q, who, st) {
    const id = idOf(q.get('id'));
    await each(await keys(st, `photos/${id}/`), k => st.delete(k));   // 先删照片：中间断了，这一条还在，可以再删一次
    await each(await find(st, id), k => st.delete(k));
    return J(200, { ok: true });
  }

  // 每天第一次看列表时顺手清理：没交成的照片满 7 天、做完的照片满 30 天
  async function clean(st) {
    const today = dayOf(now());
    const was = await st.get('meta/clean.json', { type: 'json' });
    if (was && was.day === today) return;
    await st.setJSON('meta/clean.json', { day: today });
    const items = new Map(); for (const k of await keys(st, 'items/')) items.set(idIn(k), k);
    const old = dayOf(now() - KEEP_HALF * DAY);
    await each((await keys(st, 'quota/')).filter(k => k.split('/')[1] <= old), async k => {
      const [, , kind, id, n] = k.split('/');
      if (kind === 'photo' && !items.has(id) && !(await find(st, id)).length) await st.delete(`photos/${id}/${n}.jpg`);
      await st.delete(k);
    });
    await each((await keys(st, 'rate/')).filter(k => +k.split('/')[2].slice(0, 15) < now() - DAY), k => st.delete(k));
    const photos = new Map(); for (const k of await keys(st, 'photos/')) { const id = k.split('/')[1]; photos.set(id, (photos.get(id) || []).concat(k)); }
    await each([...photos.keys()].filter(id => items.has(id)), async id => {
      const k = items.get(id), it = await read(st, k);
      if (!it || it.status !== 'done' || !it.doneAt || now() - it.doneAt < KEEP_DONE * DAY) return;
      for (const p of photos.get(id)) await st.delete(p);
      await st.setJSON(k, { ...it, gone: true });
    });
  }

  return {
    items: wrap({ GET: [false, list], POST: [false, post], PATCH: [true, patch], DELETE: [true, remove] }),
    photo: wrap({ PUT: [false, putPhoto], GET: [true, getPhoto] })
  };
}
