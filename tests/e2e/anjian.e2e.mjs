/* 按键测试页（打字练习的准备）：不放输入框，听 document 的 keydown，认 e.code。确认完真 iPad 收得到按键，这页和这条测试一起删。 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, serve } from './kit.mjs';

test('按键测试页：没点过屏幕也收得到；空格不滚动；中文输入法下照样认位置；带 Command 的不拦', async () => {
  const s = await serve(), b = await launch();
  try {
    const p = await (await b.newContext({ viewport: { width: 1024, height: 768 }, hasTouch: true })).newPage(), errs = [];
    p.on('pageerror', e => errs.push(String(e))); p.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
    await p.goto(s.url + 'anjian.html');
    assert.equal(await p.locator('input,textarea,[contenteditable]').count(), 0);
    for (const k of ['KeyA', 'Space', 'Semicolon', 'ShiftLeft']) { await p.keyboard.press(k); assert.equal(await p.locator('#code').innerText(), k); }
    assert.equal(await p.locator('#n').innerText(), '4');
    const r = await p.evaluate(() => {
      const send = o => { const e = new KeyboardEvent('keydown', { bubbles: true, cancelable: true, ...o }); document.body.dispatchEvent(e); return [document.querySelector('#code').textContent, e.defaultPrevented]; };
      return [send({ code: 'KeyQ', key: 'Process', keyCode: 229 }), send({ code: 'Space', key: ' ' }), send({ code: 'KeyR', key: 'r', metaKey: true }), send({ code: 'KeyQ', key: 'q', repeat: true })];
    });
    assert.deepEqual(r.slice(0, 3), [['KeyQ', true], ['Space', true], ['KeyR', false]]);
    assert.equal(await p.locator('#n').innerText(), '7');   // 按住不放的重复不算
    assert.deepEqual(errs, []);
  } finally { await b.close(); s.close(); }
});
