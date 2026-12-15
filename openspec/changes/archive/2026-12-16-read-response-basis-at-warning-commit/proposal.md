# Proposal

## Why

广白 S03 两条预警已经登记，A7 准备措施却要等 A9 完成后父运行登记子运行。该顺序使受工程规则约束的自动处置无法取得依据。

## What Changes

- 按预警登记时提交的评估事实准备措施，校验和正式提交沿用冻结版本。
- 保留报告的终态要求、三项业务约束与当前权限核验。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/response-recommendation` 规定 RA-S7 在 A6 提交后即可消费本条预警的工程规则依据。

## Impact

工作流负责读取已提交状态，评估负责解析冻结依据，处置传入精确预警。无外部接口、迁移或依赖变更。RI、评分、预警、历史候选和验收数据保持原样。
