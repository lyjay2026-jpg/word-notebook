/* 提示音（叮、噔噔噔）的声音通道，四个页面共用。
   手机只有在「点完松手」（click、touchend）或按键的时候才准网页开声音；手指刚按下（pointerdown）、定时器里都不准。
   锁屏、切到别的 App、来语音，系统还会把通道停掉，不会自己恢复。
   所以：每次真的点屏幕，都顺手看一眼通道是不是开着，没开就打开；切出去就关掉，回来点一下用新的。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  let on = () => true;
  const snd = api.makeSound(root.AudioContext || root.webkitAudioContext, () => on());
  ['touchend', 'click', 'keydown'].forEach(t => document.addEventListener(t, snd.wake, true));
  document.addEventListener('visibilitychange', () => { if (document.hidden) snd.drop(); });
  root.SND = { play: snd.play, soft: snd.soft, fix: snd.fix, state: snd.state, use: f => { on = f; } };   // use：告诉它「音效」现在开没开
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function makeSound(AC, isOn, clock) {
    const now = clock || Date.now;
    let ctx = null, mark = null;   // mark：上次看到通道时钟走到哪
    function drop() {
      const c = ctx; ctx = mark = null;
      if (c) try { const p = c.close(); if (p && p.catch) p.catch(() => {}); } catch (e) {}
    }
    const open = () => { if (!ctx && AC) { try { ctx = new AC(); } catch (e) { ctx = null; } } return ctx; };
    const resume = () => { try { return Promise.resolve(ctx.resume()).catch(() => {}); } catch (e) { return Promise.resolve(); } };
    function wake() {
      if (!isOn()) return;
      // 说自己开着，可是半秒多了时钟一点没走：坏了，换新的
      if (ctx && ctx.state === 'running' && mark && now() - mark.at > 500 && ctx.currentTime === mark.t) drop();
      if (ctx && ctx.state === 'closed') ctx = null;
      if (!open()) return;
      if (ctx.state !== 'running') { mark = null; resume(); return; }
      if (!mark || ctx.currentTime !== mark.t) mark = { t: ctx.currentTime, at: now() };
    }
    // draw(通道)：在通道上排好要响的音。通道没开就试着打开，马上开了才响；开不了就算了，不攒着以后一起响
    function play(draw) {
      if (!isOn() || !open()) return;
      const go = c => { try { draw(c); } catch (e) {} };
      if (ctx.state === 'running') return go(ctx);
      const c = ctx, t0 = now();
      resume().then(() => { if (c === ctx && c.state === 'running' && now() - t0 < 400) go(c); });
    }
    // 给「修复声音」用：soft 叫醒停住的通道（不用点击）；fix 换一个新的（要在点击里）；state 记日志
    const soft = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') resume(); };
    const fix = () => { drop(); wake(); };
    const state = () => (ctx ? ctx.state : '没开');
    return { wake, play, drop, soft, fix, state };
  }
  return { makeSound };
});
