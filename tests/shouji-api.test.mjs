// 收集箱的后端（cloud-functions/）：node --test tests/shouji-api.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeBlob } from '../tools/fake-blob.mjs';
import { checkPrivate } from '../tools/check-live.mjs';
import { makeInbox, MAX, KINDS } from '../cloud-functions/_lib/inbox.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const FAMILY = 'f'.repeat(20) + randomUUID(), ADMIN = 'a'.repeat(20) + randomUUID();
const DAY = 864e5, T0 = Date.parse('2026-12-22T10:00:00+08:00');
const jpg = (n = 100, fill = 1) => { const b = new Uint8Array(n).fill(fill); b.set([0xff, 0xd8, 0xff]); return b; };

/* 家里交东西不用口令（key 给 null）。FAMILY 是以前发给家里的口令：现在带不带都一样，什么都不多给。
   ip：来访者的网络地址。不指定就每次换一个（免得撞上每小时 10 条的限制）；要测那条限制就把 X.ip 定住 */
function box(env = {}) {
  const store = fakeBlob(), sent = [], X = { t: T0, store, sent, logs: [], ip: null, seq: 0 };
  X.env = { FAMILY_KEY: FAMILY, ADMIN_KEY: ADMIN, ...env };
  X.api = makeInbox({ store: () => store, env: X.env, now: () => X.t, log: (...a) => X.logs.push(a.join(' ')), fetch: async (url, o) => { sent.push({ url: String(url), ...o }); if (X.netFail) throw new Error('没连上'); return new Response('ok'); } });
  X.call = async (key, method, path, body) => {
    const headers = key === null ? {} : { 'X-Key': key };
    const r = await (path.startsWith('photo') ? X.api.photo : X.api.items)(new Request('https://x.test/api/inbox' + (path.startsWith('photo') ? '/' + path : path), { method, headers, body: body === undefined ? undefined : body instanceof Uint8Array || typeof body === 'string' ? body : JSON.stringify(body) }), X.ip === null ? '10.0.0.' + (++X.seq) : X.ip);
    const buf = new Uint8Array(await r.arrayBuffer());
    let json = null; try { json = JSON.parse(new TextDecoder().decode(buf)); } catch { /* 照片 */ }
    return { s: r.status, h: r.headers, json, buf };
  };
  X.put = (id, n, body = jpg(), key = null) => X.call(key, 'PUT', `photo?id=${id}&n=${n}`, body);
  X.post = (o, key = null) => X.call(key, 'POST', '', o);
  X.list = async (key = ADMIN, q = '') => (await X.call(key, 'GET', q)).json;
  X.mine = async (ids, key = null) => (await X.call(key, 'GET', '?ids=' + [].concat(ids).join(','))).json;   // 这台设备凭编号取自己交的
  X.idea = (more = {}) => ({ id: randomUUID(), type: 'idea', module: KINDS.modules[0], kind: KINDS.problems[0], n: 0, note: '意见', ...more });
  X.give = async (n = 1, more = {}) => { const id = randomUUID(); for (let i = 1; i <= n; i++) assert.equal((await X.put(id, i)).s, 200); const r = await X.post({ id, type: 'photo', kind: '归纳纸', n, note: '', ...more }); assert.equal(r.s, 200, JSON.stringify(r.json)); return id; };
  return X;
}

test('没有管理口令：看全部、看新进度、看照片、改进度、回复、删除，每个都是 401，回答一模一样，也没有碰存储', async () => {
  const X = box(), id = randomUUID();
  const all = [['GET', `photo?id=${id}&n=1`], ['GET', ''], ['GET', '?news=1'], ['GET', '?before=2099-01-01'], ['GET', '?id=' + id], ['PATCH', '', { id, status: 'done' }], ['PATCH', '', { id, reply: 'x' }], ['DELETE', '?id=' + id], ['OPTIONS', ''], ['OPTIONS', 'photo'], ['PUT', '', {}], ['DELETE', 'photo']];
  const seen = new Set();
  for (const key of [null, '', 'wrong', FAMILY, ADMIN.slice(0, -1), ADMIN + 'x', ADMIN.toUpperCase(), ADMIN + ' x']) for (const [m, p, b] of all) {
    const r = await X.call(key, m, p, b);
    assert.equal(r.s, 401, `${m} ${p}`); seen.add(JSON.stringify(r.json));
    assert.equal(r.h.get('access-control-allow-origin'), null);
  }
  assert.equal(seen.size, 1, '不能说明是没有口令还是口令不对');
  assert.deepEqual(X.store.ops, []);
});

test('没有管理口令：真有东西的时候也一样，看不了照片、列不出全部、改不了、删不掉', async () => {
  const X = box(), id = await X.give(1, { note: '悄悄话' }), before = X.store.keys().join();
  for (const key of [null, FAMILY, 'wrong']) for (const [m, p, b] of [['GET', `photo?id=${id}&n=1`], ['GET', ''], ['GET', '?news=1'], ['PATCH', '', { id, status: 'done' }], ['PATCH', '', { id, reply: 'x' }], ['DELETE', '?id=' + id]]) {
    const r = await X.call(key, m, p, b);
    assert.equal(r.s, 401, m + ' ' + p); assert.doesNotMatch(JSON.stringify(r.json), /悄悄话/); assert.equal(r.buf.length < 200, true);
  }
  assert.equal(X.store.keys().join(), before);
  assert.equal((await X.mine(id)).items[0].status, 'new', '没被改掉');
});

test('交东西不用口令：照片、意见都交得上；带着以前的家庭口令来也一样', async () => {
  const X = box(), a = randomUUID(), b = randomUUID();
  assert.equal((await X.put(a, 1)).s, 200); assert.equal((await X.post({ id: a, type: 'photo', kind: '归纳纸', n: 1, note: '' })).s, 200);
  assert.equal((await X.put(b, 1, jpg(), FAMILY)).s, 200); assert.equal((await X.post(X.idea({ id: b, n: 1 }), FAMILY)).s, 200);
  assert.deepEqual((await X.list(ADMIN)).items.map(x => x.id).sort(), [a, b].sort());
});

test('交过的：只能凭编号取回自己那几条；别人的、不存在的编号拿不到，也看不出有没有', async () => {
  const X = box(), mine = await X.give(1, { note: '我的' }), other = await X.give(1, { note: '别人的' }), none = randomUUID();
  const r = await X.call(null, 'GET', '?ids=' + [mine, none].join(','));
  assert.equal(r.s, 200); assert.equal(r.h.get('cache-control'), 'no-store');
  assert.deepEqual(r.json.items.map(x => x.id), [mine]); assert.doesNotMatch(JSON.stringify(r.json), /别人的/);
  assert.deepEqual(Object.keys(r.json), ['items'], '不带全部列表才有的东西（更早的、最新进度的时间）');
  assert.deepEqual(Object.keys(r.json.items[0]).sort(), ['at', 'id', 'kind', 'module', 'n', 'note', 'reply', 'status', 'type', 'up']);
  assert.doesNotMatch(JSON.stringify(r.json), /photos\/|https?:/);
  assert.deepEqual(await X.mine(none), { items: [] });
  assert.deepEqual((await X.mine([mine, other])).items.map(x => x.id).sort(), [mine, other].sort(), '两个编号都知道才两条都拿得到');
});

test('交过的：编号不是 UUID、一个都没给、超过 100 个、想用通配符，都是 400，也不会列出别的', async () => {
  const X = box(), id = await X.give(1);
  for (const q of ['', ',', '*', 'all', id.slice(0, 8), id + ',*', id + ',../x', id.toUpperCase(), '%', encodeURIComponent('items/'), Array.from({ length: 101 }, () => randomUUID()).join(',')]) {
    const r = await X.call(null, 'GET', '?ids=' + q); assert.equal(r.s, 400, q.slice(0, 40)); assert.ok(!r.json.items);
  }
  assert.equal((await X.mine(Array.from({ length: 99 }, () => randomUUID()).concat(id))).items.length, 1, '100 个可以');
  // 带了 ids 就不看别的参数：想顺便要全部列表也不给
  assert.deepEqual(Object.keys((await X.call(null, 'GET', `?ids=${id}&before=2099-01-01&news=1`)).json), ['items']);
});

test('交过的：我回复、改了进度，这台设备凭编号看得到；我能多看到设备信息', async () => {
  const X = box(), id = randomUUID(); await X.post(X.idea({ id, info: { ver: 'abc', device: 'iPad', screen: '1×1', log: [] } }));
  X.t += 5000; assert.equal((await X.call(ADMIN, 'PATCH', '', { id, status: 'doing', reply: '在改了' })).s, 200);
  const it = (await X.mine(id)).items[0]; assert.equal(it.status, 'doing'); assert.equal(it.reply, '在改了'); assert.equal(it.up, X.t); assert.ok(it.up > it.at);
  assert.ok(!('info' in it)); assert.equal((await X.mine(id, ADMIN)).items[0].info.ver, 'abc');
});

test('编号：前端造的是 122 位随机数的 UUID，后端只认这种格式', async () => {
  const src = readFileSync(join(root, 'js/shouji-core.js'), 'utf8');
  assert.match(src, /getRandomValues|randomUUID/, '编号要用设备上的安全随机数'); assert.doesNotMatch(src, /Math\.random/);
  const X = box(); for (const id of ['1', 'abc', '2026-12-22', '00000000-0000-0000-0000-00000000000']) assert.equal((await X.post(X.idea({ id }))).s, 400, id);
});

test('口令：环境变量没填、太短、两个一样，都当没开门，不会放人进来', async () => {
  for (const env of [{ FAMILY_KEY: undefined, ADMIN_KEY: undefined }, { FAMILY_KEY: '', ADMIN_KEY: '' }, { FAMILY_KEY: 'short', ADMIN_KEY: 'short2' }, { FAMILY_KEY: ADMIN, ADMIN_KEY: ADMIN }]) {
    const X = box(env);
    for (const key of [null, '', 'undefined', 'short', 'short2', ADMIN]) assert.equal((await X.call(key, 'GET', '')).s, 401);
  }
});

test('口令：代码里用固定时间比较，口令不进日志', async () => {
  const src = readFileSync(join(root, 'cloud-functions/_lib/inbox.js'), 'utf8');
  assert.match(src, /timingSafeEqual/);
  const X = box(); X.store.fail = () => true;
  const r = await X.list(ADMIN); assert.equal(r.error, 'server');
  assert.ok(X.logs.length); assert.ok(!X.logs.join().includes(ADMIN)); assert.doesNotMatch(X.logs.join(), /secret\/path/);
  assert.match(src, /A !== env\.FAMILY_KEY/, '以前发出去的家庭口令不能当管理口令用');
});

test('照片：只收 JPEG，最多 1.2MB；空的、PNG、网页都不要', async () => {
  const X = box(), id = randomUUID();
  for (const b of [new Uint8Array(0), new Uint8Array([0xff, 0xd8]), new Uint8Array([0x89, 0x50, 0x4e, 0x47, 1, 2]), new TextEncoder().encode('<script>alert(1)</script>')]) assert.equal((await X.put(id, 1, b)).s, 415);
  assert.equal((await X.put(id, 1, jpg(MAX.bytes + 1))).s, 413);
  assert.deepEqual(X.store.keys(), [], '被拒绝的不能留下东西');
  assert.equal((await X.put(id, 1, jpg(MAX.bytes))).s, 200);
  assert.deepEqual(X.store.keys('photos/'), [`photos/${id}/1.jpg`]);
});

test('照片：id 里带 ../、不是 UUID、n 不在 1 到 9，都不收', async () => {
  const X = box(), id = randomUUID();
  for (const bad of ['../' + id, encodeURIComponent('../../items/x'), id + '/..', '', 'a', id.replace(/-/g, ''), id + '%00', id.toUpperCase()]) assert.equal((await X.put(bad, 1)).s, 400, bad);
  for (const n of ['0', '10', '-1', '1.5', '01', 'a', '', '1/../2', '%31%30']) assert.equal((await X.put(id, n)).s, 400, 'n=' + n);
  assert.equal((await X.call(ADMIN, 'GET', `photo?id=${encodeURIComponent('../' + id)}&n=1`)).s, 400);
  assert.equal((await X.call(ADMIN, 'DELETE', '?id=../items')).s, 400);
  assert.deepEqual(X.store.ops, []);
});

test('照片：同一张重传不另外算数，也不会换掉原来那张', async () => {
  const X = box(), id = randomUUID();
  await X.put(id, 1, jpg(50, 1)); const r = await X.put(id, 1, jpg(80, 2));
  assert.equal(r.s, 200); assert.equal(X.store.m.get(`photos/${id}/1.jpg`).length, 50);
  assert.equal(X.store.keys('quota/').length, 1);
});

test('限量：每天 40 张照片，第 41 张不收；过了上海时间零点又可以', async () => {
  const X = box(); X.t = Date.parse('2026-12-22T23:50:00+08:00');
  const ids = Array.from({ length: 5 }, () => randomUUID());
  for (let i = 0; i < 40; i++) assert.equal((await X.put(ids[i / 9 | 0], i % 9 + 1)).s, 200);
  const r = await X.put(randomUUID(), 1); assert.equal(r.s, 429); assert.match(r.json.msg, /今天/);
  assert.equal(X.store.keys('photos/').length, 40); assert.equal(X.store.keys('quota/').length, 40, '没收的不能占名额');
  X.t = Date.parse('2026-12-23T00:01:00+08:00');
  assert.equal((await X.put(randomUUID(), 1)).s, 200);
});

test('限量：同时传很多张也不会超过 40 张', async () => {
  const X = box();
  const rs = await Promise.all(Array.from({ length: 60 }, () => X.put(randomUUID(), 1)));
  assert.ok(rs.filter(r => r.s === 200).length <= 40); assert.ok(X.store.keys('photos/').length <= 40);
});

test('限量：每天 20 条，第 21 条不收，说得出「今天」；过了上海时间零点又可以', async () => {
  const X = box(); X.t = Date.parse('2026-12-22T20:00:00+08:00');
  for (let i = 0; i < 20; i++) assert.equal((await X.post(X.idea({ note: '意见' + i }))).s, 200);
  const r = await X.post(X.idea());
  assert.equal(r.s, 429); assert.equal(r.json.error, 'today'); assert.match(r.json.msg, /今天交了 20 条/); assert.equal(X.store.keys('items/').length, 20);
  assert.equal(X.store.keys('rate/').length, 20, '没交成的不占这一小时的名额');
  X.t = Date.parse('2026-12-23T00:01:00+08:00'); assert.equal((await X.post(X.idea())).s, 200);
});

test('限量：同一个网络地址每小时最多 10 条，第 11 条不收；别的地址照样能交；过一个小时又可以', async () => {
  const X = box(); X.ip = '203.0.113.7';
  for (let i = 0; i < 10; i++) { assert.equal((await X.post(X.idea())).s, 200, '第 ' + (i + 1) + ' 条'); X.t += 60e3; }
  const r = await X.post(X.idea());
  assert.equal(r.s, 429); assert.equal(r.json.error, 'hour'); assert.match(r.json.msg, /这一个小时交了 10 条了，过一会儿再交/);
  assert.equal(X.store.keys('items/').length, 10); assert.equal(X.store.keys('quota/').length, 10, '没收的不占今天的名额'); assert.equal(X.store.keys('rate/').length, 10);
  X.ip = '203.0.113.8'; assert.equal((await X.post(X.idea())).s, 200, '别的地址不受影响');
  X.ip = '203.0.113.7'; X.t += 49 * 60e3; assert.equal((await X.post(X.idea())).s, 429, '第一条才过去 59 分钟');
  X.t += 2 * 60e3; assert.equal((await X.post(X.idea())).s, 200, '第一条过去一个小时了');
  assert.ok(!X.store.keys().join().includes('203.0.113'), '存的是地址的哈希，不是地址本身');
});

test('限量：同一条重复交不多占名额；同时交很多条也不会超过 10 条；拿不到地址的都算在一起', async () => {
  const X = box(); X.ip = '198.51.100.1';
  const one = X.idea(); for (let i = 0; i < 15; i++) assert.equal((await X.post(one)).s, 200);
  assert.equal(X.store.keys('rate/').length, 1);
  const rs = await Promise.all(Array.from({ length: 30 }, () => X.post(X.idea())));
  assert.ok(rs.filter(r => r.s === 200).length <= 9); assert.ok(X.store.keys('items/').length <= 10); assert.ok(rs.every(r => r.s === 200 || r.s === 429));
  const Y = box(); Y.ip = '';
  for (let i = 0; i < 10; i++) assert.equal((await Y.post(Y.idea())).s, 200);
  Y.ip = undefined; assert.equal((await Y.post(Y.idea())).s, 429);
});

test('限量：照片不算在每小时 10 条里（一条最多 9 张），只算交上来的条数', async () => {
  const X = box(); X.ip = '198.51.100.2';
  for (let i = 0; i < 2; i++) await X.give(9);
  assert.equal(X.store.keys('rate/').length, 2); assert.equal(X.store.keys('photos/').length, 18);
});

test('自动清理：每小时限量记的账过了一天就清掉', async () => {
  const X = box(); X.ip = '198.51.100.3'; await X.post(X.idea()); assert.equal(X.store.keys('rate/').length, 1);
  X.t += 2 * DAY; X.ip = null; await X.list(ADMIN); assert.equal(X.store.keys('rate/').length, 0);
});

test('限量：照片总共 500 张，满了说「收集箱满了」', async () => {
  const X = box(); for (let i = 0; i < 500; i++) X.store.m.set(`photos/${randomUUID()}/1.jpg`, Buffer.from('x'));
  const r = await X.put(randomUUID(), 1); assert.equal(r.s, 507); assert.match(r.json.msg, /收集箱满了/);
  assert.equal(X.store.keys('photos/').length, 500); assert.equal(X.store.keys('quota/').length, 0);
});

test('提交：照片没传齐不写这一条，告诉页面缺哪几张；补齐了再交就行', async () => {
  const X = box(), id = randomUUID(), item = { id, type: 'photo', kind: '语文课文', n: 3, note: '第 5 课' };
  await X.put(id, 1); await X.put(id, 3);
  const r = await X.post(item); assert.equal(r.s, 409); assert.deepEqual(r.json.missing, [2]);
  assert.deepEqual(X.store.keys('items/'), []); assert.equal((await X.list()).items.length, 0); assert.deepEqual(X.store.keys('rate/'), [], '没交成的不占名额');
  await X.put(id, 2); assert.equal((await X.post(item)).s, 200);
  assert.deepEqual(X.store.keys('items/'), [`items/2026-12-22/${id}.json`]);
});

test('提交：同一个 id 连着交、同时交、第二天再交，都只有一条，也不会盖掉我改过的进度', async () => {
  const X = box(), id = randomUUID(), item = { id, type: 'photo', kind: '归纳纸', n: 1, note: '' };
  await X.put(id, 1);
  const rs = await Promise.all([X.post(item), X.post(item), X.post(item)]); assert.deepEqual(rs.map(r => r.s), [200, 200, 200]);
  await X.call(ADMIN, 'PATCH', '', { id, status: 'done', reply: '放好了' });
  X.t += DAY; assert.equal((await X.post(item)).s, 200);
  const L = (await X.list()).items; assert.equal(L.length, 1); assert.equal(L[0].status, 'done'); assert.equal(L[0].reply, '放好了');
  assert.equal(X.store.keys('items/').length, 1);
});

test('提交：两台机器正好隔着零点各写了一份，列表也只算一条', async () => {
  const X = box(), id = await X.give(1), v = X.store.m.get(`items/2026-12-22/${id}.json`);
  X.store.m.set(`items/2026-12-23/${id}.json`, v);
  assert.equal((await X.list()).items.length, 1);
  await X.call(ADMIN, 'DELETE', '?id=' + id); assert.deepEqual(X.store.keys('items/'), []);
});

test('提交：只收规定的种类、张数、字数；多出来的字段不存', async () => {
  const X = box(), id = randomUUID(); await X.put(id, 1);
  const ok = { id, type: 'photo', kind: '归纳纸', n: 1, note: '' }, m = KINDS.modules[0], idea = { id, type: 'idea', module: m, kind: KINDS.problems[0], n: 0, note: 'x' };
  for (const bad of [{ kind: '别的' }, { kind: '__proto__' }, { type: 'x' }, { n: 0 }, { n: 10 }, { n: '1' }, { n: 1.5 }, { note: '字'.repeat(501) }, { note: 5 }, { id: '../x' }, { id: null }]) assert.equal((await X.post({ ...ok, ...bad })).s, 400, JSON.stringify(bad).slice(0, 60));
  for (const bad of [{ module: 'constructor' }, { module: '__proto__' }, { kind: '乱写' }, { n: 4 }]) assert.equal((await X.post({ ...idea, ...bad })).s, 400, JSON.stringify(bad));
  for (const raw of ['', '不是 JSON', '[]', 'null', '1']) assert.equal((await X.post(raw)).s, 400, raw);
  assert.equal((await X.post(JSON.stringify({ ...ok, x: 'y'.repeat(70000) }))).s, 413);
  assert.deepEqual(X.store.keys('items/'), []);
  assert.equal((await X.post({ ...ok, note: '字'.repeat(500), status: 'done', reply: '假的', at: 1, extra: 1 })).s, 200);
  const it = (await X.list(ADMIN)).items[0]; assert.equal(it.status, 'new'); assert.equal(it.reply, ''); assert.equal(it.at, T0); assert.ok(!('extra' in it));
});

test('提意见：附上的版本、设备、声音日志只有我看得到；日志最多 20 条，每条有长度上限', async () => {
  const X = box(), m = KINDS.modules[0];
  const r = await X.post({ id: randomUUID(), type: 'idea', module: m, kind: KINDS.problems[0], n: 0, note: '没声音了', info: { ver: 'abc', device: 'iPad', screen: '1180×820', log: Array.from({ length: 30 }, (_, i) => 'L' + i + 'x'.repeat(900)), evil: 1 } });
  assert.equal(r.s, 200);
  const mine = (await X.list(ADMIN)).items[0], home = (await X.mine(mine.id)).items[0];
  assert.deepEqual(Object.keys(mine.info).sort(), ['device', 'log', 'screen', 'ver']);
  assert.equal(mine.info.log.length, 20); assert.ok(mine.info.log[19].startsWith('L29')); assert.ok(mine.info.log.every(x => x.length <= 300));
  assert.ok(!('info' in home));
});

test('列表：我看到的也没有照片的内容和地址；不许缓存', async () => {
  const X = box(); await X.give(2, { note: '第 9 单元' });
  const r = await X.call(ADMIN, 'GET', ''); assert.equal(r.h.get('cache-control'), 'no-store');
  assert.deepEqual(Object.keys(r.json.items[0]).sort(), ['at', 'gone', 'id', 'info', 'kind', 'module', 'n', 'note', 'reply', 'status', 'type', 'up'].filter(k => k in r.json.items[0]));
  assert.doesNotMatch(JSON.stringify(r.json), /photos\/|https?:/);
});

test('列表：新的在前；很多条时一页一页拿，不漏不重', async () => {
  const X = box(), ids = [];
  for (let d = 0; d < 8; d++) { for (let i = 0; i < 12; i++) { ids.push(await X.give(0, { type: 'idea', module: KINDS.modules[0], kind: KINDS.problems[0] })); X.t += 1000; } X.t = T0 + (d + 1) * DAY; }
  const got = []; let q = '', pages = 0;
  for (;;) { const r = await X.list(ADMIN, q); got.push(...r.items); pages++; if (!r.more) break; q = '?before=' + r.more; }
  assert.ok(pages > 1); assert.deepEqual(got.map(x => x.id), ids.reverse());
  assert.equal((await X.call(ADMIN, 'GET', '?before=../x')).s, 400);
});

test('列表：有一条存坏了，别的照样看得到', async () => {
  const X = box(); await X.give(1); X.store.m.set(`items/2026-12-22/${randomUUID()}.json`, Buffer.from('{坏的'));
  assert.equal((await X.list()).items.length, 1);
});

test('看照片：我能拿到原来那张，是图片类型，不许缓存；没有就是 404', async () => {
  const X = box(), id = randomUUID(); await X.put(id, 1, jpg(300, 7));
  const r = await X.call(ADMIN, 'GET', `photo?id=${id}&n=1`);
  assert.equal(r.s, 200); assert.equal(r.h.get('content-type'), 'image/jpeg'); assert.equal(r.h.get('cache-control'), 'no-store'); assert.deepEqual(r.buf, jpg(300, 7));
  assert.equal((await X.call(ADMIN, 'GET', `photo?id=${id}&n=2`)).s, 404);
});

test('改进度、回复：只改给了的那一项；乱写的不收；交的那台设备知道有新的', async () => {
  const X = box(), id = await X.give(1); assert.equal((await X.list(ADMIN, '?news=1')).news, 0);
  X.t += 5000; assert.equal((await X.call(ADMIN, 'PATCH', '', { id, status: 'doing' })).s, 200);
  assert.equal((await X.list(ADMIN, '?news=1')).news, X.t); assert.equal((await X.mine(id)).items[0].up, X.t);
  X.t += 5000; await X.call(ADMIN, 'PATCH', '', { id, reply: '<img src=x onerror=alert(1)>' });
  const it = (await X.mine(id)).items[0]; assert.equal(it.status, 'doing'); assert.equal(it.reply, '<img src=x onerror=alert(1)>'); assert.equal(it.up, X.t);
  for (const bad of [{ status: 'x' }, { reply: '字'.repeat(501) }, { reply: 1 }, {}]) assert.equal((await X.call(ADMIN, 'PATCH', '', { id, ...bad })).s, 400, JSON.stringify(bad).slice(0, 40));
  assert.equal((await X.call(ADMIN, 'PATCH', '', { id: randomUUID(), status: 'done' })).s, 404);
});

test('删除：这一条和它的照片都没了，别的还在', async () => {
  const X = box(), a = await X.give(2), b = await X.give(1);
  assert.equal((await X.call(ADMIN, 'DELETE', '?id=' + a)).s, 200);
  assert.deepEqual(X.store.keys('photos/'), [`photos/${b}/1.jpg`]); assert.deepEqual((await X.list()).items.map(x => x.id), [b]);
});

test('自动清理：做完满 30 天清照片、留文字；没交成的满 7 天清掉；没做完的一直留着', async () => {
  const X = box(), done = await X.give(2, { note: '留着' }), open = await X.give(1), half = randomUUID(), fresh = randomUUID();
  await X.put(half, 1); await X.call(ADMIN, 'PATCH', '', { id: done, status: 'done' });
  X.t = T0 + 6 * DAY; await X.put(fresh, 1); await X.list(ADMIN); assert.equal(X.store.keys(`photos/${half}/`).length, 1, '还没满 7 天');
  X.t = T0 + 7 * DAY; await X.list(ADMIN); assert.equal(X.store.keys(`photos/${half}/`).length, 0); assert.equal(X.store.keys(`photos/${fresh}/`).length, 1);
  X.t = T0 + 29 * DAY; await X.list(ADMIN); assert.equal(X.store.keys(`photos/${done}/`).length, 2, '还没满 30 天');
  X.t = T0 + 30 * DAY; await X.list(ADMIN); assert.equal(X.store.keys(`photos/${done}/`).length, 0); assert.equal(X.store.keys(`photos/${open}/`).length, 1);
  const it = (await X.list(ADMIN)).items.find(x => x.id === done); assert.equal(it.note, '留着'); assert.equal(it.gone, true);
});

test('自动清理：又改回「在做了」的不清；清理出错也不影响看列表', async () => {
  const X = box(), id = await X.give(1); await X.call(ADMIN, 'PATCH', '', { id, status: 'done' }); await X.call(ADMIN, 'PATCH', '', { id, status: 'doing' });
  X.t = T0 + 40 * DAY; await X.list(ADMIN); assert.equal(X.store.keys('photos/').length, 1);
  await X.call(ADMIN, 'PATCH', '', { id, status: 'done' }); X.t += 31 * DAY; X.store.fail = op => op === 'delete';
  assert.equal((await X.list(ADMIN)).items.length, 1);
});

test('提醒：有 NOTIFY_URL 就请求一次，只写「收到 3 张归纳纸」；重复交不再提醒', async () => {
  const X = box({ NOTIFY_URL: 'https://notify.test/abc' }), id = await X.give(3, { note: '秘密说明' });
  await X.post({ id, type: 'photo', kind: '归纳纸', n: 3, note: '秘密说明' });
  assert.equal(X.sent.length, 1); assert.equal(X.sent[0].body, '收到 3 张归纳纸'); assert.ok(!JSON.stringify(X.sent).includes('秘密'));
  const Y = box({ NOTIFY_URL: 'https://notify.test/k/{msg}' }); await Y.give(1); assert.equal(Y.sent[0].url, 'https://notify.test/k/' + encodeURIComponent('收到 1 张归纳纸'));
  const Z = box(); await Z.give(1); assert.equal(Z.sent.length, 0);
});

test('提醒：发不出去、地址写错，都不影响提交', async () => {
  const X = box({ NOTIFY_URL: 'https://notify.test/' }); X.netFail = true; await X.give(1); assert.equal((await X.list()).items.length, 1);
  await box({ NOTIFY_URL: '不是网址' }).give(1);
});

test('出错时只说一句话，不带路径和细节；方法不对是 405', async () => {
  const X = box(); X.store.fail = () => true;
  const r = await X.call(ADMIN, 'GET', ''); assert.equal(r.s, 500); assert.doesNotMatch(JSON.stringify(r.json), /secret|Error|at /);
  const m = await X.call(null, 'GET', '?ids=' + randomUUID()); assert.equal(m.s, 500); assert.doesNotMatch(JSON.stringify(m.json), /secret|Error|at /);
  assert.equal((await box().call(ADMIN, 'PUT', '', {})).s, 405); assert.equal((await box().call(ADMIN, 'DELETE', 'photo')).s, 405);
});

test('放进 cloud-functions 的 SDK 和 npm 上锁定的版本一字不差', () => {
  const h = f => createHash('sha256').update(readFileSync(join(root, f))).digest('hex');
  assert.equal(h('cloud-functions/_lib/pages-blob.cjs'), h('node_modules/@edgeone/pages-blob/dist/index.js'), '升级 SDK 以后要重新拷一份：npm run build:blob');
  for (const f of ['cloud-functions/api/inbox/index.js', 'cloud-functions/api/inbox/photo.js']) assert.ok(existsSync(join(root, f)), f);
});

test('上线核对：源码打得开、没口令也能看全部、允许别的网站访问、乱交的没挡住，都要报出来', async () => {
  // 一个对的网站：源码 404；要口令的 401；乱交的 400、415；不存在的编号拿到空的
  const good = async (url, o) => {
    if (!/api\/inbox(\/photo)?(\?|$)/.test(url)) return new Response(null, { status: 404 });
    if (/\?ids=/.test(url) && o.method === 'GET') return new Response('{"items":[]}');
    if (o.method === 'POST') return new Response('{}', { status: 400 });
    if (o.method === 'PUT' && /photo/.test(url)) return new Response('{}', { status: 415 });
    return new Response(null, { status: 401 });
  };
  const ok = await checkPrivate('https://x.test', good); assert.deepEqual(ok.bad, []); assert.ok(ok.n > 20);
  const leak = async (url, o) => (/package\.json$/.test(url) ? new Response('{}') : o.method === 'PATCH' ? new Response('{}') : o.method === 'GET' && /news/.test(url) ? new Response(null, { status: 401, headers: { 'Access-Control-Allow-Origin': '*' } }) : good(url, o));
  const r = await checkPrivate('https://x.test/', leak); assert.equal(r.ok, false); assert.equal(r.bad.length, 2 + 2 + 2);
  // 没口令就列出了全部、看得了照片
  const open = async (url, o) => (o.method === 'GET' && /api\/inbox(\?before.*)?$/.test(url) ? new Response('{"items":[{}]}') : o.method === 'GET' && /api\/inbox\/photo\?/.test(url) ? new Response('x') : good(url, o));
  assert.equal((await checkPrivate('https://x.test', open)).bad.length, 3 * 2);
  // 后端没在（静态网站把什么都当 404）、编号查出了别的东西、乱交的也收
  assert.ok((await checkPrivate('https://x.test', async () => new Response(null, { status: 404 }))).bad.length >= 9);
  assert.equal((await checkPrivate('https://x.test', async (url, o) => (/\?ids=/.test(url) ? new Response('{"items":[{"id":"x"}]}') : good(url, o)))).bad.length, 1);
  assert.equal((await checkPrivate('https://x.test', async (url, o) => (o.method === 'POST' ? new Response('{"ok":true}') : good(url, o)))).bad.length, 1);
  assert.ok((await checkPrivate('https://x.test', async () => { throw new Error('x'); })).bad.length > 0, '没连上不能当成通过');
});
