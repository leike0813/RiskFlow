# 变更提议

## Why

现有 Agent 工作台已经以任务目录、任务详情和有界刷新为事实源，但任务正文仍把冻结输入和状态投影成固定“用户指令／助手消息”，排队中的任务只显示为“待执行”，必要回应入口只覆盖一个分支，取消只有分支标签而没有提交入口。Worker 的 `maxConcurrentTasks` 当前表现为逐条 `await` 的批次数量，配置多个名额也不能同时推进多项任务。

本 change 把助手收敛为任务工作台：显示真实任务进度，提供原任务所需回应与取消，保留返回来源，并在 C08 既有持久队列、租约和冻结预算台账上落实 B7 并发名额。不再建设会话、自由对话、工具目录、自动代写、执行方式字段、对话模型闸门或新存储。

## What Changes

- **任务中心进度**：停靠、工作台与详情继续共享同一精确任务、单在途刷新与安全投影。首屏显示任务状态、最近更新、当前已登记动作、预算、必要回应与正式结果，不再渲染固定用户／Agent 消息或另一份会话正文。`pending` 如实显示为等待 Worker 执行名额的“排队中”，不显示未经登记的队位或预计开始时间。
- **必要回应**：仅按任务真实等待分支提供。待确认提案沿用原确认卡。规则事实修订在既有事实页或任务正文直接确认后取得 `revisionRef`，再以 `ruleFactReview: {expectedTaskVersion, revisionRef}` 恢复原任务。一般缺项仍走 `agent-task.resume-task` 文本补充。带识别上下文的待答项调用 03 的 `risk-identification.supplement`。历史决定仅按原登记等待续办或追溯。识别任务待答项复用 `03` 的 `risk-identification.supplement`，绑定原任务版本与精确部分结果。任何回应均不新建任务、不扩大来源、不重置预算。
- **取消**：非终态任务经既有 `agent-task.cancel-task` 和原统一确认提交。排队任务取消后不得被领取，运行中任务接收协作取消，保留已提交事实、工件与审计。等待人工确认的任务也可取消，确认与取消只能有一个成立。
- **返回来源**：复用既有 `sessionOrigin.ts` 的会话级浏览器状态，返回原业务地址、查询串、片段标识和工程上下文。本 change 不新增服务端锚点或存储，切工程与注销继续清空。
- **B7 并发排队**：`maxConcurrentTasks` 改为真实执行名额。每个空闲名额只领取一个任务，名额已满时其它可运行任务保持 `pending` 且没有租约、动作或预算预占。释放后按既有队列顺序领取，并以同一任务引用从原 transcript、预算台账和执行进度继续。查看进度只读既有任务事实，不领取租约、不消费预算、不占推理名额。

## 边界

- 不新增 capability、会话、消息或轮次实体，不建自由对话、多会话、`assistant-dialog`、工具目录、自动代写或新数据库表。
- 不新增 `executionMode`、模型推理名额闸门、对话模型优先级或 SSE 会话端点。
- 不解除既有交互提案确认与冻结预算，不改 `AGENTS.md`，不排空在途运行或任务。
- 任务类型保持当前九类。`04` 的人工绑定不新增 Agent 任务类型，本 change 不扩充类型标签。
- `06` 独占壳层、地址、页面装配、`ViewDisclosure` 与四件旧分层组件的删除。本 change 不修改这些页面或组件。`06` 的 S9 在自身实现时接入本 change 的任务正文。
- 实机业务验收归 `07`。本 change 只提供任务行为与本地自动化验证。
- 03、04、06、07 的工件与生产源码均由各自 change 负责。

## 完成判据

- 停靠、工作台与任务详情对同一任务显示同一状态、进度、预算、必要回应与正式结果，最多一个在途刷新，不出现第二份会话正文。
- `pending` 任务显示为排队中，且页面读取或刷新不产生 claim、预算用量或推理名额占用。
- 达到 `maxConcurrentTasks` 时另一可运行任务保持 `pending`；释放一个名额后同一任务引用继续，已用 turn、token 和墙钟不重置。
- 取消排队任务后它不被领取，模型与领域工具不执行；取消执行中任务停止后续动作并保留已成立事实。
- 待确认提案、规则事实新修订、规则事实缺项与识别待答项只显示各自真实回应入口，提交后刷新原任务。
- 从业务页进入任务视图后可返回原位置，返回不产生业务写入，切工程或注销清空。
- `openspec validate 05-rework-assistant-workspace --strict --no-interactive` 通过。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/unified-bounded-agent-runtime`：明确既有持久任务队列上的真实并发名额、排队、同任务续办、排队取消与只读进度。
- `web/agent-audit-and-operations-ui`：把任务进度、必要回应与取消入口收敛到既有任务事实，保留提案确认和正式结果。

## 依赖与顺序

- 直接依赖 `02-unify-authorization-on-actions` 的任务读写与取消动作判权。
- `03-reshape-command-and-read-surfaces` 提供 `risk-identification.supplement` 契约、路由与处理逻辑。本 change 只调用，不复制其 Schema、授权或恢复事务。
- `04-establish-evaluation-units-and-bindings` 的人工绑定不增加 Agent 类型，按归档顺序位于本 change 之前，但不提供本 change 的阻塞接口。
- `06-migrate-pages-to-new-paradigm` 在 S9 接入本 change 的任务正文，并负责壳层、地址、页面装配与旧分层组件删除。
- `07-accept-with-guangbai-case-package` 实机观察 B7，不在本 change 创建验收结论。
- 开发顺序按接口就绪分段：C08 排队可先独立实施；任务正文先接既有任务读面、取消与返回来源；识别补充在 `03` 处理接口就绪后接入。归档顺序保持 `03 → 04 → 05 → 06 → 07`。

不新增依赖、版本化包或部署配置。

## 追溯

任务工作台只新增观察、必要回应和取消入口，不改变识别与评估确定性步骤。识别与评估仍由既有领域命令和内嵌任务执行，RI-S1～RI-S6、RA-S1～RA-S7 的阶段契约、检索身份、P/C 计算、风险矩阵、阈值判断、适用性元数据与规则版本不变。

## 决策依据

- 本轮任务约束：05 只保留真实任务进度、原任务必要回应／取消、返回来源与 B7 并发排队，复用 C08 持久任务队列、并发名额与冻结预算。
- 本轮任务约束：不建新的对话系统、自由／多会话、`assistant-dialog`、工具目录、自动代写、`executionMode`、对话模型闸门或新存储，不解除原确认与预算，不改 `AGENTS.md`，不排空在途。
- 本轮任务约束：03 负责识别补充命令，05 复用；04 人工绑定不新增 Agent 类型；06 独占壳层、地址、页面装配和 `ViewDisclosure` 删除，S9 接 05。
- 既有实现事实：`apps/worker/src/agent-runtime/runner.ts` 的 `runOnce` 当前串行执行每批 claim，`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 已提供 `FOR UPDATE SKIP LOCKED`、取消过滤、租约和冻结预算台账。
