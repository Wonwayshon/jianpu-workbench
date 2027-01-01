<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./web/assets/logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./web/assets/logo-light.png" />
    <img src="./web/assets/logo-light.png" alt="笛调之间" width="96" height="96" />
  </picture>
  <h1>笛调之间</h1>
  <p>面向民乐与管乐爱好者的跨平台曲谱工作台——将图片或 PDF 乐谱转为可编辑、可转调、可试听、可打印的简谱与五线谱。</p>
  <p>
    <a href="https://wonwayshon.github.io/jianpu-workbench/"><strong>在线网页版</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><strong>下载最新版</strong></a>
    &nbsp;·&nbsp;
    <a href="#快速上手">快速上手</a>
    &nbsp;·&nbsp;
    <a href="#本地开发与构建">本地开发</a>
  </p>
  <p>
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><img src="https://img.shields.io/github/v/release/Wonwayshon/jianpu-workbench?style=flat-square&color=216a5e" alt="最新版本" /></a>
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><img src="https://img.shields.io/badge/Platform-Android%20%7C%20macOS%20%7C%20Windows%20%7C%20Web-485b75?style=flat-square" alt="支持平台" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-2463a0?style=flat-square" alt="GPL-3.0-only" /></a>
  </p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/branding/preview-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/branding/preview-light.png" />
  <img src="./docs/branding/preview-light.png" alt="笛调之间桌面端界面预览（示例曲目：波莱罗舞曲）" />
</picture>

网页、Android、macOS、Windows 共用同一套乐谱排版与音频引擎；日常读谱、转调、试听、指法表、节拍器、调音器与本地谱库**全部离线可用**，无账号、无广告、不采集遥测。

## 下载与安装

前往 [GitHub Releases](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) 获取最新安装包，或直接打开 [在线网页版](https://wonwayshon.github.io/jianpu-workbench/)：

| 平台 | 系统要求 | 推荐获取方式 |
|---|---|---|
| **Android** | Android 8.0+（API 26） | `arm64-v8a`（主流手机/平板，体积更小）；不确定架构选通用版 `.apk`，支持应用内检查更新 |
| **macOS** | macOS 13+（Apple Silicon） | `.dmg` 安装镜像或 `.zip` 便携包 |
| **Windows** | Windows 10/11（`x64`，WebView2） | `.exe` 安装程序 |
| **网页 / iOS** | 现代浏览器 / Safari | 直接访问 [在线网页版](https://wonwayshon.github.io/jianpu-workbench/)；网页版默认聚焦在线工具，配置 WebDAV 后解锁谱库与演出计划 |

> [!WARNING]
> **macOS 首次打开提示「已损坏」或「无法验证开发者」**：因未使用付费 Apple Developer 证书公证，文件本身并未损坏。将应用拖入「应用程序」后，在终端执行一次以下命令移除隔离属性即可正常打开：
> ```bash
> xattr -rd com.apple.quarantine "/Applications/笛调之间.app"
> ```

> [!TIP]
> 在 iPhone / iPad 的 Safari 中点击底部分享按钮 →「添加到主屏幕」，即可像原生 App 一样全屏离线使用。

<details>
<summary>进阶：校验安装包 SLSA 构建来源（GitHub CLI）</summary>

所有附带构建来源证明的 Android APK、macOS DMG / ZIP 与 Windows 安装包均可独立核验：

```bash
gh attestation verify "安装包文件名" \
  --repo Wonwayshon/jianpu-workbench \
  --signer-workflow Wonwayshon/jianpu-workbench/.github/workflows/release.yml \
  --source-ref refs/tags/v版本号 \
  --deny-self-hosted-runners
```

</details>

## 功能一览

### 1. 识谱、多声部排版与简谱/五线谱互转

- **灵活识谱**：支持图片、扫描 PDF 与文字层 PDF。可直连 DeepSeek 等 OpenAI 兼容视觉模型 API，也可**零配置一键复制提示词**借用任意外部读图 AI 识别后粘贴排版。
- **实时转调与记谱切换**：一键在原调简谱、固定调音名谱（`1=C`）与五线谱间切换；支持改写数字转调、移调、曲中分段转调与多声部总谱对齐（含打击乐无固定音高敲击 `X`、三连音与反复记号配色）。
- **对照编辑与试听练习**：左右分屏对照校对、内置多乐器音色试听、逐拍高亮与**单抽小节循环练习**；导出 PDF 提供出版刻谱 / 紧凑合奏 / 极致紧凑三套模板，支持反复记号配色和声部高亮。
- 转谱播放会按声部名称匹配音色，未识别的声部使用默认音色。可在「声部音色与发声」中手动指定乐器，或切回「自动匹配」。

<img src="./docs/branding/feature-staff-split.png" alt="波莱罗舞曲五线谱与简谱谱文左右对照编辑" />

### 2. 演出计划与多声部舞台

- **节目单与多声部视角**：将乐谱与 Markdown 串词/灯光提示编排为整场演出；同一场演出支持创建多个**声部视角**（如总谱、长笛、二胡），各自独立配置每首曲目的显示声部与高亮声部。
- 曲目编辑器顶部可以改曲名和添加标签。节目单的「更多操作」也能给曲目或环节设置标签。同场视角共用标签，支持搜索，随 ZIP 和 WebDAV 保留。
- **舞台读谱模式**：支持**滚动 / 翻页 / 双页对开**三种阅读方式，切曲保留各自阅读位置；演出中若意外关闭应用，下次启动将提示快速恢复到上次位置。
- **排练与同步**：排练修改与普通转谱草稿互不干扰，支持一键按节目单顺序导出整场 PDF、导出日历 `.ics` 与 WebDAV 多端同步。
- 整场 PDF 中勾选谱文，点「统一排版」预览第一首，再点「全局应用」。可选同步到演出样式或应用到所有视角。各曲保留原来的记谱法和声部选择，之后仍可单独排版。
- 在节目右侧的「更多操作」里选择「在当前视角隐藏」。曲目或环节会在节目单里变灰，演出、目录和该视角的 PDF 都会跳过它。点灰色节目可以恢复显示。
- 用「分享计划」导出可编辑的 ZIP，在另一台设备的「演出计划 → 导入」中打开。导入会新建独立计划，断开与原谱库的关联。**ZIP 包含隐藏节目、全部视角、备注、批注和批注前的原件**。如需只发送可见节目，请导出该视角的 PDF。
- 键盘模式的蓝牙翻谱器默认启用。系统配对后，可在「设置 → 谱面偏好 → 演奏视图」测试按键、交换方向或关闭。

<img src="./docs/branding/feature-concert.png" alt="演出计划详情与多声部视角切换" />

### 3. 本地谱库、空间压缩与跨端分享

- **原生原文件管理与版本保护**：桌面端与 Android 端将关联的 PDF / 图片独立存于本机应用目录，自动保留最近 3 个历史版本并提供回收站找回；支持从系统其他应用直接分享或打开 PDF / 图片入库。
- **存储空间压缩与批量导出**：内置存储统计，支持按体积批量高清压缩图片、PDF 无损优化与深度压缩（旧原文件自动留存回收站），并支持一键按曲目分目录导出全部原文件。
- **扫码直达与多端同步**：生成自带直达链接的分享二维码，外部扫码可尝试直接拉起「笛调之间」进入导入预览（未安装自动引导下载）；同时内置兼容 **LocalSend** 的局域网「曲谱发送」、含原文件的 ZIP 备份与 WebDAV 云同步。

<img src="./docs/branding/feature-library.png" alt="本地谱库列表与曲谱详情面板" />

### 4. 民乐与管乐工具箱

- **指法表**：内置竹笛、篠笛、长笛、哨笛、陶笛五套指法表，支持点击试听与滑动切音；长笛提供拟真键形绘制与五线谱音位对照。
- **二胡定弦 & 悬浮窗**：常用调与完整十二调空弦速查、图文五线谱对照指南与自动/手动指法标注；Android 与桌面端支持置顶悬浮窗。
- **更多实用工具**：竹笛/篠笛调性换算、五线谱识谱练习、点拍节拍器、实时调音器，以及多图/PDF 裁切合并与去噪增强。

<table>
  <tr>
    <td width="50%"><img src="./docs/branding/feature-flute-chart.png" alt="长笛指法表与五线谱对照" /></td>
    <td width="50%"><img src="./docs/branding/feature-erhu.png" alt="二胡定弦与五线谱图文指南" /></td>
  </tr>
  <tr>
    <td align="center"><sub>指法表：拟真键形、五线谱对照与点击试听</sub></td>
    <td align="center"><sub>二胡定弦：空弦速查、十二调网格与五线谱指南</sub></td>
  </tr>
</table>

### 5. 莫奈动态配色与界面定制

基于 Material 3 莫奈配色引擎，内置 5 种配色风格、16 套精选主题色与**从图片自动提取配色**，深浅色全界面自适应；支持在「设置 → 功能列表」中按需隐藏不常用的侧栏或乐器工具入口。

## 快速上手

1. **导入或识别曲谱**：在「转谱 → 导入 / 识别」选图（多页 PDF 到「谱库 → 导入识别」选页）。若未配置模型 API，点击**复制提示词**把原谱发给任意读图 AI，将返回的谱文直接粘贴回来即可实时排版。
2. **校对、转调与试听**：点底栏**对照编辑**一边改谱文一边看简谱/五线谱，点击播放试听或使用**单抽练习**反复练难点小节。
3. **存档或编排演出**：点击**存入谱库**保存原文件与谱文；需要登台或排练时，在「演出计划」中批量添加曲目并配置各自的声部视角。

<details>
<summary>简谱文本常用语法速查（点击展开）</summary>

```text
@title 波莱罗舞曲（片段）
@key 1=C
@time 3/4
@tempo 72
@part 笛 · 长笛
@part 鼓 · 小军鼓
[笛] (1'. 7//1'//) (2'//1'//7//6//) | (1'/ 1'//6//) (1'. 7//1'//) |
[鼓] X/ 3{X//X//X//} X/ 3{X//X//X//} X/ X/ | X/ 3{X//X//X//} X/ 3{X//X//X//} 3{X//X//X//} 3{X//X//X//} |
```

| 类别 | 写法示例 | 说明 |
|---|---|---|
| **音高与升降** | `1'` `1,` `#4` `b7` | `'` 高八度、`,` 低八度（可叠加）；`#` / `b` 仅作用于紧随的音 |
| **时值与休止** | `1` `1/` `1//` `1.` `1 -` `0` `X/` | 四分 / 八分 / 十六分、附点、延长线、休止、无固定音高敲击 |
| **连音与装饰** | `(1/ 2/)` `3{1/2/3/}` `<1 3>` `^5/ 6` | 圆弧连线、三连音、双音/和弦、倚音 |
| **小节与反复** | `\|` `\|\|` `\|: ... :\|` `[1.` `[2.` | 小节线、终止线、反复起止、一二房子 |
| **谱头与换调** | `@title` `@key 1=G` `@time 3/4` `@tempo 96` | 独占一行；曲中换调 / 换拍 / 换速插在对应小节前 |
| **分页与小节号** | `@page 2` `@measure 17` | 手动分页或指定下一小节编号 |
| **多声部总谱** | `@part 笛 · 长笛` + `[笛] 1 2 3 \|` | 先声明声部，音符行以 `[简称]` 开头 |
| **力度与二胡** | `5!p` `5!f` `5[外二⊓]` `5[-]` | 强弱记号、手动指定或隐藏二胡指法（也可直接点谱面标注修改） |

更多写法可在转谱页「谱文 → 写法速查」中查看并一键载入示例。

</details>

## 数据与隐私

- **纯本地离线**：曲谱解析、转调、试听、乐器工具与本地谱库全部离线运行，无账号系统、无埋点统计。
- **按需联网边界**：仅在你主动操作时发起网络请求——图片识谱发往你自配的模型服务商；WebDAV 同步连接你填写的网盘；检查更新访问本项目 GitHub Releases。
- **凭据安全隔离**：Android 通过系统 Keystore、桌面端通过系统凭据库保管 API Key 与网盘密码；ZIP 备份与分享二维码绝不包含任何密钥。

> [!NOTE]
> 乐谱默认保存在当前设备本地。卸载应用、清除浏览器数据或更换设备前，请先导出 ZIP 备份或配置 WebDAV 同步。

## 本地开发与构建

需要 **Node.js 22+**；界面与色彩设计规范见 [DESIGN.md](./DESIGN.md)。

```bash
npm ci
npm run dev              # 本机预览 http://127.0.0.1:4173
npm test                 # 核心解析、排版与平台回归测试
npm run security:check   # 安全与敏感信息扫描
npm run test:adaptive    # Playwright 多视口与自适应布局测试
npm run test:concert     # 演出计划与舞台端到端测试
npm run build:web        # 生成静态网页 dist/web
npm run dev:desktop      # Tauri 桌面开发模式
npm run build:desktop    # 构建当前平台桌面安装包
npm run export:android   # 导出独立 Android Studio 工程
```

| 目录 | 说明 |
|---|---|
| `web/` | 公共前端界面、简谱/五线谱排版与音频合成引擎 |
| `platform/` | 浏览器、Android、桌面端平台桥接层 |
| `android/`、`desktop/` | Capacitor 8.5 Android 外壳与 Tauri 2 桌面外壳 |
| `scripts/`、`tests/` | 构建打包、安全检查与自动化回归测试 |

<details>
<summary>原生端编译环境与发版说明</summary>

- **Android 构建**：需要 JDK 21、Android SDK 36、NDK `27.3.13750724` 与 Rust stable（`rustup target add aarch64-linux-android x86_64-linux-android`），在 `android/` 下执行 `./gradlew :app:assembleDebug`（自动同步 `web/` 资源）。
- **桌面端构建**：需要 Rust stable，以及 macOS Xcode Command Line Tools 或 Windows MSVC / Windows SDK。
- **附加构建脚本**：`npm run build:faust`（重编 DSP）、`npm run build:audition`（离线音色试听页）、`npm run build:checker`（AI 自检用简谱校验器）。
- **发版流程**：版本号统一在 `project.json` 维护；更新 `version`、`androidVersionCode` 与 `docs/releases/v版本号.md` 并推送 `v版本号` 标签后，GitHub Actions 按平台并行构建、签名并逐个发布。

</details>

## 许可证

自有代码采用 [GPL-3.0-only](./LICENSE) 许可；第三方库、字体与参考资料声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。用户导入和编辑的乐谱归用户所有，不受本软件许可证约束。欢迎通过 [GitHub Issues](https://github.com/Wonwayshon/jianpu-workbench/issues) 提交建议或反馈问题。
