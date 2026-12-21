## Context

原运行 070d029e 的两次评估均未收到监测引用。评估准备只接受明确输入。

## Goals / Non-Goals

在启动方一次选定，不改变手动评估、清洗单值、模型、评分或界面。

## Decisions

IP-01 在 unit-preparation.ts 的 inspectUnit 事务选取当前 active 绑定和当前序列修订，按截止、登记时间和标识降序择一。按末个冻结成员相对启动的年龄和策略 maxObservationAgeMs（缺省 windowDurationMs）判断。仅纳入当前可读且来源已在启动授权范围内的快照。workflows/index.ts 的 unitSelection 增加可选 assessmentMonitoringSnapshotRefs，空数组代表已选择但无合格值。postgres-engineering-context-source-registry.ts 从回执读取，历史缺字段时沿用原单值。新运行不隐式把清洗单值当成有效评估输入。

## Risks / Trade-offs

时效短时可能没有合格快照。保留缺项，不放宽策略。用 postgres-engineering-context-source-registry.test.ts 检查空集与重试，在 artifacts/acceptance-2026-12-21/README.md 记录真实启动和评估结果。
