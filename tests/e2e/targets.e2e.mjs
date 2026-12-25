import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { launch, serve, open } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

for (const [width, height] of [[1024, 768], [768, 1024], [390, 844]]) {
  test('主要按钮和标签至少 44×44，页面不横向溢出 ' + width + '×' + height, async () => {
    const bad = [];
    for (const page of ['index', 'juzi', 'yuwen', 'shuxue', 'dazi', 'jisuan']) {
      const p = await open(browser, site.url + page + '.html', {}, { width, height });
      try {
        const tabs = await p.locator('#tabs button').evaluateAll(ns => ns.map(n => n.dataset.v));
        for (const tab of tabs.length ? tabs : [null]) {
          if (tab) await p.locator('#tabs [data-v="' + tab + '"]').tap();
          const names = await p.evaluate(() => {
            const small = new Set();
            if (document.documentElement.scrollWidth > innerWidth + 1) small.add('横向溢出');
            // 首页「本周一句」的喇叭是家长特意要做小的（34，见修正记录 2026-12-09），不跟着放大
            const weekly = document.querySelector('.wq .spk');
            if (weekly && weekly.getBoundingClientRect().width !== 34) small.add('本周一句的喇叭不是 34：' + weekly.getBoundingClientRect().width);
            for (const b of document.querySelectorAll('button[data-a]:not(.wq .spk), a.btn, a.back, .ck, input[type=text], summary')) {
              const { width, height } = b.getBoundingClientRect();
              if (width && height && Math.min(width, height) < 44) small.add(b.dataset.a || b.tagName);
            }
            return [...small];
          });
          if (names.length) bad.push([page, tab, names]);
        }
        assert.deepEqual(p.errs, []);
      } finally { await p.context().close(); }
    }
    assert.deepEqual(bad, []);
  });
}
