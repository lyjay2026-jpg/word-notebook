// 首页「本周一句」（data/weekly.json）的测试：node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DATA = JSON.parse(readFileSync(join(root, 'data/weekly.json'), 'utf8'));
const W = DATA.weeks;
const HTML = readFileSync(join(root, 'index.html'), 'utf8');

test('每周一句：每条都有日期、中文、英文，日期是星期一、从早到晚排、不重复', () => {
  assert.ok(W.length >= 1);
  W.forEach((w, i) => {
    assert.match(w.from, /^\d{4}-\d\d-\d\d$/, '日期格式：' + w.from);
    assert.equal(new Date(w.from + 'T00:00:00Z').getUTCDay(), 1, w.from + ' 不是星期一');
    if (i) assert.ok(w.from > W[i - 1].from, w.from + ' 要排在 ' + W[i - 1].from + ' 后面，也不能重复');
    for (const k of ['zh', 'en']) assert.ok(typeof w[k] === 'string' && w[k].trim(), w.from + ' 少了 ' + k);
    assert.match(w.zh, /[一-鿿]/, w.from + ' 的 zh 要是中文');
    assert.doesNotMatch(w.en, /[一-鿿]/, w.from + ' 的 en 里混了中文');
  });
});

test('每周一句：中文、英文都只放一句话，不加解释、原文、出处（让人自己悟）', () => {
  for (const w of W) {
    assert.ok(w.zh.length <= 30, w.from + ' 的中文太长了，只放那一句');
    assert.ok(w.en.length <= 100, w.from + ' 的英文太长了，只放那一句');
    assert.ok((w.zh.match(/[。！？；]/g) || []).length <= 1, w.from + ' 的中文不止一句');
    assert.ok((w.en.match(/[.!?;](\s|$)/g) || []).length <= 1, w.from + ' 的英文不止一句');
    assert.deepEqual(Object.keys(w).filter(k => !['from', 'zh', 'en', 'who'].includes(k)), [], w.from + ' 多了别的内容');
  }
});

test('每周一句：每条都做好了英文朗读，记在 picks-en.json 里', () => {
  const picks = JSON.parse(readFileSync(join(root, 'tools/voice/picks-en.json'), 'utf8'));
  for (const w of W) {
    const sid = 'week-' + w.from, f = join(root, 'audio-en', sid + '.m4a');
    assert.ok(existsSync(f), '缺音频：' + f);
    assert.ok(statSync(f).size > 3000, '音频太小：' + sid);
    assert.ok(picks[sid], 'picks-en.json 里没有：' + sid);
  }
});

test('2026-12-07 这一周：敲石头的第 101 下', () => {
  assert.deepEqual(W.find(x => x.from === '2026-12-07'), { from: '2026-12-07', zh: '敲石头的第 101 下', en: 'The hundred and first blow', who: '雅各布·里斯' });
});

test('首页：读 data/weekly.json，按今天挑已经开始的最新一条，放在最上面，能点着听', () => {
  assert.ok(HTML.includes("fetch('data/weekly.json')"));
  assert.ok(HTML.includes('x.from <= t'), '还没到日子的不能提前显示');
  assert.ok(HTML.includes('h += weekCard();'));
  assert.ok(HTML.includes('data-a="weekSay"') && HTML.includes('weekSay() { weekSay(); }'));
  assert.ok(HTML.includes("'audio-en/week-' + WEEK.from + '.m4a'"));
  assert.ok(/\nrender\(\);\nloadWeek\(\);\n/.test(HTML));
});
