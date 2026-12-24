# 开发用：给英语句子（data/english-3a-juzi.json）和首页的「本周一句」（data/weekly.json）生成朗读音频，放到 audio-en/<编号>.m4a
# （1-3 = Unit 1 第 3 句，1-f2 = Unit 1 范文第 2 句，week-2026-12-07 = 2026-12-07 那一周的一句）。
# 归纳纸上的短语（p5-14）2026-12-24 起改用 make_word_audio.py 录：这里录的太快。items() 里还留着它们，是因为补词典时要用到里面的词。
# 用 Kokoro v1.1 的英文女声离线生成。每句用几种语速读几遍，让语音识别程序听，挑听得最准的一遍；主声音读不准再换别的声音。
#   python -I tools/voice/make_en_audio.py                  全部
#   python -I tools/voice/make_en_audio.py 1-3 5-f2         只重做这几句
#   python -I tools/voice/make_en_audio.py week-2026-12-14  每周加了新的一句，只做这一句
#   python -I tools/voice/make_en_audio.py --out DIR 1-3    先放到别处试听，不动 audio-en/
#   python -I tools/voice/make_en_audio.py --eval           每种声音都读一遍全部句子，比比哪个最清楚（不写文件）
# 准备工作和语文的一样，见 README.md。
import difflib, json, os, re, sys
import numpy as np, sherpa_onnx
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from voice import REPO, KOKORO, BUILD, framed, write_m4a, recogniser

DATA = json.load(open(os.path.join(REPO, 'data/english-3a-juzi.json'), encoding='utf-8'))
WEEKLY = json.load(open(os.path.join(REPO, 'data/weekly.json'), encoding='utf-8'))
GUINA = json.load(open(os.path.join(REPO, 'data/english-3a-guina.json'), encoding='utf-8'))
PICKS = os.path.join(REPO, 'tools/voice/picks-en.json')
# 拼音词（人名、重阳、红包……）Kokoro 的英文词典里没有，会被直接跳过不读，或者照英文读错。这里按普通话的音写进去（老师上课也是这么读的）。
# 新加的照 lexicon-zh.txt 里那几个字的写法写（带声调），别用英文音标凑：2026-12-22 比过，中文写法识别程序能听出「重阳」「红包」，英文音标凑的一个都听不出
NAMES = {'xiaopu': 'ㄒ 要 2 ㄆ ㄨ 3', 'shenshen': 'ʂ ˈ ə n ʂ ə n', 'minmin': 'm ˈ ɪ n m ɪ n', 'yaoyao': 'j ˈ W j W',
         'xinxin': 'ɕ ˈ ɪ n ɕ ɪ n', 'tiangong': 't j ˈ ɛ n k ʊ ŋ', 'yonghua': '用 3 ㄏ 穵 2', 'xiaotian': 'ㄒ 要 3 ㄊ 言 1',
         'chongyang': 'ㄔ 中 2 阳 2', 'zhuyu': 'ㄓ ㄨ 1 ㄩ 2', 'hongbao': 'ㄏ 中 2 ㄅ ㄠ 1'}
# (名字, Kokoro 里的编号, 用哪本词典)。第一个是主声音。
# 用 --eval 比过：af_sol 识别最准（114 句平均 0.93）；英音 bf_vale 最低（0.88），句首的 I 前面常多出一个怪音（I like 听成 nine like）
VOICES = [('af_sol', 1, 'us'), ('af_maple', 0, 'us'), ('bf_vale', 2, 'gb')]
SPEEDS = [0.85, 0.95, 0.78]
GOOD = 0.95   # 识别出来的词和原句的相似度到这个数就不再多读了

def items():
    """和 js/juzi-core.js 的编号一样。"""
    for U in DATA['units']:
        for k, key in (('', 'sents'), ('f', 'essay')):
            for i, s in enumerate(U.get(key, [])):
                yield f"{U['u']}-{k}{i + 1}", s
    for w in WEEKLY['weeks']:
        yield 'week-' + w['from'], w
    # 归纳纸上的短语（单词页用；有道读不了长一点的短语）。和 index.html 的 PH_AUDIO 一样编号
    for U in GUINA['units']:
        for i, x in enumerate(U['phrases']):
            yield f"p{U['u']}-{i + 1}", dict({'en': x['w']}, **({'say': x['say']} if 'say' in x else {}))

def text(s): return s.get('say') or s['en']
def words(s): return re.sub(r"[^a-z0-9' ]", ' ', s.lower().replace('’', "'")).split()

def read_lex(lex):
    d = {}
    for line in open(f'{KOKORO}/lexicon-{lex}-en.txt', encoding='utf-8'):
        w, _, p = line.rstrip('\n').partition(' ')
        d.setdefault(w, p)
    return d

VOICELESS = set('ptkfθ')
def derive(w, lex):
    """词典里没有的 what's、classmates、strawberries：用 what、classmate、strawberry 的读音加上 s / z。"""
    plus = lambda p: p.replace('ˌ', 'ˈ', 1) if 'ˈ' not in p else p
    tail = lambda p: p + (' s' if p.split()[-1] in VOICELESS else ' z')
    if w.endswith("'s") and w[:-2] in lex: return tail(plus(lex[w[:-2]]))
    if w.endswith('ies') and w[:-3] + 'y' in lex: return plus(lex[w[:-3] + 'y']) + ' z'
    if w.endswith('s') and w[:-1] in lex: return tail(plus(lex[w[:-1]]))
    return None

def extra_lexicon(lex):
    """自己补的词：人名，加上词典里没有、但能从别的词推出读音的词。"""
    os.makedirs(BUILD, exist_ok=True)
    known = {l.split()[0] for l in open(KOKORO + '/tokens.txt', encoding='utf-8') if l.split()}
    have = read_lex(lex)
    out = dict(NAMES)
    for sid, s in items():
        # 带连字符的词（stone-cutter）整个查词典，查不到也会被跳过不读
        for w in re.findall(r"[a-z]+(?:-[a-z]+)+", text(s).lower()):
            assert w in have, f'{sid} 的「{w}」带连字符，词典里没有，会被跳过不读：给这句写 say，把它连起来写或拆开写'
        for w in words(text(s)):
            if w not in have and w not in out and not w.isdigit():
                p = derive(w, {**have, **out})   # minmin's 要从人名 minmin 推
                assert p, f'「{w}」词典里没有，也推不出读音：在 NAMES 里补上，或者给句子写 say'
                out[w] = p
    dst = os.path.join(BUILD, f'lexicon-en-extra-{lex}.txt')
    with open(dst, 'w', encoding='utf-8') as g:
        for w, p in out.items():
            bad = [t for t in p.split() if t not in known]
            assert not bad, f'Kokoro 不认识 {w} 里的 {bad}'
            g.write(f'{w} {p}\n')
    return dst, {w: p for w, p in out.items() if w not in NAMES}

def engine(lex):
    d = KOKORO
    # 自己补的词典放最后：同一个词后面的盖掉前面的。放前面时 hongbao 会被英文词典里的读法盖掉
    mc = sherpa_onnx.OfflineTtsModelConfig(kokoro=sherpa_onnx.OfflineTtsKokoroModelConfig(
        model=d + '/model.onnx', voices=d + '/voices.bin', tokens=d + '/tokens.txt', data_dir=d + '/espeak-ng-data', dict_dir=d + '/dict',
        lexicon=f'{d}/lexicon-{lex}-en.txt,{d}/lexicon-zh.txt,{extra_lexicon(lex)[0]}'), num_threads=4)
    cfg = sherpa_onnx.OfflineTtsConfig(model=mc)
    assert cfg.validate(), 'Kokoro 的模型文件不全，看 README.md 的「准备」'
    return sherpa_onnx.OfflineTts(cfg)

def heard(rec, a, sr):
    st = rec.create_stream(); st.accept_waveform(sr, a); rec.decode_stream(st)
    return st.result.text.strip()

# 识别程序是中文模型，英文只能听个大概：同音的写法（your / you're、mom / mum……）都算一样
SAME = {"o'clock": 'oclock', "you're": 'your', "we're": 'were', 'where': 'were', "they're": 'there', 'their': 'there', "it's": 'its', "i'm": 'im',
        'too': 'to', 'two': 'to', 'tea': 't', 'see': 'sea', 'okay': 'ok', 'mom': 'mum', 'mister': 'mr', "he's": 'his', 'eye': 'i'}
def canon(s): return [SAME.get(w, w) for w in words(s.replace('every day', 'everyday'))]
def score(s, got):
    """识别出来的词和要读的句子有多像（0–1）。人名识别程序本来就听不出，不算在里面。"""
    a = [w for w in canon(text(s)) if w not in NAMES and w.removesuffix("'s") not in NAMES]   # minmin's 也不算
    return round(difflib.SequenceMatcher(None, a, canon(got)).ratio(), 3)

def main(argv):
    out_dir, only, evaluate = os.path.join(REPO, 'audio-en'), [], False
    it = iter(argv)
    for a in it:
        if a == '--out': out_dir = next(it)
        elif a == '--eval': evaluate = True
        else: only.append(a)
    todo = [(sid, s) for sid, s in items() if (sid in only if only else True) and sid[0] != 'p']
    miss = [x for x in only if x not in {sid for sid, _ in items()} or x[0] == 'p']   # 短语用 make_word_audio.py
    assert not miss, f'没有这几句：{miss}'
    for lex in sorted({v[2] for v in VOICES}): print(f'自己补的读音（{lex}）：', extra_lexicon(lex)[1])
    rec = recogniser()
    engines = {}
    def eng(lex):
        # 不能写 engines.setdefault(lex, engine(lex))：那样每读一句都把模型重新加载一遍
        if lex not in engines: engines[lex] = engine(lex)
        return engines[lex]

    if evaluate:
        for name, sid_v, lex in VOICES:
            sc = []
            for sid, s in todo:
                g = eng(lex).generate(text(s), sid=sid_v, speed=SPEEDS[0])
                got = heard(rec, np.asarray(g.samples, np.float32), g.sample_rate)
                sc.append(score(s, got))
                if sc[-1] < GOOD: print(f'  {name} {sid} {sc[-1]}  {s["en"]}  →  {got}')
            print(f'{name}: 平均 {sum(sc) / len(sc):.3f}，读准 {sum(x >= GOOD for x in sc)}/{len(sc)}')
        return

    os.makedirs(out_dir, exist_ok=True)
    picks = json.load(open(PICKS, encoding='utf-8')) if os.path.exists(PICKS) else {}
    flagged = []
    for sid, s in todo:
        best = None
        for name, sid_v, lex in VOICES:
            for sp in SPEEDS:
                g = eng(lex).generate(text(s), sid=sid_v, speed=sp)
                a = np.asarray(g.samples, np.float32)
                got = heard(rec, a, g.sample_rate)
                sc = score(s, got)
                if not best or sc > best['score']: best = dict(voice=name, speed=sp, score=sc, heard=got, a=a, sr=g.sample_rate)
                if sc >= GOOD: break
            if best['score'] >= GOOD: break
        write_m4a(framed(best['a'], best['sr']), best['sr'], os.path.join(out_dir, sid + '.m4a'))
        mark = '✓' if best['score'] >= GOOD else '？'
        print(f"{mark} {sid} {best['voice']} {best['speed']} {best['score']}  {s['en']}  →  {best['heard']}")
        if best['score'] < GOOD: flagged.append(sid)
        if os.path.abspath(out_dir) == os.path.join(REPO, 'audio-en'):
            picks[sid] = {k: best[k] for k in ('voice', 'speed', 'score', 'heard')}
    if os.path.abspath(out_dir) == os.path.join(REPO, 'audio-en'):
        with open(PICKS, 'w', encoding='utf-8') as f: json.dump(dict(sorted(picks.items(), key=lambda kv: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', kv[0])])), f, ensure_ascii=False, indent=1)
    if flagged: print('识别程序没完全听准、要人听一下的：', ' '.join(flagged))

if __name__ == '__main__':
    main(sys.argv[1:])
