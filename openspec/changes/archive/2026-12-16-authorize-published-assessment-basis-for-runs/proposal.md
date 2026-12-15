## Why

广白实机中操作员能选中外部事件，获取评分配置时却被要求有手动组装权，评估无法启动。

## What Changes

运行取依据按发起评估授权，手动组装继续独立授权。同步部署和回归用例。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `knowledge/structured-scoring-rules-and-applicable-rule-sets`：明确自动筛选与手动组装的授权边界。

## Impact

影响 ports 动作声明、评估及工程规则组合和测试。无需依赖、数据迁移或角色变更。
