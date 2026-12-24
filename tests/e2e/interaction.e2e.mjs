import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open } from './kit.mjs';

let B, W;
before(async () => { W = await serve(); B = await launch(); });
after(async () => { await B.close(); W.close(); });
async function page(t, name, store) {
  const p = await open(B, W.url + name + '.html', store);
  t.after(() => p.context().close());
  await p.route('https://**', r => r.abort());
  return p;
}
async function startYw(t, write) {
  const settings = { mode: 'pinyin', write, order: 'seq', sfx: false, gap: 0 };
  const p = await page(t, 'yuwen', { 'yuwen-tingxie-v1': { v: 1, seq: 1, settings, queue: [], groups: [], sel: [], err: {}, log: [], stars: 0 } });
  if (write === 'screen') await p.evaluate(() => {
    HanziWriter.create = () => ({ cancelQuiz() {}, hideOutline() {}, quiz(opts) { window.quiz = opts; } });
  });
  await p.act('setup'); await p.act('goDay'); await p.act('lookOk');
  return p;
}

for (const resume of [false, true]) test('语文写完一个字立刻退出' + (resume ? '再继续，不跳字' : '，旧回调不报错'), async t => {
  const p = await startYw(t, 'screen');
  await p.evaluate(async resume => {
    window.quiz.onComplete();
    document.querySelector('[data-a=quit]').click();
    document.querySelector('#dlg-yes').click();
    await Promise.resolve();
    if (resume) document.querySelector('[data-a=resume]').click();
  }, resume);
  await p.waitForTimeout(600);  // 写完后延迟 450 毫秒才跳字
  assert.deepEqual(p.errs, []);
  if (resume) assert.equal(await p.locator('.slot.cur').first().evaluate(el => el.previousElementSibling === null), true);
});
