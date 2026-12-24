// 打字练习（dazi.html）在真浏览器里打一遍。孩子用电脑练，所以 WebKit（Safari）和 Chromium（Chrome、Edge）都测
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { launch, open, serve, until } from './kit.mjs';

const K = 'dazi-v1', R = 'dazi-v1-run', LAND = { width: 1024, height: 768 }, PORT = { width: 768, height: 1024 }, PC = { width: 1366, height: 650 };
let site, B = {};
before(async () => { site = await serve(); B.webkit = await launch(); try { B.chromium = await chromium.launch(); } catch (e) { console.log('没装 Chromium，只测 WebKit'); } });
after(async () => { for (const b of Object.values(B)) await b.close(); site?.close(); });

const mine = (...arts) => ({ [K]: { v: 1, settings: { sfx: true, shift: false }, seq: 9, best: {}, arts: arts.map((a, i) => ({ id: 'my-' + (i + 1), title: 'T' + (i + 1), lang: 'en', source: 'paste', at: '2026-12-23', ...a })) } });
async function page(t, { store = {}, size = PC, eng = 'webkit' } = {}) {
  const p = await open(B[eng], site.url + 'dazi.html', store, size);
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  p.setDefaultTimeout(8000); await p.locator('[data-id="en-1-p"]').waitFor();
  return p;
}
const go = async (p, id) => { const v = id.split('-')[0]; await p.act('tab', `[data-v="${v}"]`); await p.act('go', `[data-id="${id}"]`); await p.locator('#rows .c.cur').waitFor(); };
const CODE = { ' ': 'Space', '-': 'Minus', '=': 'Equal', ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash' };
const code = c => (/[a-z]/i.test(c) ? 'Key' + c.toUpperCase() : /\d/.test(c) ? 'Digit' + c : CODE[c]);
const type = async (p, s) => { for (const c of s) await p.keyboard.press(code(c)); };
const at = p => p.evaluate(() => [...document.querySelectorAll('#rows .c')].findIndex(x => x.classList.contains('cur')));
const done = p => p.evaluate(() => [...document.querySelectorAll('#rows .c.done')].map(x => x.textContent).join(''));
const tar = p => p.evaluate(() => [...document.querySelectorAll('#kb .tar')].map(x => x.dataset.k).sort((a, b) => a.length - b.length));
const finger = async p => { await settle(p); return p.evaluate(() => [...document.querySelectorAll('#hands [data-f]')].filter(x => !x.getAttribute('d')).map(x => +x.dataset.f)); };
const settle = p => p.evaluate(() => new Promise(ok => { let a = ''; const f = () => { const b = document.querySelector('#act').getAttribute('d'); if (b && b === a) ok(); else { a = b; requestAnimationFrame(() => requestAnimationFrame(f)); } }; f(); }));

for (const eng of ['webkit', 'chromium']) {
  test(`${eng}：按对前进，按错不动；错的字母变红、按错的键闪红`, async t => {
    if (!B[eng]) return t.skip('没装');
    const p = await page(t, { eng }); await go(p, 'zh-1');
    assert.equal(await p.text('#ready'), '按一下键盘上的任意键开始'); assert.equal(await p.text('#name'), '语文 第 1 课 词语'); assert.equal(await p.text('#mode'), '拼音模式');
    assert.ok(await p.evaluate(() => document.body.classList.contains('in-ses')));   // fresh.js 看到它就不刷新
    await p.keyboard.press('Enter'); assert.equal(await p.locator('#ready').isVisible(), false); assert.equal(await at(p), 0);
    await type(p, 'shan'); assert.equal(await at(p), 4); assert.equal(await done(p), 'shān');
    await p.keyboard.press('KeyX');
    assert.deepEqual(await p.evaluate(() => [document.querySelector('.c.bad').textContent, getComputedStyle(document.querySelector('.c.bad')).color, document.querySelector('#kb .wrong').dataset.k]), ['p', 'rgb(216, 64, 58)', 'x']);
    assert.equal(await at(p), 4); await type(p, 'po'); assert.equal(await at(p), 6); assert.equal(await p.locator('.c.bad').count(), 0);
    await type(p, 'x'); assert.equal(await at(p), 6, '词和词之间要按空格'); await type(p, ' x'); assert.equal(await at(p), 8);
  });

  test(`${eng}：一行打完往上滚一行；一直只看得到两行，正在打的在上面`, async t => {
    if (!B[eng]) return t.skip('没装');
    const p = await page(t, { eng, size: PORT }); await go(p, 'en-1-f');
    const rows = () => p.evaluate(() => { const v = document.querySelector('#view').getBoundingClientRect(), r = [...document.querySelectorAll('#rows .r')], h = r[0].offsetHeight, c = document.querySelector('.c.cur').closest('.r'); return { two: Math.abs(v.height - 2 * h) <= 3, i: r.indexOf(c), top: Math.round(c.getBoundingClientRect().top - v.top), n: r.length }; });
    assert.deepEqual(await rows(), { two: true, i: 0, top: 1, n: 5 });
    await type(p, 'this is my goal.'); assert.equal((await rows()).i, 0, '换行前也要按空格');
    const t0 = await p.evaluate(() => getComputedStyle(document.querySelector('#rows')).transitionDuration); assert.equal(t0, '0.3s');
    await type(p, ' '); await p.waitForTimeout(450); assert.deepEqual(await rows(), { two: true, i: 1, top: 1, n: 5 });
  });

  test(`${eng}：一节打完出成绩，最好成绩记在卡片上`, async t => {
    if (!B[eng]) return t.skip('没装');
    const p = await page(t, { eng, store: mine({ text: 'Hi, Tom.' }) }); await go(p, 'my-1');
    await type(p, 'hi, tox'); await type(p, 'm.'); await p.locator('#end .box').waitFor();
    assert.match(await p.text('#end'), /打完啦！.*一次按对 87% .*用时 0 分 \d+ 秒 每分钟 \d+ 个字母 .*下次多留意：M .*再来一遍 换一篇/); assert.equal(await p.getAttribute('#end .st', 'aria-label'), '2 颗星');
    assert.deepEqual((await p.get(K)).best, { 'my-1': { 0: { a: 87, s: 2 } } });
    await p.act('leave', '.btn'); assert.match(await p.text('.grid .card'), /T1 5 个字母 最好 87% ⭐⭐ 再打一遍/); assert.equal(await p.evaluate(() => document.body.className), '');
  });
}

for (const size of [LAND, PORT, PC, { width: 1280, height: 720 }, { width: 1440, height: 900 }, { width: 1920, height: 1080 }]) test(`${size.width}×${size.height}：两行字、键盘、两只手完整显示，不用滚动`, async t => {
  const p = await page(t, { size });
  for (const id of ['zh-1', 'en-1-s']) {
    await go(p, id);
    const m = await p.evaluate(() => { const r = s => document.querySelector(s).getBoundingClientRect(), k = r('#kb'), v = r('#view'), b = r('#prog'), d = document.documentElement, s = document.querySelector('#kb').getScreenCTM().a; return { fit: k.left >= 0 && k.right <= innerWidth && k.bottom <= innerHeight + .5 && v.top >= b.bottom && k.top >= v.bottom - .5, still: d.scrollHeight <= innerHeight && d.scrollWidth <= innerWidth, w: 1000 * s, h: 452 * s, k: k.height, head: [...document.querySelectorAll('#play header button, #play .mode')].every(x => x.hidden || x.getBoundingClientRect().right <= innerWidth) }; });
    assert.ok(m.fit && m.still && m.head, JSON.stringify(m)); assert.ok(m.w >= Math.min(700, size.width * .9), '键盘不能太小 ' + m.w); assert.ok(m.h <= m.k + 1);
    await p.act('leave');
  }
});

// 标准指法，另外写一份来对：0–4 左手小指到拇指，5–9 右手拇指到小指
const WANT = { 0: '1qaz', 1: '2wsx', 2: '3edc', 3: '45rtfgvb', 5: ' ', 6: '67yuhjnm', 7: '8ik,', 8: '9ol.', 9: "0-=p;'/" };
const fingerOf = c => +Object.keys(WANT).find(k => WANT[k].includes(c));
for (const size of [LAND, PORT]) test(`每个键：变绿的键、伸过去的手指都对，指尖真的到了（${size.width}×${size.height}）`, { timeout: 6e4 }, async t => {
  const text = "qwertyuiop asdfghjkl zxcvbnm 1234567890-=;',./", p = await page(t, { size, store: mine({ text }) }); await go(p, 'my-1');
  for (const c of text) {
    assert.deepEqual(await tar(p), [c]); assert.deepEqual(await finger(p), [fingerOf(c)], c);
    const hit = await p.evaluate(() => { const a = document.querySelector('#act'), k = document.querySelector('#kb .tar rect').getBBox(), n = []; for (let x = k.x + 2; x < k.x + k.width; x += 4) for (let y = k.y + 2; y < k.y + k.height; y += 4) n.push(a.isPointInFill(new DOMPoint(x, y))); return n.filter(Boolean).length; });
    assert.ok(hit > 8, `「${c}」指尖没到，${hit}`); await type(p, c);
  }
  await p.locator('#end .box').waitFor(); assert.match(await p.text('#end'), /一次按对 100%/);
});

test('别的手指留在基准键上；手指是一步一步移过去的', async t => {
  const p = await page(t, { store: mine({ text: 'ap' }) }); await go(p, 'my-1'); await settle(p);
  const tips = () => p.evaluate(() => ['a', 's', 'd', 'f', 'j', 'k', 'l', ';'].map(k => { const r = document.querySelector(`#kb [data-k="${k}"] rect`).getBBox(), q = new DOMPoint(r.x + r.width / 2, r.y + r.height / 2 + 17); return [...document.querySelectorAll('#hands [data-f], #act')].some(f => f.getAttribute('d') && f.isPointInFill(q)); }));
  assert.deepEqual(await tips(), Array(8).fill(true));
  const seen = await p.evaluate(async () => { const s = new Set(); document.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyA', bubbles: true })); for (let i = 0; i < 25; i++) { s.add(document.querySelector('#act').getAttribute('d')); await new Promise(requestAnimationFrame); } return s.size; });
  assert.ok(seen > 4, '画了 ' + seen + ' 步'); assert.deepEqual((await tips()).slice(0, 7), Array(7).fill(true));
});

test('打到一半刷新、退出：显示「接着打」，回到同一个位置；转屏也不丢', async t => {
  const p = await page(t, { size: LAND }); await go(p, 'zh-2'); await type(p, 'hongxiang zhen'); const pos = await at(p); assert.equal(pos, 14);
  await p.setViewportSize(PORT); await p.waitForTimeout(300); assert.equal(await at(p), pos); assert.equal(await done(p), 'hōngxiǎng zhèn'); assert.equal(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await p.setViewportSize(LAND); await p.waitForTimeout(300); assert.equal(await at(p), pos);
  await p.reload(); await p.locator('[data-id="zh-2"]').waitFor();   // 刷新后还在语文这一栏
  assert.equal(await p.text('[data-id="zh-2"]'), '接着打'); await p.act('go', '[data-id="zh-2"]'); assert.equal(await at(p), pos); assert.equal(await done(p), 'hōngxiǎng zhèn');
  await type(p, 'y'); assert.equal(await at(p), pos + 1); await p.act('leave'); await p.act('go', '[data-id="zh-2"]'); assert.equal(await at(p), pos + 1);
  await p.act('again'); assert.equal(await at(p), 0); assert.equal(await p.locator('#ready').isVisible(), true);
});

test('开着拼音输入法、大小写锁定都认得出；空格不滚动页面；Command、Control 组合键不拦；按住不放不连着打', async t => {
  const p = await page(t, { store: mine({ text: 'ab cd' }) }); await go(p, 'my-1');
  const key = o => p.evaluate(o => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o }); document.dispatchEvent(e); return e.defaultPrevented; }, o);
  assert.equal(await key({ code: 'KeyA', key: 'Process', isComposing: true }), true); assert.equal(await at(p), 1);
  await key({ code: 'KeyB', key: 'ㄅ' }); assert.equal(await at(p), 2);
  for (const o of [{ metaKey: true }, { ctrlKey: true }, { altKey: true }]) assert.equal(await key({ code: 'Space', key: ' ', ...o }), false); assert.equal(await at(p), 2);
  assert.equal(await key({ code: 'Space', key: ' ' }), true); assert.equal(await at(p), 3);
  await key({ code: 'KeyC', key: 'C' }); assert.equal(await key({ code: 'KeyD', key: 'd', repeat: true }), true); assert.equal(await at(p), 4);
});

test('大写要按 Shift：打开后没按不算对，另一只手的小指去按 Shift；平时不用按', async t => {
  const p = await page(t, { store: mine({ text: 'Tom? Pig' }) }); await go(p, 'my-1');
  await type(p, 't'); assert.equal(await at(p), 1); await p.act('again');
  await p.act('shift'); assert.equal((await p.get(K)).settings.shift, true); assert.equal(await p.text('#shift'), '大写要按 Shift：开');
  assert.deepEqual(await tar(p), ['t', 'SR']); assert.deepEqual(await finger(p), [3, 9]);
  assert.ok(await p.evaluate(() => { const r = document.querySelector('#kb [data-k="SR"] rect').getBBox(), a = document.querySelector('#act2'); for (let x = r.x; x < r.x + r.width; x += 5) if (a.isPointInFill(new DOMPoint(x, r.y + r.height / 2))) return true; return false; }));
  await type(p, 'tt'); assert.equal(await at(p), 0); await p.keyboard.press('Shift+KeyT'); assert.equal(await at(p), 1);
  await p.keyboard.press('Shift+KeyO'); assert.equal(await at(p), 1, '小写不用按 Shift'); await type(p, 'om'); assert.deepEqual(await tar(p), ['/', 'SL']); assert.deepEqual(await finger(p), [0, 9]);
});

test('拼音：V 键角上有小 ü；进度条跟着走；打字时只改动过的一两格', async t => {
  const p = await page(t); await go(p, 'zh-1'); assert.equal(await p.locator('#kb .uu').isVisible(), true);
  const n = await p.evaluate(async () => { let n = 0; const o = new MutationObserver(l => { n += new Set(l.map(x => x.target).filter(x => x.matches('.c'))).size; }); o.observe(document.querySelector('#rows'), { attributes: true, subtree: true, childList: true }); const f = c => document.dispatchEvent(new KeyboardEvent('keydown', { code: c, bubbles: true })); f('KeyS'); f('KeyH'); await new Promise(r => setTimeout(r, 50)); o.disconnect(); return n; });
  assert.ok(n <= 3, '改动了 ' + n + ' 处'); assert.ok(await p.evaluate(() => parseFloat(document.querySelector('#prog i').style.width) > 1));
  await p.act('leave'); await p.act('tab', '[data-v="en"]'); await go(p, 'en-1-p'); assert.equal(await p.locator('#kb .uu').isVisible(), false);
});

test('光标：停在 i、l 这种窄字母上，下划线也看得清，对着字母正中', async t => {
  const p = await page(t, { store: mine({ text: 'il w' }) }); await go(p, 'my-1');
  for (const c of 'il w') {
    const m = await p.evaluate(() => { const c = document.querySelector('.c.cur'), s = getComputedStyle(c, '::after'); return { w: parseFloat(s.width), mid: parseFloat(s.left) + (s.transform === 'none' ? parseFloat(s.width) / 2 : 0) - c.getBoundingClientRect().width / 2 }; });
    assert.ok(m.w >= 14, `「${c}」下面只有 ${m.w} 宽`); assert.ok(Math.abs(m.mid) < 3, '偏了 ' + m.mid); await type(p, c);
  }
});

test('没有接键盘：过 5 秒说可以点屏幕；点屏幕上的键能打，提醒练指法要接键盘', async t => {
  const p = await page(t, { store: mine({ text: 'Tom' }) }); await go(p, 'my-1'); assert.doesNotMatch(await p.text('#ready'), /没反应/);
  await p.getByText('键盘没反应？点屏幕上的键也能练').waitFor({ timeout: 7000 });
  const tap = k => p.locator(`#kb [data-k="${k}"] text`).first().tap({ force: true });
  await tap('t'); assert.equal(await at(p), 1); assert.equal(await p.text('#toast'), '这样只能认键，练指法要接键盘'); await tap('x'); assert.equal(await at(p), 1); await tap('o'); await tap('m');
  await p.waitForTimeout(300); assert.equal(await p.locator('#end .box').isVisible(), true, '最后一下不会点到成绩框里的按钮'); await p.act('leave', '.btn'); assert.equal(await p.locator('#play').isVisible(), false);
});

test('电脑上用鼠标点：点完按钮接着按空格，不会又点一次按钮；鼠标点完最后一个键，成绩框还在', async t => {
  if (!B.chromium) return t.skip('没装');
  const p = await page(t, { eng: 'chromium', store: mine({ text: 'a b' }) }); await p.click('#tabs [data-v="my"]'); await p.click('[data-id="my-1"]');
  await p.click('#shift'); await type(p, 'a b'); assert.equal((await p.get(K)).settings.shift, true); await p.locator('#end .box').waitFor();
  await p.click('#end [data-a="again"]'); await type(p, 'a '); assert.equal(await at(p), 2); await p.locator('#kb [data-k="b"] rect').first().scrollIntoViewIfNeeded(); const b = await p.locator('#kb [data-k="b"]').first().boundingBox();
  await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(200); assert.equal(await p.locator('#end .box').isVisible(), true);
});

test('停手超过 5 秒的时间不算', async t => {
  const p = await page(t, { store: mine({ text: 'abcd' }) }); await go(p, 'my-1');
  await p.evaluate(() => { let T = 1000; performance.now = () => T; window.jump = ms => { T += ms; }; });
  for (const [c, ms] of [['a', 1000], ['b', 6e5], ['c', 2000], ['d', 0]]) { await type(p, c); await p.evaluate(ms => jump(ms), ms); }
  await p.locator('#end .box').waitFor(); assert.match(await p.text('#end'), /用时 0 分 8 秒 每分钟 30 个字母/);
});

test('分两节的文章：打完一节有「下一节」；退出后从没打的那一节接着', async t => {
  const one = 'Aaaa bbbb cccc dddd eeee ffff gggg hhhh iiii jjjj. ', p = await page(t, { store: mine({ text: one.repeat(6).trim() }) });
  await go(p, 'my-1'); assert.equal(await p.text('#name'), 'T1（1 / 2）'); await type(p, one.repeat(5).trim().toLowerCase()); await p.locator('#end .box').waitFor();
  assert.match(await p.text('#end .row'), /^下一节 再来一遍 换一篇$/); await p.act('leave', '.btn'); assert.match(await p.text('.grid .card'), /打完 1 \/ 2 节 接着打/);
  await p.act('go', '[data-id="my-1"]'); assert.equal(await p.text('#name'), 'T1（2 / 2）'); await type(p, one.trim().toLowerCase()); await p.locator('#end .box').waitFor();
  assert.equal(await p.locator('#end [data-a="nextSec"]').count(), 0); await p.waitForTimeout(700); await p.keyboard.press('Enter'); assert.equal(await p.locator('#end').isVisible(), false); assert.equal(await at(p), 0);
});

test('加英文文章：自动认出英文，弯引号换成键盘上的，存好就能打；没名字不给存', async t => {
  const p = await page(t); await p.act('tab', '[data-v="my"]'); await p.act('add'); assert.ok(await p.evaluate(() => document.body.classList.contains('in-ses')));
  await p.locator('#txt').fill('“It’s me — Tom.”'); assert.equal(await p.text('#lang .on'), '英文'); await p.act('next'); assert.equal(await p.text('#toast'), '给文章起个名字');
  await p.locator('#ttl').fill('Me'); await p.act('next'); assert.equal((await p.get(K)).arts[0].text, '"It\'s me - Tom."'); await p.act('go', '[data-id="my-1"]'); await type(p, "'it's me - tom.'"); await p.locator('#end .box').waitFor();
});

test('加中文文章：一定先校对；多音字标黄；点字换读音、自己输入；存的是校对过的，以后不再重新注', async t => {
  const p = await page(t); await p.act('tab', '[data-v="my"]'); await p.act('add'); await p.locator('#ttl').fill('春天');
  await p.locator('#txt').fill('他慢慢地走在大地上，\n一只小猫长大了。'); assert.equal(await p.text('#next'), '下一步：校对拼音'); await p.act('next'); await p.locator('.zi').first().waitFor();
  assert.equal(await p.get(K), null, '没校对完不存'); assert.equal((await p.locator('.zi i').allInnerTexts()).join(' '), 'tā màn màn de zǒu zài dà dì shàng yī zhī xiǎo māo zhǎng dà le');
  assert.equal((await p.locator('.zi.poly b').allInnerTexts()).join(''), '地地只长了');
  await p.locator('.zi.poly').nth(3).click(); assert.match(await p.text('#modal'), /「长」读什么？.*zhǎng.*cháng|「长」读什么？.*cháng.*zhǎng/); await p.act('usePy', '[data-v="cháng"]'); assert.equal(await p.locator('.zi.poly').nth(3).locator('i').innerText(), 'cháng');
  await p.locator('.zi.poly').nth(3).click(); await p.locator('#py').fill('重'); await p.act('usePy', ':not([data-v])'); assert.match(await p.text('#toast'), /读音不对/); await p.locator('#py').fill('zhang3'); await p.locator('#py').press('Enter'); assert.equal(await p.locator('.zi.poly').nth(3).locator('i').innerText(), 'zhǎng');
  await p.locator('.zi').first().click(); await p.locator('#py').fill('ta4'); await p.act('usePy', ':not([data-v])'); await p.act('proofSave');
  const a = (await p.get(K)).arts[0]; assert.equal(a.text, '他慢慢地走在大地上，\n一只小猫长大了。'); assert.match(a.pinyin, /^tà\|màn/);
  await p.reload(); await p.act('go', '[data-id="my-1"]'); assert.match((await p.text('#rows .r >> nth=0')).replace(/ /g, ''), /^tà他/); assert.equal(await p.evaluate(() => !!self.pinyinPro), false, '打字时不用加载注音工具');
  await type(p, 'ta manmande zou'); assert.equal(await done(p), 'tà mànmànde zǒu');
});

test('改名、重新校对、删除（要再确认一次）', async t => {
  const p = await page(t, { store: mine({ lang: 'zh', title: '春', text: '大地', pinyin: 'dà de' }) }); await p.act('tab', '[data-v="my"]');
  await p.act('rename'); await p.locator('#nm').fill('秋'); await p.act('renameOk'); assert.match(await p.text('.grid'), /秋/);
  await p.act('reproof'); await p.locator('.zi').nth(1).click(); await p.act('usePy', '[data-v="dì"]'); await p.act('proofSave'); assert.equal((await p.get(K)).arts[0].pinyin, 'dà dì'); assert.equal((await p.get(K)).arts.length, 1);
  await p.act('del'); assert.match(await p.text('#dlg-msg'), /删除「秋」/); await p.locator('#dlg-no').click(); assert.equal((await p.get(K)).arts.length, 1); await p.act('del'); await p.locator('#dlg-yes').click(); await until(async () => !(await p.get(K)).arts.length, 3000, '删掉');
});

test('名字和正文里的网页代码只当文字显示', async t => {
  const X = '<img src=x onerror=alert(1)>', p = await page(t, { store: mine({ title: X, text: X }, { title: X, lang: 'zh', text: '山坡' + X, pinyin: 'shān pō' }) }), box = []; p.on('dialog', d => { box.push(d.message()); d.dismiss(); });
  const clean = async () => assert.equal(await p.locator('img').count(), 0);
  await p.act('tab', '[data-v="my"]'); assert.equal(await p.locator('.grid h3').first().innerText(), X); await clean();
  for (const id of ['my-1', 'my-2']) { await p.act('go', `[data-id="${id}"]`); assert.equal(await p.locator('#name').innerText(), X); assert.ok((await p.locator('#rows').textContent()).replace(/\s/g, '').includes('src=x')); await clean(); await p.act('leave'); }
  await p.act('reproof'); await clean(); assert.match(await p.text('.proof'), /<img ?src=x|< ?img/); await p.act('proofBack'); await p.act('del'); assert.ok((await p.text('#dlg-msg')).includes(X)); await clean(); await p.locator('#dlg-no').click();
  await p.act('add'); await p.locator('#ttl').fill(X); await p.locator('#txt').fill(X); await p.act('next'); await until(async () => (await p.get(K)).arts.length === 3, 3000, '存好'); await clean(); assert.deepEqual(box, []);
});

test('存着的内容坏了：不覆盖，页面上说明白；字照样能打', async t => {
  const p = await page(t, { store: { [K]: '{坏的' } }); assert.equal(await p.text('#warn'), '这次进度存不下来，请告诉家长。');
  await go(p, 'zh-1'); await type(p, 'shanpo'); assert.equal(await at(p), 6); assert.equal(await p.locator('#warn').isVisible(), true); await p.act('leave'); await p.act('tab', '[data-v="set"]'); await p.act('opt', '[data-k="sfx"][data-v="false"]');
  assert.equal(await p.evaluate(k => localStorage.getItem(k), K), '{坏的'); assert.equal(await p.get(R), null);
});

test('首页「英语句子、英语句型」下面有打字练习，点进来能打，能回去', async t => {
  const p = await open(B.webkit, site.url + 'index.html', {}, PC); t.after(() => p.context().close());
  assert.deepEqual(await p.locator('a.ywl').evaluateAll(a => a.slice(0, 3).map(x => x.getAttribute('href'))), ['juzi.html', 'juxing.html', 'dazi.html']);
  assert.match(await p.text('a[href="dazi.html"]'), /⌨️ ?打字练习 拼音、英文、课文都能练 · 也能打自己的文章/);
  await p.locator('a[href="dazi.html"]').click(); await p.locator('[data-id="en-1-p"]').waitFor(); assert.equal(await p.locator('.sec').count(), 9); await p.locator('.back').click(); await p.locator('a[href="dazi.html"]').waitFor();
});
