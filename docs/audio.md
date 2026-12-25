# 语文录音的版本清单

录音文件名只跟词有关（`5c71-5761.m4a` 是「山坡」），重新生成以后文件名不变。EdgeOne 又让浏览器把这些文件存一年，所以光换文件，孩子听到的还是旧的。

办法：`audio/manifest.json` 记下每个录音的内容哈希，网页照它加载 `audio/5c71-5761.m4a?v=ca8dfb31`。内容变了，哈希就变，网址也跟着变，哪一层缓存都不会再放旧的。

## 格式

```json
{
  "v": 1,
  "words": {
    "山坡": {"file":"5c71-5761.m4a","hash":"ca8dfb31"}
  },
  "override": {
    "热闹": {"file":"70ed-95f9.m4a","hash":"0a1b2c3d"}
  }
}
```

| 字段 | 是什么 |
| --- | --- |
| `v` | 格式的版本，现在是 1。网页只认 1，别的当成没有清单 |
| `words` | `audio/` 里的录音。词语表里的 250 个词都要有，按课本顺序排，一个词一行 |
| `override` | `audio-override/` 里的真人录音，没有就是 `{}`。有的词先放这里的，放不出来再放 `words` 里的 |
| `file` | 文件名，不带目录。每个字的编码用 `-` 连起来，加 `.m4a`（`js/yuwen-core.js` 的 `audioFile`） |
| `hash` | 文件内容的 SHA-256，取前 8 位，小写 |

## 背单词的录音（`audio-en/manifest.json`）

背单词页的 340 个词，英文、中文各一个录音，也照这个办法带哈希。格式一样，只是分成两栏：

```json
{
  "v": 1,
  "en": {
    "read": {"file":"w-read.m4a","hash":"0a1b2c3d"},
    "a new start": {"file":"p1-1.m4a","hash":"0a1b2c3d"}
  },
  "zh": {
    "read": {"file":"w-read.m4a","hash":"0a1b2c3d"}
  }
}
```

| 字段 | 是什么 |
| --- | --- |
| `en` | 英文录音，在 `audio-en/`。课本单词和拓展词是 `w-<词>.m4a`（`js/ask-core.js` 的 `file`：小写，字母数字以外的都换成 `-`），短语还是 `p<单元>-<第几条>.m4a` |
| `zh` | 中文录音（「听中文」念的那句），在 `audio-zh/`，都是 `w-<词>.m4a` |

键是小写的英文。清单一样由 `npm run audio:manifest` 生成，网页一样用 `{ cache: 'no-cache' }` 拿，正在默写时不换，拿不到就按文件名放。英语句子（`1-3.m4a` 这些）还没有带哈希，要换录音时先把它们也加进来。

## 浏览器存多久（`edgeone.json`）

带哈希去拿的录音（两张清单里的：`audio/*.m4a`、`audio-override/*.m4a`、`audio-en/w-*`、`audio-en/p*`、`audio-zh/w-*`）让浏览器存一年，再听不用问服务器。清单、英语句子的录音（`1-3.m4a` 这些）、本周一句的录音网址不带哈希，不存，每次都问。新加一类录音：带哈希的把路径加进 `edgeone.json` 存一年的规则，`tests/cache.test.mjs` 和部署后的 `npm run check:live` 会查对不对。

## 换录音的步骤（Codex 也照这个做）

1. 生成录音，放进 `audio/`（背单词的放 `audio-en/`、`audio-zh/`），文件名规则不变。真人录音照旧用 `npm run voice:record` 放进 `audio-override/`。
2. 跑 `npm run audio:manifest`。两张清单都由它生成，**不要手写**。少了哪个词的录音，它会报错停下。
3. 跑 `npm test`。录音和清单对不上会报错。
4. 录音和清单（`audio/manifest.json`、`audio-en/manifest.json`）一起提交。

两个分支都改了清单、合并时冲突：不用手工挑，合并完录音再跑一次 `npm run audio:manifest`。

`audio-override/list.json` 网页已经不用了，`npm run voice:record` 还会写它，留着不影响。

## 缓存的规矩

- **清单本身不能被存住。** 网页一律用 `fetch('audio/manifest.json', { cache: 'no-cache' })`，每次都问服务器有没有新的；打开网页时、从别的 App 回来时各拿一次，正在听写时不换。拿不到清单，就按文件名直接加载，不会没声音。
- **不带 `?v=` 的录音网址不要再用。** 它可能是一年前存下的。
- **以后如果加 service worker，音频缓存也必须按清单的版本走：**
  - 缓存的键要用带 `?v=哈希` 的完整网址，匹配时不能忽略网址后面的部分（不能用 `ignoreSearch: true`）；
  - `audio/manifest.json` 必须先问网络，断网时才能用存着的；
  - 拿到新清单以后，把清单里没有的旧录音从缓存里删掉；
  - 加之前先在 `tests/e2e/audio.e2e.mjs` 里补一条：换了录音以后，经过 service worker 拿到的是新的。
- **边缘节点：** EdgeOne 官方说每次部署会自动清边缘缓存。我们不只信这句话，部署后都用 `npm run check:live` 核对一遍，见 [部署.md](部署.md)。

## 怎么看孩子那边用的是不是新录音

「设置」里连点 5 下「朗读」，声音日志顶上有「录音版本」。它和 `npm run audio:manifest` 最后印出来的一样，就是新的。
