// 网站有哪些练习只写在 js/modules.js 一处：收集箱「哪个地方」、后台认的地方、盖版本号的页面名单都跟着它。node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, placesFile } from '../tools/stamp.mjs';
import { randomUUID } from 'node:crypto';
import { fakeBlob } from '../tools/fake-blob.mjs';
import { KINDS, makeInbox } from '../cloud-functions/_lib/inbox.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), read = f => readFileSync(join(root, f), 'utf8');
const MODULES = createRequire(import.meta.url)(join(root, 'js/modules.js'));
const INBOX = ['shouji.html', 'shouji-admin.html'];   // 收集箱自己的两页不算练习

test('「哪个地方」：英语句型排在英语句子后面，最后是「其他」；以前用过的名字一个不少', () => {
  const p = MODULES.places();
  assert.equal(p[p.indexOf('英语句子') + 1], '英语句型');
  assert.equal(p.at(-1), '其他');
  // 这些名字已经存在收集箱的记录里了，改了旧记录就对不上
  for (const old of ['背单词', '英语句子', '语文听写', '计算练习', '周长', '打字练习', '其他']) assert.ok(p.includes(old), old);
  assert.equal(new Set(p).size, p.length);
  for (const name of p) assert.match(name, /^[\u4e00-\u9fa5]{2,6}$/, name);   // 一行排三个，名字要短
});

test('每个练习页都登记了：新加一个页面不登记，这里就报错', () => {
  const pages = readdirSync(root).filter(f => f.endsWith('.html') && !INBOX.includes(f)).sort();
  assert.deepEqual(MODULES.LIST.map(x => x.page).sort(), pages);
  const home = read('index.html');
  for (const { page } of MODULES.LIST) if (page !== 'index.html') assert.ok(home.includes(`href="${page}"`), '首页没有去 ' + page + ' 的入口');
});

test('盖版本号、算 CSP 的页面名单就是这些练习页加收集箱两页', () => {
  assert.deepEqual(PAGES, [...MODULES.LIST.map(x => x.page), ...INBOX]);
});

test('收集箱页面不自己写名单，用的是 js/modules.js', () => {
  const html = read('shouji.html');
  assert.match(html, /<script src="js\/modules\.js\?v=[0-9a-f]{8}"><\/script>/);
  assert.match(html, /modules: MODULES\.places\(\)/);
  assert.ok(!/modules: \[/.test(html));
});

test('后台认的地方和页面上的一样；名单文件是照 js/modules.js 生成的', () => {
  assert.deepEqual(KINDS.modules, MODULES.places());
  assert.equal(read('cloud-functions/_lib/places.js'), placesFile(MODULES), '改了 js/modules.js 以后要跑 npm run stamp');
  assert.ok(!/modules: \[/.test(read('cloud-functions/_lib/inbox.js')));
});

test('以后加一个新练习：只在名单里加一行，「哪个地方」和后台的名单里就都有它', () => {
  const more = { ...MODULES, LIST: [...MODULES.LIST, { page: 'kexue.html', name: '科学' }] };
  more.places = MODULES.places.bind(more);
  assert.deepEqual(more.places().slice(-2), ['科学', '其他']);
  assert.match(placesFile(more), /"科学","其他"\]/);
});

// 真的交一条：后台收「英语句型」，不收名单以外的
test('后台：「英语句型」的意见交得上、存下来；名单以外的地方不收', async () => {
  const store = fakeBlob(), inbox = makeInbox({ store: () => store, env: {}, now: () => Date.parse('2026-12-25T10:00:00+08:00'), log() {}, fetch: async () => new Response('ok') });
  let n = 0;
  const post = module => inbox.items(new Request('https://x.test/api/inbox', { method: 'POST', body: JSON.stringify({ id: randomUUID(), type: 'idea', module, kind: KINDS.problems[0], n: 0, note: '题目有错' }) }), '10.0.0.' + (++n));
  assert.equal((await post('英语句型')).status, 200);
  const [key] = store.keys('items/');
  assert.equal(JSON.parse(await store.get(key)).module, '英语句型');
  assert.equal((await post('科学')).status, 400);
  assert.equal(store.keys('items/').length, 1);
});

test('打包、上线核对都带着后台的名单文件', () => {
  assert.match(read('tools/check-deploy.mjs'), /cloud-functions\/_lib\/places\.js/);
  assert.match(read('tools/check-live.mjs'), /cloud-functions\/_lib\/places\.js/);
  assert.ok(existsSync(join(root, 'cloud-functions/_lib/places.js')));
});
