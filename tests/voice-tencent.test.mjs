// 腾讯云语音合成：拼音转换、修音频、签名、核对读音。不联网、不用密钥
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, rmSync, statSync, existsSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { convert, sandhi, sylNum, toNum } from '../tools/voice/pinyin.mjs';
import { fromFile, readWav, tidy, toM4a, writeWav } from '../tools/voice/wav.mjs';
import { TRY, VOICES, askU, client, loadWords, makeOne, pool, signed, ssml, trialPage } from '../tools/voice/tencent.mjs';

import { listOf, record } from '../tools/voice/record.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), YW = createRequire(import.meta.url)('../js/yuwen-core.js');
// 一段假的声音：前后空白 lead 秒，中间 say 秒
const tone = (say, lead = .5, rate = 24000, vol = .3) => ({ rate, pcm: Float32Array.from({ length: Math.round((say + lead * 2) * rate) }, (_, i) => { const t = i / rate; return t < lead || t > lead + say ? 0 : Math.sin(t * 2 * Math.PI * 220) * vol; }) });

test('拼音转数字声调：四声、轻声、ü', () => {
  assert.equal(toNum('热闹', 'rè nao'), 're4 nao5'); assert.equal(toNum('觉得', 'jué de'), 'jue2 de5'); assert.equal(toNum('大吃一惊', 'dà chī yì jīng'), 'da4 chi1 yi4 jing1');
  assert.equal(toNum('旅行', 'lǚ xíng'), 'lv3 xing2'); assert.equal(toNum('翠绿', 'cuì lǜ', 'yu'), 'cui4 lyu4'); assert.equal(toNum('菊花', 'jú huā'), 'ju2 hua1');
  assert.equal(sylNum('nǜ'), 'nv4', '拆开写的 ǜ 也认');
});

test('对不上的不猜，报出来', () => {
  const r = convert([{ w: '热闹', py: 'rè' }, { w: '山坡', py: 'shān pō' }, { w: '学校', py: 'xué xiaoo' }, { w: '古老', py: 'gǔ láǒ' }, { w: 'A角', py: 'ā jiǎo' }]);
  assert.deepEqual(r.ok.map(x => x.w), ['山坡']); assert.equal(r.bad[0].why, '2 个字，1 个音节'); assert.equal(r.bad.length, 4);
});

test('三年级上册 250 个词全部通过；试听的 20 个都在词表里', () => {
  const ws = loadWords(), r = convert(ws); assert.equal(r.ok.length, ws.length); assert.deepEqual(r.bad, []); assert.ok(ws.length >= 250);
  assert.equal(new Set(TRY).size, 20); assert.ok(TRY.every(w => ws.some(x => x.w === w)));
});

test('连着的三声，前一个读二声（只用来对比试听）', () => { assert.equal(sandhi('gu3 lao3'), 'gu2 lao3'); assert.equal(sandhi('lai2 lai2 wang3 wang3'), 'lai2 lai2 wang2 wang3'); assert.equal(sandhi('re4 nao5'), 're4 nao5'); });

test('修音频：去掉头尾空白，前后各留 0.2 秒，每个词一样响；存成 m4a 能放', { skip: !existsSync('/usr/bin/afconvert') }, () => {
  const a = tidy(readWav(writeWav(tone(.8)))); assert.ok(Math.abs(a.sec - 1.2) < .1, a.sec + ' 秒'); assert.equal(Math.max(...a.pcm.slice(0, 24000 * .19)), 0);
  const peak = x => x.pcm.reduce((m, v) => Math.max(m, Math.abs(v)), 0); assert.ok(Math.abs(peak(tidy(tone(.8, .5, 24000, .05))) - peak(a)) < .02);
  assert.throws(() => tidy(tone(.8, .5, 24000, 0)), /没有声音/);
  const d = mkdtempSync(join(tmpdir(), 'v-')); try { const f = join(d, 'a.m4a'); toM4a(a, f); assert.ok(statSync(f).size > 2000); const b = fromFile(f); assert.ok(Math.abs(b.pcm.length / b.rate - a.sec) < .15); } finally { rmSync(d, { recursive: true }); }
});

test('签名和腾讯云官方 SDK 算出来的一样（假密钥）', () => {
  const h = signed("{\"Text\": \"<speak>\\u70ed\\u95f9</speak>\", \"SessionId\": \"s1\"}", 'AKID' + 'x'.repeat(32), 'y'.repeat(32), 1765700000);
  assert.match(h.Authorization, /^TC3-HMAC-SHA256 Credential=AKIDx{32}\/2025-12-14\/tts\/tc3_request, SignedHeaders=content-type;host, Signature=009e905b9f37e1e3eca11f3b6c91d44e1fcf1bfb2371d36a923e72e7dc41e6c8$/); assert.equal(h['Content-Type'], 'application/json'); assert.ok(!JSON.stringify(h).includes('yyyy'), '请求里不带 SecretKey');
});

// 假接口：照标的拼音「读」，ü 写成 v
const fake = o => { const S = { n: 0, text: [] }; S.fetch = async (u, { body }) => {
  const q = JSON.parse(body); S.n++; S.text.push(q.Text); const e = o.err && o.err(S.n); if (e) return { json: async () => ({ Response: { Error: { Code: e, Message: 'x' } } }) };
  const ph = o.ph !== undefined ? o.ph : (/ph="([^"]+)"/.exec(q.Text) || [0, 'lv3 xing2'])[1]; return { json: async () => ({ Response: { Audio: writeWav(tone(o.say || .8, .3, q.SampleRate)).toString('base64'), Subtitles: ph.split(' ').map(p => ({ Phoneme: p })) } }) };
}; return S; };
const callOf = S => client({ id: 'a', key: 'b', fetch: S.fetch, wait: async () => {} });

test('合成一个词：标上拼音、核对实际读音和长度', async () => {
  const S = fake({}), r = await makeOne(callOf(S), { w: '热闹', ph: 're4 nao5' }, 501002);
  assert.deepEqual(r.bad, []); assert.equal(S.text[0], '<speak><phoneme alphabet="py" ph="re4 nao5">热闹</phoneme></speak>'); assert.equal(ssml('热闹', 're4 nao5'), S.text[0]);
  assert.match((await makeOne(callOf(fake({ ph: 're4 nao4' })), { w: '热闹', ph: 're4 nao5' }, 501002)).bad[0], /要的是 re4 nao5，它读的是 re4 nao4/);
  // 真接口会在后面带一个 SIL（停顿）；j q x y 后的 ü 写成 v；两个三声连着会自己把前一个读成二声。这些都不算错
  assert.deepEqual((await makeOne(callOf(fake({ ph: 're4 nao5 SIL' })), { w: '热闹', ph: 're4 nao5' }, 501002)).bad, []);
  assert.deepEqual((await makeOne(callOf(fake({ ph: 'xve4 si1 SIL' })), { w: '血丝', ph: 'xue4 si1' }, 501002)).bad, []);
  const g = await makeOne(callOf(fake({ ph: 'gu2 lao3 SIL' })), { w: '古老', ph: 'gu3 lao3' }, 501002); assert.deepEqual(g.bad, []); assert.match(g.note, /gu2 lao3/);
  assert.match((await makeOne(callOf(fake({ ph: 'gu2 lao3' })), { w: '古老', ph: 'gu4 lao3' }, 501002)).bad[0], /要的是 gu4 lao3/);
  assert.match((await makeOne(callOf(fake({ ph: '' })), { w: '热闹', ph: 're4 nao5' }, 501002)).bad[0], /没法核对/); assert.match((await makeOne(callOf(fake({ say: 4 })), { w: '热闹', ph: 're4 nao5' }, 501002)).bad[0], /不在 0.5～3 秒/);
});

test('ü 怎么写问接口；问不出来就停下，不猜', async () => { assert.equal(await askU(callOf(fake({})), 501002), 'v'); assert.equal(await askU(callOf(fake({ ph: 'lyu3 xing2' })), 501002), 'yu'); await assert.rejects(askU(callOf(fake({ ph: '' })), 501002), /先停下/); });

test('太忙就等一下再试；密钥错、没额度马上停', async () => {
  const S = fake({ err: n => (n < 3 ? 'LimitExceeded.AccessLimit' : '') }); await callOf(S)('你好', 501002); assert.equal(S.n, 3);
  const K = fake({ err: () => 'AuthFailure.SignatureFailure' }); await assert.rejects(callOf(K)('你好', 501002), /SignatureFailure/); assert.equal(K.n, 1);
  let max = 0, now = 0; await pool([...Array(12)], 5, async () => { max = Math.max(max, ++now); await new Promise(r => setTimeout(r, 2)); now--; }); assert.equal(max, 5);
});

test('试听页：每个词、每种音色都有按钮；音色都支持标拼音', () => { const h = trialPage([{ w: '热闹', py: 'rè nao', f: 'a' }]); for (const k of ['old', ...Object.keys(VOICES)]) assert.ok(h.includes(`a_${k}.m4a`)); assert.ok(Object.keys(VOICES).every(v => /^(501|101)/.test(v) && v !== '101019')); });

test('真人录音：去掉杂音空白，转好格式，清单照文件夹里有的来；名字不对的说清楚', { skip: !existsSync('/usr/bin/afconvert') }, () => {
  const d = mkdtempSync(join(tmpdir(), 'r-')), src = join(d, '录音'), out = join(d, 'out'); mkdirSync(src); mkdirSync(out);
  try {
    const t = tone(.7, 1.5, 44100); for (let i = 0; i < t.pcm.length; i++) t.pcm[i] += Math.sin(i * 12.9898) * .004;   // 房间里的杂音
    writeFileSync(join(src, '热闹.wav'), writeWav(t)); writeFileSync(join(src, '热闹啊.wav'), writeWav(t)); writeFileSync(join(src, '说明.txt'), 'x');
    const r = record([src], out); assert.deepEqual(r.ws, ['热闹']); assert.ok(r.log.some(x => /^✓ 热闹（1\.[012]/.test(x)), r.log.join()); assert.ok(r.log.some(x => x.includes('词语表里没有「热闹啊」')));
    assert.ok(existsSync(join(out, YW.audioFile('热闹')))); rmSync(join(out, YW.audioFile('热闹'))); assert.deepEqual(record([], out).ws, []);
  } finally { rmSync(d, { recursive: true }); }
});

test('仓库里的真人录音清单和文件对得上；每个词都有合成的音频', () => {
  const ws = loadWords(); assert.deepEqual(JSON.parse(readFileSync(join(root, 'audio-override/list.json'), 'utf8')), listOf(readdirSync(join(root, 'audio-override')), ws));
  assert.deepEqual(ws.filter(x => !existsSync(join(root, 'audio', YW.audioFile(x.w)))), []);
});

test('读音不对的清单：按课列出，带拼音；没有就是空的', () => {
  const D = { lessons: [{ id: '1', name: '第 1 课', words: [['热闹', 'rè nao'], ['山坡', 'shān pō']] }, { id: '2', name: '第 2 课', words: [['觉得', 'jué de']] }] };
  assert.equal(YW.sndReport(D, ['觉得', '热闹'], '标准女声', '2026-12-14'), '读音不对的词 2 个（标准女声，2026-12-14）\n第 1 课：热闹 rè nao\n第 2 课：觉得 jué de'); assert.equal(YW.sndReport(D, [], 'x', 'y'), '');
});

test('密钥不会写进仓库', () => { for (const f of ['tools/voice/tencent.mjs', 'tools/voice/README.md', 'package.json']) assert.ok(!/AKID[A-Za-z0-9]{20,}/.test(readFileSync(join(root, f), 'utf8')), f); });
