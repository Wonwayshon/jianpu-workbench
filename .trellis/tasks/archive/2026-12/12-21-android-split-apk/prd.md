# Android 按架构拆分安装包

## Goal

仅发布 arm64-v8a 和 x86_64 两个独立 APK，匹配更新并验证签名和体积

## Requirements

- Android 发布只生成两个可独立安装的 64 位包。继续使用同一应用标识、签名和版本号。
- 按设备支持的架构选取更新，并为通用版用户提供手动升级入口。

## Acceptance Criteria

- [x] 实测每包只含对应的原生库，比较大小并验证签名。
- [x] 发布清单、证明和校验分别覆盖两个 APK，测试错误架构、资源缺失和通用包回退。

## 验证结果

本地签名 APK 对照为 17,542,721 字节，arm64-v8a 为 15,322,616 字节，x86_64 为 15,453,685 字节。已核对证书、独立原生库和应用升级资源。npm test 38/38 通过，安全扫描零发现。发布流程使用模拟 GitHub 测试，未发版。

## Notes

- Keep `prd.md` focused on requirements, constraints, and acceptance criteria.
- Lightweight tasks can remain PRD-only.
- For complex tasks, add `design.md` for technical design and `implement.md` for execution planning before `task.py start`.
