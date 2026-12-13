# 变更提议

## Why

后端 122 个 operationId 是按「能力位 + 分支」两层长出来的，面与动作对不上：同一业务事实常有两套读面（原件、登记加取结果、检索结果、工程上下文、监测序列、导入、正文），写命令也有两套入口（发起评估、材料、校准）；识别三段、评估取值与评分准备、处置三段等 8 条内部步骤和 9 条系统自动仍挂着对外 operationId；独立复核任务横在操作员与管理员之间，四个审批点却没有批准、退回、撤回与重提命令，也没有提交即冻结的对象版本；业务范围只能借授权范围 `requestedSpatialScopeRefs` 表达，读面多数没有范围参数而前端一律传空数组。动作已经是判权的唯一单位，但命令与读面仍按旧形态组织，单元参数无处安放，页面迁移也没有稳定接口可依。按业务动作把相关接口收敛到「27 个动作的命令族 + 四类读面族」，完成一组就交给对应的业务页面验证。

## What Changes

本轮先恢复基于 `060151f` 的生产构建，再按识别、评估、处置分别接通真实读写。只迁移已受影响的契约和调用方，保留已经完成的归并，不扩展到未变更接口的全局改名、独立演示镜像或重写旧页面。04、05、06 按已验证的接口接入，07 可先用 01 的样本做开发核对。正式归档仍按 03 → 04 → 05 → 06 → 07。

- **逐条归位**：122 个 operationId 按[动作与接口对照表](../../../.scratch/simplify-risk-workflow/action-surface-mapping.md) §2 归位——47 条动作命令族、6 条动作读侧、39 条读面族保留；8 条转内部步骤、9 条转系统自动、6 条删除、7 条骨架保留。内部步骤与系统自动不再有 HTTP 路由与 operationId，分支标识只保留为内部步骤标识与落库标识，判权一律按动作（承接 `02-unify-authorization-on-actions`）。
- **读面归并**（对照表 §5.1 R1–R9）：原件读取两套合一；登记查询加取结果统一为一套两段式；检索结果只留 `retrieval-result`；工程上下文两套合一；监测序列读取两套合一；资料与材料导入按对象层级分开并统一命名；正文读取归入读资料正文与原件一族；风险记录与评估记录对象不同不合并，命名统一到后端口径。
- **写命令归并**（§5.2 W1–W6）：发起评估的对外入口改为 `risk-assessment.initial`／`reassessment`／`historical-backfill`，`workflow.start-run`／`resume-run`／`cancel-run` 转内部步骤；工程资料上传向操作员和项目管理员开放，移动、移除与解析纠错仅限本工程项目管理员，公共资料维护留在系统管理；校准两条写命令的 `reviewDecisionRef` 前置改由审批点决定记录承载；处置建议三段与评分三段的内部步骤不对外。
- **四个审批点与状态机（B5）**：识别验收、评分接受、处置采纳与关闭、校准批准各新增批准与退回命令（退回必填理由），评分审批点另加改判（沿用 `revise-scoring`，改判即生效）；操作员侧新增撤回与重提；提交即冻结为不可变对象版本；审计记提交人、决定人、对象版本、决定结果、理由与时间。
- **复核任务退场**：删除 `knowledge-modeling.request-review`、`review-audit.request-review`、`review-audit.decide-review`、`review-audit.queue-read`、`review-todo.read`、`projection.subscribe` 六条端点及其调用方；复核任务表与复核队列读面不再是对外机制。
- **单元参数**：新增独立于授权范围的业务范围参数（业务侧空间 + 工程侧工序）。授权范围继续只做可见性裁剪；写命令按单元落位，业务读面按单元过滤，资料与治理按工程，助手读跨范围、写绑单元。本 change 定死契约形状与路由，领域语义与实现由 `04-establish-evaluation-units-and-bindings` 承接。
- **其余新增对外命令的契约形状**：提交评分、提出处置建议、补充现场事实与修正四类（回答业务问题、附记录、表示暂不清楚、提交识别结果修正）、系统级知识治理两类（公共风险机理发布、系统统一指标体系与评估方法的编制发布）、工作流包的停用与回滚。
- **规格**：只改写行为契约发生变化的条文，不做术语全量改写；判权单位与角色名的修订已在 `02` 完成，本 change 不重复。

范围外：单元与绑定的领域语义与实现（`04`）、助手任务操作（`05`）、页面形态与信息架构（`06`）、实机验收（`07`）、判权单位与角色模型（`02`）。

## 完成判据

- 对外 operationId 只剩动作命令族与四类读面族：8 条内部步骤与 9 条系统自动不再有 HTTP 路由与 operationId，6 条删除端点及其调用方清空；任一条对外命令或读面都能回答「属于哪个动作、是否对外」。
- 四个审批点各有批准与退回命令（评分另有改判），操作员侧有撤回与重提；提交即冻结为不可变对象版本；审计记录提交人、决定人、对象版本、决定结果、理由与时间。
- 独立复核任务不再是对外机制：六条端点与复核队列读面消失，校准前置改由审批决定承载，规则事实修订与知识发布由命令内人工确认，识别与评估的复核决定改由审批点决定记录表达。
- 归并后同一业务事实只有一套读面，且仍满足既有的受权、脱敏、有界与游标契约；被归并端点的历史数据与已登记事实不被改写。
- 单元参数在契约与路由上可表达：业务读面按单元过滤、写命令按单元落位；授权范围仍只做可见性裁剪，两者不互相替代。
- 发起评估只有三条对外命令；`apps/web` 与 `apps/desktop` 不再调用 `workflow.start-run`；前端查询不再硬编码空范围数组。
- 规格 delta 与实现一致，`openspec validate 03-reshape-command-and-read-surfaces --strict` 通过。

## Capabilities

### New Capabilities

无。本次不新增 capability 路径，命令族、读面族、单元参数与审批状态机都落在既有 capability 内。

### Modified Capabilities

- `platform/http-command-query-sse-shell`：路由目录与命令读面形态、内部步骤不对外、读面归并、单元参数、审批命令登记、复核旁路与删除端点。
- `platform/review-and-audit-runtime`：复核任务退场，改为审批点决定记录与批准证明只读接缝。
- `identification/human-review`、`identification/graph`、`identification/risk-candidate-validation-merge-and-acceptance`、`identification/process-model-mechanism-and-evidence-governance`：识别复核改为识别验收审批点，决定记录与恢复信号口径。
- `domain/module-interfaces-events-workflows`：C32–C35 只读端口、复核队列、待办与批准证明端口的形态。
- `domain/human-decision-and-feedback-command-wiring`、`domain/response-recommendation`、`domain/calibration-suggestion-and-governance-loop`、`domain/execution-forecast-feedback-and-deviation`：人工决定接线、处置建议提交与采纳、校准批准前置、偏差与校准入口。
- `knowledge/governed-definition-lifecycle`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`knowledge/project-rule-compilation`：治理命令与复核前置、规则冲突复核、评分候选转正、编制审阅与事实复核。
- `risk-assessment/engine`：评分接受、改判与冻结评分口径。
- `platform/unified-bounded-agent-runtime`：事实复核决定的续办与提案确认。
- `platform/web-shell-interaction-primitives`：停靠双页签判据与范围条参数来源。
- `engineering-data/document-workspace`、`engineering-data/monitoring-workspace`、`domain/engineering-context-source-registry`、`domain/material-catalog-and-project-adoption`：读面归并后的命令与查询形态。
- `web/identification-and-review-ui`、`web/search-and-dock`、`web/risk-overview-dashboard`、`web/agent-audit-and-operations-ui`、`web/assessment-warning-and-response-ui`、`web/engineering-and-knowledge-ui`：被删端点与复核任务相关的读面与入口条文。
- `platform/electron-https-client`、`platform/offline-private-deployment-and-operations`、`quality/evaluation-and-browser-acceptance`：桌面端与部署入口对 `workflow.start-run` 的依赖、零结果组合入口对内部步骤的引用。

## 依赖与范围外

- 直接依赖：`02-unify-authorization-on-actions`（动作枚举、角色到动作平表、判权接缝、授权上下文 V2、入口呈现 V2）。02 保留分支标识与过渡期 `MODULE_BRANCH_ACTION_V1`；本 change 重排后由路由条目直接声明动作并删除该表。
- 被依赖：`04-establish-evaluation-units-and-bindings` 依赖本 change 定死的单元参数与命令契约形状；`05`、`06` 依赖重排后的接口形态。
- 同批约束：2–6 必须在同一次发布里全量切换（票据 15 不设并存期）；在途任务按冻结输入和既有检查点续办，切换前验证未完等待项可恢复。
- 已知约束：分支标识在内部步骤与落库标识（`command_kind`、`stage_code`、审计 `action`）中仍被使用，删除对外 operationId 不等于删除分支标识；历史行不改写。
- 范围外：单元与绑定实体及其业务规则、按单元启动识别与预检的领域语义（`04`）；助手任务状态、回应、取消和排队（`05`）；页面形态、旧地址移除与旧分层组件退役（`06`）；实机验收（`07`）。

## RI / RA 追踪

不改变任何专利步骤的算法、Schema 或判定口径。识别 RI-S1–RI-S6 的三段（计划、装配推理、修正校验）与合并收口、评估 RA-S1–RA-S7 的取值与评分准备、处置建议三段仍是同一领域步骤，只从对外 operationId 转为内部步骤或系统自动；P/C 计算、风险矩阵映射、阈值判断、版本重放与端到端追溯链不变。

## 决策与授权依据

- [动作与接口对照表](../../../.scratch/simplify-risk-workflow/action-surface-mapping.md) §2 逐条归位、§4 新增命令、§5 重复与形似面处置、§6 单元参数接线、§7 九条待定项裁定。
- 票据 24（动作是命名与判权的唯一单位、命令族与四类读面族、单元参数与授权范围分开）：`.scratch/simplify-risk-workflow/issues/24-action-command-read-surface-shape.md`。
- 票据 14（四个审批点、提交即冻结、批准与退回、撤回重提、审计五项、B6 剩余含义为无）：`.scratch/simplify-risk-workflow/issues/14-b5-b6-response-approval.md`。
- 票据 17（复核任务与入口资格伪动作删除、内嵌工作流转系统自动）：`.scratch/simplify-risk-workflow/issues/17-action-list-simplification.md`。
- 票据 09 的 R8（复核详情页退役）、R9（管理员直接改判且改判即生效）与冲突登记（校准写命令的 `reviewDecisionRef` 前置改由审批点决定记录承载）：`.scratch/simplify-risk-workflow/legacy-adjudication.md`。
- [交接稿](../../../.scratch/simplify-risk-workflow/handoff.md) §1.2、§3 切分、切换以票据 15 与 06 D-14 为准。
- 用户 2026-12-11 决定：单元相关的六项新增命令由本 change 定契约形状与路由，领域语义与实现由 `04` 承接；02 保留分支标识只换映射表，由本 change 在重排后删除。
- 工程资料维护权限以 D-30 和 MAT-R11 为准，取代交接时的临时授权口径。历史调查与实际完成情况分别见 investigation 和 delivery。
