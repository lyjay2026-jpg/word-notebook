// 背单词「怎么出题」：3 种出题 × 打字 / 本子 × 新词 / 复习 / 错词，都从头走到尾；慢速、断网、404、锁屏、旧进度（2026-12-24）
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { ROOT, launch, open, serve, until } from './kit.mjs';
import { words } from '../../tools/words.mjs';

const ASK = createRequire(import.meta.url)(join(ROOT, 'js/ask-core.js'));
const DAY = '2026-12-14', YEST = '2026-12-13', K = 'danci-xiaoben-v1', M4A = join(ROOT, 'audio/5c71-5761.m4a'), sleep = ms => new Promise(r => setTimeout(r, ms));
const ALL = words(), of = w => ALL.find(x => x.w === w);
let W, B;
before(async () => { W = await serve(); B = await launch(); });
after(async () => { await B.close(); W.close(); });

// 课本词、短语、家长自己加的（有中文 / 没有中文）
const SET = [['study', '学习', 'Unit 1'], ['go up', '往上升', '短语 Unit 4'], ['apple', '红苹果 apple', ''], ['zebra', '', '']];
const store = (kind, o = {}, set = SET) => {
  const s = { v: 1, seq: 90, settings: { perDay: 10, accent: 'uk', mode: 'type', sfx: true, intervals: [1, 2, 4, 7, 15, 30], name: '', reps: 1, gap: 0, ...o }, queue: [], groups: [], words: {}, days: {}, stars: 3 };
  if (kind === 'new') s.queue = set.map(([w, m], i) => ({ id: 'w' + i, w, m, ...(set[i][2] ? { u: 'Unit 1' } : { u: 'Unit 1' }) }));
  else set.forEach(([w, m, u], i) => { s.words['w' + i] = { w, m, gid: kind === 'err' ? null : 'g1', right: 0, wrong: 0, err: kind === 'err' ? { streak: 0, due: DAY } : null, last: YEST, u }; });
  if (kind === 'review') s.groups = [{ id: 'g1', date: YEST, wids: set.map((_, i) => 'w' + i), stage: 0, last: YEST, due: DAY, hist: [{ d: YEST, r: 4, n: 4 }], u: '' }];
  if (kind === 'err') { s.words.g0 = { w: 'desk', m: '书桌', gid: 'g0', right: 2, wrong: 0, err: null, last: YEST, u: '' }; s.groups = [{ id: 'g0', date: YEST, wids: ['g0'], stage: 0, last: YEST, due: '2026-12-20', hist: [{ d: YEST, r: 1, n: 1 }], u: '' }]; }
  return { [K]: s };
};
const go = { new: 'goNew', review: 'goRev', err: 'goErr' };
const start = async (st, kind, size) => {
  const p = await open(B, W.url + 'index.html?today=' + DAY, st, size || { width: 1024, height: 768 });
  await p.route('**/dictvoice**', r => r.fulfill({ path: M4A, contentType: 'audio/mp4' }));
  await p.waitForTimeout(300); await p.act(go[kind]); return p;
};
const said = async p => (await p.logs()).filter(x => x.ok).map(x => [x.k, x.w]);
const bad = p => p.getByText('声音好像出了点问题'), clean = s => ASK.bare(s);
const cur = p => p.evaluate(k => { const r = JSON.parse(localStorage.getItem(k + '-run')); return r && { ...r.items[r.phase === 'paper' ? r.q[r.pi] : r.cur], phase: r.phase, sub: r.sub }; }, K);
const typeIn = async (p, w) => { await p.keyboard.type(clean(w)); await p.keyboard.press('Enter'); };
const hides = (txt, w) => !txt.toLowerCase().includes(clean(w).toLowerCase());

for (const kind of ['new', 'review', 'err']) test(`${{ new: '新词', review: '复习', err: '错词' }[kind]}：3 种出题 × 打字 / 本子，都从头走到尾；不念错语言，不提前露答案`, { timeout: 24e4 }, async () => {
  await Promise.all(['hear', 'hearzh', 'zh'].flatMap(ask => ['type', 'paper'].map(async mode => {
    const name = `${kind}/${ask}/${mode}`, p = await start(store(kind, { ask, mode }), kind);
    if (kind === 'new') {   // 学新词那一步不变：照样念英文、给中文
      for (let i = 0; i < SET.length; i++) {
        await until(async () => (await cur(p))?.phase === 'learn' && (await said(p)).length > i, 2e4, name + ' 学第 ' + (i + 1) + ' 个');
        const it = await cur(p); assert.ok((await p.text('#ses')).includes(it.w)); assert.equal((await said(p)).at(-1)[1], it.w.slice(0, 24));
        if (mode === 'type') await typeIn(p, it.w); else await p.act('lnext');
      }
      await p.act('startTest');
    }
    let n = (await said(p)).length; const seen = [];
    for (let i = 0; i < SET.length; i++) {
      await until(async () => { const c = await cur(p); return c && c.phase === (mode === 'type' ? 'test' : 'paper') && (mode === 'paper' || c.sub === 'ask') && !seen.includes(c.w); }, 2e4, name + ' 第 ' + (i + 1) + ' 题');
      const it = await cur(p), [, m] = SET.find(x => x[0] === it.w), as = m ? ask : 'hear', say = it.w === 'apple' ? '红苹果' : (of(it.w) || {}).zh; seen.push(it.w);
      assert.ok(hides(await p.text('#ses'), it.w), `${name} ${it.w} 提前露了答案：` + await p.text('#ses'));
      if (as === 'zh') { assert.ok((await p.text('#ses')).includes(say), name); await sleep(700); assert.equal((await said(p)).length, n, name + ' 看中文不出声'); assert.equal(await p.evaluate(() => T.spoke.length), 0); }
      else {
        await until(async () => (await said(p)).length > n, 2e4, `${name} ${it.w} 出声`); const x = (await said(p))[n]; n++;
        if (as === 'hearzh') { assert.deepEqual(x, [it.w === 'apple' ? '设备朗读' : '录音（中文）', say], name); assert.ok((await p.text('#ses')).includes('听中文，写英文')); assert.ok(hides(await p.text('#ses'), say), '中文也先不显示'); }
        else assert.deepEqual(x, [of(it.w) ? '录音' : '有道', it.w], name);
      }
      if (mode === 'paper') { await p.act('pnext'); continue; }
      await typeIn(p, it.w); assert.match(await p.text('#ses'), /写对啦/, name);
      if (as === 'hearzh') { await until(async () => (await said(p)).length > n, 2e4, name + ' 写对了念英文'); assert.deepEqual((await said(p))[n], [of(it.w) ? '录音' : '有道', it.w], name); n++; }
    }
    if (mode === 'paper') { await until(() => p.locator('.crow').first().isVisible(), 5000, '对答案'); await p.act('checked'); }
    await until(() => p.locator('.res-h').isVisible(), 2e4, name + ' 做完'); const st = await p.get(K);
    assert.equal(st.stars, 6, name); assert.equal((await said(p)).length, n, name + ' 没有多念'); assert.equal(Object.values(st.words).filter(w => w.right === 1).length, 4); assert.equal(await p.evaluate(k => localStorage.getItem(k + '-run'), K), null);
    assert.deepEqual(p.errs, [], name); await p.context().close();
  })));
});

test('340 个词：听中文、看中文，题目上都不露答案，也不和提示一起露出来', { timeout: 12e4 }, async () => {
  const set = ALL.map(x => [x.w, x.m, 'Unit 1']);
  await Promise.all(['hearzh', 'zh'].map(async ask => {
    const p = await start(store('review', { ask, mode: 'paper' }, set), 'review'); await until(() => p.locator('[data-a="pnext"]').isVisible(), 3e4, '开始');
    const bads = await p.evaluate(async ({ k, zh }) => {
      const out = [], bare = s => s.toLowerCase().replace(/[^a-z0-9' ]/g, '').replace(/\s+/g, ' ').trim(), r0 = JSON.parse(localStorage.getItem(k + '-run'));
      for (let i = 0; i < r0.q.length; i++) {
        const w = r0.items[r0.q[i]].w, btn = document.querySelector('[data-a="peek"]'); if (btn) btn.click();
        const t = document.querySelector('#ses').innerText, zhs = document.querySelector('.hear').innerText;
        if ((' ' + bare(t) + ' ').includes(' ' + bare(w) + ' ')) out.push(w + '：' + t); if (!/[一-龥]/.test(zhs.replace('听中文，写英文', '').replace('听一遍', ''))) out.push(w + ' 没有中文');
        const next = document.querySelector('[data-a="pnext"]'); next.disabled = false; next.click();   // 新题的按钮先挡一下防连点（250 毫秒），这条不测连点，直接放开
      }
      return out;
    }, { k: K, zh: ask === 'zh' });
    assert.deepEqual(bads, []); assert.equal(await p.locator('.crow').count(), 340); assert.deepEqual(p.errs, []); await p.context().close();
  }));
});

test('听中文：小标签在喇叭下面；「看一眼中文」不算错；写成意思一样的词提示再写，不进错词本；写错了照样进', { timeout: 6e4 }, async () => {
  const p = await start(store('review', { ask: 'hearzh' }, [['study', '学习', 'Unit 1']]), 'review');
  await until(async () => (await said(p)).length === 1, 1e4, '念中文'); assert.equal(await p.text('.qtip'), 's 开头');
  const y = async s => (await p.locator(s).boundingBox()).y; assert.ok(await y('.qtip') > await y('.spk.lg'));
  await p.act('peek'); assert.match(await p.text('.hear'), /学习/); assert.equal(await p.locator('[data-a="peek"]').count(), 0);
  await typeIn(p, 'learn'); assert.equal(await p.text('.qnote'), 'learn 也是学习，这次要写 s 开头的那个'); assert.equal(await p.text('#typed'), ''); assert.equal((await cur(p)).sub, 'ask');
  await typeIn(p, 'study'); await until(() => p.locator('.res-h').isVisible(), 1e4, '做完'); let st = await p.get(K); assert.equal(st.words.w0.err, null); assert.equal(st.words.w0.right, 1); assert.equal(st.stars, 6); await p.context().close();
  const q = await start(store('review', { ask: 'zh' }, [['study', '学习', 'Unit 1']]), 'review'); await until(() => q.locator('.qtip').isVisible(), 1e4, '题目');
  await typeIn(q, 'stady'); assert.match(await q.text('#ses'), /你写的是/); await typeIn(q, 'study'); await until(async () => (await cur(q))?.sub === 'ask', 1e4, '再考一次'); await typeIn(q, 'study'); await until(() => q.locator('.res-h').isVisible(), 1e4, '做完');
  st = await q.get(K); assert.deepEqual(st.words.w0.err, { streak: 0, due: '2026-12-15' }); await q.context().close();
});

test('看中文：点「听一遍」念一遍英文；听英文时写了意思一样的词，照旧算错', { timeout: 6e4 }, async () => {
  const p = await start(store('review', { ask: 'zh' }, [['study', '学习', 'Unit 1']]), 'review'); await until(() => p.getByText('🔊 听一遍').isVisible(), 1e4, '听一遍'); await p.getByText('🔊 听一遍').click();
  await until(async () => (await said(p)).length === 1, 1e4, '出声'); assert.deepEqual(await said(p), [['录音', 'study']]); await p.context().close();
  const q = await start(store('review', { ask: 'hear' }, [['study', '学习', 'Unit 1']]), 'review'); await until(async () => (await said(q)).length === 1, 1e4, '出声'); await typeIn(q, 'learn'); assert.match(await q.text('#ses'), /你写的是/); await q.context().close();
});

test('慢速：真的放慢到 0.8 倍、声调不变；长短语不会中途停、不会重读；改成正常就是原速；中文不放慢；英语句子也管用', { timeout: 12e4 }, async () => {
  const long = [['help an old man find Shanghai No.1 School', of('help an old man find Shanghai No.1 School').m, '短语 Unit 5'], ['give my old clothes to people in need', of('give my old clothes to people in need').m, '短语 Unit 5']];
  const spy = p => p.evaluate(() => { T.r = []; const f = HTMLMediaElement.prototype.play; HTMLMediaElement.prototype.play = function () { if (!/^data:/.test(this.src)) this.addEventListener('playing', () => { T.r.push([this.playbackRate, this.preservesPitch, this.duration, Date.now()]); this.addEventListener('ended', () => T.r.at(-1).push(Date.now()), { once: true }); }, { once: true }); return f.call(this); }; });
  await Promise.all([['slow', 'hear', .8], ['normal', 'hear', 1], ['slow', 'hearzh', 1]].map(async ([speed, ask, want]) => {
    const p = await open(B, W.url + 'index.html?today=' + DAY, store('review', { speed, ask, mode: 'paper', gap: 1 }, long)); await spy(p); await p.waitForTimeout(300); await p.act('goRev');
    await until(async () => (await said(p)).length === 2, 4e4, '两条都念完'); const r = await p.evaluate(() => T.r); assert.equal(r.length, 2, '没有重读');
    for (const [rate, pitch, d, t0, t1] of r) { assert.equal(rate, want); assert.equal(pitch, true); assert.ok(Math.abs((t1 - t0) / 1000 - d / want) < 1, `${speed} ${ask}：${d} 秒的录音放了 ${(t1 - t0) / 1000} 秒`); }
    assert.ok((await p.logs()).every(x => x.ok)); assert.equal((await p.logs()).length, 2); assert.deepEqual(p.errs, []); await p.context().close();
  }));
  const en = { id: 'g1', date: YEST, wids: ['w0'], stage: 0, last: YEST, due: DAY, hist: [{ d: YEST, r: 1, n: 1 }] }, sent = { v: 1, seq: 9, settings: { perDay: 5, mode: 'paper', ask: 'hear', sfx: true, intervals: [1, 2, 4, 7, 15, 30], reps: 1, gap: 0 }, queue: [], groups: [en], sents: { w0: { w: 'x', m: '句子', gid: 'g1', sid: '1-3', right: 0, wrong: 0, err: null, last: YEST } }, days: {}, stars: 3 };
  for (const [more, want] of [[{}, .8], [{ [K]: { settings: { speed: 'normal' } } }, 1]]) { const p = await open(B, W.url + 'juzi.html?today=' + DAY, { 'juzi-v1': sent, ...more }); await spy(p); await p.waitForTimeout(300); await p.act('goRev'); await until(async () => (await said(p)).length === 1, 2e4, '句子'); assert.equal((await p.evaluate(() => T.r))[0][0], want); await p.context().close(); }
});

test('没做完的那一轮记住当时怎么出题：中途退出、改了设置，回来还是听中文；以前存的那一轮没有这一项，当听英文', { timeout: 6e4 }, async () => {
  const p = await start(store('review', { ask: 'hearzh' }), 'review'); await until(async () => (await cur(p))?.phase === 'test', 1e4, '开始'); await p.act('quit'); await p.locator('#dlg-yes').click(); await p.act('ask', '[data-v="hear"]'); assert.equal((await p.get(K)).settings.ask, 'hear');
  await p.reload(); await p.waitForSelector('#tabs button'); await p.act('resume'); await until(() => p.locator('.hear').isVisible(), 1e4, '接着做'); const c = await cur(p); assert.match(await p.text('.hear'), c.w === 'zebra' ? /听声音/ : /听中文/);
  await p.evaluate(k => { const r = JSON.parse(localStorage.getItem(k + '-run')); delete r.ask; localStorage.setItem(k + '-run', JSON.stringify(r)); }, K); await p.reload(); await p.waitForSelector('#tabs button'); await p.act('resume'); await until(() => p.locator('.hear').isVisible(), 1e4, '接着做'); assert.match(await p.text('.hear'), /听声音/); assert.deepEqual(p.errs, []); await p.context().close();
});

test('旧进度打开：单词、星星、错词、复习日期一样不少；默认听英文、慢速', { timeout: 6e4 }, async () => {
  const s = store('review')[K]; Object.assign(s, { stars: 41, days: { [YEST]: { s: [{ k: 'new', r: 3, n: 4, st: 2, gd: YEST, rd: 0 }] } }, queue: [{ id: 'q1', w: 'hard', m: '努力地', u: 'Unit 1' }] }); s.words.w1.err = { streak: 1, due: '2026-12-16' };
  const p = await open(B, W.url + 'index.html?today=' + DAY, { [K]: s }); await p.act('ask', '[data-v="hearzh"]'); await p.act('tab', '[data-v="settings"]'); assert.equal(await p.locator('[data-a="speed"].on').innerText(), '慢'); await p.act('speed', '[data-v="normal"]');
  const n = await p.get(K); for (const k of ['stars', 'days', 'queue', 'groups', 'words', 'seq']) assert.deepEqual(n[k], s[k], k); assert.deepEqual(n.settings, { ...s.settings, ask: 'hearzh', speed: 'normal' }); assert.deepEqual(p.errs, []); await p.context().close();
});

// 这几条会改服务器的状态，一条一条来
for (const [name, ask] of [['听中文', 'hearzh'], ['听英文', 'hear']]) for (const mode of ['404', 'off']) test(`${name}，录音${mode === 'off' ? '断网下不来' : ' 404'}：停住显示「再读一遍」，不自己跳过；好了点一下接着做`, { timeout: 9e4 }, async () => {
  W.net.mode = mode;
  try {
    const p = await start(store('review', { ask, mode: 'paper', gap: 1 }, SET.slice(0, 2)), 'review'); await until(() => bad(p).isVisible(), 3e4, '提示'); const a = await cur(p); await sleep(3000);
    assert.equal((await cur(p)).w, a.w, '没往下走'); assert.ok(await p.getByText('🔊 再读一遍').isVisible()); assert.equal(await p.evaluate(() => T.spoke.length), 0, '不自己换成机器声'); assert.equal((await said(p)).length, 0);
    W.net.mode = 'ok'; await p.getByText('🔊 再读一遍').click(); await until(async () => (await said(p)).length === 2, 2e4, '接着报完'); assert.deepEqual((await said(p)).map(x => x[0]), Array(2).fill(ask === 'hear' ? '录音' : '录音（中文）')); assert.deepEqual(p.errs, []); await p.context().close();
  } finally { W.net.mode = 'ok'; }
});

test('录音一直放不出来：点了「再读一遍」还不行，才用设备朗读顶上，不会卡死', { timeout: 6e4 }, async () => {
  W.net.mode = '404';
  try { const p = await start(store('review', { ask: 'hearzh', mode: 'paper' }, SET.slice(0, 1)), 'review'); await until(() => bad(p).isVisible(), 3e4, '提示'); await p.getByText('🔊 再读一遍').click(); await until(async () => (await said(p)).length === 1, 2e4, '设备朗读'); assert.deepEqual(await said(p), [['设备朗读', '学习']]); await p.context().close(); } finally { W.net.mode = 'ok'; }
});

test('锁屏：念中文时、写对了念英文时切出去再回来，都停住显示「再读一遍」；写对的也可以直接点「下一个」', { timeout: 6e4 }, async () => {
  const p = await start(store('review', { ask: 'hearzh' }, [['study', '学习', 'Unit 1'], ['go up', '往上升', '短语 Unit 4']]), 'review');
  const leave = async () => { await p.evaluate(() => T.leave(true)); await sleep(600); await p.evaluate(() => T.leave(false)); await sleep(200); }, playing = async n => until(async () => (await p.evaluate(() => T.played)) >= n, 1e4, '正在念');
  await playing(1); await leave(); assert.ok(await p.getByText('刚才没读完').isVisible()); const a = await cur(p); await sleep(1500); assert.equal((await cur(p)).w, a.w); await p.getByText('🔊 再读一遍').click(); await until(async () => (await said(p)).length === 1, 8000, '读完'); assert.equal((await said(p))[0][0], '录音（中文）');
  const n = await p.evaluate(() => T.played); await typeIn(p, a.w); await playing(n + 1); await leave(); assert.ok(await p.getByText('刚才没读完').isVisible()); await sleep(1500); assert.equal((await cur(p)).w, a.w, '没有自己跳过'); assert.equal((await cur(p)).sub, 'right');
  await p.getByText('🔊 再读一遍').click(); await until(async () => (await cur(p)).w !== a.w, 1e4, '念完接着下一个'); await until(async () => (await said(p)).length === 3, 1e4, '第二题'); const b = await cur(p), k = await p.evaluate(() => T.played); await typeIn(p, b.w); await playing(k + 1); await leave(); await p.act('rnext'); await until(() => p.locator('.res-h').isVisible(), 5000, '做完'); assert.equal((await p.get(K)).stars, 6); assert.deepEqual(p.errs, []); await p.context().close();
});

test('英语句子听中文：「他」「她」分不清的有小标签；听英文没有', { timeout: 6e4 }, async () => {
  const mk = ask => ({ 'juzi-v1': { v: 1, seq: 9, settings: { perDay: 5, mode: 'paper', ask, sfx: true, intervals: [1, 2, 4, 7, 15, 30], reps: 1, gap: 0 }, queue: [], groups: [{ id: 'g1', date: YEST, wids: ['w0', 'w1', 'w2'], stage: 0, last: YEST, due: DAY, hist: [{ d: YEST, r: 3, n: 3 }] }], sents: Object.fromEntries([['2-5', '他擅长跑步。'], ['8-10', '我来给她打电话。'], ['1-1', '你好']].map(([sid, m], i) => ['w' + i, { w: 'x', m, gid: 'g1', sid, right: 0, wrong: 0, err: null, last: YEST }])), days: {}, stars: 3 } });
  for (const ask of ['hearzh', 'hear']) {
    const p = await open(B, W.url + 'juzi.html?today=' + DAY, mk(ask)); await p.waitForTimeout(300); await p.act('goRev');
    for (let i = 0; i < 3; i++) { await until(async () => (await p.text('#ses')).includes('第 ' + (i + 1) + ' 句'), 1e4, '第几句'); const sid = await p.evaluate(() => { const r = JSON.parse(localStorage.getItem('juzi-v1-run')); return r.items[r.q[r.pi]].sid; }), t = p.locator('.qtip'); const want = ask === 'hear' ? '' : { '2-5': '男孩', '8-10': '女孩' }[sid] || ''; assert.equal((await t.count()) ? await t.innerText() : '', want, sid); await p.act('pnext'); }
    assert.deepEqual(p.errs, []); await p.context().close();
  }
});
