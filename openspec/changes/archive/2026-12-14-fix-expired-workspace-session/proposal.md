## Why

广白首次工程登记在登录过期后被误报为找不到目标，用户看到了内部错误码和请求编号，无法判断能否重提。

## What Changes

- 恢复工程读写的会话失效语义，登录页提示重新登录。
- 共享错误提示使用中文给出处理办法，保留允许的重试。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/web-shell-interaction-primitives`：会话恢复与错误呈现。

## Impact

工程适配器和 Web 壳层负责。沿用 HTTP、权限和审计契约。关联 RI-S14、RA-S1，无新依赖或迁移。
