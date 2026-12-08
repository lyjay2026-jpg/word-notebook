# 开发用：用开源语音模型（sherpa-onnx 离线运行）给语文词语表生成朗读音频。怎么准备、怎么跑见 README.md。
# 要点：模型自带的词典有读错的（「要好」读成 yāo），所以把词语表里每个词的课本拼音写进模型词典再读。
import json, os, re, shutil, subprocess
from collections import Counter, defaultdict
import numpy as np, soundfile as sf, sherpa_onnx
from pypinyin import pinyin, Style

REPO = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
WORK = os.path.expanduser(os.environ.get('VOICE_WORK', '~/.cache/word-notebook-voice'))   # 模型放这里（1 GB 多，不进仓库）
BUILD = os.path.join(WORK, 'build')
DATA = json.load(open(os.path.join(REPO, 'data/yuwen-g3-shang-ciyu.json'), encoding='utf-8'))
PY = {w: py for l in DATA['lessons'] for w, py in l['words']}
# ZipVoice 照着这句话的声音读（这句话由 F 声音自己先读一遍）
PROMPT = '同学们，现在开始听写。请认真听，把词语工整地写在本子上。'

MATCHA = os.path.join(WORK, 'matcha-icefall-zh-baker')
KOKORO = os.path.join(WORK, 'kokoro-multi-lang-v1_1')
ZIPVOICE = os.path.join(WORK, 'sherpa-onnx-zipvoice-distill-fp32-zh-en-emilia')
ASR = os.path.join(WORK, 'sherpa-onnx-paraformer-zh-small-2024-03-09')

def audio_file(w):
    """和 js/yuwen-core.js 的 audioFile 一样：「山坡」→ 5c71-5761.m4a"""
    return '-'.join('%x' % ord(c) for c in w) + '.m4a'

MARK = {'ā': 'a1', 'á': 'a2', 'ǎ': 'a3', 'à': 'a4', 'ē': 'e1', 'é': 'e2', 'ě': 'e3', 'è': 'e4', 'ī': 'i1', 'í': 'i2', 'ǐ': 'i3', 'ì': 'i4',
        'ō': 'o1', 'ó': 'o2', 'ǒ': 'o3', 'ò': 'o4', 'ū': 'u1', 'ú': 'u2', 'ǔ': 'u3', 'ù': 'u4', 'ǖ': 'v1', 'ǘ': 'v2', 'ǚ': 'v3', 'ǜ': 'v4', 'ü': 'v0'}
def syllables(py):
    """'gǔ lǎo' → [('gu', 2), ('lao', 3)]：课本拼音，加上嘴里要变的三声变调（两个三声连着，前一个读二声）。0 = 轻声。"""
    out = []
    for s in py.split():
        base, tone = '', 0
        for ch in s:
            if ch in MARK: base += MARK[ch][0]; tone = int(MARK[ch][1]) or tone
            else: base += ch
        out.append([base, tone])
    for i in range(len(out) - 1):
        if out[i][1] == 3 and out[i + 1][1] == 3: out[i][1] = 2
    return [tuple(x) for x in out]

def read_lex(path):
    d = {}
    for line in open(path, encoding='utf-8'):
        p = line.split()
        if p and p[0] not in d: d[p[0]] = p[1:]
    return d

_cache = {}
def _matcha_lex(): return _cache.setdefault('ml', read_lex(MATCHA + '/lexicon.txt'))

def _learn(lex_path, group):
    """从两个词典都有的词里，学出「拼音音节 → 这个模型自己的发音符号」。"""
    mat = _matcha_lex(); votes = defaultdict(Counter)
    for w, toks in read_lex(lex_path).items():
        if w in mat:
            for sym, syl in group(toks, mat[w]):
                m = re.fullmatch(r'([a-z]+)(\d?)', syl)
                if m: votes[m.group(1)][sym] += 1
    return {b: c.most_common(1)[0][0] for b, c in votes.items()}

def _kokoro_groups(toks, syls):
    groups, cur = [], []
    for t in toks:
        if t in '12345': groups.append((tuple(cur), int(t))); cur = []
        else: cur.append(t)
    if cur or len(groups) != len(syls): return []
    return [(sym, syl) for (sym, tone), syl in zip(groups, syls) if int(re.sub(r'\D', '', syl) or 5) == tone]

def _zipvoice_groups(toks, syls):
    groups, ini = [], ''
    for t in toks:
        if t.endswith('0'): ini = t
        elif t[-1] in '12345': groups.append((ini, t[:-1])); ini = ''
    return list(zip(groups, syls)) if len(groups) == len(syls) else []

def entry(engine, w):
    """词 w 在这个模型词典里该怎么写。"""
    syl = syllables(PY[w])
    if engine == 'matcha':
        # 这个模型训练时几乎没见过不带声调的轻声音节（它自己的词典把「尾巴」写成 wei3 ba1），
        # 直接写轻声会读成怪音（「答应」像「大印」）。所以轻声音节用它学过的写法：这个词在它词典里的写法，
        # 没有就用这个字平常的声调。不是轻声的音节都按课本。
        lex = _matcha_lex(); own = lex.get(w, [])
        same = len(own) == len(syl) and all(re.sub(r'\d', '', o) == b for o, (b, t) in zip(own, syl))
        out = []
        for k, (b, t) in enumerate(syl):
            if t: out.append(f'{b}{t}')
            elif same: out.append(own[k])
            else:
                ch = lex.get(w[k], [])
                out.append(ch[0] if len(ch) == 1 and re.sub(r'\d', '', ch[0]) == b else b)
        return ' '.join(out)
    if engine == 'kokoro':
        tab = _cache.setdefault('k', _learn(KOKORO + '/lexicon-zh.txt', _kokoro_groups))
        return ' '.join(' '.join(tab[b]) + ' ' + str(t or 5) for b, t in syl)
    if engine == 'zipvoice':
        tab = _cache.setdefault('z', _learn(ZIPVOICE + '/lexicon.txt', _zipvoice_groups))
        return ' '.join(((tab[b][0] + ' ') if tab[b][0] else '') + tab[b][1] + str(t or 5) for b, t in syl)
    raise ValueError(engine)

def _our_files(engine, lex, tokens, dict_dir=None):
    """模型词典的副本：词语表里的每个词都改成课本读音；分词词典里也加上这些词，免得被拆开读。"""
    os.makedirs(BUILD, exist_ok=True)
    ours = {w: entry(engine, w) for w in PY}
    known = {l.split()[0] for l in open(tokens, encoding='utf-8') if l.split()}
    for w, e in ours.items():
        bad = [t for t in e.split() if t not in known and not t.isdigit()]
        assert not bad, f'{engine} 不认识「{w}」里的 {bad}'
    dst = os.path.join(BUILD, f'lexicon-{engine}.txt')
    with open(lex, encoding='utf-8') as f, open(dst, 'w', encoding='utf-8') as g:
        for line in f:
            if line.split(' ', 1)[0] not in ours: g.write(line)
        for w, e in ours.items(): g.write(f'{w} {e}\n')
    if not dict_dir: return dst, ''
    dd = os.path.join(BUILD, f'dict-{engine}')
    shutil.rmtree(dd, ignore_errors=True); shutil.copytree(dict_dir, dd)
    with open(os.path.join(dd, 'user.dict.utf8'), 'a', encoding='utf-8') as g:
        for w in ours: g.write(f'{w} 10000 n\n')
    return dst, dd

def build(engine):
    M = sherpa_onnx
    if engine == 'matcha':
        d = MATCHA; lex, dd = _our_files('matcha', d + '/lexicon.txt', d + '/tokens.txt', d + '/dict')
        mc = M.OfflineTtsModelConfig(matcha=M.OfflineTtsMatchaModelConfig(acoustic_model=d + '/model-steps-3.onnx',
            vocoder=WORK + '/vocos-22khz-univ.onnx', lexicon=lex, tokens=d + '/tokens.txt', dict_dir=dd), num_threads=4)
        cfg = M.OfflineTtsConfig(model=mc, rule_fsts=f'{d}/phone.fst,{d}/date.fst,{d}/number.fst')
    elif engine == 'kokoro':
        d = KOKORO; lex, dd = _our_files('kokoro', d + '/lexicon-zh.txt', d + '/tokens.txt', d + '/dict')
        mc = M.OfflineTtsModelConfig(kokoro=M.OfflineTtsKokoroModelConfig(model=d + '/model.onnx', voices=d + '/voices.bin',
            tokens=d + '/tokens.txt', data_dir=d + '/espeak-ng-data', dict_dir=dd, lexicon=d + '/lexicon-us-en.txt,' + lex), num_threads=4)
        cfg = M.OfflineTtsConfig(model=mc, rule_fsts=f'{d}/phone-zh.fst,{d}/date-zh.fst,{d}/number-zh.fst')
    elif engine == 'zipvoice':
        d = ZIPVOICE; lex, _ = _our_files('zipvoice', d + '/lexicon.txt', d + '/tokens.txt')
        mc = M.OfflineTtsModelConfig(zipvoice=M.OfflineTtsZipvoiceModelConfig(tokens=d + '/tokens.txt', encoder=d + '/encoder.onnx',
            decoder=d + '/decoder.onnx', vocoder=WORK + '/vocos_24khz.onnx', data_dir=d + '/espeak-ng-data', lexicon=lex), num_threads=4)
        cfg = M.OfflineTtsConfig(model=mc)
    else: raise ValueError(engine)
    assert cfg.validate(), f'{engine} 的模型文件不全，看 README.md 的「准备」'
    return M.OfflineTts(cfg)

def framed(samples, sr):
    """前面留 0.4 秒空白（蓝牙耳机刚出声时会吞掉开头），后面留一点；每个音频音量调成一样。"""
    a = np.concatenate([np.zeros(int(sr * .4), np.float32), np.asarray(samples, np.float32), np.zeros(int(sr * .15), np.float32)])
    return a / max(1e-6, float(np.abs(a).max())) * 0.9

def write_m4a(a, sr, dst):
    wav = dst[:-4] + '.wav'; sf.write(wav, a, sr)
    subprocess.run(['afconvert', '-f', 'm4af', '-d', 'aac', '-b', '48000', wav, dst], check=True)   # afconvert 是 Mac 自带的
    os.remove(wav)

def recogniser():
    return sherpa_onnx.OfflineRecognizer.from_paraformer(paraformer=ASR + '/model.int8.onnx', tokens=ASR + '/tokens.txt', num_threads=4)

def heard(rec, a, sr):
    """语音识别程序听到的字（只留汉字）。"""
    s = rec.create_stream(); s.accept_waveform(sr, a); rec.decode_stream(s)
    return re.sub(r'[^一-鿿]', '', s.result.text)

def _py(s): return [x[0] for x in pinyin(s, style=Style.TONE3, neutral_tone_with_five=True)]
def score(word, got):
    """3 = 听出来就是这个词；2 = 音和声调都一样（同音字，轻声算对上）；1 = 音一样声调不对；0 = 不对。"""
    if got == word: return 3
    a, b = _py(word), _py(got)
    if len(a) != len(b): return 0
    if all(x == y or ('5' in (x[-1], y[-1]) and x[:-1] == y[:-1]) for x, y in zip(a, b)): return 2
    if all(x.rstrip('12345') == y.rstrip('12345') for x, y in zip(a, b)): return 1
    return 0
