// 提示音通道的测试：手机上「音效关一下再开一下才有声音」的问题（2026-12-13）
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { makeSound } = createRequire(import.meta.url)(join(root, 'js/sound.js'));

// 照苹果手机的规矩做一个假的：不在「真的点击」里，通道打不开
function phone() {
  const P = { gesture: false, all: [], heard: [], now: 1000 };
  P.AC = class {
    constructor() { this.state = P.gesture ? 'running' : 'suspended'; this.t0 = P.now; this.frozen = false; P.all.push(this); }
    get currentTime() { return this.frozen ? 5 : (P.now - this.t0) / 1000; }
    resume() { if (P.gesture) { this.state = 'running'; return Promise.resolve(); } return new Promise(() => {}); }
    close() { this.state = 'closed'; return Promise.resolve(); }
  };
  P.snd = makeSound(P.AC, () => P.on !== false, () => P.now);
  P.beep = () => P.snd.play(c => { P.heard.push(c.state); });
  P.tap = () => { P.gesture = true; P.snd.wake(); P.gesture = false; };   // 点完松手
  return P;
}

test('点过一下屏幕以后，手指「按下」时的提示音也有声音', () => {
  const P = phone();
  P.tap(); P.beep();
  assert.deepEqual(P.heard, ['running']);
  assert.equal(P.all.length, 1, '不重复建通道');
});

test('通道被系统停掉（锁屏、来语音）：下一次点屏幕就恢复', () => {
  const P = phone();
  P.tap(); P.all[0].state = 'interrupted'; P.tap(); P.beep();
  assert.deepEqual(P.heard, ['running']);
});

test('切出去再回来：旧通道关掉，点一下就用新的', () => {
  const P = phone();
  P.tap(); P.snd.drop();
  assert.equal(P.all[0].state, 'closed');
  P.tap(); P.beep();
  assert.equal(P.all.length, 2); assert.deepEqual(P.heard, ['running']);
});

test('通道说自己开着、其实时钟停了（苹果切后台的老毛病）：换一个新的', () => {
  const P = phone();
  P.tap(); P.all[0].frozen = true; P.tap(); P.now += 2000; P.tap(); P.beep();
  assert.ok(P.all.length >= 2); assert.equal(P.all[0].state, 'closed');
  assert.deepEqual(P.heard, ['running']);
});

test('通道没打开时不把声音攒着，免得后来一起响', async () => {
  const P = phone();
  P.beep(); P.beep();
  assert.deepEqual(P.heard, []);
  P.tap(); await new Promise(r => setTimeout(r, 5));
  assert.deepEqual(P.heard, []);
});

test('音效关着，就不去开声音通道', () => {
  const P = phone(); P.on = false;
  P.tap(); assert.equal(P.all.length, 0);
});

test('浏览器不支持也不报错', () => {
  const s = makeSound(undefined, () => true);
  s.wake(); s.play(() => assert.fail('不该响')); s.drop();
});

test('四个页面都用这个模块，不再自己建声音通道', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html', 'shuxue.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    assert.match(h, /<script src="js\/sound\.js\?v=/, f);
    assert.match(h, /SND\.use\(\(\) => st\.settings\.sfx\)/, f);
    assert.match(h, /SND\.play\(actx =>/, f);
    assert.doesNotMatch(h, /new \(window\.AudioContext/, f);
  }
  const d = readFileSync(join(root, 'dazi.html'), 'utf8');   // 打字页的进度变量叫 db.st
  assert.match(d, /<script src="js\/sound\.js\?v=/); assert.match(d, /SND\.use\(\(\) => db\.st\.settings\.sfx\)/); assert.match(d, /SND\.play\(/); assert.doesNotMatch(d, /AudioContext/);
});

test('有道连着没加载出来：只歇 30 秒就再试；没有自带朗读的手机一直试有道', () => {
  for (const f of ['index.html', 'yuwen.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    assert.doesNotMatch(h, /Date\.now\(\) \+ 3e5/, f + '：不再歇 5 分钟');
    assert.match(h, /Date\.now\(\) \+ 3e4/, f);
    assert.match(h, /const CAN_TTS = /, f);
  }
});

test('切出去时正读着的词，回来先重读一遍，不会漏掉（三个听写页）', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    assert.match(h, /S\.cut = S\.cut \|\| !!S\.reading; S\.paused = true; S\.reading = false;/, f + '：切出去时记下来');
    assert.match(h, /autoGo\(\) \{[^\n]*if \(S\.cut\) return (sayThen|paperSay)\(/, f + '：回来重读');
    assert.match(h, /S\.cut = false; S\.reading = true;/, f + '：重读以后清掉');
  }
});
