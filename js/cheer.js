/* 学完、默写完、听写完、做完题以后说的一句鼓励的话。
   背单词、英语句子、英语句型、语文听写、数学五个页面共用：改这里，五个页面都跟着变。
   每次随机挑一句，不和上一句重复。 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.CHEER = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  const LINES = {
    // 全部一次做对
    perfect: [
      '你的认真，每一笔都看得见。',
      '这是你一点一点挣来的。',
      '今天的你，又厉害了一点。',
      '记得牢，写得准，为你骄傲！',
      '稳稳的，像个小老师！',
      '你的努力，今天开花了。'
    ],
    // 有做错的
    some: [
      '写错的地方，就是明天变强的地方。',
      '慢慢来，每一下都算数。',
      '敢写出来，就已经很勇敢了。',
      '订正一次，就记牢一层。',
      '今天会的比昨天多，这就是进步。',
      '坚持做完，本身就很了不起。'
    ],
    // 新的学完了，马上要默写
    learned: [
      '学得真认真！相信自己。',
      '你比自己想的更厉害。',
      '认真学过的，脑子都会帮你记着。',
      '深呼吸，你可以的！',
      '每学会一个，就多一个本领。'
    ]
  };
  let last = '';
  function pick(kind, rnd) {
    const a = LINES[kind] || LINES.some;
    let s = a[Math.floor((rnd || Math.random)() * a.length) % a.length];
    if (s === last && a.length > 1) s = a[(a.indexOf(s) + 1) % a.length];
    last = s;
    return s;
  }
  return { LINES, pick };
});
