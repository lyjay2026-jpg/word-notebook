# 项目规则（Claude Code 和 Codex 都要遵守）
- 每个任务开一个自己的分支（claude/… 或 codex/…），不直接改 main。合并由我决定。
- Codex 在单独的 git worktree 里工作，不跟 Claude Code 共用同一个目录。
- 只改任务范围内的文件。需要改范围外的文件，先停下来问我。
- 只有 Claude Code 可以部署到 EdgeOne。Codex 不部署、不运行 edgeone 命令。
- localStorage 的键名和数据格式必须向后兼容，不能让孩子的旧进度丢失。
- 密钥（腾讯云、DeepSeek）只放在环境变量里，不写进代码仓库。
- 提交前跑一遍现有测试；新功能要带测试。
- 使用者是上海三年级的孩子，用 iPad Safari；界面文字用中文，适合 8 岁孩子。
