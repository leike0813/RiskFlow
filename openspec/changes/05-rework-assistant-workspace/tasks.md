# 执行任务

```mermaid
flowchart TB
  G1["1 会话契约、领域服务与存储（T-01）"] --> G2["2 命令信封与审计执行方式（T-02）"]
  G1 --> G3["3 助手工具目录与命令提交接缝（T-03）"]
  G2 --> G3
  G1 --> G5["5 推理名额闸门（T-05）"]
  G1 --> G4["4 对话运行器与工作流对话解锁（T-04）"]
  G3 --> G4
  G5 --> G4
  G1 --> G6["6 会话端点、事件流与路由条目（T-06）"]
  G3 --> G6
  G1 --> G7["7 待我回应聚合（T-07）"]
  G6 --> G7
  G1 --> G8["8 assistant-dialog 版本化包（T-08）"]
  G6 --> G8
  G2 --> G9["9 助手前端改造（T-09）"]
  G6 --> G9
  G7 --> G9
  G10["10 AGENTS.md §2.1 修订（T-10）"] --> G11["11 整合与交付（T-11）"]
  G4 --> G11
  G5 --> G11
  G8 --> G11
  G9 --> G11
```

任务组编号对应 `implementation-plan.md` §3 的 T-01～T-11。组 5 先冻结 `packages/core/src/assistant-workspace/permit.ts` 端口，组 4 在端口冻结后写入运行器；组 10 只改 `AGENTS.md`，可与任何组并行。

共享文件与串行点：

- `packages/contracts/src/assistant-workspace/**` 与三个 `package.json` 的 `./assistant-workspace` 导出由组 1 负责；待我回应聚合契约在组 1 一并导出，组 7 不再改契约文件。
- `packages/adapters/src/assistant-workspace/index.ts` 由组 1 负责，组 5 在组 1 完成后追加自己的导出。
- `apps/api/src/http.ts` 与 `apps/api/src/app.ts` 由组 6 负责；组 7 的 `assistant.awaiting-response` 端口实现与注入在组 6 完成后串行追加。
- `apps/api/test/assistant-session-http.test.ts` 由组 3 建立，组 6、组 8 按 3 → 6 → 8 顺序追加各自用例。
- `apps/web/src/agent/**` 的既有组件由组 9 改造；组 7 只新增待我回应组件文件，组 9 负责接入。
- `apps/web/src/api/agentAuditOperations.ts` 与 `apps/web/src/pages/AuditLogPage.tsx` 的执行方式投影由组 2 负责，组 9 在组 2 完成后串行修改前者。
- `apps/web/test/assistant-workspace.test.tsx` 由组 7 建立，组 9 在其后追加用例。

## 1. 会话契约、领域服务与存储（T-01）

- [ ] 1.1 按 IP-01 在 `packages/contracts/src/assistant-workspace/` 新增会话、消息、轮次、待我回应聚合契约与助手工具目录端口 `AssistantCommandCatalogPortV1`（含会话读写端口），并在 `packages/contracts/package.json` 增加 `./assistant-workspace` 导出；既有 `ports`／`common`／`vocabulary` 导出与字段不改；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts` 与 `pnpm typecheck`。
- [ ] 1.2 按 IP-02 在 `packages/core/src/assistant-workspace/` 实现会话领域服务（工作流派生与自由新建、追加消息、轮次创建与收口、按当前权限读取会话与消息），消息 Schema 拒绝原模型响应与思维链字段，不复制运行与任务事实、不使用任务信封与预算台账，并在 `packages/core/package.json` 增加导出；验证 `pnpm exec vitest run packages/core/test/assistant-workspace` 与 `pnpm typecheck`。
- [ ] 1.3 按 IP-03 在 `packages/adapters/src/assistant-workspace/` 实现 PostgreSQL 会话存储，新增迁移 `packages/adapters/src/postgres/migrations/agent-task/rework-assistant-workspace/<下一个可用序号>_assistant_sessions.ts`（三张会话表 + `audit.entries` 可空 `execution_mode` 列，GRANT 写在同一文件，序号取实施时全局下一个可用序号），并在 `packages/adapters/package.json` 增加导出；验证 `pnpm exec vitest run packages/adapters/test/assistant-workspace` 与 `pnpm deps:check`。

## 2. 命令信封与审计执行方式（T-02）

- [ ] 2.1 按 IP-04 为 `CommandEnvelopeSchema`、`AtomicCommandV1Schema`、`AuditAppendV1Schema` 新增可选 `executionMode`，事务单元插入 `execution_mode` 取 `audit.executionMode ?? command.executionMode ?? "direct"` 并保持 `assertCommitBelongsToCommand` 的提交人一致性，六处直接插入在命令带 `assistant` 时写列；不新增必填字段、审计仍不产生独立 outbox 事件；验证 `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts packages/core/test/persistence.test.ts` 与 `pnpm typecheck`。
- [ ] 2.2 按 IP-04 同步四处读面投影（`packages/core/src/review-audit/ui-read.ts`、`packages/adapters/src/review-audit/postgres-review-audit-read.ts`、`apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/pages/AuditLogPage.tsx`），前端表格与详情增加执行方式列；验证 `pnpm exec vitest run packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts packages/core/test/review-audit/review-audit.test.ts apps/web/test` 与 `pnpm typecheck`。

## 3. 助手工具目录与命令提交接缝（T-03）

- [ ] 3.1 按 IP-05 在 `apps/api/src/assistant/command-catalog.ts` 从 `activeHttpRouteCatalog` 派生助手工具条目（只保留命令模式、声明动作全部落在动作 1–12、20、24、25 内、且当前用户持有全部声明动作的条目），实现 `AssistantCommandCatalogPortV1`；不复制命令清单、不建第二套路由目录；验证 `pnpm exec vitest run apps/api/test/assistant-session-http.test.ts` 与 `pnpm typecheck`。
- [ ] 3.2 按 IP-06 在 `apps/api/src/assistant/command-submit.ts` 实现助手命令提交接缝（按当前会话重新签发授权并判权、沿用 `assembleCommandRequest` 组装并置 `executionMode: "assistant"`、按单元落位的写命令缺单元参数即契约失败、读路径不接受单元参数收窄）；不生成待确认提案、不绕过既有授权／幂等／审计；验证 `pnpm exec vitest run apps/api/test/assistant-session-http.test.ts apps/api/test/http-shell.test.ts`。

## 4. 对话运行器与工作流对话解锁（T-04）

- [ ] 4.1 按 IP-07 在 `packages/core/src/assistant-workspace/dialog-runner.ts` 实现自由对话轮次（取推理名额 → 模型请求 → 工具调用经目录端口与提交接缝 → 收口并追加消息），不建 Agent 任务、不产生工作流运行、不使用任务预算台账；单轮保留重复工具无进展熔断与网关单次生成上限，跨会话不设累计硬预算；轮次中断作废且不自动续办，已提交的业务命令事实与审计保留；验证 `pnpm exec vitest run packages/core/test/assistant-workspace` 与 `pnpm typecheck`。
- [ ] 4.2 按 IP-08 实现工作流对话的派生与解锁：运行未终态只接受结构化回应入口并拒绝普通对话，结束后解锁只读追问且工具集收窄为只读、写工具权限收回，解锁状态由运行终态派生不落库，不复制运行与任务事实为会话消息；验证 `pnpm exec vitest run packages/core/test/assistant-workspace packages/core/test/agent-runtime/agent-runtime.test.ts`。

## 5. 推理名额闸门（T-05）

- [ ] 5.1 按 IP-09 先在 `packages/core/src/assistant-workspace/permit.ts` 冻结名额端口（组 4 依赖该端口），再在 `packages/adapters/src/assistant-workspace/postgres-model-inference-permit.ts` 与同目录新迁移 `<下一个可用序号>_model_inference_permits.ts` 实现槽位行租约与等待者两张表，按 `priority` 升序、`requested_at` 升序发放，后台 `priority=0`、对话 `priority=1`，对话在有后台等待者时不取新名额；等待超时不改用其它部署、不扩大预算、不静默重试；验证 `pnpm exec vitest run packages/adapters/test/assistant-workspace` 与 `pnpm deps:check`。
- [ ] 5.2 按 IP-09 在 `packages/adapters/src/model/permit-gated-model-gateway.ts` 实现包装层（只包 `completeStructured` 与 `streamConversation`，`embed` 不占名额），在 `packages/adapters/src/deployment/schema.ts` 增加版本化闸门配置（槽位数默认 1、租约时长、重试间隔、优先级），并在 `scripts/deployment/start.mjs` 的六处装配点为 API 与 Worker 两侧各包一层；验证 `pnpm exec vitest run packages/adapters/test/assistant-workspace packages/adapters/test/model` 与 `pnpm build`。

## 6. 会话端点、事件流与路由条目（T-06）

- [ ] 6.1 按 IP-10 在 `apps/api/src/http.ts` 与 `apps/api/src/app.ts` 登记三条路由条目（读面 `assistant.session-read` 声明动作 10、写命令 `assistant.session-command` 声明动作 27、聚合读面 `assistant.awaiting-response` 声明动作 10）与端口注入位；读面为直接有界查询（kind 判别、游标续页、页大小上限 50），端口未注入时路由与 OpenAPI 同时缺席；不引入两段式登记、不建第二套结果读取端点；验证 `pnpm exec vitest run apps/api/test/assistant-session-http.test.ts apps/api/test/http-shell.test.ts` 与 `pnpm build`。
- [ ] 6.2 按 IP-11 新增会话事件流端点 `GET /api/v1/projects/:projectId/assistant/sessions/:sessionId/events`（`kind: "sse"`、显式 `operationId: "riskflow_assistant_subscribe"`、`requiresSession: true`、声明动作 10），流中只出现闭合事件引用，复用既有上限、心跳、背压与安全错误帧；不改 `riskflow_subscribe`、不复活 `projection.subscribe`；验证 `pnpm exec vitest run apps/api/test/assistant-session-sse.test.ts apps/api/test/sse.test.ts`。

## 7. 待我回应聚合（T-07）

- [ ] 7.1 按 IP-12 在 `packages/core/src/assistant-workspace/awaiting-response.ts` 聚合两类来源（Agent 任务 `status: "waiting"` 的待确认提案与 `03` 引入的决定队列待决审批提交），各来源独立授权、独立计数、独立分页、独立失败，不按范围过滤、不给跨来源合计；并在组 6 完成后接上 `assistant.awaiting-response` 的端口实现与注入；不新建第二套事实读面，业务问题与运行级等待项两个来源不交付；验证 `pnpm exec vitest run packages/core/test/assistant-workspace` 与 `pnpm typecheck`。
- [ ] 7.2 按 IP-12 在 `apps/web/src/agent/` 新增待我回应组件（只新增文件、不改既有组件）并建立 `apps/web/test/assistant-workspace.test.tsx`，覆盖两来源并列与单来源失败不阻断另一来源；验证 `pnpm exec vitest run apps/web/test/assistant-workspace.test.tsx` 与 `pnpm typecheck`。

## 8. assistant-dialog 版本化包（T-08）

- [ ] 8.1 按 IP-13 在 `apps/api/src/assistant/package.ts` 登记版本化包 `assistant-dialog`（入口、输入输出、提示词位置、可调参数、失败边界），会话创建时冻结包及可达子包版本引用，发布新版本不改变已存在会话，提示词与已声明参数只由系统管理员经工作流管理发布；不进入 `apps/worker/src/workflows/index.ts` 的 `modelPackages` 穷尽映射、不产生工作流运行；验证 `pnpm exec vitest run apps/api/test/assistant-session-http.test.ts` 与 `pnpm build`。

## 9. 助手前端改造（T-09）

- [ ] 9.1 按 IP-14 改造 `apps/web/src/agent/**`、`apps/web/src/shell/dock/**` 与 `apps/web/src/pages/AgentWorkbenchPage.tsx`：助手内加「工作流对话／自由对话」显式页签（两种视图都加）、会话消息改读会话读面、执行完业务动作的消息附「查看结果」与「返回来源」两个链接且不渲染确认卡、接入组 7 的待我回应组件、助手页补助手任务取消提交入口（人操作，动作 13）、`AGENT_TASK_TYPE_LABELS` 改为对十三类穷尽的映射；原位置沿用 `sessionOrigin.ts` 的会话级视图状态。改造必须尊重原型设计（`.scratch/simplify-risk-workflow/simple-view-board-prototype-v2/app.js:396-473`、`.scratch/simplify-risk-workflow/full-view-admin-prototype/app.js:825-866`、`.scratch/simplify-risk-workflow/walkthrough-04/app.js:792-838`），并按 design D-21 登记的四处偏离执行；验证 `pnpm exec vitest run apps/web/test/assistant-workspace.test.tsx apps/web/test/assistant-session.test.tsx apps/web/test/view-mode.test.tsx` 与 `pnpm build`。
- [ ] 9.2 按 IP-14 调整 `apps/web/src/components/ViewDisclosure.tsx` 的 `collapsible` 按视图模式决定是否提供（简洁视图不提供工具活动与用量明细），并在 `apps/web/src/api/client.ts`、`apps/web/src/api/sse.ts` 接会话读面与事件流（`agentAuditOperations.ts` 在组 2 完成后串行修改）；两种视图都不展示思维链；验证 `pnpm exec vitest run apps/web/test` 与 `pnpm build`。

## 10. AGENTS.md §2.1 修订（T-10）

- [ ] 10.1 按 IP-15 与 design D-19 修订 `AGENTS.md` §2.1 三条（交互写命令提交前必须用户确认对助手自由对话不适用且审批类动作仍排除；版本化硬预算对助手自由对话不适用；补记「助手自由对话不建 Agent 任务」与「助手不得代替他人审批」），其余四处漂移（工具调用次数硬门限、任务类型数量、128K 保险丝）不在本 change 修订；验证 `git diff -- AGENTS.md` 只落在 §2.1 的上述三条。

## 11. 整合与交付（T-11）

- [ ] 11.1 按 IP-16 核对实现与 8 份 delta、24 条 Requirement 一致，确认无第二套会话事实、助手可执行动作范围与路由声明一致、无 delta 之外的规格改动，并跑全量验证 `pnpm typecheck && pnpm lint && pnpm test && pnpm build && pnpm deps:check && openspec validate 05-rework-assistant-workspace --strict --no-interactive`。
- [ ] 11.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：任务 1.1（会话、消息、轮次与待我回应契约）。前置条件是 `02`、`03`、`04` 已实现并归档（动作枚举与平表、闭合命令目录与路由条目的动作声明、单元参数、十三类任务类型、决定队列读面）。实施前先核对 `design.md` D-19（`AGENTS.md` §2.1 修订范围）、D-21（原型偏离）与 `implementation-plan.md` §7 的升级条件（迁移序号与 `03`、`04` 冲突、`executionMode` 无法在某个适配器的构造点表达或需改必填、名额闸门需跨出 PostgreSQL 或槽位数必须写死、会话读面必须改为两段式、待我回应需要新增事实读面、助手对话包无法登记进既有发布机制）。相关入口：`openspec/changes/05-rework-assistant-workspace/implementation-plan.md`（IP-01～IP-16）、`openspec/changes/05-rework-assistant-workspace/specs/**`、`openspec instructions apply --change 05-rework-assistant-workspace --json`。
