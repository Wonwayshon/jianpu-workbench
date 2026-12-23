# 修复三位数速度在播放设置中被截断

## Goal

检查 WebKit 中的数字输入框、独立节拍器和窄屏显示

## Requirements

- 播放设置和独立节拍器的三位数速度应完整显示，保留现有输入与微调功能。

## Acceptance Criteria

- [x] 在 WebKit 和 Chromium 复测 166、240 和窄屏，检查播放条同步与控件间距。

## Results

WebKit 和 Chrome 在 1280、390、320 px 宽度验证手动输入 80/100/166/176/240、方向键、微调和速度标签。npm test 38/38 通过，安全检查无问题。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
