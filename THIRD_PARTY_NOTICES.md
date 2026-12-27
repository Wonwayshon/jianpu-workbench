# 第三方资料与许可证

本项目自有代码采用 GPL-3.0-only。以下依赖保留其原有版权声明和许可证；项目许可证不替代这些文件。

| 依赖 | 许可证位置 |
| --- | --- |
| Material Web 2.5.0、Lit 与 tslib（应用界面组件） | 发布包内的 `vendor/material/LICENSES.txt` |
| Material Color Utilities 0.4.0（Material 3 深浅色配色） | 发布包内的 `vendor/material/LICENSES.txt`（Apache-2.0） |
| Faust 预编译音色与 Faust-STK 模型 | `web/vendor/faust/NOTICE.md`、`LICENSE-STK.txt`、`LIBRARY-NOTICES.txt` |
| 实录乐器采样（VSCO 2 CE、Meta Open Sound、Waltons D 调哨笛、Berklee 二胡） | `web/vendor/samples/NOTICE.md`（CC0 1.0、CC BY） |
| Capacitor 8.5.3 | `web/vendor/capacitor/LICENSE`（MIT）；AndroidX / Cordova 依赖由 Gradle 管理 |
| markdown-it 15.0.3 | `web/vendor/markdown-it/LICENSE`（MIT） |
| abcjs | `web/vendor/abcjs/LICENSE.md`（MIT） |
| html-to-image 1.11.13（谱面 PDF 导出） | 发布包内的 `vendor/score-export/LICENSE`（MIT） |
| pdf-lib 1.17.1、node-diff3 3.2.0 及其依赖（演出计划导出与谱文合并） | 发布包内的 `vendor/concert/LICENSES.txt` |
| PDF.js | `web/vendor/pdfjs/LICENSE`（Apache-2.0） |
| PDF.js 字符映射、字体与 WASM 组件 | `web/vendor/pdfjs/cmaps/LICENSE`、`standard_fonts/LICENSE_*`、`wasm/LICENSE_*` |
| jsQR | `web/vendor/jsQR.LICENSE`（Apache-2.0） |
| Zopfli WebAssembly（@gfx/zopfli 1.0.15） | `web/vendor/zopfli/LICENSE.md`、`NOTICE.md`（Apache-2.0） |
| qrcode-generator | `web/vendor/qrcode-generator.js` 中的 MIT 声明 |

Node 与 Rust 依赖由 `package-lock.json` 和 `desktop/src-tauri/Cargo.lock` 锁定，各自许可证以相应上游包为准。

完整第三方曲谱不随公开源码分发，测试使用程序生成的序列与短小技术案例。指法参考资料仍可能涉及独立的第三方权利；GPL 不自动授予第三方资料的使用、改编或公开传播许可。

### libcimbar

曲谱发送使用 [libcimbar v0.6.9](https://github.com/sz3/libcimbar/tree/v0.6.9) 的 WebAssembly 编解码器（MPL-2.0）。运行文件来自官方 cimbar.wasm.tar.gz，压缩包 SHA-256 为 `f847edd99779583dcca75b37d39cfe1f557f4fadb68638c5e8b6d6f0ef14ada0`。许可证随附于 `web/vendor/cimbar/LICENSES.txt`。Android 和桌面版内置 [LocalSend v1.19.0 Rust 核心](https://github.com/localsend/localsend/tree/v1.19.0/packages/core)，启用局域网发现与 HTTP(S) 收发。上游源码和 Apache-2.0 许可证位于 `android/localsend/upstream`。

### 谱面增强

三个模型和 ONNX Runtime Web 1.18.0 随应用离线分发。模型在本地以 ONNX 运算图执行，卷积权重以半精度保存，推理使用单精度。

| 组件 | 来源 | 许可证 |
| --- | --- | --- |
| FSRCNN ×2 | [Saafke/FSRCNN_Tensorflow](https://github.com/Saafke/FSRCNN_Tensorflow) 的 FSRCNN_x2.pb | Apache-2.0 |
| EDSR 基础版 ×2 | [eugenesiow/edsr-base](https://huggingface.co/eugenesiow/edsr-base) 的 pytorch_model_2x.pt，16 个残差块、64 个特征通道 | Apache-2.0 |
| waifu2x 去噪 ×2 | [waifu2x-caffe](https://github.com/lltcggie/waifu2x-caffe/tree/master/bin/models/upconv_7_anime_style_art_rgb) 的 noise1_scale2.0x_model.json | MIT |
| ONNX Runtime Web | [Microsoft ONNX Runtime](https://onnxruntime.ai/) 的 WebAssembly SIMD 后端 | MIT，第三方组件见随附声明 |

许可证和运行时的第三方声明位于 `web/vendor/score-sr`。
