# 对照编辑的 AI 改谱侧栏

## Goal

根据写法规则与谱文预览并局部应用改稿

## Requirements

- 从对照编辑右侧唤出改谱助手。支持选中文本、跨行选区和触屏指定行范围。
- 用户发起后将当前要求、写法规则、选区位置和完整谱文交给已配置模型，支持复制提示词。

## Acceptance Criteria

- 预览原文和候选谱文，通过解析后手动应用，保留选区外的内容。
- 关闭、取消、文稿过期和非法回复都不会误改谱文。验证桌面与窄屏。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
