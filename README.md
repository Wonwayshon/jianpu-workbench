<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./web/assets/logo-dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./web/assets/logo-light.png" />
    <img src="./web/assets/logo-light.png" alt="笛调之间" width="96" height="96" />
  </picture>
  <h1>笛调之间</h1>
  <p>面向民乐与管乐爱好者的跨平台曲谱工作台——把图片或 PDF 曲谱转成可编辑、可转调、可试听、可打印的简谱与五线谱。</p>
  <p>
    <a href="https://wonwayshon.github.io/jianpu-workbench/"><strong>在线网页版</strong></a>
    &nbsp;·&nbsp;
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><strong>下载最新版</strong></a>
    &nbsp;·&nbsp;
    <a href="#上手指南">上手指南</a>
    &nbsp;·&nbsp;
    <a href="./DESIGN.md">设计规范</a>
  </p>
  <p>
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><img src="https://img.shields.io/github/v/release/Wonwayshon/jianpu-workbench?style=flat-square&color=545096" alt="最新版本" /></a>
    <a href="https://github.com/Wonwayshon/jianpu-workbench/releases/latest"><img src="https://img.shields.io/badge/Platform-Android%20%7C%20macOS%20%7C%20Windows%20%7C%20Web-485b75?style=flat-square" alt="支持平台" /></a>
    <a href="./LICENSE"><img src="https://img.shields.io/badge/License-GPL--3.0--only-2463a0?style=flat-square" alt="GPL-3.0-only" /></a>
  </p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/branding/preview-dark.png" />
  <source media="(prefers-color-scheme: light)" srcset="./docs/branding/preview-light.png" />
  <img src="./docs/branding/preview-light.png" alt="笛调之间桌面界面预览" />
</picture>

网页、Android、macOS、Windows 共用同一套乐谱排版与音频引擎；日常读谱、转调、试听、指法表、节拍器、调音器与本地谱库**全部离线可用**。

## 安装与下载

前往 [GitHub Releases](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) 获取最新安装包，或直接打开 [在线网页版](https://wonwayshon.github.io/jianpu-workbench/)。

### Android

最低支持 **Android 8.0（API 26）**：

| 架构 | 适用设备 | 获取方式 |
|---|---|---|
| `arm64-v8a` | 主流手机和平板（体积更小，推荐） | [前往 Releases 下载](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) |
| `x86_64` | x86_64 平板或模拟器 | [前往 Releases 下载](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) |
| 二合一通用版 | 不确定设备架构时选用 | [前往 Releases 下载](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) |

> [!NOTE]
> 安装后可在应用内「设置 → 检查更新」直接检测并升级，无需重复寻找对应架构。

### macOS

支持 **macOS 13+**（Apple Silicon）：

| 架构 | 安装包 | 获取方式 |
|---|---|---|
| Apple Silicon (`arm64`) | `.dmg` 安装镜像 / `.zip` 便携包 | [前往 Releases 下载](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) |

> [!WARNING]
> 由于应用未使用付费 Apple Developer 证书公证，首次拖入「应用程序」打开时，macOS 可能会提示应用「已损坏」或「无法验证开发者」。
>
> 文件本身并未损坏，在终端执行以下命令移除隔离属性即可正常打开：
> ```bash
> xattr -rd com.apple.quarantine "/Applications/笛调之间.app"
> ```

### Windows

| 架构 | 安装包 | 获取方式 |
|---|---|---|
| `x64` | `.exe` 安装程序（需系统自带 WebView2 运行时） | [前往 Releases 下载](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) |

### 网页版 / iPhone / iPad

直接访问 [wonwayshon.github.io/jianpu-workbench](https://wonwayshon.github.io/jianpu-workbench/) 即可使用。

> [!TIP]
> 在 iPhone / iPad 的 Safari 中点击底部分享按钮 →「添加到主屏幕」，即可像原生 App 一样全屏离线使用。

<details>
<summary>进阶：校验安装包构建来源（GitHub CLI）</summary>

所有附带 SLSA 构建来源证明的 Android APK、macOS DMG / ZIP 与 Windows 安装包均可独立核验：

```bash
gh attestation verify "安装包文件名" \
  --repo Wonwayshon/jianpu-workbench \
  --signer-workflow Wonwayshon/jianpu-workbench/.github/workflows/release.yml \
  --source-ref refs/tags/v版本号 \
  --deny-self-hosted-runners
```

</details>

## 核心特性

### 识谱与零配置 AI 校对

支持图片、扫描 PDF 与带文字层的 PDF 识谱。既可在「设置 → 识谱模型」直连 **DeepSeek** 等视觉模型 API，也可以零配置一键复制提示词，借用任意外部读图 AI 生成谱文再粘贴回来实时排版试听。

### 简谱、五线谱与固定调互转

随时在原调简谱、固定调音名谱（`1=C`，方便长笛等固定调乐器）与五线谱之间切换；支持**保持音高改写数字**、**移到新调保持数字**以及曲中分段转调，确认后可直接写回谱文。

「设置 → 谱面偏好」和转谱「显示」共用本机设置。谱面样式、自动换行、乐器名称、段落线、合并空小节、小节号与间隔、节拍线、反复记号配色和二胡辅助会自动保存。演出计划只在添加曲目时复制这些偏好，之后可逐曲调整。

### 多声部总谱与分谱

支持多声部对齐排版、按乐器筛选声部、单声部静音与独立音色混音；扬琴等双谱表声部自动归组，空声部自动收拢，支持合并空小节与反复记号配色。

### 试听、对照编辑与演奏视图

内置多种民族与西洋乐器音色试听、逐拍跟随高亮与**单抽小节循环练习**。底栏提供**对照编辑**（左谱右文同步定位）和**全屏演奏视图**（可进入沉浸模式）。点「谱面」切换简谱、五线谱、调性和阅读方式，也可以调整显示、声部与播放设置。翻页模式支持单页、双页或按方向自动切换。

### 出版级导出与打印

「导出与打印」提供 **出版刻谱 / 紧凑合奏 / 极致紧凑** 三套模板，按「版式与分页、谱面标记、字体与字号」分组折叠调节，支持总谱声部勾选。无论界面处于深色还是自定义配色，导出 PDF 始终保持清晰可打印的白底黑字。

### 民乐与管乐辅助工具箱

- **调性换算**：输入竹笛调与筒音指法，自动推算乐曲原调并推荐七孔篠笛本数，支持实测校准与一键带入转谱。
- **指法表**：内置竹笛、篠笛、长笛、哨笛、陶笛五套指法表，点指法图查看详情，点播放按钮试听。长笛支持左右滑动换音，也可以直接点五线谱选音。
- **节拍器 & 调音器**：点拍测速（TAP）、多拍号重音、分拍型切换与实时测音指针。
- **二胡定弦 & 悬浮窗**：常用调空弦与把位速查，支持自动/手动指法与弓法标注；Android 与桌面端支持置顶悬浮窗。
- **PDF 拼版与增强**：多图/PDF 合并排页，支持裁切、旋转、去噪/超分辨率谱面增强、批注与水印。

### 演出计划

在「演出计划」中新建一场演出，填写时间、地点和备注。点击日历图标后，Android 会请求系统日历确认，其他平台可打开导出的 .ics 文件添加日程。未指定结束时间时，日程默认一小时。

新建或编辑计划时可以创建、复用多个标签。列表可按计划名称、地点、备注、标签、曲目或环节名搜索，还能按时间和标签筛选（多选时需同时包含所选标签）。点击「添加曲目」后，选择「从谱库选择」批量加入曲目，或「新建曲目」输入谱文、添加图片和 PDF。点击「添加环节」编写 Markdown 串词。文稿工具栏支持 H1–H5、项目符号、编号、加粗、斜体、删除线和引用。在行首输入 `/` 或点左侧「＋」插入待办清单、表格、高亮提示、分隔线、链接、本地图片或环节模板。触屏时「＋」移到键盘上方的工具栏。窄屏用「编辑 / 预览」切换，宽屏可切到「对照」。演出时勾选清单会保存到该环节。普通引用以浅色方框显示，「高亮提示」可选重要、说明、提示、注意或警告。点击「排序」编排节目单，点击「开始演出」从第一项开始，或点曲名直接看谱。演出中可打开目录，左右方向键换曲，上下方向键滚动或翻页。翻页模式下可点谱面左、右半屏或横滑来翻页，多张图片可依次翻看。每首曲子分别记住原谱、谱文和显示设置。

排练修改保存在当前设备，独立于普通转谱草稿。通过曲目「更多操作」可以合并、双向覆盖谱文或另存到谱库。合并遇到冲突时先选版本，再编辑最终结果。在「设置 → WebDAV 同步」中开启「同步演出计划」，点「立即同步」即可在设备间同步计划、节目单、显示设置、原谱和手写批注。两端都修改时保留冲突副本，删除与修改冲突时保留修改。谱库 ZIP 备份不含演出计划。点击「导出 PDF」，按曲目勾选文稿、谱文和各份原谱，即可按节目单顺序合成一本 PDF。点谱文右侧的「排版」可单独预览、调整该曲的样式、行距、字体、声部和标记。「应用到本曲」只保存整场 PDF 的排版，不改变排练和演出界面。

### 本地谱库与跨设备传谱

- **谱库与版本保护**：原文件、谱文与校对状态一并本地存档，自动保留最近 3 个历史版本，误删可在回收站找回。
- **二维码 / 局域网互传**：支持二维码与短分享码传谱（保留手改二胡指法），并内置兼容 **LocalSend** 的局域网「曲谱发送」。
- **备份与云同步**：支持导出含原文件的 **ZIP 备份**，或接入 **WebDAV**（如坚果云）多端同步。

## 上手指南

### 把图片或 PDF 变成可编辑简谱

1. 打开「转谱 → 导入 / 识别」（多页 PDF 先到「谱库 → 导入识别」选择页码）。
2. 选择「分谱 / 总谱」和「简谱 / 五线谱」：
   - **借用外部 AI（免费、零配置）**：点 **复制提示词**，将原谱图片与提示词发给任意读图 AI，复制返回的整段谱文（保留 `@` 指令行）粘贴回应用即可。
   - **应用内模型 API**：在「设置 → 识谱模型」选择 DeepSeek 预设或自定义 OpenAI 兼容接口填入 API Key，选图后点 **开始识别**。
3. 使用「对照编辑」核对音高、升降号与节奏，点击「存入谱库」保存。

> [!TIP]
> 手机端在「转谱」页点右上角图标可快速导入；导出、单抽练习、新建乐谱与谱面说明收纳在右上角 `⋮` 菜单中。

<details>
<summary>简谱文本常用语法速查（点击展开）</summary>

```text
@title 练习曲
@key 1=D
@time 4/4
@tempo 80
|: 1 2 3 4 | 5/6/ 5 - 0 | [1. 3 2 1 - :| [2. 3 2 1 - ||
```

| 类别 | 写法示例 | 说明 |
|---|---|---|
| **音高与升降** | `1'` `1,` `#4` `b7` | `'` 高八度、`,` 低八度（可叠加）；`#`/`b` 仅作用于紧随的音 |
| **时值与休止** | `1` `1/` `1//` `1.` `1 -` `0` `X/` | 四分 / 八分 / 十六分、附点、延长线、休止、无固定音高敲击 |
| **连音与装饰** | `(1/ 2/)` `3{1/2/3/}` `<1 3>` `^5/ 6` | 圆弧连线、三连音、双音/和弦、倚音 |
| **小节与反复** | `\|` `\|\|` `\|: ... :\|` `[1.` `[2.` | 小节线、终止线、反复起止、一二房子 |
| **谱头与换调** | `@title` `@key 1=G` `@time 3/4` `@tempo 96` | 独占一行；曲中换调/换拍/换速插在对应小节前（初始速度在底栏查看） |
| **分页与小节号** | `@page 2` `@measure 17` | 手动分页或指定下一小节编号 |
| **多声部总谱** | `@part 笛 · 竹笛` + `[笛] 1 2 3 4 \|` | 先声明声部，音符行以 `[简称]` 开头 |
| **力度与二胡** | `5!p` `5!f` `5[外二⊓]` `5[-]` | 强弱记号、手动指定或隐藏二胡标注（也可直接点谱面小字修改） |

更多细则可在转谱页「谱文 → 写法速查」查看并一键载入示例。

</details>

## 数据与隐私

- 曲谱解析、转调、试听、乐器工具与本地谱库全部**离线运行**，无账号体系，不采集遥测。
- 仅在你主动触发对应操作时联网：图片识谱将图片与提示词发往你配置的模型服务商；WebDAV 同步发往你的网盘；检查更新访问本项目 GitHub Releases。
- Android 通过系统 Keystore、桌面通过系统凭据库保管 API Key 与网盘密码；网页版仅留存于当前会话；ZIP 备份与分享二维码均不包含任何密钥。

> [!NOTE]
> 所有乐谱默认保存在当前设备或浏览器本地。卸载应用、清除浏览器数据或更换设备前，请先导出 ZIP 备份或配置 WebDAV 同步。

## 本地开发与构建

需要 **Node.js 22+**；界面规范、色彩与响应式设计见 [DESIGN.md](./DESIGN.md)。

```bash
npm ci
npm run dev              # 本机预览 http://127.0.0.1:4173
npm test                 # 核心解析、排版与平台回归测试
npm run security:check   # 安全与敏感信息扫描
npm run test:adaptive    # Playwright 多视口与自适应布局测试
npm run build:web        # 生成静态网页 dist/web
npm run dev:desktop      # Tauri 桌面开发模式
npm run build:desktop    # 构建当前平台桌面安装包
npm run export:android   # 导出独立 Android Studio 工程
```

| 目录 | 说明 |
|---|---|
| `web/` | 公共前端界面、简谱/五线谱排版与音色引擎 |
| `platform/` | 浏览器、Android、桌面平台桥接适配 |
| `android/`、`desktop/` | Capacitor 8.5 Android 外壳与 Tauri 2 桌面外壳 |
| `scripts/`、`tests/` | 构建打包、安全扫描与自动化回归测试 |

<details>
<summary>原生端环境、指法改善资料与发布签名说明</summary>

- **Android 构建**：需要 JDK 21（HotSpot）、Android SDK 36、NDK `27.3.13750724` 与 Rust stable（执行 `rustup target add aarch64-linux-android x86_64-linux-android`），在 `android/` 下执行 `./gradlew :app:assembleDebug`（会自动同步 `web/` 资源）。
- **桌面构建**：需要 Rust stable，以及 macOS Xcode Command Line Tools 或 Windows MSVC / Windows SDK。
- **音频与校验工具**：`npm run build:faust`（重编 DSP）、`npm run build:audition`（导出离线试听页）、`npm run build:checker`（导出供 AI 自检的简谱检查器）。
- **二胡指法改善资料**：在「设置 → 开发者选项」按曲目导出仅含提示词、开发者码（`DTZJD1:`）与离线解码工具的改善 ZIP（不含原图/PDF），用于对比手改前后指法。
- **版本与发布签名**：版本统一在 `project.json` 维护；发版时递增版本号与 `androidVersionCode`、补充 `docs/releases/v版本号.md` 并推送 `v版本号` 标签，由 GitHub Actions 自动测试、签名并发布三端安装包。

</details>

## 许可证

自有代码采用 [GPL-3.0-only](./LICENSE) 许可；第三方库、字体与参考资料声明见 [THIRD_PARTY_NOTICES.md](./THIRD_PARTY_NOTICES.md)。用户导入和编辑的乐谱归用户所有，不受软件许可证约束。欢迎通过 [GitHub Issues](https://github.com/Wonwayshon/jianpu-workbench/issues) 反馈问题。
