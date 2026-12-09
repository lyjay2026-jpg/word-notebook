// 做完、学完以后鼓励的话（js/cheer.js）的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const CHEER = require(join(root, 'js/cheer.js'));
const page = f => readFileSync(join(root, f), 'utf8');

test('鼓励的话：三种情况都有，每句是短短的一句，不重复', () => {
  const all = [];
  for (const k of ['perfect', 'some', 'learned']) {
    assert.ok(CHEER.LINES[k].length >= 4, k + ' 太少了');
    for (const s of CHEER.LINES[k]) {
      assert.ok(s.length <= 18, '太长了，只要一句：' + s);
      assert.match(s, /[。！]$/, '结尾要有句号或叹号：' + s);
      assert.ok((s.match(/[。！？]/g) || []).length <= 2, '不止一句：' + s);
      all.push(s);
    }
  }
  assert.equal(new Set(all).size, all.length, '有重复的句子');
});

test('鼓励的话：四个页面共用，不提「词、句、题」；全对那组不再说「全对」（标题已经说了）', () => {
  for (const k of Object.keys(CHEER.LINES)) for (const s of CHEER.LINES[k]) assert.doesNotMatch(s, /[词句题]/, s);
  for (const s of CHEER.LINES.perfect) assert.doesNotMatch(s, /全对/, s);
});

test('鼓励的话：按情况挑，连着两次不会挑到同一句', () => {
  const zero = () => 0;
  assert.ok(CHEER.LINES.perfect.includes(CHEER.pick('perfect')));
  assert.ok(CHEER.LINES.learned.includes(CHEER.pick('learned')));
  const a = CHEER.pick('some', zero), b = CHEER.pick('some', zero);
  assert.notEqual(a, b);
  assert.ok(CHEER.LINES.some.includes(CHEER.pick('不认识的情况')));
});

test('四个页面：都引入 js/cheer.js，在结果标题下面加一句；背单词、英语句子学完也加一句', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html', 'shuxue.html']) {
    const h = page(f);
    assert.ok(h.includes('<script src="js/cheer.js"></script>'), f);
    assert.ok(h.includes('function cheerLine(o, kind)'), f);
    assert.ok(h.includes('.cheer{'), f);
  }
  for (const f of ['index.html', 'juzi.html']) {
    const h = page(f);
    assert.ok(h.includes("都学过啦</h2>${cheerLine(S, 'learned')}"), f + ' 学完');
    assert.ok(h.includes("<h2 class=\"res-h\">${title}</h2>${cheerLine(r, r.right === r.total ? 'perfect' : 'some')}"), f + ' 默写完');
  }
  assert.ok(page('yuwen.html').includes("${cheerLine({}, wrong.length ? 'some' : 'perfect')}"));
  assert.ok(page('shuxue.html').includes("${cheerLine({}, S.first === n ? 'perfect' : 'some')}"));
});
