// 首页的导出、导入备份：计算练习（jisuan-v1）也要跟着走。单独跑：node --test tests/e2e/backup.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, open, serve, until } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const DAY = '?today=2026-12-17', C = 'jisuan-v1';
const others = { 'juzi-v1': { v: 1, stars: 7, seq: 1, settings: {}, queue: [], groups: [], sents: {}, days: {} },
  'shuxue-v1': { v: 1, stars: 8, settings: {}, lab: { l: 6, w: 4 }, log: [], seed: 0 },
  'yuwen-tingxie-v1': { v: 1, stars: 9, settings: {}, sel: ['1'], err: { 山坡: { n: 1, ok: 1, okAt: '2026-12-16', at: '2026-12-15', l: '1' } }, log: [] } };

async function home(t, store) {
  const p = await open(browser, site.url + 'index.html' + DAY, store);
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  await p.act('tab', '[data-v="settings"]');
  return p;
}
async function calc(p) {
  await p.goto(site.url + 'jisuan.html' + DAY);
  await p.locator('[data-a="start"]').waitFor();
}
// 真的做一遍：第 1 题先答错再答对，第 2 题停着没做
async function practise(p) {
  await calc(p);
  await p.act('start');
  const steps = await p.evaluate(() => stepsFor(st.day.qs[0]).map(x => x.value));
  const enter = async v => { for (const c of v) await p.act('key', `[data-v="${c}"]`); await p.act('submit'); };
  await enter(steps[0] === '1' ? '2' : '1');
  for (const v of steps) await enter(v);
  await p.act('next');
  const s = await p.get(C);
  assert.equal(s.day.i, 1); assert.equal(Object.keys(s.reviews).length, 1);
  return s;
}
async function exportFile(p) {
  await p.goto(site.url + 'index.html' + DAY); await p.act('tab', '[data-v="settings"]');
  const [file] = await Promise.all([p.waitForEvent('download'), p.act('exportData')]);
  return JSON.parse(readFileSync(await file.path(), 'utf8'));
}
async function importFile(p, data) {
  const [box] = await Promise.all([p.waitForEvent('filechooser'), p.act('importData')]);
  await box.setFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(typeof data === 'string' ? data : JSON.stringify(data)) });
}
// stars：这份备份里的星星数，每次给不一样的，看到它才算这一次真的恢复完
async function restore(p, data, stars) {
  await importFile(p, data);
  await p.locator('#dlg-yes').click(); await p.getByText('已恢复备份').waitFor();
  if (stars) await until(async () => (await p.get('danci-xiaoben-v1')).stars === stars, 5000, '恢复这一份');
}

test('计算练习做到一半：导出，到另一台设备导入，接着做同一题', async t => {
  const a = await home(t, others), mine = await practise(a), file = await exportFile(a);
  assert.deepEqual(file.jisuan, mine);
  assert.deepEqual([file.juzi, file.shuxue, file.yuwen], Object.values(others));

  const b = await home(t);
  await restore(b, file);
  assert.deepEqual(await b.get(C), mine);
  for (const [k, v] of Object.entries(others)) assert.deepEqual(await b.get(k), v, k);
  await calc(b);
  assert.match(await b.text('[data-a="start"]'), /接着做第 2 题/);
  assert.equal(await b.locator('#warn').isVisible(), false);
  await b.act('start');
  assert.match(await b.text('.count'), /^2 \/ 12$/);
});

test('没做过计算的人导出，别人导入：不动自己的计算进度', async t => {
  const a = await home(t), file = await exportFile(a);
  assert.equal(file.jisuan, null);
  const b = await home(t), mine = await practise(b);
  await b.goto(site.url + 'index.html' + DAY); await b.act('tab', '[data-v="settings"]');
  await restore(b, file);
  assert.deepEqual(await b.get(C), mine);
});

test('以前的备份没有计算这一项：照样恢复，不报错，计算进度留着', async t => {
  const p = await home(t), mine = await practise(p), now = await exportFile(p);
  const { jisuan, ...before } = now;
  assert.ok(jisuan);
  // 三种旧格式：没有 jisuan；连数学、句子也没有；最早那种，单词数据直接放在最外面
  let n = 20;
  for (const [name, old] of [['没有计算', w => ({ ...before, st: w, shuxue: others['shuxue-v1'] })], ['只有单词和语文', w => ({ app: 'danci-xiaoben', st: w, pics: {}, yuwen: others['yuwen-tingxie-v1'] })], ['最早的', w => w]]) {
    await restore(p, old({ ...now.st, stars: ++n }), n);
    assert.deepEqual(await p.get(C), mine, name);
  }
  assert.deepEqual(await p.get('shuxue-v1'), others['shuxue-v1']);
  await calc(p);
  assert.match(await p.text('[data-a="start"]'), /接着做第 2 题/);
});

const snapshot = p => p.evaluate(() => ({ ...localStorage }));
async function rejectFile(p, data) {
  const original = await snapshot(p);
  await p.evaluate(() => { document.querySelector('#toast').hidden = true; });
  await importFile(p, data);
  await p.waitForSelector('#toast:not([hidden]), #dlg-yes:visible', { timeout: 3000 });
  assert.equal(await p.locator('#dlg-yes').isVisible(), false);
  assert.match(await p.text('#toast'), /备份|没导入/);
  assert.deepEqual(await snapshot(p), original);
}

test('备份里的计算进度坏了：整份拒绝，保留全部原进度', async t => {
  const p = await home(t), mine = await practise(p), file = await exportFile(p);
  const day = { ...mine.day };
  const broken = ['坏的', 5, [], {}, { ...mine, v: 2 }, { ...mine, reviews: null }, { ...mine, day: { ...day, qs: day.qs.slice(1) } }, { ...mine, day: { ...day, i: 12 } }, { ...mine, day: { ...day, values: null } }];
  let n = 30;
  for (const jisuan of broken) {
    await rejectFile(p, { ...file, st: { ...file.st, stars: ++n }, jisuan });
    assert.deepEqual(await p.get(C), mine, JSON.stringify(jisuan).slice(0, 60));
  }
  // 首页不肯写的，确实是计算页也不认的（它读到会停掉保存）
  await calc(p);
  const rejected = await p.evaluate(list => { const keep = localStorage.getItem('jisuan-v1'); const r = list.map(d => { canSave = true; localStorage.setItem('jisuan-v1', JSON.stringify(d)); load(); return canSave; }); localStorage.setItem('jisuan-v1', keep); canSave = true; return r; }, broken);
  assert.deepEqual(rejected, broken.map(() => false));
});

test('不是备份的文件：不改任何东西', async t => {
  const p = await home(t), mine = await practise(p);
  await p.goto(site.url + 'index.html' + DAY); await p.act('tab', '[data-v="settings"]');
  for (const junk of ['不是 JSON', '{"jisuan":{"v":1,"reviews":{}}}']) {
    await importFile(p, junk);
    await p.getByText('这个文件不是单词小本的备份').waitFor();
    assert.deepEqual(await p.get(C), mine);
  }
});

/* ---------- 打字练习（dazi-v1）---------- */
const D = 'dazi-v1';
const typed = { v: 1, settings: { sfx: false, shift: true }, seq: 3, arts: [{ id: 'my-1', title: '春天', lang: 'zh', text: '山坡，好。', source: 'paste', at: '2026-12-17', pinyin: 'shān pō|hǎo' }, { id: 'my-2', title: 'Hi', lang: 'en', text: 'Hi, Tom.', source: 'paste', at: '2026-12-17' }], best: { 'zh-1': { 0: { a: 96, s: 3 } } } };

test('打字练习的成绩和自己加的文章：导出，到另一台设备导入，照样能打', async t => {
  const a = await home(t, { [D]: typed }), file = await exportFile(a);
  assert.deepEqual(file.dazi, typed);
  const b = await home(t);
  await restore(b, file);
  assert.deepEqual(await b.get(D), typed);
  await b.goto(site.url + 'dazi.html'); await b.act('tab', '[data-v="my"]');
  assert.match(await b.text('#app'), /Hi.*春天/); assert.equal(await b.locator('#warn').isVisible(), false);
});

test('以前的备份可以缺打字，打字数据坏了则整份拒绝', async t => {
  const p = await home(t, { [D]: typed }), file = await exportFile(p), { dazi, ...old } = file;
  let n = 40;
  await restore(p, { ...old, st: { ...file.st, stars: ++n } }, n); assert.deepEqual(await p.get(D), typed);
  await restore(p, { ...old, st: { ...file.st, stars: ++n }, dazi: null }, n);
  const art = typed.arts[0], broken = ['坏的', 5, [], {}, { ...typed, v: 2 }, { ...typed, best: [] }, { ...typed, best: { 'zh-1': 5 } }, { ...typed, arts: {} }, { ...typed, settings: 5 }, { ...typed, arts: [5] }, { ...typed, arts: [{ ...art, id: '"><b>' }] }, { ...typed, arts: [{ ...art, title: 5 }] }, { ...typed, arts: [{ ...art, lang: 'fr' }] }, { ...typed, arts: [{ ...art, pinyin: undefined }] }];
  for (const x of broken) { await rejectFile(p, { ...file, st: { ...file.st, stars: ++n }, dazi: x }); assert.deepEqual(await p.get(D), typed, JSON.stringify(x).slice(0, 60)); }
  // 首页不肯写的，确实是打字页也不认的
  await p.goto(site.url + 'dazi.html');
  assert.deepEqual(await p.evaluate(([list, ok]) => [...list.map(DZ.valid), DZ.valid(ok)], [broken, typed]), [...broken.map(() => false), true]);
});

/* ---------- 英语句型（juxing-v1）---------- */
const X = 'juxing-v1';
const jx = { v: 1, unit: 3, mode: 'paper', cards: { yn: true, wh: true, same: true }, seen: { '1-yn1': 1 }, reviews: { '1-yn1': { stage: 1, due: '2026-12-15' } }, days: { '2026-12-13': ['1-yn1'] }, stars: 7, n: 6 };

test('英语句型的进度：导出、清空、导入，全部回来，打开还是第 3 单元', async t => {
  const a = await home(t, { [X]: jx }), file = await exportFile(a);
  assert.deepEqual(file.juxing, jx);
  await a.evaluate(() => localStorage.clear()); await a.reload(); await a.act('tab', '[data-v="settings"]'); assert.equal(await a.get(X), null);
  await restore(a, file); assert.deepEqual(await a.get(X), jx);
  await a.goto(site.url + 'juxing.html'); await a.locator('[data-a="start"]').first().waitFor();
  assert.deepEqual(await a.get(X), jx); assert.match(await a.text('#app'), /7/); assert.deepEqual(a.errs, []);
});

test('以前的备份可以缺英语句型，英语句型坏了则整份拒绝', async t => {
  const p = await home(t, { [X]: jx }), file = await exportFile(p), { juxing, ...old } = file;
  let n = 60;
  await restore(p, { ...old, st: { ...file.st, stars: ++n } }, n); assert.deepEqual(await p.get(X), jx);
  await restore(p, { ...old, st: { ...file.st, stars: ++n }, juxing: null }, n); assert.deepEqual(await p.get(X), jx);
  const r = jx.reviews['1-yn1'], broken = ['坏的', 5, [], {}, { ...jx, v: 2 }, { ...jx, unit: '3' }, { ...jx, mode: 'x' }, { ...jx, stars: null }, { ...jx, days: { a: 5 } }, { ...jx, seen: [] }, { ...jx, reviews: { a: 5 } }, { ...jx, reviews: { a: { ...r, stage: 4 } } }, { ...jx, reviews: { a: { ...r, due: '"><b>' } } }];
  for (const x of broken) { await rejectFile(p, { ...file, st: { ...file.st, stars: ++n }, juxing: x }); assert.deepEqual(await p.get(X), jx, JSON.stringify(x).slice(0, 60)); }
  // 首页不肯写的，确实是英语句型页也不认的
  await p.goto(site.url + 'juxing.html');
  assert.deepEqual(await p.evaluate(([list, ok]) => [...list.map(JX.valid), JX.valid(ok)], [broken, jx]), [...broken.map(() => false), true]);
});

test('首页「英语句子」下面就是「英语句型」，点进去能回来', async t => {
  const p = await home(t);
  await p.act('tab', '[data-v="home"]');
  assert.match(await p.text('a[href="juxing.html"]'), /🔄 ?英语句型 ?改成问句 · 对划线部分提问 · 同义句/);
  await p.locator('a[href="juxing.html"]').click(); await p.locator('[data-a="start"]').first().waitFor(); await p.locator('.back').click(); await p.locator('a[href="juxing.html"]').waitFor(); assert.deepEqual(p.errs, []);
});

test('20 种坏备份逐字保留所有进度，旧版星星、日期和错词原样恢复', async t => {
  const a = await home(t, others), file = await exportFile(a);
  const g = { id: 'g2', date: '2026-12-31', wids: ['w1'], stage: 0, last: '2026-12-31', due: '2027-01-01', hist: [{ d: '2026-12-31', n: 1, r: 1 }] };
  Object.assign(file.st, { seq: 3, stars: 32, groups: [g], words: { w1: { w: 'apple', m: '苹果', gid: g.id, last: g.date, right: 1, wrong: 0, err: null } } });
  const p = await home(t, { ...others, [D]: typed, 'danci-xiaoben-v1': { ...file.st, stars: 50 } });
  const y = file.yuwen, s = file.st;
  for (const bad of [
    { yuwen: {} }, { yuwen: [] }, { yuwen: { ...y, v: 2 } }, { yuwen: { ...y, stars: -1 } },
    { yuwen: { ...y, err: [] } }, { yuwen: { ...y, err: { 山坡: {} } } }, { yuwen: { ...y, sel: [null] } },
    { yuwen: { ...y, log: [null] } }, { yuwen: { ...y, groups: [{}] } }, { yuwen: { ...y, queue: [5] } },
    { st: { ...s, words: null } }, { st: { ...s, settings: { perDay: 0 } } }, { st: { ...s, queue: [null] } },
    { st: { ...s, groups: [{ ...g, due: '2027-02-29' }] } }, { st: { ...s, days: [] } },
    { pics: { apple: {} } }, { juzi: { ...file.juzi, sents: [] } }, { shuxue: { ...file.shuxue, log: [{}] } },
    { st: { ...s, extra: JSON.parse('['.repeat(80) + '0' + ']'.repeat(80)) } }, { st: { ...s, constructor: {} } }
  ]) await rejectFile(p, { ...file, ...bad });
  await restore(p, file, 32);
  assert.deepEqual(await p.get('danci-xiaoben-v1'), file.st);
  for (const [k, v] of Object.entries(others)) assert.deepEqual(await p.get(k), v);
  assert.deepEqual(await p.get(D), typed);
});

test('给 prototype 这个词配了图：导出，到另一台设备导入，图还在', async t => {
  const P = 'danci-xiaoben-v1-pics', pics = { prototype: '🧪', apple: '🍎' };
  const a = await home(t, { [P]: pics }), file = await exportFile(a);
  assert.deepEqual(file.pics, pics);
  const b = await home(t);
  await restore(b, file);
  assert.deepEqual(await b.get(P), pics);
});

test('写到语文时空间不足，逐字还原单词、图片和原本不存在的键', async t => {
  const p = await home(t, others), file = await exportFile(p);
  file.st.stars = 80;
  file.pics = { pear: '🍐' };
  file.yuwen.stars = 40;
  const before = await snapshot(p);
  await p.evaluate(() => {
    const put = Storage.prototype.setItem;
    Storage.prototype.setItem = function (k, v) {
      if (k === 'yuwen-tingxie-v1') throw new DOMException('满了', 'QuotaExceededError');
      return put.call(this, k, v);
    };
  });
  await importFile(p, file);
  await p.locator('#dlg-yes').click();
  await p.locator('#toast').waitFor();
  assert.deepEqual(await snapshot(p), before);
  assert.match(await p.text('#toast'), /语文.*没导入.*原来的进度没变/);
  assert.deepEqual((await exportFile(p)).st, { ...file.st, stars: 0 });
});

test('确认前另一标签页已保存，提示具体科目并保留新进度', async t => {
  const p = await home(t, others), file = await exportFile(p);
  const other = await p.context().newPage();
  await other.goto(site.url + 'yuwen.html' + DAY);
  await importFile(p, { ...file, st: { ...file.st, stars: 100 } });
  await p.locator('#dlg-yes').waitFor();
  await other.evaluate(d => localStorage.setItem('yuwen-tingxie-v1', JSON.stringify(d)), { ...file.yuwen, stars: 22 });
  const saved = await snapshot(p);
  await p.locator('#dlg-yes').click();
  await p.locator('#toast').waitFor();
  assert.match(await p.text('#toast'), /语文.*没导入/);
  assert.deepEqual(await snapshot(p), saved);
});
