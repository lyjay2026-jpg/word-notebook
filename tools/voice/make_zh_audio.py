# 开发用：给英语句子的中文意思（data/english-3a-juzi.json 的 zh）生成朗读，放到 audio-zh/<编号>.m4a。
# 「听中文」出题时读这个：孩子听中文意思，写出英文句子。
#   python -I tools/voice/make_zh_audio.py              全部
#   python -I tools/voice/make_zh_audio.py 8-1 8-f2     只重做这几句
#   python -I tools/voice/make_zh_audio.py --out DIR 1-1   先放到别处试听，不动 audio-zh/
# 用 F 声音（标贝女声，和语文听写一样）读；句子里的英文名字按 zhNames 换成字来读。
# 还剩英文字母的（「看图 A」），F 读不了，换 Kokoro 的中文女声。语音识别程序听每一遍，留听得最准的。
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import voice as V
from pypinyin import pinyin, Style

DATA = json.load(open(os.path.join(V.REPO, 'data/english-3a-juzi.json'), encoding='utf-8'))
PICKS = os.path.join(V.REPO, 'tools/voice/picks-zh.json')
GOOD = 0.9   # 识别出来的字音和要读的句子有这么像，就不再多读了

def items():
    """和 js/juzi-core.js 的编号一样。"""
    for U in DATA['units']:
        for k, key in (('', 'sents'), ('f', 'essay')):
            for i, s in enumerate(U.get(key, [])):
                yield f"{U['u']}-{k}{i + 1}", s

NAMES_ZH = list(DATA.get('zhNames', {}).values())

def text(s):
    """要读的中文：英文名字换成字；汉字和英文字母中间的空格去掉（「看图 A」带空格时 A 读得更怪）。"""
    t = s['zh']
    for en, zh in DATA.get('zhNames', {}).items():
        t = re.sub(r'\s*\b' + en + r'\b\s*', zh, t)
    return re.sub(r'(?<=[一-鿿])\s+(?=[A-Za-z])|(?<=[A-Za-z])\s+(?=[一-鿿，。！？])', '', t)

def hanzi(t): return re.sub(r'[^一-鿿]', '', t)
def sounds(t):
    """每个字和它所有可能的读音（不带声调）：同音字算一样；多音字（长 cháng / zhǎng）哪个音对上都算。"""
    hz = hanzi(t)
    return [(c, set(r)) for c, r in zip(hz, pinyin(hz, style=Style.NORMAL, heteronym=True))]

def matched(a, b):
    """a 里哪些字在 b 里按顺序对上了（最长公共子序列）。"""
    same = lambda x, y: x[0] == y[0] or bool(x[1] & y[1])
    n, m = len(a), len(b)
    dp = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            dp[i][j] = dp[i + 1][j + 1] + 1 if same(a[i], b[j]) else max(dp[i + 1][j], dp[i][j + 1])
    hit, i, j = set(), 0, 0
    while i < n and j < m:
        if same(a[i], b[j]): hit.add(i); i += 1; j += 1
        elif dp[i + 1][j] >= dp[i][j + 1]: i += 1
        else: j += 1
    return hit

def score(t, got):
    """要读的字有多少被听出来了（0–1），多听出来的字扣一点。名字识别程序听不准（敏敏常听成明明），不算在里面。"""
    a, b, hz = sounds(t), sounds(got), hanzi(t)
    name = [False] * len(hz)
    for nm in NAMES_ZH:
        for m in re.finditer(nm, hz): name[m.start():m.end()] = [True] * len(nm)
    keep = [i for i in range(len(a)) if not name[i]]
    if not keep: return 1.0
    hit = matched(a, b)
    extra = max(0, len(b) - len(a) - 1)
    return round(max(0.0, sum(i in hit for i in keep) / len(keep) - 0.1 * extra), 3)

def main(argv):
    out_dir, only = os.path.join(V.REPO, 'audio-zh'), []
    it = iter(argv)
    for a in it:
        if a == '--out': out_dir = os.path.abspath(next(it))
        else: only.append(a)
    todo = [(sid, s) for sid, s in items() if not only or sid in only]
    miss = [x for x in only if x not in {sid for sid, _ in items()}]
    assert not miss, f'没有这几句：{miss}'
    os.makedirs(out_dir, exist_ok=True)
    rec = V.recogniser()
    engines = {}
    def eng(name):
        # 不能写 engines.setdefault(name, V.build(name))：那样每读一句都把模型重新加载一遍（几秒到一分钟）
        if name not in engines: engines[name] = V.build(name)
        return engines[name]
    picks = json.load(open(PICKS, encoding='utf-8')) if os.path.exists(PICKS) else {}
    flagged, ears = [], []
    for n, (sid, s) in enumerate(todo, 1):
        t = text(s)
        latin = bool(re.search(r'[A-Za-z]', t))
        tries = ([] if latin else [('F', 0.9), ('F', 1.0), ('F', 0.85)]) + [('Kokoro', 0.9), ('Kokoro', 1.0)]
        best = None
        for name, sp in tries:
            g = eng('matcha').generate(t, sid=0, speed=sp) if name == 'F' else eng('kokoro').generate(t, sid=11, speed=sp)
            a = V.framed(g.samples, g.sample_rate)
            got = V.heard(rec, a, g.sample_rate)
            sc = score(t, got)
            if not best or sc > best['score']: best = dict(voice=name, speed=sp, text=t, heard=got, score=sc, a=a, sr=g.sample_rate)
            if sc >= GOOD: break
        V.write_m4a(best['a'], best['sr'], os.path.join(out_dir, sid + '.m4a'))
        ok = best['score'] >= GOOD
        if not ok: flagged.append(sid)
        elif re.search(r'[A-Za-z]', t) or any(nm in t for nm in NAMES_ZH): ears.append(sid)   # 名字、字母识别程序听不准，要人听
        print(f"{n}/{len(todo)} {'✓' if ok else '？'} {sid} {best['voice']} {best['speed']} {best['score']}  {t}  →  {best['heard']}", flush=True)
        if os.path.abspath(out_dir) == os.path.join(V.REPO, 'audio-zh'):
            picks[sid] = {k: best[k] for k in ('voice', 'speed', 'text', 'heard', 'score')}
    if os.path.abspath(out_dir) == os.path.join(V.REPO, 'audio-zh'):
        key = lambda kv: [int(x) if x.isdigit() else x for x in re.split(r'(\d+)', kv[0])]
        with open(PICKS, 'w', encoding='utf-8') as f: json.dump(dict(sorted(picks.items(), key=key)), f, ensure_ascii=False, indent=1)
    print('识别程序没完全听准、要人听一下的：' + ' '.join(flagged) if flagged else '识别程序都听准了。')
    if ears: print('有名字或字母、识别程序听不准、要人听一下的：' + ' '.join(ears))

if __name__ == '__main__':
    main(sys.argv[1:])
