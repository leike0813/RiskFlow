## 1. 前置与统一契约

- [x] 1.1 [IP-00] 用户批准本方案后，先核对资料接入前置change收口与实际检查点，更新施工图基线；核验 `git rev-parse HEAD`、`git status --short` 和对应archive。用户已明确授权本地提交/收口，前置实现8c8ce5d、归档9bc1704；其余改动保留。
- [x] 1.2 [IP-01] 实现双版本预算、turn/loop执行契约与共享额度/结算，保留旧语义；运行 `pnpm exec vitest run packages/core/test/agent-runtime/agent-runtime.test.ts packages/core/test/model.test.ts`。

## 2. 耐久执行与模型边界

- [x] 2.1 [IP-02] 实现C08执行游标/对话引用、原子预留与恢复，新增066/067迁移共用的幂等验证夹具；运行 `pnpm exec vitest run packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/adapters/test/agent-runtime/migration-idempotency.test.ts`，067在3.3完成后复验。
- [x] 2.2 [IP-03] 落实单loop生成上限、端点完整计数、reasoning数字及未知usage结算依据；运行 `pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/model/llamacpp-model-gateway.test.ts`。
- [x] 2.3 [IP-04] 沿现有runner实现跨turn对话、上下文投影、loop保险丝与重复工具保护；运行 `pnpm exec vitest run apps/worker/test/agent-runtime/runner.test.ts`，覆盖同一turn多loop、打回、恢复、无重复但累计耗尽及20交互有界检测。

## 3. 领域调用方、专用节点与配置

- [x] 3.1 [IP-05] 接入资料整理、清洗与其恢复分页，移除V2旧次数门限；运行 `pnpm exec vitest run apps/worker/test/engineering-data/source-ingestion packages/adapters/test/engineering-data/source-ingestion/service.test.ts apps/worker/test/engineering-data/cleaning/runtime.test.ts`。
- [x] 3.2 [IP-05] 接入知识/规则/检索审阅与评分/处置/校准的统一预算装配；运行 `pnpm exec vitest run apps/worker/test/identification-knowledge/runtime.test.ts apps/worker/test/scoring-rules/runtime.test.ts apps/worker/test/identification/context/runtime.test.ts scripts/deployment/response-model-step.test.mjs`。
- [x] 3.3 [IP-06] 实现RI-S57的共享双控、专用执行台账/067迁移与修正对话；运行 `pnpm exec vitest run packages/core/test/identification/candidate-finalization.test.ts apps/worker/test/identification/candidate-finalization packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts packages/adapters/test/agent-runtime/migration-idempotency.test.ts`。
- [x] 3.4 [IP-07] 完成harness策略解析、V2示例与任务只读进度投影，更新横切约束/运维说明；运行 `pnpm exec vitest run packages/adapters/test/deployment/policies-readers.test.ts scripts/deployment/source-ingestion.test.mjs scripts/deployment/response-model-step.test.mjs scripts/deployment/lifecycle.test.mjs` 与 `pnpm typecheck`。本项不激活验收实例。

## 4. 集成与验收

- [x] 4.1 [IP-08] 完成施工图全部场景的最小回归、50次有进展工具loop的有界性验证，以及 `pnpm typecheck`、`pnpm lint`、`pnpm deps:check`、`openspec validate unify-agent-turn-budgets-and-loop-guards --strict --no-interactive`。缺服务或未运行检查如实记录。
- [x] 4.2 [IP-07 / IP-08] 在既有浏览器测试环境验证真实只读预算与错误来源：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts`；逐步可见UI验收沿原记录恢复，用户核验后才进入下一步。2026-11-08用户核验新V2整理结果并确认本change收口；助手预算详情的人工展开不另作已验结论。
- [x] 4.3 [IP-08] 使用获授权模型配置执行真实网关smoke，并保存至少一项真实V2业务任务的turn/loop、用量、反馈和终态证据；smoke命令为 `pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.smoke.test.ts`，环境变量见施工图。最终核验后由Finalizer生成verification；无真实证据不宣称通过，提交/归档另循用户授权。正式核验及W-01修复见verification.md；用户2026-11-08确认归档，随后另行授权提交并推送。

实施与真实服务证据见 [工程检查记录](evidence/implementation-checks.md)，收口结论及失败路径修复见 [verification](verification.md)。4.2 的自动浏览器检查已完成，原实例新 V2 整理任务已获用户核验，用户确认本轮 change 可以闭合归档；记录见 [实机续验](../../../../references/acceptance/agent-budget-v2-20261108/验收记录.md)。助手预算详情未追加人工展开通过结论。
