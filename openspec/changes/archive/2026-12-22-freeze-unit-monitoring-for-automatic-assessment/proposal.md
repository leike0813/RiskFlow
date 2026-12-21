## Why

单元启动只转发清洗附带的单个监测引用。即使本单元已有合格观测，自动评估也可能缺少整轴评分依据。

## What Changes

单元启动事务按绑定、权限和时效选定评估快照，复用现有多引用评估上下文。

## Capabilities

### New Capabilities

### Modified Capabilities

- `identification/graph` 在单元启动时冻结自动评估的监测依据。

## Impact

涉及单元准备快照、PostgreSQL 单元启动和回归测试。无需迁移或新增依赖。
