# 语文听写的朗读音频

`audio/` 里每个词一个音频，文件名是字的编码（`5c71-5761.m4a` 是「山坡」）。都是用开源语音模型在 Mac 上离线生成的，不用联网，也不花钱。

## 用了哪些声音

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
