# Faust 合成音色

笛子、扬琴、古筝、中阮和陶笛使用预编译 DSP。浏览器、Android 和桌面共用同一套模型与播放时钟。

- 竹笛采用气流、管体和笛膜模型。管体源码节选自 GRAME 的 physmodels.lib，版权与 LGPL 链接例外随附在 `source/dizi-tube.lib`。[上游版本](https://github.com/grame-cncm/faustlibraries/blob/d02cd2479fa657bf25e0fe714efb01a26e33d811/physmodels.lib)
- 扬琴、古筝、陶笛与中阮的音色设计采用 GPL-3.0-only。中阮在 Faust 标准库的 `pm.nylonGuitarModel` 上调整拨弦激励并叠加琴体共振。Faust 标准库的版权和链接例外见 `LIBRARY-NOTICES.txt`。
- 可编辑源码位于 `source/`。运行 `npm run build:faust` 会根据锁定版本的 Faust 编译器重新生成 `models.js`。常规构建直接使用预编译文件。
- 实录音色的独立来源与许可见 `../samples/NOTICE.md`。
