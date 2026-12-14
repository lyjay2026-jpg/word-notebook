/* 带调号的拼音 → 腾讯云要的数字声调：rè nao → re4 nao5（没有调号 = 轻声 = 5）。
   ü：文档没写用哪个字母，u 传进来（tencent.mjs 先问一次接口自己怎么写 ü，照它的来）。
   对不上的一律报出来，不猜。 */
const MARK = { '̄': 1, '́': 2, '̌': 3, '̀': 4 };
const INIT = /^(zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?/, FINAL = new Set('a o e ai ei ao ou an en ang eng er i ia ie iao iu ian in iang ing iong u ua uo uai ui uan un uang ong ü üe ue'.split(' '));
export function sylNum(s, u = 'v') {
  let tone = 0, out = '';
  for (const c of s.trim().toLowerCase().normalize('NFD')) {
    if (MARK[c]) { if (tone) throw new Error(`「${s}」有两个调号`); tone = MARK[c]; } else out += c;
  }
  out = out.normalize('NFC');
  const fin = out.replace(INIT, '');
  if (!/^[a-zü]+$/.test(out) || !FINAL.has(fin)) throw new Error(`「${s}」不像拼音`);
  return out.replace(/ü/g, u) + (tone || 5);
}
export function toNum(w, py, u) {
  const cs = Array.from(w), ss = String(py).trim().split(/\s+/).filter(Boolean);
  if (cs.some(c => !/\p{Script=Han}/u.test(c))) throw new Error('有不是汉字的东西');
  if (cs.length !== ss.length) throw new Error(`${cs.length} 个字，${ss.length} 个音节`);
  return ss.map(s => sylNum(s, u)).join(' ');
}
// 两个三声连着时，说话会把前一个读成二声（gu3 lao3 → gu2 lao3）。只用来做对比试听，默认照课本拼音
export function sandhi(ph) {
  const a = ph.split(' ');
  for (let i = a.length - 2; i >= 0; i--) if (a[i].endsWith('3') && a[i + 1].endsWith('3')) a[i] = a[i].slice(0, -1) + '2';
  return a.join(' ');
}
// 一次转完，分成好的和有问题的
export function convert(words, u) {
  const ok = [], bad = [];
  for (const x of words) try { ok.push({ ...x, ph: toNum(x.w, x.py, u) }); } catch (e) { bad.push({ ...x, why: e.message }); }
  return { ok, bad };
}
