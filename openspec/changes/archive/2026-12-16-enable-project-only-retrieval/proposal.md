## Why

广白隔离验收的工程知识已经投影，但未配置公共检索时宿主只构造 V1 索引，识别在读取 V2 冻结成员前持续等待。工程质量基准和投影没有共用版本选择。

## What Changes

- 按工程精确绑定的质量基准选择投影，独立装配工程冻结读取。
- 保留公共策略和预算边界、V1 质量检查、历史索引和已冻结输入。

## Capabilities

### New Capabilities

### Modified Capabilities

- `platform/offline-private-deployment-and-operations`：补齐无公共检索时工程投影及重建。

## Impact

仅部署组合与 Worker 检索投影内部接线，复用现有配置和 Schema。无需迁移或新增依赖。
