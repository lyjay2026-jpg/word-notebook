// 网站更新以后自己换新：版本号、什么时候刷新、什么时候不刷新
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PAGES, stamp } from '../tools/stamp.mjs';
const root = join(dirname(fileURLToPath(import.meta.url)), '..'), F = createRequire(import.meta.url)('../js/fresh.js');
const page = v => `<head><meta name="ver" content="${v}"></head>`;
function env(o = {}) {
  const E = { ver: 'a', t: 1e6, live: 'b', isBusy: false, mem: null, n: 0, asked: 0, keep: true, ...o };
  return Object.assign(E, { now: () => E.t, get: async () => { E.asked++; if (E.slow) E.t += E.slow; if (E.live === null) throw new Error('断网'); return page(E.live); }, busy: () => E.isBusy, tried: v => { if (v !== undefined && E.keep) E.mem = v; return E.mem; }, reload: () => { E.n++; } });
}

test('线上换了新的就刷新一次；一样就不动', async () => {
  const E = env(), f = F.makeFresh(E); assert.equal(await f.check(), true); assert.equal(E.n, 1);
  const same = env({ live: 'a' }); assert.equal(await F.makeFresh(same).check(), false); assert.equal(same.n, 0);
});

test('刷新以后拿到的还是旧的，不会一直转圈', async () => {
  const E = env(); await F.makeFresh(E).check(); await F.makeFresh(E).check(); await F.makeFresh(E).check(); assert.equal(E.n, 1);
  E.live = 'c'; await F.makeFresh(E).check(); assert.equal(E.n, 2, '再有新版本，照样刷新');
  const P = env({ keep: false }); await F.makeFresh(P).check(); assert.equal(P.n, 0, '记不住刷没刷过，就不刷');
});

test('正在写、断网、回得太慢、页面没有版本号：都不刷新', async () => {
  for (const o of [{ isBusy: true }, { live: null }, { live: '' }, { slow: 2e4 }, { ver: '' }]) { const E = env(o); assert.equal(await F.makeFresh(E).check(), false); assert.equal(E.n, 0, JSON.stringify(o)); }
});

test('离开 5 分钟以上再回来才问；离开一会儿（去拍张照片）不问', async () => {
  const E = env(), f = F.makeFresh(E);
  f.away(); E.t += 6e4; await f.back(); assert.equal(E.asked, 0); f.away(); E.t += F.AWAY; await f.back(); assert.equal(E.n, 1);
});

test('五个页面：js 都带版本号、号是对的；课本数据每次都问一下有没有新的', () => {
  for (const p of PAGES) {
    const h = readFileSync(join(root, p), 'utf8');
    assert.ok(h === stamp(h, f => readFileSync(join(root, f))), `${p} 的版本号旧了，跑一下 npm run stamp`);
    const src = [...h.matchAll(/<script src="([^"]+)"/g)].map(m => m[1]); assert.match(src[0], /^js\/fresh\.js\?v=/, p + ' 最先放 fresh.js'); assert.ok(src.every(s => /\?v=[0-9a-f]{8}$/.test(s)), p);
    assert.match(F.verOf(h), /^[0-9a-f]{8}$/, p); for (const m of h.matchAll(/fetch\('data\/[^)]*\)/g)) assert.match(m[0], /\{ cache: 'no-cache' \}/, p);
  }
});

test('js 改了一个字，页面的版本号也跟着变', () => {
  const h = '<meta name="ver" content=""><script src="js/a.js"></script>', a = stamp(h, () => '1'), b = stamp(a, () => '2');
  assert.notEqual(F.verOf(a), F.verOf(b)); assert.equal(stamp(b, () => '2'), b); assert.equal(stamp(b, () => '1'), a);
});
