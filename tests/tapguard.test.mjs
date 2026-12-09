// 屏幕键盘「按一下点两处」的测试（js/tap-guard.js）：node --test tests/
// 屏幕键盘手指一按下就打字；手指抬起后浏览器还会补一个 click，落在同一个位置。
// 按「确定」换了画面，这个 click 就点到了新画面同一处的大按钮（「开始默写」「回到今天」），孩子没点就被跳过了。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const TAPGUARD = require(join(root, 'js/tap-guard.js'));
const page = f => readFileSync(join(root, f), 'utf8');

test('按键后紧跟着、落在同一处的那一下 click 吞掉，而且只吞一次', () => {
  const g = TAPGUARD.create();
  g.down(330, 810, 1000);                                   // 按「确定」
  assert.equal(g.ghost(332, 808, 1120, false), true, '手指抬起补出来的 click 要吞掉');
  assert.equal(g.ghost(330, 810, 1300, false), false, '再点一下是孩子自己点的，要放行');
});

test('打完字马上点别处的按钮（左上角 ✕、「不会写，看答案」）照常能点', () => {
  const g = TAPGUARD.create();
  g.down(330, 810, 1000);
  assert.equal(g.ghost(30, 32, 1150, false), false);
  g.down(200, 700, 2000);
  assert.equal(g.ghost(195, 480, 2100, false), false);
});

test('隔了一会儿再点同一个位置，是孩子自己点的，放行', () => {
  const g = TAPGUARD.create();
  g.down(330, 810, 1000);
  assert.equal(g.ghost(330, 810, 1000 + TAPGUARD.MS + 1, false), false);
});

test('click 落在键上（键盘还在）不用管，也不留着去吞后面的点击', () => {
  const g = TAPGUARD.create();
  g.down(40, 650, 1000);
  assert.equal(g.ghost(40, 650, 1080, true), false);
  assert.equal(g.ghost(40, 650, 1200, false), false);
});

test('没按过屏幕键盘，什么都不吞（回车键触发的按钮、平时的点击）', () => {
  const g = TAPGUARD.create();
  assert.equal(g.ghost(0, 0, 5, false), false);
  assert.equal(g.ghost(330, 810, 1000, false), false);
});

test('背单词、英语句子两个页面都用上了：按键时记下位置，点击先过一遍再交给按钮', () => {
  for (const f of ['index.html', 'juzi.html']) {
    const h = page(f);
    assert.match(h, /<script src="js\/tap-guard\.js"><\/script>/, f + ' 要加载 js/tap-guard.js');
    assert.match(h, /tapGuard\.down\(e\.clientX, e\.clientY, e\.timeStamp\)/, f + ' 按键（pointerdown）时要记下位置');
    assert.match(h, /tapGuard\.ghost\(e\.clientX, e\.clientY, e\.timeStamp, !!e\.target\.closest\('\[data-k\]'\)\)/, f + ' 点击时要先过一遍');
    assert.match(h, /\}, true\);/, f + ' 这个检查要在捕获阶段，赶在按钮之前');
  }
});
