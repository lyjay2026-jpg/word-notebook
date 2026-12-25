// 用真正的浏览器存储、文件选择框和练习界面检查转义。跑法：node --test tests/e2e/xss.e2e.mjs
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { ROOT, serve, launch, open } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

const text = '<img src=x onerror=alert(1)>';
const subjects = [
  ['单词', 'index.html', 'danci-xiaoben-v1', 'words'],
  ['句子', 'juzi.html', 'juzi-v1', 'lib']
];
function backup(item) {
  const settings = { perDay: 5, mode: 'paper', intervals: [1, 2, 4, 7, 15, 30], reps: 1, gap: 0, sfx: false };
  const data = { v: 1, seq: 2, settings, queue: [item], groups: [], days: {}, stars: 0 };
  return { app: 'danci-xiaoben', st: { ...data, words: {} }, juzi: { ...data, sents: {} }, pics: {} };
}

async function setup(t) {
  const p = await open(browser, site.url + 'index.html#settings');
  t.after(() => p.context().close());
  const events = [];
  p.on('dialog', d => { events.push(d.message()); return d.dismiss(); });
  p.on('request', r => { if (r.url() === site.url + 'x') events.push(r.url()); });
  // 练习会自动读词，测试字符串留在本机。
  await p.route('https://dict.youdao.com/**', r => r.fulfill({ path: join(ROOT, 'audio/5c71-5761.m4a'), contentType: 'audio/mp4' }));
  const check = async (...selectors) => {
    for (const selector of selectors) assert.equal(await p.locator(selector).innerText(), text, selector);
    assert.equal(await p.locator('img[src="x"], [onerror]').count(), 0, '不能生成图片标签或事件属性');
    assert.deepEqual(events, [], '不能弹窗或发出图片请求');
    assert.deepEqual(p.errs, []);
  };
  return { p, check };
}

// 数字字段损坏时，导入应拒绝整份备份。本机已有的旧记录仍单独检查显示。
async function rejected(p, file) {
  const before = await p.evaluate(() => ({ ...localStorage }));
  await p.locator('#file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await p.locator('#toast').waitFor();
  assert.equal(await p.locator('#dlg-yes').isVisible(), false);
  assert.deepEqual(await p.evaluate(() => ({ ...localStorage })), before);
}
async function restore(p, file) {
  await p.locator('#file').setInputFiles({ name: 'backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(file)) });
  await p.locator('#dlg-yes').tap();
  await p.getByText('已恢复备份').waitFor();
}

for (const [name, page, key, tab] of subjects) {
  for (const source of ['localStorage', '导入文件']) {
    test(`${name}（${source}）：原样显示标签，不能执行`, { timeout: 60000 }, async t => {
      const { p, check } = await setup(t);
      const file = backup({ id: 'w1', w: text, m: text, u: text });
      if (source === '导入文件') await restore(p, file);
      else await p.evaluate(([k, data]) => localStorage.setItem(k, JSON.stringify(data)), [key, tab === 'words' ? file.st : file.juzi]);
      assert.equal((await p.get(key)).queue[0].w, text);

      await p.goto(site.url + page + '?today=2026-12-14');
      await check('.task.new .t-words');
      await p.act('tab', '[data-v="plan"]');
      await check('.sched tbody td:nth-child(2)');
      await p.act('tab', `[data-v="${tab}"]`);
      await check('.qh + .wrow .en', '.qh + .wrow .zm');
      await p.act('tab', '[data-v="home"]');
      await p.act('goNew');
      await check('#ses .model', '#ses .ask .zh, #ses .ask .zs');
      await p.act('lnext');
      await p.act('startTest');
      await p.act('pnext');
      await check('.crow .en', '.crow .zm');
      await p.act('mark');
      await p.act('checked');
      await check('.wl .en', '.wl .zm');
      await p.act('close');
      await p.act('tab', `[data-v="${tab}"]`);
      await check('#errcard .en');
    });
  }
}

test('导入的图片地址和队列编号中有引号，也不能生成事件属性', { timeout: 60000 }, async t => {
  const { p, check } = await setup(t);
  const id = 'x" onerror="alert(1)';
  const file = backup({ id, w: 'apple', m: '苹果', u: '' });
  file.pics.apple = 'data:,' + id;
  await restore(p, file);
  for (const [, page, , tab] of subjects) {
    await p.goto(site.url + page + '?today=2026-12-14');
    await p.act('tab', `[data-v="${tab}"]`);
    await check();
    assert.equal(await p.locator('[data-a="delQ"]').getAttribute('data-id'), id);
    if (tab === 'words') assert.equal(await p.locator('img.pic').getAttribute('src'), file.pics.apple);
  }
});

test('备份中的计数、复习间隔、长宽和本机声音日志也不能注入标签', { timeout: 60000 }, async t => {
  const { p, check } = await setup(t);
  const day = '2026-12-14', file = backup({ id: 'w1', w: 'apple', m: '苹果', u: '' });
  for (const data of [file.st, file.juzi]) {
    data.stars = text;
    data.settings.intervals = [text, '1" onerror="alert(1)'];
  }
  file.shuxue = { v: 1, stars: text, lab: { l: text, w: text }, log: [{ d: day, first: text, n: text, stars: 1 }] };
  file.yuwen = { v: 1, stars: text, err: { 山坡: { n: text, ok: 0, at: day, l: '1' } }, log: [{ d: day, n: text, bad: text }] };
  await rejected(p, file);
  await p.evaluate(d => {
    for (const [k, v] of Object.entries(d)) localStorage.setItem(k, JSON.stringify(v));
  }, { 'danci-xiaoben-v1': file.st, 'juzi-v1': file.juzi, 'shuxue-v1': file.shuxue, 'yuwen-tingxie-v1': file.yuwen });
  await p.evaluate(ms => localStorage.setItem('sound-log-v1', JSON.stringify([{ t: 1, w: '山坡', ms }])), text);
  const visit = async page => {
    await p.goto(site.url + page + '?today=' + day);
    assert.equal(await p.text('.chip[title="星星"]'), '⭐ ' + text);
    await check();
  };

  for (const [, page] of subjects) {
    await visit(page);
    await p.act('tab', '[data-v="plan"]');
    assert.ok((await p.text('.lead')).includes(text));
    await check();
    await p.act('tab', '[data-v="settings"]');
    assert.equal(await p.locator('[data-c="custom"]').inputValue(), file.st.settings.intervals.join(','));
    await check();
  }
  await visit('shuxue.html');
  assert.equal(await p.text('#vl'), '6 厘米');
  assert.equal(await p.text('#vw'), '4 厘米');
  await p.act('tab', '[data-v="prac"]');
  assert.ok((await p.text('.log')).includes(text + '/' + text));
  await check();

  await visit('yuwen.html');
  await p.act('tab', '[data-v="err"]');
  assert.ok((await p.text('.zw .meta')).includes('错过 ' + text + ' 次'));
  await check();
  await p.act('tab', '[data-v="set"]');
  assert.ok((await p.text('#app')).includes(`写了 ${text} 个，错 ${text} 个`));
  for (let i = 0; i < 5; i++) await p.locator('[data-sndlog]').tap();
  assert.ok((await p.text('#sndlog .lg')).includes(text + ' 毫秒'));
  await check();
});

test('备份里的计算进度：首页、做题、结果都原样显示标签，不能执行', { timeout: 60000 }, async t => {
  const { p, check } = await setup(t);
  const day = '2026-12-17', calcUrl = site.url + 'jisuan.html?today=' + day;
  await p.goto(calcUrl); await p.act('start');
  const base = await p.get('jisuan-v1');
  assert.equal(base.day.qs.length, 12);
  const seen = [];
  const visit = async (jisuan, play) => {
    await p.goto(site.url + 'index.html#settings');
    await rejected(p, { ...backup({ id: 'w1', w: 'apple', m: '苹果', u: '' }), jisuan });
    await p.evaluate(d => localStorage.setItem('jisuan-v1', JSON.stringify(d)), jisuan);
    await p.goto(calcUrl); await p.locator('header').waitFor();
    if (play) { await p.act('start'); await p.locator('[data-view="play"]').waitFor(); }
    const shown = await p.text('#app');
    assert.ok(shown.includes(text), (play || '首页或结果') + ' 应该看到标签的原文');
    await check(); seen.push(play || 'page');
  };
  await visit({ ...base, stars: text });
  await visit({ ...base, day: { ...base.day, done: true, stars: text, first: text, cheer: text } });
  // 当前这道题的数字、运算符、单位也可能来自备份文件。每种题型都试
  for (const kind of ['oral', 'mul', 'div', 'order', 'story']) {
    const i = base.day.qs.findIndex(q => q.kind === kind);
    assert.ok(i >= 0, kind);
    const q = { ...base.day.qs[i], op: text, op2: text, itemUnit: text, unit: text, mid: text };
    if (kind === 'mul' || kind === 'div') q.b = text;
    if (kind === 'story') q.text = text + '。一共有多少个？';
    const qs = [...base.day.qs]; qs[i] = q;
    const at = kind === 'story' ? { step: 2, values: ['1×1', '1'] } : { step: 0, values: [] };   // 应用题到第 3 步才选单位
    await visit({ ...base, stars: text, day: { ...base.day, qs, i, ...at, input: '' } }, kind);
  }
  assert.equal(seen.length, 7);
});
