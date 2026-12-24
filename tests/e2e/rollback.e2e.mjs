import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { serve, launch, open } from './kit.mjs';

let browser, site;
before(async () => { site = await serve(); browser = await launch(); });
after(async () => { await browser?.close(); site?.close(); });

for (const [page, key] of [['index', 'danci-xiaoben-v1'], ['juzi', 'juzi-v1'], ['yuwen', 'yuwen-tingxie-v1']]) {
  test(page + ' 调早日期后接着批改，下一次复习不能提前', async t => {
    const day = '2027-01-01', date = '2026-12-31', gid = 'g1';
    const g = { id: gid, date, last: date, due: day, stage: 0, hist: [{ d: date, r: 1, n: 1 }] };
    const run = { v: 1, gid, day, stage0: 0, phase: 'check' };
    const st = { v: 1, seq: 3, settings: { sfx: false, mode: 'paper' }, stars: 3, queue: [], groups: [g] };
    if (page === 'yuwen') {
      Object.assign(st, { settings: { sfx: false, mode: 'listen', write: 'paper' }, err: {}, log: [] });
      Object.assign(g, { ws: ['山坡'], l: '1' });
      Object.assign(run, { mode: 'listen', write: 'paper', from: 'rev', list: [{ w: '山坡', l: '1' }], i: 1, res: [true] });
    } else {
      const id = page === 'index' ? 'w1' : 's1', w = 'Hi', m = '你好';
      st[page === 'index' ? 'words' : 'sents'] = { [id]: { w, m, gid, right: 1, wrong: 0, err: null, last: date } };
      st.days = {};
      g.wids = [id];
      Object.assign(run, { kind: 'review', mode: 'paper', round: 1, items: [{ id, w, m }], q: [0], marks: {} });
    }
    const p = await open(browser, site.url + page + '.html?today=' + date, { [key]: st, [key + '-run']: run });
    t.after(() => p.context().close());
    p.setDefaultTimeout(5000);
    await p.act('resume');
    await p.act(page === 'yuwen' ? 'finish' : 'checked');
    const result = await p.get(key);
    assert.deepEqual([result.groups[0].last, result.groups[0].due, result.stars], [day, '2027-01-02', 6]);
    assert.deepEqual(p.errs, []);
  });
}
