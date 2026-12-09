/* 屏幕键盘「按一下点两处」：背单词、英语句子两个页面共用。
   屏幕键盘手指一按下（pointerdown）就打字，手指抬起后浏览器还会补一个 click，落在同一个位置。
   按「确定」换了画面时，这个 click 会点到新画面同一处的大按钮（「开始默写」「回到今天」），
   孩子没点，那一页就被跳过了。这里记下按键的位置和时间，紧跟着、落在同一处的那一下 click 吞掉。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.TAPGUARD = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const MS = 800;   // 按下到补出 click 最多隔这么久（毫秒）；按得更久，浏览器当成长按，不补 click
  const PX = 30;    // 补出来的 click 和按下的位置差不了多少（像素）
  function create() {
    let last = null;
    return {
      // 屏幕键盘的键被按下
      down(x, y, t) { last = { x, y, t }; },
      // 这个 click 是不是刚才按键补出来的。onKey：落在键上（键盘还在，不用管）
      ghost(x, y, t, onKey) {
        if (!last) return false;
        const p = last; last = null;
        if (onKey) return false;
        return t - p.t >= 0 && t - p.t <= MS && Math.abs(x - p.x) <= PX && Math.abs(y - p.y) <= PX;
      }
    };
  }
  return { MS, PX, create };
});
