# 自适应谱面显示设置

## Goal

按用途重排转谱和演奏视图的显示设置，宽屏两列、窄屏单列，验证单声部与多声部。

## Requirements

- 按排版、显示声部、读谱标记、二胡分组。适配转谱和全屏显示弹窗，窄屏保留抽屉。
- 转谱保存菜单新增新建乐谱，和谱库共用清空确认，未关联存档时也可用。

## Acceptance Criteria

- 单声部、多声部和空谱可用，窄屏无横向溢出。取消新建保留工作台，确认进入空白谱文，原存档不变。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
