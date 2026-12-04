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

语义色见 `web/modern.css` 与 `web/appearance.css`。主按钮用 `--accent` 与 `--on-accent`，选中控件用 `--accent-soft` 与 `--accent-ink`，并配合字重、边框或勾选标记。错误和警告保留文字说明。纸张与导出预览按实际输出的底色显示。[Apple HIG · Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)

## Typography

沿用系统字体。页码、时长和滑块读数使用等宽数字。

## Layout

布局随实际窗口宽高变化。手机用底部导航，600 px 起用侧栏，900–1099 px 使用窄侧栏，宽至 1366 px 的竖屏也使用窄侧栏，更宽的横屏恢复用户偏好。宽屏把页列表或设置放在侧边，谱面占用剩余宽高。预览、缩略图各自滚动。窄窗口允许工具分组换行或将低频项收入菜单，保留常用入口。触屏平板同时考虑触控、鼠标和键盘。[Apple HIG · Layout](https://developer.apple.com/design/human-interface-guidelines/layout) · [Designing for iPadOS](https://developer.apple.com/design/human-interface-guidelines/designing-for-ipados)

- **转谱**把导入、存档留在工作区入口，格式、转调和显示选项靠近谱面。
- **图片转 PDF**把页序放在缩略图栏，方向、图片与水印工具靠近画布，导出是主要操作。
- **演奏**尽量把空间留给谱面。全屏保留翻页、退出和常用播放控制，工具展开时也要检查对谱面的遮挡。

## Elevation & Depth

常驻界面使用实色面板和分隔线。纸张、弹窗与悬浮窗口用阴影表达高低层级。普通编辑在当前工作区展开，需集中处理的确认和输入使用弹窗。

## Shapes

药丸形用于短标签与音色选项。按钮、字段和面板按上面的圆角规范。

## Components

- **同一行的控件**由 `web/controls.css` 管理。主界面和独立悬浮窗共用这份样式。表单行用 `data-controls="standard"`（40 px），紧凑工具栏用 `data-controls="compact"`（36 px），触屏两档均至少 44 px。按钮、下拉框、输入和分段选择组按外框对齐，嵌套的按钮行也标注密度。多行卡片、琴键和谱面符号沿用各自布局。
- **选择组件**统一由 `web/controls.css` 绘制。单选字段直接使用原生 `select`，操作菜单用 `AppControls.bindMenu(trigger, panel)`，组件负责箭头、展开状态、互斥、键盘退出和窗口变宽变窄时收起。菜单内容放在 `.menu-wrap` 下的 `.pop-menu`。主题、触控密度和样式在组件层调整。
- **即时开关**用 `label.ui-switch` 包住带有 `role="switch"` 的原生复选框和文字。多选项目保留方形复选框。手机工具导航单行横滑，工具名称保持完整，切换到末端工具时自动露出选中项。
- **按钮**每个操作区突出一个主动作。辅助动作按文字或图标收缩，同组控件按同一视觉高度对齐。普通按钮用 40 px，紧凑工具栏用 36 px。使用底色和字重传达优先级，删除等操作有明确的危险提示。[Apple HIG · Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- **触控热区**单独量实际可点击范围。参考 Apple 的 44 × 44 pt 指南，本项目在触屏布局中把常用独立操作的热区目标定为 44 × 44 CSS px。按钮底色可以更紧凑，点击范围留在控件容器内。空间紧张时优先换行或重新分组。[Apple HIG · Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons)
- **工具栏**按操作对象分组，常用命令就近显示。熟悉的图标可单独使用，同时提供可访问名称和鼠标提示。窄屏菜单优先收纳低频操作。[Apple HIG · Toolbars](https://developer.apple.com/design/human-interface-guidelines/toolbars)
- **分段选择**用于少量互斥状态，例如简谱／五线谱、单个／平铺。分段等高，标签简短，选中态同步可见样式和 `aria-pressed` 或 `aria-selected`。较长的选项列表使用带标签的下拉框。[Apple HIG · Segmented controls](https://developer.apple.com/design/human-interface-guidelines/segmented-controls)
- **输入与反馈**保留标签、按下和键盘焦点样式。识别、导出等较长任务在原处显示进度，错误提示给出可采取的动作。拖动排版同时保留可点按或键盘操作的入口。[Apple HIG · Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility)
- **设置列表**整行可点击，带摘要的行至少 48 px。钢琴键、主播放键和工具导航保持各自的操作面积。

## Do's and Don'ts

- 复用 `web/modern.css` 的控件变量。同组间距默认 6 px，按钮水平内边距默认 12 px。
- 验收手机触控、平板横竖屏和桌面窗口缩放。检查热区是否重叠，键盘焦点是否可见，深浅模式下的选中状态是否清楚。
- 修改共享控件后走一遍转谱、谱库、练习、设置和图片转 PDF。宽屏检查画布是否填满剩余区域，演奏模式检查谱面遮挡。
