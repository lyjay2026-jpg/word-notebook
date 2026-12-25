import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import YW from '../js/yuwen-core.js';

for (const page of ['index', 'juzi', 'yuwen']) {
  test(page + ' 跨年复习，提前练对不顶替到期的错题', () => {
    const days = ['2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03', '2027-01-07'];
    const due = ['2027-01-01', '2027-01-03', '2027-01-03', '2027-01-07', null];
    if (page === 'yuwen') {
      let err = {};
      assert.deepEqual(days.map((day, i) => {
        err = YW.applyResults(err, [{ w: '山坡', ok: i > 0 }], day).err;
        return err['山坡'] ? YW.errDue(err['山坡']) : null;
      }), due);
    } else {
      const html = readFileSync(new URL('../' + page + '.html', import.meta.url), 'utf8'), item = {};
      const src = html.slice(html.indexOf('const pad ='), html.indexOf('const FAKE ='));
      const name = page === 'index' ? 'markWord' : 'markSent';
      const mark = new Function(src + html.slice(html.indexOf('function ' + name), html.indexOf('function getTasks()')) + 'return ' + name)();
      assert.deepEqual(days.map((day, i) => { mark(item, i > 0, day); return item.err && item.err.due; }), due);
    }
  });
}
