## Why

广白管理员在预警详情确认时，入口与动作复验均成功。事务只比对直接授权的空间，拒绝了已覆盖的下级空间，确认未写入。

## What Changes

统一确认和关闭对登记空间的判断，保留各自的权限、确切配对和幂等语义。详情使用本地时间和已登记的等级序号，技术编号按模式折叠。

## Capabilities

### Modified Capabilities

- `domain/warning-tasks-and-in-app-notification`（RA-S6～RA-S7）

## Impact

预警 PostgreSQL 适配器与原子区段测试，Web 预警详情、任务详情、任务目录和风险主线。无新增接口、依赖或迁移。
