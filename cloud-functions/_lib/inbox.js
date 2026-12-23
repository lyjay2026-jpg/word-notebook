/* 收集箱的后端。家里交照片、提意见（FAMILY_KEY），我看照片、改进度、回复、删除（ADMIN_KEY）。
   Blob 里放的东西：
     photos/{id}/{n}.jpg            照片
     items/{日期}/{id}.json         一条记录（照片都传齐了才写）
     quota/{日期}/photo/{id}/{n}    哪天传了哪张：数每天的限量，也用来找传到一半没交的照片
     quota/{日期}/item/{id}         哪天交了哪条
     meta/news.json、meta/clean.json  上次有新进度的时间、上次自动清理的日期
   Blob 没有「不存在才写」（SDK 注明 onlyIfNew 不起作用），所以不用计数器：
   先记一笔再数笔数，超了就撤掉，同时传也不会超。日期都按上海时间，用服务器的钟。 */
import { createHash, timingSafeEqual } from 'node:crypto';

export const MAX = { bytes: 1258291, body: 65536, text: 500, perItem: { photo: 9, idea: 3 }, photosDay: 40, itemsDay: 20, photos: 500, page: 50, log: 20 };   // bytes 是 1.2MB
export const KINDS = {
  photo: ['归纳纸', '语文课文', '单词、词语', '其他'],
  modules: ['背单词', '英语句子', '语文听写', '计算练习', '周长', '打字练习', '其他'],
  problems: ['没声音', '读得不对', '内容有错', '打不开', '想加东西', '其他']
};
export const STATUS = ['new', 'doing', 'done'];
const DAY = 864e5, KEEP_DONE = 30, KEEP_HALF = 7;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/, DATE = /^\d{4}-\d\d-\d\d$/;

export const dayOf = t => new Date(t + 8 * 36e5).toISOString().slice(0, 10);
class Stop extends Error { constructor(status, error, msg, more) { super(error); Object.assign(this, { status, out: { error, msg, ...more } }); } }
const J = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });
const bad = msg => new Stop(400, 'bad', msg || '内容不对');
const sha = s => createHash('sha256').update(String(s)).digest();
const str = (v, max) => { if (typeof v !== 'string' || v.length > max) throw bad('文字最多 ' + max + ' 个字'); return v; };
const cut = (v, max) => (typeof v === 'string' ? v.slice(0, max) : '');
async function each(list, f, n = 10) { const todo = [...list]; await Promise.all(Array.from({ length: n }, async () => { while (todo.length) await f(todo.shift()); })); }

const posting = new Map();   // 同一条同时交好几次，排着队来

export function makeInbox({ store, env = {}, now = Date.now, log = console.error, fetch: send = fetch }) {
  // 没填、太短、两个口令一样，都当没有：宁可谁都进不来
  function roleOf(req) {
    const got = sha(req.headers.get('X-Key') || ''), F = env.FAMILY_KEY || '', A = env.ADMIN_KEY || '';
    const f = timingSafeEqual(got, sha(F)), a = timingSafeEqual(got, sha(A));
    if (F === A) return '';
    return a && A.length >= 32 ? 'admin' : f && F.length >= 32 ? 'family' : '';
  }
  const wrap = allow => async req => {
    try {
      const who = roleOf(req), m = req.method, [need, run] = allow[m] || [];
      if (!who || (need && !need.includes(who))) return J(401, { error: 'key', msg: '口令不对' });
      if (!run) return J(405, { error: 'method', msg: '不能这样用' });
      return await run(req, new URL(req.url).searchParams, who, store());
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
  async function post(req, q, who, st) {
    const it = check(await json(req)), before = posting.get(it.id);
    const job = (async () => { await (before || Promise.resolve()).catch(() => {}); return save(st, it); })();
    posting.set(it.id, job);
    try { return await job; } finally { if (posting.get(it.id) === job) posting.delete(it.id); }
  }
  async function save(st, it) {
    if ((await find(st, it.id)).length) return J(200, { ok: true });   // 交过了：不写第二条，也不盖掉改过的进度
    const have = new Set(await keys(st, `photos/${it.id}/`)), missing = [];
    for (let n = 1; n <= it.n; n++) if (!have.has(`photos/${it.id}/${n}.jpg`)) missing.push(n);
    if (missing.length) throw new Stop(409, 'missing', '还有照片没传好', { missing });
    await take(st, 'item', it.id, MAX.itemsDay, `今天交了 ${MAX.itemsDay} 条了，明天再交`);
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

  async function list(req, q, who, st) {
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
    const show = ({ id, type, kind, module, n, note, status, reply, at, up, ...mine }) => ({ id, type, kind, module, n, note, status, reply, at, up, ...(who === 'admin' ? { info: mine.info, gone: mine.gone } : {}) });
    return J(200, { items: got.map(show), more: todo.length ? last : null, news: await news() });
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
    const photos = new Map(); for (const k of await keys(st, 'photos/')) { const id = k.split('/')[1]; photos.set(id, (photos.get(id) || []).concat(k)); }
    await each([...photos.keys()].filter(id => items.has(id)), async id => {
      const k = items.get(id), it = await read(st, k);
      if (!it || it.status !== 'done' || !it.doneAt || now() - it.doneAt < KEEP_DONE * DAY) return;
      for (const p of photos.get(id)) await st.delete(p);
      await st.setJSON(k, { ...it, gone: true });
    });
  }

  return {
    items: wrap({ GET: [['family', 'admin'], list], POST: [['family'], post], PATCH: [['admin'], patch], DELETE: [['admin'], remove] }),
    photo: wrap({ PUT: [['family'], putPhoto], GET: [['admin'], getPhoto] })
  };
}
