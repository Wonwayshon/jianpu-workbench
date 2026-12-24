# 笛调之间 · Jianpu Workbench

[![最新版本](https://img.shields.io/github/v/release/Wonwayshon/jianpu-workbench?style=flat-square)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![Android 8.0+](https://img.shields.io/badge/Android-8.0%2B-30865c?style=flat-square&logo=android&logoColor=white)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![桌面版 · macOS 与 Windows](https://img.shields.io/badge/Desktop-macOS%20%7C%20Windows-485b75?style=flat-square)](https://github.com/Wonwayshon/jianpu-workbench/releases/latest)
[![网页版](https://img.shields.io/badge/Web-在线使用-087e8b?style=flat-square)](https://wonwayshon.github.io/jianpu-workbench/)
[![Material 3](https://img.shields.io/badge/UI-Material%203-6850a4?style=flat-square&logo=materialdesign&logoColor=white)](https://m3.material.io/)
[![许可证 · GPL-3.0-only](https://img.shields.io/badge/License-GPL--3.0--only-2463a0?style=flat-square)](LICENSE)

面向民乐与管乐爱好者的跨平台曲谱工作台：把图片或 PDF 曲谱转成**可编辑、可转调、可试听、可打印**的简谱与五线谱，并集成调性换算、指法表、节拍器、调音器与谱库管理。

网页、Android、macOS、Windows 共用同一套乐谱引擎，日常读谱与练习工具**完全离线可用**。

---

## 快速安装

前往 [GitHub Releases](https://github.com/Wonwayshon/jianpu-workbench/releases/latest) 下载对应版本，或直接打开[在线网页版](https://wonwayshon.github.io/jianpu-workbench/)：

| 平台 | 怎么装 / 怎么用 |
|---|---|
| **Android 8.0+** | 主流手机和平板选 `arm64-v8a`；x86_64 模拟器选 `x86_64`；不确定架构选通用版。应用内可在「设置 → 检查更新」升级。 |
| **macOS 13+** | Apple Silicon 设备下载 arm64 DMG，拖入「应用程序」。首次打开若提示未公证，在系统「隐私与安全性」中允许即可。 |
| **Windows** | 运行 Release 中的 Windows 安装程序（需系统自带 WebView2 运行时）。 |
| **网页 / iPhone / iPad** | 直接访问[网页版](https://wonwayshon.github.io/jianpu-workbench/)；iOS 可在 Safari 分享菜单点「添加到主屏幕」离线使用。 |

<details>
<summary>进阶：校验安装包构建来源（GitHub CLI）</summary>

支持构建来源证明的 Android APK、macOS DMG / ZIP 与 Windows 安装包均可独立核验（替换文件名与版本号）：

```sh
gh attestation verify "安装包文件名" \
  --repo Wonwayshon/jianpu-workbench \
  --signer-workflow Wonwayshon/jianpu-workbench/.github/workflows/release.yml \
  --source-ref refs/tags/v版本号 \
  --deny-self-hosted-runners
```

</details>

---

## 核心功能

- **识谱与校对**：支持图片、扫描 PDF、文字 PDF 识谱；可接 DeepSeek 等视觉模型 API，也可零配置复制提示词借用任意外部 AI 读图。
- **简谱 / 五线谱 / 固定调互转**：随时切换原调简谱、固定调音名谱（1=C，方便长笛等固定调乐器）与五线谱；支持**保持音高改写数字**或**移到新调保持数字**，并支持曲中分段转调。
- **总谱与分谱**：支持多声部排版、按乐器筛选、独立静音与音色混音；扬琴等双谱表声部自动归组，空声部自动收拢。
- **试听与演奏**：内置多种乐器音色试听、逐拍跟随、单抽小节练习、对照编辑（左谱右文同步定位），以及全屏单/双页演奏视图。
- **民乐与管乐辅助**：竹笛 / 篠笛调性换算与实测校准，竹笛 / 篠笛 / 长笛 / 哨笛 / 陶笛五种指法表（支持双击试听），节拍器、调音器、二胡定弦与指法/弓法标注（Android 与桌面支持悬浮窗）。
- **谱库与跨设备**：本地存档、历史版本与回收站、二维码 / 短分享码传谱、局域网「曲谱发送」（兼容 LocalSend）、图片/PDF 拼版增强，以及 ZIP 备份与 WebDAV 同步。

---

## 怎么用（上手指南）

### 1. 把图片或 PDF 变成可编辑简谱

有两种方式，**没有 API 也能免费用**：

- **方式 A · 借用任意外部 AI（零配置推荐）**
  1. 打开「转谱 → 导入 / 识别」（多页 PDF 先到「谱库 → 导入识别」勾选要识别的页码）。
  2. 选好「分谱 / 总谱」和「简谱 / 五线谱」，点 **复制提示词**。
  3. 打开你常用的读图 AI（如 DeepSeek、豆包、ChatGPT、Gemini 等），发原谱图片 + 粘贴提示词。
  4. 复制 AI 返回的整段谱文（保留 `@` 开头的指令行），回到「转谱」粘贴即可实时排版试听。
- **方式 B · 应用内直连视觉模型 API**
  1. 在「设置 → 识谱模型」选择 **DeepSeek** 预设（官方 `https://api.deepseek.com` + `deepseek-flash`）填入自己的 API Key，或选择「其他」填任意 OpenAI 兼容视觉接口。
  2. 在「导入 / 识别」中选图，点 **开始识别**，完成后对照原图核对音高、升降号与节奏。

> 手机端在「转谱」页点右上角图标可快速导入；导出、单抽练习、新建乐谱与谱面说明收纳在右上角 `⋮` 菜单中。

### 2. 手写 / 校对简谱的常用语法

在「谱文」视图可直接打字修改，底部符号栏支持点按插入。一段标准示例：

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
| **谱头与换调** | `@title` `@key 1=G` `@time 3/4` `@tempo 96` | 独占一行；曲中换调/换拍/换速直接插在对应小节前（开头速度在底栏查看，曲中换速保留在谱面） |
| **分页与小节号** | `@page 2` `@measure 17` | 手动分页或指定下一小节编号 |
| **多声部总谱** | `@part 笛 · 竹笛` + `[笛] 1 2 3 4 \|` | 先声明声部，音符行以 `[简称]` 开头；如 `扬琴上谱表声部一` 会自动归组 |
| **力度与二胡** | `5!p` `5!f` `5[外二⊓]` `5[-]` | 强弱记号、手动指定二胡弦/指/弓法或隐藏该音标注（也可直接点谱面小字修改） |

更多细则可在转谱页「谱文 → 写法速查」中查看并一键载入示例。

### 3. 读谱、转调、试听与练琴

- **切换视图**：顶部一键切换 `简谱`、`五线谱`、`谱文`、`原谱`。
- **转调与固定调**：点 `调` 菜单可切到「音名谱（固定 1=C）」或转到任意目标调；确认改谱后可点「更改谱面」写回谱文。
- **对照编辑 & 演奏视图**：底栏提供**对照编辑**（一边看排版一边逐行改错，点击音符直接高亮对应行）与**演奏视图**（全屏单/双页翻页或连续滚动，支持沉浸演奏模式）。
- **单抽练习**：点「单抽练习」（手机在 `⋮` 菜单内）勾选不熟的小节，单独降速循环跟练。
- **显示选项**：点 `显示` 可开关小节号及间隔、节拍线、合并空小节、反复记号配色、二胡指法/定调以及总谱声部筛选与混音。

### 4. 导出 PDF 与打印

在「转谱 → 导出 → 导出 PDF / 打印」（手机在 `⋮` 菜单内）打开导出预览：

- 顶部直接选择**记谱法、调性与模板**，预览区以谱面为主；
- 细项按**版式与分页、谱面标记、字体与字号**分组折叠（总谱额外提供**导出声部**），切到五线谱时会自动隐藏不适用的简谱项；
- 无论当前界面是深色还是自定义主题色，导出 PDF 始终保持**白底黑字**清晰可打印。

### 5. 乐器工具与日常辅助

在底部「工具」或左侧栏可进入：

- **调性换算**：输入曲谱标注的竹笛调与筒音指法，自动推算乐曲原调并推荐对应的七孔篠笛本数；支持自定义孔位与用调音器实测校准，一键带入转谱。
- **指法表**：内置**竹笛、篠笛、长笛、哨笛、陶笛**五套指法表；支持双击试听对应音高。
- **节拍器 & 调音器**：支持点拍测速（TAP）、多拍号、首拍重音、多种分拍型与实时测音指针。
- **二胡定弦**：各常用调空弦与把位速查；Android、macOS 与 Windows 可开启**弦法悬浮窗**置顶看谱。
- **识谱练习**：用黑白钢琴键答题训练视奏，支持升降音与八度切换。
- **PDF 编辑**：合并现有 PDF 或把手机拍的曲谱照片批量拼版为 PDF，支持裁切、旋转、去噪/超分辨率谱面增强、手写批注与水印。

### 6. 存档、备份与跨设备传谱

- **谱库管理**：点击「存入谱库 / 保存」会把原文件、谱文、调号和校对状态一起存入本机；每次修改自动保留最近 3 个历史版本，误删可在「回收站与历史版本」找回。
- **手机/电脑互传**：
  - **二维码 / 短分享码**：在存档详情生成二维码或复制分享码，另一台设备点「谱库 → 扫码导入」即可导入（保留手改二胡指法）。
  - **局域网收发**：打开「工具 → 曲谱发送 → 开启局域网收发」，可在同一 Wi-Fi 下与另一台笛调之间或 **LocalSend** 互传 PDF 与图片。
- **备份与云同步**：在「谱库 → 管理」或「设置 → 谱库与同步」中导出含原文件的 **ZIP 备份**，或配置 **WebDAV**（如坚果云等）同步谱库。

---

## 数据与隐私

- 曲谱排版、转调、试听、指法表、节拍器、调音器与谱库全部在**本机离线运行**；数据存在当前设备/浏览器本地，卸载、清除数据或换设备前请先导出 ZIP 备份或开启 WebDAV 同步。
- 仅在你主动使用对应功能时联网：图片识谱将所选图片与提示词发往你配置的服务商；WebDAV 同步发往你的网盘；检查更新访问本项目 GitHub Releases。
- Android 使用系统 Keystore、桌面使用系统凭据库保存 API Key 与网盘密码，网页版仅保留在当前会话；备份 ZIP 与二维码均不含任何密钥。

---

## 本地开发与构建

界面规范、色彩角色与响应式布局见 [DESIGN.md](DESIGN.md)。需要 **Node.js 22+**（构建原生端另需下述工具链）：

```sh
npm ci
npm run dev              # 本机预览 http://127.0.0.1:4173
npm test                 # 全部核心与平台回归测试
npm run security:check   # 安全与敏感信息扫描
npm run test:adaptive    # Playwright 多视口与自适应布局测试
npm run build:web        # 生成静态网页 dist/web
npm run dev:desktop      # Tauri 桌面开发
npm run build:desktop    # 构建当前平台桌面安装包
npm run export:android   # 导出独立 Android Studio 工程
```

| 目录 | 说明 |
|---|---|
| `web/` | 公共前端界面、乐谱解析/排版与音色引擎 |
| `platform/` | 浏览器、Android、桌面平台桥接适配 |
| `android/`、`desktop/` | Capacitor 8.5 Android 外壳与 Tauri 桌面外壳 |
| `scripts/`、`tests/` | 构建打包、安全扫描与自动化回归测试 |

<details>
<summary>原生端环境、指法改善资料与发布签名说明</summary>

- **Android 构建**：需要 JDK 21（HotSpot）、Android SDK 36、NDK `27.3.13750724` 与 Rust stable（先执行 `rustup target add aarch64-linux-android x86_64-linux-android`），在 `android/` 下执行 `./gradlew :app:assembleDebug`（会自动同步 `web/` 资源）。
- **桌面构建**：需要 Rust stable，以及 macOS Xcode Command Line Tools 或 Windows MSVC / Windows SDK。
- **轻量化音色与检查器**：`npm run build:faust`（编辑 DSP 后重编）、`npm run build:audition`（导出离线试听页）、`npm run build:checker`（导出供 AI 自检的简谱检查器）。
- **二胡指法改善资料**：在「设置 → 开发者选项」可按曲目导出仅含提示词、开发者码（`DTZJD1:`）与离线解码工具的改善 ZIP（不含原图/PDF），用于对比手改前后指法。
- **版本与发布签名**：版本统一在 `project.json` 维护；发布时更新版本、递增 `androidVersionCode`、补充 `docs/releases/v版本号.md` 并推送 `v版本号` 标签，由 GitHub Actions 自动测试并构建三端安装包。桌面自动更新密钥通过 `npx tauri signer generate` 生成，公钥放仓库变量 `JIANPU_UPDATER_PUBLIC_KEY`，私钥与口令放 Secrets（`TAURI_SIGNING_PRIVATE_KEY` / `TAURI_SIGNING_PRIVATE_KEY_PASSWORD`）；Android 签名通过 `ANDROID_KEYSTORE_BASE64`、`ANDROID_STORE_PASSWORD`、`ANDROID_CERT_SHA256` Secrets 注入。

</details>

---

## 许可证

自有代码采用 [GPL-3.0-only](LICENSE) 许可；第三方库、字体与参考资料的版权声明见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。用户导入和编辑的乐谱归用户所有，不受软件许可证约束。欢迎在 GitHub Issues 反馈问题（建议附带版本号、平台与最小复现谱文）。
