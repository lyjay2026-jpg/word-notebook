/* 用腾讯云「基础语音合成」按课本拼音生成词语朗读。用法见 tools/voice/README.md 的「腾讯云」一节：
     npm run voice:check             只查拼音，不联网、不要密钥
     npm run voice:try               先做 20 个容易读错的词，几种音色放在一起听（audio-try/）
     npm run voice:all -- 501001     选好音色，全部生成，换掉 audio/ 里的（旧的先备份到 audio-old/）
     npm run voice:all -- 501002 热闹 觉得      只重做这几个词
   data/ 里所有 yuwen-*-ciyu.json 都会做；做过、拼音和音色都没变的会跳过，所以加了新课再跑一遍就行。
   密钥只从环境变量 TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY 读，没有就当场问；不写进任何文件，也不打印。 */
import { createHash, createHmac, randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { convert, sandhi } from './pinyin.mjs';
import { readWav, tidy, toM4a } from './wav.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..'), YW = createRequire(import.meta.url)(join(ROOT, 'js/yuwen-core.js'));
const HOST = 'tts.tencentcloudapi.com', SPEED = -0.5;   // 语速 -1 是 0.8 倍、0 是 1 倍；-0.5 稍慢一点
// 都支持 SSML（能标拼音）的普通话女声。官方音色表：cloud.tencent.com/document/product/1073/92668
export const VOICES = { 501002: { name: '智菊', note: '阅读女声', rate: 24000 }, 501001: { name: '智兰', note: '资讯女声', rate: 24000 }, 101011: { name: '智燕', note: '新闻女声', rate: 16000 } };
// 先听这 20 个：轻声 8、多音字 5、带「一」2、叠词 3、ü 和连续三声各 1（词表里没有带「不」的词）
export const TRY = '热闹 觉得 漂亮 意思 衣服 答应 来得及 尾巴 朝阳 要好 散发 血丝 兴奋 大吃一惊 一本正经 密密层层 急急忙忙 静悄悄 旅行 古老'.split(' ');

export const loadWords = () => readdirSync(join(ROOT, 'data')).filter(f => /^yuwen-.*-ciyu\.json$/.test(f)).sort().flatMap(f => YW.allWords(JSON.parse(readFileSync(join(ROOT, 'data', f), 'utf8'))))
  .filter((x, i, a) => a.findIndex(y => y.w === x.w) === i);
export const ssml = (w, ph) => `<speak><phoneme alphabet="py" ph="${ph}">${w}</phoneme></speak>`;

/* ---------- 请求：腾讯云 API 3.0 签名（TC3-HMAC-SHA256） ---------- */
export function signed(body, id, key, ts) {
  const sha = s => createHash('sha256').update(s).digest('hex'), mac = (k, s) => createHmac('sha256', k).update(s).digest();
  const day = new Date(ts * 1000).toISOString().slice(0, 10), scope = `${day}/tts/tc3_request`, type = 'application/json';
  const req = `POST\n/\n\ncontent-type:${type}\nhost:${HOST}\n\ncontent-type;host\n${sha(body)}`;
  const sig = createHmac('sha256', mac(mac(mac('TC3' + key, day), 'tts'), 'tc3_request')).update(`TC3-HMAC-SHA256\n${ts}\n${scope}\n${sha(req)}`).digest('hex');
  return { 'Content-Type': type, Host: HOST, 'X-TC-Action': 'TextToVoice', 'X-TC-Version': '2019-08-23', 'X-TC-Timestamp': String(ts), Authorization: `TC3-HMAC-SHA256 Credential=${id}/${scope}, SignedHeaders=content-type;host, Signature=${sig}` };
}
export function client({ id, key, fetch: f = fetch, wait = ms => new Promise(r => setTimeout(r, ms)) }) {
  const BUSY = /LimitExceeded|InternalError|RequestLimit/;
  return async function call(text, voice, speed = SPEED) {
    const body = JSON.stringify({ Text: text, SessionId: randomUUID(), VoiceType: +voice, SampleRate: (VOICES[voice] || { rate: 16000 }).rate, Codec: 'wav', Speed: speed, PrimaryLanguage: 1, ModelType: 1, EnableSubtitle: true });
    for (let n = 0; ; n++) {
      let R, err;
      try { const r = await f('https://' + HOST, { method: 'POST', headers: signed(body, id, key, Math.floor(Date.now() / 1000)), body }); R = (await r.json()).Response; } catch (e) { err = '网络不通：' + e.message; }
      if (R && !R.Error) return { wav: Buffer.from(R.Audio, 'base64'), ph: (R.Subtitles || []).map(s => s.Phoneme).filter(p => /^[a-z]+[1-5]$/.test(p || '')) };   // 去掉 SIL（停顿）这类不是音节的
      if ((err || BUSY.test(R.Error.Code)) && n < 3) { await wait(800 * 2 ** n); continue; }
      throw Object.assign(new Error(err || `${R.Error.Code}：${R.Error.Message}`), { code: R && R.Error.Code });
    }
  };
}

/* ---------- 合成 ---------- */
// 文档没写 ü 用哪个字母，问一下接口自己怎么写：念「旅行」，看它返回的拼音
export async function askU(call, voice) {
  const { ph } = await call('旅行', voice), m = /^l(.+?)[1-5]$/.exec(ph[0] || '');
  if (!m) throw new Error('接口没有返回「旅行」的拼音（返回的是：' + (ph.join(' ') || '空的') + '），不知道 ü 该怎么写，先停下');
  return m[1];
}
// 接口把 j q x y 后面的 ü 写成 v（血 xve4），课本写 u（xuè），是同一个音
const same = s => s.replace(/\b([jqxy])v/g, '$1u');
// 做一个词：合成 → 核对它实际读的拼音 → 修整。有一样不对就写在 bad 里。两个三声连着，接口自己会把前一个读成二声（说话本来就这样），不算错，记在 note 里
export async function makeOne(call, x, voice) {
  const r = await call(ssml(x.w, x.ph), voice), a = tidy(readWav(r.wav)), got = r.ph.join(' '), bad = [];
  let note = '';
  if (same(got) === same(sandhi(x.ph)) && sandhi(x.ph) !== x.ph) note = `按说话习惯读成 ${got}`;
  else if (same(got) !== same(x.ph)) bad.push(got ? `要的是 ${x.ph}，它读的是 ${got}` : '接口没有返回拼音，没法核对');
  if (a.sec < .5 || a.sec > 3) bad.push(`长度 ${a.sec.toFixed(2)} 秒，不在 0.5～3 秒里`);
  return { a, bad, note, got };
}
export async function pool(list, n, f) { let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < list.length) { const k = i++; await f(list[k], k); } })); }

/* ---------- 密钥：只在内存里 ---------- */
async function ask(q, hide) {
  if (!process.stdin.isTTY) throw new Error('没有密钥。请在终端里跑，或者先设好 TENCENTCLOUD_SECRET_ID / TENCENTCLOUD_SECRET_KEY');
  process.stdout.write(q); process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
  return new Promise((ok, no) => {
    let s = ''; const end = () => { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', on); process.stdout.write('\n'); };
    const on = d => { for (const c of d.replace(/\x1b\[20[01]~/g, '')) { if (c === '\r' || c === '\n') { end(); return ok(s.trim()); } if (c === '\x03') { end(); return no(new Error('取消了')); } if (c === '\x7f') { if (s) { s = s.slice(0, -1); process.stdout.write('\b \b'); } } else if (c > ' ') { s += c; process.stdout.write(hide ? '•' : c); } } };
    process.stdin.on('data', on);
  });
}
async function keys() {
  const id = process.env.TENCENTCLOUD_SECRET_ID || await ask('粘贴 SecretId，按回车：'), key = process.env.TENCENTCLOUD_SECRET_KEY || await ask('粘贴 SecretKey，按回车（只显示圆点）：', true);
  if (!/^AKID\w{20,}$/.test(id) || !/^\w{20,}$/.test(key)) throw new Error('密钥的样子不对：SecretId 应该以 AKID 开头。重新跑一遍再粘贴');
  return { id, key };
}
const HELP = { 'AuthFailure.SecretIdNotFound': 'SecretId 不对，或者已经删掉了', 'AuthFailure.SignatureFailure': 'SecretKey 不对', 'AuthFailure.UnauthorizedOperation': '这个子用户没有语音合成的权限，看一下策略关联上没有', 'InvalidParameterValue.AppIdNotRegistered': '还没开通语音合成', 'UnsupportedOperation.ServerNotOpen': '还没开通语音合成', 'UnsupportedOperation.NoFreeAccount': '免费额度没领，或者用完了', 'UnsupportedOperation.PkgExhausted': '免费额度没领，或者用完了', 'UnsupportedOperation.AccountArrears': '账号欠费' };

/* ---------- 命令 ---------- */
const load = f => (existsSync(f) ? JSON.parse(readFileSync(f, 'utf8')) : {});
function check(u) {
  const words = loadWords(), r = convert(words, u);
  console.log(`一共 ${words.length} 个词，拼音和字数对得上的 ${r.ok.length} 个`);
  for (const x of r.bad) console.log(`  对不上：第 ${x.l} 课 ${x.w}（${x.py}）：${x.why}`);
  if (r.bad.length) throw new Error('先把上面这些词的拼音改对，再合成');
  return r.ok;
}
async function trial(call) {
  const out = join(ROOT, 'audio-try'), u = await askU(call, 501002), all = check(u), rows = [], warn = [], got = []; mkdirSync(out, { recursive: true });
  for (const w of TRY) { const x = all.find(y => y.w === w), two = sandhi(x.ph); rows.push({ ...x, f: YW.audioFile(w).slice(0, -4) }); if (two !== x.ph) rows.push({ ...x, ph: two, f: YW.audioFile(w).slice(0, -4) + '-2', alt: true }); }
  const jobs = rows.flatMap(x => Object.keys(VOICES).map(v => ({ x, v }))); let n = 0;
  await pool(jobs, 5, async ({ x, v }) => {
    const r = await makeOne(call, x, v); toM4a(r.a, join(out, `${x.f}_${v}.m4a`)); process.stdout.write(`\r做了 ${++n}/${jobs.length}`);
    if (r.bad.length) warn.push(`${x.w}（${VOICES[v].name}）：${r.bad.join('；')}`);
    got.push(`${x.w}\t${VOICES[v].name}\t${x.ph}\t${r.got}\t${r.a.sec.toFixed(2)}秒${r.note ? '\t' + r.note : ''}`);
  });
  for (const x of rows) { const old = join(ROOT, 'audio', YW.audioFile(x.w)); if (existsSync(old)) copyFileSync(old, join(out, x.f + '_old.m4a')); }
  writeFileSync(join(out, 'index.html'), trialPage(rows)); writeFileSync(join(out, '读音.tsv'), '词\t音色\t标的拼音\t实际读的\t长度\t备注\n' + got.sort().join('\n') + '\n');
  console.log(`\nü 的写法：接口用的是「${u}」`); report(warn); console.log('打开 audio-try/index.html 听');
}
export function trialPage(rows) {
  const vs = [['old', '现在的', ''], ...Object.entries(VOICES).map(([k, v]) => [k, v.name, v.note])];
  return `<!DOCTYPE html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>试听</title><style>body{font:17px/1.5 -apple-system,"PingFang SC",sans-serif;margin:24px auto;max-width:820px;padding:0 16px;color:#23304A}table{border-collapse:collapse;width:100%}th,td{padding:8px;border-bottom:1px solid #ddd;text-align:center}th:first-child,td:first-child{text-align:left}small{color:#777;font-weight:400}button{font:inherit;padding:6px 14px;border:1px solid #bbb;border-radius:8px;background:#fff;cursor:pointer}button.on{background:#FF9A4D;border-color:#FF9A4D;color:#fff}</style>
<h1>试听</h1><table><tr><th>词</th>${vs.map(([k, n, t]) => `<th>${n}<br><small>${t || '&nbsp;'}</small><br><button data-all="${k}">连着放</button></th>`).join('')}</tr>
${rows.map(x => `<tr><td>${x.w} <small>${x.alt ? x.ph + '（前一个读二声）' : x.py}</small></td>${vs.map(([k]) => `<td><button data-f="${x.f}_${k}.m4a">▶</button></td>`).join('')}</tr>`).join('\n')}</table>
<script>const a=new Audio();let q=[];const go=b=>{document.querySelectorAll('.on').forEach(x=>x.classList.remove('on'));if(!b)return;b.classList.add('on');a.src=b.dataset.f;a.play()};a.onended=a.onerror=()=>setTimeout(()=>go(q.shift()),q.length?500:0);document.onclick=e=>{const b=e.target;if(b.dataset.f){q=[];go(b)}else if(b.dataset.all){q=[...document.querySelectorAll('[data-f$="_'+b.dataset.all+'.m4a"]')];go(q.shift())}}</script></html>`;
}
async function full(call, voice, only) {
  if (!VOICES[voice]) throw new Error('要写音色编号：' + Object.entries(VOICES).map(([k, v]) => `${k} ${v.name}`).join('，'));
  const all = check(await askU(call, voice)), miss = only.filter(w => !all.some(x => x.w === w)); if (miss.length) throw new Error('词语表里没有：' + miss.join('、'));
  const dir = join(ROOT, 'audio'), old = join(ROOT, 'audio-old'), book = join(ROOT, 'tools/voice/picks-tencent.json'), done = load(book), fix = load(join(ROOT, 'tools/voice/say-tencent.json')), warn = [];
  for (const x of all) if (fix[x.w]) x.ph = fix[x.w];   // 个别词照课本拼音读着怪的，在 say-tencent.json 里另写念法
  const same = x => done[x.w] && done[x.w].ph === x.ph && done[x.w].voice === +voice && done[x.w].speed === SPEED && existsSync(join(dir, YW.audioFile(x.w)));
  const jobs = all.filter(x => (only.length ? only.includes(x.w) : !same(x))); let n = 0;
  for (const x of all) if (!jobs.includes(x) && done[x.w] && done[x.w].bad) warn.push(`${x.w}（上次做的）：${done[x.w].bad.join('；')}`);
  if (!existsSync(old)) { mkdirSync(old); for (const f of readdirSync(dir)) copyFileSync(join(dir, f), join(old, f)); console.log('旧的音频备份到 audio-old/ 了'); }
  const keep = () => writeFileSync(book, JSON.stringify(Object.fromEntries(Object.keys(done).sort().map(k => [k, done[k]])), null, 1) + '\n');
  try {
    await pool(jobs, 5, async x => {
      const r = await makeOne(call, x, voice); toM4a(r.a, join(dir, YW.audioFile(x.w))); done[x.w] = { ph: x.ph, got: r.got, voice: +voice, speed: SPEED, sec: +r.a.sec.toFixed(2) };
      if (r.note) done[x.w].note = r.note;
      if (r.bad.length) { done[x.w].bad = r.bad; warn.push(`${x.w}：${r.bad.join('；')}`); } process.stdout.write(`\r做了 ${++n}/${jobs.length}`);
    });
  } finally { keep(); }
  console.log(`\n新做 ${n} 个，没变的 ${all.length - jobs.length} 个`); report(warn);
}
const report = warn => { console.log(warn.length ? `要看一下的 ${warn.length} 个：\n  ` + warn.join('\n  ') : '每个词读的拼音都和课本一样，长度也都正常'); };

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
  const [cmd, ...rest] = process.argv.slice(2);
  try {
    if (cmd === 'check') check();
    else if (cmd === 'try') await trial(client(await keys()));
    else if (cmd === 'all') await full(client(await keys()), rest[0], rest.slice(1));
    else console.log('用法：npm run voice:check / voice:try / voice:all -- 音色编号 [词 …]');
  } catch (e) { console.error('\n停下了：' + e.message + (HELP[e.code] ? `（${HELP[e.code]}）` : '')); process.exitCode = 1; }
}
