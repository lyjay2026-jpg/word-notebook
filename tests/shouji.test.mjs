// 收集箱页面的公共部分（js/shouji-core.js）：node --test tests/shouji.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { randomBytes, randomUUID, webcrypto } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fakeBlob } from '../tools/fake-blob.mjs';
import { makeInbox, MAX } from '../cloud-functions/_lib/inbox.js';
import { main, NAMES, newKey, mySite, SITE } from '../tools/inbox-keys.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), S = createRequire(import.meta.url)('../js/shouji-core.js');
const mem = (o = {}) => ({ o, getItem: k => (k in o ? o[k] : null), setItem: (k, v) => { o[k] = String(v); } });
const K = newKey(), A = newKey();
const jpg = n => new Uint8Array([0xff, 0xd8, 0xff, n]).buffer;

// 真的后端 + 假的存储。cut(方法, 第几次) 返回 'before' 是没传到，'after' 是传到了但回答没收到。
// 家里交东西不带口令；K 是以前发给家里的口令（现在用不着了），A 是管理口令
function world() {
  const store = fakeBlob(), W = { store, t: Date.parse('2026-12-22T10:00:00+08:00'), calls: [], cut: () => '', disk: new Map(), ip: '10.1.1.1', keys: [] };
  const back = makeInbox({ store: () => store, env: { FAMILY_KEY: K, ADMIN_KEY: A }, now: () => W.t, log() {} });
  W.fetch = async (url, o) => {
    W.calls.push(o.method + ' ' + url); const c = W.cut(o.method, W.calls.filter(x => x.startsWith(o.method)).length);
    if (c === 'before') throw new TypeError('Load failed');
    W.keys.push(new Headers(o.headers).get('X-Key'));
    const r = await (url.includes('/photo') ? back.photo : back.items)(new Request('https://x.test/' + url, o), W.ip);
    if (c === 'after') throw new TypeError('Load failed');
    return r;
  };
  W.api = S.makeApi({ fetch: W.fetch });
  W.box = { put: async x => { W.disk.set(x.id, structuredClone(x)); }, del: async id => { W.disk.delete(id); }, all: async () => [...W.disk.values()].map(x => structuredClone(x)) };
  W.draft = async n => { const id = randomUUID(), x = { id, at: W.t, item: { id, type: 'photo', kind: '归纳纸', n, note: '' }, photos: Array.from({ length: n }, (_, i) => ({ buf: jpg(i + 1), ok: false })) }; await W.box.put(x); return x; };
  return W;
}

test('口令：从链接里存进设备，地址栏马上去掉；链接坏了也去掉，不盖掉原来存的', () => {
  const st = mem(), H = { urls: [], replaceState(a, b, u) { this.urls.push(u); } };
  assert.equal(S.keyFromUrl({ hash: '#k=' + K, pathname: '/shouji.html', search: '' }, H, st, 'family'), K);
  assert.deepEqual(H.urls, ['/shouji.html']); assert.equal(st.o[S.KEY.family], K);
  assert.equal(S.keyFromUrl({ hash: '#k=坏%', pathname: '/shouji.html', search: '?a=1' }, H, st, 'family'), K); assert.equal(H.urls[1], '/shouji.html?a=1');
  assert.equal(S.keyFromUrl({ hash: '', pathname: '/x', search: '' }, H, st, 'family'), K); assert.equal(H.urls.length, 2);
  assert.equal(S.keyFromUrl({ hash: '', pathname: '/x', search: '' }, H, st, 'admin'), '', '两个口令分开存');
});

test('口令：粘贴口令或者整个链接都认；太短、乱写的不认', () => {
  const st = mem();
  assert.equal(S.keyFromText('  ' + K + '\n', st, 'family'), K); assert.equal(S.keyFromText('https://sandyisthebest.cn/shouji.html#k=' + K, st, 'family'), K);
  for (const t of ['', 'abc', '<img src=x onerror=alert(1)>', K.slice(0, 20)]) assert.equal(S.keyFromText(t, mem(), 'family'), '');
  // 试用：两个链接一起粘贴，在哪个页面贴都行，各存各的
  const A = K.slice(0, -3) + 'adm', two = `https://word-notebook-a1.edgeone.dev/shouji.html#k=${K} https://word-notebook-a1.edgeone.dev/shouji-admin.html#k=${A}`;
  for (const [who, k] of [['family', K], ['admin', A]]) { const s = mem(); assert.equal(S.keyFromText(two, s, who), k); assert.equal(s.getItem(S.KEY.family), K); assert.equal(s.getItem(S.KEY.admin), A); }
  const one = mem(); S.keyFromText('https://sandyisthebest.cn/shouji.html#k=' + K, one, 'family'); assert.ok(!one.getItem(S.KEY.admin), '家里的链接只存家里的口令');
});

test('以前家里发的链接（带 #k=口令）：照样打开，地址栏里的口令去掉，不存进设备；别的 # 不动', () => {
  const H = { urls: [], replaceState(a, b, u) { this.urls.push(u); } };
  assert.equal(S.dropKey({ hash: '#k=' + K, pathname: '/shouji.html', search: '' }, H), true); assert.deepEqual(H.urls, ['/shouji.html']);
  assert.equal(S.dropKey({ hash: '#a=1&k=坏%', pathname: '/shouji.html', search: '?x=1' }, H), true); assert.equal(H.urls[1], '/shouji.html?x=1');
  for (const hash of ['', '#', '#my-3', '#kk=1', '#back']) assert.equal(S.dropKey({ hash, pathname: '/shouji.html', search: '' }, H), false, hash);
  assert.equal(H.urls.length, 2);
  const page = readFileSync(join(root, 'shouji.html'), 'utf8');
  assert.match(page, /C\.dropKey\(location, history\)/); assert.doesNotMatch(page, /keyFromUrl|keyFromText|KEY\.family|shouji-key-v1|X-Key|口令不对|链接打开一次/, '收集箱页面不再用口令');
  assert.match(page, /makeApi\(\{ fetch: \(u, o\) => fetch\(u, o\) \}\)/, '交东西不带口令');
});

test('旧网址（github.io）只有网页、没有后台：给出新网址上的收集箱；新网址、试用地址、本机都不用搬', () => {
  assert.equal(S.moved({ hostname: 'lyjay2026-jpg.github.io' }), 'https://sandyisthebest.cn/shouji.html');
  assert.equal(S.moved({ hostname: 'LYJAY2026-JPG.GITHUB.IO' }), 'https://sandyisthebest.cn/shouji.html');
  for (const hostname of ['sandyisthebest.cn', 'www.sandyisthebest.cn', 'word-notebook-20kinqq5.edgeone.dev', '127.0.0.1', 'localhost', 'github.io.sandyisthebest.cn', 'notgithub.io', '', undefined]) assert.equal(S.moved({ hostname }), '', String(hostname));
});

test('从旧网址点过来的链接（#idea、#photo）：说出要打开哪一页，再从地址栏去掉；别的 # 不动', () => {
  const H = { urls: [], replaceState(a, b, u) { this.urls.push(u); } };
  assert.equal(S.landing({ hash: '#idea', pathname: '/shouji.html', search: '' }, H), 'idea'); assert.deepEqual(H.urls, ['/shouji.html']);
  assert.equal(S.landing({ hash: '#photo', pathname: '/shouji.html', search: '?x=1' }, H), 'photo'); assert.equal(H.urls[1], '/shouji.html?x=1');
  for (const hash of ['', '#', '#ideas', '#my-3', '#k=idea', '#idea&x', '#IDEA']) assert.equal(S.landing({ hash, pathname: '/shouji.html', search: '' }, H), '', hash);
  assert.equal(H.urls.length, 2);
});

test('这台设备交过的：只记编号，最多 100 个，重复的不多记；存坏了、乱写的都当没有', () => {
  const st = mem(), ids = Array.from({ length: 105 }, () => randomUUID());
  assert.deepEqual(S.mine(st), []); assert.deepEqual(S.mine(null), []);
  assert.equal(S.remember(st, ids[0]), true); S.remember(st, ids[0]); S.remember(st, ids[1]); assert.deepEqual(S.mine(st), [ids[0], ids[1]]);
  S.remember(st, ids[0]); assert.deepEqual(S.mine(st), [ids[1], ids[0]], '又交了一次的排到后面');
  for (const bad of ['', null, undefined, 'abc', '../x', ids[2] + 'x', ids[2].toUpperCase(), '<img src=x onerror=alert(1)>']) assert.equal(S.remember(st, bad), false, String(bad));
  assert.deepEqual(S.mine(st), [ids[1], ids[0]]);
  ids.forEach(id => S.remember(st, id)); assert.equal(S.mine(st).length, 100); assert.deepEqual(S.mine(st), ids.slice(5), '只留最近的 100 个');
  for (const bad of ['', '{', '{}', 'null', '"x"', '[1,null,{"a":1},"<b>","../x"]']) assert.deepEqual(S.mine(mem({ [S.MINE]: bad })), [], bad);
  assert.equal(S.MINE, 'shouji-mine-v1'); assert.equal(S.remember(null, ids[0]), false, '存不了也不出错');
});

test('交过的：不带口令，只用这台设备记的编号去取；一条都没交过就不去问', async () => {
  const W = world(), a = await W.draft(1), b = await W.draft(2), st = mem(), other = mem();
  assert.deepEqual(await W.api.mine(S.mine(st)), { items: [] }); assert.equal(W.calls.length, 0);
  await S.send(a, { ...W }); S.remember(st, a.id); await S.send(b, { ...W }); S.remember(other, b.id);
  assert.deepEqual((await W.api.mine(S.mine(st))).items.map(x => x.id), [a.id], '这台设备只看到自己交的');
  assert.deepEqual((await W.api.mine(S.mine(other))).items.map(x => x.id), [b.id]);
  assert.ok(W.keys.every(k => k === null), '一次都没带口令');
  assert.ok(W.calls.filter(c => c.startsWith('GET')).every(c => /^GET api\/inbox\?ids=[0-9a-f-]{36}$/.test(c)), W.calls.join());
  await assert.rejects(W.api.list(), e => e.code === 'key', '没有管理口令拿不到全部');
});

test('口令：不在首页导出的备份里，代码仓库里也没有', () => {
  const html = readFileSync(join(root, 'index.html'), 'utf8'), out = html.slice(html.indexOf('exportData()'), html.indexOf('importData()'));
  assert.ok(out.length > 50); assert.doesNotMatch(out, /shouji/i);
});

test('口令生成：够长、每次不一样；只存钥匙串、只复制，屏幕上一个字都不显示；用完清掉剪贴板', async () => {
  assert.ok(newKey().length >= 32); assert.notEqual(newKey(), newKey()); assert.ok(S.okKey(newKey()));
  const box = {}, vault = { get: n => box[n] || '', set(n, k) { box[n] = k; } }; let said, copied, clip;
  const go = async (what, fresh, site) => { said = ''; copied = []; clip = ''; await main({ what, fresh, site, vault, copy(v) { copied.push(v); clip = v; }, wipe(ks) { if (ks.some(k => clip.includes(k))) clip = ''; }, async wait() {}, say(t) { said += t + '\n'; } }); for (const k of Object.values(box)) assert.ok(!said.includes(k), '口令显示出来了'); assert.equal(clip, ''); };
  await go('links'); assert.deepEqual(copied, []); assert.match(said, /先运行 npm run inbox:keys/); assert.deepEqual(box, {});
  await go('keys'); const one = { ...box }; assert.deepEqual(copied, [`FAMILY_KEY=${one.FAMILY_KEY}\nADMIN_KEY=${one.ADMIN_KEY}`]); assert.notEqual(one.FAMILY_KEY, one.ADMIN_KEY); for (const w of ['环境变量', 'FAMILY_KEY', 'ADMIN_KEY']) assert.ok(said.includes(w), w);
  await go('keys'); assert.deepEqual(box, one, '再运行一次还是原来的，不会和控制台里的对不上');
  await go('links'); assert.deepEqual(copied, [SITE + 'shouji.html#k=' + one.FAMILY_KEY, SITE + 'shouji-admin.html#k=' + one.ADMIN_KEY]);
  const P = mySite('https://word-notebook-abc123.edgeone.dev');
  await go('links', false, P); assert.deepEqual(copied, [`${P}shouji.html#k=${one.FAMILY_KEY} ${P}shouji-admin.html#k=${one.ADMIN_KEY}`], '一次复制两个，只用粘贴一回'); assert.match(said, /只给自己用，不要发给家里/); assert.doesNotMatch(said, /粘贴发给家里/);
  await go('links', false, SITE); assert.deepEqual(copied, [`${SITE}shouji.html#k=${one.FAMILY_KEY} ${SITE}shouji-admin.html#k=${one.ADMIN_KEY}`], '正式网址也能一次复制两个，给自己的设备用');
  await go('keys', true); assert.ok(NAMES.every(n => box[n] && box[n] !== one[n]), '两个都换了');
});

test('两个链接一起复制：只认这个项目自己的网址，口令不会带到别的网站', () => {
  for (const u of ['https://word-notebook-abc123.edgeone.dev', 'https://word-notebook-abc123.edgeone.dev/']) assert.equal(mySite(u), 'https://word-notebook-abc123.edgeone.dev/');
  for (const u of ['https://sandyisthebest.cn', SITE]) assert.equal(mySite(u), SITE);
  for (const u of ['', 'http://sandyisthebest.cn/', 'https://sandyisthebest.cn.evil.com/', 'http://word-notebook-abc123.edgeone.dev', 'https://word-notebook-abc123.edgeone.dev.evil.com', 'https://evil.com/word-notebook-a.edgeone.dev', 'https://word-notebook-a@evil.com', 'https://other-abc.edgeone.dev/']) assert.equal(mySite(u), '', u);
});

test('接着传：传到第 3 张断网，再打开从第 3 张接着，最后只有一条、一张不少，设备上也清掉了', async () => {
  const W = world(), x = await W.draft(5), steps = [];
  W.cut = (m, n) => (m === 'PUT' && n >= 3 ? 'before' : '');
  await assert.rejects(S.send(x, { ...W }), e => e.code === 'off');
  assert.equal(W.store.keys('photos/').length, 2); assert.equal(W.store.keys('items/').length, 0);
  const [again] = await W.box.all(); assert.deepEqual(again.photos.map(p => p.ok), [true, true, false, false, false]);
  W.cut = () => ''; W.calls.length = 0;
  await S.send(again, { ...W, step: (i, n) => steps.push(i + '/' + n) });
  assert.deepEqual(steps, ['3/5', '4/5', '5/5']); assert.equal(W.calls.filter(c => c.startsWith('PUT')).length, 3, '传好的不重传');
  assert.equal(W.store.keys('items/').length, 1); assert.equal(W.store.keys('photos/').length, 5); assert.equal(W.disk.size, 0);
  for (let i = 1; i <= 5; i++) assert.equal(W.store.m.get(`photos/${x.id}/${i}.jpg`)[3], i, '第几张没有对错位');
});

test('接着传：传到了、但回答没收到（照片和提交都试），再来一次也只有一条', async () => {
  for (const where of ['PUT', 'POST']) {
    const W = world(), x = await W.draft(3); W.cut = (m, n) => (m === where && n === 1 ? 'after' : '');
    await assert.rejects(S.send(x, { ...W })); assert.equal(W.disk.size, 1, '没确认交好之前不能删');
    await S.send((await W.box.all())[0], { ...W });
    assert.equal(W.store.keys('items/').length, 1); assert.equal(W.store.keys('photos/').length, 3); assert.equal(W.disk.size, 0);
  }
});

test('接着传：放了 8 天，服务器上那几张清掉了，自己补传', async () => {
  const W = world(), x = await W.draft(3); W.cut = m => (m === 'POST' ? 'before' : ''); await assert.rejects(S.send(x, { ...W }));
  W.t += 8 * 864e5; W.cut = () => ''; await S.makeApi({ fetch: W.fetch, key: () => A }).list(); assert.equal(W.store.keys('photos/').length, 0);
  await S.send((await W.box.all())[0], { ...W }); assert.equal(W.store.keys('photos/').length, 3); assert.equal(W.store.keys('items/').length, 1);
});

test('交不上去时说得出原因：今天的用完了、这一个小时交太多了；照片都还在设备上，过后还能接着交', async () => {
  const W = world(), x = await W.draft(1);
  for (let i = 0; i < 40; i++) W.store.m.set(`quota/2026-12-22/photo/${randomUUID()}/1`, Buffer.from('1'));
  await assert.rejects(S.send(x, { ...W }), e => e.code === 'today' && /今天的 40 张照片用完了，明天再传/.test(e.msg)); assert.equal(W.disk.size, 1);
  const V = world(), y = await V.draft(2), idea = () => ({ id: randomUUID(), type: 'idea', module: '其他', kind: '其他', n: 0, note: '一' });
  for (let i = 0; i < 10; i++) await V.api.post(idea());
  await assert.rejects(S.send(y, { ...V }), e => e.code === 'hour' && /这一个小时交了 10 条了，过一会儿再交/.test(e.msg));
  assert.equal(V.disk.size, 1); assert.deepEqual((await V.box.all())[0].photos.map(p => p.ok), [true, true], '照片传上去了，只差交这一条');
  V.t += 36e5 + 1; V.calls.length = 0; await S.send((await V.box.all())[0], { ...V });
  assert.equal(V.calls.filter(c => c.startsWith('PUT')).length, 0, '照片不用重传'); assert.equal(V.disk.size, 0); assert.equal(V.store.keys('items/').length, 11);
  for (let i = 0; i < 9; i++) await V.api.post(idea());   // 今天一共 20 条了
  V.ip = '10.9.9.9'; await assert.rejects(V.api.post(idea()), e => e.code === 'today' && /今天交了 20 条了，明天再交/.test(e.msg));
  const page = readFileSync(join(root, 'shouji.html'), 'utf8'); assert.match(page, /\['off', 'full', 'today', 'hour'\]\.includes\(stop\)/, '挡住以后不再接着试后面的');
});

test('照片缩小：长边 2200，小的不放大；太大就降画质，再不行缩小，都不行才放弃', async () => {
  assert.deepEqual(S.fit(4032, 3024), [2200, 1650]); assert.deepEqual(S.fit(3024, 4032), [1650, 2200]); assert.deepEqual(S.fit(800, 600), [800, 600]); assert.deepEqual(S.fit(9000, 1), [2200, 1]);
  const got = []; const b = await S.squeeze(async (q, k) => { got.push([q, k]); return { size: q > .6 ? 2e6 : 1e6 }; });
  assert.equal(b.size, 1e6); assert.deepEqual(got[0], [.82, 1]); assert.equal(got.length, 3);
  assert.equal(await S.squeeze(async () => ({ size: 9e6 })), null); assert.ok(S.BIG <= MAX.bytes, '页面的上限不能比服务器大');
});

test('下载的文件名：日期_种类_第几张.jpg，日期按上海时间', () => {
  assert.equal(S.fileName({ at: Date.parse('2026-12-22T00:30:00+08:00'), kind: '归纳纸' }, 1), '2026-12-22_归纳纸_1.jpg');
});

test('UUID：没有 randomUUID 的旧系统也能生成，后端认', () => {
  const id = S.uuid({ getRandomValues: a => webcrypto.getRandomValues(a) }); assert.match(id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('首页小红点：这台设备没交过就不去问；自己交的有新进度才亮；看过就不亮；别人的不亮；断网不亮也不报错', async () => {
  const W = world(), st = mem(), other = mem(); assert.equal(await S.hasNews(st, W.fetch), false); assert.equal(W.calls.length, 0);
  st.setItem(S.KEY.family, K); assert.equal(await S.hasNews(st, W.fetch), false); assert.equal(W.calls.length, 0, '存着以前的口令也不去问');
  const x = await W.draft(1); await S.send(x, { ...W }); S.remember(st, x.id); assert.equal(await S.hasNews(st, W.fetch), false, '刚交上去不算新进度');
  const me = S.makeApi({ fetch: W.fetch, key: () => A }); W.t += 1000; await me.patch({ id: x.id, status: 'doing' });
  assert.equal(await S.hasNews(st, W.fetch), true); S.seen(st, W.t); assert.equal(await S.hasNews(st, W.fetch), false);
  W.t += 1000; await me.patch({ id: x.id, reply: '好的' }); assert.equal(await S.hasNews(st, W.fetch), true);
  const y = await W.draft(1); await S.send(y, { ...W }); S.remember(other, y.id); assert.equal(await S.hasNews(other, W.fetch), false, '别人那条有回复，这台不亮');
  W.cut = () => 'before'; assert.equal(await S.hasNews(st, W.fetch), false);
});

test('声音日志：拿最后 20 条，一条一行；没有、存坏了都不出错', () => {
  assert.deepEqual(S.sounds(null), []); for (const bad of ['', '{', '{}', 'null', '[null,1]']) assert.ok(Array.isArray(S.sounds(mem({ 'sound-log-v1': bad }))));
  const a = Array.from({ length: 30 }, (_, i) => ({ t: Date.parse('2026-12-22T19:02:11') + i * 1000, p: '语文', w: '山坡' + i, k: '录音', ok: i === 29, ms: 1500, err: '超时' })), got = S.sounds(mem({ 'sound-log-v1': JSON.stringify(a) }));
  assert.equal(got.length, 20); assert.equal(got[0], '12/22 19:02:21 · 语文 · 山坡10 · 录音 · 没声 · 1500 毫秒 · 超时'); assert.match(got[19], /山坡29 · 录音 · 有声/);
  assert.ok(S.sounds(mem({ 'sound-log-v1': JSON.stringify([{ t: 1, w: '长'.repeat(900) }]) }))[0].length <= 300, '每条不超过后端收的长度');
});

test('进度的说法：内容是「已经放进去了」，意见是「改好了」', () => {
  assert.deepEqual(['new', 'doing', 'done'].map(s => S.say('photo', s)), ['交上去了', '在做了', '已经放进去了']); assert.equal(S.say('idea', 'done'), '改好了'); assert.equal(S.say('photo', '<b>'), '');
});

test('看过列表：记下自己那几条里最新进度的时间，红点就灭；旧的时间不会把它改回去', async () => {
  const w = world(), st = mem(), api = S.makeApi({ fetch: w.fetch }), me = S.makeApi({ fetch: w.fetch, key: () => A }), id = randomUUID();
  await api.post({ id, type: 'idea', module: '其他', kind: '其他', n: 0, note: '一' }); S.remember(st, id);
  assert.equal(S.newsOf((await api.mine(S.mine(st))).items), 0, '只是交上去，没有新进度');
  w.t += 1000; await me.patch({ id, reply: '好' });
  const items = (await api.mine(S.mine(st))).items, at = S.newsOf(items); assert.equal(at, w.t);
  assert.equal(await S.hasNews(st, w.fetch), true); S.seen(st, at); assert.equal(await S.hasNews(st, w.fetch), false); S.seen(st, 5); assert.equal(S.seenAt(st), at);
  assert.equal(S.newsOf([]), 0); assert.equal(S.newsOf(null), 0); assert.equal(S.newsOf([null, {}, { at: 5, up: 5 }, { at: 5, up: 9 }, { at: 1, up: 7 }]), 9);
});
