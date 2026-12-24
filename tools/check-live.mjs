/* 部署以后核对：线上的录音是不是和本地一样（步骤见 docs/部署.md）。
     npm run check:live                          查 https://sandyisthebest.cn
     npm run check:live -- https://别的网址/
   从线上拿清单，再照清单里带哈希的网址把录音全部下载下来，一个一个比内容。有一个不一样就报错。 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { EN_FILE, FILE, ROOT, hashOf } from './audio-manifest.mjs';

export const SITE = 'https://sandyisthebest.cn/';
export async function checkLive(site, o = {}) {
  const root = o.root || ROOT, get = o.fetch || fetch, base = site.replace(/\/?$/, '/'), bad = [];
  const down = async (path, want) => {
    try {
      const r = await get(base + path, { cache: 'no-store', redirect: 'follow' }); if (!r.ok) return '打不开（' + r.status + '）';
      const h = hashOf(Buffer.from(await r.arrayBuffer())); return h === want ? '' : `内容不一样（线上 ${h}，本地 ${want}）`;
    } catch (e) { return '没连上（' + ((e.cause && e.cause.code) || e.message) + '）'; }
  };
  const raw = readFileSync(join(root, FILE)), m = JSON.parse(raw), why = await down(FILE, hashOf(raw));
  if (why) bad.push({ w: FILE, why: '清单' + why, url: base + FILE });
  // 背单词的英文、中文录音（audio-en/manifest.json）一样查
  const has = existsSync(join(root, EN_FILE)), raw2 = has ? readFileSync(join(root, EN_FILE)) : null, m2 = has ? JSON.parse(raw2) : { en: {}, zh: {} }, why2 = has ? await down(EN_FILE, hashOf(raw2)) : '';
  if (why2) bad.push({ w: EN_FILE, why: '清单' + why2, url: base + EN_FILE });
  const todo = [['audio/', m.words], ['audio-override/', m.override], ['audio-en/', m2.en], ['audio-zh/', m2.zh]].flatMap(([dir, o]) => Object.entries(o).map(([w, x]) => ({ w, path: dir + x.file + '?v=' + x.hash, hash: x.hash }))), n = todo.length;
  const one = async () => { for (let x; (x = todo.shift());) { const why = await down(x.path, x.hash); if (why) bad.push({ w: x.w, why, url: base + x.path }); } };
  await Promise.all(Array.from({ length: 8 }, one));
  return { ok: !bad.length, n, bad };
}
if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const site = process.argv[2] || SITE, r = await checkLive(site);
  if (r.ok) console.log(`✓ ${site}：清单和 ${r.n} 个录音都和本地一样`);
  else { console.error(`✗ ${site}：有 ${r.bad.length} 处不对\n` + r.bad.slice(0, 20).map(x => `  ${x.w}：${x.why}\n    ${x.url}`).join('\n') + '\n  下一步看 docs/部署.md 的「核对没过怎么办」'); process.exitCode = 1; }
}
