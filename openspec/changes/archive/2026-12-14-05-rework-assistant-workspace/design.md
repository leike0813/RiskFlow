# 设计

## 变更总览

助手仍是一个任务工作台。唯一任务事实来自 C08 已有目录、详情、动作、候选、校验、预算与结果读面。浏览器不再把任务详情投影成“用户指令／助手消息”，也不提供自由对话。任务已排队时显示排队，等待人工回应时只显示该任务真实分支的回应入口，非终态任务可经原取消命令退出。

B7 不另建队列或推理闸门。C08 的 `business.agent_tasks`、租约、`FOR UPDATE SKIP LOCKED` 与冻结预算台账继续是唯一事实源。Worker 只把 `maxConcurrentTasks` 从“串行批次计数”改为“活动执行名额”，使名额满时任务保持 `pending`，释放后同一任务继续。

## 关键交互

**任务进度**

1. 用户从业务页打开停靠、工作台或任务详情。三视图复用同一 `AgentTaskProvider` 选择、同一精确任务与单在途刷新。
2. 任务头显示类型、状态、创建与更新时间、发起人、冻结输入和预算。`pending` 显示“排队中”，不推算位次与开始时间。
3. 正文读取既有动作、候选、校验与结果引用。当前动作只能取已登记动作事实。读取与刷新不 claim、不预留预算、不占推理名额。
4. 等待人工确认时显示原提案确认卡。规则事实修订由既有事实页或任务正文直接确认并取得 `revisionRef`，再以 `ruleFactReview: {expectedTaskVersion, revisionRef}` 经原任务续办。历史决定保留只读追溯，已登记的历史等待按 03 原路径续办。缺项 `input-required` 继续使用原 `agent-task.resume-task` 文本补充。识别任务待答项显示 `03` 定义的补充入口。
5. 非终态任务显示取消入口。用户经原统一确认提交 `agent-task.cancel-task`，成功后在原任务视图刷新。
6. 原位置沿用 `sessionOrigin.ts` 的浏览器状态。返回动作只导航到原 URL，不写入业务事实。

**B7 排队**

1. `AgentRuntimeRunner.runOnce` 创建不超过 `maxConcurrentTasks` 个独立名额循环。每个循环在自身空闲时调用一次既有 `claim`，立即执行该任务，完成、等待或终态释放后再领取下一条。
2. claim 使用既有 active 状态、`cancel_requested = false`、`updated_at`／`agent_task_id` 排序、`FOR UPDATE SKIP LOCKED` 与租约事务。只有实际写入新租约的调用方能领取任务。同一 Worker 的两个空槽可能在同一毫秒提交相同领取命令，收到重放回执的槽继续查找其它任务，不能接管另一个槽的有效租约。任务数多于名额时，未领取任务保持 `pending`，不创建 attempt，不写动作，不预占预算。
3. 等待用户确认不占名额。处理进度读取不调用 claim。
4. 取消排队任务复用 `cancelTask`，事务将原任务置为 `cancelled`。后续 claim 因状态与取消过滤跳过。运行中取消继续由 lease monitor 传播 `AbortSignal`，既有 action 与预算结算语义不变。

**并发失败**

任一执行槽发生未预期异常时，停止领取新任务并向其它槽传播本地取消信号，等待已启动任务按既有 fail-closed 路径收口后再向调用方抛出该异常。不得产生无人等待的后台 Promise。

## 决策

旧 D-01～D-13、D-15～D-21、D-23 已随会话、自由对话、闸门、包与页面装配范围退场，编号不重用于不同语义。保留的 D-14、D-22、D-24 继续原主题，适用范围按本 change 收窄。新增决定从 D-25 起。

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-14 | 返回来源继续使用浏览器会话级 `sessionOrigin`，记录进入任务视图前的精确路径、查询串、hash 与工程上下文；切工程或注销清空，无原位置不渲染入口。 | 现有实现已满足精确回链且不写业务状态。新增服务端任务锚点会增加第二份来源事实与历史兼容负担。 | 任务正文、前端测试 |
| D-22 | 助手页与非终态任务详情提供 `agent-task.cancel-task` 提交入口，使用原统一确认、幂等键与任务引用。排队任务取消后不得领取。等待人工确认的任务也允许取消。 | 取消命令已实现，缺口在界面与动作可用性投影。新增取消契约没有必要。 | 操作界面、任务适配器、规格 |
| D-24 | 本 change 只修改 `platform/unified-bounded-agent-runtime` 与 `web/agent-audit-and-operations-ui` 两个规格文件，共 5 条 Requirement delta。命令契约、单元、审批、页面壳、地址与实机验收分属 03、04、06、07。 | 同一主规格的修订归属唯一，避免多个并行 change 覆盖同一 Requirement。 | 规格、任务顺序 |
| D-25 | 任务正文取代固定伪消息。首屏从既有任务详情展示状态、更新时间、冻结输入、当前动作、预算、必要回应、提案与正式结果。 | 固定“用户／Agent 消息”既无独立正文，又误导为第二套会话。 | `AssistantSession`、`AgentTaskContent`、前端测试 |
| D-26 | 必要回应按真实等待分支分派，不设自由文本到任意命令的入口。规则事实新修订在直接确认后以 `revisionRef` 走 `ruleFactReview` 恢复，缺项仍走 `ruleFactInput`，历史决定只关联原等待和追溯。识别待答项使用 03 的 `risk-identification.supplement`。 | 保留既有确认与预算，避免把旧复核决定冒充新修订。复制补充命令、恢复事务或另建任务会形成双事实。 | 任务正文、03 接口、前端测试 |
| D-27 | B7 以 `maxConcurrentTasks` 作为真实活动槽数。每个槽完成一条任务后才 claim 下一条。超额任务保持 `pending`，释放后按既有队列顺序领取同一任务，并复用原 transcript、预算台账与执行进度。 | 现有持久队列、租约与冻结台账已够用。新增队列表、优先级或模型 permit 会重复 C08。 | Worker runner、规格、回归测试 |
| D-28 | 进度可观察性只依赖既有 `agent-task.read`。排队状态使用公共 `pending`，界面文案为“排队中”。不显示队位、预计开始时间、推理占用者或第二套实时流。 | 现有有界轮询与任务读面即可。新增 SSE 或进度槽位没有必要性。 | 任务读面消费、前端、规格 |
| D-29 | 05 只改共享 Agent 任务正文与操作。壳层、页面装配、地址、导航、`ViewDisclosure`、`Card simpleDisclosure`、`DataTable secondary` 与 `theme/simple.css` 归 06。 | 06 S9 在自身实现时接共享任务正文，05 不与其并行修改同一页面文件。 | 文件边界、06 接线 |

## 接口与顺序

- **C08 runner**：`AgentRuntimeRunner.runOnce(signal)` 按实例配置的 `maxConcurrentTasks` 以槽循环调用现有 `store.claim`、`runTask` 与 `#runClaim`。不改任务信封、状态机、预算或 store 接口。
- **任务 UI**：复用 `AgentTaskReadPortV1`、`AgentTaskPortV1.cancelTask`、现有提案与恢复分支。识别补充调用 `03` 的 `risk-identification.supplement` 路由与处理器，不新增 Schema。
- **动作可用性**：`PostgresAgentTaskAdapter.#uiActionAvailability` 对 `waiting-user-confirmation` 与其它非终态任务报告取消可用，终态保留 `TASK_NOT_CANCELLABLE`。
- **开发分段**：①可独立实施 C08 真实槽与排队测试；②接既有任务正文、取消与返回来源；③`03` 的补充命令与路由就绪后接识别待答入口；④按归档顺序 `03 → 04 → 05 → 06 → 07` 交 06 S9 接线。
- **不回退在途**：不改已有任务身份、预算台账、租约或终态。发布不排空在途任务。

## Schema、状态与存储

- 不新增或修改领域 DTO、公共命令、数据库表、迁移、部署配置或依赖。
- 任务仍使用现有 `pending`→`running`→`waiting-user-confirmation`／`completed`／`terminal-failure`／`cancelled` 状态机。排队与等待用户均不为活动执行槽。
- 取消继续由 `TransactionUnitV1` 原子写任务转换、审计与命令收据。
- 页面刷新只读取 `agent-task.read`，不得写任务状态或预算。

## 文件变化

- **修改**：`apps/worker/src/agent-runtime/runner.ts`、`apps/worker/test/agent-runtime/runner.test.ts`、`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`、`packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts`、`apps/web/src/agent/AssistantSession.tsx`、`apps/web/src/agent/AgentTaskContent.tsx`、`apps/web/src/agent/agentShared.tsx`、`apps/web/test/assistant-session.test.tsx`。
- **只复核不重写**：`apps/web/src/agent/sessionOrigin.ts` 的原位置语义。
- **所有权外**：`apps/web/src/app/**`、`apps/web/src/shell/**`、`apps/web/src/pages/**`、`ViewDisclosure` 与全部页面装配文件。
- **不修改**：`AGENTS.md`、主规格、03／04／06／07 工件、研究资料原件、工作流包、模型网关或部署编排。

## 验证与风险

- 并发测试必须证明满额任务无租约、无动作、无预算预占；释放后同一 `AgentTaskRefV1` 继续且累计用量不重置。
- 取消测试必须覆盖排队、运行中、等待确认与终态，区分不执行、协作停止与重复取消。
- UI 测试只断言任务状态、必要回应分支、取消计划、正式结果与返回来源等稳定行为，不锁定组件内部结构。
- 主要风险是槽循环失败后留下并行执行。实现必须等待所有槽收口后抛出首个失败，并保留现有租约与预算失败路径。
- `03` 未完成补充处理时，不影响 C08 排队、进度、取消与返回来源的实施。规则事实新修订按 03 的 `revisionRef` 恢复接口接入，识别待答入口按同一接口就绪后接入。
