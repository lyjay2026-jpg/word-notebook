/* 打字练习：和页面无关的纯逻辑。dazi.html 和 tests/ 共用这一份。
   文字 → 要按的键、分小节、注音、指法、成绩、保存。 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api; else root.DZ = api;
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  const HAN = /\p{Script=Han}/u, isHan = c => HAN.test(c);

  /* ---------- 文字 → 一格一格 ----------
     一格：{ show 显示什么, key 按哪个键（null = 键盘上没有，自动跳过）, shift 大写或要按 Shift 的符号 }
     拼音带声调显示，按的时候不带；ü 按 V。英文认「键的位置」，不看输入法打出来的是什么。 */
  const SHIFTED = { '!': '1', '@': '2', '#': '3', '$': '4', '%': '5', '^': '6', '&': '7', '*': '8', '(': '9', ')': '0', '_': '-', '+': '=', ':': ';', '"': "'", '?': '/', '<': ',', '>': '.' };
  const PLAIN = "abcdefghijklmnopqrstuvwxyz0123456789-=;',./ ";
  function splitPinyin(s) {
    const out = [];
    for (const ch of String(s).replace(/ɑ/g, 'a').replace(/ɡ/g, 'g').normalize('NFD')) {
      if (/[\u0300-\u036f]/.test(ch) && out.length) { const o = out[out.length - 1]; o.show += ch; if (ch === '\u0308') o.key = 'v'; }
      else out.push({ show: ch, key: ch.toLowerCase(), shift: false });
    }
    out.forEach(o => { o.show = o.show.normalize('NFC'); if (!/^[a-z]$/.test(o.key)) o.key = null; });
    return out;
  }
  function enCell(ch) {
    if (SHIFTED[ch]) return { show: ch, key: SHIFTED[ch], shift: true };
    const l = ch.toLowerCase();
    return l && PLAIN.includes(l) ? { show: ch, key: l, shift: l !== ch } : { show: ch, key: null, shift: false };
  }

  /* 一节 → 若干块。一块是一个词：{ units: [{ top: [格], bot: 汉字 }], br: 另起一行, trans: 中文意思 } */
  const UNIT = 20;   // 一长串字母拆成几段，不然一行放不下
  const chunks = (s, n) => { const a = [...s], out = []; for (let i = 0; i < a.length; i += n) out.push(a.slice(i, i + n).join('')); return out; };
  const alnum = w => chunks(w, UNIT).map(x => ({ top: [...x].map(enCell), bot: x }));
  const mark = s => [...s].map(c => ({ top: [{ show: '', key: null, shift: false }], bot: c }));   // 中文标点：只显示在汉字那一排
  const zhWord = (w, py) => { const p = Array.isArray(py) ? py : py.split(' '); return { units: [...w].map((c, i) => ({ top: splitPinyin(p[i]), bot: c })), br: false, trans: '' }; };
  const zhWords = words => words.map(([w, py]) => zhWord(w, py));
  const OPEN = '“‘《（【「『〈([{<';
  function zhBlocks(toks) {
    const out = []; let lead = '', br = false;
    toks.forEach(t => {
      if (t.py || /^[A-Za-z0-9]/.test(t.w)) {
        const b = t.py ? zhWord(t.w, t.py) : { units: alnum(t.w), br: false, trans: '' };
        b.units = mark(lead).concat(b.units); b.br = br; lead = ''; br = false; out.push(b); return;
      }
      if (t.w.includes('\n') && out.length) br = true;
      const m = t.w.replace(/\s/g, '');
      if (OPEN.includes(m) || !out.length) lead += m; else out[out.length - 1].units.push(...mark(m));
    });
    if (lead && out.length) out[out.length - 1].units.push(...mark(lead));
    return out;
  }
  // 每句另起一行，中文意思跟着这句的第一行
  function enPieces(list) {
    return list.flatMap(x => {
      const en = typeof x === 'string' ? x : x.en, zh = typeof x === 'string' ? '' : x.zh || '';
      return en.split(/\s+/).filter(Boolean).map((w, i) => ({ units: chunks(w, UNIT).map(p => ({ top: [...p].map(enCell), bot: '' })), br: i === 0, trans: i === 0 ? zh : '' }));
    });
  }
  /* 一节里所有的格，按顺序。b = 第几块，u = 第几个字（-1 是词后面的空格）。
     词和词之间要按空格；最后一个能打的词后面不用；整个词都打不了（表情）的，后面的空格也不用按。 */
  function cellsOf(blocks) {
    const live = blocks.map(b => b.units.some(u => u.top.some(c => c.key))), last = live.lastIndexOf(true), out = [];
    blocks.forEach((b, i) => {
      b.units.forEach((u, k) => u.top.forEach(c => out.push({ show: c.show, key: c.key, shift: c.shift, b: i, u: k })));
      if (i < blocks.length - 1) out.push({ show: ' ', key: live[i] && i < last ? ' ' : null, shift: false, b: i, u: -1 });
    });
    return out;
  }
  const keyString = blocks => cellsOf(blocks).filter(c => c.key).map(c => c.key).join('');

  /* ---------- 中文文章：文字 + 拼音 ----------
     拼音存成一串：词和词之间 |，字和字之间空格，标点不写。「山坡，好」→「shān pō|hǎo」 */
  const PIECE = /\p{Script=Han}+|[A-Za-z0-9]+|[“‘《（【「『〈([{<]|[^\p{Script=Han}A-Za-z0-9“‘《（【「『〈([{<]+/gu;
  function tokens(text, pinyin) {
    const words = pinyin ? String(pinyin).split('|').map(w => w.split(' ')) : [], out = []; let k = 0;
    for (const p of String(text).match(PIECE) || []) {
      if (!isHan(p)) { out.push(...(/^[A-Za-z0-9]/.test(p) ? chunks(p, 60).map(w => ({ w })) : [{ w: p }])); continue; }
      const hz = [...p];
      for (let i = 0; i < hz.length;) {
        const py = words[k++]; if (!py || i + py.length > hz.length || py.some(x => !x)) return null;
        out.push({ w: hz.slice(i, i + py.length).join(''), py }); i += py.length;
      }
    }
    return k === words.length ? out : null;
  }
  const pinyinOf = toks => toks.filter(t => t.py).map(t => t.py.join(' ')).join('|');

  /* 注音：整句一起注，关掉变调（「一只」是 yī zhī，跟课本一致），再补「地」「得」的规则。
     lib.pinyin 是 pinyin-pro 的，lib.segment 把一句话分成词。注不出来的字写 ?，要人自己填。 */
  const POLY = '地得着长朝还重行乐觉数发干为只种处空落背倒教兴相都没和间假调转传弹当分冲结了钻扎撒曲露缝铺盛累旋切夹泊系';   // 校对时标黄，请家长看一眼
  // 名词里的「地」还读 dì
  const DI = /(?:根据|发源|殖民|栖息|聚居|出生|居住|集散|[草土田山湿陆场基工营雪沙林耕绿园盆荒墓产野菜麦胜内驻随扫拖种空本])地$/;
  function readDe(hz, i, at) {
    const a = hz[i - 1] || '', b = hz[i + 1] || '';
    if (hz[i] === '地') {
      const c = hz[i - 2] || '';
      if (isHan(a) && (a === c || (a === hz[i - 3] && c === hz[i - 4]))) return 'de';   // 叠着的词：慢慢地、高高兴兴地、大片大片地
      if (b === '里' || /[从一]/.test(a)) return '';                                      // 从地里、铺了一地
      const tail = at.len >= 3 && at.i === at.len - 1, alone = at.len === 1 && isHan(a) && isHan(hz[i - 2] || '');
      return (tail || alone) && !/[这那片块在的各]/.test(a) && !DI.test(hz.slice(Math.max(0, i - 2), i + 1).join('')) ? 'de' : '';
    }
    if (/[觉记懂晓认显免省舍]/.test(a)) return 'de';                                          // 觉得、记得……
    if (/[到了出]/.test(b)) return /[看听做说想吃拿受找摸赶办猜叫喊数写跑走打买]/.test(a) ? 'de' : 'dé';   // 得到；看得出来
    if (/[获取赢心]/.test(a)) return 'dé';
    if (/[意分奖知体力失罪胜逞当救以名益病票]/.test(b) || /[难只值]/.test(a) || (a === '不' && /[不了]/.test(b))) return 'dé';   // 得意、得奖、难得、只得、不得不
    if (/[你我他她它们就还也都必总]/.test(a)) return 'děi';
    return 'de';
  }
  function annotate(text, lib) {
    return (String(text).match(/[^。！？!?\n]*[。！？!?\n]*/g) || []).filter(Boolean).flatMap(s => {
      const hz = [...s]; let py = lib.pinyin(s, { type: 'array', toneSandhi: false });
      if (py.length !== hz.length) py = hz.map(c => (isHan(c) ? lib.pinyin(c, { type: 'array', toneSandhi: false })[0] : c));
      const out = []; let i = 0;
      for (const seg of lib.segment(s)) {
        const w = [...seg]; let cur = null;
        w.forEach((c, k) => {
          if (isHan(c)) {
            const fix = c === '地' || c === '得' ? readDe(hz, i, { i: k, len: w.length }) : '';
            if (!cur) out.push(cur = []);
            cur.push(fix || toPinyin(py[i]) || '?');
          } else cur = null;
          i++;
        });
      }
      return out.map(w => w.join(' '));
    }).join('|');
  }
  /* 家长自己输入的读音：zhòng、zhong4、lv4 都认；不像拼音的返回空 */
  const SYL = /^(?:(?:zh|ch|sh|[bpmfdtnlgkhjqxrzcsyw])?(?:iang|iong|uang|ueng|ang|eng|ong|iao|ian|ing|uai|uan|van|ai|ei|ao|ou|an|en|er|ia|ie|iu|in|ua|uo|ui|un|ue|ve|vn|a|o|e|i|u|v)r?|m|n|ng|hm|hng)$/;
  const TONE = { '\u0304': 1, '\u0301': 2, '\u030c': 3, '\u0300': 4 }, MARKS = ['', '\u0304', '\u0301', '\u030c', '\u0300', ''];
  function toPinyin(s) {
    let base = '', tone = 0, n = 0;
    for (const ch of String(s == null ? '' : s).trim().toLowerCase().replace(/ɑ/g, 'a').replace(/ɡ/g, 'g').normalize('NFD')) {
      if (TONE[ch]) { tone = TONE[ch]; n++; } else if (ch === '\u0308') base = base.replace(/u$/, 'v'); else if (ch === '\u0302' && /e$/.test(base)) continue; else base += ch;
    }
    const m = /^([a-z]+)([1-5])$/.exec(base); if (m) { if (n) return ''; base = m[1]; tone = +m[2] % 5; }
    if (n > 1 || !SYL.test(base)) return '';
    const at = /[ae]/.test(base) ? base.search(/[ae]/) : base.includes('ou') ? base.indexOf('o') : Math.max(...['i', 'o', 'u', 'v'].map(v => base.lastIndexOf(v)));
    const k = at < 0 ? base.search(/[mn]/) : at;   // 嗯 ńg
    return [...base].map((c, i) => (c === 'v' ? 'ü' : c) + (i === k ? MARKS[tone] : '')).join('').normalize('NFC');
  }

  /* ---------- 分小节 ----------
     在句号、问号、感叹号处切；一句就超长的，在逗号处切；再不行按词切。拼回去和原文一模一样。 */
  const countZh = s => (String(s).match(/[\p{Script=Han}A-Za-z0-9]/gu) || []).length, countEn = s => (String(s).match(/[A-Za-z0-9]/g) || []).length;
  // 一段一段往里装，装不下就开新的；没有字的（标点、空白）跟着前面走
  function pack(list, size, max) {
    const out = []; let cur = [], n = 0;
    list.forEach(x => { const k = size(x); if (n && k && n + k > max) { out.push(cur); cur = []; n = 0; } cur.push(x); n += k; });
    if (n || !out.length) out.push(cur); else out[out.length - 1].push(...cur);
    return out;
  }
  const cutAt = (list, end) => { const out = [[]]; list.forEach((x, i) => { out[out.length - 1].push(x); if (end(x) && i < list.length - 1) out.push([]); }); return out; };
  function splitZh(toks, max) {
    const one = t => countZh(t.w), sum = a => a.reduce((n, t) => n + one(t), 0), punct = (t, re) => !t.py && re.test(t.w);
    const parts = cutAt(toks, t => punct(t, /[。！？!?…\n]/)).flatMap(s => (sum(s) <= max ? [s]
      : cutAt(s, t => punct(t, /[，；：、,;]/)).flatMap(p => (sum(p) <= max ? [p] : pack(p, one, max)))));
    return pack(parts, sum, max).map(s => s.flat());
  }
  function splitEn(text, max) {
    const cut = (s, re) => { const out = []; let from = 0; for (const m of s.matchAll(re)) { const to = m.index + m[0].length; if (to < s.length) { out.push(s.slice(from, to)); from = to; } } out.push(s.slice(from)); return out; };
    const join = a => pack(a, countEn, max).map(x => x.join(''));
    const parts = cut(String(text), /(?:[.!?…]+["')\]]*(?:\s+|$))|\s*\n\s*/g).reduce((a, s) => { // Mr. 后面不算一句完
      if (a.length && /(?:^|\s)(?:Mr|Mrs|Ms|Dr)\.\s+$/.test(a[a.length - 1])) a[a.length - 1] += s; else a.push(s); return a;
    }, []).flatMap(s => (countEn(s) <= max ? [s] : join(cut(s, /[,;:]\s+/g).flatMap(p => (countEn(p) <= max ? [p] : join(cut(p, /\s+/g).flatMap(w => (countEn(w) <= max ? [w] : chunks(w, max)))))))));
    return pack(parts, countEn, max);
  }

  /* ---------- 文章 ----------
     { id, name, lang, n 多少字, secs: [{ n, blocks }] }。blocks 用到才算，文章多也不慢 */
  const MAX = { zh: 60, en: 200 };
  const sec = (n, make) => { let b = null; return { n, get blocks() { return b || (b = make()); } }; };
  const art = (id, name, lang, secs) => ({ id, name, lang, n: secs.reduce((a, s) => a + s.n, 0), secs });
  function builtin(d) {
    const enArt = (id, name, list) => { const it = list.map(x => ({ en: x.en.replace(/\s*(?:\.{2,}|…+)\s*/g, ' ').trim(), zh: x.zh })); return art(id, name, 'en', pack(it, x => countEn(x.en), MAX.en).map(p => sec(p.reduce((a, x) => a + countEn(x.en), 0), () => enPieces(p)))); };
    const G = new Map((d.guina ? d.guina.units : []).map(U => [U.u, U])), J = new Map((d.juzi ? d.juzi.units : []).map(U => [U.u, U]));
    const en = [...new Set([...G.keys(), ...J.keys()])].sort((a, b) => a - b).map(u => {
      const g = G.get(u) || {}, j = J.get(u) || {};
      return { u, name: j.name || '', arts: [['p', '词组', (g.phrases || []).map(x => ({ en: x.w, zh: x.m }))], ['s', '句型', j.sents || []], ['f', '范文', j.essay || []]].filter(x => x[2].length).map(([k, name, list]) => enArt(`en-${u}-${k}`, name, list)) };
    });
    const zh = (d.yuwen ? d.yuwen.lessons : []).map(l => art('zh-' + l.id, l.name, 'zh', pack(l.words, w => countZh(w[0]), MAX.zh).map(p => sec(p.reduce((a, w) => a + countZh(w[0]), 0), () => zhWords(p)))));
    return { en, zh };
  }
  // 家长加的文章。拼音对不上的返回 null
  function article(r) {
    if (r.lang === 'en') return art(r.id, r.title, 'en', splitEn(r.text, MAX.en).map(p => sec(countEn(p.join('')), () => enPieces(p))));
    const t = tokens(r.text, r.pinyin);
    return t && art(r.id, r.title, 'zh', splitZh(t, MAX.zh).map(p => sec(p.reduce((a, x) => a + countZh(x.w), 0), () => zhBlocks(p))));
  }

  /* ---------- 粘贴进来的文字 ---------- */
  const lines = s => s.split('\n').map(l => l.trim()).filter(Boolean).join('\n');
  const SWAP = { '‘': "'", '’': "'", '‚': "'", '`': "'", '´': "'", '“': '"', '”': '"', '„': '"', '—': '-', '–': '-', '−': '-', '‐': '-', '‑': '-', '…': '...', '，': ',', '。': '.', '？': '?', '！': '!', '：': ':', '；': ';', '（': '(', '）': ')' };
  const normEn = s => lines(String(s).replace(/\r\n?/g, '\n').replace(/——/g, '-').replace(/……/g, '...').replace(/[‘’‚`´“”„—–−‐‑…，。？！：；（）]/g, c => SWAP[c]).replace(/[^\S\n]+/g, ' '));
  const normZh = s => lines(String(s).replace(/\r\n?/g, '\n').replace(/[^\S\n]+/g, ' '));
  const detect = s => { const h = (String(s).match(/\p{Script=Han}/gu) || []).length; return h && h * 4 >= countEn(s) ? 'zh' : 'en'; };

  /* ---------- 指法 ----------
     0–4 = 左手小指到拇指，5–9 = 右手拇指到小指。SL、SR = 左右 Shift */
  const FINGER = {};
  const put = (s, f) => s.forEach(k => { FINGER[k] = f; });
  put(['`', '1', 'q', 'a', 'z', 'SL'], 0); put(['2', 'w', 's', 'x'], 1); put(['3', 'e', 'd', 'c'], 2); put([...'45rtfgvb'], 3);
  put([' '], 5); put([...'67yuhjnm'], 6); put(['8', 'i', 'k', ','], 7); put(['9', 'o', 'l', '.'], 8); put(['0', '-', '=', 'p', ';', "'", '/', 'SR'], 9);
  // 用 e.code 认键的位置：开着拼音输入法、大小写锁定也认得出
  const CODE = { Space: ' ', Minus: '-', Equal: '=', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/' };
  const keyOf = e => (/^Key[A-Z]$/.test(e.code) ? e.code[3].toLowerCase() : /^Digit\d$/.test(e.code) ? e.code[5] : CODE[e.code] || (!e.code && /^[a-z0-9 ]$/i.test(e.key || '') ? e.key.toLowerCase() : null));

  /* ---------- 成绩 ----------
     一次按对 = 第一次就按对的格。往下取整：错过一个就不写 100%，写着多少就按多少给星星 */
  function result(r) {
    const acc = Math.floor((r.total - r.wrong) / r.total * 100 + 1e-9);
    return { acc, stars: acc >= 95 ? 3 : acc >= 85 ? 2 : 1, ms: r.ms, speed: Math.round(r.n / Math.max(r.ms / 60000, 1 / 60)), hard: Object.entries(r.miss).sort((a, b) => b[1] - a[1]).slice(0, 3).map(x => x[0]) };
  }

  /* ---------- 保存 ----------
     dazi-v1：设置、每篇每节的最好成绩、家长加的文章。dazi-v1-run：打到一半的，每篇各记各的。
     dazi-v1 读出来不对，就一个字都不写，免得把原来的盖掉 */
  const KEY = 'dazi-v1', RKEY = 'dazi-v1-run', LIMIT = { text: 3000, arts: 50, title: 40 };
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  function valid(d) {
    return isObj(d) && d.v === 1 && isObj(d.best) && Object.values(d.best).every(isObj) && (d.settings === undefined || isObj(d.settings)) && Array.isArray(d.arts)
      && d.arts.every(a => isObj(a) && /^my-\d+$/.test(a.id) && typeof a.title === 'string' && typeof a.text === 'string' && (a.lang === 'en' || (a.lang === 'zh' && typeof a.pinyin === 'string')));
  }
  const sigOf = s => { if (s.sig) return s.sig; let h = 5381; for (const c of keyString(s.blocks)) h = ((h * 33) ^ c.charCodeAt(0)) >>> 0; return (s.sig = h.toString(36)); };
  function open(storage) {
    const DEF = () => ({ v: 1, settings: { sfx: true, shift: false }, seq: 1, arts: [], best: {} });
    let good = true, st = DEF(), runs = {};
    try {
      const raw = storage.getItem(KEY);
      if (raw) { const d = JSON.parse(raw); if (valid(d)) st = Object.assign(DEF(), d, { settings: Object.assign(DEF().settings, d.settings) }); else good = false; }
    } catch (e) { good = false; }
    try { const r = JSON.parse(storage.getItem(RKEY)); if (isObj(r) && r.v === 1 && isObj(r.runs)) runs = r.runs; } catch (e) {}
    const write = (k, v) => { if (!good) return false; try { storage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    const save = () => write(KEY, st), saveRuns = () => write(RKEY, { v: 1, runs });
    const no = why => ({ ok: false, why }), find = id => st.arts.find(a => a.id === id), FULL = '这台设备存不下了，删掉几篇再加';
    // 存不下就退回原样
    const commit = (undo, r) => { if (save()) return r; undo(); return no(good ? FULL : '以前存的内容读不出来，先不能加'); };
    const okPinyin = (text, py) => { const t = tokens(text, py); return !!t && t.every(x => !x.py || x.py.every(toPinyin)); };
    const titleOf = t => [...String(t || '').replace(/\s+/g, ' ').trim()].slice(0, LIMIT.title).join('');
    return {
      get st() { return st; }, ok: () => good, save,
      best: id => st.best[id] || {},
      setBest(id, i, r) { const b = st.best[id] || (st.best[id] = {}); if (!b[i] || r.acc > b[i].a) b[i] = { a: r.acc, s: r.stars }; return save(); },
      run(a) {
        const r = runs[a.id], s = isObj(r) && a.secs[r.sec]; if (!s) return null;
        const int = x => Number.isInteger(x) && x >= 0;
        if (r.sig !== sigOf(s) || !int(r.sec) || !int(r.pos) || r.pos >= cellsOf(s.blocks).length || !Array.isArray(r.wrong) || !r.wrong.every(int) || !isObj(r.miss) || !Number.isFinite(r.ms)) return null;
        return { sec: r.sec, pos: r.pos, wrong: r.wrong, miss: r.miss, ms: r.ms };
      },
      setRun(a, i, r) { runs[a.id] = { sec: i, pos: r.pos, wrong: r.wrong, miss: r.miss, ms: Math.round(r.ms), sig: sigOf(a.secs[i]) }; return saveRuns(); },
      clearRun(id) { if (id in runs) { delete runs[id]; saveRuns(); } },
      /* 加文章都走这里：粘贴、以后的「拍照加内容」也是。
         中文要带校对过的 pinyin（格式见上面「中文文章」）。返回 { ok, id } 或 { ok: false, why } */
      addArticle({ title, lang, text, pinyin, source }) {
        if (lang !== 'zh' && lang !== 'en') return no('只能加中文或者英文');
        const name = titleOf(title), body = (lang === 'en' ? normEn : normZh)(text || '');
        if (!name) return no('给文章起个名字'); if (!body) return no('还没有文字');
        if ([...body].length > LIMIT.text) return no(`太长了，最多 ${LIMIT.text} 字，现在有 ${[...body].length} 字`);
        if (!(lang === 'zh' ? countZh : countEn)(body)) return no('里面没有能打的字');
        if (lang === 'zh' && !okPinyin(body, pinyin)) return no('拼音和文字对不上，再校对一次');
        if (st.arts.length >= LIMIT.arts) return no(`最多存 ${LIMIT.arts} 篇，先删掉几篇`);
        const id = 'my-' + st.seq, d = new Date(), p = n => String(n).padStart(2, '0');
        const a = { id, title: name, lang, text: body, source: String(source || 'paste'), at: `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` }; if (lang === 'zh') a.pinyin = pinyin;
        st.arts.push(a); st.seq++;
        return commit(() => { st.arts.pop(); st.seq--; }, { ok: true, id });
      },
      rename(id, title) { const a = find(id), t = titleOf(title), old = a && a.title; if (!a || !t) return no('给文章起个名字'); a.title = t; return commit(() => { a.title = old; }, { ok: true, id }); },
      setPinyin(id, py) { const a = find(id), old = a && a.pinyin; if (!a || a.lang !== 'zh' || !okPinyin(a.text, py)) return no('拼音和文字对不上，再校对一次'); a.pinyin = py; return commit(() => { a.pinyin = old; }, { ok: true, id }); },
      removeArticle(id) { st.arts = st.arts.filter(a => a.id !== id); delete st.best[id]; this.clearRun(id); return save(); }
    };
  }

  return { isHan, splitPinyin, enCell, zhWords, zhBlocks, enPieces, cellsOf, keyString, tokens, pinyinOf, annotate, toPinyin, POLY, countZh, countEn, splitZh, splitEn, builtin, article, normEn, normZh, detect, FINGER, keyOf, result, open, valid, sigOf, KEY, RKEY, LIMIT };
});
