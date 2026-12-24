# 语文听写的朗读音频

`audio/` 里每个词一个音频，文件名是字的编码（`5c71-5761.m4a` 是「山坡」）。**现在用的是腾讯云「智兰」（501001）按课本拼音生成的，做法见下面「腾讯云」一节。** `audio-override/` 里有真人录音的词优先放真人录音。

下面「用了哪些声音」到「生成」是 2026-12-15 以前的做法（开源模型在 Mac 上离线生成），留着备查。

## 用了哪些声音（以前）

| 声音 | 模型 | 用在 | 许可 |
| --- | --- | --- | --- |
| F 标贝女声（主要） | [Matcha-TTS 标贝](https://k2-fsa.github.io/sherpa/onnx/tts/pretrained_models/matcha.html)（matcha-icefall-zh-baker）+ vocos 声码器 | 大部分词 | 训练数据是标贝科技开放的 1 万句女声录音，**限非商业使用** |
| ZipVoice | [k2-fsa/ZipVoice](https://github.com/k2-fsa/ZipVoice)（distill 版），照着 F 的嗓音读 | F 读不准的少数词 | 代码 Apache-2.0；训练数据 Emilia 是 CC BY-NC 4.0，按**非商业**使用 |
| Kokoro 女声 zf_017 | [Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) | ZipVoice 也读不准时 | Apache-2.0 |

这个网站免费、给孩子自己用，属于非商业使用。哪个词用了哪个声音，记在 `picks.json`。

都用 [sherpa-onnx](https://github.com/k2-fsa/sherpa-onnx)（Apache-2.0）运行。另外用一个中文语音识别模型（paraformer-zh-small）来「听」生成的音频，挑读得最准的一遍。

## 怎么保证读音对

- **按课本拼音读**：模型自带的词典有读错的（比如把「要好」读成 yāo hǎo、「答应」不读轻声）。脚本把 `data/yuwen-g3-shang-ciyu.json` 里每个词的拼音写进模型词典再读，多音字跟着课本走。两个三声连着的（古老、打扫）自动把前一个读成二声。
- **轻声**：F 这个模型几乎没学过不带声调的轻声音节，直接写轻声会读出怪音（「答应」像「大印」），所以轻声音节用它学过的写法。
- **多读几遍挑最好的**：每个词读几遍（语速、标点稍有不同），识别程序听不准的再换声音。最后还没听准的会列出来，要人听一下。
- 识别程序只能当耳朵用个大概，**新做的音频还是要人听一遍**。

所以加新词、改多音字时，**只要把词语表里的拼音写对**，再重做那几个词就行。不用再写 `ttsText` 那种同音字（那是以前用 Mac「婷婷」生成时的办法）。

## 准备（只做一次）

模型一共 1 GB 多，放在 `~/.cache/word-notebook-voice`（不进仓库；想放别处就设环境变量 `VOICE_WORK`）。

```bash
W=~/.cache/word-notebook-voice; mkdir -p $W && cd $W
python3 -m venv venv && venv/bin/pip install sherpa-onnx soundfile numpy pypinyin
B=https://github.com/k2-fsa/sherpa-onnx/releases/download
curl -LO $B/tts-models/matcha-icefall-zh-baker.tar.bz2 && tar xf matcha-icefall-zh-baker.tar.bz2
curl -LO $B/tts-models/kokoro-multi-lang-v1_1.tar.bz2 && tar xf kokoro-multi-lang-v1_1.tar.bz2
curl -LO $B/tts-models/sherpa-onnx-zipvoice-distill-fp32-zh-en-emilia.tar.bz2 && tar xf sherpa-onnx-zipvoice-distill-fp32-zh-en-emilia.tar.bz2
curl -LO $B/asr-models/sherpa-onnx-paraformer-zh-small-2024-03-09.tar.bz2 && tar xf sherpa-onnx-paraformer-zh-small-2024-03-09.tar.bz2
curl -LO $B/vocoder-models/vocos-22khz-univ.onnx
curl -LO $B/vocoder-models/vocos_24khz.onnx
rm *.tar.bz2
```

## 生成

在仓库根目录：

```bash
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_audio.py 招引 尽头     # 只重做这几个词
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_audio.py              # 全部（几分钟）
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_audio.py --out /tmp/试听 山坡   # 先放到别处听，不动 audio/
```

`npm run audio:yuwen` 会提示用上面的命令。旧的「婷婷」生成脚本还在（`npm run audio:yuwen:tingting`），跑了会把 `audio/` 全部换回婷婷。

## 腾讯云：按课本拼音重新生成语文词语

上面那套读音不够准，改用腾讯云「基础语音合成」，每个词直接标上课本拼音（[SSML 的 phoneme](https://cloud.tencent.com/document/product/1073/49575)，`热闹` → `re4 nao5`，5 是轻声）。2026-12-15 试听后选了智兰（501001），`audio/` 全部换成了它；旧的备份在 `audio-old/`（只在本机）和 git 历史里。

```bash
npm run voice:check                      # 只查拼音和字数对不对得上，不联网、不要密钥
npm run voice:try                        # 先做 20 个容易读错的词、3 种音色，打开 audio-try/index.html 听
npm run voice:all -- 501001              # 用智兰全部生成，换掉 audio/ 里的
npm run voice:all -- 501001 热闹 觉得     # 只重做这几个词
```

- `data/` 里所有 `yuwen-*-ciyu.json` 都会做。做过、拼音和音色都没变的会跳过，所以**加了三年级下册的词，再跑一遍 `voice:all` 就行**。每个词怎么做的记在 `picks-tencent.json`。
- 合成后会拿接口返回的「实际读的拼音」和课本拼音逐个对，不一样的、长度不在 0.5～3 秒的都列出来。
- ü 的写法文档没写，脚本每次先让接口读一遍「旅行」，照它自己的写法来；问不出来就停下。
- 第一次全部生成之前，旧音频先备份到 `audio-old/`（只在自己电脑上，不进仓库；git 历史里也有）。
- 两个三声连着的（古老、打扫），腾讯云自己会把前一个读成二声，和平时说话一样，不用管。
- 个别词照课本拼音读着还是怪的，在 `say-tencent.json` 里另写念法，比如 `{ "热闹": "re4 nao5" }`，再跑 `voice:all -- 501001 热闹`。

### 密钥

用一个**只能调用语音合成**的子用户，不要用主账号的密钥。在[访问管理](https://console.cloud.tencent.com/cam)里：先「策略 → 新建自定义策略 → 按策略语法创建 → 空白模板」，内容如下；再「用户列表 → 新建用户 → **自定义创建**」，只勾「编程访问」，关联这一条策略。（不要用「快速创建」，它默认给管理员权限。）

```json
{ "version": "2.0", "statement": [{ "effect": "allow", "action": ["tts:TextToVoice"], "resource": ["*"] }] }
```

跑 `voice:try`、`voice:all` 时会当场问密钥，粘贴就行；也可以先设环境变量 `TENCENTCLOUD_SECRET_ID`、`TENCENTCLOUD_SECRET_KEY`。密钥只在内存里用，不写进任何文件。用完把子用户删掉。

### 真人录音（audio-override/）

个别实在读不对的词，用真人录音代替，网页优先放这里的。录音文件用词起名（`热闹.m4a`，m4a、mp3、wav 都行）：

```bash
npm run voice:record -- ~/Desktop/录音     # 整个文件夹，或者一个文件
```

不想用了，就把 `audio-override/` 里那个文件删掉，再跑一遍 `npm run voice:record`。

## 英语句子的朗读（audio-en/）

`audio-en/` 里每句一个音频，按句子编号起名：`1-3.m4a` 是 Unit 1 主要句型第 3 句，`1-f2.m4a` 是 Unit 1 范文第 2 句（编号规则和 `js/juzi-core.js` 一样）。句子表在 `data/english-3a-juzi.json`。

- 声音：[Kokoro-82M v1.1-zh](https://huggingface.co/hexgrad/Kokoro-82M-v1.1-zh) 里的英文女声（Apache-2.0），和上面语文用的是同一个模型文件，不用另外下载。主声音是美音 af_sol（`--eval` 比过三种声音，它识别最准；英音 bf_vale 句首常多出怪音）；识别程序听着不准的句子，再换 af_maple、bf_vale 试。哪句用了哪个声音，记在 `picks-en.json`。
- 词典里没有的词（what's、classmates、strawberries……）Kokoro 会**直接跳过不读**。脚本会从 what、classmate、strawberry 的读音推出来补上；推不出来的会报错，要在脚本的 `NAMES` 里手动补，或者在句子表里给这一句写 `say`（只影响念法）。
- 拼音词（Xiaopu、Chongyang、hongbao……）按普通话的音写在 `NAMES` 里，照模型 `lexicon-zh.txt` 里那几个字的写法写，带声调；别用英文音标凑。做完看识别程序听成的是不是那个中文词，拼音词不算进分数。
- `No.1` 这种念法特殊的，在句子表里写 `say`（`Number One`）。
- 语音识别还是用上面的中文模型，英文只能听个大概，**新做的音频要人听一遍**。

```bash
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_en_audio.py              # 全部（几分钟）
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_en_audio.py 1-3 5-f2     # 只重做这几句
~/.cache/word-notebook-voice/venv/bin/python -I tools/voice/make_en_audio.py --eval       # 比一比几种声音
```

### 首页的「本周一句」

每周在 `data/weekly.json` 的 `weeks` 末尾加一条（`from` 写那一周的星期一，`zh`、`en` 各一句话，`who` 写说这句话的人），然后只给这一句做朗读：

```bash
python -I tools/voice/make_en_audio.py week-2026-12-14
```

音频放在 `audio-en/week-<日期>.m4a`。首页按今天的日期显示已经开始的最新一条。

### 背单词的录音（audio-en/w-…、audio-en/p…、audio-zh/w-…）

背单词页的 340 个词（课本单词、拓展词、短语）都有英文和中文录音，用 `make_word_audio.py` 做。词从 `tools/words.mjs` 取；中文念什么在 `data/english-3a-ask.json`，里面没有的词按原来的意思念。

- 英文主声音：[Piper](https://github.com/OHF-Voice/piper1-gpl) 的英音女声 jenny_dioco。念不准的词依次换 cori、Kokoro v1.0 的英音女声（emma、isabella、alice、lily）、alba，最后才用英语句子那几个美音。哪个词用了哪个声音、放慢了几倍、识别程序听到什么，记在 `picks-word-en.json`、`picks-word-zh.json`。
- 合格的标准：Whisper（large-v3-turbo）转回来的字和该念的一样，同音词算对（flour / flower 换成音标比，中文换成拼音比）；去掉头尾静音，单词至少 0.6 秒，词组平均每个词至少 0.45 秒。
- 有两种读音的词，音标写死在脚本的 `IPA` 里：read /riːd/、live /lɪv/、close /kləʊz/、use /juːz/。带 `...` 的只念有字的部分，中间停一下。
- 中文用 F 声音（标贝女声），和 `audio-zh/` 别的一样。

准备（只做一次；模型 2 GB 多）：

```bash
W=~/.cache/word-notebook-voice; cd $W
uv venv -p 3.12 whisper && uv pip install -p whisper mlx-whisper sherpa-onnx piper-tts soundfile numpy pypinyin
B=https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models
for m in vits-piper-en_GB-jenny_dioco-medium vits-piper-en_GB-cori-high vits-piper-en_GB-alba-medium kokoro-multi-lang-v1_0; do curl -LO $B/$m.tar.bz2 && tar xf $m.tar.bz2 && rm $m.tar.bz2; done
```

```bash
P=~/.cache/word-notebook-voice/whisper/bin/python
$P -I tools/voice/make_word_audio.py en             # 英文：已经合格的不动，只录缺的、不合格的
$P -I tools/voice/make_word_audio.py en read p5-14  # 只重录这几个
$P -I tools/voice/make_word_audio.py zh             # 中文，同样可以只写几个词
$P -I tools/voice/make_word_audio.py check          # 把成品一条一条转回文字、量长度，不合格的列出来
npm run audio:manifest                              # 换过录音都要跑
```

### 英语句子的中文意思（audio-zh/，「听中文」用）

「听中文」出题时读句子的中文意思，孩子写出英文句子。生成：

```bash
python -I tools/voice/make_zh_audio.py            # 全部
python -I tools/voice/make_zh_audio.py 8-1 8-f2   # 只重做这几句
```

用 F 声音（标贝女声）读；中文里的英文名字按 `data/english-3a-juzi.json` 的 `zhNames` 换成字来读（只影响声音）。还有英文字母的句子（「看图 A」）F 读不了，换 Kokoro 中文女声。识别程序听不准名字和字母，这些句子做完会列出来，要人听一下。
