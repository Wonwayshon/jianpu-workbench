# 优化总谱 PDF 自动换行

## Goal

复现红豆曲多声部换行过疏问题，核对与转谱预览一致性

## Requirements

- 以红豆曲截图重构双声部和总谱片段，比较转谱、PDF 预览及实际导出。
- 按可用宽度合并相邻兼容谱行，保留分页、乐理边界和跨声部对齐。

## Acceptance Criteria

- 普通密度的分谱可以排满四小节，密集乐句不挤压或裁切。选中声部和小节编号正确。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
