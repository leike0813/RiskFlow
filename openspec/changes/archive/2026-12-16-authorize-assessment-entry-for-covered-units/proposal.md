## Why

成员获授工程根空间，Web 评估入口的默认授权只列根空间，已登记的子空间事件及适用性目录被拒。拒绝后无法切回风险列表。

## What Changes

在单元评估入口解析当前访问空间，再按会话决定实际权限。风险来源切换常驻。

## Capabilities

### Modified Capabilities

- `risk-assessment/engine` 细化父空间成员的评估入口。

## Impact

RA-S1。涉及 HTTP 宿主与待评估队列。无新依赖或迁移。
