# 调查依据

本件只核对 `05-rework-assistant-workspace` 的当前实现现状。证据来自只读代码检索、CodeGraph 与现有主规格。本轮未运行测试、构建、迁移、连库或实机浏览器，结论不替代实现后的回归与最终验收。

## 1. 任务事实与进度

- 任务服务端事实已有唯一任务身份、状态、版本、当前动作、候选、校验、预算台账、提案、结果和安全失败。`packages/core/src/agent-runtime/ui-read.ts` 的 `AgentTaskSummaryV1`、`AgentTaskDetailV1`、`AgentTaskBudgetViewV1`、`AgentActionPageV1`、`AgentCandidatePageV1`、`AgentValidationPageV1` 已覆盖界面所需字段，无需新增任务读契约。
- `packages/core/src/agent-runtime/state.ts` 已定义 `pending`、`running`、`waiting-user-confirmation`、`retryable-failure`、`completed`、`terminal-failure`、`cancelled`，并与 C02 公共状态映射。
- `apps/web/src/agent/AgentTaskContent.tsx` 已呈现任务动作、候选、逐项校验、预算、提案、结果与安全失败，并在 `RuleFactTaskActions` 中提供 `rule-fact-extraction` 的缺项补充与旧复核后续办。03 将新修订改为直接确认取得 `revisionRef` 后走 `ruleFactReview`，05 需按该接口更新同一部件并保留旧决定只读路径。当前主要缺口不是任务事实，而是任务正文的组织和必要回应覆盖。
- `apps/web/src/agent/AgentTaskProvider.tsx` 以共享 Provider 维护精确任务选择、分页、单在途刷新和可见性清理。现有 `AGENT_TASK_REFRESH_INTERVAL_MS_V1` 与定时刷新属于读路径。

## 2. 当前“会话”只是任务投影

- `apps/web/src/agent/AssistantSession.tsx` 的 `assistantSessionMessagesV1` 只把任务详情投影为固定的“用户指令／助手消息”两组字段，没有独立消息正文。
- `apps/web/src/agent/AgentDock.tsx` 明确说明助手内容槽没有自由输入，不在浏览器执行工具。
- 现有停靠、工作台与任务详情已经复用同一 `AssistantSession` 和同一 `useAgentTask()`。因此真实任务进度、预算、结果与提案能力可以原位保留，废弃固定伪消息即可，不需要新建会话实体。

## 3. 必要回应与取消

- `AssistantSession.tsx` 的 `ProposalCard` 已以原统一确认提交 `agent-task.confirm-command`，绑定当前任务、状态版本与提案版本。
- `AgentTaskContent.tsx` 的 `RuleFactTaskActions` 已覆盖 `rule-fact-extraction` 的 `input-required` 文本补充。规则事实新修订按 03 的 `revisionRef` 恢复分支实现，旧复核决定仅供追溯与已登记的原等待使用。其它必要回应尚无统一任务部件。
- `apps/web/src/agent/agentShared.tsx` 只在动作标签和动作分支列表中登记 `agent-task.cancel-task`，没有取消按钮、确认计划或提交函数。
- `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 的 `cancelTask` 已对终态无操作，对其它状态持久写入取消。`requestAgentTaskCancellation` 在 `pending`、运行中被取消和等待确认等非终态分支成立取消，并在 `cancelled` 状态强制 `cancelRequested`。
- `#uiActionAvailability` 目前把 `waiting-user-confirmation` 视为不可取消，但服务端 `cancelTask` 允许取消该状态。这属于界面可用性投影缺口，应在本 change 修正，不需要改取消命令载荷。

## 4. 返回来源

- `apps/web/src/agent/sessionOrigin.ts` 已实现会话级原位置：记录精确路径、查询串、hash 与工程标识，切换工程或注销清空，返回目标是原地址。
- 现有主规格 `web/agent-audit-and-operations-ui` 已有“助手会话必须可返回原业务位置”。本 change 沿用该能力，不新增服务端任务锚点，不另建存储。

## 5. C08 持久队列的现有能力

- `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 的 `claim` 只选择当前登记的 active 状态且 `cancel_requested = false` 的任务，使用 `FOR UPDATE SKIP LOCKED`，按 `updated_at`、`agent_task_id` 排序，并在同一事务内创建租约和将状态改为 `running`。
- 同一 adapter 已有任务预算策略、预算台账、动作意图、候选、确认、租约 heartbeat、release、失败与结果事务。恢复不会替换任务身份或预算引用。
- `apps/worker/src/agent-runtime/runner.ts` 的 `AgentRuntimeRunner.runOnce` 当前在 `for` 循环中逐条 `await this.#runClaim`。`maxConcurrentTasks` 只限制一次 `runOnce` 执行多少条任务，并在执行前依次 claim。它没有表达真实的空闲名额，后续任务可能在第一个任务结束前就被标为 `running`。
- `scripts/deployment/start.mjs` 在 Agent Worker dispatch 中调用 `runner.runOnce`，并把 `worker.maxConcurrency` 传入 `maxConcurrentTasks`。部署已经具备版本化配置来源，不需要新配置字段或新表。
- `apps/worker/test/agent-runtime/runner.test.ts` 与 `packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts` 已覆盖 claim、租约、取消、恢复、预算和结果，但尚无“第 N+1 个任务在名额满时保持 pending，释放后同一引用继续”的行为测试。

## 6. 与 03、04 的接口

- `packages/contracts/src/ports/index.ts` 已声明 `IdentificationSupplementPayloadV1Schema` 与 `risk-identification.supplement`，包含回答业务问题、附记录、暂不清楚与识别结果修正四类。其待答锚点固定 `agentTaskRef`、`expectedTaskVersion` 与 `partialResultRef`。该命令的处理器与路由由 `03` 完成，05 只从任务详情既有安全投影取得锚点并提交。
- `03` 的 C08 场景已要求识别待答项复用原恢复事务、诊断工件路径和预算语义。05 不新增同一恢复接口。
- 当前 `AgentTaskTypeV1Schema` 与前端标签表均为九类。04 的人工绑定不增加 Agent 任务类型，因此 05 不需要改任务类型枚举、`modelPackages` 映射或任务标签。

## 7. 文件分工与页面装配

- `06` 已明确拥有页面形态、地址、导航、页面装配、`ViewDisclosure`、`Card simpleDisclosure`、`DataTable secondary` 与 `theme/simple.css` 的整体删除，且其 S9 在实现时接入助手页任务正文。
- 05 只修改共享任务正文、任务操作与浏览器原位置读取，不修改 `apps/web/src/app/**`、`apps/web/src/shell/**`、`ViewDisclosure`、Agent 页面路由或页面装配。
- 06 的业务页开发无需等待 05。05 的共享正文接口完成后，S9 再接线，归档顺序仍为 `03 → 04 → 05 → 06 → 07`。

## 8. 结论

本 change 的最小实施集合是：修复 runner 的真实并发名额与排队测试，重构现有任务正文为真实进度，补齐既有状态下的必要回应和取消提交，保留原返回来源。无需新增契约实体、数据库表、迁移、后台服务、模型闸门、工作流包、页面装配或依赖。
