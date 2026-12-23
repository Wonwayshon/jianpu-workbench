# 整理简谱谱头与反复房子排版

## Goal

合并谱头参数，隐藏八度提示，抬高反复房子并验证防碰撞和对照编辑。

## Requirements

- 谱头紧凑显示调号、拍号，省略开头 BPM 和八度说明，保留曲中换速。
- 反复线用镜像粗细线和对称双点，保留相邻段配色。
- 抬高一、二房子并避让小节号。重组导出面板，保留原有样式、声部与分页功能。

## Acceptance Criteria

- [ ] 晴雯曲谱头、对照编辑、反复标记核对。
- [ ] 明暗、窄宽布局及 PDF 导出回归。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
