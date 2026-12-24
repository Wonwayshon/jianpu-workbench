# 补充 Material 3 页面切换与演奏视图动效

## Goal

遵循 Material 3 Motion 规范（Emphasized Decelerate、Fade Through、Shared Axis X/Z），为主导航切页、工具子标签切换、页内分段视图、全屏演奏/对照编辑打开与退出、沉浸演奏模式切换及翻页补充流畅克制的原生动效，同时完整尊重 `prefers-reduced-motion: reduce`。

## Requirements

- 在 `web/controls.css` 定义 M3 缓动变量（`--m3-ease-decel: cubic-bezier(.05,.7,.1,1)`），补充全屏查看器（`#scoreViewer`）、沉浸退出键（`#performExit`）、悬浮播放条（`#floatPlayer`）及页内子视图（谱面视图、谱库子视图、设置分类/详情）的进入动效。
- 在 `web/navigation.js` 中为 `showTab` 补充动效：顶级页面切换使用 M3 Fade Through（轻淡入上浮），同组乐器工具之间按顺序使用 M3 Shared Axis X（左右方向滑入），复用同一路径替代手势滑动里的重复动画逻辑。
- 在 `web/score-view.js` 中为进入/退出沉浸演奏模式（`setPerform`）、全屏翻页（`showPage` 按前进/后退方向滑入）和关闭全屏返回工作台（`closeViewer`）补充原生 Web Animations 过渡。
- 重排手机端（`< 600px`）对照编辑与演奏视图顶栏（`.viewer-bar`）：关闭键左置为标准 M3 全屏顶栏锚点，第一行放导航/翻页/播放或编辑来源，第二行放紧凑谱面选项（简谱/五线谱、调性、显示），消除 320–599px 按钮大小不一与奇怪折行。
- 改进移动端底部抽屉手势物理（无起手跳变、向上橡皮筋阻尼、平滑瞬时速度与动量预测、遮罩透明度联动），补充导入乐谱 ↔ 图文教程横向过渡动效。
- 消费 Android `WindowInsets` 消除系统栏与 WebView 安全区双倍留白；排查并修复横向滚动条与分段按钮组隐式纵向滚动（`overflow-y: hidden` + `::after` 裁剪）。
- 清理死代码与废测试：删除未引用副本 `tests/ai-score-checker/cli-body.cjs` 与 `tests/full-score/cli-prompt.txt`、修复 `tests/ai-score-checker/tests.cjs` 临时目录泄漏、删死 CSS 规则与重复 `@keyframes`、抽取 `AppControls.animate` 与 `clearDragVars`。
- 所有动画均在 `prefers-reduced-motion: reduce` 时禁用，不阻塞焦点管理或 DOM 状态切换，保持测试与无障碍兼容。

## Acceptance Criteria

- [x] 主导航切页、工具子标签切换、谱面/谱库/设置子视图切换均有流畅无闪烁的 M3 过渡动画。
- [x] 打开/关闭全屏演奏视图与对照编辑、切换沉浸演奏模式、左右翻页均有清晰自然的动效反馈。
- [x] `npm test`、`npm run security:check`、`npm run test:adaptive`、`codegraph sync` 全部通过，且 Android 模拟器更新包正常运行。
