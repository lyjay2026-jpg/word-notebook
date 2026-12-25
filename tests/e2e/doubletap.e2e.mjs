import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { ROOT, launch, serve, open } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

// 第二下按同一坐标，不让 Playwright 自动等新按钮可用。
async function twice(p, a) {
  const b = p.locator('#ses [data-a="' + a + '"]');
  await b.tap({ trial: true });
  const { x, y, width, height } = await b.boundingBox();
  for (let i = 0; i < 2; i++) await p.touchscreen.tap(x + width / 2, y + height / 2);
}

for (const page of ['index', 'juzi', 'yuwen']) test(page + ' 连点下一题不跳题，连点对答案不自动结算', async t => {
  const p = await open(browser, site.url + page + '.html', {}, { width: 768, height: 1024 });
  t.after(async () => { await p.context().close(); assert.deepEqual(p.errs, []); });
  await p.route('https://dict.youdao.com/**', r => r.fulfill({ path: join(ROOT, 'audio/5c71-5761.m4a'), contentType: 'audio/mp4' }));
  const yw = page === 'yuwen', act = yw ? 'next' : 'pnext';
  if (yw) {
    await p.act('setup'); await p.act('goDay'); await p.act('lookOk');
  } else {
    await p.act('addBook'); await p.act('mode', '[data-v=paper]'); await p.act('goNew');
    await p.locator('#ses [data-a=lnext]').waitFor();
    const n = Number((await p.text('#ses .cnt')).split('/')[1]);
    for (let i = 0; i < n; i++) await p.act('lnext');
    await p.act('startTest');
  }
  await twice(p, act);
  const cnt = await p.text('#ses .cnt');
  assert.match(cnt, /^2\//);
  for (let i = 2; i < Number(cnt.split('/')[1]); i++) await p.act(act);
  await twice(p, act);
  assert.equal(await p.locator('#ses .chk').count(), 1);
  await p.act(yw ? 'finish' : 'checked');
  await p.locator('#ses .res-h').waitFor();
});
