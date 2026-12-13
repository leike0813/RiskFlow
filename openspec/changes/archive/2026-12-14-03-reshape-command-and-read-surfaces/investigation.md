# 调查依据

本件只服务 `03-reshape-command-and-read-surfaces` 的交付结果。证据分三级：静态代码阅读与子代理只读取证（本轮全部结论，逐条附 `文件:行`）、未运行项（构建、测试、迁移、连库、实机）。票据与对照表是已裁定意图，代码是事实源。

## 2026-12-13 交接复核

当前基线为 `060151f` 加在途改动，进度以 tasks 与 delivery 的「任务 5.2 续做补记」为准。早期行号、旧 demo 同步和复核流程只用于定位。原交接文件 `/tmp/riskflow-change03-handoff-2026-12-13.md` 是临时副本，继续施工不依赖它。

- 写侧从顶层 `command.unit` 传给原子命令，000078 和投影分页前过滤已落地。业务域读面、看板四来源也已接入。工程数据登记查询结果是单独委派路径，不能以投影四种展开已过滤推断它已过滤。
- 交接记录为 contracts 通过、core 19 处、adapters 62 处、API 1 处类型错误。强制发射的产物只能用于诊断。最近一轮未跑 Vitest，不能把此前单项通过当成本轮结果。适配器错误集中于校准、事实修订、识别知识与治理。另查部署脚本和测试夹具，它们不受同一类型检查覆盖。
- 已核对 `RuleFactRevisionCommandV1Schema` 只接受原候选及替换、理由和命令身份。旧适配器仍要求复核任务，旧 AG-MR05 和 API-R06 引用四个审批点之外的决定。按 D-06、D-28 统一到生效修订引用；已登记的历史决定只用于原等待和追溯。

## 原规划调查与复用选择

### 1. 决议核对

| 来源 | 已裁定结论 | 本 change 的落点 |
| --- | --- | --- |
| 票据 24 | 动作是命名与判权的唯一单位；写命令收敛成 26 个动作的命令族（票据口径；`02` 已按用户 2026-12-11 决定扩到 27 个，新增「助手会话」），读面按四类读权限归并成四族；每个端点必须归属明确动作 | 路由条目直接声明动作；对外端点只剩命令族与读面族 |
| 对照表 §2 | 122 个 operationId 逐条归位：动作命令族 47、动作读侧 6、读面族 39、内部步骤 8、系统自动 9、删除 6、骨架保留 7 | 逐条执行 |
| 对照表 §4 | 13 项新增命令 | 本 change 定契约形状与路由；单元相关六项的领域语义与实现由 `04` 承接（用户 2026-12-11 决定） |
| 对照表 §5.1 R1–R9、§5.2 W1–W6 | 读面与写命令重复的处置 | 逐条执行；R7 按对象层级分开，R9 不合并只统一命名 |
| 对照表 §7 | 九条待定项全部定论 | 逐条执行；裁定 9 已在 `02` 实施 |
| 票据 14 | 四个审批点；提交即冻结；批准或退回，退回必填理由；可撤回重提；识别与评估阻塞下游，处置与校准不阻塞；关闭由管理员执行；审计记提交人、决定人、对象版本、结果、理由与时间 | 新增审批命令与对象版本状态机（B5） |
| 票据 17 | 复核任务 3 条删除，由操作员提交与管理员审批取代；入口资格伪动作删除；内嵌工作流与运行内部检索转系统自动 | 六条端点删除；`workflow.*` 与三条内部检索不再对外 |
| 票据 09 R8／R9 | 复核详情页退役；评分接受允许管理员直接改判且改判即生效；校准写命令的 `reviewDecisionRef` 前置改由审批点决定记录承载 | 评分审批点加改判；校准前置改口径 |
| 用户 2026-12-11 决定 | 审批点仍为四个；知识发布与规则事实生效由既有发布命令自带人工确认（必填理由、审计记提交人与确认人），不再需要独立批准证明；审批提交与决定新增通用表，历史复核任务与决定行保留不改写 | 见 design D-04、D-06 |

### 2. 路由目录与 operationId 生成规则

- 领域路由目录 `HTTP_ROUTE_CATALOG_V1`：`apps/api/src/http.ts:986-1402`，80 条，operationId 由 `mode` + `branch` 派生（`apps/api/src/http.ts:2616-2622`），路径为 `POST /api/v1/projects/:projectId/commands|queries/<branch>`（`:725-740`）。
- 系统路由目录 `HTTP_SYSTEM_ROUTE_CATALOG_V1`：`apps/api/src/http.ts:2040-2483`，42 条，27 条显式 `operationId`、15 条按 `kind` 派生（SSE 例外 `riskflow_subscribe`，`:2617`）。系统路由的 `requestSchema` 直接是领域 Schema（`:2038`），**不走信封**，请求体没有 `schemaVersion`／`commandId`／`idempotencyKey`／`issuedAt`／`requestedSpatialScopeRefs`／`requestedSourceVersionRefs`（`apps/api/src/app.ts:597-675`）。
- 激活判定：端口未注入即不注册、不进 OpenAPI（`apps/api/src/http.ts:1404-1406`、`:2497-2500`）；目录层 122 条不等于运行时注册条数，本轮未逐条验证注入位。
- 84 条分支中有 4 条无 HTTP 路由，只作跨模块凭据：`risk-assessment.read-input-snapshot`、`review-audit.verify-knowledge-revision-approval`、`review-audit.verify-calibration-suggestion-approval`、`agent-task.read-failure-evidence`。

### 3. 分支标识承担三重角色

同一个分支字符串同时是（a）对外 operationId 与路由分支名，（b）授权签发与复验的凭据，（c）落库标识。删除对外 operationId 不等于删除分支标识。

| 角色 | 证据 | 处置 |
| --- | --- | --- |
| 对外 operationId | `apps/api/src/http.ts:2616-2622`；OpenAPI 快照测试 `apps/api/test/http-shell.test.ts:4879` | 内部步骤与系统自动不再派生 operationId |
| 授权签发与复验 | `packages/core/src/access/service.ts:60`、`packages/core/src/identification/context/ports.ts:118-129`、`packages/adapters/src/auth/postgres-local-identity-access.ts:2559,3716`；worker 侧 `authorizeDownstream`／`downstreamAuthorizationFor` 在生产代码共 96 处（非测试），签发内容只有 `branch`、`invocationId`、`projectId`、`actorId`、`requestedAt`（`apps/worker/src/assessment/graph.ts:1933-1946`） | 保留分支标识作内部凭据，判权按动作（承接 `02`） |
| 落库标识 | `business.command_receipts.command_kind`（`workflow.start-run`，`packages/adapters/src/postgres/workflow-governance.ts:293`）；`stage_code`（`risk-identification.plan`、`projection.subscribe`、`review-audit.queue-read`）；审计 `action`（`warning-response.calculate-deviation` 的 `DEVIATION_FACT_BRANCH_V1`、`workflow.start-run-bound`） | 历史行不改写；新写入沿用既有标识 |

### 4. 内部步骤与系统自动的驱动方式

8 条内部步骤与 9 条系统自动全部由图节点或领域服务直接调端口，**不经 HTTP**。

| 类别 | 条目 | 驱动位置 |
| --- | --- | --- |
| 内部步骤 | `risk-identification.plan`／`assemble-and-infer`／`repair-and-validate` | 识别图 I1/I2/I4/I5（`apps/worker/src/identification/graph/runtime.ts:375-388`、`graph.ts:2384,2546`） |
| 内部步骤 | `risk-assessment.evaluate`／`prepare-scoring` | 评估图 A3/A4（`apps/worker/src/assessment/graph.ts:3067,3155-3170,4240`） |
| 内部步骤 | `warning-response.open`／`create-candidate`／`validate-and-record` | 评估图 A6/A7/A8（`apps/worker/src/assessment/graph.ts:3660,3851,3930`） |
| 系统自动 | `risk-identification.merge-run-candidates`／`route-acceptance` | 识别图 I6/I7（`graph.ts:2690,2759`） |
| 系统自动 | `warning-response.calculate-deviation` | 评估图 A2（`apps/worker/src/assessment/graph.ts:2670,4313`） |
| 系统自动 | `workflow.start-run`／`resume-run`／`cancel-run` | 运行时入口（`apps/worker/src/risk-flow/runtime.ts:988,1071,1629`） |
| 系统自动 | `knowledge-modeling.hybrid-evidence`／`relationship-context`／`measure-candidates` | 识别上下文服务与评估图 A7（`packages/core/src/identification/context/service.ts`、`apps/worker/src/assessment/graph.ts:3776`） |

### 5. 发起评估接缝：`workflow.start-run` 是通用运行启动器

这是本轮取证中最重要的一处修正：`workflow.start-run` 不只是评估入口，它的 `entryMode` 有 7 个变体（`packages/contracts/src/ports/index.ts:2196-2281`）：`project-rule-compilation`、`identify-and-assess`、`assess`、`reassess`、`historical-backfill`、`forecast-response`、`record-response-feedback`。公共控制字段 `graphVersion` 与 `retryPolicyRef` 必填（`:2189-2192`）。

- 前端与桌面端只走 `workflow.start-run`：`apps/web/src/api/operations.ts:4779-4855`、`apps/web/src/pages/AssessmentStartSection.tsx:1502`；前端先发 `engineering-data.assessment-preparation`（`operations.ts:4870-4893`）冻结准备快照，再把 `assessmentPreparationSnapshotRef` 注入 start-run 载荷（`:4903-4921`）。
- 三条评估命令已存在且已是对外 HTTP 路由（`apps/api/src/http.ts:1108-1118`），但只接受 `preparationSnapshotRef` + `assessmentBasisReleaseSetRef`（`packages/contracts/src/ports/index.ts:1854-1890`），前端从不调用，只作可用性判定（`AssessmentStartSection.tsx:904-907`）。
- 载荷缺口：start-run 的 `graphVersion`、`retryPolicyRef`、`riskInput`、`spatialScopeRef`、`applicabilityMetadataSnapshotRef`、`monitoringSnapshotRefs`、`projectRevisionRef`、`changedInputRefs` 在三条命令里没有对应字段；`reason` 两边类型不同（start-run 用 `WorkflowReassessmentReasonV1`，评估命令用 5 值枚举 `:1870-1876`，worker 侧有映射 `apps/worker/src/assessment/graph.ts:2836-2838`）。准备快照已含 `riskInput`、`applicabilityMetadataSnapshotRef`、`spatialScopeRef`（`packages/contracts/src/workflows/index.ts:212-229`）。
- 评估图内部：`apps/worker/src/assessment/graph.ts:2806-2879` 按 `run.entryMode` 调 `ports.riskAssessment.prepare`，经 `downstreamAuthorizationFor` 签发；运行启动与门禁在 `apps/worker/src/risk-flow/runtime.ts:1856-1880` 与 `packages/core/src/workflow/service.ts:584-616`。
- `workflow.resume-run` 前端有真实调用（`apps/web/src/api/operations.ts:3549-3594`、`apps/web/src/pages/AssessmentRunPage.tsx:155,498`、`apps/web/src/agent/AgentTaskContent.tsx:293,330`）；`workflow.cancel-run` 在 `apps/web/src` 零调用，服务端与 HTTP 层完整存在（`apps/api/src/http.ts:1242`、`apps/worker/src/risk-flow/runtime.ts:1626-1700`）。
- `riskflow_command_workflow_start-run` 只出现在验收工件约定与桌面端 e2e（`apps/desktop/test/e2e/client.spec.ts:432-437,541-548`、`apps/desktop/test/e2e/acceptance.mjs:281-291`、`references/acceptance/synthetic-v1/run-config.example.json`），`apps/api` 与 `packages` 中不存在该字符串；桌面端业务代码只有 3 个文件，不发业务请求。
- `adopt-recommendation` 的响应已返回 `forecastRunRef`（`packages/contracts/src/ports/index.ts:3172-3181`），说明 `forecast-response` 已由既有对外命令内部触发。

### 6. 审批与复核任务的现状

- **没有提交即冻结的对象版本**。识别验收直接 INSERT 正式记录行（`business.standardized_risk_records`，无 status 列，`packages/adapters/src/postgres/migrations/risk-identification/deliver-risk-candidate-validation-merge-and-acceptance/000042_risk_candidate_finalization.ts:246-306`）；评分接受产出内容寻址工件（`business.artifact_manifests`），不是审批对象；处置采纳有私有状态机 `business.human_response_decisions.state ∈ (pending-adoption, adopted, declined)`（`000053_human_decision_feedback.ts:38-115`）；校准有建议侧 `status ∈ (pending-review, returned, rejected, approved-for-draft)` 与偏差侧 `review_status ∈ (pending, rejected, approved)`（`000047_calibration_suggestion_governance.ts:142-296`）。
- **唯一真正的审批状态机是复核任务**：`business.review_tasks.status ∈ (pending, decided, superseded)`，终态行由触发器拒绝改写；`business.review_decisions` 按 `review_task_id` 唯一；应用对 `review_tasks` 只有 `SELECT, INSERT` 与 6 列 UPDATE，对 `review_decisions`、`audit.review_rejections` 只有 `SELECT, INSERT`（`packages/adapters/src/postgres/migrations/platform/deliver-review-and-audit-runtime/000004_review_and_audit_runtime.ts:15-21,38-140,205-221`）。`review_tasks.version_id` 恒为 `"1"`（`packages/adapters/src/review-audit/postgres-review-audit-adapter.ts:1944`），同键新请求靠新 `review_task_id` 取代，不是「撤回后重提」。
- **复核任务创建方 6 处**：`identification-group`（`packages/core/src/identification/candidate-finalization/service.ts:4383-4393`）、`assessment-scoring`（`apps/worker/src/assessment/graph.ts:3295`）、`calibration-suggestion`（`packages/adapters/src/calibration/postgres-calibration-adapter.ts:652,1635-1672`）、`response-candidate`（`packages/adapters/src/recommendation/postgres-recommendation-adapter.ts:2084,2302-2375`）、`rule-facts`（`packages/adapters/src/project-rules/runtime-facts.ts:380-410`）、`knowledge-revision`（`packages/adapters/src/knowledge-governance/postgres-knowledge-governance-adapter.ts:2221-2238`）。
- **`reviewDecisionRef` 的依赖是强制的**：契约层必填于 `knowledge-modeling.publish-approved-release`（`packages/contracts/src/ports/index.ts:1689`）、`rollback-by-new-release`（`:1704-1710`）、`risk-identification.accept-groups.decisionRefs[]`（`:1845`）、两条校准命令共用基底（`:6653`）、`rule-facts.revise` 的 `reviewTaskRef`（`packages/contracts/src/project-rules/index.ts:1384-1393`）；两条校准命令还必须在运行期先过 `verifyCalibrationSuggestionApproval` 并逐项对账（`packages/adapters/src/calibration/postgres-calibration-adapter.ts:855-907,2049-2077`）。
- **审计六项只有部分承载**：`audit.entries`（`packages/adapters/src/postgres/migrations/platform/deliver-postgresql-outbox-and-checkpoint-foundation/000001_foundation.ts:41-60`）记 `actor_ref`、`action`、`target_ref`、`version_ref`、`reason_ref`（多数写 null）、三个时间戳；提交人只在 `review_tasks.requested_by`；决定内容只在 `review_decisions.decision` 与各领域状态列；理由只有标识符 `reason_code`，没有自由文本。
- **删除波及面**：`review-audit.decide-review`、`review-audit.queue-read`、`review-todo.read` 有真实前端调用（`apps/web/src/api/operations.ts:2569,2518`、`apps/web/src/api/searchDock.ts:22,68-75`、`apps/web/src/pages/ReviewDetailPage.tsx:64`、`ReviewQueueSection.tsx:145,536`、`apps/web/src/shell/dock/TodoPanel.tsx:13,180`）；`review-audit.request-review` 被六个模块当作内部凭据；`projection.subscribe` 无前端调用且适配器恒返回 `unsupportedBranch`（`packages/adapters/src/workflow/postgres-workflow-projection.ts:471-477`），SSE 由 `riskflow_subscribe` 承载并共用同一请求契约（`apps/api/src/app.ts:1588-1641`）。Agent 工具白名单中**没有**任何复核相关工具（`packages/core/src/agent-runtime/runtime.ts:750-780,942-950`）。

### 7. 读面归并的契约形状

| 编号 | 重复对 | 关键差异 | 归并约束 |
| --- | --- | --- | --- |
| R1 | `engineering-data.source-original-read`（JSON 元数据）与 `riskflow_source-original`（字节流） | 同一授权分支、同一 `sourceOriginal` 端口；一条给元数据、一条给字节 | 规格 `platform/http-command-query-sse-shell:524` 已把两者写成同一 Requirement；前端 `DocumentOriginalView.tsx` 同时依赖两条 |
| R2 | 投影两段式（`projection.query` + `result-read`）与 `engineering-data.read-result` | 投影侧第二段有 `cursor` 与 `limit ≤ 100`；工程数据侧取结果无游标无分页，载荷只有 `queryResultRef` | 投影结果项只有 4 类（`packages/contracts/src/ports/index.ts:3463-3468`），归并需扩展；C32 七条分支闭合登记在规格 `:321-335` |
| R3 | `knowledge-modeling.retrieval-result` 与三条内部检索 | 前端只调 `retrieval-result`；三条内部分支共用同一能力位，进程内调用 | 三条转系统自动后不再需要 HTTP 路由 |
| R5 | `engineering-data.context-read`（payload 空对象，返回空间列表与适用性维度）与 `engineering-workspace.read`（8 种 kind、带游标与页大小、信封不接受授权字段） | 形状与信封都不同 | 工作区信封被 `packages/contracts/test/engineering-workspace.test.ts:91-116,181-199` 锁定；worker 用 `context-read` 作授权分支名（`apps/worker/src/project-rules/composition.ts:237`） |
| R6 | `engineering-data.monitoring-catalog`（目录，带游标）与 `monitoring-workspace.read`（`series-observations` 按 `before` 上界，无游标） | 同一 `monitoringSeriesRef`，排序键与分页模型不同 | 前端按 `result.kind` 硬判（`apps/web/src/api/operations.ts:426,455`）；系统路由不走信封，归并到分支路由可获得范围参数 |
| R7 | `material-imports.*`（公共库，无工程、GET 读、无 succeeded 外壳）与 `engineering-data.source-import*`（工程，POST 读、有外壳、kind 更多） | 对象层级不同 | 规格 `:686-706` 明确「公共批次不得产生工程对象；工程 SourceImport 原协议保持」 |
| R8 | 公共库原件 `material-library.document`、工程资料正文 `engineering-data.source-document-read`、读结果 kind | 三套 DTO 各自唯一声明；读结果 kind 的载荷是工程数据段集／证据／快照 | 规格 `:667-685` 要求 DTO 只有唯一声明位置 |
| R9 | `risk-identification.record-catalog`／`record-read` 与 `risk-assessment.read` | 同名 kind 但对象不同；识别侧 `record-read` 用「精确引用 ∪ 裸 ID」的非判别联合 | 不合并，只统一命名 |

### 8. 范围参数的三档现状

- 领域 payload 层：分支路由的 module payload 都不带空间范围（`packages/contracts/src/ports/index.ts:1183-1216`）；范围只出现在少数 payload 的业务字段里。
- 传输信封层：80 条分支路由统一接受 `requestedSpatialScopeRefs` 与 `requestedSourceVersionRefs`（`apps/api/src/http.ts:381-388`、`:531-563`），运行时送进授权（`apps/api/src/app.ts:407,418-425`）；42 条系统路由不接受。
- 前端实际传入：查询硬编码空数组（`apps/web/src/api/client.ts:310,312`），命令默认空数组（`:392`）；只有「发起评估」一处真正传范围（`apps/web/src/api/operations.ts:4877-4887`）。
- 契约支持范围但前端未传：`projection.query`、`warning-response.read`、`projection.dashboard-read`、`risk-assessment.read`。完全无范围参数的读面共 23 条。
- **契约里不存在任何业务范围或单元字段**：没有「评估单元」「单元」「unit」；`processNodeId` 是自由 `IdentifierSchema`（`packages/contracts/src/records/index.ts:45` 等），客户端范围上下文里的同名值是自由字符串（`apps/web/src/api/context.ts:18`）；唯一把工序与空间绑在一起的是规则编译的 `ProjectRuleScopeV1Schema`（`packages/contracts/src/project-rules/index.ts:153-158`），不是通用范围参数。评估发起链路（start-run 载荷、assessment-preparation 载荷、准备快照）都没有工序节点参数位。

### 9. 其余新增对外命令的现状落点

| 新增命令 | 现状落点 | 缺口 |
| --- | --- | --- |
| 提交评分 | `prepare-scoring` 由评估图内部驱动（`apps/worker/src/assessment/graph.ts:3160-3170`）；候选与上下文在 core（`packages/core/src/risk-assessment/scoring/schema.ts`），冻结评分是 `acceptedScoringRef` 工件 | 没有对外提交命令；`accept-scoring`／`revise-scoring` 前端零调用且不写专属审计行（`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts:3128-3355`） |
| 提出处置建议 | 三段由评估图内部驱动（`apps/worker/src/assessment/graph.ts:3660,3852,3931`）；候选落 `business.recommendation_candidates`，三项约束校验结果落 `business.recommendation_validations` | 没有对外提交命令；前端只调 `adopt-recommendation` |
| 补充现场事实与修正 | `rule-facts.revise` 是扁平 strictObject（`packages/contracts/src/project-rules/index.ts:1384-1393`），`reviewTaskRef` 必填，系统路由不走信封；识别侧四类（回答业务问题、附记录、暂不清楚、识别结果修正）**无任何契约或分支** | 识别侧四类全新；等待项机制 `WaitingRefV1Schema` 有 7 个 kind（`packages/contracts/src/ports/index.ts:901-939`） |
| 系统级知识治理 | `definitionType` 有 20 个值（`:1637-1659`），`submit-revision` 每次只带一个类型与一个候选工件；路径固定 `:projectId`，载荷无「公共／系统」范围字段 | 不能表达「公共」范围，也不能表达「把多件资产编成一套体系再发布」 |
| 工作流包停用与回滚 | `WorkflowManagementCommandV1Schema` 只有 `publish` 与 `restore-default`（`packages/contracts/src/workflows/governance.ts:97-104`），存储层 `action` 枚举同样只有三项（`:56`）；「恢复默认」也只是追加一条默认配置的新版本 | 无 `deactivate`／`rollback` kind 与语义 |

### 10. 现状流程

```mermaid
flowchart TB
  subgraph 现在["现状：通用运行启动器 + 复核任务"]
    W["apps/web"] -->|POST commands/workflow.start-run| R1["HTTP_ROUTE_CATALOG_V1"]
    W -->|POST commands/engineering-data.assessment-preparation| R1
    R1 -->|授权签发 branch| A1["适配器判权"]
    R1 --> S1["ports.workflow.startRun"]
    S1 --> GATE["evaluateWorkflowEntryGate（7 种 entryMode）"]
    GATE --> RT["apps/worker/src/risk-flow/runtime.ts"]
    RT --> G["评估图 A0-A9"]
    G -->|downstreamAuthorizationFor branch| P["ports.riskAssessment.prepare"]
    G -->|内部步骤 branch| I["evaluate / prepare-scoring / open / create-candidate / validate-and-record"]
    M["识别、评分、校准、处置、规则事实、知识修订"] -->|内部凭据 review-audit.request-review| T["business.review_tasks"]
    T -->|decide-review| D["business.review_decisions"]
    D -->|reviewDecisionRef| M
    D -->|恢复信号| RT
  end
```

已核实：前端只走 `workflow.start-run`；评估图内部签发三条评估命令；复核任务由六个模块内部创建、由 `decide-review` 决定并回传 `reviewDecisionRef`。未知环节：运行时实际注册条数（按注入位过滤）、复核任务存量行数与历史决定引用分布（未连库）。

## 能力缺口与证据

| 缺口 | 证据 | 本 change 是否依赖 | 承接 |
| --- | --- | --- | --- |
| 四个审批点没有批准／退回／撤回／重提命令 | 对照表 §4；现有只有 `accept-groups`、`accept-scoring`、`revise-scoring`、`adopt-recommendation`、`close-task`、两条校准命令 | 是 | 本 change 新增 |
| 没有提交即冻结的对象版本与状态机（B5） | 复核决定按任务唯一、业务对象无提交版本；`review_tasks.version_id` 恒为 1 | 是 | 本 change 新增通用审批提交与决定表 |
| 知识发布与规则事实依赖独立批准证明 | `publish-approved-release`／`rollback-by-new-release` 的 `reviewDecisionRef` 必填；`rule-facts.revise` 的 `reviewTaskRef` 必填 | 是 | 改为发布命令自带人工确认（用户 2026-12-11 决定） |
| 三条评估命令不足以承载对外发起 | 缺 `graphVersion`／`retryPolicyRef`／`changedInputRefs`，`reason` 类型不一致 | 是 | 本 change 扩展载荷并由服务端内部启动运行 |
| 单元参数不存在 | 契约无业务范围字段；评估发起链路无工序参数位 | 是 | 契约形状在本 change，领域语义在 `04` |
| 落库标识的历史兼容约定缺失 | `command_kind`／`stage_code`／审计 `action` 仍用分支字符串 | 是 | 本 change 定口径：历史不改写、新写入沿用 |
| 桌面端 e2e 与验收工件约定依赖 `riskflow_command_workflow_start-run` | `apps/desktop/test/e2e/client.spec.ts:432-437`、`acceptance.mjs:281-291`、`references/acceptance/synthetic-v1/run-config.example.json` | 是 | 本 change 同步；`07` 验收沿用新约定 |
| 契约镜像已漂移 | `demo/v2` 镜像 53 条分支，事实源 84 条；`demo/v2/tools/check-contract-mirror.check.mjs:30-33` 全量深比较 | 是 | 镜像同步机制由 `02` 的 IP-14 建立，本轮 IP-18 延期 |
| `demo/src`（v1 演示应用）仍消费被归并读面 | 独立私有包 `riskflow-demo`，不在根 `tsconfig.json` references 内，不参与 `pnpm build`／`typecheck` | 否 | 本 change 不改；记录为已知漂移 |

## 影响方案的未知项与实验

本轮**未运行**任何构建、测试、迁移，未连数据库，未做实机请求。以下未知项不改变方案选择，但影响实施顺序与验证：

1. 运行时实际注册条数未逐条验证（系统路由按注入位过滤）。
2. 复核任务存量行数、历史决定引用与 `reviewDecisionRef` 存量分布未统计（未连库）；校准、知识发布与识别验收的前置改口径时需按存量确认读侧兼容。
3. 落库标识在历史行中的分布未统计；本 change 按「历史不改写、新写入沿用」处理，实施时若发现读侧按端点存在性过滤则升级。
4. `record-feedback` 是否内部启动 `record-response-feedback` 运行未逐行核对（`adopt-recommendation` 已确认内部触发 `forecast-response`）。
5. `MaterialDocumentQueryV1Schema` 的 `kind:"original"` 在 HTTP 侧仍声明二进制响应，而前端对该 kind 抛 `CONTRACT_INVALID`；R1／R8 归并时需确认该分支处置。
6. R2 归并需要扩展投影结果项联合（现只有 4 类），工程数据三类结果的形状与游标语义需在实施时逐项对齐。
7. `apps/desktop` 运行时（非 e2e）是否直接调用读面未穷尽；`apps/desktop/src` 下未搜到分支引用。

## 结论与承接

- 方案选择的依据已足够：对外端点按对照表归位；内部步骤与系统自动保留分支标识作内部凭据与落库标识，判权按动作；读面按 R1–R9 归并；四个审批点新增提交冻结与决定模型；知识发布与规则事实改为发布命令自带确认；单元参数在本 change 定契约形状。
- 真正阻塞项：无。
- 剩余验证由实施承接：存量与迁移口径、运行时注册条数、桌面端与验收工件同步，均在 implementation-plan 的对应 IP-ID 下验证。

## 实施前核对结论（2026-12-12）

本节记录 design §待办边界 列出的实施前核对项结果，取代上文「影响方案的未知项与实验」第 1～5 项。证据来自静态阅读与两轮只读核对，未运行构建、测试、迁移，未连库。

| 核对项 | 结论 | 处置 |
| --- | --- | --- |
| 内部签发的分支是否全部落在 `INTERNAL_STEP_ACTION_V1` 的 21 条内 | **否**。内部签发与复验用到 32 条对外分支，全部同时在对外路由目录中；成因三类：图内跨模块签发（评估／识别图向下游端口签发对外分支）、适配器内自签（系统路由无分支名，适配器用对外分支名自签）、读面按来源逐条签发（搜索、看板、处置与评估引擎按来源分支试探）。签发点计数口径为 94（`authorizeDownstream`／`downstreamAuthorizationFor` 在 TS 生产代码中的出现次数），与「96 处」的差异属统计口径 | D-01／D-18 修订：新增解析索引 `requiredActionsForBranchV1`，内部签发一律经它解析 |
| 分支标识联合的来源 | `ModuleBranchV1Schema`／`ModuleBranchV1` 由 `MODULE_BRANCH_ACTION_V1` 的键派生，仅 `packages/` 即 266 处引用；C06 的签发与复验请求必填 `branch`，部署下游授权策略按分支绑定 | D-21：新增 `MODULE_BRANCH_V1_VALUES` 三段闭合清单，已退场标识只读解析 |
| `record-feedback` 是否内部启动运行 | **是**。`packages/core/src/human-decision-feedback/service.ts:1175` 以 `entryMode: "record-response-feedback"` 内部启动；`adopt-recommendation` 同样内部启动 `forecast-response`（`:684`）。前端只调用 `workflow.start-run` 与 `workflow.resume-run`，无 `workflow.cancel-run` 调用点 | D-22：补齐运行启动内化的入口清单 |
| `MaterialDocumentQueryV1Schema` 的 `original` kind | 不冲突。该 schema 服务公共库原件端点（系统路由 `material-library.document`），R1 归并的是工程资料侧；`original` 是传输判别（JSON 与二进制），R8 明确保留公共库原件端点；`material-reader.ts` 与前端对 JSON 读路径拒收 `original` 属既有契约 | 无需处置 |
| 运行时注册条数 | 目录层 80 条分支路由 + 42 条系统路由 = 122；运行时精确值按端口注入位过滤，静态不可判；六条待删端点全部在册且生产装配已注入 | 实施时按激活判定核对 |
| 复核任务与 `reviewDecisionRef` 存量分布 | 表结构与列分布可判，行数分布静态不可判。读侧目前只有旧引用单一解析；三处既有约束会拒收只带审批引用的新行（`standardized_risk_records` 的决定引用二选一、`knowledge_releases` 的 NOT NULL 与发布触发器、`calibration_deviation_records` 的状态约束），另有 `calibration_suggestions`／`calibration_governance_drafts` 的 `review_task_id` NOT NULL；派生发布行的旧引用本就为 NULL | D-23：迁移放宽既有约束，读侧三态解析 |
| 迁移目录与序号 | provider 白名单含 `review-audit`；序号全局唯一，`02` 已占用 `000076` | D-20：本 change 取 `000077` |
| 待办四来源聚合的承接读面（原规划未指定） | `review-todo.read` 删除后，SD-R3 仍要求四来源服务端聚合，原规划未指定承接端点 | D-25：并入 `projection.dashboard-read` |
| 审批命令族的命名与动作归属（原规划未指定） | 四个审批点的决定、撤回与重提命令未命名；既有 `accept-scoring`／`revise-scoring`／`adopt-recommendation` 的去留未定 | D-24：沿用三条既有决定命令，其余新增；撤回重提按审批点各两条、取提交侧动作 |

### 工程资料维护核对（2026-12-13）

交接稿 MAT-R11 的权限问题已由用户确认，见 D-30。02 的 `packages/core/src/access/policy.ts` 已区分 `manage-project` 与 `register-source-and-monitoring`。当前 03 的工程资料维护端口、存储和 `authorizeMaterialBusinessAction` 工程写分支仍按登记资料授权，尚未落实该决定。
