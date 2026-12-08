# 开发用（Mac）：给语文词语表生成朗读音频，放到 audio/ 下面。说明见 README.md。
#   python3 -I tools/voice/make_audio.py              全部词
#   python3 -I tools/voice/make_audio.py 招引 尽头      只重做这几个
#   python3 -I tools/voice/make_audio.py --out /tmp/x 山坡   放到别的文件夹（试听用，不动 audio/）
#
# 每个词：
#   1. F 声音（标贝女声）读几遍：语速不同、标点不同；语音识别程序听每一遍，留听得最准的。
#   2. F 怎么读都不对（识别成别的音），换 ZipVoice 照着 F 的嗓音读；还不对再换 Kokoro 女声。
#   3. 用了哪一遍、识别程序听成什么，记在 tools/voice/picks.json。还是不对的会在最后列出来，要人听一下。
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import soundfile as sf
import voice as V

args = sys.argv[1:]
out = os.path.join(V.REPO, 'audio')
if '--out' in args:
    i = args.index('--out'); out = os.path.abspath(args[i + 1]); del args[i:i + 2]
words = args or list(V.PY)
missing = [w for w in words if w not in V.PY]
if missing: sys.exit('词语表里没有：' + ' '.join(missing))
os.makedirs(out, exist_ok=True)

PICKS = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'picks.json')
picks = json.load(open(PICKS, encoding='utf-8')) if os.path.exists(PICKS) else {}

rec = V.recogniser()
voices = {}
def tts(name):
    if name not in voices: voices[name] = V.build(name)
    return voices[name]

def prompt():
    """ZipVoice 要照着读的那句话：让 F 自己先读一遍。"""
    if 'prompt' not in voices:
        g = tts('matcha').generate(V.PROMPT, sid=0, speed=0.95)
        a = g.samples; peak = max(abs(x) for x in a) or 1
        voices['prompt'] = ([x / peak * 0.8 for x in a], g.sample_rate)
    return voices['prompt']

def tries(w):
    """按顺序试，前面的够好就不往后试了。每项：(声音, 要读的字, 语速)"""
    basic = [('F', w + '。', s) for s in (1.0, 0.92, 1.08)]
    more = [('F', t, s) for t in (w, w + '！', w + '，', '“' + w + '”') for s in (1.0, 0.95, 0.9, 1.05, 1.1)]
    other = [('ZipVoice', t, 1.0) for t in (w + '。', w + '。', w)] + [('Kokoro', t, 0.9) for t in (w + '。', w)]
    return [basic, more, other]

def say(name, text, speed):
    if name == 'F': return tts('matcha').generate(text, sid=0, speed=speed)
    if name == 'Kokoro': return tts('kokoro').generate(text, sid=11, speed=speed)   # 11 = zf_017，100 个声音里识别最准的女声
    p, sr = prompt()
    return tts('zipvoice').generate(text, V.PROMPT, p, sr, speed=speed, num_steps=8)

todo = []
for n, w in enumerate(words, 1):
    best = None
    for stage, group in enumerate(tries(w)):
        for name, text, speed in group:
            g = say(name, text, speed)
            a = V.framed(g.samples, g.sample_rate); h = V.heard(rec, a, g.sample_rate); s = V.score(w, h)
            if best is None or s > best[0]: best = (s, name, text, speed, h, a, g.sample_rate)
            if s == 3: break
        if best[0] == 3 or (stage == 1 and best[0] >= 2): break      # F 读准了就不换声音
    s, name, text, speed, h, a, sr = best
    V.write_m4a(a, sr, os.path.join(out, V.audio_file(w)))
    picks[w] = {'voice': name, 'text': text, 'speed': speed, 'heard': h, 'score': s}
    if s < 2: todo.append(f'{w}（听成「{h or "没听出"}」）')
    print(f'{n}/{len(words)} {w} → {name} 听成「{h}」 {"✓" if s >= 2 else "要人听"}', flush=True)

if out == os.path.join(V.REPO, 'audio'):
    json.dump(dict(sorted(picks.items(), key=lambda kv: list(V.PY).index(kv[0]) if kv[0] in V.PY else 1e9)),
              open(PICKS, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
print('做好了', len(words), '个。' + ('这些识别程序没听准，请人听一下：' + '、'.join(todo) if todo else '识别程序都听准了。'))
