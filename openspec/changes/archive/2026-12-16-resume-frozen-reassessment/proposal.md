## Why

隔离环境已完成重评评分和处置模型任务，父运行恢复时丢失重评入口，导致拒绝原子运行并阻断反馈。

## What Changes

恢复时从原运行读取已登记重评入口。

## Capabilities

### Modified Capabilities

- `domain/module-interfaces-events-workflows` 重评等待后的任务续办。

## Impact

仅 Worker 运行时及现有测试。无迁移、依赖或公开接口变化。
