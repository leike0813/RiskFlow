# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph contracts[packages/contracts]
    C1[assistant-workspace 会话/消息/轮次契约]
    C2[待我回应聚合契约]
    C3[命令信封 executionMode 可选字段]
  end
  subgraph core[packages/core]
    S1[会话领域服务]
    S2[对话运行器]
    S3[助手工具目录端口]
    S4[待我回应聚合服务]
    S5[推理名额闸门端口]
  end
  subgraph adapters[packages/adapters]
    A1[PostgreSQL 会话存储]
    A2[PostgreSQL 名额闸门]
    A3[模型网关名额包装]
  end
  subgraph api[apps/api]
    R1[会话读面与写命令路由条目]
    R2[助手命令提交接缝]
    R3[会话事件流 SSE]
  end
  subgraph web[apps/web]
    W1[助手页与右侧助手]
    W2[待我回应]
  end
  W1 --> R1
  W2 --> R1
  R1 --> S1
  R1 --> S2
  S2 --> S3
  R2 --> S3
  S2 --> R2
  S2 --> A3
  A3 --> S5
  A3 --> A2
  S1 --> A1
  S4 --> R1
  R3 --> S1
  C1 --> S1
  C2 --> S4
  C3 --> R2
  R2 -->|既有命令路径| D1[领域端口与事务单元]
  D1 --> A1
```

会话、消息与轮次的事实源是 `packages/contracts/src/assistant-workspace` 与 `packages/core/src/assistant-workspace`；助手不新建第二套领域事实——工作流对话的运行与任务事实仍由既有读面提供，会话只持久化会话自有内容。助手写命令经 `apps/api` 的助手命令提交接缝走**既有命令路径**（同一路由条目、同一授权签发、同一幂等与审计），因此不产生平行命令目录。

## 方案与接口

### 复用与新增

- **复用**：闭合命令目录与路由条目（`apps/api/src/http.ts:986-1402`）、命令请求组装（`:1429`）、授权签发与判权、既有命令信封与幂等边界、事务单元与审计写入（`packages/adapters/src/postgres/transaction-unit.ts:189`）、Agent 任务读面（`packages/core/src/agent-runtime/ui-read.ts:265`）、待办聚合的「独立授权／计数／分页／失败」表达（`packages/core/src/search-dock/service.ts:574-862`）、SSE 传输与前端订阅封装（`apps/api/src/sse.ts`、`apps/web/src/api/sse.ts:191,256`）、前端单在途轮询（`apps/web/src/agent/AgentTaskProvider.tsx:46,527-556`）。
- **新增**：会话／消息／轮次契约与领域服务、PostgreSQL 会话存储、对话运行器、助手工具目录端口、助手命令提交接缝、推理名额闸门（端口 + PostgreSQL 行租约 + 网关包装）、待我回应聚合读面、会话事件流端点、助手页与右侧助手的页签／回链／视图深度改造。
- **不新建**：第二套命令目录、第二套事实读面、第二套会话事实、Agent 任务信封与预算台账（自由对话不建任务）、进程内信号量（跨进程无效）。

### 助手工具目录端口

`packages/core/src/assistant-workspace/ports.ts` 定义 `AssistantCommandCatalogPortV1`，条目形状为 `{ commandRef, declaredActions, requestSchema, invoke }`。实现由 `apps/api` 从 `activeHttpRouteCatalog` 派生：只保留 `mode === "command"`、声明动作全部落在助手可执行范围内、且当前用户持有全部声明动作的条目。模型只能产出该条目的 strict 请求 Schema 允许的载荷；`invoke` 走助手命令提交接缝，不绕过既有授权与幂等。

### 关键交互

```mermaid
sequenceDiagram
  participant U as 用户
  participant W as apps/web 助手
  participant A as apps/api 会话端点
  participant R as 对话运行器
  participant G as 名额闸门
  participant M as 模型网关
  participant C as 助手命令提交接缝
  participant D as 领域端口与事务单元
  U->>W: 发送消息（写命令类）
  W->>A: assistant.session-command / send-message
  A->>R: 创建轮次并启动
  R->>G: acquire(priority=dialogue, holderRef=session)
  alt 槽位被后台任务占用
    G-->>R: 等待 + 占用者
    R-->>W: 事件流推送「后台任务执行中，对话等待模型」与占用者
    G->>R: 名额可用
  end
  R->>M: streamConversation / completeStructured
  M-->>R: 受控文本增量与终态
  R->>C: 提交类型化命令（executionMode=assistant）
  C->>C: 按当前会话重新签发授权并判权
  alt 判权失败
    C-->>R: 结构化拒绝
    R-->>W: 消息呈现拒绝原因，不产生业务写入
  else 判权通过
    C->>D: 既有命令路径
    D-->>C: 结果引用
    C-->>R: 结果引用
    R-->>W: 消息附「查看结果」与「返回来源」
  end
  R->>G: release
  Note over R,A: 连接中断时轮次作废；已提交的业务命令事实与审计保留
```

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 会话、消息与轮次契约的唯一事实源是 `packages/contracts/src/assistant-workspace`；持久化为三张表 `business.assistant_sessions`、`business.assistant_session_messages`、`business.assistant_session_turns`。会话行含 `session_id`、`project_id`、`owner_actor_id`、`session_kind`（`workflow`／`free`）、`workflow_run_ref`、`package_ref`、`status`、`created_at`、`updated_at`、`version`；消息行含 `message_id`、`session_id`、`sequence`、`turn_id`、`role`、`answer_text`、`safe_fields`、`result_ref`、`recorded_at`；轮次行含 `turn_id`、`session_id`、`sequence`、`status`、`started_at`、`ended_at`、`model_deployment_ref`、`usage`、`error_code` | 消息只存最终回答正文、结构化安全投影与正式结果引用，不存原模型响应与思维链；原模型响应仍由网关按 C04 存为受保护工件。备选「只存工件引用」会让会话读面必须回读工件，破坏有界读取 | 契约、core、适配器、迁移、读面 |
| D-02 | 工作流对话的会话只持久化**会话自有内容**（用户结构化回应、追问、助手回答）；运行进度、动作、候选、校验、预算与结果仍由既有运行与 Agent 任务读面提供并在会话内呈现，MUST NOT 复制为会话消息 | 复制会产生第二套事实，违反「不得复制会话」与 03 的单一读面口径 | 会话服务、读面、前端 |
| D-03 | 工作流对话的解锁状态由该工作流运行的终态派生，不单独落库：`running` 与等待态下会话为「进行中」，只接受结构化回应；运行进入终态后会话转为「已解锁只读」。解锁后写工具集为空，只保留只读追问与该工作流所属范围的业务事实读取 | 状态派生避免与运行状态不同步；单独落库需要额外同步与一致性处理 | 会话服务、工具目录、读面 |
| D-04 | 自由对话轮次在 **API 进程内**执行，绑定一次用户消息请求的生命周期；不创建 Agent 任务，不产生工作流运行。轮次内每条领域命令经助手命令提交接缝执行。连接中断时该轮次作废且不自动续办，轮次内已提交的业务命令事实与审计保留 | 轮次必须能按当前会话重新签发授权，Worker 进程没有会话；「不建任务」来自票据 06。备选「Worker 侧执行」需要把会话凭据传给 Worker，违反「Worker 不依赖旧会话或过期启动授权」 | 对话运行器、API、前端 |
| D-05 | 助手工具目录由应用层从 `activeHttpRouteCatalog` 派生并经 `AssistantCommandCatalogPortV1` 注入 core；core 不读 API 的路由目录 | 四层边界：core 只依赖端口，应用层提供实现。避免在 core 里复制一份命令清单 | 契约、core、apps/api |
| D-06 | 助手可执行动作范围是闭合集合：动作 1–12、20、24、25；排除动作 13–19、21、22、26。工具条目必须同时满足「声明动作全部落在范围内」与「用户本人持有全部声明动作」 | 用户 2026-12-11 决定：助手只调业务过程类命令，任务发起／继续／取消与提案确认一律由人操作，审批类动作助手不能批准 | 工具目录、判权、前端 |
| D-07 | 助手写命令判权通过即执行，不生成待确认提案。每条命令在提交前由服务端按**当前会话**重新签发授权上下文并判权，不复用发起轮次时的授权 | 票据 06「判权通过即执行」；逐条重新签发保证撤权在下一条命令即生效 | 助手命令提交接缝、授权、审计 |
| D-08 | 审计「执行方式」：`CommandEnvelopeSchema`、`AtomicCommandV1Schema`、`AuditAppendV1Schema` 各新增可选 `executionMode`（`"direct"`／`"assistant"`）；事务单元插入 `audit.entries.execution_mode` 时取 `audit.executionMode ?? command.executionMode ?? "direct"`，`assertCommitBelongsToCommand` 校验两者不冲突；六处绕过事务单元的直接插入在命令带 `assistant` 时写该列；读面四处同步投影。助手命令提交接缝在模块请求上置 `executionMode: "assistant"`，领域适配器构造 `AtomicCommandV1` 时作机械可选透传 | 审计必须与写入同事务落库，不能靠来源登记表加读面 join（存在登记与写入不一致的窗口）。提交人仍由 `assertCommitBelongsToCommand` 强制等于命令 `actorRef`，即用户本人。备选「AsyncLocalStorage 隐式上下文」被拒：隐藏耦合且无法在审计行上自证 | 契约、core、适配器、迁移、审计读面、前端 |
| D-09 | 助手读按用户读权限跨范围，不接受单元参数收窄；助手写命令必须携带当前范围三元组对应的单元参数，缺失以契约失败拒绝 | 与 03 的「助手读跨范围写绑单元」一致；单元参数不扩大授权范围 | 工具目录、命令提交、读面 |
| D-10 | 自由对话不设跨会话累计硬预算（无 turn 主控、无累计加权 token 台账）；单次用户消息内保留「重复工具无进展」熔断与网关单次生成上限。单次模型请求仍受网关冻结的上下文窗口、输入输出上限与超时约束 | 用户 2026-12-11 决定。熔断与单次上限是 harness 保险丝而非任务预算，避免无界循环 | 对话运行器、网关 |
| D-11 | 推理名额闸门落在 PostgreSQL：`business.model_inference_permits`（每槽一行，含 `slot_index`、`holder_kind`、`holder_ref`、`acquired_at`、`lease_until`、`revision`）与 `business.model_inference_waiters`（含 `holder_kind`、`holder_ref`、`priority`、`requested_at`、`expires_at`）。槽位数、租约时长、重试间隔与优先级由版本化部署配置冻结，槽位数默认 1。取名额按 `priority` 升序、`requested_at` 升序；后台任务 `priority=0`，对话 `priority=1`；对话在有后台等待者时不再取新名额。闸门只覆盖业务 LLM 的 `completeStructured` 与 `streamConversation`，`embed` 不占名额。包装点在 `scripts/deployment/start.mjs` 的 `createDeploymentAuthorizedModelGatewayV1` 之外，API 与 Worker 两侧各包一层 | API 与 Worker 是两个独立 systemd 进程、各自构造网关实例（investigation §7），进程内信号量无法实现跨进程优先级；仓库无 Redis 等外部组件。备选「advisory lock」被拒：现有实现是随事务释放的布尔互斥，不适合跨越一次长时模型请求 | core 端口、适配器、迁移、部署装配、网关 |
| D-12 | 会话事件流是新登记的 SSE 端点 `GET /api/v1/projects/:projectId/assistant/sessions/:sessionId/events`，`kind: "sse"`、显式 `operationId: "riskflow_assistant_subscribe"`，声明动作 10。流中只出现闭合事件引用（会话引用 + 事件序号），不携带消息正文、模型正文、思维链或命令入口；客户端据引用回到会话读面重取。沿用 `apps/api/src/sse.ts` 的上限、心跳、背压与安全错误帧 | 事件流只作唤醒信号，避免成为第二套事实面。显式 operationId 是因为 `operationFor` 按 kind 派生，两个 `sse` 条目会撞名 | apps/api、前端、规格 |
| D-13 | 会话端点登记：读面 `assistant.session-read`（kind 判别 `list`／`detail`／`messages`／`turns`，游标续页，页大小上限 50，声明动作 10）、写命令 `assistant.session-command`（kind 判别 `create-session`／`send-message`／`end-session`，声明动作 27）、聚合读面 `assistant.awaiting-response`（声明动作 10）。三者均为**直接有界查询／命令**，与 `agent-task.read` 同型，不引入两段式登记 | 03 的两段式要求针对被归并的工程数据登记查询；`agent-task.read` 与 C35 窄读都是直接有界查询。会话读面若走两段式需扩展 `projection.result-read` 的结果项联合，跨到 03 的领地 | 契约、路由、core、适配器、前端 |
| D-14 | 助手执行完业务动作的消息附「查看结果」与「返回来源」两个链接，取代确认卡。「查看结果」由消息的 `result_ref` 派生到规范承载地址；「返回来源」沿用现有会话级原位置视图状态（`apps/web/src/agent/sessionOrigin.ts`），不落库。返回动作不产生业务写入 | 票据 06。确认卡只保留给交互 Agent 任务的提案确认 | 会话消息、前端、规格 |
| D-15 | 助手内加「工作流对话／自由对话」显式页签，两种视图都加；完整视图可展开工具活动与用量明细，简洁视图不提供；两种视图都不展示思维链。`ViewDisclosure.tsx` 的 `collapsible` 改为按视图模式决定是否提供展开 | 票据 06 与用户 2026-12-11 决定。现状是两种模式都可展开，与目标相反 | 前端、规格 |
| D-16 | 待我回应只收两类来源：Agent 任务等待用户确认的提案（复用 `agent-task.read` 的 list + `status: "waiting"`）与 03 决定队列的待决审批提交。列表不按范围过滤，显示当前用户有权限的全部事项；每个来源独立授权、独立计数、独立分页、独立失败，不给跨来源合计，不新建事实读面 | 用户 2026-12-11 决定：只收两类来源、不按范围过滤。业务问题与运行级等待项在代码中无事实与读面，由后续 change 补 | 契约、core、路由、前端 |
| D-17 | 助手对话运行器作为版本化工作流包 `assistant-dialog` 登记在既有工作流包存储与发布机制中，声明入口、输入输出、提示词位置、可调参数与失败边界；提示词与已声明参数由系统管理员经工作流管理发布，会话创建时冻结包及可达子包版本引用，发布新版本不改变已存在会话。其执行宿主是 API 进程的对话运行器，不产生工作流运行，因此不进入 `apps/worker/src/workflows/index.ts` 的 `modelPackages` 穷尽映射 | 复用既有发布、冻结与审计语义；执行宿主在 API 是 D-04 的直接后果 | 包登记、发布、冻结、装配 |
| D-18 | `web/agent-audit-and-operations-ui` 的 SD-A1 整条修订由本 change 承担（含原由 `02` 承担的「空动作清单」措辞）；`02` 已撤回该条 delta | 用户 2026-12-11 决定。两份 delta 不得命中同一条 Requirement | 规格、02 工件 |
| D-19 | 修订 `AGENTS.md` §2.1：交互写命令提交前必须用户确认的条款对助手自由对话不适用（判权通过即执行，审批类动作仍排除）；版本化硬预算对助手自由对话不适用（单轮保留熔断与单次生成上限）；补记「助手自由对话不建 Agent 任务」「助手不得代替他人审批」 | 票据 06 与用户 2026-12-11 决定 | `AGENTS.md` |
| D-20 | 迁移落 `packages/adapters/src/postgres/migrations/agent-task/rework-assistant-workspace/`，序号取实施时全局下一个可用序号（现有最大 `000075`，`03`、`04` 占用后续序号），路径为 `domain/changeId/file` 三段，GRANT 写在同一迁移文件内。内容：会话／消息／轮次三表、名额闸门两表、`audit.entries` 的可空 `execution_mode` 列。只追加，历史行与既有列不改写 | provider 要求序号与文件名全局唯一；序号不能在规划期锁定 | 迁移、适配器 |
| D-21 | 原型偏离登记（工件内必须保留；原型基路径 `.scratch/simplify-risk-workflow/`，下述相对名均相对该目录）：①两个视图都加显式页签，偏离简洁视图原型 `simple-view-board-prototype-v2/app.js:396`（注释「单会话 Agent harness」）、`:399` `renderDock()`、`:413` 单会话取值与走查件 `walkthrough-04/app.js:792` 的单会话外观，也偏离完整视图原型 `full-view-admin-prototype/app.js:827` 停靠区只有「待办／助手工作」两页签（`:830-833`）而无助手内页签；②原型的确认卡（`simple-view-board-prototype-v2/app.js:421`「请确认执行业务动作」）改为回链；③原型的「工具调用与思考过程」折叠（`simple-view-board-prototype-v2/app.js:432`、`full-view-admin-prototype/app.js:860`、`walkthrough-04/app.js:802`）在简洁视图不提供，两种视图都不展示思维链；④助手页新增「待我回应」与取消任务提交入口 | 票据 06 与票据 09；用户 2026-12-11 决定加页签 | 前端、规格 |
| D-22 | 助手页补助手任务的取消提交入口（人操作，动作 13，不属于助手可执行范围）；`AGENT_TASK_TYPE_LABELS` 由 `Record<string, string>` 改为对十三类任务类型穷尽的映射，补齐 `unit-establishment-assist`、`process-binding-candidate`、`segment-binding-candidate`、`series-binding-candidate` 四个标签 | 票据 09 要求迁移时补取消入口；`04` 把枚举扩到十三类后非穷尽映射会显示原始标识 | 前端 |
| D-23 | 轮次幂等：`send-message` 以 `idempotencyKey` 保证同一用户消息只产生一个轮次；轮次作废后同一消息可重新发送并产生新轮次。轮次内已提交的业务命令按各自幂等键去重 | 复用既有幂等边界，不建第二套幂等缓存 | 会话服务、命令提交 |
| D-24 | 规格修订归属：本 change 拥有助手对话形态、会话实体、助手可执行范围、审计执行方式、名额闸门与待我回应引起的修订（8 份 delta：新能力 1 份共 10 条 Requirement、MODIFIED 3 份规格共 10 条、ADDED 4 份规格共 4 条，合计 24 条）。`02` 拥有判权单位与角色；`03` 拥有命令与读面契约形状、闭合目录与单元参数；`04` 拥有单元与绑定；`06` 拥有其余页面形态、导航、路由与旧地址移除；`07` 拥有实机验收 | 同一主规格的修订归属唯一 | 规格 delta |

## 跨阶段公共契约

- **助手可执行动作范围**：动作 1–12、20、24、25，排除 13–19、21、22、26。后续 change 只引用，不重定义。
- **会话端点与动作声明**：`assistant.session-read` 与 `assistant.awaiting-response` 声明动作 10；`assistant.session-command` 声明动作 27；会话事件流 `riskflow_assistant_subscribe` 声明动作 10。
- **审计执行方式**：`executionMode` 取值 `direct`／`assistant`，可选，缺省 `direct`；`audit.entries.execution_mode` 可空，NULL 即 `direct`。
- **名额闸门语义**：槽位数、租约时长、重试间隔与优先级由版本化部署配置冻结；后台 `priority=0`、对话 `priority=1`；只覆盖业务 LLM 的 `completeStructured` 与 `streamConversation`。
- **助手对话包**：`assistant-dialog`，随会话冻结版本引用，提示词与已声明参数只由系统管理员经工作流管理发布。
- **待我回应口径**：两类来源、不按范围过滤、各来源独立授权／计数／分页／失败、不给跨来源合计。

## 文件变化

- **新增**：`packages/contracts/src/assistant-workspace/**`（会话／消息／轮次、待我回应、工具目录端口契约）；`packages/core/src/assistant-workspace/**`（会话领域服务、对话运行器、工具目录端口、待我回应聚合、名额闸门端口）；`packages/adapters/src/assistant-workspace/**`（PostgreSQL 会话存储、名额闸门适配器）；`packages/adapters/src/postgres/migrations/agent-task/rework-assistant-workspace/*.ts`；`apps/api/src/assistant/**`（助手命令提交接缝、工具目录实现、会话事件流处理）；对应测试文件。
- **修改**：`packages/contracts/src/ports/index.ts`（`CommandEnvelopeSchema` 可选 `executionMode`）；`packages/core/src/persistence/schema.ts`（`AtomicCommandV1Schema`、`AuditAppendV1Schema` 可选 `executionMode`）；`packages/adapters/src/postgres/transaction-unit.ts`（插入 `execution_mode` 与一致性校验）；`packages/adapters/src/postgres/types.ts`（`AuditEntryRow`）；六处直接插入审计行的适配器；`packages/core/src/review-audit/ui-read.ts` 与 `packages/adapters/src/review-audit/postgres-review-audit-read.ts`（读面投影）；`apps/web/src/api/agentAuditOperations.ts` 与 `apps/web/src/pages/AuditLogPage.tsx`（前端投影与列）；`packages/adapters/src/model/**` 与 `scripts/deployment/start.mjs`（名额闸门包装与配置）；`apps/api/src/http.ts`（三条路由条目与一条 SSE 条目）、`apps/api/src/app.ts`（会话端点与会话事件流处理）；`apps/web/src/agent/**`（页签、回链、视图深度、取消入口、任务类型标签表）、`apps/web/src/shell/dock/**`、`apps/web/src/api/**`；`AGENTS.md`（§2.1）。
- **文档漂移**：`AGENTS.md` §2.1 与主规格在「工具调用次数硬门限」「任务类型数量」「128K 保险丝」「不得代替他人审批」四处漂移，本 change 只修订与助手直接相关的三条，其余登记为待办边界。

## 验证与风险

- **验证入口**：`pnpm exec vitest run`（core 会话服务、适配器会话存储、闸门、审计、HTTP 壳层与 SSE、前端助手组件）、`pnpm build && pnpm typecheck && pnpm lint && pnpm format:check`、`openspec validate 05-rework-assistant-workspace --strict --no-interactive`。实机浏览器验收（真实 Chromium、生产 Web 构建、真实 PostgreSQL 与正式迁移、Cookie 会话）由 `07` 承接。
- **样本**：合成会话与合成 Agent 任务，标注「合成样本，待甲方复核」。
- **关键可观察结果**：两类对话可切换且会话可找回；工作流结束前只接受结构化回应、结束后只读；助手写命令判权通过即执行且审计带执行方式；后台占用时对话让路并显示占用者；待我回应两来源独立授权、计数、分页与失败；简洁视图不提供工具活动展开；两种视图都不显示思维链。
- **风险与保护**：
  - **跨进程闸门**：闸门正确性依赖 PostgreSQL 行租约与租约过期接管；租约过期必须可被其它进程接管，且不得出现两个持有者。释放路径必须覆盖模型调用抛错、取消与进程退出（靠 `lease_until` 过期兜底）。
  - **审计透传面广**：`executionMode` 的透传涉及多个适配器的 `AtomicCommandV1` 构造点，是机械但面广的改动；遗漏会导致助手执行的命令丢失执行方式标记。验证必须覆盖助手可执行范围内的每一类命令。
  - **迁移序号**：实施时必须取全局下一个可用序号，与 `03`、`04` 的迁移不冲突；冲突即升级。
  - **会话与运行状态不同步**：工作流对话的解锁状态由运行终态派生，运行回滚或重投时必须重新派生，不落库。
  - **连接中断**：轮次作废不自动续办；已提交的业务命令事实保留，用户可重新发送。
  - **外部依赖证据边界**：真实模型效果与 llama-server 槽位数不在本 change 的验证范围；闸门槽位数由部署配置冻结并带默认值。

## 待办边界

- 待我回应的「业务问题」与「运行级等待项」两个来源不在本 change 交付，由后续 change 补事实与读面后接入（用户 2026-12-11 决定）。
- 交互 Agent 任务的提案确认链路仍缺 `AgentCommandExecutorV1` 的生产实现（investigation §4）；本 change 的自由对话不经该链路，该实现由后续 change 补。
- `AGENTS.md` §2.1 的其余四处漂移（工具调用次数硬门限、任务类型数量、128K 保险丝）不在本 change 修订范围。
- 助手页之外的页面形态、导航、路由与旧地址移除由 `06` 承接；实机浏览器验收由 `07` 承接。
- 施工图前置条件：`02`、`03`、`04` 已归档（动作枚举与平表、闭合命令目录与路由动作声明、单元参数、十三类任务类型、决定队列读面）。
