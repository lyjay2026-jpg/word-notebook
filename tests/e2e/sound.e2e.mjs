// 听写的声音：没声音时不往下走、能修好、进度不丢。跑法：npm run e2e
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT, serve, launch, open, until } from './kit.mjs';

let B, W; before(async () => { W = await serve(); B = await launch(); }); after(async () => { await B.close(); W.close(); });
const M4A = join(ROOT, 'audio/5c71-5761.m4a');
const LIST = JSON.parse(readFileSync(join(ROOT, 'data/yuwen-g3-shang-ciyu.json'), 'utf8')).lessons.filter(l => ['1', '2', '5'].includes(l.id)).flatMap(l => l.words.map(x => x[0]));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const YK = 'yuwen-tingxie-v1', DAY = '2026-12-13', YEST = '2026-12-12';
const L1 = ['山坡', '学校', '飘扬', '课文', '声音', '招引'];
const g0 = ws => ({ id: 'g1', date: YEST, l: '1', ws, stage: 0, last: YEST, due: DAY, hist: [{ d: YEST, r: ws.length, n: ws.length }] });
// 语文：昨天学过一组，今天复习；写在本子上，隔 1 秒自动报下一个
const yw = (set, ws = L1) => ({ [YK]: { v: 1, seq: 2, settings: { mode: 'listen', write: 'paper', order: 'seq', reps: 1, gap: 1, sfx: true, voice: 'tt', perDay: 10, intervals: [1, 2, 4, 7, 15, 30], ...set }, queue: [], groups: [g0(ws)], sel: [], err: { 学校: { n: 2, ok: 1, okAt: YEST, at: '2026-12-10', l: '1' } }, log: [{ d: YEST, n: 6, bad: 0, m: 'listen', w: 'paper', k: 'new', gd: YEST, rd: 0 }], stars: 7 } });
const openYw = (store, size) => open(B, W.url + 'yuwen.html?today=' + DAY, store, size);
// 点首页上的「开始」，开始今天的复习
const goYw = p => p.locator('#app [data-a="goRev"], #app [data-a="goDay"]').first().click();
const num = p => p.evaluate(() => { const e = document.querySelector('#ses .num'); return e ? +(e.textContent.match(/\d+/) || [0])[0] : document.querySelector('#ses .chk') ? 99 : 0; });
const heard = async p => (await p.logs()).filter(x => x.ok).map(x => x.w);
const bad = p => p.getByText('声音好像出了点问题');
const reset = () => { W.net.mode = 'ok'; };

test('语文：自动报下一个，每个词都真的出声，顺序对、一个不漏', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw()); await goYw(p);
  await until(async () => (await heard(p)).length === 6, 3e4, '6 个词都读完');
  assert.deepEqual(await heard(p), L1); assert.equal(await p.evaluate(() => T.played), 6); assert.equal(await p.evaluate(() => T.players), 1, '从头到尾一个播放器');
  assert.deepEqual(await p.evaluate(() => T.spoke), [], '没用到设备朗读'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('语文：开始以后断网，后面的词照样有声', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw()); await goYw(p);
  await until(async () => (await heard(p)).length >= 1, 1e4, '第 1 个词'); W.net.mode = 'off';
  await until(async () => (await heard(p)).length === 6, 3e4, '6 个词都读完');
  assert.deepEqual(await heard(p), L1); assert.deepEqual(await p.evaluate(() => T.spoke), []); await p.context().close();
});

for (const [name, mode] of [['录音找不到', '404'], ['断网', 'off'], ['网慢得一直不回', 'slow']]) {
  test(`语文：一开始就${name}、设备朗读又没反应：停在第 1 个，不往下走；恢复后点「修复声音」接着来`, { timeout: 12e4 }, async () => {
    reset(); W.net.mode = mode; const p = await openYw(yw()); await p.evaluate(() => { T.tts = 'stuck'; }); await goYw(p);
    await until(() => bad(p).isVisible(), 5e4, '提示「声音好像出了点问题」');
    await sleep(6000); assert.equal(await num(p), 1, '6 秒以后还停在第 1 个');
    assert.ok(await p.getByText('🔊 再读一遍').isVisible()); assert.deepEqual(await heard(p), []);
    W.net.mode = 'ok'; await p.act('fixSnd');
    await until(async () => (await heard(p)).length === 6, 4e4, '修好以后 6 个词都读完');
    assert.deepEqual(await heard(p), L1); assert.deepEqual(p.errs, []); await p.context().close();
  });
}

test('语文：报到第 4 个突然没声音：停在第 4 个；退出再进来还在第 4 个；点「再读一遍」恢复', { timeout: 9e4 }, async () => {
  reset(); const p = await openYw(yw()); await goYw(p);
  await until(async () => (await heard(p)).length === 3, 2e4, '前 3 个'); await p.evaluate(() => { T.rec = 'bad'; T.tts = 'stuck'; });
  await until(() => bad(p).isVisible(), 2e4, '提示'); await sleep(4000); assert.equal(await num(p), 4);
  const run = await p.get(YK + '-run'); assert.equal(run.i, 3); assert.deepEqual(run.res.slice(0, 4), [true, true, true, null], '前 3 个的结果在');
  await p.act('quit'); await p.locator('#dlg-yes').click(); await p.reload(); await p.waitForSelector('[data-a="resume"]');
  await p.act('resume'); await until(async () => (await heard(p)).length === 6, 3e4, '接着读完');
  assert.deepEqual(await heard(p), L1);
  const y = await p.get(YK); assert.equal(y.stars, 7); assert.equal(y.err['学校'].n, 2); await p.context().close();
});

test('语文：录音放不出来但设备朗读正常：用设备朗读接着报', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw()); await p.evaluate(() => { T.rec = 'bad'; }); await goYw(p);
  await until(async () => (await heard(p)).length === 6, 4e4, '6 个词'); assert.deepEqual(await p.evaluate(() => T.spoke), L1);
  assert.ok((await p.logs()).every(x => x.k === '设备朗读' && x.ok)); await p.context().close();
});

test('语文：读到一半切出去再回来：点「接着」，从被打断的那个重读，用新播放器，一个不漏', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw()); await goYw(p);
  await until(async () => (await heard(p)).length === 2, 2e4, '前 2 个'); await until(async () => (await num(p)) === 3 && (await p.evaluate(() => T.played)) === 3, 5000, '正在读第 3 个');
  await p.evaluate(() => T.leave(true)); await sleep(2500); assert.equal(await num(p), 3); await p.evaluate(() => T.leave(false));
  await p.act('autoGo'); await until(async () => (await heard(p)).length === 6, 3e4, '读完');
  assert.deepEqual(await heard(p), L1); assert.equal(await p.evaluate(() => T.players), 2); await p.context().close();
});

test('照真机清单走一遍：自己选 3 课连报 35 个词，中途离开两次，每个词都有声音', { timeout: 2e5 }, async () => {
  reset(); const p = await openYw(yw()); await p.act('tab', '[data-v="list"]'); await p.locator('.free summary').click();
  for (const id of ['1', '2', '5']) await p.act('les', `[data-id="${id}"]`);
  await p.act('go'); const seen = () => p.evaluate(() => T.played);
  for (const at of [5, 20]) {
    await until(async () => (await num(p)) === at && (await p.evaluate(() => document.querySelector('#auto').textContent)).length > 0, 9e4, `第 ${at} 个`);
    await p.evaluate(() => T.leave(true)); await sleep(1500); await p.evaluate(() => T.leave(false)); await p.act('autoGo');
  }
  await until(async () => (await num(p)) === 35, 1e5, '第 35 个'); await until(async () => (await heard(p)).at(-1) === LIST[34], 1e4, '最后一个读完');
  const log = await p.logs(); assert.ok(log.every(x => x.ok && x.k === '录音')); assert.deepEqual(log.map(x => x.w), LIST.slice(-30), '日志留最近 30 次：第 6 到第 35 个，顺序一样，没有漏的'); assert.ok((await seen()) >= 35); assert.deepEqual(await p.evaluate(() => T.spoke), []); assert.deepEqual(p.errs, []); await p.context().close();
});

test('语文：以前选了「手机自带」的，打开后换回录音；声音日志连点 5 下「朗读」打开', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw({ voice: 'dev' })); await p.act('tab', '[data-v="set"]');
  assert.equal(await p.getByText('手机自带').count(), 0);
  await p.act('say', '[data-w="山坡"]'); await until(async () => (await heard(p)).length === 1, 5000, '试听'); assert.equal((await p.logs())[0].k, '录音');
  for (let i = 0; i < 5; i++) await p.locator('[data-sndlog]').click();
  assert.match(await p.text('#sndlog'), /声音日志（最近 1 次）.*山坡 · 录音 · 有声/); await p.locator('#sndlog button').click(); assert.equal(await p.locator('#sndlog').count(), 0);
  assert.equal((await p.get(YK)).stars, 7); await p.context().close();
});

test('语文：有真人录音的先放真人的；真人的放不出来，换合成的，不会没声音', { timeout: 6e4 }, async () => {
  for (const broken of [false, true]) {
    reset(); const p = await openYw(yw()); await p.route('**/audio/manifest.json', async r => { const m = JSON.parse(readFileSync(join(ROOT, 'audio/manifest.json'), 'utf8')); m.override = { 学校: m.words.学校 }; await r.fulfill({ json: m }); }); await p.route('**/audio-override/*.m4a?v=*', r => broken ? r.fulfill({ status: 404 }) : r.fulfill({ path: M4A, contentType: 'audio/mp4' }));
    await p.reload(); await p.waitForTimeout(400); await goYw(p); await until(async () => (await heard(p)).length === 6, 4e4, '6 个词'); assert.deepEqual(await heard(p), L1);
    assert.deepEqual((await p.logs()).filter(x => x.ok).map(x => x.k), broken ? Array(6).fill('录音') : ['录音', '真人录音', '录音', '录音', '录音', '录音']); await p.context().close();
  }
});

test('家长试听：按课点着听，记下读音不对的，关掉再来还在，能复制成清单', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw(), { width: 390, height: 844 }); await p.act('tab', '[data-v="set"]'); await p.getByText('试听全部词语').click();
  assert.equal(await p.locator('.grp').count(), 20); await p.locator('[data-l="snd-1"] summary').click(); await p.act('say', '[data-w="热闹"]'); await until(async () => (await heard(p)).includes('热闹'), 5000, '放出来');
  await p.act('badSnd', '[data-w="热闹"]'); await p.act('badSnd', '[data-w="学校"]'); await p.act('badSnd', '[data-w="学校"]'); await p.locator('[data-l="snd-2"] summary').click(); await p.act('badSnd', '[data-w="觉得"]');
  assert.match(await p.text('#sndtop'), /记下了 2 个/); assert.match(await p.text('[data-l="snd-1"] summary'), /✗ 1/); assert.equal((await p.get(YK)).stars, 7);
  await p.reload(); await p.waitForSelector('#tabs button'); await p.act('tab', '[data-v="set"]'); await p.getByText('试听全部词语').click(); assert.match(await p.text('#sndtop'), /记下了 2 个/);
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async t => { window.CP = t; } }, configurable: true }); }); await p.act('copySnd');
  assert.equal(await p.evaluate(() => window.CP), '读音不对的词 2 个（标准女声，2026-12-13）\n第 1 课：热闹 rè nao\n第 2 课：觉得 jué de');
  await p.evaluate(() => { Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true }); }); await p.act('copySnd'); assert.match(await p.locator('#sndtxt').inputValue(), /热闹 rè nao/); assert.ok(await p.locator('#sndtxt').isVisible(), '不让复制的浏览器，把字显示出来');
  await p.act('clearSnd'); await p.locator('#dlg-yes').click(); assert.match(await p.text('#sndtop'), /听到不对的/); assert.deepEqual(p.errs, []); await p.context().close();
});

test('语文：屏幕田字格里写，没声音也有提示', { timeout: 6e4 }, async () => {
  reset(); W.net.mode = '404'; const p = await openYw(yw({ write: 'screen' }), { width: 390, height: 844 }); await p.evaluate(() => { T.tts = 'stuck'; }); await goYw(p);
  await until(() => bad(p).isVisible(), 2e4, '提示'); W.net.mode = 'ok'; await p.getByText('🔊 再读一遍').click();
  await until(async () => (await heard(p)).length === 1, 8000, '读出来'); assert.equal(await bad(p).count(), 0); await p.context().close();
});

// ---- 英语单词、英语句子：同一个毛病 ----
const WS = [['apple', '苹果'], ['book', '书'], ['school', '学校'], ['water', '水']];
const ids = WS.map((_, i) => 'w' + i), en = { id: 'g1', date: YEST, wids: ids, stage: 0, last: YEST, due: DAY, hist: [{ d: YEST, r: 4, n: 4 }] };
const word = mode => ({ 'danci-xiaoben-v1': { v: 1, seq: 9, settings: { perDay: 10, accent: 'uk', mode, sfx: true, intervals: [1, 2, 4, 7, 15, 30], name: '', reps: 1, gap: 1 }, queue: [], groups: [en], words: Object.fromEntries(WS.map(([w, m], i) => ['w' + i, { w, m, gid: 'g1', right: 0, wrong: 0, err: null, last: YEST, u: '' }])), days: {}, stars: 3 } });
const sent = { 'juzi-v1': { v: 1, seq: 9, settings: { perDay: 5, mode: 'paper', ask: 'hear', sfx: true, intervals: [1, 2, 4, 7, 15, 30], reps: 1, gap: 1 }, queue: [], groups: [en], sents: Object.fromEntries(ids.map((id, i) => [id, { w: 'x', m: '句子', gid: 'g1', sid: '1-' + (i + 1), right: 0, wrong: 0, err: null, last: YEST }])), days: {}, stars: 3 } };

for (const [name, page, store] of [['英语单词', 'index.html', word('paper')], ['英语句子', 'juzi.html', sent]]) {
  test(`${name}：没声音就停住，修好接着报，一个不漏`, { timeout: 12e4 }, async () => {
    reset(); const p = await open(B, W.url + page + '?today=' + DAY, store); let yd = 'ok';
    await p.route('**/dictvoice**', r => yd === 'ok' ? r.fulfill({ path: M4A, contentType: 'audio/mp4' }) : r.abort());
    await p.waitForTimeout(400); await p.act('goRev');
    await until(async () => (await heard(p)).length >= 2, 3e4, '前 2 个'); yd = 'off'; await p.evaluate(() => { T.rec = 'bad'; T.tts = 'stuck'; });
    await until(() => bad(p).isVisible(), 4e4, '提示'); const at = await num(p); await sleep(5000); assert.equal(await num(p), at, '没往下走');
    yd = 'ok'; await p.evaluate(() => { T.rec = 'ok'; }); await p.act('fixSnd');
    await until(async () => (await heard(p)).length === 4, 4e4, '4 个都读完'); assert.equal(new Set(await heard(p)).size, 4); assert.deepEqual(p.errs, []); await p.context().close();
  });
}

test('声音日志顶上写着网址、网页版本、录音版本：截图一看就知道是不是新的', { timeout: 6e4 }, async () => {
  reset(); const YW = createRequire(import.meta.url)(join(ROOT, 'js/yuwen-core.js')), rv = YW.recVer(YW.readManifest(JSON.parse(readFileSync(join(ROOT, 'audio/manifest.json'), 'utf8'))));
  for (const page of ['yuwen.html', 'index.html', 'juzi.html']) {
    const p = await open(B, W.url + page + '?today=' + DAY, {}, { width: 390, height: 844 }); await p.act('tab', `[data-v="${page === 'yuwen.html' ? 'set' : 'settings'}"]`); for (let i = 0; i < 5; i++) await p.locator('[data-sndlog]').click();
    const t = await p.text('#sndlog'), ver = await p.evaluate(() => document.querySelector('meta[name=ver]').content); assert.ok(t.includes(new URL(W.url).host + '/' + page), page); assert.ok(t.includes('网页版本 ' + ver), page); assert.ok(!t.includes('today='), '网址后面的不写');
    if (page === 'yuwen.html') assert.ok(t.includes('录音版本 ' + rv), t); assert.ok(await p.evaluate(() => document.querySelector('#sndlog').scrollWidth <= innerWidth + 1), '不横向溢出'); assert.deepEqual(p.errs, []); await p.context().close();
  }
});

// ---- 读到一半离开、准备声音时离开（2026-12-17） ----
const cutOff = p => p.getByText('刚才没读完'), playing = (p, n) => until(async () => (await p.evaluate(() => T.played)) >= n, 1e4, '正在读');
const leave = async (p, ms = 800) => { await p.evaluate(() => T.leave(true)); await sleep(ms); await p.evaluate(() => T.leave(false)); await sleep(200); };
const PH = JSON.parse(readFileSync(join(ROOT, 'data/english-3a-guina.json'), 'utf8')).units[0].phrases.slice(0, 4).map(x => [x.w, x.m]);   // 归纳纸上的短语有自己的录音，才会有「正在准备声音」
const phrase = (gap, mode = 'paper') => { const o = structuredClone(word(mode)), k = 'danci-xiaoben-v1'; o[k].settings.gap = gap; PH.forEach(([w, m], i) => Object.assign(o[k].words['w' + i], { w, m })); return o; };
const juzi = gap => { const o = structuredClone(sent); o['juzi-v1'].settings.gap = gap; return o; };
const PAGES3 = [['语文', 'yuwen.html', gap => yw({ gap, reps: 2 }), goYw], ['英语单词', 'index.html', phrase, p => p.act('goRev')], ['英语句子', 'juzi.html', juzi, p => p.act('goRev')]];

for (const [name, page, store, go] of PAGES3) {
  test(`${name}：隔 0 秒，读到一半切出去再回来：显示「再读一遍」，点了就读，还是这个词；读完了才走的不提示`, { timeout: 6e4 }, async () => {
    reset(); const p = await open(B, W.url + page + '?today=' + DAY, store(0)); await p.waitForTimeout(400); await go(p);
    await playing(p, 1); await leave(p); assert.ok(await cutOff(p).isVisible(), '提示没读完'); assert.equal(await num(p), 1); const n = await p.evaluate(() => T.played); await sleep(1500); assert.equal(await p.evaluate(() => T.played), n, '没点之前不自己读');
    await p.getByText('🔊 再读一遍').click(); await until(async () => (await heard(p)).length >= 1, 8000, '读出来'); await sleep(300); assert.equal(await cutOff(p).count(), 0, '读了就不再提示'); assert.equal(await num(p), 1);
    await leave(p); assert.equal(await cutOff(p).count(), 0, '读完了才走的'); assert.deepEqual(p.errs, []); await p.context().close();
  });

  test(`${name}：「正在准备声音」时切出去：不在后台自己往下报；回来点一下，从第 1 个开始一个不漏`, { timeout: 9e4 }, async () => {
    reset(); const p = await open(B, W.url + page + '?today=' + DAY, store(1)); await p.waitForTimeout(400); W.net.mode = 'slow'; await go(p); await until(() => p.getByText('正在准备声音').isVisible(), 5000, '正在准备');
    await p.evaluate(() => T.leave(true)); W.net.mode = 'ok'; await sleep(name === '语文' ? 18000 : 1500); assert.equal(await p.evaluate(() => T.played), 0, '切出去的时候一声也不读'); assert.equal(await num(p), 0);
    await p.evaluate(() => T.leave(false)); const b = p.getByText('接着开始'); await until(() => b.isVisible(), 2e4, '「接着开始」'); assert.match(await p.text('#ses'), /声音准备好了/); await sleep(1000); assert.equal(await p.evaluate(() => T.played), 0, '回来了也等点一下');
    await b.click(); const all = name === '语文' ? 6 : 4, uniq = async () => [...new Set(await heard(p))]; await until(async () => (await uniq()).length === all, 5e4, '全部读完'); if (name === '语文') assert.deepEqual(await uniq(), L1); assert.deepEqual(p.errs, []); await p.context().close();
  });
}

for (const [name, page, store, go] of PAGES3) test(`${name}：准备声音时离开、回来退出、马上开始另一轮：旧的那轮准备好了，不会盖住新的`, { timeout: 6e4 }, async () => {
  reset(); const p = await open(B, W.url + page + '?today=' + DAY, store(0)); await p.waitForTimeout(400); W.net.mode = 'slow'; await go(p); await until(() => p.getByText('正在准备声音').isVisible(), 5000, '正在准备');
  await p.evaluate(() => { T.leave(true); T.leave(false); }); await p.act('quit'); W.net.mode = 'ok'; await go(p);
  await p.evaluate(() => { T.over = 0; new MutationObserver(() => { if (/声音准备好了/.test(document.querySelector('#ses').textContent)) T.over++; }).observe(document.querySelector('#ses'), { childList: true, subtree: true }); });   // 一闪而过也算
  await until(async () => (await heard(p)).length >= 1, 2e4, '新的一轮开始读'); await sleep(1500); assert.equal(await p.evaluate(() => T.over), 0, '旧的一轮盖上来过'); assert.equal(await num(p), 1); assert.deepEqual(p.errs, []); await p.context().close();
});

test('语文：自动报到最后一个词，读到一半切出去再回来：也有「再读一遍」', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw({}, L1.slice(0, 2))); await goYw(p); await until(async () => (await num(p)) === 2 && (await p.evaluate(() => T.played)) === 2, 2e4, '正在读最后一个'); await leave(p);
  assert.ok(await cutOff(p).isVisible()); await p.getByText('🔊 再读一遍').click(); await until(async () => (await heard(p)).length === 2, 8000, '读完'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('语文：田字格里写，读到一半切出去再回来：有「再读一遍」，写过的字还在', { timeout: 6e4 }, async () => {
  reset(); const p = await openYw(yw({ write: 'screen', reps: 2 }), { width: 390, height: 844 }); await goYw(p); await playing(p, 1); await leave(p); assert.ok(await cutOff(p).isVisible()); assert.ok(await p.locator('#hw svg').count(), '格子还在'); await p.context().close();
});

test('英语单词：打字，读到一半切出去再回来有提示，打的字还在；打对了往下走，提示不带到下一个词', { timeout: 6e4 }, async () => {
  reset(); const p = await open(B, W.url + 'index.html?today=' + DAY, phrase(0, 'type'), { width: 390, height: 844 }); await p.waitForTimeout(400); await p.act('goRev'); await playing(p, 1); await p.keyboard.type('a');
  await leave(p); assert.ok(await cutOff(p).isVisible()); assert.equal(await p.text('#typed'), 'a', '打的字还在'); await p.act('idk'); await sleep(200); assert.equal(await cutOff(p).count(), 0); assert.deepEqual(p.errs, []); await p.context().close();
});

test('英语单词：屏幕上打字，没声音也有提示，点一下能再读；打对了照样往下', { timeout: 9e4 }, async () => {
  reset(); const p = await open(B, W.url + 'index.html?today=' + DAY, word('type'), { width: 390, height: 844 }); let yd = 'off';
  await p.route('**/dictvoice**', r => yd === 'ok' ? r.fulfill({ path: M4A, contentType: 'audio/mp4' }) : r.abort());
  W.net.mode = '404'; await p.evaluate(() => { T.tts = 'stuck'; }); await p.act('goRev'); await until(() => bad(p).isVisible(), 3e4, '提示');
  yd = 'ok'; W.net.mode = 'ok'; await p.getByText('🔊 再读一遍').click(); await until(async () => (await heard(p)).length === 1, 8000, '读出来');
  await p.keyboard.type((await heard(p))[0]); await p.keyboard.press('Enter'); await until(async () => (await heard(p)).length === 2, 8000, '下一个词'); assert.deepEqual(p.errs, []); await p.context().close();
});
