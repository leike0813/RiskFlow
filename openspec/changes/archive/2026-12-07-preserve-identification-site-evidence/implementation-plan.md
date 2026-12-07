# Implementation Plan

## 1. 实施基线与权威来源

基线 `8e7dcdf5e3c3994dbf40201da1f2ccff8ef17e3a`，叠加验收工作区既有未提交修复。以本 change 的两份增量规格及 D-01 至 D-03 为准。

## 2–3. 复用与代码变更映射

| IP-ID | Requirement/Scenario | 计划文件与符号 | 实现 |
|---|---|---|---|
| IP-01 | CTX-SE01 / CTX-SE01-A、CTX-SE01-B | `packages/core/src/identification/context/{ports,schema,service}.ts`，`packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts`，`packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts`，`scripts/deployment/composition/identification.mjs` | 给 ContextInputReader 投影增加原资料段集，向 IdentificationContextService 注入现场读取端口。复用 readExactPreparation 和 readRetainedTextBlocks。按 D-01 组装 V2 状态参数。 |
| IP-02 | RI-SE01 / RI-SE01-B | `packages/contracts/src/records/index.ts`，`packages/core/src/identification/human-review/schema.ts`，`apps/worker/src/identification/candidate-finalization/runtime.ts`，`packages/core/src/identification/candidate-finalization/service.ts` | 共享模型输出补可选定位，保持标准化记录和人工修订 Schema，投影宿主任务约束，evaluateCandidate 独立校验。 |
| IP-03 | RI-SE01 / RI-SE01-A | `packages/core/src/identification/candidate-finalization/service.ts`，`apps/web/src/pages/ReviewDetailPage.tsx` | resolveMergeMembers 从冻结现场依据取引用，沿现有证据集合登记，在现有复核正文区显示现场定位。acceptGroups 保持风险记录正文的字段集。 |

## 4–5. 调用、权限与持久化

当前工作项授权复验 → 精确准备和保留段读取 → 现有模型上下文登记 → 生成和独立校验 → 合并、复核及正式入库。权限不足、精确正文不可用沿封闭错误结束，已登记上下文继续按原引用只读。复用现有登记和验收事务、审计、幂等以及版本投影。无需迁移或安装依赖。

## 6. 验收证据矩阵

| 场景 | IP-ID | 测试与证据 |
|---|---|---|
| CTX-SE01-A、CTX-SE01-B | IP-01 | 扩展 `packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts` 的已有清洗资料夹具验证表格和范围。运行该文件与 `packages/core/test/identification/context.test.ts`。新 S03 运行读取实际冻结正文。 |
| RI-SE01-A、RI-SE01-B | IP-02、IP-03 | 扩展 `packages/core/test/identification/candidate-finalization.test.ts` 的现有候选和验收用例覆盖有效、越界与历史定位。运行该文件与 `apps/worker/test/identification/candidate-finalization/runtime.test.ts`。新 S03 核对复核候选正文及正式追溯。 |

用 `pnpm exec vitest run <上述测试路径>`、`pnpm typecheck`、`git diff --check` 与 `openspec validate preserve-identification-site-evidence --strict --no-interactive` 验证。

## 7–8. 文件与验收边界

范围为表中代码和测试，以及本 change 工件。沿已获授权的局域网样例环境复验，真实人工决定继续停在确认点。遇到需扩大正式数据写入、权限或业务规则语义的情况须升级。
