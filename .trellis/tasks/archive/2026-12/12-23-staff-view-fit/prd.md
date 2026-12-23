# 修复演奏视图五线谱右侧截断

## Goal

按截图与《潘神的笛子》复现并修复演奏视图五线谱裁切。

## Requirements

- 保持原有谱面内容、单双页选择与播放定位。

- 校正速度按钮和精简曲名栏，提供外部 AI 导入图文教程。

- 加速长谱对照编辑，保留逐行对齐和光标位置。整理对照、全屏预览、演奏顶栏，窄屏保留可操作的翻页与播放。

## Acceptance Criteria

- [x] 复测密集小节、切换演奏、窄屏和翻页，确认末音与小节线可见。

- [x] 《潘神的笛子》简谱对照首次打开，WebKit 从 4.44 秒降至 0.74–0.80 秒，Chrome 从 0.79 秒降至 0.44 秒。修改第 261 行后保留光标与滚动位置，426 行完整、408 组最大偏差 0.5px。
- [x] 深浅色、触摸与鼠标布局，320–1292px 对照编辑、翻页、演奏和导入教程。识谱验证使用模拟剪贴板和模拟回复。
- [x] 38/38 suites，Chrome 及 WebKit 自适应测试，安全检查与 git diff --check 通过。未提交、未发布。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
