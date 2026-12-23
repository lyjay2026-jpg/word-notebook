/* 收集箱的两个口令。口令只在两个地方：这台 Mac 的钥匙串、剪贴板。屏幕上从不显示，
   所以在 Claude 里点「运行」、截图、录屏都不会漏。
     npm run inbox:keys          第一次运行会生成；两个一起复制好，等你去控制台粘贴
     npm run inbox:keys -- new   换两个全新的
     npm run inbox:links         部署好以后，复制给家里的链接、你自己用的链接
     npm run inbox:links -- 预览网址   上线前自己试用的链接 */
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { createInterface } from 'node:readline';
import { Writable } from 'node:stream';
import { pathToFileURL } from 'node:url';

export const SITE = 'https://sandyisthebest.cn/', NAMES = ['FAMILY_KEY', 'ADMIN_KEY'], SERVICE = 'word-notebook-inbox';
export const newKey = () => randomBytes(32).toString('base64url');   // 43 个字符
const isKey = k => /^[\w-]{43}$/.test(k || '');

/* 口令只能带到这个项目自己的预览网址，别的一律不认 */
export const previewSite = u => (/^https:\/\/word-notebook-[a-z0-9]+\.edgeone\.dev\/?$/.test(u || '') ? u.replace(/\/?$/, '/') : '');

/* 钥匙串。写的时候从标准输入给，不放在命令行参数里（参数别的程序看得到）。file：测试时用临时的钥匙串 */
export function keychain(file) {
  const at = file ? [file] : [], run = (a, input) => spawnSync('security', a, { input, encoding: 'utf8' });
  const get = n => { const k = (run(['find-generic-password', '-s', SERVICE, '-a', n, '-w', ...at]).stdout || '').trim(); return isKey(k) ? k : ''; };
  return { get, set(n, k) { run(['-i'], `add-generic-password -U -s ${SERVICE} -a ${n} -w ${k} ${at.map(f => `"${f}"`).join('')}\n`); if (get(n) !== k) throw new Error('没能存进钥匙串，什么都没换。'); } };
}

/* what：keys 或 links；fresh：换新的。say 说话，copy 复制，wait 等回车，wipe 清剪贴板 */
export async function main({ what, fresh, vault, copy, wipe, wait, say, site = SITE }) {
  let made = false;
  if (what === 'links') { if (!NAMES.every(vault.get)) return say('还没有口令，先运行 npm run inbox:keys'); }
  else for (const n of NAMES) if (fresh || !vault.get(n)) { vault.set(n, newKey()); made = true; }
  const [f, a] = NAMES.map(vault.get), step = async (v, msg) => { copy(v); say(msg); await wait(); };
  try {
    if (what === 'links' && site !== SITE) {
      await step(`${site}shouji.html#k=${f} ${site}shouji-admin.html#k=${a}`, '\n两个试用链接一起复制好了，只给自己试，不要发给家里。\n在预览的「收集箱」页面粘贴一次，点「好了」，两个页面就都能用了。\n用完，回到这里按回车。');
    } else if (what === 'links') {
      await step(`${site}shouji.html#k=${f}`, '\n1/2 给家里的链接复制好了。\n    粘贴发给家里，在 iPad 上用 Safari 打开一次。\n    发好了，回到这里按回车。');
      await step(`${site}shouji-admin.html#k=${a}`, '\n2/2 你自己用的链接复制好了，不要发给别人。\n    粘贴到浏览器打开一次（手机上也要打开一次）。\n    好了，回到这里按回车。');
    } else {
      // 控制台认 .env 格式：一次粘贴，两个变量的名字和值都填好
      await step(`FAMILY_KEY=${f}\nADMIN_KEY=${a}`, `\n${made ? '新的口令生成好了' : '用的是上次生成的口令'}，存在这台 Mac 的钥匙串里，屏幕上不显示。\n两个一起复制好了。\n\n  控制台 → Makers → word-notebook → 设置 → 环境变量 → 新增环境变量\n  点「变量名」那一格，粘贴，点「确定」。\n  （换口令时，先把表里原来的 FAMILY_KEY、ADMIN_KEY 删掉。）\n\n好了，回到这里按回车。`);
      say('\n都好了。告诉 Claude「填好了」就行。');
    }
  } finally { wipe([f, a]); }
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const say = t => console.log(t), pb = (cmd, input) => spawnSync(cmd, { input, encoding: 'utf8' }).stdout || '';
  if (process.platform !== 'darwin' || !process.stdin.isTTY) { console.error('请你自己在这台 Mac 的终端里运行。'); process.exitCode = 1; }
  else if (process.argv[2] === 'links' && process.argv[3] && !previewSite(process.argv[3])) { console.error('这不是这个项目的预览网址，口令不能带过去。'); process.exitCode = 1; }
  else {
    // 打的字不显示：万一把口令粘贴到了这里，也看不到
    const rl = createInterface({ input: process.stdin, output: new Writable({ write(c, e, ok) { ok(); } }), terminal: true });
    const wipe = ks => { if (ks.some(k => pb('pbpaste').includes(k))) pb('pbcopy', ''); }, all = () => NAMES.map(keychain().get).filter(Boolean);
    const stop = why => { wipe(all()); say(`\n${why}再运行一次就能接着来。`); process.exit(130); };
    rl.on('SIGINT', () => stop('停下了。'));
    // 一直不按回车会占着这个窗口，后面的命令进不来，所以到时间自己停。试用的除外：要等人去贴
    if (!process.argv[3]?.startsWith('https:')) setTimeout(() => stop('等了 10 分钟，先停下，剪贴板也清了。'), +process.env.INBOX_WAIT || 600000).unref();
    main({ what: process.argv[2], site: (process.argv[2] === 'links' && previewSite(process.argv[3])) || SITE, fresh: process.argv.includes('new'), vault: keychain(), copy: v => pb('pbcopy', v), wipe, say, wait: () => new Promise(ok => rl.once('line', ok)) })
      .catch(e => { console.error(e.message); process.exitCode = 1; }).finally(() => rl.close());
  }
}
