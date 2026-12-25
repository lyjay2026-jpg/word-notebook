import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { PAGES } from '../tools/stamp.mjs';
// 真的页面和 edgeone.json（CSP 要对得上），再放上收集箱的后端（有 shouji.html 就得带着）
const BACKEND = ['cloud-functions/api/inbox/index.js', 'cloud-functions/api/inbox/photo.js', 'cloud-functions/_lib/inbox.js', 'cloud-functions/_lib/places.js', 'cloud-functions/_lib/pages-blob.cjs'];
function pages(out) {
  for (const name of [...PAGES, 'edgeone.json']) copyFileSync(new URL('../' + name, import.meta.url), join(out, name));
  for (const f of BACKEND) { mkdirSync(dirname(join(out, f)), { recursive: true }); writeFileSync(join(out, f), ''); }
}
const script = fileURLToPath(new URL('../tools/check-deploy.mjs', import.meta.url));
function fixture(t) {
  const cwd = mkdtempSync(join(tmpdir(), 'check-deploy-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const env = { ...process.env };
  delete env.OUT;
  const run = (...args) => spawnSync(process.execPath, [script, ...args], { cwd, env, encoding: 'utf8' });
  return { cwd, env, run };
}

test('部署检查只扫描指定目录，命令行参数优先于 OUT 和默认的 dist', t => {
  const { cwd, env, run } = fixture(t);
  const out = join(cwd, '打包 目录');
  mkdirSync(out);
  for (const name of ['index.html', 'edgeone.json', 'app.min.js', '录音.m4a', 'LICENSE.txt']) writeFileSync(join(out, name), '');
  pages(out);
  mkdirSync(join(cwd, 'dist'));
  writeFileSync(join(cwd, 'dist', '.env.local'), '');
  assert.equal(run().status, 1);
  env.OUT = out;
  assert.equal(run().status, 0);
  assert.equal(run('dist').status, 1);
  env.OUT = 'dist';
  assert.equal(run(out).status, 0);
});

test('部署检查列出所有禁传项，包括隐藏路径、大小写变体和工作树的 .git 文件', t => {
  const { cwd, run } = fixture(t);
  const nested = join(cwd, '.hidden', 'static');
  mkdirSync(nested, { recursive: true });
  writeFileSync(join(cwd, 'index.html'), '');
  writeFileSync(join(cwd, '.git'), '');
  const dirs = ['.GiT', 'node_modules', 'tools', 'TESTS', 'audio-old'];
  const files = ['.env', '.ENV.local', '.envrc', '说明.MD', 'app.js.map', 'playwright.config.ts', 'playwright-ct.config.mjs', '.playwrightrc', 'package.json', 'package-lock.json'];
  for (const name of dirs) mkdirSync(join(nested, name));
  for (const name of files) writeFileSync(join(nested, name), '文件内容不能出现在报错里');
  const result = run('.');
  assert.equal(result.status, 1);
  assert.ok(result.stderr.includes('".git"'));
  for (const name of [...dirs, ...files]) assert.ok(result.stderr.includes(join('.hidden', 'static', name)), name);
  assert.doesNotMatch(result.stderr, /文件内容/);
});

test('部署检查拒绝符号链接，即使目录外的目标文件名看起来正常', t => {
  const { cwd, run } = fixture(t);
  const out = join(cwd, 'dist');
  mkdirSync(out);
  writeFileSync(join(out, 'index.html'), '');
  symlinkSync(out, join(cwd, 'link'));
  assert.equal(run('link').status, 1);
  writeFileSync(join(cwd, 'outside.txt'), '');
  symlinkSync('../outside.txt', join(out, 'inside.txt'));
  symlinkSync('.', join(out, 'loop'));
  const result = run();
  assert.equal(result.status, 1);
  assert.match(result.stderr, /inside\.txt/);
  assert.match(result.stderr, /loop/);
});

test('部署检查拒绝缺失、空白、空目录和多个参数，上传根目录本身也要检查', t => {
  const { cwd, run } = fixture(t);
  assert.equal(run().status, 1);
  mkdirSync(join(cwd, 'dist', 'empty'), { recursive: true });
  assert.equal(run().status, 1);
  mkdirSync(join(cwd, 'tools'));
  writeFileSync(join(cwd, 'tools', 'index.html'), '');
  assert.equal(run('tools').status, 1);
  assert.equal(run('tools/index.html').status, 1);
  pages(join(cwd, 'dist'));
  assert.equal(run().status, 0);
  assert.equal(run('').status, 1);
  assert.equal(run('dist', 'tools').status, 1);
});

test('部署检查允许后端代码和拷进来的 SDK；有收集箱页面却漏了后端，就不通过', t => {
  const { cwd, run } = fixture(t), out = join(cwd, 'dist'), sdk = join(out, 'cloud-functions', '_lib', 'pages-blob.cjs');
  mkdirSync(out); pages(out);
  assert.equal(run().status, 0);
  rmSync(sdk);
  const less = run(); assert.equal(less.status, 1); assert.match(less.stderr, /pages-blob\.cjs/);
  writeFileSync(sdk, '');
  assert.equal(run().status, 0);
  mkdirSync(join(out, 'cloud-functions', 'node_modules')); assert.equal(run().status, 1);
});

test('部署包逐页复算 CSP，缺页、改动脚本、缺少哈希都拒绝', t => {
  const { cwd, run } = fixture(t);
  pages(cwd);
  assert.equal(run('.').status, 0);
  for (const p of PAGES) {
    writeFileSync(join(cwd, p), '<script>1</script>');
    assert.equal(run('.').status, 1, p);
    pages(cwd);
  }
  rmSync(join(cwd, PAGES[1]));
  assert.equal(run('.').status, 1);
  pages(cwd);
  writeFileSync(join(cwd, 'edgeone.json'), '{}');
  assert.equal(run('.').status, 1);
});
