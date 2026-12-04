# 第三方资料与许可证

本项目自有代码采用 GPL-3.0-only。以下依赖保留其原有版权声明和许可证；项目许可证不替代这些文件。

| 依赖 | 许可证位置 |
| --- | --- |
| Faust 预编译音色与 Faust-STK 模型 | `web/vendor/faust/NOTICE.md`、`LICENSE-STK.txt`、`LIBRARY-NOTICES.txt` |
| 实录乐器采样（VSCO 2 CE、Meta Open Sound、Waltons D 调哨笛、Berklee 二胡） | `web/vendor/samples/NOTICE.md`（CC0 1.0、CC BY） |
| Capacitor 8.5.3 | `web/vendor/capacitor/LICENSE`（MIT）；AndroidX / Cordova 依赖由 Gradle 管理 |
| markdown-it 15.0.3 | `web/vendor/markdown-it/LICENSE`（MIT） |
| abcjs | `web/vendor/abcjs/LICENSE.md`（MIT） |
| PDF.js | `web/vendor/pdfjs/LICENSE`（Apache-2.0） |
| PDF.js 字符映射、字体与 WASM 组件 | `web/vendor/pdfjs/cmaps/LICENSE`、`standard_fonts/LICENSE_*`、`wasm/LICENSE_*` |
| jsQR | `web/vendor/jsQR.LICENSE`（Apache-2.0） |
| Zopfli WebAssembly（@gfx/zopfli 1.0.15） | `web/vendor/zopfli/LICENSE.md`、`NOTICE.md`（Apache-2.0） |
| qrcode-generator | `web/vendor/qrcode-generator.js` 中的 MIT 声明 |

Node 与 Rust 依赖由 `package-lock.json` 和 `desktop/src-tauri/Cargo.lock` 锁定，各自许可证以相应上游包为准。

完整第三方曲谱不随公开源码分发，测试使用程序生成的序列与短小技术案例。指法参考资料仍可能涉及独立的第三方权利；GPL 不自动授予第三方资料的使用、改编或公开传播许可。

### libcimbar

曲谱发送使用 [libcimbar v0.6.9](https://github.com/sz3/libcimbar/tree/v0.6.9) 的 WebAssembly 编解码器（MPL-2.0）。运行文件来自官方 cimbar.wasm.tar.gz，压缩包 SHA-256 为 `f847edd99779583dcca75b37d39cfe1f557f4fadb68638c5e8b6d6f0ef14ada0`。许可证随附于 `web/vendor/cimbar/LICENSES.txt`。Android 和桌面版内置 [LocalSend v1.19.0 Rust 核心](https://github.com/localsend/localsend/tree/v1.19.0/packages/core)，启用局域网发现与 HTTP(S) 收发。上游源码和 Apache-2.0 许可证位于 `android/localsend/upstream`。
