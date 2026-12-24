// 收集箱的「加课文」，用苹果的 WebKit 从头走到尾：加课文 → 打字 → 听写 / 句子 → 第二天复习。node --test tests/e2e/kewen.e2e.mjs
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { launch, open, serve, until } from './kit.mjs';

const DK = 'dazi-v1', YK = 'yuwen-tingxie-v1', JK = 'juzi-v1';
const LAND = { width: 1024, height: 768 }, PORT = { width: 768, height: 1024 }, PHONE = { width: 390, height: 844 };
let site, browser;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const ZH = '秋天的雨，是一把钥匙。\n小草长大了，树叶都黄了。它带着清凉和温柔，把秋天的大门打开了。';
const EN = 'I get up at seven. I go to school by bus.\nWe read books in class. I like my day.';
const EVIL = '<img src=x onerror=alert(1)>';

const SJ = (store = {}, size = LAND) => open(browser, site.url + 'shouji.html', store, size);
const flat = async (p, what) => assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), what + '：要左右滑');
const sizes = async (p, what) => { const v = p.viewportSize(); for (const s of [LAND, PORT, PHONE]) { await p.setViewportSize(s); await flat(p, `${what} ${s.width}×${s.height}`); } await p.setViewportSize(v); };
// 填名字和文字。中文走到校对拼音那一步，英文直接存好
async function fill(p, title, text, lang) {
  await p.locator('#ttl').fill(title); await p.locator('#txt').fill(text);
  assert.match(await p.text('#cnt'), lang === 'zh' ? /认出来是中文/ : /认出来是英文/); assert.equal(await p.text('#next'), lang === 'zh' ? '下一步：校对拼音' : '存好');
  await p.locator('#next').click();
  await p.locator(lang === 'zh' ? '.proof .zi' : '#saved').first().waitFor();
}
const addZh = async (p, title, text) => { await fill(p, title, text, 'zh'); await p.act('proofSave'); await p.locator('#saved').waitFor(); };
const addEn = (p, title, text) => fill(p, title, text, 'en');
// 打字：照这一节要按的键一个一个按，有下一节就接着打
const CODE = { ' ': 'Space', '-': 'Minus', '=': 'Equal', ';': 'Semicolon', "'": 'Quote', ',': 'Comma', '.': 'Period', '/': 'Slash' };
const code = c => (/[a-z]/i.test(c) ? 'Key' + c.toUpperCase() : /\d/.test(c) ? 'Digit' + c : CODE[c]);
async function typeAll(p, id = 'my-1') {
  let secs = 0;
  for (;;) {
    await p.locator('#rows .c.cur').waitFor();
    const keys = await p.evaluate(([id, i]) => DZ.keyString(DZ.article(JSON.parse(localStorage.getItem('dazi-v1')).arts.find(a => a.id === id)).secs[i].blocks), [id, secs]); secs++;
    for (const c of keys) await p.keyboard.press(code(c));
    await p.locator('#end .box').waitFor();
    if (!(await p.locator('#end [data-a="nextSec"]').count())) return secs;
    await p.act('nextSec');
  }
}
// 语文听写：把眼前这一轮写完（和 plan.e2e.mjs 里的一样）
async function write(p, wrong = []) {
  if (await p.locator('#ses [data-a="lookOk"]').count()) await p.act('lookOk');
  while (!(await p.locator('#ses .chk').count())) { await p.locator('#ses [data-a="next"]').waitFor(); await p.act('next'); }
  const ws = await p.locator('.crow .cw').allInnerTexts();
  for (const w of wrong) await p.locator('.crow', { hasText: w }).click();
  await p.act('finish'); await p.locator('#ses .res-h').waitFor(); return ws;
}
// 英语句子：新句子先一句一句学，再在本子上默，对答案
async function sentences(p, fresh) {
  if (fresh) { while (await p.locator('#ses [data-a="lnext"]').count()) { await p.act('lnext'); await p.waitForTimeout(60); } await p.locator('#ses [data-a="startTest"]').waitFor(); await p.act('startTest'); }
  await p.locator('#ses [data-a="pnext"]').waitFor();
  while (!(await p.locator('#ses .chk').count())) { await p.locator('#ses [data-a="pnext"]').waitFor(); await p.act('pnext'); await p.waitForTimeout(60); }
  const all = await p.locator('#ses .crow .en').allInnerTexts(); await p.act('checked'); await p.locator('#ses .res-h').waitFor(); return all;
}
const wdText = (p, sel = '.wd') => p.locator(sel).evaluateAll(a => a.map(b => [...b.querySelectorAll('b')].map(x => x.textContent).join('')));
const pickWord = async (p, w) => { const i = (await wdText(p)).indexOf(w); assert.ok(i >= 0, '课文里没分出「' + w + '」'); await p.locator('.wd').nth(i).click(); };

test('验收 4：加一篇中文——认出是中文、校对拼音、存好就有按钮；打字能打完；点 5 个词去听写，从头听写到结束，第二天出现复习', { timeout: 18e4 }, async () => {
  const p = await SJ(), sent = []; p.on('request', r => { if (r.method() !== 'GET') sent.push(r.method() + ' ' + r.url()); });
  assert.equal(await p.text('#tab .on'), '📖 加课文'); assert.equal(await p.text('.scan'), '点一下文字框，在弹出的菜单里选「扫描文本」，对准课本，点「插入」。');
  assert.ok(await p.evaluate(() => { const s = document.querySelector('.scan').getBoundingClientRect(), t = document.querySelector('#txt').getBoundingClientRect(); return s.bottom <= t.top + 1 && t.top - s.bottom < 24; }), '这句话紧挨着文字框');
  await p.locator('#next').click(); assert.match(await p.text('#toast'), /先给课文起个名字/);
  await fill(p, '秋天的雨', ZH, 'zh');
  // 校对拼音：和打字练习里是同一套。把「长」改成 cháng，后面听写要用这个读音
  assert.match(await p.text('#view'), /标黄的字有好几种读音/); assert.ok(await p.locator('.zi.poly').count() > 0); await sizes(p, '校对拼音');
  const chang = p.locator('.zi', { has: p.locator('b', { hasText: '长' }) }); await chang.click(); await p.locator('#py').fill('chang2'); await p.locator('#modal [data-a="usePy"]:not([data-v])').click();
  assert.equal(await chang.locator('i').innerText(), 'cháng'); assert.ok(await p.evaluate(() => document.body.classList.contains('in-ses')), '校对到一半不自己刷新');
  await p.act('proofSave'); await p.locator('#saved').waitFor();
  assert.match(await p.text('#saved'), /「秋天的雨」存好了 现在就能练： ⌨️ 打字练习 ✏️ 语文听写/); await sizes(p, '存好了');
  let d = await p.get(DK); assert.equal(d.arts.length, 1); assert.deepEqual([d.arts[0].id, d.arts[0].title, d.arts[0].lang, d.arts[0].text, d.arts[0].source], ['my-1', '秋天的雨', 'zh', ZH, 'shouji']); assert.match(d.arts[0].pinyin, /cháng dà|cháng\|dà/);
  assert.deepEqual(sent, [], '课文只存在这台设备上，不上传');
  assert.deepEqual(await p.evaluate(() => Object.keys(localStorage).filter(k => !/^(dazi-v1|put)$/.test(k))), [], '只写了打字练习那一份，没有另存');

  // 打字练习：直接开始打这一篇，打到底
  await p.locator('#saved a[href="dazi.html#go=my-1"]').click(); await p.waitForURL(/dazi\.html/); await p.locator('#rows .c.cur').waitFor();
  assert.match(await p.text('#name'), /^秋天的雨/); assert.equal(await p.text('#mode'), '拼音模式');
  const secs = await typeAll(p); d = await p.get(DK); assert.equal(Object.keys(d.best['my-1']).length, secs, '每一节都有成绩'); assert.match(await p.text('#end'), /打完啦/);
  await p.act('leave', '.btn'); assert.match(await p.text('#app'), /秋天的雨/, '回到「我的文章」，就是这一篇');

  // 语文听写：先把课文显示出来点词
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').waitFor(); assert.match(await p.text('#arts'), /秋天的雨 中文 · \d+ 个字/);
  await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); assert.match(await p.text('#view'), /「秋天的雨」听写哪些词？/); assert.equal(await p.text('#pn'), '还没有选');
  assert.equal(await p.locator('.wd', { has: p.locator('b', { hasText: '长' }) }).locator('i').first().innerText(), 'cháng', '拼音是校对过的');
  const all = await wdText(p), want = ['钥匙', '小草', '长大', '树叶', '大门'].filter(w => all.includes(w)); assert.equal(want.length, 5, '分出来的词：' + all.join(' '));
  for (const w of want) await pickWord(p, w);
  assert.equal(await p.text('#pn'), '选了 5 个：' + want.join('、')); await sizes(p, '点词');
  // 「小草」「长大」挨着，两个都选了：各算各的，中间出来一个 ＋
  assert.equal(await p.locator('.seam').count(), 1); assert.equal(await p.text('.seam'), '＋');
  // 「清凉」被分成了两个字：两个都点上，点中间的 ＋ 连成一个词；再点（✂）分开；再点一下字就去掉
  await pickWord(p, '清'); await pickWord(p, '凉'); assert.equal(await p.locator('.seam').count(), 2); assert.match(await p.text('#pn'), /选了 7 个/);
  const seam = p.locator(`.seam[data-i="${await p.locator('.wd').nth((await wdText(p)).indexOf('凉')).getAttribute('data-i')}"]`);
  await seam.click(); assert.match(await p.text('#pn'), /选了 6 个：.*清凉/); assert.equal(await seam.innerText(), '✂'); await sizes(p, '连成一个词');
  await seam.click(); assert.match(await p.text('#pn'), /选了 7 个/);
  await pickWord(p, '清'); await pickWord(p, '凉'); assert.equal(await p.text('#pn'), '选了 5 个：' + want.join('、')); assert.equal(await p.locator('.seam').count(), 1);
  await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/);
  d = await p.get(DK); assert.deepEqual(d.arts[0].words.map(x => x[0]), want); assert.equal(d.arts[0].words.find(x => x[0] === '长大')[1], 'cháng dà');

  // 语文听写页：单独成一课「我的课文 · 秋天的雨」，问一句就开始，从头听写到结束
  await p.locator('#dlg-yes').waitFor(); assert.equal(await p.text('#dlg-msg'), '「我的课文 · 秋天的雨」有 5 个新词。现在开始吗？'); assert.equal(await p.evaluate(() => location.hash), '');
  await p.locator('#dlg-yes').click(); await p.locator('#ses [data-a="lookOk"]').waitFor(); assert.match(await p.text('#ses'), /cháng dà/, '看一遍的时候，拼音是校对过的');
  assert.deepEqual(await write(p), want);
  assert.ok((await p.evaluate(() => T.spoke)).includes('钥匙'), '没有录音的词用设备自带的中文读'); assert.equal(await p.evaluate(() => T.played), 0);
  let y = await p.get(YK); assert.equal(y.queue.length, 0); assert.equal(y.groups.length, 1); assert.deepEqual(y.groups[0].ws, want); assert.deepEqual(y.groups[0].ls, ['my-1']); assert.deepEqual(y.my, [{ id: 'my-1', name: '秋天的雨', words: d.arts[0].words }]);
  const due = y.groups[0].due, day = y.groups[0].date; assert.equal(Date.parse(due) - Date.parse(day), 864e5, '第二天复习');
  await p.act('close'); await p.act('tab', '[data-v="plan"]'); assert.match(await p.text('#app'), /我的课文 · 秋天的雨/);
  await p.act('tab', '[data-v="list"]'); assert.match(await p.text('#app'), /我的课文 · 秋天的雨 5 个词 ✓ 学过了/); assert.deepEqual(p.errs, []);

  // 第二天
  await p.goto(site.url + 'yuwen.html?today=' + due); await p.locator('.day0').waitFor(); assert.match(await p.text('.day0'), /到期复习 5 个/);
  await p.act('goDay'); assert.deepEqual((await write(p)).sort(), want.slice().sort());
  y = await p.get(YK); assert.equal(y.groups[0].stage, 1); assert.ok(y.groups[0].due > due, '排好了下一次');
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('验收 5：加一篇英文——认出是英文，存好就有按钮；打字能打完；按句子拆开放进句库单独一组，听写到结束，第二天出现复习', { timeout: 18e4 }, async () => {
  const p = await SJ(), sent = []; p.on('request', r => { if (r.method() !== 'GET') sent.push(r.method() + ' ' + r.url()); });
  await addEn(p, 'My Day', EN); assert.match(await p.text('#saved'), /「My Day」存好了 现在就能练： ⌨️ 打字练习 🔤 英语句子/);
  let d = await p.get(DK); assert.deepEqual([d.arts[0].id, d.arts[0].title, d.arts[0].lang, d.arts[0].source], ['my-1', 'My Day', 'en', 'shouji']); assert.deepEqual(sent, []);
  await p.locator('#saved a[href="dazi.html#go=my-1"]').click(); await p.waitForURL(/dazi\.html/); await p.locator('#rows .c.cur').waitFor();
  assert.match(await p.text('#name'), /^My Day/); assert.equal(await p.text('#mode'), '英文模式');
  const secs = await typeAll(p); d = await p.get(DK); assert.equal(Object.keys(d.best['my-1']).length, secs); assert.match(await p.text('#end'), /打完啦/);

  // 英语句子：先看一眼拆好的句子，中文意思可以不填
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').waitFor(); await p.act('sents', '[data-id="my-1"]'); await p.locator('.sen').first().waitFor();
  assert.match(await p.text('#view'), /「My Day」拆成了 4 句/); assert.deepEqual(await p.locator('.sen .en').allInnerTexts(), ['I get up at seven.', 'I go to school by bus.', 'We read books in class.', 'I like my day.']);
  assert.equal(await p.locator('.sen input').first().getAttribute('placeholder'), '中文意思（可以不填）'); await sizes(p, '拆好的句子');
  await p.locator('.sen input').first().fill('我七点起床。'); await p.act('senDel', '[data-i="3"]'); assert.match(await p.text('#view'), /拆成了 3 句/); assert.equal(await p.locator('.sen input').first().inputValue(), '我七点起床。', '去掉一句，填的还在');
  await p.act('sentsOk'); await p.waitForURL(/juzi\.html/);
  d = await p.get(DK); assert.deepEqual(d.arts[0].sents, [{ en: 'I get up at seven.', zh: '我七点起床。' }, { en: 'I go to school by bus.', zh: '' }, { en: 'We read books in class.', zh: '' }]);

  // 英语句子页：句库里单独一组，名字是课文名；问一句就开始
  await p.locator('#dlg-yes').waitFor(); assert.equal(await p.text('#dlg-msg'), '「My Day」有 3 句新句子。现在开始吗？'); assert.equal(await p.evaluate(() => location.hash), '');
  let j = await p.get(JK); assert.deepEqual(j.queue.map(q => [q.w, q.m, q.u, q.kw]), [['I get up at seven.', '我七点起床。', 'My Day', 'my-1'], ['I go to school by bus.', '', 'My Day', 'my-1'], ['We read books in class.', '', 'My Day', 'my-1']]);
  await p.locator('#dlg-yes').click(); await p.locator('#ses [data-a="lnext"]').waitFor();
  assert.deepEqual(await sentences(p, true), ['I get up at seven.', 'I go to school by bus.', 'We read books in class.'], '照课文的顺序默');
  assert.ok((await p.evaluate(() => T.spoke)).some(t => /I get up at seven/.test(t)), '没有录音的句子用设备自带的英文读');
  j = await p.get(JK); assert.equal(j.queue.length, 0); assert.equal(j.groups.length, 1); assert.equal(Object.keys(j.sents).length, 3); assert.ok(Object.values(j.sents).every(s => s.u === 'My Day' && s.kw === 'my-1'));
  const due = j.groups[0].due, day = j.groups[0].date; assert.equal(Date.parse(due) - Date.parse(day), 864e5, '第二天复习');
  await p.act('close'); await p.act('tab', '[data-v="lib"]'); assert.match(await p.text('#app'), /My Day/); assert.deepEqual(p.errs, []);

  // 第二天
  await p.goto(site.url + 'juzi.html?today=' + due); await p.locator('[data-a="goRev"]').first().waitFor(); assert.match(await p.text('#app'), /复习.*3 句/);
  await p.act('goRev'); assert.equal((await sentences(p, false)).length, 3);
  j = await p.get(JK); assert.equal(j.groups[0].stage, 1); assert.ok(j.groups[0].due > due);
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('认不准语言可以自己改；太长、没有字、名字没填，都说得清楚；字写到一半切到「提意见」再回来还在', async () => {
  const p = await SJ({}, PHONE);
  await p.locator('#ttl').fill('混着的'); await p.locator('#txt').fill('Hello 你好 world this is a long English line');
  assert.match(await p.text('#cnt'), /认出来是英文，\d+ 个字。不对，是中文/); await p.act('lang'); assert.match(await p.text('#cnt'), /认出来是中文/); assert.equal(await p.text('#next'), '下一步：校对拼音');
  await p.act('tab', '[data-v="idea"]'); await p.act('tab', '[data-v="kewen"]'); assert.equal(await p.locator('#ttl').inputValue(), '混着的'); assert.match(await p.locator('#txt').inputValue(), /^Hello 你好/);
  await p.locator('#txt').fill('字'.repeat(3001)); assert.match(await p.text('#cnt'), /太长了，最多 3000 字，现在有 3001 字/); await p.locator('#next').click(); assert.match(await p.text('#toast'), /太长了/);
  await p.locator('#txt').fill('   '); await p.locator('#next').click(); assert.match(await p.text('#toast'), /把课文粘贴进来，或者扫进来/);
  await p.locator('#txt').fill('。。。！'); await p.act('lang', '[data-v="zh"]').catch(() => {}); await p.locator('#next').click(); assert.match(await p.text('#toast'), /里面没有能打的字/);
  assert.equal(await p.get(DK), null, '一篇都没存'); await sizes(p, '加课文'); assert.deepEqual(p.errs, []); await p.context().close();
});

test('和打字练习的「我的文章」是同一份：两边加的两边都看得到；删之前先问一句，说清楚哪些练习一起删；学过的记录不删', { timeout: 12e4 }, async () => {
  const p = await SJ(); await addZh(p, '秋天的雨', ZH); await p.act('again'); await addEn(p, 'My Day', EN);
  // 打字练习里看得到，也能在那边再加一篇
  await p.goto(site.url + 'dazi.html#my'); await p.locator('[data-a="add"]').waitFor(); assert.match(await p.text('#app'), /秋天的雨/); assert.match(await p.text('#app'), /My Day/);
  await p.act('add'); await p.locator('#ttl').fill('In Dazi'); await p.locator('#txt').fill('Hi, Tom.'); await p.locator('#next').click(); await until(async () => /In Dazi/.test(await p.text('#app')), 5000, '打字页加好');
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); assert.deepEqual(await p.locator('#arts .it .top b').allInnerTexts(), ['In Dazi', 'My Day', '秋天的雨'], '新的在前');
  assert.equal((await p.get(DK)).arts.length, 3);
  // 中文：选 3 个词，学掉 1 个（把每天的新词数调成 3 太麻烦，直接写进复习里），再删
  await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); for (const w of ['钥匙', '温柔', '大门']) await pickWord(p, w); await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/); await p.locator('#dlg-no').click();
  // 「温柔」课本第 21 课里本来就有：还是算课本那一课的，只是提到前面，记着是这篇课文排进来的
  let y = await p.get(YK); assert.deepEqual(y.queue, [{ w: '钥匙', l: 'my-1' }, { w: '温柔', l: '21', by: 'my-1' }, { w: '大门', l: 'my-1' }]);
  y.queue = y.queue.slice(1); y.groups = [{ id: 'g1', date: '2026-12-20', l: 'my-1', ls: ['my-1'], ws: ['钥匙'], stage: 0, last: '2026-12-20', due: '2026-12-21', hist: [{ d: '2026-12-20', r: 1, n: 1 }] }]; y.seq = 2;
  await p.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [YK, y]);
  // 英文：3 句放进句库
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('sents', '[data-id="my-2"]'); await p.locator('.sen').first().waitFor(); await p.act('sentsOk'); await p.waitForURL(/juzi\.html/); await p.locator('#dlg-no').click();
  assert.equal((await p.get(JK)).queue.length, 4);
  // 在收集箱里删中文那篇
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); assert.match(await p.text('#arts .it[data-id="my-1"]'), /听写选了 3 个词/); assert.match(await p.text('#arts .it[data-id="my-2"]'), /句库里放了 4 句/);
  await p.act('rm', '[data-id="my-1"]'); assert.equal(await p.locator('#dlg-msg').innerText(), '删除「秋天的雨」？\n会一起删掉：打字练习里的这一篇和它的成绩、语文听写里还没学的 2 个词。\n已经学过的记录不删。删了不能恢复。'); await sizes(p, '删除前问一句');
  await p.locator('#dlg-no').click(); assert.equal((await p.get(DK)).arts.length, 3, '点「不了」就不删');
  await p.act('rm', '[data-id="my-1"]'); await p.locator('#dlg-yes').click(); await until(async () => (await p.get(DK)).arts.length === 2, 3000, '删掉'); assert.equal(await p.locator('#arts .it[data-id="my-1"]').count(), 0);
  await p.goto(site.url + 'yuwen.html?today=2026-12-21'); await p.locator('.day0').waitFor(); y = await p.get(YK);
  assert.deepEqual(y.queue, [], '还没学的撤掉了'); assert.deepEqual(y.groups[0].ws, ['钥匙'], '学过的还在'); assert.match(await p.text('.day0'), /到期复习 1 个/); assert.equal(y.my[0].name, '秋天的雨');
  await p.act('goDay'); assert.deepEqual(await write(p), ['钥匙'], '课文删了，学过的词照样复习'); await p.act('close');
  // 在打字练习里删英文那篇：问的话也说清楚
  await p.goto(site.url + 'dazi.html#my'); await p.locator('[data-a="del"][data-id="my-2"]').click(); assert.equal(await p.locator('#dlg-msg').innerText(), '删除「My Day」？\n会一起删掉：打字练习里的这一篇和它的成绩、英语句子里还没学的 4 句。\n已经学过的记录不删。删了不能恢复。');
  await p.locator('#dlg-yes').click(); await until(async () => (await p.get(DK)).arts.length === 1, 3000, '删掉');
  await p.goto(site.url + 'juzi.html'); await p.waitForSelector('#tabs button'); await until(async () => (await p.get(JK)).queue.length === 0, 5000, '句库里还没学的撤掉了'); assert.deepEqual((await p.get(JK)).my, {});
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('验收 6：名字和正文里放 <img src=x onerror=alert(1)>，收集箱、打字、语文听写、英语句子、首页都只显示成文字', { timeout: 18e4 }, async () => {
  const p = await SJ(), events = []; p.on('dialog', d => { events.push(d.message()); d.dismiss(); });
  const clean = async what => { assert.equal(await p.locator('img[src="x"], [onerror]').count(), 0, what + '：变成标签了'); assert.deepEqual(events, [], what); await flat(p, what); };
  await fill(p, EVIL, EVIL + ZH + EVIL, 'zh'); assert.ok((await p.text('.proof')).replace(/\s/g, '').startsWith('<imgsrc=xonerror=alert(1)>'), '校对拼音里原样显示成字'); await clean('校对拼音'); await p.act('proofSave'); await p.locator('#saved').waitFor();
  assert.match(await p.text('#saved'), /「<img src=x onerror=alert\(1\)>」存好了/); await clean('存好了'); await p.act('again');
  await addEn(p, EVIL + ' en', EVIL + ' I get up at seven. ' + EVIL + ' I go to school.'); await clean('英文存好了');
  assert.equal(await p.locator('#arts .it .top b').first().innerText(), EVIL + ' en'); await clean('我的课文');
  // 点词、拆句、删除前问一句
  await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); assert.match(await p.text('#view'), /「<img src=x onerror=alert\(1\)>」听写哪些词/); assert.ok((await p.text('#pickw')).replace(/\s/g, '').includes('<imgsrc=xonerror=alert(1)>'), '点词的课文里原样显示成字'); await clean('点词');
  for (const w of ['钥匙', '大门']) await pickWord(p, w); await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/);
  await p.locator('#dlg-yes').waitFor(); assert.equal(await p.text('#dlg-msg'), '「我的课文 · <img src=x onerror=alert(1)>」有 2 个新词。现在开始吗？'); await clean('语文：问一句');
  await p.locator('#dlg-yes').click(); await write(p); await clean('语文：写完'); await p.act('close');
  for (const v of ['home', 'plan', 'list', 'err', 'set']) { await p.act('tab', `[data-v="${v}"]`); await p.waitForTimeout(120); await clean('语文 ' + v); }
  await p.act('tab', '[data-v="list"]'); assert.match(await p.text('#app'), /我的课文 · <img src=x onerror=alert\(1\)> 2 个词/);
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('sents', '[data-id="my-2"]'); await p.locator('.sen').first().waitFor();
  assert.deepEqual(await p.locator('.sen .en').allInnerTexts(), ['img src x onerror alert 1 I get up at seven.', 'img src x onerror alert 1 I go to school.']); await p.locator('.sen input').first().fill(EVIL); await clean('拆句');
  await p.act('sentsOk'); await p.waitForURL(/juzi\.html/); await p.locator('#dlg-yes').waitFor(); assert.match(await p.text('#dlg-msg'), /^「<img src=x onerror=alert\(1\)> en」有 2 句新句子/); await clean('英语：问一句');
  await p.locator('#dlg-yes').click(); await p.locator('#ses [data-a="lnext"]').waitFor(); assert.match(await p.text('#ses'), /<img src=x onerror=alert\(1\)>/, '中文意思原样显示成字'); await clean('英语：学新句'); await sentences(p, true); await clean('英语：对完答案'); await p.act('close');
  for (const v of ['home', 'plan', 'lib', 'settings']) { await p.act('tab', `[data-v="${v}"]`); await p.waitForTimeout(120); await clean('英语 ' + v); }
  // 打字练习：列表、打字的画面、删除前问一句
  await p.goto(site.url + 'dazi.html#my'); await p.locator('[data-a="add"]').waitFor(); assert.match(await p.text('#app'), /<img src=x onerror=alert\(1\)> en/); await clean('打字：我的文章');
  await p.act('go', '[data-id="my-2"]'); await p.locator('#rows .c.cur').waitFor(); assert.match(await p.text('#name'), /^<img src=x onerror=alert\(1\)> en/); await clean('打字：正在打'); await p.act('leave');
  if (await p.locator('#dlg-yes').isVisible()) await p.locator('#dlg-yes').click();
  await p.locator('[data-a="del"][data-id="my-1"]').click(); assert.match(await p.locator('#dlg-msg').innerText(), /^删除「<img src=x onerror=alert\(1\)>」？/); await clean('打字：删除'); await p.locator('#dlg-no').click();
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('rm', '[data-id="my-2"]'); assert.match(await p.locator('#dlg-msg').innerText(), /^删除「<img src=x onerror=alert\(1\)> en」？/); await clean('收集箱：删除'); await p.locator('#dlg-no').click();
  // 首页：今天要做的、设置
  await p.goto(site.url + 'index.html'); await p.waitForSelector('#tabs button'); await clean('首页'); await p.act('tab', '[data-v="settings"]'); await clean('首页设置');
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('验收 7：导出、清空、导入，课文、选的词、拆的句子和练到哪了都回来；旧备份照样能导入', { timeout: 18e4 }, async () => {
  const p = await SJ(); await addZh(p, '秋天的雨', ZH); await p.act('again'); await addEn(p, 'My Day', EN);
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); for (const w of ['钥匙', '温柔', '大门']) await pickWord(p, w);
  await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/); await p.locator('#dlg-yes').click(); assert.deepEqual(await write(p), ['钥匙', '温柔', '大门']); await p.act('close');
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('sents', '[data-id="my-2"]'); await p.locator('.sen').first().waitFor(); await p.locator('.sen input').first().fill('我七点起床。'); await p.act('sentsOk'); await p.waitForURL(/juzi\.html/); await p.locator('#dlg-no').click();
  await p.goto(site.url + 'dazi.html#go=my-2'); await typeAll(p, 'my-2');
  const keep = { d: await p.get(DK), y: await p.get(YK), j: await p.get(JK) }; assert.equal(keep.d.arts.length, 2); assert.equal(keep.y.groups.length, 1); assert.equal(keep.j.queue.length, 4); assert.ok(keep.d.best['my-2']);
  // 导出
  await p.goto(site.url + 'index.html#settings'); await p.waitForSelector('#tabs button'); await p.act('tab', '[data-v="settings"]');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.act('exportData')]), text = readFileSync(await dl.path(), 'utf8'), b = JSON.parse(text);
  assert.deepEqual(b.dazi.arts.map(a => [a.title, (a.words || []).length, (a.sents || []).length]), [['秋天的雨', 3, 0], ['My Day', 0, 4]]); assert.equal(b.dazi.arts[1].sents[0].zh, '我七点起床。');
  assert.deepEqual(b.yuwen.my.map(l => [l.id, l.name, l.words.length]), [['my-1', '秋天的雨', 3]]); assert.deepEqual(b.juzi.my['my-2'].name, 'My Day'); assert.equal(b.juzi.queue.filter(q => q.kw === 'my-2').length, 4);
  // 清空：整个浏览器的数据都没了
  await p.evaluate(() => { localStorage.clear(); sessionStorage.setItem('put', '1'); }); await p.goto(site.url + 'shouji.html'); await p.waitForSelector('[data-ready]'); assert.match(await p.text('#arts'), /还没有加过课文/);
  // 导入
  await p.goto(site.url + 'index.html#settings'); await p.waitForSelector('#tabs button'); await p.act('tab', '[data-v="settings"]');
  await p.locator('#file').setInputFiles({ name: 'b.json', mimeType: 'application/json', buffer: Buffer.from(text) }); await p.locator('#dlg-yes').click(); await until(async () => /已恢复备份/.test(await p.text('#toast').catch(() => '')), 5000, '恢复好');
  assert.deepEqual(await p.get(DK), keep.d); assert.deepEqual(await p.get(YK), keep.y); assert.deepEqual(await p.get(JK), keep.j);
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); assert.deepEqual(await p.locator('#arts .it .top b').allInnerTexts(), ['My Day', '秋天的雨']); assert.match(await p.text('#arts'), /听写选了 3 个词/); assert.match(await p.text('#arts'), /句库里放了 4 句/);
  await p.goto(site.url + 'yuwen.html?today=' + keep.y.groups[0].due); await p.locator('.day0').waitFor(); assert.match(await p.text('.day0'), /到期复习 3 个/); assert.deepEqual(await p.get(YK), keep.y, '打开语文听写，什么都没多也没少');
  await p.goto(site.url + 'juzi.html'); await p.waitForSelector('#tabs button'); await p.waitForTimeout(500); assert.equal((await p.get(JK)).queue.filter(q => q.kw === 'my-2').length, 4); assert.equal((await p.get(JK)).queue.length, 4, '句子没有多出一份');
  await p.goto(site.url + 'dazi.html#my'); await p.locator('[data-a="add"]').waitFor(); assert.match(await p.text('#app'), /My Day/); assert.match(await p.text('#app'), /秋天的雨/);
  // 以前的备份（没有课文、没有词和句子那几项）：照样导入，现在的课文不动
  const old = { app: 'danci-xiaoben', st: b.st, pics: {} };
  await p.goto(site.url + 'index.html#settings'); await p.waitForSelector('#tabs button'); await p.act('tab', '[data-v="settings"]');
  await p.locator('#file').setInputFiles({ name: 'old.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(old)) }); await p.locator('#dlg-yes').click(); await until(async () => /已恢复备份/.test(await p.text('#toast').catch(() => '')), 5000, '旧备份恢复好');
  assert.deepEqual(await p.get(DK), keep.d); assert.deepEqual(await p.get(YK), keep.y);
  // 上一版导出的备份：我的文章没有 words、sents 这两项
  const prev = { ...b, dazi: { ...b.dazi, arts: b.dazi.arts.map(({ words, sents, ...a }) => a) } };
  await p.locator('#file').setInputFiles({ name: 'prev.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(prev)) }); await p.locator('#dlg-yes').click(); await p.waitForTimeout(600);
  assert.deepEqual((await p.get(DK)).arts.map(a => a.title), ['秋天的雨', 'My Day']); await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); assert.equal(await p.locator('#arts .it').count(), 2);
  assert.deepEqual(p.errs, []); await p.context().close();
});

test('旧进度一样不少：语文、英语原来的待学、复习日期、星星，加了课文以后都还在，只是新词排到了最前面', { timeout: 6e4 }, async () => {
  const yw = { v: 1, seq: 3, settings: { mode: 'listen', write: 'paper', order: 'seq', reps: 1, gap: 0, sfx: true, voice: 'tt', perDay: 10, intervals: [1, 2, 4, 7, 15, 30] }, queue: [{ w: '飘扬', l: '1' }, { w: '课文', l: '1' }], groups: [{ id: 'g1', date: '2026-12-20', l: '1', ls: ['1'], ws: ['山坡', '学校'], stage: 1, last: '2026-12-21', due: '2026-12-23', hist: [{ d: '2026-12-20', r: 2, n: 2 }] }], sel: ['1'], err: { 山坡: { n: 2, ok: 1, okAt: '2026-12-21', at: '2026-12-20', l: '1' } }, log: [{ d: '2026-12-20', n: 2, bad: 1, m: 'listen', w: 'paper' }], badSnd: [], stars: 21 };
  const jz = { v: 1, seq: 9, settings: { perDay: 5, mode: 'paper', ask: 'hear', sfx: true, intervals: [1, 2, 4, 7, 15, 30], reps: 1, gap: 0 }, queue: [{ id: 's7', w: 'Old one.', m: '旧的', u: '' }], groups: [{ id: 'g1', date: '2026-12-20', wids: ['s1'], stage: 0, last: '2026-12-20', due: '2026-12-21', hist: [{ d: '2026-12-20', r: 1, n: 1 }] }], sents: { s1: { w: 'Hi.', m: '嗨', gid: 'g1', right: 1, wrong: 0, err: null, last: '2026-12-20', u: '' } }, days: {}, stars: 7 };
  const dz = { v: 1, settings: { sfx: false, shift: true }, seq: 4, best: { 'zh-1': { 0: { a: 97, s: 3 } }, 'my-3': { 0: { a: 90, s: 2 } } }, arts: [{ id: 'my-3', title: '以前加的', lang: 'en', text: 'Hi, Tom.', source: 'paste', at: '2026-12-01' }] };
  const p = await SJ({ [YK]: yw, [JK]: jz, [DK]: dz, 'shouji-key-v1': 'k'.repeat(43), 'shouji-seen-v1': '5' });
  assert.match(await p.text('#arts'), /以前加的/, '打字练习里以前加的文章，这里也看得到');
  await addZh(p, '秋天的雨', ZH); let d = await p.get(DK); assert.deepEqual([d.settings, d.best, d.arts[0]], [dz.settings, dz.best, dz.arts[0]]); assert.equal(d.arts[1].id, 'my-4');
  await p.act('words', '[data-id="my-4"]'); await p.locator('.wd').first().waitFor(); await pickWord(p, '钥匙'); await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/); await p.locator('#dlg-no').click();
  const y = await p.get(YK); assert.deepEqual(y.queue, [{ w: '钥匙', l: 'my-4' }, ...yw.queue]); assert.deepEqual([y.groups, y.err, y.log, y.stars, y.sel, y.settings], [yw.groups, yw.err, yw.log, yw.stars, yw.sel, yw.settings]);
  await p.goto(site.url + 'shouji.html'); await p.act('again').catch(() => {}); await addEn(p, 'My Day', 'Good night!'); await p.act('sents', '[data-id="my-5"]'); await p.locator('.sen').first().waitFor(); await p.act('sentsOk'); await p.waitForURL(/juzi\.html/); await p.locator('#dlg-no').click();
  const j = await p.get(JK); assert.deepEqual(j.queue.map(q => q.w), ['Good night!', 'Old one.']); assert.deepEqual([j.groups, j.sents, j.stars, j.settings], [jz.groups, jz.sents, jz.stars, jz.settings]);
  assert.equal(await p.evaluate(() => localStorage.getItem('shouji-key-v1')), 'k'.repeat(43)); assert.equal(await p.evaluate(() => localStorage.getItem('shouji-seen-v1')), '5');
  assert.deepEqual(p.errs, []); await p.context().close();
});

for (const size of [LAND, PORT, PHONE]) test(`验收 8：${size.width}×${size.height}，收集箱每一步都不用左右滑、不报错`, { timeout: 12e4 }, async () => {
  const p = await SJ({}, size); await flat(p, '加课文'); assert.ok(await p.locator('.last [data-a="photo"]').isVisible());
  await fill(p, '很长很长的名字'.repeat(5), ZH + 'Wwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwwww', 'zh'); await flat(p, '校对拼音');
  await p.locator('.zi').first().click(); await p.locator('#modal .mbox').waitFor(); await flat(p, '改读音的小框'); await p.locator('#modal').click({ position: { x: 5, y: 5 } }); await p.act('proofSave'); await p.locator('#saved').waitFor(); await flat(p, '存好了');
  await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); for (let i = 0; i < 6; i++) await p.locator('.wd').nth(i).click(); await flat(p, '点词（选了 6 个）');
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('.wd, .seam, .foot .btn, .backb')].every(b => { const r = b.getBoundingClientRect(); return r.height >= 32 && r.width >= 30; })), '手指点得到');
  await p.act('home'); await p.locator('#dlg-yes').click(); await addEn(p, 'A long English title that goes on and on', EN + ' ' + 'Supercalifragilisticexpialidocious '.repeat(4) + '.'); await flat(p, '英文存好了');
  await p.act('sents', '[data-id="my-2"]'); await p.locator('.sen').first().waitFor(); await flat(p, '拆好的句子'); await p.act('home'); await p.locator('#dlg-yes').click(); await flat(p, '我的课文');
  await p.act('rm', '[data-id="my-2"]'); await flat(p, '删除前问一句'); await p.locator('#dlg-no').click();
  await p.locator('.last [data-a="photo"]').click(); await p.locator('#form [data-k="kind"]').first().waitFor(); await flat(p, '拍照发过来'); await p.act('home');
  await p.act('tab', '[data-v="idea"]'); await p.locator('#form [data-k="module"]').first().waitFor(); await flat(p, '提意见');
  // 另外三页里「我的课文」出现的地方
  await p.goto(site.url + 'dazi.html#my'); await p.locator('[data-a="add"]').waitFor(); await flat(p, '打字：我的文章');
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('words', '[data-id="my-1"]'); await p.locator('.wd').first().waitFor(); await p.locator('.wd').first().click(); await p.act('wordsOk'); await p.waitForURL(/yuwen\.html/);
  await p.locator('#dlg-yes').waitFor(); await flat(p, '语文：问一句'); await p.locator('#dlg-no').click(); for (const v of ['plan', 'list', 'home']) { await p.act('tab', `[data-v="${v}"]`); await p.waitForTimeout(120); await flat(p, '语文 ' + v); }
  await p.goto(site.url + 'shouji.html'); await p.locator('#arts .it').first().waitFor(); await p.act('sents', '[data-id="my-2"]'); await p.locator('.sen').first().waitFor(); await p.act('sentsOk'); await p.waitForURL(/juzi\.html/);
  await p.locator('#dlg-yes').waitFor(); await flat(p, '英语：问一句'); await p.locator('#dlg-no').click(); for (const v of ['plan', 'lib', 'home']) { await p.act('tab', `[data-v="${v}"]`); await p.waitForTimeout(120); await flat(p, '英语 ' + v); }
  assert.deepEqual(p.errs, []); await p.context().close();
});
