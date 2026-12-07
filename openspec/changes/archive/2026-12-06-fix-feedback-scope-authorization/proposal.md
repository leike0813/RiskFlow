## Why

反馈提交已取得复评和相应区段的当前授权，入口仍把复评的业务区段版本与授权修订直接比较，导致正式反馈无法登记。

## What Changes

- 反馈按当前授权证明已完成复评及启动后续分段。
- 广白 v3 沿原执行、补测、复评和预测补交反馈，并核验绝对偏差。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/human-decision-and-feedback-command-wiring`：反馈区分业务区段与当前授权修订。

## Impact

调整 C41 下游授权校验及 PostgreSQL 回归。沿用现有命令、版本、事务与审计。
