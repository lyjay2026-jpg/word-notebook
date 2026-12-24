/* 朗读：语文听写、背单词、英语句子三页共用。先放录音，放不出来才用设备自带的朗读。
   最要紧的一条：真的开始出声、又读完了，才算读过。没声音就停住告诉页面，绝不当成读完了往下走。
   iPad 的规矩（都在苹果 WebKit 的源码里）：
   - 没有「真的点击」就叫设备朗读，会直接忽略：不出声、没有事件、也不报错。在点击里叫过一次，以后才行。
   - 每个播放器都要在点击里放过一次东西，以后定时器里才准它出声。所以全程只用一个；要换新的，只能在点击的时候换。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) { module.exports = api; return; }
  const V = api.makeVoice({
    Audio: root.Audio, synth: root.speechSynthesis, Utter: root.SpeechSynthesisUtterance, fetch: (u, o) => root.fetch(u, o),
    blobUrl: (buf, type) => URL.createObjectURL(new Blob([buf], { type })),
    store: { getItem: k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, setItem: (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} } },
    page: (location.pathname.split('/').pop() || 'index.html').replace('.html', ''), snd: () => root.SND
  });
  document.addEventListener('click', V.tap, true);   // 排在页面自己的点击前面：先解锁，页面再让它读
  document.addEventListener('visibilitychange', () => { if (document.hidden) V.away(); else V.back(); });
  root.addEventListener('pageshow', e => { if (e.persisted) { V.away(); V.back(); } });
  /* 声音日志：藏在设置里，连点 5 下「朗读」标题打开，给家里人截图用 */
  let taps = [];
  document.addEventListener('click', e => {
    if (!e.target.closest || !e.target.closest('[data-sndlog]')) return;
    const t = Date.now(); taps = taps.filter(x => t - x < 4000).concat(t);
    if (taps.length >= 5) { taps = []; showLog(); }
  });
  function showLog() {
    const d = document.createElement('div'), esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const at = t => { const x = new Date(t), p = n => String(n).padStart(2, '0'); return `${x.getMonth() + 1}/${x.getDate()} ${p(x.getHours())}:${p(x.getMinutes())}:${p(x.getSeconds())}`; };
    const list = V.logs().reverse(), ver = (navigator.userAgent.match(/Version\/[\d.]+|MicroMessenger\/[\d.]+|Chrome\/[\d.]+/g) || []).join(' ');
    d.id = 'sndlog'; d.style.cssText = 'position:fixed;inset:0;z-index:70;background:#fff;color:#23304A;overflow:auto;padding:16px 14px calc(24px + env(safe-area-inset-bottom));font-size:13px;line-height:1.5';
    d.innerHTML = `<div style="display:flex;justify-content:space-between;align-items:center;gap:10px"><b style="font-size:17px">声音日志（最近 ${list.length} 次）</b><button class="btn sm" type="button">关掉</button></div>
      <p style="margin:8px 0;word-break:break-all">${esc(ver)} · ${navigator.standalone ? '主屏幕打开' : '浏览器打开'} · 设备朗读${root.speechSynthesis ? '有' : '没有'}<br>${esc(location.host + location.pathname)}<br>网页版本 ${esc((document.querySelector('meta[name="ver"]') || {}).content)}${V.ver === undefined ? '' : ' · 录音版本 ' + esc(V.ver || '没拿到清单')}</p>
      ${list.map(x => `<div class="lg" style="border-top:1px solid #ddd;padding:5px 0${x.ok ? '' : ';color:#C0392B'}">${at(x.t)} · ${esc(x.p)} · <b>${esc(x.w)}</b> · ${esc(x.k)} · ${x.ok ? '有声' : '没声'} · ${esc(x.ms)} 毫秒${x.c ? ' · 通道 ' + esc(x.c) : ''}${x.err ? '<br>' + esc(x.err) : ''}</div>`).join('') || '<p>还没有记录。</p>'}`;
    d.querySelector('button').onclick = () => d.remove(); document.body.appendChild(d);
  }
  root.VOICE = V;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const LOG = 'sound-log-v1', KEEP = 30;
  // 一小段没有声音的录音，点屏幕时放它来解锁播放器
  const HUSH = 'data:audio/wav;base64,UklGRkQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

  function makeVoice(env) {
    // 各种等多久（毫秒）：fetch 读的时候等录音下载；load 一段录音最多下多久；start / blob 等它开始出声；tts 等设备朗读开口；gap 取消和朗读之间；again 自动修好再读之前；rep 两遍之间；slow 等多久算「加载中」；show / prep 开始前准备录音：多久后显示进度、最多等多久
    const T = Object.assign({ fetch: 6000, load: 15000, start: 3500, blob: 2500, tts: 2500, gap: 200, again: 300, rep: 1300, slow: 600, show: 350, prep: 12000, unit: 1000 }, env.T);
    const sleep = ms => new Promise(r => setTimeout(r, ms)), quiet = f => { try { const p = f(); if (p && p.catch) p.catch(() => {}); } catch (e) {} };
    const synth = env.synth, CAN = !!(synth && env.Utter), snd = () => (env.snd && env.snd()) || null;
    let player = null, open = false, ttsOpen = false, stale = false, tok = 0, cur = null, keep = null, hushAt = 0;   // hushAt：上次取消设备朗读是什么时候
    let live = false, lost = false, aways = 0;   // live：正在读（几遍之间的停顿也算）；lost：上次切出去时，正读着的没读完；aways：切出去过几次
    const bufs = new Map(), busy = new Map();   // bufs：录音网址 → 下载好、放在内存里的地址；busy：正在下的，怎么叫停

    /* ---------- 解锁、修复 ---------- */
    const hush = () => { hushAt = Date.now(); quiet(() => synth.cancel()); };
    const stopSynth = () => { if (CAN && (synth.speaking || synth.pending)) hush(); };
    function renew() { if (player) { quiet(() => player.pause()); quiet(() => { player.removeAttribute('src'); player.load(); }); } player = new env.Audio(); open = stale = false; }
    // 每次真的点屏幕都来一下：没解锁的解锁；切出去过的，换个新播放器
    function tap() {
      if (!player || (stale && !cur)) renew();
      stale = false;
      if (!open && !cur) { open = true; player.src = HUSH; quiet(() => player.play()); }
      if (CAN && !ttsOpen) { ttsOpen = true; quiet(() => { const u = new env.Utter(' '); u.volume = 0; synth.speak(u); }); }
    }
    // 轻轻修一下（不用点击，自动修的时候用）：播放器清空重来、设备朗读清空、提示音通道叫醒。不换新播放器，换了反而不准出声
    function soft() {
      if (player) { quiet(() => player.pause()); quiet(() => { player.removeAttribute('src'); player.load(); }); }
      stopSynth(); if (snd() && snd().soft) snd().soft();
    }
    // 「修复声音」按钮：必须在点击里调。全部换新的
    function fix() {
      stop(); unstick(); renew(); if (CAN) { hush(); quiet(() => synth.resume()); }
      if (snd() && snd().fix) snd().fix();
      tap();
    }
    const away = () => { const was = live; stop(); lost = was; stale = true; aways++; };
    const back = () => { unstick(); soft(); };
    function stop() { tok++; live = false; if (cur) cur('停了'); if (player) quiet(() => player.pause()); stopSynth(); }

    /* ---------- 录音先下载到内存：不管中途断不断网、服务器说它是什么类型，都能放 ---------- */
    function load(url) {
      const had = bufs.get(url); if (had) return had;
      const ctl = typeof AbortController === 'undefined' ? null : new AbortController();
      const p = new Promise(res => {
        // 下不来的要从本子上划掉，下次才会重新下；卡住不回的，到点也算下不来
        const end = v => { clearTimeout(t); if (busy.get(url) === quit) busy.delete(url); if (!v && bufs.get(url) === p) bufs.delete(url); res(v); };
        const quit = () => { end(''); if (ctl) quiet(() => ctl.abort()); }, t = setTimeout(quit, T.load);
        busy.set(url, quit);
        Promise.resolve().then(() => env.fetch(url, ctl ? { signal: ctl.signal } : undefined)).then(r => { if (!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
          .then(b => end(env.blobUrl(b, /\.mp3$/.test(url) ? 'audio/mpeg' : 'audio/mp4'))).catch(() => end(''));
      });
      bufs.set(url, p); return p;
    }
    const unstick = url => { if (url) { const q = busy.get(url); if (q) q(); } else Array.from(busy.values()).forEach(q => q()); };   // 卡住的下载不等了
    // 一批一起下，同时最多 4 个；没下成的再试一次。step(下好几个, 一共几个)
    function preload(urls, step) {
      const all = Array.from(new Set(urls.filter(Boolean))), todo = all.slice(); let n = 0;
      const one = async () => { while (todo.length) { const u = todo.shift(); if (!(await load(u))) await load(u); n++; if (step) step(n, all.length); } };
      return Promise.all([one(), one(), one(), one()]).then(() => n);
    }

    /* 开始前先把这一轮的录音都下好，中途断网也能读。一般一眨眼就好；慢的话用 show(下好几个, 一共几个) 显示进度。
       网很慢最多等 12 秒就开始，剩下的在后面接着下。
       中间切出去过（锁屏、换 App）：下好了也不开始，交给 hold(go) 让页面放个按钮，点一下再开始——人不在的时候不能自己报，播放器也要点一下才准出声 */
    function prep(urls, show, go, hold) {
      urls = urls.filter(Boolean); if (!urls.length) return go();
      let n = 0, gone = false, slow = false; const a0 = aways;
      const run = () => { if (gone) return; gone = true; clearTimeout(t1); clearTimeout(t2); if (aways !== a0 && hold) hold(go); else go(); };
      const t1 = setTimeout(() => { slow = true; show(n, urls.length); }, T.show), t2 = setTimeout(run, T.prep);
      preload(urls, k => { n = k; if (slow && !gone) show(n, urls.length); }).then(run);
    }

    /* ---------- 读一次。返回 { why, at }：why 是空的 = 真的读完了；at = 什么时候开始出声 ---------- */
    // rate：放多快（英文默认放慢到 0.8 倍）。放慢了整段就更长，按时长算的等待时间要除以它，不然读到一半就被当成卡住
    function playUrl(url, ms, rate) {
      rate = rate > 0 ? rate : 1;
      return new Promise(res => {
        if (!player) player = new env.Audio();
        const a = player; let t = 0, at = 0, fin = false;
        const end = why => {
          if (fin) return; fin = true; clearTimeout(t); if (cur === end) cur = null;
          a.onplaying = a.onended = a.onerror = a.onpause = null;
          if (why) quiet(() => a.pause()); res({ why, at });
        };
        const over = () => a.ended || (a.duration > 0 && a.currentTime >= a.duration - .15);
        cur = end;
        a.onerror = () => end('放不出来' + (a.error && a.error.code ? '（' + a.error.code + '）' : ''));
        a.onplaying = () => { if (at) return; at = Date.now(); clearTimeout(t); t = setTimeout(() => end(over() ? '' : '读到一半停了'), (a.duration > 0 && a.duration < 60 ? a.duration / rate * T.unit + 3 * T.unit : 30 / rate * T.unit)); };
        a.onended = () => end(at ? '' : '没有出声');
        a.onpause = () => { if (at && !over()) end('读到一半被打断'); };
        t = setTimeout(() => end('等了很久没出声'), ms);
        // 换录音时浏览器会把快慢改回默认的，所以默认的也一起设；声调不变，只是慢
        try { a.defaultPlaybackRate = rate; a.src = url; a.playbackRate = rate; a.preservesPitch = a.webkitPreservesPitch = true; const p = a.play(); if (p && p.catch) p.catch(e => end(e && e.name === 'NotAllowedError' ? '要点一下屏幕才准出声' : '放不出来（' + (e && e.name) + '）')); } catch (e) { end('放不出来（' + e.name + '）'); }
      });
    }
    function device(d) {
      return new Promise(res => {
        if (!CAN) return res({ why: '这个浏览器没有设备朗读', at: 0 });
        let t = 0, at = 0, fin = false, n = 0;
        const end = why => { if (fin) return; fin = true; clearTimeout(t); if (cur === end) cur = null; res({ why, at }); };
        cur = end;
        const go = () => {
          if (fin) return;
          // 还在忙：先取消。刚取消过的，隔够了再读：紧跟着取消就读，有的 iPad 会一直卡住
          if ((synth.speaking || synth.pending) && n++ < 3) hush();
          const rest = hushAt + T.gap - Date.now(); if (rest > 0) { t = setTimeout(go, rest); return; }
          try {
            const u = keep = new env.Utter(d.text);   // keep：留着它，不然会被浏览器回收，后面的事件就没了
            u.lang = d.lang; u.rate = d.rate; if (d.voice) u.voice = d.voice;
            u.onstart = () => { if (at) return; at = Date.now(); clearTimeout(t); t = setTimeout(() => end(''), 2 * T.unit + d.text.length * (/^zh/.test(d.lang) ? .7 : .15) / Math.min(1, d.rate || 1) * T.unit); };   // 有的设备读完不报：已经开口了，到点算读完
            u.onend = () => end(at ? '' : '没有出声'); u.onerror = e => end('设备朗读出错（' + ((e && e.error) || '') + '）');
            t = setTimeout(() => end('没有开口'), T.tts); synth.speak(u);
          } catch (e) { end('设备朗读出错（' + e.name + '）'); }
        };
        go();
      });
    }
    // it = { w: 记日志用的名字, srcs: [{ k: 哪种声音, url, pre: 要不要先下载, rate: 放多快（不写就是 1）, done: 放没放成告诉一声 }], tts: { text, lang, rate, voice }, rep: 两遍之间停多久 }
    async function once(it, my, cb) {
      const t0 = Date.now(), errs = []; let k = '', r = { why: '没有可以放的声音', at: 0 };
      const put = () => note({ t: t0, p: env.page || '', w: String(it.w).slice(0, 24), k, ok: !r.why, ms: (r.at || Date.now()) - t0, err: errs.join('；'), c: snd() && snd().state ? snd().state() : '' });
      for (const s of it.srcs || []) {
        k = s.k;
        if (s.pre) {
          const late = setTimeout(() => { if (my === tok && cb.wait) cb.wait(true); }, T.slow);
          const b = await Promise.race([load(s.url), sleep(T.fetch).then(() => '')]);
          clearTimeout(late); if (my !== tok) return null; if (cb.wait) cb.wait(false);
          if (!b) { unstick(s.url); r = { why: '录音没下载到', at: 0 }; errs.push(k + '：' + r.why); if (s.done) s.done(false); continue; }
          r = await playUrl(b, T.blob, s.rate);
        } else r = await playUrl(s.url, T.start, s.rate);
        if (my !== tok) return null;
        if (s.done) s.done(!r.why);
        if (!r.why) { put(); return r; }
        errs.push(k + '：' + r.why);
        if (r.at) { put(); return r; }   // 已经出声、读到一半断的：不换成机器声，回去重读这段录音
      }
      if (it.tts) { k = '设备朗读'; r = await device(it.tts); if (my !== tok) return null; if (r.why) errs.push(k + '：' + r.why); }
      put(); return r;
    }
    /* 读 times 遍。每一遍都真的出声了才调 ok；没出声先自动修一次再读，还不行就停住，调 fail。
       中途被停掉、换成读别的，两个都不调。wait(true/false)：正在等录音下载 */
    function read(it, times, cb) {
      stop(); const my = tok; cb = cb || {}; live = true; lost = false;
      (async () => {
        for (let n = 0; n < (times || 1); n++) {
          if (n) { await sleep(it.rep || T.rep); if (my !== tok) return; }
          let r = await once(it, my, cb); if (!r) return;
          if (r.why) { soft(); await sleep(T.again); if (my !== tok) return; r = await once(it, my, cb); if (!r) return; }
          if (r.why) { live = false; if (cb.fail) cb.fail(r.why); return; }
        }
        live = false; if (cb.ok) cb.ok();
      })();
    }

    /* ---------- 声音日志：最近 30 次，只存在这台设备上，不进备份 ---------- */
    const logs = () => { try { const a = JSON.parse(env.store.getItem(LOG)); return Array.isArray(a) ? a : []; } catch (e) { return []; } };
    const note = x => { try { env.store.setItem(LOG, JSON.stringify(logs().concat(x).slice(-KEEP))); } catch (e) {} };
    return { read, stop, tap, fix, away, back, lost: () => lost, preload, prep, logs, CAN };
  }
  return { makeVoice };
});
