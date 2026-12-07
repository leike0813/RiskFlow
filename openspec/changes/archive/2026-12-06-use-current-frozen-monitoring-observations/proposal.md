# 冻结监测观测取值

## Why

广白 S05 的初报与更正已进入各自截止时刻的监测快照。评估仍因截止时刻没有恰好同秒采样的网格值而终止，无法消费正常迟报的数据。

## What Changes

- 客观监测指标和数值预警消费同一快照内按精确策略选定的最近有效实测观测，保留其真实采样时刻、样本版本和证据。
- 既有监测可用性策略可配置最大观测年龄。未单独配置时以已冻结的快照窗口为界。
- 无可用观测时保留缺值处置，快照网格及特征算法和历史正式评估结果沿用原契约。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/monitoring-batches-snapshots-features`：从不可变快照成员解析有效观测。
- `risk-assessment/engine`：同一有效观测用于客观评分和数值预警。
- `engineering-data/monitoring-workspace`：在计算策略中登记可选的最大观测年龄。

## Impact

涉及监测策略与快照读取契约、PostgreSQL 监测读取、评估引擎和生产适配、监测计算策略表单及相关回归。复用现有策略 JSON、样本成员与权限校验，无数据库迁移和新依赖。
