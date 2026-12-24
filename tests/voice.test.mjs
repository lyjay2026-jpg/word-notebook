// 朗读（js/voice.js）的测试：2026-12-13「默几个就没声音了，还一直往下走」
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const { makeVoice } = createRequire(import.meta.url)(join(root, 'js/voice.js'));
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 照 iPad 的规矩做一个假的：
   - 播放器没在「真的点击」里放过东西，就不准出声；每个新播放器都要重新点一次
   - 设备朗读没在点击里叫过，就直接忽略：不出声、没有事件、也不报错 */
function ipad(o = {}) {
  const P = { gesture: false, players: [], heard: [], spoke: [], fetched: [], net: 'ok', tts: 'ok', files: 'ok', logs: [], snd: [], ttsOpen: false, ...o };
  P.Audio = class {
    constructor() { P.players.push(this); this.open = false; this.currentTime = 0; this.duration = NaN; this.ended = false; this.paused = true; this.src = ''; }
    removeAttribute() { this.src = ''; } load() {}
    pause() { if (this.paused) return; this.paused = true; clearTimeout(this.t); if (this.onpause) this.onpause(); }
    play() {
      if (P.gesture) this.open = true;
      if (!this.open) return Promise.reject(Object.assign(new Error('x'), { name: 'NotAllowedError' }));
      const src = this.src; if (/^data:/.test(src)) return Promise.resolve();
      this.ended = false; this.currentTime = 0; clearTimeout(this.t);
      const bad = P.broken === this || P.files === 'bad' || (P.net !== 'ok' && !/^blob:/.test(src));
      if (P.files === 'hang') return new Promise(() => {});
      if (bad) { this.t = setTimeout(() => this.onerror && this.onerror(), 2); return new Promise(() => {}); }
      this.paused = false;
      this.t = setTimeout(() => {
        if (this.src !== src) return; this.duration = P.dur || .5; this.onplaying && this.onplaying(); P.heard.push(src);
        if (P.cutIn) { P.cutIn = false; this.currentTime = .2; this.paused = true; return this.onpause && this.onpause(); }
        this.t = setTimeout(() => { this.currentTime = this.duration; this.ended = this.paused = true; this.onpause && this.onpause(); this.onended && this.onended(); }, P.dur ? P.dur * 60 / (this.playbackRate || 1) : 5);
      }, 2);
      return Promise.resolve();
    }
  };
  P.synth = {
    speaking: false, pending: false, cancels: 0,
    cancel() { this.cancels++; P.cancelAt = Date.now(); this.speaking = this.pending = false; }, resume() {},
    speak(u) {
      if (P.gesture) P.ttsOpen = true;
      if (!P.ttsOpen) return;
      if (u.volume === 0) return;
      P.spoke.push({ text: u.text, since: P.cancelAt ? Date.now() - P.cancelAt : null });
      if (P.tts !== 'ok') return;
      this.speaking = true;
      setTimeout(() => { u.onstart && u.onstart(); setTimeout(() => { this.speaking = false; u.onend && u.onend(); }, 4); }, 2);
    }
  };
  P.Utter = class { constructor(t) { this.text = t; } };
  P.fetch = u => { P.fetched.push(u); return P.net === 'ok' ? Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(4)) }) : P.net === 'slow' ? new Promise(() => {}) : Promise.reject(new Error('断网')); };
  const store = new Map();
  P.V = makeVoice({
    Audio: P.Audio, synth: P.noTts ? null : P.synth, Utter: P.noTts ? null : P.Utter, fetch: P.fetch,
    blobUrl: (b, type) => { P.type = type; return 'blob:' + (++P.blobs || (P.blobs = 1)); },
    store: { getItem: k => store.get(k) || null, setItem: (k, v) => store.set(k, v) }, page: 'test',
    snd: () => ({ soft: () => P.snd.push('soft'), fix: () => P.snd.push('fix'), state: () => 'running' }),
    T: { fetch: 40, load: 200, start: 30, blob: 30, tts: 30, gap: 12, again: 5, rep: 5, slow: 10, unit: 60 }
  });
  P.tap = f => { P.gesture = true; P.V.tap(); if (f) f(); P.gesture = false; };
  P.item = (w, extra) => ({ w, srcs: [{ k: '录音', url: 'audio/' + w + '.m4a', pre: true }], tts: { text: w, lang: 'zh-CN', rate: .7 }, ...extra });
  P.read = (it, n = 1) => new Promise(r => P.V.read(typeof it === 'string' ? P.item(it) : it, n, { ok: () => r('读完了'), fail: w => r('没声音：' + w) }));
  return P;
}

test('正常：一次点击以后，定时器里一个接一个地读，都用同一个播放器、都放录音', async () => {
  const P = ipad(); P.tap();
  for (const w of ['山坡', '学校', '飘扬']) assert.equal(await P.read(w), '读完了');
  assert.equal(P.players.length, 1); assert.equal(P.heard.length, 3); assert.equal(P.spoke.length, 0);
  assert.equal(P.synth.cancels, 0, '没用到设备朗读，就不去取消它');
  assert.equal(P.type, 'audio/mp4', '不管服务器说是什么类型，都按 audio/mp4 放');
});

test('读几遍就真的放几遍，全部读完才算完', async () => {
  const P = ipad(); P.tap();
  assert.equal(await P.read('山坡', 3), '读完了'); assert.equal(P.heard.length, 3);
});

test('放慢读：快慢和「声调不变」都设上，等的时间跟着变长，不会读到一半当成卡住；读中文时改回原来的快慢', async () => {
  const P = ipad({ dur: 20 }); P.tap(); const it = P.item('slow'); it.srcs[0].rate = .8;   // 假的 1 秒 = 60 毫秒：放慢后 1.5 秒，不除以语速的话 1.38 秒就停了
  assert.equal(await P.read(it), '读完了'); const a = P.players[0];
  assert.deepEqual([a.playbackRate, a.defaultPlaybackRate, a.preservesPitch, a.webkitPreservesPitch], [.8, .8, true, true]); assert.equal(P.heard.length, 1, '没有重读'); assert.equal(P.V.logs().length, 1); assert.ok(P.V.logs()[0].ok);
  P.dur = 1; assert.equal(await P.read('中文'), '读完了'); assert.deepEqual([a.playbackRate, a.defaultPlaybackRate], [1, 1]);
});

test('开始前下载好的录音，中途断网照样有声', async () => {
  const P = ipad(); P.tap();
  const steps = []; await P.V.preload(['a', 'b', 'c'].map(w => 'audio/' + w + '.m4a'), (n, all) => steps.push(n + '/' + all));
  assert.equal(steps.at(-1), '3/3');
  P.net = 'off';
  for (const w of ['a', 'b', 'c']) assert.equal(await P.read(w), '读完了');
  assert.equal(P.spoke.length, 0);
});

test('录音放不出来：换设备朗读，开头那一下点击已经把它解锁了', async () => {
  const P = ipad({ files: 'bad' }); P.tap();
  await sleep(5);
  assert.equal(await P.read('山坡'), '读完了'); assert.equal(P.spoke.length, 1);
});

test('录音和设备朗读都没声音：自动修一次再读，还不行就报「没声音」，绝不当成读完了', async () => {
  for (const o of [{ files: 'bad', tts: 'stuck' }, { files: 'hang', tts: 'stuck' }, { net: 'off', tts: 'stuck' }, { net: 'slow', tts: 'stuck' }, { files: 'bad', noTts: true }]) {
    const P = ipad(o); P.tap();
    assert.match(await P.read('山坡'), /^没声音/, JSON.stringify(o));
    assert.equal(P.snd.filter(x => x === 'soft').length, 1, '自动修了一次');
    const g = P.V.logs(); assert.equal(g.length, 2, '两次都记进日志'); assert.ok(g.every(x => !x.ok && x.err && x.w === '山坡'));
  }
});

test('从来没点过屏幕：录音被拒绝、设备朗读没反应，也要报「没声音」', async () => {
  const P = ipad(); assert.match(await P.read('山坡'), /^没声音/);
});

test('第一次没声音、自动修一次就好了：接着读，不打扰孩子', async () => {
  const P = ipad({ files: 'bad', tts: 'stuck' }); P.tap();
  const r = P.read('山坡'); setTimeout(() => { P.files = 'ok'; }, 30);
  assert.equal(await r, '读完了'); assert.equal(P.players.length, 1, '自动修不换播放器：新的要点一下才准出声');
});

test('正读着被系统打断（来电话、别的声音）：不算读完，重读', async () => {
  const P = ipad({ cutIn: true }); P.tap();
  assert.equal(await P.read('山坡'), '读完了'); assert.equal(P.heard.length, 2);
  assert.deepEqual(P.V.logs().map(x => x.ok), [false, true]);
});

test('「修复声音」：换一个新播放器，当场解锁，声音通道也换新的', async () => {
  const P = ipad({ tts: 'stuck' }); P.tap(); P.broken = P.players[0];
  assert.match(await P.read('山坡'), /^没声音/);
  P.gesture = true; P.V.tap(); P.V.fix(); P.gesture = false;
  assert.equal(P.players.length, 2); assert.ok(P.snd.includes('fix'));
  assert.equal(await P.read('山坡'), '读完了');
});

test('切出去再回来：马上轻修一次；下一次点屏幕换新播放器', async () => {
  const P = ipad(); P.tap(); assert.equal(await P.read('a'), '读完了');
  P.V.away(); P.V.back(); assert.ok(P.snd.includes('soft'));
  P.broken = P.players[0]; P.tap();
  assert.equal(P.players.length, 2); assert.equal(await P.read('b'), '读完了');
});

test('回来以后正读着的时候点了别的按钮：不打断正在读的', async () => {
  const P = ipad(); P.tap(); P.V.away(); P.V.back();
  const r = P.read('a'); await sleep(1); P.tap(); assert.equal(await r, '读完了');
});

test('设备朗读正忙：先取消，隔 200 毫秒左右再读', async () => {
  const P = ipad({ files: 'bad' }); P.tap(); P.synth.speaking = true;
  assert.equal(await P.read('山坡'), '读完了');
  assert.equal(P.synth.cancels, 1); assert.ok(P.spoke[0].since >= 10, '隔了一下：' + P.spoke[0].since);
  const real = readFileSync(join(root, 'js/voice.js'), 'utf8'); assert.match(real, /gap: 200/);
});

test('停下或者换下一个词：前一个不再回调，也不再出声', async () => {
  const P = ipad(); P.tap(); let called = 0;
  P.V.read(P.item('a'), 3, { ok: () => called++, fail: () => called++ });
  assert.equal(await P.read('b'), '读完了'); P.V.read(P.item('c'), 3, { ok: () => called++, fail: () => called++ });
  await sleep(1); P.V.stop(); await sleep(60); assert.equal(called, 0);
});

test('网慢：等着下载的时候告诉页面「加载中」，下好了就读', async () => {
  const P = ipad(); P.tap(); const w = [];
  P.net = 'slow'; const r = new Promise(res => P.V.read(P.item('a'), 1, { ok: () => res('读完了'), fail: () => res('没声音'), wait: on => w.push(on) }));
  await sleep(20); assert.deepEqual(w, [true]); await r; assert.equal(w.at(-1), false);
});

test('下载卡住不回：不一直占着，网好了马上就能重新下', async () => {
  const P = ipad({ net: 'slow', tts: 'stuck' }); P.tap(); P.V.preload(['audio/a.m4a', 'audio/b.m4a']);
  const r = P.read('a'); setTimeout(() => { P.net = 'ok'; }, 20);
  assert.equal(await r, '读完了', '自动修的那一次重新下载');
  P.gesture = true; P.V.fix(); P.gesture = false; assert.equal(await P.read('b'), '读完了', '点「修复声音」以后别的词也重新下');
});

test('日志：只留最近 30 次，记下哪种声音、有没有出声、用了多久；存不了也不影响读', async () => {
  const P = ipad(); P.tap();
  for (let i = 0; i < 34; i++) await P.read('w' + i);
  const g = P.V.logs(); assert.equal(g.length, 30); assert.equal(g.at(-1).w, 'w33');
  assert.deepEqual([g[0].k, g[0].ok, typeof g[0].ms, g[0].p], ['录音', true, 'number', 'test']);
});

test('读到一半切出去：告诉页面这个词没读完；读完了再切出去、或者自己停的，不算', async () => {
  const P = ipad(); P.tap(); P.V.read(P.item('a'), 2, {}); await sleep(3); P.V.away(); assert.equal(P.V.lost(), true, '第 1 遍读到一半');
  P.V.stop(); assert.equal(P.V.lost(), true, '页面接着调 stop，不会忘掉'); P.V.back(); P.tap(); assert.equal(await P.read('a'), '读完了'); P.V.away(); assert.equal(P.V.lost(), false, '读完了才走的');
  P.V.back(); P.tap(); P.V.read(P.item('b'), 1, {}); await sleep(1); P.V.stop(); P.V.away(); assert.equal(P.V.lost(), false, '自己停的');
});

test('准备录音的时候切出去过：准备好了也不开始，等点一下；没切出去就直接开始', async () => {
  const P = ipad(); P.tap(); let went = 0, held = null; const urls = ['audio/a.m4a', 'audio/b.m4a'];
  P.V.prep(urls, () => {}, () => went++, go => { held = go; }); P.V.away(); await sleep(20); assert.equal(went, 0); assert.equal(typeof held, 'function');
  P.V.back(); await sleep(20); assert.equal(went, 0, '回来了也等点一下'); held(); assert.equal(went, 1);
  held = null; P.V.prep(['audio/c.m4a'], () => {}, () => went++, go => { held = go; }); await sleep(20); assert.equal(went, 2); assert.equal(held, null);
});

const has = (h, re, msg) => assert.ok(re.test(h), msg + '：少了 ' + re), not = (h, re, msg) => assert.ok(!re.test(h), msg + '：不该有 ' + re);
test('三个听写页都走 js/voice.js，不再自己建播放器、自己调设备朗读', () => {
  for (const f of ['index.html', 'juzi.html', 'yuwen.html']) {
    const h = readFileSync(join(root, f), 'utf8');
    has(h, /<script src="js\/voice\.js\?v=/, f);
    not(h, /new Audio\(|speechSynthesis\.(speak|cancel)\(|new SpeechSynthesisUtterance/, f);
    for (const re of [/data-a="fixSnd"/, /声音好像出了点问题/, /🔊 再读一遍/, /data-sndlog/]) has(h, re, f);
  }
});

test('语文：不再有「手机自带」这个选项；以前选了的换回录音', () => {
  const h = readFileSync(join(root, 'yuwen.html'), 'utf8');
  not(h, /'voice', 'dev'/, '语文设置');
  has(h, /\['tt', 'yd'\]\.includes\(st\.settings\.voice\)\) st\.settings\.voice = 'tt'/, '语文');
});
