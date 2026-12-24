# 开发用：给单词录音当「耳朵」。Whisper（mlx-whisper，large-v3-turbo）把录音转回文字，跟该念的比；再量去掉头尾静音以后有多长。
# 同音词算对：两边都换成英音音标（espeak en-gb）再比，flour / flower、sea / C、tea / T 都一样；中文换成拼音比。
import os, re, subprocess, tempfile
import numpy as np, soundfile as sf
import mlx.core as mx
from mlx_whisper.load_models import load_model
from mlx_whisper.audio import log_mel_spectrogram, pad_or_trim, N_SAMPLES
from mlx_whisper.decoding import decode, DecodingOptions
from huggingface_hub import snapshot_download
from piper_tts.phonemize_espeak import EspeakPhonemizer
from pypinyin import pinyin, Style

MODEL = 'mlx-community/whisper-large-v3-turbo'
_c = {}
def _model():
    if 'm' not in _c: _c['m'] = load_model(snapshot_download(MODEL, allow_patterns=['config.json', 'weights.safetensors']), mx.float16)
    return _c['m']

def _16k(a, sr):
    n = int(len(a) * 16000 / sr)
    if sr > 16000:   # 先去掉 8k 以上的，免得混叠
        k = int(sr / 16000 * 8) | 1; t = np.arange(k) - k // 2; h = np.sinc(t * 15000 / sr) * np.hanning(k); a = np.convolve(a, h / h.sum(), 'same')
    return np.interp(np.arange(n) * sr / 16000, np.arange(len(a)), a).astype(np.float32)

def hear(clips, lang='en', batch=20):
    """[(声音, 采样率)] → [(听到的文字, 平均把握)]。前面垫半秒静音，念多久就最多写多少个字，不让它乱编。"""
    m = _model(); out = []
    order = sorted(range(len(clips)), key=lambda i: len(clips[i][0]) / clips[i][1])   # 长短差不多的放一批
    res = {}
    for i in range(0, len(order), batch):
        ix = order[i:i + batch]; mel = []
        for j in ix:
            a, sr = clips[j]; a = _16k(np.asarray(a, np.float32), sr); a = a / max(1e-6, float(np.abs(a).max())) * .9
            mel.append(log_mel_spectrogram(pad_or_trim(mx.array(np.concatenate([np.zeros(8000, np.float32), a, np.zeros(4000, np.float32)])), N_SAMPLES), n_mels=m.dims.n_mels))
        longest = max(len(clips[j][0]) / clips[j][1] for j in ix)
        opt = DecodingOptions(language=lang, without_timestamps=True, temperature=0.0, sample_len=int(10 + longest * 6), prompt='以下是普通话。' if lang == 'zh' else None)
        for j, r in zip(ix, decode(m, mx.stack(mel).astype(mx.float16), opt)): res[j] = (r.text.strip(), round(float(r.avg_logprob), 2))
    return [res[i] for i in range(len(clips))]

def spoken(a, sr):
    """去掉头尾静音：最响那 10 毫秒的 2%（-34 dB）以下算静音。返回 (开头, 结尾) 秒。"""
    a = np.asarray(a, np.float32); n = max(1, int(sr * .01))
    f = np.array([np.sqrt((a[i:i + n] ** 2).mean()) for i in range(0, max(1, len(a) - n), n)]); k = np.where(f > f.max() * .02)[0]
    return k[0] * .01, (k[-1] + 1) * .01
def seconds(a, sr): b, e = spoken(a, sr); return round(e - b, 2)

NUM = {'1': 'one', '2': 'two', '3': 'three', '4': 'four', '9': 'nine'}
def en_words(s):
    s = s.lower().replace('’', "'").replace('&', ' and ')
    s = re.sub(r'\bno\. ?(?=\d)', 'number ', s); s = re.sub(r'(\d):00', r'\1', s)
    s = re.sub(r'\bmr\b\.?', 'mister', s); s = re.sub(r"(?<=\d)(?=o)", ' ', s)
    s = re.sub(r"[^a-z0-9' ]", ' ', s)
    return [NUM.get(w, w).strip("'") for w in s.split() if w.strip("'")]
_US = {'mom': 'mum', "mom's": "mum's", 'color': 'colour', 'favorite': 'favourite', 'okay': 'ok'}
def ipa(s):
    p = _c.setdefault('p', EspeakPhonemizer())
    t = ' '.join(_US.get(w, w) for w in en_words(s))
    x = ''.join(''.join(q) for q in p.phonemize('en-gb-x-rp', t)) if t else ''
    for long, one in (('iː', 'I'), ('uː', 'U'), ('ɔː', 'O'), ('ɑː', 'A'), ('ɜː', '3')): x = x.replace(long, one)   # 长音短音不能混：live 不是 leave
    x = re.sub(r"[ˈˌː .,!?'\-‿]", '', x)
    for k, v in (('ɹ', 'r'), ('ᵻ', 'ɪ'), ('i', 'ɪ'), ('ɐ', 'ə'), ('ɛ', 'e'), ('ʊə', 'O')): x = x.replace(k, v)
    return x
def en_same(want, got): return ''.join(en_words(want)) == ''.join(en_words(got)) or (bool(got) and ipa(want) == ipa(got))

def zh_same(want, got, read=None):
    """每个字的读音（带声调，轻声随便）对得上就算；字数要一样。read：这句每个字应该怎么念，给了就按它比，
    不给就是多音字的哪个音都算。要给：「努力地」念成 nǔ lì dì，听到「努力帝」，不给就查不出来。"""
    a, b = (re.sub(r'[^一-鿿]', '', re.sub(r'\d', lambda m: '零一二三四五六七八九'[int(m.group(0))], s)) for s in (want, got))
    if len(a) != len(b) or not a: return False
    P = lambda s: [{x + ('' if x[-1].isdigit() else '5') for x in q} for q in (pinyin(c, style=Style.TONE3, heteronym=True, neutral_tone_with_five=True)[0] for c in s)]   # 一个字一个字查：连着查会按词只给一个音
    pa, pb = [{x + ('' if x[-1].isdigit() else '5')} for x in read] if read else P(a), P(b)
    assert len(pa) == len(a), (want, read)
    for i, (x, y) in enumerate(zip(pa, pb)):
        same = {(p[-1], q[-1]) for p in x for q in y if p[:-1].replace('v', 'ü') == q[:-1].replace('v', 'ü')}   # 音节一样的，比声调
        if any(p == q or '5' in (p, q) for p, q in same) or (same and b[i] in '一不'): continue
        # 两个三声连着，前一个念二声
        if i + 1 < len(pa) and any(p[-1] == '3' for p in pa[i + 1]) and same & {('2', '3'), ('3', '2')}: continue
        return False
    return True

def load(path):
    """m4a → (声音, 采样率)"""
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav'); subprocess.run(['afconvert', '-f', 'WAVE', '-d', 'LEI16', path, w], check=True, stderr=subprocess.DEVNULL)
        a, sr = sf.read(w, dtype='float32')
    return (a if a.ndim == 1 else a.mean(1)), sr
