# Faust 合成音色

笛子、二胡、扬琴、古筝、中阮和指法表的陶笛使用预编译 DSP。浏览器、Android 和桌面共用同一套模型与播放时钟。

- 笛子和二胡改编自 Romain Michon 的 Faust-STK `flute.dsp`、`bowed.dsp`，固定上游为 `grame-cncm/faust@8c00913e44d42f9d25aa3f1a0d500bde5662d7bc`。使用 Perry R. Cook、Gary P. Scavone 的 STK 和 Julius O. Smith 等人的数字波导算法。STK-4.3 / MIT 风格许可见 `LICENSE-STK.txt`。本项目保留单声道波导核心并调整延迟、包络和音色参数。
- 扬琴、古筝、陶笛与中阮的音色设计采用 GPL-3.0-only。中阮在 Faust 标准库的 `pm.nylonGuitarModel` 上调整拨弦激励并叠加琴体共振。Faust 标准库的版权和链接例外见 `LIBRARY-NOTICES.txt`。
- 可编辑源码位于 `source/`。运行 `npm run build:faust` 会根据锁定版本的 Faust 编译器重新生成 `models.js`。常规构建直接使用预编译文件。
- 实录音色的独立来源与许可见 `../samples/NOTICE.md`。
