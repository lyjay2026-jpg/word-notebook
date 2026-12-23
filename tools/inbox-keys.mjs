/* 生成收集箱的两个口令：npm run inbox:keys
   只在你自己的终端里显示一次，不存盘、不进代码。再跑一次就是两个全新的，旧的填着的还照样能用，直到你在控制台换掉。 */
import { randomBytes } from 'node:crypto';
import { pathToFileURL } from 'node:url';

export const SITE = 'https://sandyisthebest.cn/';
export const newKey = () => randomBytes(32).toString('base64url');   // 43 个字符
export function guide(family, admin, site = SITE) {
  return `
收集箱的两个口令（只显示这一次，关掉窗口就没有了）

  FAMILY_KEY   ${family}
  ADMIN_KEY    ${admin}

1. 打开腾讯云 EdgeOne 控制台 → Makers → 项目 word-notebook → 项目设置 → 环境变量
2. 点「添加」，变量名填 FAMILY_KEY，值粘贴上面第一串，生效范围「生产」「预览」都选上，保存
3. 再加一个 ADMIN_KEY，值粘贴第二串，生效范围一样，保存
4. 环境变量只对**新的部署**有效：填好以后告诉 Claude「填好了」，再部署。不要把口令发给 Claude

部署好以后，用这两个链接各打开一次，那台设备就记住了：
  发给家里（iPad 上用 Safari 打开）：
    ${site}shouji.html#k=${family}
  你自己用（Mac、手机各打开一次，不要发给别人）：
    ${site}shouji-admin.html#k=${admin}

口令漏出去了，或者想换：再跑一次 npm run inbox:keys，把控制台里的两个值换掉，重新部署，旧的就作废了。
`;
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  // 不是真的终端（被程序、AI 调用，或者输出进了文件）就不生成，免得口令留在记录里
  if (!process.stdout.isTTY) { console.error('请你自己在终端里运行 npm run inbox:keys。口令只显示给你看，不能写进文件或聊天记录。'); process.exitCode = 1; }
  else console.log(guide(newKey(), newKey()));
}
