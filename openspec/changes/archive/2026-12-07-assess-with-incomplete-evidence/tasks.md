# 实施任务

## 1. 冻结证据与确定性评分

- [x] 1.1 IP-01 查询区分当前值与历史观测。运行 `pnpm exec vitest run packages/adapters/test/engineering-data/monitoring/postgres-monitoring-store.test.ts`。
- [x] 1.2 IP-02 排除无证据项、归一权重、实测预警与未判定处理。运行 `pnpm exec vitest run packages/core/test/risk-assessment/engine.test.ts`。

## 2. 保守判断与可见结果

- [x] 2.1 IP-03 既有 Agent 支持有相关证据的缺项，并按已发布最高档处理无有效判断。运行 `pnpm exec vitest run packages/core/test/risk-assessment/scoring.test.ts apps/worker/test/assessment/runtime.test.ts`。
- [x] 2.2 IP-04 双轴暂评和空轴过程结果可读，按版本回放。运行 `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts apps/web/test/api-client-openapi.test.ts`。
- [x] 2.3 IP-01 至 IP-04 使用原局域网实例独立实测有证据缺项、完全无证据、剩余权重和空轴。
