import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { ROOT, launch, serve, open } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

for (const page of ['index', 'juzi', 'yuwen', 'shuxue']) test(page + ' 按住回车只前进一步', async t => {
  const p = await open(browser, site.url + page + '.html');
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  await p.route('https://dict.youdao.com/**', r => r.fulfill({ path: join(ROOT, 'audio/5c71-5761.m4a'), contentType: 'audio/mp4' }));
  if (page === 'yuwen') {
    await p.act('setup'); await p.act('goDay'); await p.act('lookOk');
  } else if (page === 'shuxue') {
    await p.evaluate(() => {
      const make = SX.makeSet;
      SX.makeSet = (...args) => (T.questions = make(...args));
    });
    await p.act('tab', '[data-v=prac]'); await p.act('pracGo');
    const { answer, unit } = await p.evaluate(() => T.questions[0]);
    for (const c of String(answer)) await p.act('key', '[data-v="' + c + '"]');
    await p.act('unit', '[data-v="' + unit + '"]');
  } else {
    await p.act('addBook'); await p.act('mode', '[data-v=paper]'); await p.act('goNew');
  }
  await p.locator('#ses .cnt').waitFor();
  await p.keyboard.down('Enter');
  await p.keyboard.down('Enter');
  await p.keyboard.up('Enter');
  assert.match(await p.text('#ses .cnt'), page === 'shuxue' ? /^1\// : /^2\//);
});
