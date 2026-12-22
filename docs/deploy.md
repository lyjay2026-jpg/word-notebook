# 部署前检查

每次发预览或正式环境前，先对**实际要上传的目录**跑 `npm run check:deploy -- "$OUT"`。检查通过后，只能上传该目录。重新打包或修改文件后要重新检查。部署由 Claude Code 经同意后执行。

## 打包和检查

在项目根目录确认要发布的改动已提交、测试已通过。如果已经打包，直接执行最后一行，`OUT` 指向上传目录。以下示例只打包当前提交并检查，不会部署。

```bash
OUT=$(mktemp -d) &&
(
  set -o pipefail
  git archive HEAD -- . ':!tools' ':!tests' ':!docs' ':!package.json' ':!package-lock.json' ':!.gitignore' ':!AGENTS.md' ':!CLAUDE.md' |
    tar -x -C "$OUT"
) &&
npm run check:deploy -- "$OUT"
```

保留根目录的 `edgeone.json`，避免遗漏安全响应头。打包时排除 `package.json`，避免静态网站被当成需要构建的项目。省略检查命令的目录参数时，脚本会读取环境变量 `OUT`，未设置时检查 `dist/`。上面的示例显式传入目录，无需导出变量。

## 检查失败时

脚本递归检查每一层，包括隐藏项，名称匹配不区分大小写。以下内容会使检查失败。

- `.git` 文件或目录、`.env*`、`node_modules`、`tools/`、`tests/`、`audio-old/`
- `*.md`、`*.map`、Playwright 配置文件（如 `playwright.config.ts`）
- 符号链接或其他特殊文件

目录不存在、不可读或里面没有文件也会失败。看到非零退出码就停止部署，按报错修正打包步骤，换一个新的空目录重新打包并检查。脚本只报告问题，不会删除文件。

## 在本机复核安全头

`edgeone.json` 按 [EdgeOne 响应头规则](https://pages.edgeone.ai/document/edgeone-json)用 `/*` 覆盖全部路径。测试服务器读取同一份配置，在本机回环地址给页面、脚本、音频分段和错误响应加头。检查脚本、样式、图片和请求来源后，外部访问只需要在 `media-src` 放行 `https://dict.youdao.com`。有道由播放器直连，站内录音通过同源请求和 `blob:` 播放。语文页的 `charDataLoader` 从本站 `hanzi/` 读取笔顺，库自带的默认 CDN 未使用。内联脚本等语文、备份分支合并后再迁出。

`npm run e2e` 默认用本地音频响应模拟有道。要验证真实有道发音和 `no-referrer`，在可联网的环境运行下方命令。测试仅使用示例词 apple 和山坡，并检查实际播放来源，切换到设备朗读会判为失败。

```sh
LIVE_YOUDAO=1 node --test tests/e2e/security.e2e.mjs
```

本分支没有 `jisuan.html` 时会明确跳过计算用例。合入前要复测五页，可在上述打包检查通过后另建临时目录补入计算页及题库。**下面的目录仅用于测试**，不会改动分支或待上传的目录。

```sh
CHECK=$(mktemp -d) &&
cp -R "$OUT/." "$CHECK/" &&
git archive 0be57c6 -- jisuan.html data/jisuan-3a.json | tar -x -C "$CHECK" &&
git -C "$CHECK" apply "$PWD/docs/jisuan-xss.patch" &&
SITE_ROOT="$CHECK" LIVE_YOUDAO=1 node --test tests/e2e/security.e2e.mjs tests/e2e/xss.e2e.mjs
```

本地检查能验证浏览器行为。由 Claude Code 发布预览后，还需通过 HTTPS 核对实际响应头，特别是 HSTS，并用 iPad Safari 复测发音、备份和手写。
