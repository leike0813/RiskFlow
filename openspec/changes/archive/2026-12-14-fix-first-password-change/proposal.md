## Why

广白空库验收中，管理员首次登录后无法从统一的失败提示判断如何设置新密码。Chrome 实测 14 个字符被拒，页面未说明长度且缺少确认输入，影响工程初始化。

## What Changes

- 首次改密展示长度要求，提交前检查长度和两次输入，区分会话、输入与服务故障。
- 依用户对内部系统的要求，将本地密码最短长度降至 8 个 Unicode 字符，账号创建和重置提示同一规则。复用本地身份校验与会话接口。

## Capabilities

### Modified Capabilities

- `platform/local-identity-project-authorization`：本地密码长度范围为 8～128 个字符。
- `platform/web-shell-interaction-primitives`：首次改密反馈和账号密码长度提示。

## Impact

Web、共享契约和现有身份校验使用同一长度规则。属 RI/RA 共用的登录前置，沿用既有权限和审计。无新增依赖、迁移或 HTTP 字段。
