# 保留 Android 通用安装包

## Goal

同时发布通用与两种架构 APK，兼容旧更新器

## Requirements

- 保留原名通用 APK 并首先上传，继续生成 arm64-v8a 和 x86_64 单架构包。

## Acceptance Criteria

- [x] 三包签名、架构与版本一致性通过检查。旧版取首个 APK 时取得通用包，新版优先按设备选择。

## 验证

三包本地签名通过。使用 v1.23.55 与当前更新器代码读取本地构造的发布列表，旧版均命中通用包，新版分别选中 arm64-v8a 和 x86_64。38/38 测试通过，安全扫描零发现。未触发远程发布。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
