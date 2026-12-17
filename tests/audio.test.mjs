// 录音的版本清单（audio/manifest.json，格式见 docs/audio.md）：换了录音，网址就要跟着变，哪一层缓存都不会再放旧的
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, textOf } from '../tools/audio-manifest.mjs';
import { checkLive } from '../tools/check-live.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'), YW = createRequire(import.meta.url)(join(root, 'js/yuwen-core.js'));
const read = f => readFileSync(join(root, f), 'utf8'), sha = b => createHash('sha256').update(b).digest('hex').slice(0, 8);
const DATA = { lessons: [{ id: '1', name: '第 1 课', words: [['山坡', 'shān pō'], ['学校', 'xué xiào']] }] };
// 一个小网站：两个词的录音，其中「学校」还有真人录音
function site() {
  const d = mkdtempSync(join(tmpdir(), 'audio-')); for (const x of ['audio', 'audio-override', 'data']) mkdirSync(join(d, x));
  const put = (f, s) => writeFileSync(join(d, f), s);
  put('data/yuwen-g3-shang-ciyu.json', JSON.stringify(DATA)); put('audio/5c71-5761.m4a', '山坡一'); put('audio/5b66-6821.m4a', '学校一'); put('audio-override/5b66-6821.m4a', '学校真人');
  return { d, put, done: () => rmSync(d, { recursive: true }) };
}

test('清单：词 → 文件名 + 内容哈希；真人录音单独一栏；换了录音哈希就变', () => {
  const s = site(), m = build(s.d);
  assert.deepEqual(m, { v: 1, words: { 山坡: { file: '5c71-5761.m4a', hash: sha('山坡一') }, 学校: { file: '5b66-6821.m4a', hash: sha('学校一') } }, override: { 学校: { file: '5b66-6821.m4a', hash: sha('学校真人') } } });
  assert.deepEqual(JSON.parse(textOf(m)), m); assert.equal(textOf(m).split('\n').filter(l => l.includes('"file"')).length, 3, '一个词一行，换了哪个一眼看得出');
  s.put('audio/5c71-5761.m4a', '山坡二'); const n = build(s.d); assert.notEqual(n.words.山坡.hash, m.words.山坡.hash); assert.equal(n.words.学校.hash, m.words.学校.hash); s.done();
});

test('少了哪个词的录音，就报错停下，不写一张缺词的清单', () => {
  const s = site(); rmSync(join(s.d, 'audio/5c71-5761.m4a')); assert.throws(() => build(s.d), /山坡/); s.done();
});

test('仓库里的清单和录音对得上（换了录音忘了跑 npm run audio:manifest，这里会报错）', () => {
  assert.ok(read('audio/manifest.json') === textOf(build(root)), 'audio/manifest.json 旧了，跑一下 npm run audio:manifest');
});

test('网页照清单拼网址：带哈希；有真人录音的排在前面，合成的跟在后面', () => {
  const m = YW.readManifest({ v: 1, words: { 学校: { file: '5b66-6821.m4a', hash: 'aaaaaaaa' } }, override: { 学校: { file: '5b66-6821.m4a', hash: 'bbbbbbbb' } } });
  assert.deepEqual(YW.recSrcs(m, '学校'), [{ k: '真人录音', url: 'audio-override/5b66-6821.m4a?v=bbbbbbbb' }, { k: '录音', url: 'audio/5b66-6821.m4a?v=aaaaaaaa' }]);
});

test('清单没拿到、坏了、缺这个词：按老办法用文件名，不会没声音', () => {
  for (const bad of [null, undefined, '', [], {}, { v: 2, words: {} }, { v: 1 }, { v: 1, words: [] }]) assert.equal(YW.readManifest(bad), null, JSON.stringify(bad));
  const plain = [{ k: '录音', url: 'audio/5c71-5761.m4a' }];
  assert.deepEqual(YW.recSrcs(null, '山坡'), plain); assert.deepEqual(YW.recSrcs(YW.readManifest({ v: 1, words: {} }), '山坡'), plain);
  assert.deepEqual(YW.recSrcs(YW.readManifest({ v: 1, words: { 山坡: { file: '../x.html', hash: 'zz' } } }), '山坡'), plain, '写得不对的那一条不用');
});

test('录音版本号：换了任何一个录音就变，没换就一样', () => {
  const a = YW.readManifest({ v: 1, words: { 山坡: { file: '5c71-5761.m4a', hash: 'aaaaaaaa' } }, override: {} }), b = structuredClone(a), c = structuredClone(a);
  c.words.山坡.hash = 'aaaaaaab'; assert.match(YW.recVer(a), /^[0-9a-f]{8}$/); assert.equal(YW.recVer(a), YW.recVer(b)); assert.notEqual(YW.recVer(a), YW.recVer(c)); assert.equal(YW.recVer(null), '');
});

test('网页拿清单时绕过浏览器缓存，不再用 audio-override/list.json', () => {
  const h = read('yuwen.html'); assert.match(h, /fetch\('audio\/manifest\.json', \{ cache: 'no-cache' \}\)/); assert.ok(!h.includes('list.json'));
});

// ---- 部署后的核对 ----
const live = (dir, over = {}) => async u => { const f = new URL(u).pathname.slice(1), b = f in over ? over[f] : readFileSync(join(dir, f)); return b === 404 ? new Response('', { status: 404 }) : new Response(b); };
test('部署后核对：线上每个录音都和本地一样才算过；哪个不一样就点名', async () => {
  const s = site(); s.put('audio/manifest.json', textOf(build(s.d)));
  const ok = await checkLive('https://x.test/', { root: s.d, fetch: live(s.d) }); assert.deepEqual([ok.ok, ok.n, ok.bad], [true, 3, []]);
  const old = await checkLive('https://x.test', { root: s.d, fetch: live(s.d, { 'audio/5c71-5761.m4a': '旧录音' }) }); assert.equal(old.ok, false); assert.deepEqual(old.bad.map(x => x.w), ['山坡']); assert.match(old.bad[0].why, /内容不一样/);
  const gone = await checkLive('https://x.test', { root: s.d, fetch: live(s.d, { 'audio/5c71-5761.m4a': 404 }) }); assert.match(gone.bad[0].why, /404/); s.done();
});

test('部署后核对：线上的清单是旧的，也算没过', async () => {
  const s = site(); s.put('audio/manifest.json', textOf(build(s.d)));
  const r = await checkLive('https://x.test', { root: s.d, fetch: live(s.d, { 'audio/manifest.json': '{"v":1,"words":{},"override":{}}' }) }); assert.equal(r.ok, false); assert.match(r.bad[0].why, /清单/); s.done();
});

test('部署后核对：网址打不开（断网、被防火墙拦）算没查成，不算通过', async () => {
  const s = site(); s.put('audio/manifest.json', textOf(build(s.d)));
  const r = await checkLive('https://x.test', { root: s.d, fetch: async () => { throw new Error('连不上'); } }); assert.equal(r.ok, false); assert.ok(r.bad.length > 0); s.done();
});
