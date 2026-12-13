# 实现设计

本件只定 change 03 的技术决策与边界。归位清单、重复面处置与新增命令清单来自[动作与接口对照表](../../../.scratch/simplify-risk-workflow/action-surface-mapping.md) 与票据 14／17／24，本件不重复论证；现状事实见 [investigation.md](investigation.md)。

## 变更总览

```mermaid
flowchart TB
  subgraph C["packages/contracts"]
    A1["路由动作声明与内部步骤动作表"]
    A2["单元参数（业务范围）"]
    A3["审批提交与决定契约"]
    A4["新增与扩展的命令载荷"]
    A5["读面归并后的结果契约"]
  end
  subgraph K["packages/core"]
    B1["审批提交与决定领域服务"]
    B2["读面归并后的查询组合"]
    B3["复核任务机制退场"]
  end
  subgraph P["packages/adapters"]
    C1["审批提交与决定持久化（新表）"]
    C2["命令处理器：内部启动运行"]
    C3["读面适配器归并"]
    C4["迁移：新增审批表与列"]
  end
  subgraph E["apps"]
    D1["api：路由条目声明动作、删除与新增端点"]
    D2["web：调用点迁移与被删端点清理"]
    D3["desktop e2e 与验收工件约定同步"]
    D4["worker：内部步骤授权与落库标识不变"]
  end
  A1 --> D1
  A2 --> D1
  A2 --> C2
  A3 --> B1
  B1 --> C1
  A4 --> C2
  A5 --> C3
  B2 --> C3
  C4 --> C1
  C1 --> D1
  C2 --> D1
  C3 --> D2
  D1 --> D2
  D1 --> D3
  B3 --> D2
```

## 方案与接口

### 审批提交与决定的交互

```mermaid
sequenceDiagram
  participant OP as 操作员
  participant API as 命令路由
  participant SUB as 审批提交服务
  participant DB as 审批提交与决定表
  participant AD as 管理员
  participant RT as 运行时
  OP->>API: 动作命令（提交即冻结）
  API->>SUB: 提交(审批点, 目标引用, 目标版本)
  SUB->>DB: 写入提交行 status=submitted（目标版本不可变）
  SUB-->>RT: 阻塞或放行（识别与评分阻塞，处置与校准不阻塞）
  AD->>API: 批准 / 退回 / 改判（评分）
  API->>SUB: 决定(提交引用, 决定, 理由)
  SUB->>DB: 写入决定行 + 更新提交行 status
  SUB-->>RT: 恢复信号（仅阻塞型审批点）
  OP->>API: 撤回 / 重提
  API->>SUB: 撤回(提交引用) → status=withdrawn；重提产生新版本
  SUB->>DB: 旧提交 superseded，新提交 submitted
```

异常路径：决定与提交不匹配（提交引用或目标版本不一致）返回 `STALE_VERSION`；重复决定按提交唯一约束拒绝；撤回仅在 `submitted` 状态可用。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 路由条目引用各命令导出的 `requiredActions` 常量声明动作，删除 `02` 引入的 `MODULE_BRANCH_ACTION_V1` 与 `branchCapability`；新增 `INTERNAL_STEP_ACTION_V1`（键 = 20 条不再对外的分支：8 条内部步骤、9 条系统自动、3 条无路由跨模块凭据）与解析索引 `BRANCH_REQUIRED_ACTIONS_V1`／`requiredActionsForBranchV1(branch)`（对外分支引用命令常量、内部步骤引用内部表，不写动作字面量），供 C06 签发与复验、部署下游授权策略和内部签发解析动作 | 对外端点由路由条目自述动作；C06 的 `AuthorizationRequestV1`／`AuthorizationVerificationRequestV1` 必填 `branch`，判权必须能由分支解析动作，把动作字面量下沉到命令常量即可消除两套事实源。备选「C06 改动作直授」要改判权模型与 `02` 主规格，不采纳 | `packages/contracts/src/ports/index.ts`、`apps/api/src/http.ts`、`packages/core/src/access/policy.ts`、`packages/adapters/src/auth/**` |
| D-02 | 分支标识保留为内部步骤标识与落库标识；`command_kind`／`stage_code`／审计 `action` 的历史行不改写，新写入沿用既有字符串 | 端点删除不等于标识删除；改写历史会破坏重放 | 适配器、worker、迁移 |
| D-03 | `workflow.start-run`／`resume-run`／`cancel-run` 不再对外。「发起评估」由 `risk-assessment.initial`／`reassessment`／`historical-backfill` 承载：`AssessmentStartCommandV1Schema` 仅重评传前驱、五类 `reason` 和 `changedInputRefs`，仅历史回填指定冻结依据。服务端解析运行图和重试策略，复验准备快照与单元，经 `evaluateWorkflowEntryGate` 启动，返回 `StartWorkflowRunResultV1Schema`。A2 内部 `prepare` 只冻结输入并返回 `assessmentInputSnapshotRef` | 取证表明 start-run 是 7 种 entryMode 的通用启动器，不能简单归给评估；对外入口按动作拆分后，运行启动成为各动作命令的内部步骤 | `packages/contracts/src/ports/index.ts`、`packages/core/src/workflow/service.ts`、`apps/api/src/http.ts`、worker 运行时、前端与桌面端 e2e |
| D-04 | 四个审批点的提交与决定落在新增通用表 `business.approval_submissions` 与 `business.approval_decisions`；`review_tasks`／`review_decisions` 历史行保留、不再写入 | 用户 2026-12-11 决定；通用表让四个审批点共用同一状态机与审计口径，避免在四个领域表各造一套 | 新迁移、core 审批服务、适配器、读面 |
| D-05 | 提交即冻结：提交行记录审批点、目标引用与目标版本，目标版本在 `submitted` 期间不可变；撤回把提交置为 `withdrawn`，公开重提只接受同一冻结目标和不同的非空理由，创建独立版本，以 `originalSubmission` 关联首份提交。原记录保持 `withdrawn`，已有后继不可再次重提。只有领域提交不同目标版本时，旧待决行才转为 `superseded`；决定按提交唯一 | 票据 14 的提交即冻结与撤回重提；现状 `review_tasks.version_id` 恒为 1 且靠新 id 取代，无法表达撤回 | 契约、core、适配器、迁移 |
| D-06 | 审批点仍为四个。知识发布与规则事实生效改为发布命令自带人工确认：`publish-approved-release`／`rollback-by-new-release` 去掉 `reviewDecisionRef`、新增必填 `reason`；`rule-facts.revise` 去掉 `reviewTaskRef`、新增必填 `reason`。工程规则 `confirm-and-publish` 及公共资料发布传递实际填写的理由，随发布版本保存；有冲突时发布人以 `confirmedConflictRefs` 精确确认本次全部冲突，事务中复验基线、关系及保留和筛除目标，冻结确认集合、发布人和理由。历史独立决定只读 | 用户 2026-12-11 决定；同一工程内提交与发布同属项目管理员，独立批准证明已无对手方 | 契约、core 治理与规则事实服务、适配器、迁移、读侧 |
| D-07 | 校准两条写命令的前置由 `reviewDecisionRef` 改为 `approvalDecisionRef`，校验改走按审批决定验证；`risk-identification.accept-groups.decisionRefs` 的 `ReviewDecisionRefV1` 成员改为 `ApprovalDecisionRefV1`；`review-audit.verify-knowledge-revision-approval` 退场，`verify-calibration-suggestion-approval` 改按审批决定 | 票据 09 冲突登记与 D-06；历史 `review_decision_ref` 列保留只读 | 契约、core、适配器、迁移、规格 |
| D-08 | 审批命令形态：每个审批点两条决定命令（批准、退回，退回必填理由），评分审批点另加改判（沿用 `revise-scoring`，改判即生效）；操作员侧两条（撤回、重提）。载荷最小集＝审批对象引用 + 对象版本 + 理由 | 对照表 §7 裁定 5；票据 09 R9 | 契约、路由、core、前端调用点 |
| D-09 | 新增对外命令：`risk-assessment.submit-scoring`（提交评分）、`warning-response.submit-recommendation`（提出处置建议）、`risk-identification.supplement`（补充现场事实与修正，kind 判别：回答业务问题／附记录／暂不清楚／识别结果修正）、系统路由 `riskflow_knowledge-governance-command`（系统级知识治理，kind 判别：提交修订／发布／停用／回滚，scope=system）；`WorkflowManagementCommandV1Schema` 新增 `deactivate` 与 `rollback` kind | 对照表 §4；系统级知识治理需表达「公共」范围与「编制一套体系」，既有分支命令路径固定 `:projectId` 无法表达 | 契约、路由、core、适配器、前端调用点 |
| D-10 | 单元参数：分支路由信封新增可选 `unit`（业务侧空间引用 + 工程侧工序引用），与 `requestedSpatialScopeRefs` 并列但语义独立——授权范围只做可见性裁剪，单元表达业务范围。写命令按单元落位（必填），业务读面按单元过滤（可选，缺省为全部），资料与治理按工程（不带单元）。工程侧工序引用 `EngineeringProcessRefV1`（版本化引用，kind `engineering-process`）的形状在本 change 定死，实体与版本语义由 `04` 承接 | 票据 24 与对照表 §6；现状信封只有授权范围，读面多数无范围参数 | 契约、路由、读面适配器、前端调用点 |
| D-17 | 单元相关六项新增命令（按单元启动识别、只读预检、单元与工序录入、工序↔泛化工序绑定、段落↔单元绑定、监测序列↔单元绑定）在本 change 只定义契约与路由条目，并按端口注入位激活；端口装配与处理逻辑由 `04` 提供，本 change 不实现处理逻辑，端点在 `04` 装配前不注册、不进 OpenAPI | 用户 2026-12-11 决定「03 定契约形状、04 定领域语义并实现」；沿用既有「端口未注入即不注册」机制，避免在本 change 留下无处理逻辑的端点 | 契约、路由条目、端口键 |
| D-11 | 读面归并按对照表 §5.1 执行：R1 删除分支 `engineering-data.source-original-read`，元数据改由 `engineering-data.source-document-read` 的 `metadata` kind 承载，字节保留系统路由 `riskflow_source-original`；R2 删除 `engineering-data.read-result`，工程数据三条登记查询的结果统一由 `projection.result-read` 承载并扩展结果项联合；R3 三条内部检索不再对外；R5 删除分支 `engineering-data.context-read`，空间列表与适用性维度并入 `engineering-workspace.read` 的 `context` kind；R6 删除系统路由 `monitoring-workspace.read`，其 kind 并入 `engineering-data.monitoring-catalog`（分支路由，自带范围参数）；R7 两条导入按对象层级保留、命名统一；R8 正文读取归入读资料正文与原件一族，族内保留公共库原件与工程资料正文两个端点；R9 不合并、命名统一 | 对照表 §5.1；R2 与 R6 是本 change 最大的两处读侧改动，实施时若发现结果形状无法在既有端口内表达则升级 | 契约、路由、适配器、前端调用点、规格 |
| D-12 | 删除六条端点：`knowledge-modeling.request-review`、`review-audit.request-review`、`review-audit.decide-review`、`review-audit.queue-read`、`review-todo.read`、`projection.subscribe`；六处旧创建方中仅四个审批点创建提交，知识发布和规则事实按 D-06 确认；复核队列读面删除，新增「决定队列」读面（读审计与追溯动作）承接四个审批点的待决对象；待办入口改由读动作判据推导 | 票据 17 与对照表 §2.6／§2.10；`projection.subscribe` 恒失败且 SSE 已承载 | 契约、路由、core、适配器、前端调用点、规格 |
| D-13 | 调用点归属：`apps/web/src/api/**` 的调用点迁移与被删端点清理归本 change（含 `ReviewQueueSection`／`ReviewDetailPage`／`TodoPanel` 的调用移除或改接新读面）；页面形态与信息架构归 `06`；`apps/desktop/test/e2e` 与 `references/acceptance/synthetic-v1/run-config.example.json` 的 operationId 约定同步归本 change；`demo/src` 不改（不在根构建与类型检查范围）；`demo/v2` 独立镜像延期，不占生产交付路径 | 每个 change 必须留下可构建的仓库；页面形态不在本 change 范围 | 前端、桌面端、镜像 |
| D-14 | 迁移以只追加为原则：新增 `approval_submissions`／`approval_decisions` 两表与索引；`standardized_risk_records`、`calibration_deviation_records`、`calibration_suggestions`、`calibration_governance_drafts`、`human_response_decisions` 新增 `approval_decision_*` 列，历史 `review_*` 列保留只读；`recommendation_validations.review_task_id` 外键保留；不迁移历史复核任务。既有约束的放宽是本原则的唯一例外，按 D-23 执行；`review_tasks`／`review_decisions` 表结构仍不改 | 历史事实不改写、可重放；核对确认只带审批引用的新行会被三处既有约束拒收，必须显式放宽 | 迁移、适配器、读侧 |
| D-15 | 规格修订归属：本 change 拥有端点存废、读面归并、审批模型与单元参数引起的修订，包括 web 规格中点名被删端点或复核任务的条文；`02` 拥有判权单位与角色；`06` 拥有页面形态与信息架构；`04` 拥有单元与绑定的领域语义 | 同一主规格的修订归属唯一 | 规格 delta |
| D-16 | 验证：路由目录与 OpenAPI 快照、契约单测、适配器与 core 单测、API 壳层测试、前端单测与构建、桌面端 e2e 夹具；实机浏览器验收归 `07` | 每个面改动都要有可运行检查 | implementation-plan |
| D-18 | 动作声明的唯一事实源在契约层：每条对外命令与查询在自身契约文件导出 `requiredActions` 常量，`commandSchema`／`querySchema` 的第三个参数由 02 的分支查表改为该动作数组并据 `grantedActions` 校验；路由条目（`route()`／`commandRoutes`／`commandRoutesByResult`／`queryRoutes`／`domainQueryRoutes` 与系统路由条目）MUST 引用同一常量，MUST NOT 另写字面量；`INTERNAL_STEP_ACTION_V1` 与解析索引 `BRANCH_REQUIRED_ACTIONS_V1` 只供内部签发与复验解析动作，不参与路由 | 路由条目与领域命令各自声明动作会形成两套事实源；内部凭据仍需「分支 → 动作」解析。2026-12-12 核对结论：内部签发与复验用到 32 条对外分支（图内跨模块签发、适配器内自签、读面按来源逐条签发三类成因），属正常跨模块凭据，一律经 `requiredActionsForBranchV1` 解析；实施时 MUST NOT 内联动作字面量、MUST NOT 为内部签发另立动作声明、MUST NOT 签发已退场分支 | 契约、路由目录、内部签发与复验 |
| D-19 | 单元参数的形状与承载位置：`EvaluationUnitRefV1Schema = z.strictObject({ businessSpatialScopeRef: SpatialScopeRefV1Schema, engineeringProcessRef: EngineeringProcessRefV1Schema })`，`EngineeringProcessRefV1Schema = versionedRef("engineering-process")`；业务侧空间引用沿用 `SpatialScopeRefV1` 但只指向业务侧空间区段，授权侧同名类型不参与单元内判定。`unit` 在两处同名同形状：传输信封基底 `httpEnvelopeBase`（`apps/api/src/http.ts:385`，由 `HttpCommandRequestV1Schema`／`HttpQueryRequestV1Schema` 继承）与领域信封（`CommandEnvelopeSchema`；查询信封为 `querySchema` 内联 strictObject）。`assembleCommandRequest`／`assembleQueryRequest` 逐字段搬运，服务端 MUST NOT 从 `requestedSpatialScopeRefs` 推导。信封层可选；按单元落位的写命令在各自 Schema 的 `superRefine` 中要求非空，缺失以契约失败拒绝。系统路由不走信封，因此系统级命令与读面不带 `unit` | 单元必须同时到达传输层与领域层才能「落位记录在业务事实上」；只放在传输信封会让领域层无处取值，只放在领域信封会让路由层无法统一校验 | 契约、路由、领域命令处理、读面适配器 |
| D-20 | 审批表迁移的归属与命名：落在 `packages/adapters/src/postgres/migrations/review-audit/reshape-command-and-read-surfaces/`（provider 已允许 `review-audit` domain，磁盘目录需新建，路径必须是 `domain/changeId/file` 三段），序号取实施时全局下一个可用序号——`02` 已占用 `000076`，本 change 取 `000077`；GRANT 写在同一迁移文件内；表、约束与索引用 `approval_submissions_*`／`approval_decisions_*` 前缀，不与既有 `review_tasks_*`／`review_decisions_*` 命名空间冲突 | 迁移归属、授权与命名属于设计决定；沿用 `000004` 的表形态与 `000075` 的 GRANT 惯例；provider 的序号全局唯一 | 迁移、适配器、读侧 |
| D-21 | 分支标识闭合清单与已退场标识：契约层 `MODULE_BRANCH_V1_VALUES` 是分支标识的唯一事实源，分三段——当前对外命令与查询分支、20 条内部步骤／系统自动／无路由跨模块凭据、已退场分支标识（六条被删端点、`engineering-data.source-original-read`／`read-result`／`context-read`、`review-audit.verify-knowledge-revision-approval`）。`ModuleBranchV1Schema`／`ModuleBranchV1` 由该清单派生，不再由动作表派生。已退场标识只用于解析历史落库标识（`authorization_contexts.branch`、`command_kind`、`stage_code`、审计 `action`），不参与路由、不再签发；`requiredActionsForBranchV1` 对已退场标识返回稳定失败，MUST NOT 按空动作放行。引用已退场标识的映射必须改接：`packages/core/src/search-dock/service.ts` 与 `packages/core/src/risk-dashboard/service.ts` 的来源分支（`review-audit.queue-read` → 决定队列读面 `review-audit.read`）、`packages/adapters/src/deployment/policies.ts` 的下游授权策略分支集、worker 与适配器内的签发点 | `ModuleBranchV1Schema` 现有 266 处生产引用（仅 `packages/`），删除动作表不能连带删除分支标识；历史行 MUST NOT 改写 | 契约、core、适配器、worker、部署策略 |
| D-22 | 运行启动内化的完整入口清单：`workflow.start-run`／`resume-run`／`cancel-run` 转内部步骤后，生产调用点为——启动：三条评估命令处理内新增内化、`packages/core/src/human-decision-feedback/service.ts:693`（`adopt-recommendation` 内部创建 `forecast-response` 运行）与 `:1193`（`record-feedback` 内部创建 `record-response-feedback` 运行）、规则编制运行端口；恢复：`human-decision-feedback/service.ts:776` 内部续办与对外 `agent-task.resume-task`（含 `ruleFactReview` 分支）；取消：运行时与规则编制端口内部驱动（前端无 `workflow.cancel-run` 调用点）。门禁五态、运行身份派生与 `entryMode` 落库标识不变，`graphVersion`／`retryPolicyRef` 仍按部署配置解析 | 核对确认 `record-feedback` 与 `adopt-recommendation` 早已内部启动运行，原入口清单遗漏；补齐后清单才完整 | 命令处理、core、worker、前端调用点 |
| D-23 | 审批列与既有约束的迁移口径及读侧三态解析：迁移在新增 `approval_decision_*`（及必要时的 `approval_submission_*`）列的同时，对五处既有约束做「只放宽不收紧」的替换——`business.standardized_risk_records` 的决定引用二选一检查、`business.knowledge_releases` 的 `review_decision_ref` NOT NULL 与发布触发器、`business.calibration_deviation_records` 的状态约束、`business.calibration_suggestions` 与 `business.calibration_governance_drafts` 的 `review_task_id` NOT NULL。新约束用 `approval_*` 前缀命名，既有约束名不复用，历史行 MUST NOT 改写。读侧按三态解析：有审批决定引用 → 用审批引用；否则有旧复核引用 → 用旧引用；派生发布两列皆空 → 按既有派生语义；MUST NOT 把「无旧引用」判为异常。`000077` 在审批提交行保存 `submission_reason`，按工程、首份提交和新版本唯一约束后继。`human_response_decisions` 增加 `approval_submission_ref` 和 `approval_decision_ref`，校准建议、偏差、草案与谱系预留按各自身份保存审批依据。`knowledge_releases` 增加 `confirmed_conflict_refs`、`confirmation_reason`，保留旧决定只读。`000078` 单独保存结果的单元落位。 | 只带审批引用的新行会被既有约束拒收；派生发布的旧引用本就为 NULL，读侧必须容忍第三态 | 迁移、适配器、读侧 |
| D-24 | 处置审批只接收三项校验通过的候选。校验未通过时保留候选和失败证据，A8 把原因交给 A9 汇总，不创建审批或暂停评估。 四个审批点的命令命名、动作归属与既有命令去留。决定命令载荷最小集＝审批提交引用 + 审批对象引用 + 对象版本 + 决定种类 + 理由（退回与改判必填，批准可选）：识别验收批准 `risk-identification.approve-acceptance`、退回 `risk-identification.return-acceptance`（动作 `accept-identification-results`）；评分接受批准沿用 `risk-assessment.accept-scoring`、退回 `risk-assessment.return-scoring`、改判沿用 `risk-assessment.revise-scoring`（动作 `accept-or-revise-scoring`）；处置采纳与关闭批准沿用 `warning-response.adopt-recommendation`、退回 `warning-response.return-recommendation`（动作 `adopt-and-close-response`）；校准批准 `warning-response.approve-calibration`、退回 `warning-response.return-calibration`（载荷判别 `reject`／`return-for-revision`，动作 `approve-calibration`）。提交侧：评分 `risk-assessment.submit-scoring`、处置 `warning-response.submit-recommendation`（D-09 新增）；识别验收与校准批准由领域内部提交。操作员确认发起评估后，A3 以发起者权限提交需要人工接受的合格评分，不另设评分草稿。撤回与重提按审批点各两条，判权取提交侧动作：`risk-identification.withdraw-acceptance`／`resubmit-acceptance`（`start-identification`）、`risk-assessment.withdraw-scoring`／`resubmit-scoring`（`perform-scoring`）、`warning-response.withdraw-recommendation`／`resubmit-recommendation`（`propose-response-recommendation`）、`warning-response.withdraw-calibration`／`resubmit-calibration`（`submit-calibration-suggestion`）。决定种类沿用 `ReviewDecisionV1Schema` 既有成员，命令载荷只取该审批点所属子集；`rule-facts`、`knowledge-revision`、`rule-conflict` 三类随复核退场不再有提交入口，历史决定的只读解析保留。`warning-response.close-task`、`risk-identification.accept-groups`（`decisionRefs` 成员改 `ApprovalDecisionRefV1`）与两条校准写命令（前置改 `approvalDecisionRef`）保持既有分支 | 用户 2026-12-12 决定沿用三条既有决定命令、撤回重提取提交侧动作；不新增动作枚举值 | 契约、路由、core、适配器、前端调用点 |
| D-25 | 待办四来源聚合的承接读面：`review-todo.read` 端点、`ReviewTodoReadQueryV1Schema`／`ReviewTodoReadSuccessV1Schema` 与 `ReviewTodoReadPortV1` 退场；四来源（待决审批提交、未确认正式预警、待用户确认的 Agent 命令提案、无采纳／拒绝决定的正式处置建议）的服务端聚合并入 `projection.dashboard-read`，保持每来源独立授权、独立计数、有界分页与独立失败，四来源分支取自各来源读面（决定队列 `review-audit.read`、预警与处置建议 `warning-response.read`、Agent 命令提案 `agent-task.read`），入口动作仍为「读工程业务事实」。停靠待办与 `/overview?tab=todo` 共用该读面；完整页的决定队列筛选与逐项／批量决定沿 `review-audit.read` | 用户 2026-12-12 决定并入 `projection.dashboard-read`；总览与停靠本就要求同一来源契约（SD-R5），归并后不再有第二套待办读面 | 契约、core、适配器、前端调用点 |
| D-26 | 以已批准的 000078 在原提交事务按结果种类、实体、版本唯一登记单元。原子命令读顶层 `unit`。同一事实不同单元冲突，不覆盖；未登记历史事实保留可见，首次实际落位后使用登记值。 | 04 复用结果登记与过滤。监测序列是可共享的输入，03 目录和看板对它的临时单值筛选由 04 的多对多有效绑定替换，不能叠加两次过滤。 | IP-02、IP-12、IP-13 |
| D-27 | 识别补充复用 `IdentificationSupplementPayloadV1Schema`。前三种回答经原 C08 `resumeTask`，在 `ResumeAgentTaskCommandV1Schema` 增加与文本 `ruleFactInput` 并列的结构化分支，复用共同锚点和三种载荷，不给客户端新的绕权入口。服务端以真实工程、单元、父运行和任务版本核对部分集合、记录和证据权限，沿 `agent-resume-evidence` 登记。 | 原任务原预算，部分结果不替代正式事实。结果修正以 `groupRef` 限定原组，复验候选集、校验集和候选引用。新候选记录原组及修正前后校验集，只重新校验，不自动批准。I8 对修订、分立决定按原路线与组精确返回 I6～I8，保留其他组的审批。 | IP-06、IP-12、IP-15 |
| D-28 | 按 PR-R14 一次人工确认提交 `rule-facts.revise`，返回 `revisionRef`、`revisedCandidateRef`、`validationRef`。显式恢复由 `ruleFactReview:{expectedTaskVersion,revisionRef}` 绑定真实修订，服务端核对同任务、原候选、manifest、当前等待与版本。已有历史等待保留原引用解析，不新增第五审批点。 | 编辑取消零写；修订生效、恢复 C08 与 RI/RA 接纳分别成立。 | IP-07、IP-14～16 |
| D-29 | 先修被改坏的旧调用与装配，新增端口按真实注入激活。03 负责共享客户端及现有调用方最小改接，04 负责工序候选来源与绑定，06 负责新页面。按接口分别交接，同一文件只有一位当前写入者。 | 不重做旧界面，不以留空处理器、假数据或旁路授权恢复构建。 | IP-07～17、IP-19 |
| D-30 | 工程资料上传沿用 `register-source-and-monitoring`，操作员和项目管理员均可在获授权范围内上传。修改元数据（`revise-metadata`）、移动、移除（`revise-placement`）及解析纠错（`record-parse-correction`）要求本工程 `manage-project`，仅项目管理员可执行。公共资料维护沿用系统级 `manage-system`。 | 用户 2026-12-13 确认。复用 02 的角色动作表，不增加新角色或动作。 | MAT-R11、IP-06、IP-12、IP-15、IP-16 |

### 六项单元接口（D-17）

| 分支 | 端口 | 输入和结果 |
| --- | --- | --- |
| `risk-identification.preflight-unit` | `unitPreflight` | 顶层单元及工程修订，返回可启动性、缺项与两类段落计数。沿命令目录受权，只读执行。 |
| `risk-identification.start-unit` | `startUnit` | 与预检共用输入，服务端解析资料和运行策略，沿既有运行回执返回。 |
| `engineering-data.maintain-process` | `unitMaintenance` | 在精确业务空间上保存工序定义、安排已有工序或删除。返回工序及空间的精确修订。 |
| `engineering-data.bind-process` | `unitMaintenance` | 工程侧工序、模型发布与节点。 |
| `engineering-data.bind-segment` | `unitMaintenance` | 来源版本、段落标识与顶层单元。 |
| `engineering-data.bind-monitoring-series` | `unitMaintenance` | 监测序列精确引用与顶层单元。 |

工序可在首次组合单元前建立。工序定义与工序到节点的绑定直接使用业务对象引用。三类绑定返回 `unit-binding` 修订引用，均携带理由，调整和撤销须指定原关系。

- 预检与启动使用 `start-identification`。一次多选在调用层按所选单元分别发送同形请求，每次只带一个顶层 `unit`。预检返回缺项、段落计数与可启动性，启动按单元独立使用幂等键并返回运行引用或未启动原因。界面按单元合并展示，无需新建批次命令、全局事务或另一套单元类型。
- 工序维护及三类绑定写入使用 `manage-project`。工序维护带业务空间和工序修订信息，引用与顺序沿现有空间修订，缺项见 04 D-12。每次绑定提交一项来源与目标、操作和理由，调整或撤销带原关系精确修订。工序绑定指向精确模型发布及节点，段落、序列绑定指向各自来源和单元。成功返回精确修订。04 用同一契约实现事务和现有上下文读面所需的字段。操作员上传资料不授予绑定权限。

### 资料维护与上传分开授权

维护端口和存储均按 02 的动作表核验当前工程管理资格。原有来源权限与移动前后的空间校验均保留。项目管理员不能借此维护公共资料，系统管理员身份本身也不授予工程维护权限。移除停用业务使用并保留原件和历史。

### 已落地的公共契约

`approval.decided.v1` 以本次真实提交和决定验证证明。阻塞型审批按 `approvalWaitingRefV1` 匹配原检查点，仅读同一等待运行、同一冻结对象的唯一有效后继。原提交详情及历史决定仍按精确引用读取，退回后不得撤回已决定记录。

沿用审批命令的决定、撤回、重提成功联合及校准 `decideApproval`，采纳与冻结评分保留可选审批引用用于兼容历史结果。引擎注入 `approval`、`runStart`，校准、建议、处置和识别终审共用审批写端口。系统知识治理复用系统管理授权。看板来源和投影结果请求接受可选 `unit`。过滤在授权和游标校验之后、分页之前进行，按条目必需版本引用逐项判定，链边检查两端。资料、治理和搜索按原授权范围读取。F1 决定队列在工程授权内按可选 `unit` 过滤，与看板待办的审批来源分开。按审批提交的精确登记在分页前筛选，切换单元不沿用旧游标。`engineeringResults.readPage` 委派的 `source-segments`、`evidence-access` 和 `monitoring-snapshot` 按原登记范围和当前授权读取，不按当前单元改剪已冻结内容。监测目录与后续取值的序列选择由 04 按有效绑定处理。

跨单元重投不得因幂等摘要只覆盖 payload 而返回别的单元的回执。对已有精确结果引用按原登记核对单元，冲突时不写业务、审计或事件；存量无登记回执不补造历史依据。新旧检查点续办均沿原引用和剩余预算。

## 跨阶段公共契约

以下契约由本 change 定死，后续 change 只引用不重定义：

- 对外端点分类与动作声明方式（路由条目引用命令常量；`INTERNAL_STEP_ACTION_V1` 只覆盖 20 条不再对外的分支；`requiredActionsForBranchV1` 是分支到动作的唯一解析入口，D-01／D-18）。
- 单元参数的形状与位置（分支路由信封 `unit`；`EngineeringProcessRefV1` 引用形状）。
- 审批提交与决定的契约、状态机与表（`ApprovalPointV1`、`ApprovalSubmissionV1`、`ApprovalDecisionV1`、`approval_submissions`／`approval_decisions`）。
- 四个审批点的命令形态与载荷最小集（审批对象引用 + 对象版本 + 理由）。
- 读面归并后的端点集合与两段式读面协议（登记返回 `queryResultRef`，取结果统一 `cursor` + `limit ≤ 100`）。
- 落库标识口径（历史不改写、新写入沿用既有分支字符串）。
- 动作声明的事实源位置（契约层按命令导出的 `requiredActions` 常量；路由条目引用）与 `INTERNAL_STEP_ACTION_V1` 的键范围（D-18）。
- 分支标识闭合清单 `MODULE_BRANCH_V1_VALUES` 与已退场标识的只读解析口径（D-21）。
- 运行启动内化的完整入口清单（D-22）。
- 审批列与既有约束的迁移口径及读侧三态解析（D-23）。
- 四个审批点的命令命名、动作归属与既有命令去留（D-24）。
- 待办四来源聚合的承接读面（D-25）。
- 单元引用的形状 `EvaluationUnitRefV1`、字段名与两处承载位置（D-19）。
- 审批表迁移的目录、序号规则与命名前缀（D-20）。

## 文件变化

| 区域 | 本 change 拥有 | 后续 change 拥有 |
| --- | --- | --- |
| `packages/contracts/src/ports/index.ts` | 路由动作声明、内部步骤动作表、单元参数、审批契约、新增与扩展命令载荷、读面结果契约、复核契约退场 | 04：单元与绑定契约 |
| `packages/contracts/src/vocabulary/index.ts` | 审批点枚举与决定种类 | — |
| `packages/contracts/src/workflows/governance.ts`、`project-rules/index.ts`、`engineering-workspace/**` | 工作流停用与回滚 kind、规则事实修订载荷、工作区与监测读面归并 | 04：工序与绑定 |
| `packages/core/src/**` | 审批提交与决定服务、复核机制退场、读面组合、门禁与运行启动 | 04：单元领域服务 |
| `packages/adapters/src/**` | 审批持久化、命令处理器内部启动运行、读面适配器归并、迁移 | 04：绑定持久化 |
| `apps/api/src/http.ts`、`app.ts` | 路由条目动作声明、端点增删、单元参数接缝 | — |
| `apps/web/src/api/**` 与被删端点的调用点 | 调用点迁移与清理 | 06：页面形态 |
| `apps/desktop/test/e2e/**`、`references/acceptance/synthetic-v1/**` | operationId 约定同步 | 07：验收执行 |
| 本 change 的 `specs/**`（delta） | 见 D-15 | 04／05／06／07 各自增量 |

## 验证与风险

- 入口与样本：路由目录与 OpenAPI 快照（`apps/api/test/http-shell.test.ts`）、契约单测（`packages/contracts/test`）、core 与适配器单测、前端单测与 `pnpm build`、桌面端 e2e 夹具。
- 风险与保护：R2 与 R6 归并牵动结果契约、端口注入位与前端硬判，实施时逐项对齐；审批表新增不改写历史行；被删端点的历史落库标识仍可读；`workflow.start-run` 退场后运行启动改由各动作命令内部触发，门禁语义不变。
- 证据边界：本轮全部结论来自静态阅读，未运行测试、未连库、未做实机请求；复核存量行数分布在实施时于验收库统计并记入 `delivery.md`。
- 修订新增风险：`projection.dashboard-read` 承接待办四来源后须逐来源保持分页上界与独立失败；已退场分支标识的解析 MUST NOT 放宽判权。

## 待办边界

- 单元与绑定的实体、版本语义与业务规则由 `04-establish-evaluation-units-and-bindings` 承接；本 change 只定单元参数与命令契约形状。
- 助手任务状态、回应、取消与排队由 `05-rework-assistant-workspace` 承接；本 change 只改助手命令的端点归属与动作声明。
- 页面形态、旧地址移除与旧分层组件退役由 `06-migrate-pages-to-new-paradigm` 承接；本 change 只清理被删端点的调用点。
- 实施前核对已完成（2026-12-12），结论见 [investigation.md](investigation.md) §实施前核对结论：命中的四条升级条件由 D-01／D-18 修订与 D-21～D-23 闭合，两处新发现的公共契约缺口由 D-24、D-25 闭合。
