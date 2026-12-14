/* 16 位单声道 WAV：读、去掉头尾空白、调到一样响、前后各留一点空白、写。转 m4a 用 Mac 自带的 afconvert */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function readWav(b) {
  if (b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WAVE') throw new Error('不是 WAV');
  let rate = 0, ch = 0, bits = 0;
  for (let p = 12; p + 8 <= b.length;) {
    const id = b.toString('latin1', p, p + 4), n = b.readUInt32LE(p + 4), q = p + 8;
    if (id === 'fmt ') { ch = b.readUInt16LE(q + 2); rate = b.readUInt32LE(q + 4); bits = b.readUInt16LE(q + 14); }
    if (id === 'data') {
      if (bits !== 16 || ch < 1) throw new Error(`只认 16 位的 WAV（这个是 ${bits} 位）`);
      const len = Math.floor(Math.min(n, b.length - q) / 2 / ch), pcm = new Float32Array(len);   // 边传边写的 WAV，长度可能是假的，按实际有多少算
      for (let i = 0; i < len; i++) { let s = 0; for (let c = 0; c < ch; c++) s += b.readInt16LE(q + (i * ch + c) * 2); pcm[i] = s / ch / 32768; }
      return { rate, pcm };
    }
    p = q + n + (n & 1);
  }
  throw new Error('WAV 里没有声音');
}
export function writeWav({ rate, pcm }) {
  const b = Buffer.alloc(44 + pcm.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + pcm.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(pcm.length * 2, 40);
  for (let i = 0; i < pcm.length; i++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(pcm[i] * 32767))), 44 + i * 2);
  return b;
}
// 去掉头尾的空白。f、s、h 开头的声音很轻，所以门槛放低，再往外多留 30 毫秒，免得把开头切掉
// noisy：手机录的，底下有房间的杂音，门槛按杂音抬高
export function tidy({ rate, pcm }, pad = .2, noisy = false) {
  const w = Math.round(rate * .01), lv = [];
  for (let i = 0; i < pcm.length; i += w) { let s = 0, n = 0; for (let k = i; k < Math.min(i + w, pcm.length); k++, n++) s += pcm[k] * pcm[k]; lv.push(Math.sqrt(s / n)); }
  const top = Math.max(...lv); if (!(top > .003)) throw new Error('没有声音');
  const hum = noisy ? lv.slice().sort((a, b) => a - b)[Math.floor(lv.length * .1)] : 0, gate = Math.min(top * .15, Math.max(top * .012, hum * 2.5));
  const on = lv.map(x => x > gate), a = Math.max(0, on.indexOf(true) - 3) * w, z = Math.min(pcm.length, (on.lastIndexOf(true) + 4) * w), say = pcm.slice(a, z);
  const loud = lv.filter(x => x > top * .1), rms = Math.sqrt(loud.reduce((s, x) => s + x * x, 0) / loud.length), peak = say.reduce((m, x) => Math.max(m, Math.abs(x)), 0);
  const g = Math.min(.12 / rms, .89 / peak), n = Math.round(rate * pad), out = new Float32Array(say.length + n * 2);   // 每个词一样响
  for (let i = 0; i < say.length; i++) out[n + i] = say[i] * g;
  return { rate, pcm: out, say: say.length / rate, sec: out.length / rate };
}
function inTmp(f) { const d = mkdtempSync(join(tmpdir(), 'voice-')); try { return f(d); } finally { rmSync(d, { recursive: true, force: true }); } }
export const toM4a = (wav, file) => inTmp(d => { const t = join(d, 'a.wav'); writeFileSync(t, writeWav(wav)); execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', t, file]); });
// 手机录的 m4a、mp3、wav 都行
export const fromFile = file => inTmp(d => { const t = join(d, 'a.wav'); execFileSync('afconvert', ['-f', 'WAVE', '-d', 'LEI16@24000', '-c', '1', file, t]); return readWav(readFileSync(t)); });
