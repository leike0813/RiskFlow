# 执行任务

先恢复生产构建，再按业务段补齐真实动作。沿用旧编号便于对照 delivery，按下图执行。已完成的 1.1～5.1 不重做。局部修复可先跑对应测试，最后统一跑全量。

```mermaid
flowchart TD
  A["6.1 清除旧复核依赖"] --> B["6.2 修复装配与调用方，恢复构建"]
  B --> M["6.3 分开工程资料上传与维护权限"]
  M --> F
  B --> C["5.2 识别补充与修正"]
  B --> D["7.1 评估启动与评分"]
  B --> E["7.2 处置、反馈与校准"]
  C --> F["8.1 / 9.1 各段分别接通 API 与客户端"]
  D --> F
  E --> F
  F --> G["10.1 桌面与验收调用"]
  G --> H["11 生产整合与交付"]
```

每段就绪即可做对应的 8.1、9.1 并交给 04 或 06，不等其余任务。共享契约、组合根和路由由同一写入者串行修改。单元工序有效值由 04 提供，未就绪不伪造引用。07 可先用 01 案例准备任务卡，开发走查与正式取证分开。

## 1. 契约层：动作声明与单元参数

- [x] 1.1 按 IP-01 在契约层导出每条对外命令与查询的 `requiredActions` 常量，`commandSchema`／`querySchema` 改为按 `grantedActions` 校验，新增 `INTERNAL_STEP_ACTION_V1`（20 条键）、`MODULE_BRANCH_V1_VALUES`（含已退场标识）、`BRANCH_REQUIRED_ACTIONS_V1` 与 `requiredActionsForBranchV1` 并删除 02 的 `MODULE_BRANCH_ACTION_V1` 与 `branchCapability`，`ModuleBranchV1Schema` 改由清单派生，core 判权与部署策略改用解析入口（D-01／D-18／D-21）；验证 `pnpm exec vitest run packages/contracts/test/ports-actions.test.ts`（新增）与 `pnpm typecheck`。
- [x] 1.2 按 IP-02 新增 `EngineeringProcessRefV1Schema` 与 `EvaluationUnitRefV1Schema`，在 `httpEnvelopeBase`、`HttpCommandRequestV1Schema`、`HttpQueryRequestV1Schema`、`CommandEnvelopeSchema` 与 `querySchema` 内联信封新增可选 `unit`，并让 `assembleCommandRequest`／`assembleQueryRequest` 逐字段搬运；验证 `pnpm exec vitest run packages/contracts/test/unit-parameter.test.ts`（新增）与 `pnpm typecheck`。

## 2. 审批模型

- [x] 2.1 按 IP-03 新增审批契约（`ApprovalPointV1`、`ApprovalSubmissionV1`、`ApprovalDecisionV1`、`ApprovalDecisionRefV1`）与四个审批点的批准、退回、改判、撤回、重提命令载荷（命名与动作归属按 D-24：沿用 `accept-scoring`／`revise-scoring`／`adopt-recommendation`，其余新增；撤回与重提按审批点各两条、取提交侧动作），并把 `reviewDecisionRef` 的必填位置改为 `approvalDecisionRef`、知识发布与规则事实修订改为自带人工确认加必填理由；验证 `pnpm exec vitest run packages/contracts/test/approval-contracts.test.ts`（新增）。
- [x] 2.2 按 IP-08 新增 `packages/core/src/review-audit/approval.ts` 的提交、撤回、重提、决定与状态机纯函数；验证 `pnpm exec vitest run packages/core/test/review-audit`。
- [x] 2.3 按 IP-11 新增迁移 `review-audit/reshape-command-and-read-surfaces/000077_approval_submissions_and_decisions.ts`（两表、约束、触发器、索引、GRANT、相关表的 `approval_decision_*` 列、按 D-23 对五处既有约束做只放宽不收紧的替换）与 `postgres-approval-adapter.ts`，读侧按三态解析审批引用、旧复核引用与派生发布的空引用；验证 `pnpm exec vitest run packages/adapters/test/review-audit`。

## 3. 复核退场与决定队列

- [x] 3.1 按 IP-04 删除复核请求、复核决定、复核队列、待办与 `projection.subscribe` 的契约与端口方法（待办四来源聚合改由 `projection.dashboard-read` 承接，`ReviewTodoReadPortV1` 与 `reviewTodoRead` 注入位退场，D-25），新增决定队列读面契约，`verify-calibration-suggestion-approval` 改按审批决定；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts`。
- [x] 3.2 按 IP-14 改适配器：删除对外复核请求与决定入口，队列与待办读面改为决定队列读面，批准证明改按审批决定验证，历史任务窄读与 `trace` 保留；验证 `pnpm exec vitest run packages/adapters/test/review-audit`。

## 4. 读面归并

- [x] 4.1 按 IP-05 执行 R1、R2、R5、R6、R8 的契约归并：删除 `engineering-data.source-original-read`／`read-result`／`context-read` 分支与系统路由 `monitoring-workspace.read`，三类工程数据结果并入 `ProjectionResultItemV1Schema`，空间列表与适用性维度并入 `engineering-workspace.read` 的 `context` kind，待办四来源的请求与结果契约并入 `projection.dashboard-read`（D-25）；验证 `pnpm exec vitest run packages/contracts/test`。
- [x] 4.2 按 IP-13 改适配器分派与读实现（含 core 搜索／看板服务与看板适配器的来源分支改接决定队列读面），保持受权、脱敏、游标与分页上界；验证 `pnpm exec vitest run packages/adapters/test/engineering-data packages/adapters/test/workflow`。

## 5. 新增与扩展命令

- [x] 5.1 按 IP-06 扩展三条评估命令载荷（`changedInputRefs`、`reason` 五值、`graphVersion`／`retryPolicyRef` 服务端解析），新增 `risk-assessment.submit-scoring`、`warning-response.submit-recommendation`、`risk-identification.supplement`、系统路由 `riskflow_knowledge-governance-command`，`WorkflowManagementCommandV1Schema` 增加 `deactivate` 与 `rollback`，材料写命令按对象层级归位；验证 `pnpm exec vitest run packages/contracts/test`。
- [x] 5.2 按 IP-12、D-27 完成剩余的 `risk-identification.supplement`。回答、附记录、不清楚沿原事实任务等待，结果修正形成新候选并重新校验。验证同任务同预算、陈旧等待、越权证据、修正不覆盖原候选及不自动通过。复核已落位结果的跨单元重投和投影分页边界，勿重做已接入的过滤。运行 `pnpm exec vitest run packages/adapters/test/agent-runtime packages/adapters/test/workflow/postgres-workflow-projection.test.ts packages/core/test/identification`。

## 6. 先恢复构建

- [x] 6.1 按 IP-07、IP-14 先收口旧复核引用。四个审批点走审批命令，规则事实修订及知识发布走一次带理由的确认。修复校准、事实读取与续办、识别终审、知识治理、A3 和 C41 的失效类型与测试夹具，保留原等待去重。验证 `pnpm exec vitest run packages/adapters/test/knowledge-governance packages/adapters/test/project-rules packages/adapters/test/calibration packages/core/test/review-audit`。
- [x] 6.2 按 IP-15、IP-16、IP-19 清除失效注入和 `projection.subscribe` 调用，改接已变更的生产消费者。先重建 contracts、core，再按依赖修复剩余错误。以 `pnpm typecheck && pnpm build` 和 `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/web/test/api-client-openapi.test.ts` 通过为依据。记录仍缺的业务路径，不用强制发射、关闭检查或假端口充数。

- [x] 6.3 按 D-30、IP-06、IP-12 修正交接时的临时授权。工程资料上传保留 `register-source-and-monitoring`，元数据修订、移动、移除和解析纠错仅本工程项目管理员凭 `manage-project` 执行。覆盖实际授权、存储复验、拒绝操作员直接调用、撤权及移动新旧范围，验证 `pnpm exec vitest run packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/adapters/test/materials/postgres-material-store.test.ts packages/adapters/test/engineering-data/context-source/source-import-service.test.ts`。

## 7. 评估与处置

- [x] 7.1 按 IP-09、IP-10、IP-12 接通并验证三种评估入口的服务端启动、内部恢复与取消、A3 提交后消费审批决定、原运行幂等。验证 `pnpm exec vitest run apps/worker/test/assessment apps/worker/test/risk-flow packages/adapters/test/risk-assessment`。
- [x] 7.2 按 IP-07、IP-12 接通并验证提出建议、C41 采纳和关闭、执行反馈与校准审批。检查授权、精确版本、审计回滚和历史决定读取。运行 `pnpm exec vitest run packages/adapters/test/recommendation packages/adapters/test/response-lifecycle packages/adapters/test/calibration packages/adapters/test/human-decision-feedback`。

## 8. 路由与入口

- [x] 8.1 各段按 IP-15 接入真实端口、授权动作和路由，覆盖治理、材料、运行启动和审批。接通 F1 决定队列按单元分页与游标验证。清除内化及删除端点，OpenAPI 同源。验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/api/test/sse.test.ts`。按 D-17 将六项单元接口交给 04 激活。工程资料维护端口在 6.3 完成后激活，按 MAT-R11 验证直接请求的允许与拒绝，其他接口独立推进。

## 9. 前端调用点

- [x] 9.1 各段按 IP-16 接通现有客户端读取、提交、等待和失败。按真实上下文传授权范围与单元，移除被删调用和前端运行策略组装，交给 06 做新页面。验证 `pnpm exec vitest run apps/web/test` 和 `pnpm build`。

## 10. 桌面端与验收工件

- [x] 10.1 按 IP-17 同步 `apps/desktop/test/e2e/**` 与 `references/acceptance/synthetic-v1/**`，验证 `pnpm exec vitest run apps/desktop/test/security.test.ts apps/desktop/test/packaging.test.ts`。IP-18 独立 demo 镜像延期，不作生产完成条件。

## 11. 整合与交付

- [x] 11.1 按 IP-19 核对实现与 30 份 delta 一致，确认无被删端点、无 `MODULE_BRANCH_ACTION_V1`、无复核请求契约残留，并跑全量验证 `pnpm typecheck && pnpm lint && pnpm test && pnpm build && openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive`。
- [x] 11.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 交付入口

本轮实际结果和验证边界见 delivery.md。后续由 04 注入单元处理器，05 和 06 迁移交互及页面，07 做实机验收。
