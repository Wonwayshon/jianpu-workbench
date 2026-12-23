# 笛调之间 · Jianpu Workbench

[![最新版本](https://img.shields.io/github/v/release/Wonwayshon/jianpu-workbench?style=flat-square)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![Android 8.0+](https://img.shields.io/badge/Android-8.0%2B-30865c?style=flat-square&logo=android&logoColor=white)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![桌面版 · macOS 与 Windows](https://img.shields.io/badge/Desktop-macOS%20%7C%20Windows-485b75?style=flat-square)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![网页版](https://img.shields.io/badge/Web-在线使用-087e8b?style=flat-square)](https://wonwayshon.github.io/jianpu-workbench/)
[![Material 3](https://img.shields.io/badge/UI-Material%203-6850a4?style=flat-square&logo=materialdesign&logoColor=white)](https://m3.material.io/)
[![许可证 · GPL-3.0-only](https://img.shields.io/badge/License-GPL--3.0--only-2463a0?style=flat-square)](LICENSE)

把图片和 PDF 里的乐谱转成可编辑、可试听的简谱，帮助民乐与管乐爱好者读谱、转调和练习。

支持浏览器、Android、macOS 和 Windows，共用同一套乐谱处理核心。

## 下载与使用

在 [GitHub Releases](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) 下载适合设备的安装包。

- **Android 8.0 及以上**。多数手机和平板下载 `arm64-v8a`，x86_64 设备和对应模拟器下载 `x86_64`。不确定架构时可下载二合一通用版。旧版应用内更新继续使用通用版，新版优先下载对应架构的精简包。
- **macOS**：macOS 13 及以上，Apple Silicon 设备使用 arm64 DMG。打开后把 App 拖到“应用程序”。当前包尚未经过 Apple Developer ID 签名和公证，首次打开可能需要在系统“隐私与安全性”中确认来源。
- **Windows**：使用 Release 提供的 Windows 安装程序；需要系统 WebView2 运行时。
- **应用内更新**：在「设置 → 检查更新」下载新版。Android 下载后打开系统安装界面，首次会请你授权安装未知应用。支持签名更新的 macOS 和 Windows 版本可以在应用内下载、安装并重启。
- **浏览器、iPhone 和 iPad**：[打开网页版](https://wonwayshon.github.io/jianpu-workbench/)。iPhone / iPad 可在 Safari 的分享菜单中选「添加到主屏幕」。

在“设置 → 应用更新”检查新版，也可直接打开发布页下载安装。覆盖更新前，建议在谱库导出备份。

在“设置 → 外观”可选择浅色、深色或跟随系统，并自定义主题色；PDF 导出始终保留白底黑字。

### 验证安装包来源

从启用构建来源证明后的首个版本起，Android APK、macOS DMG 和应用 ZIP、Windows 安装程序，以及 macOS 自动更新包都可以用 GitHub CLI 独立核验。将下面的文件名和标签替换成你下载的版本，再在下载目录运行命令。

```sh
gh attestation verify "安装包文件名" --repo Wonwayshon/jianpu-workbench --signer-workflow Wonwayshon/jianpu-workbench/.github/workflows/release.yml --source-ref refs/tags/v版本号 --deny-self-hosted-runners
```

验证通过表示该文件的内容与官方仓库在对应标签下通过 Release 工作流构建的产物一致。[GitHub CLI 验证说明](https://cli.github.com/manual/gh_attestation_verify)

## 能做什么

- **识谱与校对**：导入图片、图片 PDF 或文字 PDF，选择页码预览；通过视觉模型提取简谱或五线谱，也可以复制提示词到其他 AI 应用，再粘贴结果。
- **分谱与总谱**：分声部排版、筛选乐器、独立静音和音色设置。扬琴等乐器的上下谱表支持独立声部归组，无音的辅助声部自动收拢。
- **转调与播放**：查看原谱、固定调音名谱和五线谱；保持音高改写数字，或把整曲移到新调。支持节奏、和弦、倚音、反复、装饰音和敲击符号。
- **演奏与练习**：全屏单双页、连续排版、可选小节号（自定间隔）、节拍器、调音器，以及二胡指法和弓法辅助。识谱练习使用钢琴黑白键答题，支持升降音和八度。
- **谱库管理**：保存校对结果、更新原存档、时间筛选、回收站、备份恢复、二维码传输和 WebDAV 同步。
- **乐器音色**：笛子、二胡、扬琴、古筝、钢琴、双簧管、单簧管七种音色，在播放设置选择默认乐器并试听；总谱可为各声部单独设置音色与静音。
- **乐器工具**：竹笛、篠笛的调性换算与孔位选择，长笛指法参考，二胡各调空弦速查。Android、macOS 和 Windows 可手动开启弦法悬浮窗。
- **曲谱发送**　在 Android 或桌面打开「工具 → 曲谱发送 → 开启局域网收发」，即可与同一网络上的笛调或 LocalSend 互传单个 PDF 或图片。接收方确认后可选择保存位置。
- **PDF 编辑**：打开和合并已有的 PDF，也能把乐谱照片批量转成每图一页。可排布图片、PDF 页面和文字，裁切、旋转、调对比度及添加水印。本机导出图片型 PDF，方便导入笔记应用。

## 开始转谱

1. 在“转谱”粘贴乐谱文本，或导入谱面图片。多页 PDF 可先到“谱库”选择需要识别的页码。
2. 选择分谱 / 总谱，以及简谱 / 五线谱。使用 API 时，在模型配置里选择 **DeepSeek** 并填写自己的 Key；其他服务选择“其他”并填写兼容接口与图片模型。
3. 对照原谱核对音高、节奏、反复和声部。识别和二胡指法建议可能有误，请以原谱及实际演奏为准。
4. 试听、转调、导出 PDF，或保存到谱库。从存档加载的谱子，保存会更新原存档，也可另存副本。

DeepSeek 预设使用官方 `https://api.deepseek.com` 接口和支持图片的 `deepseek-flash` 模型，参见 [官方图像理解文档](https://api-docs.deepseek.com/zh-cn/guides/vision/)。识别图片会发送给所选服务商，费用由服务商收取。

一个简单的乐谱文本：

```text
@title 练习
@key 1=D
@time 4/4
@tempo 80
1 2 3 4 | 5/6/ 5 - 0 |
```

完整语法和提取提示词可在转谱工作台查看。节奏不同的声部应分别转写；同时起止的双音或和弦使用 `<1 3>`。例如 `扬琴上谱表声部一`、`扬琴上谱表声部二` 会归到同一谱表。

## 数据与备份

谱库保存在当前设备或浏览器的数据空间中，卸载、清除数据或更换浏览器不会自动迁移。请使用谱库备份或 WebDAV 同步保留资料。

Android 使用系统密钥加密保存 API Key，桌面使用系统凭据存储；网页版 Key 仅在当前会话保留。图片识别、WebDAV 同步和检查更新需要网络；浏览器直接调用外部服务还受服务商的 CORS 配置限制。

## 指法改善资料

在“设置 → 开发者选项”按更新时间分组或逐份选择谱子，导出二胡指法改善 ZIP；未手动调整的存档自动排除。压缩包仅含优化提示词、开发者分享码及离线解码工具，不附原始图片、PDF 或独立谱文。分享码内保留完整可导入谱文及调整后的指法。

将 ZIP 在“解析改善信息”中打开，选谱进入全屏查看修改位置；点高亮音符可查看修改前后，顶部可复制优化提示词。新编辑并保存的标记记录当时显示的前后结果；旧存档没有编辑历史，改前结果明确标为当前算法重算。

二维码按容量自动分层压缩：小谱快速生成，密集或超长谱在本机后台尝试更强的 DEFLATE，保留更小且能完整还原的结果；旧版读取端无需了解压缩等级。仍超出单张容量时，可复制分享码或导出文件。

日常二维码和普通分享码也保留手改指法；“复制短分享码”使用更短的文本编码，接收方需要新版 App。开发者码以 `DTZJD1:` 开头，通过开发者选项解析，不用于普通扫码导入。

## 本地运行与开发

界面控件、主题色及响应式布局见 [设计规范](DESIGN.md)。Impeccable 可读取项目说明和组件示例。

需要 Node.js 18+（推荐 22 LTS）：

```sh
npm ci
npm run dev                 # 本机预览 http://127.0.0.1:4173
npm test                    # 核心与平台回归测试
npm run build:web           # 静态网页资源 dist/web
npm run build:faust         # 编辑 DSP 后重新编译轻量音色（普通构建无需运行）
npm run build:audition      # 导出独立离线音色试听 HTML
npm run dev:desktop         # Tauri 桌面开发
npm run build:desktop       # 当前平台的桌面构建
npm run export:android      # 导出 Android Studio 工程
npm run build:checker       # 供 AI 自检的简谱检查器
```

将 `dist/web` 部署到 HTTPS 静态站点即可使用网页版。Android 手机壳使用 Capacitor 8.5.3，构建需要 JDK 21、Android SDK 36、NDK 27.3.13750724、Rust stable（先运行 `rustup target add aarch64-linux-android x86_64-linux-android`）、项目自带的 Gradle Wrapper 和自己的签名；桌面构建需要 Rust stable，以及 macOS 的 Xcode Command Line Tools 或 Windows 的 MSVC / Windows SDK。桌面使用系统 WebView。

| 目录 | 内容 |
|---|---|
| `web/` | 公共界面和乐谱处理 |
| `platform/` | 浏览器、Android、桌面适配 |
| `android/`、`desktop/` | 原生应用外壳 |
| `scripts/`、`tests/` | 构建与回归测试 |

版本统一在 `project.json` 管理。发布时更新版本及 Android versionCode，添加 `docs/releases/v版本号.md`，提交后推送对应 `v版本号` 标签。GitHub Actions 自动测试、构建三平台安装包、校验并发布 Release；发布失败时保留上一版。也可在 Actions 的 Release 工作流选择版本标签重新运行。

### 桌面更新签名

在发布环境用 `npx tauri signer generate -w <本机私钥文件>` 生成并保管一对更新密钥。将公钥设为仓库的 Actions 变量 `JIANPU_UPDATER_PUBLIC_KEY`，私钥和口令分别放入 Actions Secrets `TAURI_SIGNING_PRIVATE_KEY` 和 `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`。已安装的版本会固定使用构建时的公钥，后续发布应使用同一对密钥。配置后的 Release 会自动生成签名更新包和 `latest.json`。用户先覆盖安装一次带公钥的版本，后续即可从设置内更新。

上游仓库的 Android 签名由 Actions Secrets 保存：`ANDROID_KEYSTORE_BASE64`（PKCS12 的 Base64）、`ANDROID_STORE_PASSWORD`、`ANDROID_CERT_SHA256`（原发布证书指纹）。Fork 使用自己的签名，不能覆盖原发布版。签名私钥不写入仓库或源码包。

欢迎通过 Issues 反馈问题；复现时请提供应用版本、平台和最小乐谱示例。

## 许可证

自有代码使用 [GPL-3.0-only](LICENSE)。第三方库、字体和参考资料的权利见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。用户导入的乐谱不随软件许可证重新授权。
