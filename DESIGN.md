---
name: 笛调之间
description: 面向乐谱整理、读谱和练习的紧凑工具界面
colors:
  accent: "#4F46E5"
  canvas: "#F6F7F9"
  surface: "#FFFFFF"
  control: "#F2F3F6"
  ink: "#0F1115"
  muted: "#5B616E"
  line: "#E7E9EE"
typography:
  headline:
    fontSize: "26px"
    fontWeight: 700
    lineHeight: 1.3
  body:
    fontFamily: "-apple-system, BlinkMacSystemFont, SF Pro Text, PingFang SC, Noto Sans SC, Microsoft YaHei, sans-serif"
    fontSize: "15px"
    fontWeight: 400
    lineHeight: 1.6
  compact-label:
    fontSize: "13px"
    fontWeight: 500
    lineHeight: 1.3
rounded:
  control: "10px"
  menu: "12px"
  panel: "16px"
spacing:
  action-gap: "6px"
  control-inline: "12px"
  section: "16px"
components:
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.surface}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "6px 12px"
  button-secondary:
    backgroundColor: "{colors.control}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    height: "40px"
    padding: "6px 12px"
  toolbar-control:
    height: "36px"
    rounded: "{rounded.control}"
    typography: "{typography.compact-label}"
  panel:
    backgroundColor: "{colors.surface}"
    rounded: "{rounded.panel}"
---

# 笛调之间设计系统

## Overview

谱面是工作区的中心。笛调之间用中性底色、清楚的分隔线和单一主题色区分纸张、工具和状态。Apple HIG 为操作层级、触控和窗口布局提供参考。这套规范适用于项目共用的 Web 界面。

## Colors

Material Color Utilities 以用户选择的主题色生成浅色和深色方案。Material Web 直接读取 `--md-sys-color-*`。谱面编辑器、列表和自定义工具在 `web/appearance.css` 中把同一套角色映射到现有的表面、文字、描边和选中色。主按钮使用 primary/on-primary，选中控件使用 secondary-container/on-secondary-container。纸张与导出预览按实际输出的底色显示。[Material 3 色彩角色](https://m3.material.io/styles/color/roles)

## Typography

沿用系统字体。页码、时长和滑块读数使用等宽数字。

## Layout

共用界面使用 Material Web。导航随窗口变化：600 px 以下用底部导航，600 px 起用图标侧栏，至少 1200 × 600 px 可展开抽屉。页面按内容区域的剩余宽度决定分栏。设置达到 700 px 时同时显示分类和详情；练习与调音等工具达到 740 px 时显示辅助面板；指法和谱库达到 800 px 时并排显示选中项详情。同一份控件在调整窗口时保留选择和输入。设计依据见 [Compose 自适应标准布局](https://developer.android.com/develop/ui/compose/layouts/adaptive/canonical-layouts?hl=zh-cn)。

- **转谱**把导入、存档留在工作区入口，格式、转调和显示选项靠近谱面。
- **图片转 PDF**把页序放在缩略图栏，方向、图片与水印工具靠近画布，导出是主要操作。
- **演奏**尽量把空间留给谱面。全屏保留翻页、退出和常用播放控制，工具展开时也要检查对谱面的遮挡。

工具页按任务分组。节拍器把速度输入与点拍放在一起，开始按钮贴近拍点，分拍可并列显示。指法表优先展示查表入口，调音器优先显示仪表。曲谱发送分开发送和接收，PDF 编辑在空页面内提供创建入口。

## Elevation & Depth

常驻界面使用实色面板和分隔线。纸张、弹窗与悬浮窗口用阴影表达高低层级。普通编辑在当前工作区展开，需集中处理的确认和输入使用弹窗。

## Shapes

文本输入和列表选项使用 10 px 圆角，下拉入口使用胶囊形细描边，弹出菜单使用 12 px，独立内容卡、谱面外框与悬浮播放条共用 16 px 面板圆角（`--app-panel-radius`）。分段组只在首尾使用胶囊圆角。

## Components

- **组件来源**。Web、桌面和 Android 共用随包离线加载的 Google Material Web。宽侧栏用导航抽屉和列表项，窄侧栏与手机底栏共用四个导航项。桌面菜单键固定在左上，设置固定在左下，长工具列表单独滚动。工具间导航用下划线标签。页内乐器、记谱法、视图和模式切换使用官方单选分段按钮组。新增通用控件直接使用官方元素，按需打包入口在 `scripts/build.mjs`，主题和密度在 `web/material.css`。琴键、指孔、谱面编辑和可拖动抽屉保留音乐工具需要的交互。[Material Web](https://material-web.dev/)
- **选择**。勾选多个项目使用 `md-checkbox`，成组选择时用 `indeterminate` 表达部分选中。即时启停使用 `md-switch` 和它的 `selected` 属性。工具导航用 `md-tabs`，页内互斥视图用 `md-outlined-segmented-button-set`。调名和指法等平铺数据选项使用可换行的单选按钮组。
- **表单与菜单**。常规选择用 `md-outlined-select`。字体、摄像头等动态列表共用 `app-option-select`，保留同步的选项数据，由官方下拉组件渲染触发器和菜单。谱库搜索使用带放大镜的浅底搜索框，键盘聚焦时显示主题色外圈。共用圆角描边触发器和细线向下箭头，识谱练习保留字段标签。菜单文字统一左对齐，选中标记放在行尾，说明另起一行。普通文本、密码、数字和多行设置用填充式 `md-filled-text-field`，确认和命名使用 `AppDialogs`。
- **操作与密度**。每个操作区用一个 `md-filled-button` 突出主动作。其余操作按层级使用 tonal、outlined、text 或 icon button。触发标记按交互类型区分：原地展开的下拉菜单与选择框带尾部向下箭头 `⌄`（溢出菜单用 `⋮`）；打开弹窗或独立设置面板的入口不带 `⌄`，设置类配前导语义图标；直接执行或切换模式的按钮不带 `⌄`，以填充层级区分主次。用 `data-controls="standard"` 和 `data-controls="compact"` 统一行内密度，设置入口使用带标题和辅助文字的 `md-list-item`。
- **触控热区**单独量实际可点击范围。Apple 建议按钮至少 44 × 44 pt，Android 建议触控目标至少 48 × 48 dp。本项目在有触屏的设备上按 48 × 48 CSS px 设计常用操作，鼠标布局可使用 36–40 px 高的控件。按钮底色可以更紧凑，点击范围留在控件容器内。空间紧张时优先换行或重新分组。[Apple · UI Design Dos and Don’ts](https://developer.apple.com/design/tips/) · [Android · Touch targets](https://developer.android.com/guide/topics/ui/accessibility/apps#touch-targets)
- **工具栏**按操作对象分组，常用命令就近显示。熟悉的图标可单独使用，同时提供可访问名称和鼠标提示。窄屏菜单优先收纳低频操作。[Apple HIG · Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)
- **分段选择**用于少量互斥状态，例如简谱／五线谱、单个／平铺。标签居中，选中时使用主题浅底和较粗字重。按选中态的文字宽度预留空间。同一窗口内切换时，外框和分隔线位置固定。窄屏可给长标签多分一列。分段等高，标签简短，选中态同步可见样式和 `aria-pressed` 或 `aria-selected`。较长的选项列表使用带标签的下拉框。[Apple HIG · Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)
- **输入与反馈**保留标签、按下和键盘焦点样式。识别、导出等较长任务在原处显示进度，错误提示给出可采取的动作。拖动排版同时保留可点按或键盘操作的入口。[Apple HIG · Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- **设置列表**整行可点击，带摘要的行至少 48 px。钢琴键、主播放键和工具导航保持各自的操作面积。

## Do's and Don'ts

- 复用 `web/modern.css` 的控件变量。同组间距默认 6 px，按钮水平内边距默认 12 px。
- 验收手机触控、平板横竖屏和桌面窗口缩放。检查热区是否重叠，键盘焦点是否可见，深浅模式下的选中状态是否清楚。
- 修改共享控件后走一遍转谱、谱库、练习、设置和图片转 PDF。宽屏检查画布是否填满剩余区域，演奏模式检查谱面遮挡。
