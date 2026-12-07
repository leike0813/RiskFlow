## Why

工程负责人可以通过上级区段权限读取 N06 子区段，但处置列表遗漏任务，精确详情与预警关系也返回 422。从列表和深链应能打开当前有权查看的处置任务。

## What Changes

- 处置任务目录及精确读取复用当前区段覆盖关系，包含权限范围内的下级区段。
- 从任务登记记录定位实际区段，并以当前权限签发后续关系读取所需的授权。

## Capabilities

### Modified Capabilities

- `domain/warning-tasks-and-in-app-notification` 的处置任务目录、版本定位、详情及关系读取。

## Impact

涉及 PostgreSQL 处置读取、C06 当前区段覆盖及既有 PostgreSQL 回归用例。复用可见性与授权逻辑，无公开接口、依赖或迁移变更。
