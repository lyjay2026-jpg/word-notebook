// 导入备份前对整份文件的检查（js/progress.js 的 Progress.safe）。单独跑：node --test tests/progress.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const Progress = new Function(readFileSync(new URL('../js/progress.js', import.meta.url), 'utf8') + ';return Progress')();
const J = s => JSON.parse(s);   // 备份是从文件里读出来的，__proto__ 只有这样才会变成普通的键

test('单词图片按单词存：给 prototype、constructor 配了图的备份照样认', () => {
  assert.equal(Progress.safe(J('{"app":"danci-xiaoben","st":{"v":1},"pics":{"prototype":"🧪","constructor":"🏗️","apple":"🍎"}}')), true);
  assert.equal(Progress.valid('pics', J('{"prototype":"🧪","constructor":"data:image/jpeg;base64,AAAA"}')), true);
});

test('想改到内置对象上的备份不认：__proto__ 一律不行，constructor、prototype 下面不能再套一层', () => {
  for (const bad of [
    '{"st":{"__proto__":{"x":1}}}', '{"pics":{"__proto__":"🧪"}}', '{"__proto__":1}',
    '{"st":{"constructor":{}}}', '{"st":{"constructor":{"prototype":{"x":1}}}}', '{"pics":{"prototype":{"x":1}}}', '{"pics":{"constructor":["x"]}}'
  ]) assert.equal(Progress.safe(J(bad)), false, bad);
});

test('套得太深、数字不是正常数字的不认；普通的备份认', () => {
  assert.equal(Progress.safe(J('['.repeat(80) + '0' + ']'.repeat(80))), false);
  assert.equal(Progress.safe({ st: { stars: Infinity } }), false);
  assert.equal(Progress.safe(J('{"app":"danci-xiaoben","st":{"v":1,"stars":3,"words":{"w1":{"w":"apple","err":null}}},"pics":{}}')), true);
});
