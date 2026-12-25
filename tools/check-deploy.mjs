// 打包后检查实际上传目录（包括隐藏项），只检查，不修改。用法见 docs/deploy.md。
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';

import { PAGES, withCsp } from './stamp.mjs';

// package.json 也不能传：命令行工具会把它当成普通网页文件放出去，谁都能打开（后端要用的 SDK 拷在 cloud-functions/_lib 里，用不着它）
const blocked = /^(?:\.git|node_modules|package(?:-lock)?\.json)$|^\.env|\.(?:md|map)$/i;
const blockedDir = /^(?:tools|tests|audio-old)$/i;
const playwrightConfig = /(?:^|[._-])playwright.*config|^\.?playwrightrc(?:\.|$)/i;

const BACKEND = ['cloud-functions/api/inbox/index.js', 'cloud-functions/api/inbox/photo.js', 'cloud-functions/_lib/inbox.js', 'cloud-functions/_lib/places.js', 'cloud-functions/_lib/pages-blob.cjs'];

function check(root) {
  const bad = [];
  let files = 0;
  function visit(path, entry) {
    const name = basename(path);
    if (blocked.test(name) || playwrightConfig.test(name) || (entry.isDirectory() && blockedDir.test(name))) {
      bad.push(relative(root, path) || name);
    } else if (entry.isDirectory()) {
      for (const child of readdirSync(path, { withFileTypes: true })) visit(join(path, child.name), child);
    } else if (entry.isFile()) {
      files++;
    } else {
      // 不跟随符号链接，避免把目录外的内容带进上传包。
      bad.push(relative(root, path) + '（符号链接或特殊文件）');
    }
  }
  const stat = lstatSync(root);
  if (!stat.isDirectory()) throw new Error('请选择实际上传目录，不能是文件或符号链接');
  visit(root, stat);
  if (bad.length) throw new Error('发现禁止上传的项目\n' + bad.map(p => '  ' + JSON.stringify(p)).join('\n'));
  if (!files) throw new Error('上传目录中没有文件');
  // 有收集箱的页面，就要带上后端和它的 SDK，少一个都不行
  if (existsSync(join(root, 'shouji.html'))) {
    const less = BACKEND.filter(p => !existsSync(join(root, p)));
    if (less.length) throw new Error('收集箱的后端没有打包进来\n' + less.map(p => '  ' + p).join('\n'));
  }
  const read = name => readFileSync(join(root, name), 'utf8');
  try {
    const raw = read('edgeone.json');
    const expected = withCsp(JSON.parse(raw), PAGES.map(read));
    if (JSON.stringify(expected) !== JSON.stringify(JSON.parse(raw))) throw new Error();
  } catch {
    throw new Error('页面或 edgeone.json 缺失，或 CSP 哈希不符，请运行 npm run stamp 后重新打包');
  }
  console.log(`部署前检查通过，共 ${files} 个文件，目录 ${root}`);
}

try {
  const [dir = process.env.OUT ?? 'dist', ...extra] = process.argv.slice(2);
  if (!dir.trim() || extra.length) throw new Error('用法 npm run check:deploy -- "$OUT"');
  check(resolve(dir));
} catch (error) {
  console.error('部署前检查失败，' + error.message);
  process.exitCode = 1;
}
