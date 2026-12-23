# 修复装饰记号后紧接降音的解析

## Goal

修复单音与和弦后降号被吞的问题，验证原谱和兼容谱

## Requirements

- 共享装饰记号解析逻辑，识别降音边界，保持未知标记报错及编辑选区位置。

## Acceptance Criteria

- [x] 原版与兼容版解析一致，重音、顿音、力度、和弦、回写和错误提示有回归验证。

## 验证

原谱在第 59 行复现。修复后两版 3078 个音符解析一致，回写再读事件一致。独立校验器未改写输入，零错误。38/38 测试通过，安全扫描零发现。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
