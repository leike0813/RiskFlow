# 执行任务

```mermaid
flowchart TB
  G1["1 契约层：动作声明与单元参数"] --> G2["2 审批模型"]
  G1 --> G4["4 读面归并"]
  G1 --> G5["5 新增与扩展命令"]
  G2 --> G3["3 复核退场与决定队列"]
  G2 --> G6["6 识别与人工决定接线"]
  G5 --> G7["7 运行启动内化"]
  G4 --> G8["8 路由与入口"]
  G3 --> G8
  G5 --> G8
  G6 --> G8
  G7 --> G8
  G8 --> G9["9 前端调用点"]
  G8 --> G10["10 桌面端、验收工件与镜像"]
  G9 --> G11["11 整合与交付"]
  G10 --> G11
```

契约层任务（1、2、4、5）共享 `packages/contracts/src/ports/index.ts`，由同一负责人按 1 → 2 → 4 → 5 的顺序串行写入；core 与 adapters 任务在对应契约冻结后并行，写入范围互不重叠（`packages/core/src/**`、`packages/adapters/src/**`、迁移目录各自独立）。

## 1. 契约层：动作声明与单元参数

- [ ] 1.1 按 IP-01 在契约层导出每条对外命令与查询的 `requiredActions` 常量，`commandSchema`／`querySchema` 改为按 `grantedActions` 校验，新增 `INTERNAL_STEP_ACTION_V1`（21 条键）并删除 02 的 `MODULE_BRANCH_ACTION_V1` 与 `branchCapability`；验证 `pnpm exec vitest run packages/contracts/test/ports-actions.test.ts`（新增）与 `pnpm typecheck`。
- [ ] 1.2 按 IP-02 新增 `EngineeringProcessRefV1Schema` 与 `EvaluationUnitRefV1Schema`，在 `httpEnvelopeBase`、`HttpCommandRequestV1Schema`、`HttpQueryRequestV1Schema`、`CommandEnvelopeSchema` 与 `querySchema` 内联信封新增可选 `unit`，并让 `assembleCommandRequest`／`assembleQueryRequest` 逐字段搬运；验证 `pnpm exec vitest run packages/contracts/test/unit-parameter.test.ts`（新增）与 `pnpm typecheck`。

## 2. 审批模型

- [ ] 2.1 按 IP-03 新增审批契约（`ApprovalPointV1`、`ApprovalSubmissionV1`、`ApprovalDecisionV1`、`ApprovalDecisionRefV1`）与四个审批点的批准、退回、改判、撤回、重提命令载荷，并把 `reviewDecisionRef` 的必填位置改为 `approvalDecisionRef`、知识发布与规则事实修订改为自带人工确认加必填理由；验证 `pnpm exec vitest run packages/contracts/test/approval-contracts.test.ts`（新增）。
- [ ] 2.2 按 IP-08 新增 `packages/core/src/review-audit/approval.ts` 的提交、撤回、重提、决定与状态机纯函数；验证 `pnpm exec vitest run packages/core/test/review-audit`。
- [ ] 2.3 按 IP-11 新增迁移 `review-audit/reshape-command-and-read-surfaces/000076_approval_submissions_and_decisions.ts`（两表、约束、触发器、索引、GRANT、相关表的 `approval_decision_*` 列）与 `postgres-approval-adapter.ts`；验证 `pnpm exec vitest run packages/adapters/test/review-audit`。

## 3. 复核退场与决定队列

- [ ] 3.1 按 IP-04 删除复核请求、复核决定、复核队列、待办与 `projection.subscribe` 的契约与端口方法，新增决定队列读面契约，`verify-calibration-suggestion-approval` 改按审批决定；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts`。
- [ ] 3.2 按 IP-14 改适配器：删除对外复核请求与决定入口，队列与待办读面改为决定队列读面，批准证明改按审批决定验证，历史任务窄读与 `trace` 保留；验证 `pnpm exec vitest run packages/adapters/test/review-audit`。

## 4. 读面归并

- [ ] 4.1 按 IP-05 执行 R1、R2、R5、R6、R8 的契约归并：删除 `engineering-data.source-original-read`／`read-result`／`context-read` 分支与系统路由 `monitoring-workspace.read`，三类工程数据结果并入 `ProjectionResultItemV1Schema`，空间列表与适用性维度并入 `engineering-workspace.read` 的 `context` kind；验证 `pnpm exec vitest run packages/contracts/test`。
- [ ] 4.2 按 IP-13 改适配器分派与读实现，保持受权、脱敏、游标与分页上界；验证 `pnpm exec vitest run packages/adapters/test/engineering-data packages/adapters/test/workflow`。

## 5. 新增与扩展命令

- [ ] 5.1 按 IP-06 扩展三条评估命令载荷（`changedInputRefs`、`reason` 五值、`graphVersion`／`retryPolicyRef` 服务端解析），新增 `risk-assessment.submit-scoring`、`warning-response.submit-recommendation`、`risk-identification.supplement`、系统路由 `riskflow_knowledge-governance-command`，`WorkflowManagementCommandV1Schema` 增加 `deactivate` 与 `rollback`，材料写命令按对象层级归位；验证 `pnpm exec vitest run packages/contracts/test`。
- [ ] 5.2 按 IP-12 接命令处理器：按单元落位、审批提交与决定、三条评估命令在处理内启动运行、补充现场事实与修正、系统级知识治理、工作流停用与回滚；验证 `pnpm exec vitest run packages/adapters/test`。

## 6. 识别与人工决定接线

- [ ] 6.1 按 IP-07 把六处复核任务创建方改为创建审批提交，识别验收与校准前置改按审批决定，恢复信号改由审批决定触发，保留 `graph.ts:3260` 的去重语义；验证 `pnpm exec vitest run packages/core/test/identification packages/core/test/calibration packages/adapters/test/calibration packages/adapters/test/recommendation packages/adapters/test/project-rules apps/worker/test`。

## 7. 运行启动内化

- [ ] 7.1 按 IP-09、IP-10 把 `workflow.start-run`／`resume-run`／`cancel-run` 改为内部步骤，命令处理内调用 `evaluateWorkflowEntryGate` 与 `startRunPort`／`resumeRunPort`／`cancelRunPort`，门禁与运行身份派生不变；验证 `pnpm exec vitest run apps/worker/test packages/core/test`。

## 8. 路由与入口

- [ ] 8.1 按 IP-15 改路由目录：条目声明动作、删除六条端点与 21 条内部步骤／系统自动的路由条目、新增与扩展命令的路由条目、`unit` 接缝、系统路由登记，保持激活判定与 OpenAPI 同源；验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/api/test/sse.test.ts`。

## 9. 前端调用点

- [ ] 9.1 按 IP-16 迁移 `apps/web/src/api/**` 的调用点到归并后的端点，清空六条被删端点与 `workflow.start-run`／`resume-run` 的调用，查询不再硬编码空范围数组，停靠双页签判据按动作推导；页面形态与信息架构不改；验证 `pnpm exec vitest run apps/web/test` 与 `pnpm build`。

## 10. 桌面端、验收工件与镜像

- [ ] 10.1 按 IP-17 同步 `apps/desktop/test/e2e/**` 与 `references/acceptance/synthetic-v1/**` 的 operationId 约定；验证 `pnpm exec vitest run apps/desktop/test/security.test.ts apps/desktop/test/packaging.test.ts`。
- [ ] 10.2 按 IP-18 同步 `demo/v2` 契约镜像（分支集与动作表）；验证 `node demo/v2/tools/check-contract-mirror.check.mjs`。

## 11. 整合与交付

- [ ] 11.1 按 IP-19 核对实现与 30 份 delta 一致，确认无被删端点、无 `MODULE_BRANCH_ACTION_V1`、无复核请求契约残留，并跑全量验证 `pnpm typecheck && pnpm lint && pnpm test && pnpm build && openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive`。
- [ ] 11.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：任务 1.1（契约层动作声明）。前置条件是 `02-unify-authorization-on-actions` 已实现并归档；实施前先核对 `design.md` §待办边界列出的存量与签发核对项。相关入口：`openspec/changes/03-reshape-command-and-read-surfaces/implementation-plan.md`（IP-01～IP-19）、`openspec/changes/03-reshape-command-and-read-surfaces/specs/**`、`openspec instructions apply --change 03-reshape-command-and-read-surfaces --json`。
