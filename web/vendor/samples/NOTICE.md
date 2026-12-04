# 乐器采样来源

随应用分发的是原录音的短片段，经校准、裁剪、单声道重采样和 IMA ADPCM 编码。除二胡外，采样继续采用 CC0 1.0 公共领域贡献许可（https://creativecommons.org/publicdomain/zero/1.0/）。

| 音色 | 录音来源 |
| --- | --- |
| 长笛、独奏小提琴、单簧管、双簧管、短笛、巴松、圆号、小号、长号、大号、小提琴组、中提琴组、大提琴组、竖琴、马林巴、定音鼓 | Versilian Studios · VSCO 2 Community Edition · https://versilian-studios.com/vsco-community/ · https://github.com/sgossner/VSCO-2-CE/tree/440300901dfe9275fd84e0b7763af1f8443ae62e |
| 哨笛 | cernoel · Waltons Irish TinWhistle in D · https://freesound.org/people/cernoel/packs/22189/ |
| 钢琴 | Meta Creative Audio · Meta Open Sound / Meta Piano · https://github.com/facebookincubator/Meta-open-sound/tree/514c926efecdb3c7812bf00eedf8e5c8d61dd681/systems/instruments/meta-piano |
| 二胡 | Berklee Intersectional Soundbox Archive · [Chinese Erhu Sample Pack](https://remix.berklee.edu/bisa-chinese-erhu/) · CC BY（[署名许可](https://creativecommons.org/share-your-work/cclicenses/)）。Yu Chun Chan 演奏、Josefina Ugarte 录音、Asher Deverna 编辑。使用重弓及延迟揉弦的单音公开试听录音，经裁剪、校音、稳定延音及编码。 |

使用 FFmpeg 和 `node scripts/build-samples.mjs` 可重建 `bank.js`。脚本列出选取的录音与固定来源，从上游下载原素材并缓存至 `work/sample-sources/`。常规构建直接使用仓库内的音色库。
