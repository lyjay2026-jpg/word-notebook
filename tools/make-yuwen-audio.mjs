// 旧办法，现在不用了：audio/ 里的音频改用开源语音模型生成，见 tools/voice/README.md。
// 跑这个会把 audio/ 里的音频全部删掉、换回「婷婷」。
// 开发用（只能在 Mac 上跑）：用 Mac 自带的普通话声音「婷婷」把词语表里每个词生成一个音频，放到 audio/ 下面。
//   npm run audio:yuwen:tingting
// 前面留 0.4 秒空白：蓝牙耳机刚开始出声时会吞掉开头，短词容易听不全。
// 苹果的系统声音只能个人、非商业使用。
import { readFileSync, mkdirSync, rmSync, readdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const YW = createRequire(import.meta.url)(join(root, 'js/yuwen-core.js'));
const data = JSON.parse(readFileSync(join(root, 'data/yuwen-g3-shang-ciyu.json'), 'utf8'));

const VOICE = 'Tingting', RATE = '135';
const out = join(root, 'audio');
if (existsSync(out)) for (const f of readdirSync(out)) if (f.endsWith('.m4a')) rmSync(join(out, f));
mkdirSync(out, { recursive: true });
const tmp = join(tmpdir(), 'yuwen-audio.aiff');

const words = YW.allWords(data);
for (const { w } of words) {
  execFileSync('say', ['-v', VOICE, '-r', RATE, '-o', tmp, '[[slnc 400]]' + YW.ttsText(data, w)]);
  execFileSync('afconvert', ['-f', 'm4af', '-d', 'aac', '-b', '48000', tmp, join(out, YW.audioFile(w))]);
}
rmSync(tmp, { force: true });
console.log(`生成了 ${words.length} 个音频（${VOICE}，语速 ${RATE}）`);
