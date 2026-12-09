// 各个子页面左上角「‹ 背单词」返回按钮的测试：node --test tests/
// 手机上要好点：至少 36 像素高，几个页面的样子一样
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const pages = readdirSync(root).filter(f => f.endsWith('.html'))
  .map(f => ({ f, html: readFileSync(join(root, f), 'utf8') }))
  .filter(p => p.html.includes('class="back"'));
const rule = html => { const m = html.match(/^\.back\{([^}]*)\}/m); return m ? m[1] : null; };

test('返回按钮：有「‹ 背单词」的页面至少有 3 个（数学、语文、英语句子）', () => {
  assert.ok(pages.length >= 3, '找到的页面：' + pages.map(p => p.f).join('、'));
});

test('返回按钮：每个页面都至少 36 像素高，手指好点', () => {
  for (const { f, html } of pages) {
    const r = rule(html);
    assert.ok(r, f + ' 里没找到 .back 的样式');
    const m = r.match(/min-height:(\d+)px/);
    assert.ok(m && +m[1] >= 36, f + ' 的返回按钮没有 min-height ≥ 36px：' + r);
  }
});

test('返回按钮：几个页面的样式一模一样', () => {
  const first = rule(pages[0].html);
  for (const { f, html } of pages) assert.equal(rule(html), first, f + ' 的返回按钮和 ' + pages[0].f + ' 不一样');
});
