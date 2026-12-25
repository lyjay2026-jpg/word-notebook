import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

for (const page of ['index', 'juzi', 'yuwen', 'jisuan']) {
  test(page + ' 只接受存在的模拟日期，包括闰日', () => {
    const html = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8');
    const src = page === 'jisuan' ? html.slice(html.indexOf('const fixed ='), html.indexOf('const dayNumber ='))
      : html.slice(html.indexOf('const pad ='), html.indexOf(';', html.indexOf('const today =')) + 1);
    const read = new Function('location', src + '\nreturn today();');
    const date = d => read({ search: '?today=' + d });
    for (const d of ['2026-13-40', '2027-02-29', '2027-04-31']) assert.equal(date(d), date(''));
    assert.equal(date('2028-02-29'), '2028-02-29');
  });
}
