/* 网站有哪些练习：只在这里写一次，别处都跟着它，不再各写各的。
   - 收集箱「提意见」的「哪个地方」（shouji.html）
   - 后台认哪些地方（cloud-functions/_lib/places.js，npm run stamp 照这里生成）
   - 盖版本号、算 CSP 的页面名单（tools/stamp.mjs 的 PAGES）
   加一个新练习：在 LIST 里加一行，再跑 npm run stamp。页面没登记，npm test 会报错。
   name 会存进收集箱的记录里：已经用过的名字不要改，不然以前交的意见对不上。名字 2～6 个字。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.MODULES = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LIST = [
    { page: 'index.html', name: '背单词' },
    { page: 'juzi.html', name: '英语句子' },
    { page: 'juxing.html', name: '英语句型' },
    { page: 'yuwen.html', name: '语文听写' },
    { page: 'jisuan.html', name: '计算练习' },
    { page: 'shuxue.html', name: '周长' },
    { page: 'dazi.html', name: '打字练习' }
  ];
  const OTHER = '其他';   // 说不清是哪个地方的，排在最后
  // 「哪个地方」的选项：每个练习一个，最后是「其他」
  function places() { return this.LIST.map(x => x.name).concat(this.OTHER); }
  return { LIST, OTHER, places };
});
