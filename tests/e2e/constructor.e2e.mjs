// constructor、prototype 也是英文单词：加进词库、错词本、配图、导出导入，都和别的词一样。
// 单独跑：node --test tests/e2e/constructor.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, launch, open, serve, until } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const DAY = '?today=2026-12-17', K = 'danci-xiaoben-v1', P = 'danci-xiaoben-v1-pics', J = 'juzi-v1';
async function page(t, name, tab, store) {
  const p = await open(browser, site.url + name + DAY, store);
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  await p.act('tab', `[data-v="${tab}"]`);
  return p;
}

test('词库里加 constructor：加得进去，没写中文就是空的，词库和新词练习照常', async t => {
  const p = await page(t, 'index.html', 'words');
  await p.locator('#inp').fill('constructor\nprototype 原型');
  await p.act('addWords');
  await until(async () => (await p.get(K))?.queue?.length === 2, 3000, '两个词进了待学队列');
  assert.deepEqual((await p.get(K)).queue.map(x => [x.w, x.m]), [['constructor', ''], ['prototype', '原型']]);
  // 加完以后词库重画出来了：两个词都在，图片的位置是「＋」
  await until(async () => /constructor/.test(await p.text('#app')) && /prototype/.test(await p.text('#app')), 3000, '词库里看得到这两个词');
  assert.equal(await p.text('[data-a="pic"][data-w="constructor"]'), '＋');
  await p.act('tab', '[data-v="home"]'); await p.act('goNew');
  await until(() => p.evaluate(() => document.body.classList.contains('in-ses') && !document.querySelector('#ses').hidden), 3000, '开始学新词');
});

test('错词本里加两次 constructor：还是同一个词，记成错了 2 次', async t => {
  const p = await page(t, 'index.html', 'words');
  for (const n of [1, 2]) {
    await p.locator('#errcard summary').click(); await p.locator('#errInp').fill('constructor 建造者'); await p.act('addErr');
    await until(async () => { const w = Object.values((await p.get(K))?.words || {}); return w.length === 1 && w[0].wrong === n; }, 3000, '第 ' + n + ' 次加进错词本');
  }
  const [w] = Object.values((await p.get(K)).words);
  assert.deepEqual([w.w, w.m, w.wrong, w.err.streak], ['constructor', '建造者', 2, 0]);
});

test('给 constructor 配图：图换上了，导出到另一台设备导入还在', async t => {
  const st = { v: 1, seq: 2, queue: [{ id: 'w1', w: 'constructor', m: '建造者' }], groups: [], words: {}, days: {}, stars: 0 };
  const a = await page(t, 'index.html', 'words', { [K]: st });
  await a.locator('[data-a="pic"][data-w="constructor"]').click();
  await a.locator('#pemo').fill('🏗️'); await a.act('picEmoji');
  await until(async () => (await a.get(P))?.constructor === '🏗️', 3000, '图存下来');
  assert.deepEqual(await a.get(P), { constructor: '🏗️' });
  assert.equal(await a.text('[data-a="pic"][data-w="constructor"]'), '🏗️');
  // 重新打开，图还是它
  await a.reload(); await a.act('tab', '[data-v="words"]');
  assert.equal(await a.text('[data-a="pic"][data-w="constructor"]'), '🏗️');

  await a.act('tab', '[data-v="settings"]');
  const [file] = await Promise.all([a.waitForEvent('download'), a.act('exportData')]);
  const data = JSON.parse(readFileSync(await file.path(), 'utf8'));
  assert.deepEqual(data.pics, { constructor: '🏗️' });
  const b = await page(t, 'index.html', 'settings');
  const [box] = await Promise.all([b.waitForEvent('filechooser'), b.act('importData')]);
  await box.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(data)) });
  await b.locator('#dlg-yes').click(); await b.getByText('已恢复备份').waitFor();
  assert.deepEqual(await b.get(P), { constructor: '🏗️' });
  await b.act('tab', '[data-v="words"]');
  assert.equal(await b.text('[data-a="pic"][data-w="constructor"]'), '🏗️');
});

test('错句本里加「Constructor.」这一句：加得进去，再加一次还是同一句', async t => {
  const p = await page(t, 'juzi.html', 'lib');
  for (const n of [1, 2]) {
    await p.locator('#errcard summary').click(); await p.locator('#errInp').fill('Constructor. 建造者。'); await p.act('addErr');
    await until(async () => { const w = Object.values((await p.get(J))?.sents || {}); return w.length === 1 && w[0].wrong === n; }, 3000, '第 ' + n + ' 次加进错句本');
  }
  const [w] = Object.values((await p.get(J)).sents);
  assert.deepEqual([w.w, w.wrong], ['Constructor.', 2]);
});

test('带着 constructor 学完一轮新词（打字）：三个词分到一组，星星加上', { timeout: 9e4 }, async t => {
  const set = [['constructor', '建造者'], ['prototype', '原型'], ['apple', '苹果']];
  const st = { v: 1, seq: 4, settings: { perDay: 3, accent: 'uk', mode: 'type', sfx: true, intervals: [1, 2, 4, 7, 15, 30], name: '', reps: 1, gap: 0 }, queue: set.map(([w, m], i) => ({ id: 'w' + (i + 1), w, m })), groups: [], words: {}, days: {}, stars: 0 };
  const p = await open(browser, site.url + 'index.html' + DAY, { [K]: st });   // 不配图：没有图的词也要画得出来
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  await p.route('**/dictvoice**', r => r.fulfill({ path: join(ROOT, 'audio/5c71-5761.m4a'), contentType: 'audio/mp4' }));
  const cur = () => p.evaluate(k => { const r = JSON.parse(localStorage.getItem(k + '-run')); return r && { ...r.items[r.cur], phase: r.phase, sub: r.sub }; }, K);
  const typeIn = async w => { await p.keyboard.type(w); await p.keyboard.press('Enter'); };
  await p.act('goNew');
  for (const phase of ['learn', 'test']) {
    const seen = [];
    for (let i = 0; i < set.length; i++) {
      const it = await until(async () => { const c = await cur(); return c && c.phase === phase && (phase === 'learn' || c.sub === 'ask') && !seen.includes(c.w) && c; }, 2e4, (phase === 'learn' ? '学' : '默') + '第 ' + (i + 1) + ' 个');
      seen.push(it.w);
      if (phase === 'learn' && it.w === 'constructor') assert.match(await p.text('#ses'), /constructor 建造者/);
      await typeIn(it.w);
      if (phase === 'test') assert.match(await p.text('#ses'), /写对啦/, it.w);
    }
    if (phase === 'learn') await p.act('startTest');
  }
  await until(() => p.locator('.res-h').isVisible(), 2e4, '做完');
  const s = await p.get(K);
  assert.deepEqual(s.groups.map(g => g.wids.map(id => s.words[id].w).sort()), [['apple', 'constructor', 'prototype']]);
  assert.deepEqual([s.queue.length, s.stars, Object.values(s.words).filter(w => w.right === 1).length], [0, 3, 3]);
});
