// 修正记录（docs/修正记录.md）本身的自查：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const TEXT = readFileSync(join(root, 'docs/修正记录.md'), 'utf8');
const FIELDS = ['问题', '原因', '修正', '以后怎么防', '验证'];
const entries = TEXT.split(/^### /m).slice(1).map(s => ({ title: s.split('\n')[0].trim(), body: s }));
const field = (e, f) => { const m = e.body.match(new RegExp('^- \\*\\*' + f + '\\*\\*：(.*)$', 'm')); return m ? m[1].trim() : null; };

test('修正记录：开头有自查清单，开工前、做的过程中、说做好了之前都有', () => {
  for (const k of ['自查清单', '开工前', '做的过程中', '说「做好了」之前']) assert.ok(TEXT.includes(k), '少了：' + k);
});

test('修正记录：每一条都写了问题、原因、修正、以后怎么防、验证，一项都不空', () => {
  assert.ok(entries.length >= 1);
  for (const e of entries) {
    assert.match(e.title, /^\d{4}-\d\d-\d\d /, '标题要以日期开头：' + e.title);
    for (const f of FIELDS) {
      const v = field(e, f);
      assert.ok(v, `「${e.title}」少了「${f}」`);
      assert.ok(v.replace(/[\s。.…]/g, '').length >= 4, `「${e.title}」的「${f}」写得太空`);
    }
  }
});

test('修正记录：还没验证的，要写清楚等什么（「待：……」），不能只写一个「待」字', () => {
  for (const e of entries) {
    const v = field(e, '验证');
    if (/^待/.test(v)) assert.match(v, /^待：.{6,}/, `「${e.title}」的验证要写清楚还差什么`);
  }
});
