# 调查依据

本件只服务 `05-rework-assistant-workspace` 的交付结果。证据分三级：静态代码阅读与子代理只读取证（本轮全部结论，逐条附 `文件:行`）、未运行项（构建、测试、迁移、连库、实机浏览器）、仓库外事实（llama-server 槽位配置）。票据与原型是已裁定意图，代码是事实源。

## 当前事实与复用选择

### 1. 决议核对

| 来源 | 已裁定结论 | 本 change 的落点 |
| --- | --- | --- |
| 票据 06 | 一个助手、两类对话；工作流对话每个工作流一个固定会话，结束前只能结构化回应，结束后解锁只读追问并收回写工具；自由对话多会话、可问可操作、写命令判权通过即执行、排除审批类动作、读跨范围写绑范围、不设硬预算；后台任务优先、对话让路；回链取代确认卡；助手页提供统一「待我回应」；完整视图可展开工具活动与用量、简洁视图不提供、两种视图都不展示思维链 | 全部承接；「待我回应」的来源与范围口径按用户 2026-12-11 决定收窄，见 §10 |
| 票据 09 | 助手工作台与任务详情保留；助手取消任务在迁移时补页面入口；处置建议与校准建议在简洁视图补页面入口，助手仍可产生 | 取消入口由本 change 补；其余页面入口归 `06` |
| 票据 15 | B7「助手并发与排队」是四个后端缺口之一；`02`–`06` 同一次发布全量切换、不设并存期、切换前排空在途 | 闸门由本 change 补；不设计并存期交互 |
| 票据 19 | 助手页与右侧助手属简洁视图九页之一；助手取消任务进助手页；完整视图可展开工具活动与用量、简洁视图不提供 | 助手页与右侧助手的内容与交互形态归本 change；其余页面形态、导航、路由与旧地址移除归 `06` |
| design-paths §H | H1 提问或交代工作、H2 确认助手将执行的业务动作、H3 展示同一次任务的实时进度、H4 回到结果或发起位置；查看进度不占推理名额；内部思维链不采集；广白走查「页面与助手接续」 | 承接；H2 的「确认」在自由对话下由判权通过即执行取代，回链承担结果与返回 |
| 用户 2026-12-11 决定 | 助手可执行动作范围为动作 1–12、20、24、25（按用户本人权限），排除动作 13–19、21、22、26 | 助手工具集按闭合命令目录的声明动作派生，见 §5 |
| 用户 2026-12-11 决定 | 第 27 个动作「助手会话」的枚举、平表与授权上下文上限由 `02` 承担；会话契约、路由条目、读面与对话形态由本 change 承接 | 会话读面声明动作 10，会话写命令声明动作 27 |
| 用户 2026-12-11 决定 | SD-A1 整条修订由本 change 接管，`02` 已撤回该条 delta | 本 change 改写 SD-A1 全文，含原由 `02` 承担的「空动作清单」措辞 |
| 用户 2026-12-11 决定 | 「待我回应」只收 Agent 等待提案与决定队列待决审批两类来源；业务问题与运行级等待项不在本 change 交付 | 见 §10 与 proposal 范围外 |
| 用户 2026-12-11 决定 | 「待我回应」不按范围过滤，显示当前用户有权限的全部事项 | 偏离票据 06 的「按当前范围过滤」，在 design 登记 |
| 用户 2026-12-11 决定 | 自由对话单次用户消息内保留「重复工具无进展」熔断与网关单次生成上限，跨会话不设累计硬预算 | 见 design 的预算决策 |
| 原型 | 简洁视图与走查件的右侧停靠区是单会话骨架；完整视图停靠区已有「待办／助手工作」双页签 | 尊重原型的会话头、工作结果、返回来源、工具折叠与输入框结构；两处偏离在 design 登记 |

### 2. 助手前端现状

- 助手前端共 8 个文件：`apps/web/src/agent/` 下的 `sessionOrigin.ts`、`agentShared.tsx`、`AssistantSession.tsx`、`AgentTaskProvider.tsx`、`AgentTaskContent.tsx`、`AgentDock.tsx`、`AgentContextNote.tsx`、`AgentDock.css`。
- **会话消息是纯前端投影**：`AssistantSession.tsx:114` 的 `assistantSessionMessagesV1(detail)` 只投影两条固定消息——用户侧为「发起方式」加「冻结输入」，Agent 侧为「任务状态」加「最近更新」；`AssistantSession.tsx:98` 的 `AssistantSessionMessageV1` 只有 `{role, fields:[{label,value}]}`，**没有自由文本正文槽位**。`AgentDock.tsx:48` 的注释写明助手当前没有自由输入。
- **提案是唯一真正的会话内交互对象**：`AssistantSession.tsx:196` 的 `assistantProposalPlanV1` 渲染确认卡，`AssistantSession.tsx:225` 经 `agent-task.confirm-command` 提交。
- **取消任务只有标签没有提交入口**：`agentShared.tsx:82-96` 的写分支常量含 `agent-task.cancel-task`，界面无提交按钮。
- **恢复入口只覆盖一种等待态**：`AgentTaskContent.tsx:157` 只对 `rule-fact-extraction` 的等待态提供 `resume-task` 入口。
- **任务类型标签表不是穷尽映射**：`agentShared.tsx:30` 的 `AGENT_TASK_TYPE_LABELS` 是 `Record<string, string>`，`04` 把任务类型扩到十三类后不会因类型检查失败，但新增类型会显示原始标识。
- **刷新**：`AgentTaskProvider.tsx:46` 的 `AGENT_TASK_REFRESH_INTERVAL_MS_V1 = 5_000`，`:527-556` 单在途 `setTimeout` 轮询，`:532-542` 终态停止。前端已有 SSE 封装 `apps/web/src/api/sse.ts:191` 的 `createRunSubscription` 与 `:256` 的 `createSseClient`（同时只保留一条连接），经 `apps/web/src/api/http.ts:813` 暴露为 `client.subscribe`，**当前无任何页面调用**。
- **停靠区**：`apps/web/src/shell/dock/RightDock.tsx:8` 的 `DockPanelV1 = "closed"|"todo"|"agent"`，`:44-48` 的 `DOCK_CONTRIBUTIONS_V1` 按能力位独立筛选 todo（`review-todo.read`）与 agent（`agent-task.read`）；助手页为 `apps/web/src/pages/AgentWorkbenchPage.tsx`。
- **视图深度与目标相反**：`ViewDisclosure.tsx:12` 的 `collapsible` 在两种视图模式都默认收起且可展开；主规格 `web/agent-audit-and-operations-ui` 的 SV-R8 要求「行动/校验明细、历史和技术身份可展开」。票据 06 要求简洁视图不提供工具活动与用量明细。
- **原位置是会话级视图状态**：`apps/web/src/agent/sessionOrigin.ts:1-9` 注释写明不写 `WebContextV1`、不在服务端任务上伪造锚点字段；`:44` 的 `sessionOriginNextV1` 在切工程与注销时清空。
- **路由**：`apps/web/src/app/business-routes.ts:550-570` 的 `business.agent` 提供 `/agent` 与 `/agent/tasks/:taskId`；`apps/web/src/app/routes.ts` 无 `/agent` 别名；`apps/web/src/app/navigation.ts:127-137` 的助手条目按 `agent-task.read` 判据。
- **前端读入口**：`apps/web/src/api/agentAuditOperations.ts` 只有单一读分支 `agent-task.read` 的六种 kind；`apps/web/src/api/client.ts:300` 查询提交、`:373` 命令准备、`:411` 命令发送。
- **现有测试**：`apps/web/test/assistant-session.test.tsx`（`:198` 首屏指令/消息/结果且工具行动、逐项校验、用量明细默认折叠；`:227` 消息流只由已登记事实组装；`:350`–`:425` 确认卡绑定当前已登记提案、确认前零领域写命令；`:468` 未选中任务是真实空态；`:502-581` 会话级原位置语义）、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/view-mode.test.tsx`、`apps/web/test/sse.test.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`。

### 3. 服务端会话、消息与轮次实体：不存在

- 迁移中与 Agent 相关的表只有 `agent_tasks`、`agent_task_attempts`、`agent_task_actions`、`agent_task_candidates`、`agent_command_confirmations`、`agent_task_transcript`（`packages/adapters/src/postgres/migrations/agent-task/deliver-unified-bounded-agent-runtime/000005_agent_task_runtime.ts:8/71/103/149/184` 与 `000066`）。
- `business.agent_task_transcript` 是**单个任务内的执行日志**，不是跨任务会话消息：entry 只有 `{sequence, turnNumber, loopNumber, kind, contentArtifactRef, actionId}`（`packages/core/src/agent-runtime/schema.ts:311`），只服务 V2 harness 的任务内上下文续接（`apps/worker/src/agent-runtime/runner.ts:939-965`）。
- `packages/contracts/src` 全量检索无 `AgentSession`／`SessionSchema`／`ConversationSchema`／`MessageSchema`；`packages/core/src/agent-runtime/schema.ts:317` 的 `"assistant"` 只是 transcript 的 kind 与消息 role。唯一名为 `*_sessions` 的表是 `business.local_sessions`（登录身份），与助手会话无关。
- 前端持有的是「当前选中任务」而非会话：`apps/web/src/agent/AgentTaskProvider.tsx:230` 的 `useState<Pick<AgentTaskRefView,"kind"|"reference">|undefined>`。

### 4. 领域命令在运行时内如何被调用；执行器无生产实现

- **工具是定义内的闭集**：`packages/core/src/agent-runtime/runtime.ts:750` 的 `AgentDomainToolV1` 以 `toolRef: VersionReference` 表达，`execute(input, context)` 直接转调领域端口（如 `packages/core/src/engineering-data/source-ingestion/service.ts:39`、`packages/core/src/identification/context/service.ts:2002`）。任务定义侧的白名单在 `packages/core/src/agent-runtime/schema.ts:376` 的 `AgentTaskDefinitionMetadataV1Schema.allowedToolRefs`，判定在 `packages/core/src/agent-runtime/runtime.ts:940` 的 `assertToolAllowed`。
- **领域写命令不走工具，走提案加确认**：`packages/core/src/agent-runtime/schema.ts:535` 的 `AgentCommandProposalV1Schema`；执行器接口 `packages/core/src/agent-runtime/runtime.ts:733` 的 `AgentCommandExecutorV1`，由 `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:2830` 在确认链路中调用。
- **该执行器在生产代码中没有实现**：`packages/**` 与 `apps/**` 内除测试桩（`packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts:341`）外无具体实现。与此一致，生产代码中不存在创建 `triggerMode: "interactive"` 任务的路径（全仓检索只命中 `postgres-agent-task-adapter.ts:1562` 的 launch-context 读取与测试）。
- **判权四层**（缺一不可）：命令边界 `postgres-agent-task-adapter.ts:842` 的 `#verify`；冻结边界 `:344` 的 `authorizationWithinFrozenScope`（调用点 `:2779`）；工具白名单 `runtime.ts:940`；领域内对象级复验（如 `packages/core/src/identification/context/service.ts:2052`）。
- **内嵌任务的创建方**（全部 `triggerMode: "embedded"`）：数据清洗 `packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts:2097`、资料接入 `packages/adapters/src/engineering-data/source-ingestion/service.ts:842`、评分规则编制 `packages/adapters/src/scoring-rules/postgres-scoring-rules-adapter.ts:787`、识别知识 `packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts:2790`。既有接缝是「领域模块在自己的命令事务里调 `startAgentTask`，用 `commandId`／`idempotencyKey` 保证幂等」，**没有**中心化的按需分发器。

### 5. HTTP 壳层与闭合命令目录

- 领域路由目录 `HTTP_ROUTE_CATALOG_V1`：`apps/api/src/http.ts:986-1402`（80 条），条目类型 `HttpRouteEntryV1` 在 `:692-706`，注册在 `:725` 的 `route()`；系统路由目录 `HTTP_SYSTEM_ROUTE_CATALOG_V1` 在 `:2040-2483`（42 条），条目类型 `HttpSystemRouteEntryV1` 在 `:2025-2038`。激活判定在 `:1403` 的 `activeHttpRouteCatalog`（端口未注入即不注册、不进 OpenAPI）。
- 端口注入位 `ApiPortsV1`：`apps/api/src/http.ts:577-687`，全部可选。请求组装 `assembleCommandRequest` 在 `:1429`、`assembleQueryRequest` 在 `:1448`；operationId 派生 `operationFor` 在 `:2543`；OpenAPI 生成 `buildOpenApiDocument` 在 `:2693`。
- 契约层命令与查询 Schema：`packages/contracts/src/ports/index.ts:1150` 的 `commandSchema` 与 `:1183` 的 `querySchema`。
- `03` 已定死：对外端点只承载动作命令族与四类读面族；路由条目 MUST 声明所属动作、请求 Schema、结果 Schema 与唯一 port 方法；同一业务事实的读面归并为唯一两段式协议（登记返回 `queryResultRef`，取结果用游标且 `limit ≤ 100`）。两段式样板：`projection.result-read` 契约 `packages/contracts/src/ports/index.ts:5008-5017`、实现 `packages/adapters/src/workflow/postgres-workflow-projection.ts:579`；C32 家族页上限 `C32_READ_PAGE_SIZE_MAX_V1 = 50`（`packages/contracts/src/ports/index.ts:3814`）。
- `03` 同时定死「助手读 MUST 跨范围，助手写 MUST 绑定当前范围三元组」（`openspec/changes/03-reshape-command-and-read-surfaces/specs/platform/http-command-query-sse-shell/spec.md:33`）。
- 路由条目当前仍以 `requiredCapability` 表达（`apps/api/src/http.ts:692-706`），`02` 归档后改为声明动作。

### 6. 模型网关与推理并发

- 三项能力齐备但**无任何并发、信号量或许可原语**：`packages/core/src/model/gateway.ts:32` 的 `ModelGatewayPortV1` 只有 `completeStructured`、`embed`、`streamConversation`；适配器 `packages/adapters/src/model/llamacpp-model-gateway.ts` 与 `network-api-model-gateway.ts`；`packages/adapters/src/model/model-gateway-runtime.ts` 是共享运行时工具（`OneSlotQueue` 在 `:52`，是 SSE 增量的单槽迭代器，**不是并发闸门**）。
- 配置 schema `packages/adapters/src/model/config.ts` 是 strictObject，含 `requestTimeoutMs`（`:39`、`:175`）、`streamIdleTimeoutMs`（`:40`、`:176`）、`maxResponseBytes`／`maxInputBytes`／`maxBatchItems`／`maxOutputTokens`／`contextWindowTokens`，**无并发、无许可、无排队、无重试字段**。
- `apps/worker/src/agent-runtime/runner.ts:430-449` 的 `maxConcurrentTasks` 是 `for` 循环内逐条 `await` 的每轮批次数，串行执行；部署侧 `scripts/deployment/start.mjs:2932-2933` 与 `:3144-3145` 只是 `leaseDurationMs` 加 `maxConcurrentTasks`（= `worker.maxConcurrency`），不是模型并发上限。
- 进程内唯一真正的信号量是 `packages/adapters/src/artifacts/filesystem-artifact-store.ts:154-175` 的私有 `class Semaphore`，只服务工件存储的 `maxConcurrentWrites`／`maxConcurrentReads`（`:206-207`），未导出、不跨进程。

### 7. 部署进程拓扑（决定性）

- **API 与 Worker 是两个独立进程**：两个 systemd 单元 `deployment/systemd/riskflow-api.service:13`（`node /opt/riskflow/app/dist/api/index.js`）与 `deployment/systemd/riskflow-worker.service:13`（`node /opt/riskflow/app/dist/worker/index.js`），各自独立 `EnvironmentFile` 与独立数据库角色（`deployment/config.example.json:42,77`）。CLI 一进程一角色：`scripts/deployment/start.mjs:3922-3940` 的 `parseArgs` 限定 `role: api|worker`。三 VM 拓扑见 `deployment/network.md:7-11`。
- **两侧各构造一份模型网关实例**：唯一构造点 `scripts/deployment/start.mjs:1904` 的 `createDeploymentModelGatewayV1`，内部为每个部署建 adapter 并放入函数内局部 `registry`（`:1913`、`:1948-1952`）；调用点 `:2414`（`createDeploymentGraphsV1` 内）、`:3146`（Worker 侧资料导入另建第二份）；API 进程 `:3663`、Worker 进程 `:3292` 各自调 `createDeploymentGraphsV1` 自建 `host.modelGateway`。
- **结论**：任何仅靠模块级信号量或队列的实现只能约束单一进程，无法实现「后台优先、对话让路」的跨进程优先级。
- **可复用的跨进程机制**：PostgreSQL advisory lock 加租约行——`packages/adapters/src/deployment/operations.ts:108`（`AUDIT_ADVISORY_LOCK_NAMESPACE`）、`:139-143`（`advisoryLockKeyFor`，注释「只用于进程间串行，不承载业务身份」）、`:174-177` 与 `:225-227`（`pg_advisory_xact_lock`）；行表 `business.deployment_operations` 含 `lease_owner`／`lease_until`／`revision`（`packages/adapters/src/postgres/migrations/platform/deliver-offline-private-deployment-and-operations/000056_deployment_operations.ts:53,60,66-67`）。**语义边界**：现有实现是布尔互斥且随事务提交释放，不是 N 槽计数许可池，也不适合跨越一次长时模型请求的生命周期。
- 仓库**无 Redis、消息中间件或任何 `business.*` 名额表**；外部组件只有 PostgreSQL、Qdrant、llama.cpp、MinerU。任何跨进程方案必须落在 PostgreSQL 内。

### 8. SSE 与会话事件流接缝

- 现行 SSE 实现 `apps/api/src/sse.ts`：事件名 `domain-event-ref.v1` 与 `error.v1`（`:22-23`）；上限 schema `:25-35`（poll ≤ 60s、heartbeat ≤ 300s、batch ≤ 256、连接 ≤ 1h、缓冲 ≤ 16MiB）与默认值 `:38-44`；帧格式 `:51-77`（`id` 为领域 `eventId`，`data` 只含 `schemaVersion`／`workflowRunRef`／`domainEventRef`）；心跳 `:79`；安全错误帧 `:81-93`；订阅循环 `:190-326`（游标来自 `initialAfterEventId` `:227`，重复事件按 `cursor` 加 `sentEventIds` 幂等收口 `:270-286`，背压 `writeFrame` `:161-186`）。
- 端口注入位 `runEventSubscription`：`apps/api/src/http.ts:609-618`；路由条目（系统路由 kind `"sse"`）`:2277-2282`；激活判定 `:2492`；OpenAPI operationId `riskflow_subscribe` `:2615-2618`；处理入口 `apps/api/src/app.ts:1547-1662`（授权 `branch:"projection.subscribe"` 在 `:1588,1596`，响应头与 hijack 在 `:1645-1653`，关服中止全部连接 `:1671-1675`）。
- **`03` 之后 SSE 仍是可用对外能力**：被删的是路由目录中的 `projection.subscribe` 查询分支条目（`apps/api/src/http.ts:1252-1259`），不是 SSE 传输端点；`03` design D-12 写明「`projection.subscribe` 恒失败且 SSE 已承载」，归位表把 `riskflow_subscribe` 列为读面族的运行进度订阅。
- 硬约束：不得复活 `projection.subscribe` 分支；新端点须按读面族登记并声明动作；流中不得出现模型正文或思维链（主规格 `platform/http-command-query-sse-shell` 的「SSE 必须有界并避免敏感信息泄露」）。
- 现有测试：`apps/api/test/sse.test.ts`（`:76-86` 帧只含闭合引用；`:88-109` 耐久游标透传；`:111-131` 心跳不推进游标；`:133-169` 开流后失败发 `error.v1` 且不含 `stageCode`／`id`／`stack`）、`apps/api/test/http-shell.test.ts:1787-1986`（运行时集合与 OpenAPI 同源、canonical runId 往返、逐事件授权、非法输入零授权零订阅）。

### 9. 审计写入链路

- `AuditAppendV1Schema`：`packages/core/src/persistence/schema.ts:36-51`，`z.strictObject`，必填 9 项（`auditEntryId`／`projectId`／`action`／`targetRef`／`actorRef`／`authorizationContextRef`／`occurredAt`／`recordedAt`／`version`），可选 5 项（`reasonRef`／`commandId`／`idempotencyKey`／`runId`／`threadId`）。
- 写入统一经 `packages/adapters/src/postgres/transaction-unit.ts:189` 的 `execute()`，`:242-244` 做 `AtomicCommitV1Schema.safeParse` 与 `assertCommitBelongsToCommand`（`:60-93`，其中 `:66-71` 强制 `audit.actorRef === command.actorRef`），插入 `audit.entries` 在 `:247-267`。持久化类型 `packages/adapters/src/postgres/types.ts:24-40` 的 `AuditEntryRow`（14 列）。
- 建表 `packages/adapters/src/postgres/migrations/platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.ts:41-62`；授权同文件 `:162` 的 `GRANT SELECT, INSERT` 与 `:170` 的 `REVOKE UPDATE, DELETE`。**全仓无 `ALTER TABLE audit.entries` 记录**；可空扩展列的先例是 `business.review_tasks.superseded_by_command_id`（`.../platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.ts:74-75`）。
- **读面是逐字段白名单投影**，加字段需同步四处：`packages/core/src/review-audit/ui-read.ts:84-101` 的 `ReviewActivityEntryV1Schema`、`packages/adapters/src/review-audit/postgres-review-audit-read.ts:116-125` 与 `:833-845` 的 `entryFromAuditRow`、`apps/web/src/api/agentAuditOperations.ts:812-880` 的 `readReviewActivities`、`apps/web/src/pages/AuditLogPage.tsx:226-289`。
- **审计不产生独立 outbox 事件**：事件载荷 `DomainEventMetadataV1Schema`（`packages/contracts/src/events/index.ts:46-61`）只含 `auditTrailRef`；一致性校验在 `transaction-unit.ts:87-88`。
- **兼容性**：strictObject 增加可选字段后，既有对象字面量不传该字段仍能通过 `safeParse`；现有测试均按列白名单断言，无字段全集快照。构造 audit 字面量约 100 处，无需改动。
- 绕过事务单元的直接插入共 6 处：`packages/adapters/src/artifacts/postgres-artifact-registry.ts:1025-1042`、`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:3366-3382`、`packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts:3305-3322`、`packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts:1361-1378`、`packages/adapters/src/scoring-rules/postgres-scoring-rules-adapter.ts:2884-2901`、`packages/adapters/src/retrieval/postgres-retrieval-adapter.ts:1797-1814`。

### 10. 「待我回应」的来源读面

- **Agent 等待提案（可复用）**：`packages/core/src/agent-runtime/ui-read.ts:265-272` 的 `AgentTaskReadQueryV1Schema` 是 6 个 kind 的判别联合，统一能力 `agent-task.read`；list 入参 `:239-245` 只有 `taskType`／`status`／`parentRunRef`／`cursor`／`pageSize`，无排序参数（服务端固定 `created_at asc, agent_task_id asc`，`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:1141-1142`）；页大小上限 50、默认 25（`ui-read.ts:46-49`）。内部七态在 `packages/core/src/agent-runtime/schema.ts:41-49`，公开态回落映射在 `packages/core/src/agent-runtime/state.ts:76-102`，`status:"waiting"` 在适配器 `:1118-1123` 展开为内部态集合。既有「等待用户」实指等待命令提案确认（`:1633-1659`）。
- **审批事项（依赖 `03`）**：`03` 删除 `review-audit.queue-read` 与 `review-todo.read`，新增「决定队列」读面承接四个审批点的待决对象（`openspec/changes/03-reshape-command-and-read-surfaces/design.md:93`），并新增通用表 `approval_submissions`／`approval_decisions`（`design.md:108`）。本 change 只消费该读面。
- **业务问题（不存在，用户决定不交付）**：`packages/core/src/identification` 内 `question`／`clarification`／业务问题／补充事实全部无命中；`packages/contracts/src` 无 `risk-identification.supplement` 契约；迁移目录无补充事实表。`03` 只规划了写命令（`openspec/changes/03-reshape-command-and-read-surfaces/specs/platform/http-command-query-sse-shell/spec.md:123,134`），未规划读面。
- **运行级等待项（无清单读面，用户决定不交付）**：`WaitingRefV1Schema` 有 7 个 kind（`packages/contracts/src/ports/index.ts:901-937`），但只作为单次运行结果里的可选字段出现（`packages/core/src/workflow/schema.ts:70-79,156`），无跨运行清单读面，也无单元过滤。
- **聚合的现成实现**：`packages/contracts/src/ports/index.ts:7618-7862` 的四来源待办契约与 `ReviewTodoReadPortV1`；聚合服务 `packages/core/src/search-dock/service.ts:574-862`，其中来源分支与能力位表 `:81-93`、页大小 `:114-115`、来源绑定游标 `:168-180,220-237`；「独立授权／计数／分页／失败」分别由 `:579-620`、`:835`、`:235,839-847`、`:807-828` 表达。路由 `apps/api/src/http.ts:1377-1383`，装配 `scripts/deployment/composition/api-ports.mjs:466-486,596`。前端 `apps/web/src/shell/dock/TodoPanel.tsx:23-26` 两组四来源、`:332-346` 独立失败态。
- **范围过滤**：现有待办查询载荷无 `unit` 字段（`packages/contracts/src/ports/index.ts:7764-7769`），Agent list 亦无（`packages/core/src/agent-runtime/ui-read.ts:239-245`）。用户已决定「待我回应」不按范围过滤，因此不需要单元参数接线。

### 11. 迁移接缝

- `packages/adapters/src/postgres/migrations/provider.ts:9-20` 的 `POSTGRES_MIGRATION_DOMAINS` 共十个：`platform`、`engineering-data`、`knowledge-modeling`、`risk-identification`、`risk-assessment`、`warning-response`、`review-audit`、`agent-task`、`workflow`、`query-projection`。
- 路径必须是 `domain/changeId/file` 三段（`:76-95` 的 `validatePath`），文件名 `^([0-9]{6})_([a-z0-9]+(?:[-_][a-z0-9]+)*)\.(ts|js|mjs|cjs)$`（`:25`），序号与文件名全局唯一（`:132-137`）。现有最大序号 `000075`。
- `grantApp`／`grantAppendOnly` 写在各迁移文件内；`audit.entries` 只有 `SELECT, INSERT`，新列不需要额外授权。

### 12. 现状流程

```mermaid
flowchart LR
  P[业务页面或导航助手条目] --> D[右侧停靠区 RightDock]
  D --> A[AgentDock 助手页签]
  A --> T[AgentTaskProvider 单在途轮询 5000ms]
  T --> R[agent-task.read 单一读分支六种 kind]
  R --> S[AssistantSession 两条固定投影]
  S --> C[确认卡 agent-task.confirm-command]
  C -.-> X[AgentCommandExecutorV1 无生产实现]
  W[Worker runner 内嵌任务] --> R
  G[模型网关三项能力] --> W
  G -.->|无并发闸门| A
```

实线为已核实关系（`apps/web/src/shell/dock/RightDock.tsx:44-48`、`apps/web/src/agent/AgentTaskProvider.tsx:46`、`apps/web/src/agent/AssistantSession.tsx:114`、`apps/api/src/http.ts:986-1402`、`apps/worker/src/agent-runtime/runner.ts:430-449`）。虚线为未知或缺失环节：确认后的领域命令执行器无生产实现；助手与 Worker 分属两个进程，模型网关两侧各一份实例，无跨进程并发闸门。

## 能力缺口与证据

| 缺口 | 证据位置 | 本变更是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 服务端会话、消息与轮次实体不存在 | 迁移只有六张 Agent 表；`packages/contracts/src` 无会话契约 | 依赖 | 本 change 新建 |
| 助手无后端入口，无会话端点 | `HTTP_ROUTE_CATALOG_V1` 与系统路由目录无会话条目 | 依赖 | 本 change 登记在闭合目录 |
| 领域命令执行器无生产实现 | `AgentCommandExecutorV1` 在 `packages/**`、`apps/**` 无实现 | 依赖（自由对话直接调领域命令，不经提案确认） | 本 change 新建对话运行器；交互提案确认链路的执行器实现仍缺，由后续 change 补 |
| 推理并发闸门不存在 | 模型网关无并发原语；API 与 Worker 两进程各一份实例 | 依赖 | 本 change，落在 PostgreSQL |
| 审计无「执行方式」字段 | `AuditAppendV1Schema` 与 `audit.entries` 均无该维度 | 依赖 | 本 change 加可选字段与可空列 |
| 助手任务取消无提交入口 | `agentShared.tsx:82-96` 只有写分支常量 | 依赖 | 本 change 补助手页入口 |
| 简洁视图仍可展开工具活动 | `ViewDisclosure.tsx:12`；主规格 SV-R8 要求可展开 | 依赖 | 本 change 改写呈现条文与组件 |
| 任务类型标签表不穷尽 | `agentShared.tsx:30` 是 `Record<string, string>` | 依赖 | 本 change 登记助手侧标签表 |
| 业务问题事实与读面不存在 | 识别侧无问题实体；`03` 只规划写命令 | 不依赖（用户 2026-12-11 决定不交付） | 后续 change 补事实与读面后接入 |
| 运行级等待项无跨运行清单读面 | `WaitingRefV1Schema` 只作运行结果可选字段 | 不依赖（用户 2026-12-11 决定不交付） | 后续 change |
| 迁移序号 | 现有最大 `000075`；`03`、`04` 占用后续序号 | 依赖 | 实施时取全局下一个可用序号，不在规划期锁定 |

## 影响方案的未知项与实验

本轮未运行任何构建、测试、迁移、连库或实机浏览器检查；所有「测试断言」均来自源码中的 `it(...)` 标题与相关实现代码。下列未知项不改变方案选择，但影响实施细节：

1. **llama-server 实际槽位与 `--parallel` 取值**：配置在 `/opt/riskflow/inference/server.json`，不在仓库内（`deployment/systemd/riskflow-model.service:12`）。闸门槽位数因此必须由版本化部署配置冻结并带默认值，不能在代码里写死。
2. **`02`、`03`、`04` 的落地状态**：本轮只检索了动作枚举与闭合命令目录关键词（均无命中），未逐条核对 tasks 勾选与归档状态。实施前需确认前置 change 已归档。
3. **助手代执行命令的 `action` 取值**：`AgentCommandExecutorV1` 无生产实现，无法确认业务写命令的审计 `action` 最终取值；本 change 的执行方式字段与 `action` 正交，不依赖它。
4. **会话事件流的端点形态**：复用 `riskflow_subscribe` 的传输形态还是新登记会话级订阅端点，本 change 在 design 定死；两者都受 `03` 的闭合目录与两段式读面约束。
5. **迁移 domain 归属**：会话表与 `audit.entries` 新列放 `agent-task` 还是 `platform`，两者都在白名单内，本 change 在 design 定死。

## 结论与承接

已足够作出选择：助手工作台运行时作为新 capability 承载会话、消息、轮次、两类对话、排队与让路、回链、待我回应、助手可执行动作范围、审计执行方式与呈现规则；推理名额闸门落在 PostgreSQL 行租约而非进程内信号量；助手工具集由闭合命令目录按声明动作派生；待我回应只聚合 Agent 等待提案与 `03` 决定队列两类既有读面。

真正阻塞项：无。剩余验证由实施阶段承接——闸门在真实双进程部署下的优先级行为、会话事件流在真实 SSE 宿主上的有界性、审计新列在正式迁移上的可重复执行、以及 `03` 决定队列落地后待我回应的接线，均在实现与 verification 中取证。
