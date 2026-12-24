# 开发用：给背单词（index.html）的 340 个词录音。
#   英文：audio-en/w-<词>.m4a（课本单词和拓展词），短语还是 audio-en/p5-14.m4a（编号同 make_en_audio.py）
#   中文：audio-zh/w-<词>.m4a（「听中文」念的那句，念法在 data/english-3a-ask.json）
# 用法（准备见 README.md「背单词的录音」）：
#   python -I tools/voice/make_word_audio.py en            录所有还没有、或者不合格的英文
#   python -I tools/voice/make_word_audio.py zh            录所有中文
#   python -I tools/voice/make_word_audio.py en read p5-14 只重录这几个
#   python -I tools/voice/make_word_audio.py check         把每条录音转回文字，再量长度，不合格的列出来
# 怎么算合格：Whisper 听到的和该念的一致（同音词算对）；去掉头尾静音，单词至少 0.6 秒，词组平均每个词至少 0.45 秒。
# 声音按顺序试，前一个声音念不准才换下一个；都不准就停下来列出来。哪个词用了哪个声音记在 picks-word-en.json、picks-word-zh.json。
import json, os, re, shutil, subprocess, sys, tempfile, time
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice as V, ears as E

R, W = V.REPO, V.WORK
RATE_1, RATE_N = .6, .45           # 验收线
AIM_1, AIM_N = .68, .49            # 录的时候留一点余量
load = lambda p: json.load(open(os.path.join(R, p), encoding='utf-8'))
# 有两种读音、或者自带音标会念错的，写死音标（Piper 用 [[ ]] 包起来）
IPA = {'read': 'ɹˈiːd', 'live': 'lˈɪv', 'close': 'klˈəʊz', 'use': 'jˈuːz', 'taikonaut': 'tˈaɪkənˌɔːt'}
KOKORO_IPA = {'live': 'l ˈ ɪ v', 'close': 'k l ˈ Q z', 'use': 'j ˈ u ː z', 'read': 'ɹ ˈ i ː d', 'a': 'ə', 'taikonaut': 't ˈ I k ə n ˌ ɔ ː t'}
# 长的短语放慢还是赶，中间停一下（只影响声音）
PAUSE = {'give her seat to a woman on the bus': 'give her seat, to a woman, on the bus'}
# 词典会念错的多音字，换成同音字念（只影响声音，屏幕上的字不变）。识别程序写出来的字是对的，查不出这种错，要自己看
ZH_READ = [('努力地', '努力的'), ('一点一点地', '一点一点的'), ('尽情地', '尽情的'), ('踢得好', '踢的好'), ('跑得很', '跑的很'), ('待在', '呆在'),
           ('长的，长短的长', '常的，常短的常'), ('种很多', '众很多'), ('种某样', '众某样'), ('那只', '那之'), ('遛狗', '六狗'), ('在一月', '在衣月')]
def zh_tts(say):
    for a, b in ZH_READ: say = say.replace(a, b)
    # 「一」的变调：四声前念二声，别的前面念四声；第一、看一看不变
    def yi(m):
        n = zh_read(m.group(2)); return m.group(1) + ('移' if n[0][-1] == '4' else '意') + m.group(2)
    return re.sub(r'(^|[^第看])一(?!月|看)([一-鿿])', yi, say)
def zh_read(s):
    """F 声音实际会怎么念：查它的词典，从左到右挑最长的词。"""
    if 'lex' not in _v:
        if not os.path.exists(f'{V.BUILD}/lexicon-matcha.txt'): V.build('matcha')
        _v['lex'] = {a[0]: a[1:] for a in (l.split() for l in open(f'{V.BUILD}/lexicon-matcha.txt', encoding='utf-8')) if len(a) > 1}
    out, i, L = [], 0, _v['lex']
    while i < len(s):
        n = next((n for n in range(min(8, len(s) - i), 0, -1) if s[i:i + n] in L), 0); out += L[s[i:i + n]] if n else []; i += n or 1
    return out
# Whisper 写不出来的两个：taikonaut 它总写成 Tychonaut（读音一样，都是 /ˈtaɪkənɔːt/）；旻（mín）它不认识，连「民民」也听成「明明」
def alike(say, h):
    if 'taikonaut' in say.lower(): h = re.sub(r'(?i)tychonaut', 'taikonaut', h)
    if '旻' in say: h = re.sub('[明民]', '旻', h)
    return h

_v = {}
TMP = tempfile.mkdtemp(prefix='word-audio-')
def slug(w): return re.sub(r'[^a-z0-9]+', '-', w.lower()).strip('-')
def words():
    """340 个词：[(词, 英文文件编号, 英文念什么)]。课本单词和拓展词从 index.html 里取。"""
    js = subprocess.run(['node', os.path.join(R, 'tools/words.mjs')], capture_output=True, text=True, check=True).stdout
    return json.loads(js)

def en_items(): return [(f, x['w'], re.sub(r'\s*\.\.\.\s*', ', ', x['say']).strip(' ,')) for x in words() for f in x['en']]
def zh_items(): return [('w-' + slug(x['w']), x['w'], x['zh']) for x in words()]
def least(say, one=RATE_1, many=RATE_N): n = len(E.en_words(say)); return one if n == 1 else many * n

# ---- 英文声音 ----
def piper(name):
    if name not in _v:
        from piper_tts import PiperVoice
        d = f'{W}/vits-piper-en_GB-{name}'; _v[name] = PiperVoice.load(f'{d}/en_GB-{name}.onnx')
    return _v[name]
def say_piper(name, say, scale, noise):
    from piper_tts import SynthesisConfig
    t = re.sub(r"[A-Za-z']+", lambda m: f"[[ {IPA[m.group(0).lower()]} ]]" if m.group(0).lower() in IPA else m.group(0), say)
    v = piper(name)
    a = np.concatenate([c.audio_float_array for c in v.synthesize(t if t[-1] in '?!.' else t + '.', SynthesisConfig(length_scale=scale, noise_scale=noise, noise_w_scale=noise))])
    return a, v.config.sample_rate

def kokoro10():
    """Kokoro v1.0 的英音女声：emma 21、isabella 22、alice 20、lily 23。"""
    if 'k10' not in _v:
        import sherpa_onnx as M
        d = f'{W}/kokoro-multi-lang-v1_0'; os.makedirs(V.BUILD, exist_ok=True); x = f'{V.BUILD}/lexicon-word-gb.txt'
        open(x, 'w', encoding='utf-8').write(''.join(f'{w} {p}\n' for w, p in KOKORO_IPA.items()))
        c = M.OfflineTtsConfig(model=M.OfflineTtsModelConfig(kokoro=M.OfflineTtsKokoroModelConfig(model=d + '/model.onnx', voices=d + '/voices.bin', tokens=d + '/tokens.txt',
            data_dir=d + '/espeak-ng-data', dict_dir=d + '/dict', lexicon=f'{d}/lexicon-gb-en.txt,{x}'), num_threads=4))
        _v['k10'] = M.OfflineTts(c)
    return _v['k10']
def kokoro11(lex):
    """现有短语的声音（make_en_audio.py 那一套，拼音名字的读法也在里面）。"""
    if lex not in _v:
        import make_en_audio as M
        _v[lex] = M.engine(lex)
    return _v[lex]
def say_kokoro(tts, sid, say, speed):
    g = tts.generate(say, sid=sid, speed=speed); return np.asarray(g.samples, np.float32), g.sample_rate

def fit(make, say, start, slowest):
    """先按平常的快慢念一遍，量出多长，再算要放慢多少倍才够验收线。slowest：最多慢到几倍，再慢就走音了。"""
    a, sr = make(start); s = E.seconds(a, sr); aim = least(say, AIM_1, AIM_N)
    if s >= aim: return a, sr, start
    k = min(slowest, start * aim / max(s, .1))
    a, sr = make(k)
    return a, sr, k

PINYIN = re.compile(r'(?i)\b(minmin|chongyang|zhuyu|hongbao)')
# (名字, 怎么念, 起步, 最慢)。起步和最慢都是「时长倍数」
def tries():
    P = lambda n, noise: (lambda say: (lambda k: say_piper(n, say, k, noise)))
    K10 = lambda sid: (lambda say: (lambda k: say_kokoro(kokoro10(), sid, say, 1 / k)))
    K11 = lambda sid, lex: (lambda say: (lambda k: say_kokoro(kokoro11(lex), sid, say, 1 / k)))
    return [
        [('jenny', P('jenny_dioco-medium', .5), 1.3, 2.6), ('jenny', P('jenny_dioco-medium', .3), 1.5, 2.6), ('jenny', P('jenny_dioco-medium', .667), 1.4, 2.6)],
        [('cori', P('cori-high', .5), 1.2, 2.2), ('cori', P('cori-high', .3), 1.4, 2.2), ('cori', P('cori-high', .667), 1.3, 2.2)],
        [('emma', K10(21), 1.15, 1.8), ('isabella', K10(22), 1.15, 1.8), ('alice', K10(20), 1.15, 1.8), ('lily', K10(23), 1.15, 1.8)],
        [('jenny', P('jenny_dioco-medium', .8), 1.6, 3), ('cori', P('cori-high', .8), 1.5, 2.6), ('alba', P('alba-medium', .4), 1.4, 2.4)],
        [('jenny', lambda say: P('jenny_dioco-medium', .5)(PAUSE.get(say, say)), 1.6, 2.9), ('jenny', lambda say: P('jenny_dioco-medium', .3)(PAUSE.get(say, say)), 1.6, 2.9), ('cori', P('cori-high', .5), 1.5, 3)],
        [('af_sol', K11(1, 'us'), 1.18, 1.9), ('af_maple', K11(0, 'us'), 1.18, 1.9), ('bf_vale', K11(2, 'gb'), 1.18, 1.9)],
    ]

def make(items, rounds, ok, folder, picksf, lang):
    """items: [(文件编号, 词, 念什么)]。每一轮给还没过的词各念几遍，一起让 Whisper 听，过的里面挑它最有把握的。"""
    todo, picks = list(items), json.load(open(picksf, encoding='utf-8')) if os.path.exists(picksf) else {}
    best = {}
    for n, rnd in enumerate(rounds, 1):
        if not todo: break
        t = time.time(); L = []
        for f, w, say in todo:
            for name, mk, start, slowest in rnd(say) if callable(rnd) else rnd:
                try: a, sr, k = fit(mk(say), say, start, slowest) if lang == 'en' else mk(say)(start) + (start,)
                except Exception as e: print('  念不出来', name, say, e); continue
                if len(a) < sr * .1: continue
                L.append((f, name, round(k, 2), a, sr))
        H = E.hear([(a, sr) for *_, a, sr in L], lang)
        got = {}
        for (f, name, k, a, sr), (h, p) in zip(L, H): got.setdefault(f, []).append(dict(voice=name, slow=k, heard=h, sure=p, sec=E.seconds(a, sr), a=a, sr=sr))
        # 过的按把握排好。压成 m4a 以后再听一遍，成品也对才算过（2026-12-24：有 12 条压完就听岔了），不对就换下一条
        good = {f: sorted((x for x in got.get(f, []) if ok(say, x['heard'], x['sec'])), key=lambda x: -x['sure'])[:4] for f, w, say in todo}
        words, passed = {f: say for f, w, say in todo}, set()
        while (now := [f for f in good if f not in passed and good[f]]):
            for f in now: V.write_m4a(V.framed(good[f][0]['a'], good[f][0]['sr']), good[f][0]['sr'], os.path.join(TMP, f + '.m4a'))
            C = [E.load(os.path.join(TMP, f + '.m4a')) for f in now]
            for f, c, (h, p) in zip(now, C, E.hear(C, lang)):
                x = good[f].pop(0)
                if not ok(words[f], h, E.seconds(*c)): continue
                shutil.move(os.path.join(TMP, f + '.m4a'), os.path.join(folder, f + '.m4a')); passed.add(f)
                picks[f] = dict(say=words[f], voice=x['voice'], slow=x['slow'], sec=E.seconds(*c), heard=h, sure=p)
        left = []
        for f, w, say in todo:
            c = got.get(f, [])
            if f not in passed: left.append((f, w, say)); best.setdefault(f, []).extend({k: x[k] for k in ('voice', 'slow', 'sec', 'heard', 'sure')} for x in c)
        print(f'第 {n} 轮：{len(todo)} 个里过了 {len(todo) - len(left)} 个，用了 {time.time() - t:.0f} 秒', flush=True)
        num = lambda s: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', s)]
        json.dump(dict(sorted(picks.items(), key=lambda kv: num(kv[0]))), open(picksf, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
        todo = left
    for f, w, say in todo: print('没过', f, '|', say, '|', ' ; '.join(f"{x['voice']}{x['slow']}→{x['heard']} {x['sec']}s" for x in best.get(f, [])))
    return todo

ZH_OK = lambda say, h, s: s >= RATE_1 and E.zh_same(zh_tts(say), alike(say, h), zh_read(re.sub('[^一-鿿]', '', zh_tts(say))))
EN_OK = lambda say, h, s: s >= least(say) and (E.en_same(say, alike(say, h)) or bool(PINYIN.search(say)) and name_ok(say, h))
def name_ok(say, h):
    """拼音名字 Whisper 只能听个大概：名字以外的词都对，名字那里听到一个以上的词就算（名字本身用中文模型另外查）。"""
    a, b = E.en_words(say), E.en_words(h); i = next(i for i, x in enumerate(a) if PINYIN.match(x))
    tail = a[i + 1:]
    return b[:i] == a[:i] and len(b) > i + len(tail) and (not tail or b[-len(tail):] == tail)

def zh_tries():
    """中文只用 F 声音（和 audio-zh/ 别的一样）。念不清的换快慢、换句末标点再念：两个字的词单独念，尾音常常不一样。"""
    def F(end='。'):
        def mk(say):
            say = zh_tts(say)
            if 'mat' not in _v: _v['mat'] = V.build('matcha')
            def one(k):
                if end != '分开': return say_kokoro(_v['mat'], 0, say.rstrip('。，') + end, k)
                # 「掉落，跌落」这种两个词的，连着念会糊在一起：一个一个念，中间停 0.3 秒
                L = [say_kokoro(_v['mat'], 0, x + '，', k) for x in say.split('，')]; sr = L[0][1]; out = []
                for a, _ in L: b, e = E.spoken(a, sr); out += [a[int(max(0, b - .02) * sr):int((e + .05) * sr)], np.zeros(int(sr * .3), np.float32)]
                return np.concatenate(out[:-1]), sr
            return one
        return mk
    T = lambda *ks, ends=('。',): [('F', F(e), k) for k in ks for e in ends]
    return [T(.9), T(.8, 1.0, .85), T(.75, .7, .95), T(.6, .65, .75, .85, .95, ends=('。', '，', '')), T(.68, .78, .84, .88, .92, ends=('！', '？', '，', '。', '分开'))]

def check(only):
    bad = 0
    for lang, items, folder, ok in (('en', en_items(), 'audio-en', EN_OK), ('zh', zh_items(), 'audio-zh', ZH_OK)):
        if only and lang not in only: continue
        miss = [f for f, *_ in items if not os.path.exists(f'{R}/{folder}/{f}.m4a')]
        if miss: print(lang, '少了录音：', ' '.join(miss)); bad += len(miss)
        L = [x for x in items if x[0] not in miss]; C = [E.load(f'{R}/{folder}/{f}.m4a') for f, *_ in L]; n = 0
        for (f, w, say), c, (h, p) in zip(L, C, E.hear(C, lang)):
            s = E.seconds(*c)
            if not ok(say, h, s): n += 1; print(f'  {f} | {say} | 听到 {h} | {s} 秒')
        print(f'{lang}：{len(L)} 条，不合格 {n} 条', flush=True); bad += n
    return bad

if __name__ == '__main__':
    what, only = sys.argv[1], sys.argv[2:]
    if what == 'check': sys.exit(1 if check(only) else 0)
    items = en_items() if what == 'en' else zh_items()
    if only: items = [x for x in items if x[0] in only or x[1] in only]
    if what == 'en':
        if not only:   # 已经合格的不动
            have = [x for x in items if os.path.exists(f'{R}/audio-en/{x[0]}.m4a')]; C = [E.load(f'{R}/audio-en/{x[0]}.m4a') for x in have]
            fine = {x[0] for x, c, (h, p) in zip(have, C, E.hear(C)) if EN_OK(x[2], h, E.seconds(*c))}
            print(f'已经有 {len(have)} 条，其中 {len(fine)} 条合格，不动'); items = [x for x in items if x[0] not in fine]
        T = tries(); left = make([x for x in items if not PINYIN.search(x[2])], T, EN_OK, R + '/audio-en', R + '/tools/voice/picks-word-en.json', 'en')
        left += make([x for x in items if PINYIN.search(x[2])], [T[-1]], EN_OK, R + '/audio-en', R + '/tools/voice/picks-word-en.json', 'en')
    else: 
        fix = lambda r: [(n, f, s, 9) for n, f, s in r]
        left = make(items, [fix(r) for r in zh_tries()], ZH_OK, R + '/audio-zh', R + '/tools/voice/picks-word-zh.json', 'zh')
    sys.exit(1 if left else 0)
