# 调查依据

## 当前事实与复用选择

### 1. 决议核对

本 change 的每一条设计都来自已结票据，逐条核对如下。核对范围：`.scratch/simplify-risk-workflow/issues/` 下 13、20、21、22、23 五份票据，`handoff.md` §1.3／§3／§6.1／§6.4，`map.md` 与 `legacy-adjudication.md` 的相关裁定。

| 票据 | 已定决议 | 本 change 的承接 |
|---|---|---|
| 13（B3 按范围启动识别） | 单元＝工程×空间×工序，是三项选定的组合而非第三项实体；识别只读绑到该单元的段落，未绑定段落照旧全读；一次可多选单元，每单元一个独立运行；同单元在途拒绝再发起；同单元同一时间只有一个有效批次，旧批次作废且下游标「依据已作废」；新增只读预检；缺资料单元标未启动不阻塞其余；范围是记录身份的一部分，禁止跨范围合并；启动冻结范围版本；审计事件表不加范围列 | 全部落在本 change：启动语义、预检、并行与批次、冻结、归集、待归类 |
| 20（单元的建立） | 空间沿用 `business.engineering_spatial_segments`，不建第二套模型；单元不建实体、不设自己的版本；空间允许嵌套、命名自由、里程与三维适用性可选；工程侧工序是自由名称，工程级清单为主、空间内可建私有工序并可提升、同一空间内有序；工序种类由系统级授予者扩充；项目管理员增删改、操作员只读；停用沿用 `status`，仅在无记录且无在途运行时可删除；Agent 读工程全部资料提候选写草稿，管理员逐项勾选发布 | 空间沿用与工序录入；Agent 辅助的任务类型与草稿采纳 |
| 21（工序↔泛化工序绑定） | 独立多对多实体、自带版本与审计；Agent 提候选附依据，置信度来自语义判断而非名称相似度，门槛由系统级授予者配置且默认关闭；未绑定不阻塞，全未绑时按该工程已发布工序模型的全部机理并标注；改绑产生新版本，历史与在途按原绑定；节点退役标待复核且不阻塞；识别工作项改为「一个工程工序一个工作项、内部覆盖多节点」，节点级检索身份与合并规则保留；风险记录同时带工程侧工序与泛化工序节点；规则可用范围维持现状，绑定只决定识别取哪些机理 | 绑定实体、采纳机制、工作项身份改造、风险记录双锚点 |
| 22（段落↔单元绑定） | 独立多对多实体、自带版本与审计；`source_segments.spatial_scope_refs` 不动；没有绑定行即未绑定；Agent 在清洗阶段按段落提候选进草稿，管理员逐段或整批采纳，采纳写审计与版本、可撤销；绑定不随清洗结果自动生效；「识别并绑定范围」工作流共用同一套候选与采纳机制并顺带归位；不设硬性截止；越界产出只留本范围、另存为风险记录上的待归类状态，仅管理员可见；归位保留原运行来源；准备快照新增「本单元绑定的段落清单」冻结项 | 段落绑定实体、候选与采纳、待归类与归位、准备快照冻结项 |
| 23（监测与预警按单元绑定） | 绑在序列上、多对多；样本／快照／交付不绑单元，经序列推导；未绑定照旧按监测指标加参数代码取值；评估准备快照的单一 `spatialScopeRef` 改为单元引用、仍是单值；预警与处置任务的单元由准备快照派生；处置任务归集键改为「工程＋风险输入身份＋单元」；存量加可空单元列，留空即未绑定、不阻断、读侧区分未绑定与已绑定；监测目录需新增范围参数，预警与任务目录先接线已有空间参数再加工序参数 | 序列绑定、准备快照改单元、归集键变更与存量口径、目录按单元过滤 |

交接稿与地图的补充约束：段落绑定不设强制时点（§6.1）；归集键存量不拆分不重算（§6.4）；2–6 在同一次发布里全量切换、切换前排空在途运行（§6.3）。

### 2. 空间：两套树、跨侧覆盖判定可能失效

业务侧与授权侧各有一套空间树，**之间没有外键、没有唯一约束、没有触发器同步**，只靠 `scope_id` 字符串约定对齐。

- 业务侧 `business.engineering_spatial_segments` 与 `business.engineering_spatial_segment_revisions`：迁移 `packages/adapters/src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.ts:120-142`、`:143-232`。权限即不可变：只授 `SELECT, INSERT`，主表仅允许 `UPDATE (current_revision_id)`（同文件 `:19-39`）。字段约束含 `name` 1–200 字符、`worksite_location` 1–500 字符必填、`status IN ('active','inactive')`。父级是完整的版本化引用 `parent_scope_ref`（jsonb），不是外键，因此可任意深度嵌套。
- 授权侧 `business.access_spatial_scopes` 与 `business.access_spatial_scope_revisions`：迁移 `packages/adapters/src/postgres/migrations/platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.ts:251-266`、`:268-320`。父级是普通 `parent_scope_id`，不是引用。
- 两侧创建时机不同：授权侧根 scope 在工程开通时由 `open-project` 写入两表（`packages/adapters/src/auth/postgres-local-identity-access.ts:1516-1552`，`access_projects.root_scope_id` 指向它）；业务侧行由空间修订命令按需插入，**不检查是否存在同 id 的授权 scope**（`packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts:3344-3352`）。
- 两侧 `versionId` 语义不同：业务侧是自增业务修订号（`packages/core/src/engineering-data/context-source/service.ts:238-251`），授权侧是随机 `revision_id`（`postgres-local-identity-access.ts:1901`）。同一 scope 的两侧引用版本号不相等。
- 环校验不对称：授权侧有完整祖先环检测 `assertSpatialScopeTree`（`packages/core/src/access/authorization.ts:160-194`，由 `postgres-local-identity-access.ts:1974-1985` 调用）；业务侧只挡「自己作自己的父级」，不做祖先回溯（core `service.ts:899-923`、adapter `:3296-3333`）。DB 层同样只有自父检查。
- 覆盖判定有两个口径：授权侧 `isSpatialScopeCovered`（`authorization.ts:197-224`）判定「授权父 scope 覆盖自身及全部 active 后代」；业务侧 `scopeIsCovered`（`context-source/service.ts:268-279`）做的是**精确 `entityId` 加 `versionId` 相等**比较。读侧实际按「授权后代闭包 ∩ 业务 active 修订」过滤（`packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts:976-1000`、`:1031-1056`，授权范围为空视为工程级不限）。跨侧覆盖判定没有找到桥接代码。
- 前端目前把两侧 id 集合并起来当「单元」显示（`apps/web/src/pages/scope/SpatialScopeUnits.tsx:143-172`）。

结论：单元的空间维沿用业务侧实体是可行的，但**跨侧覆盖判定必须在设计里显式处理**，不能假设两侧 id 与版本天然对齐。

### 3. 工序：工程侧工序不存在，泛化工序只有发布正文里的节点

- 工程侧工序实体在生产代码中不存在。`engineeringProcess`、`siteProcess`、`projectProcess`、`processUnit`、`空间单元`、`工程工序` 等关键词在 `packages/`、`apps/`、`scripts/` 下零命中。`/scope` 页的工序区明确只读：「工序区只读呈现……不提供工序创建、修订、删除或发布入口——工序维护依赖服务端工序实体与权限模型，本阶段不交付」（`apps/web/src/pages/scope/ScopeUnitsPage.tsx:19-25`、`:88-93`）。工序模型治理页与识别侧同样只读（`apps/web/src/pages/ProcessModelGovernancePage.tsx:33`、`apps/web/src/pages/ProcessModelPage.tsx:85-86`）。
- 泛化工序的唯一来源是已发布 knowledge release 中 `definitionType: "process-model"` 的正文节点：`ProcessModelNodeV1Schema`（`packages/core/src/identification-knowledge/schema.ts:111-121`）与 `ProcessModelPackageV1Schema`（同文件 `:131-139`，`nodes` 1–512、`dependencyEdges` 至多 512）。
- 节点**没有独立名称字段**，`processKind` 兼任显示名：读侧投影注释「发布正文中的 `processKind` 就是正式中文工序名」（`packages/adapters/src/identification/read/postgres-risk-identification-read.ts:1006`、`:1069`），前端同理（`apps/web/src/pages/ProcessModelContent.tsx:42-43`）。工序种类是 5 值封闭枚举（`packages/contracts/src/vocabulary/index.ts:11-17`）。
- `nodeId` 只受 `IdentifierSchema` 约束（`packages/contracts/src/common/index.ts:5`，即 `trim().min(1)`），无格式约束。节点由编制 Agent 在 `declare-node` 操作中自带（`schema.ts:375-380`），重复 id 拒绝（`service.ts:935-947`），包校验强制唯一（`service.ts:244-258`），依赖边端点必须存在（`:291-299`）。
- **`nodeId` 跨发布不稳定且无约束保护**：`retire-node` 可删节点并连带删边（`service.ts:949-968`），随后 `declare-node` 可用新 id 重建；仓库里没有任何「跨发布不可变」「退役后不得重用」的校验。
- 机理条目必须挂至少一个存在的节点：`RiskMechanismEntryV1Schema.nodeIds` 为 `min(1)`（`schema.ts:143-156`），机理包携带 `processModelReleaseRef`（`:158-160`）；指向未知节点时**整条机理被拒**，原因码 `unknownProcessNode`（`service.ts:425-433`）。覆盖门槛按 `processKind` 统计而非按节点（`service.ts:472-475`）。
- 易混淆项：`engineeringStage`（「工序阶段」）只是适用性三维之一（`packages/contracts/src/engineering-workspace/index.ts:113-118`），不是工序实体。

### 4. 范围条与单元参数的现状

- 范围条 `ScopeRibbon` 是界面上下文的唯一常驻入口与唯一范围选择器，含工程、评估单元、本次工序三个下拉，自身不产生业务写入（`apps/web/src/shell/ScopeRibbon.tsx:32`、`:24-31`）。
- 选项来源有两个既有读面（`apps/web/src/app/scopeOptions.ts`）：空间取工程上下文读的 `view.spatialScopes`（`:24-47`，去重键 `entityId@versionId`，页面层不做 status 过滤）；工序取当前发布集合中 `process-model` 成员正文里的 `nodes`（`:50-64`），读取函数 `readProcessModelRelease`（`:74-81`，集合中无该成员时返回 `null`，不回落其它版本）。装配钩子 `useScopeRibbonOptions`（`:95-127`）。
- 过滤实际发生在服务端：只保留 `status === "active"` 的业务修订且必须落在授权覆盖集合内（`postgres-engineering-data-catalog-adapter.ts:1031-1038`）。停用单元与未授权单元都不进范围条。
- 写入只改地址栏：`?project=`、`?scopeRef=<entityId>@<versionId>`、`?processNode=`（`apps/web/src/app/App.tsx:613`、`:638`、`:654`；参数名 `apps/web/src/api/context.ts:27-28`）。状态模型 `WebContextV1 { projectId, spatialScopeRef, processNodeId }`（`apps/web/src/app/state.ts:16-18`），切工程清单元与工序、换单元清工序（`:140-158`）。刷新后只从 URL 恢复，无本地存储（`context.ts:107-124`、`main.tsx:229-230`、`App.tsx:546-580`）。
- 已定义但**零调用点**的运行上下文冻结机制：`freezeRunContext` 与 `contextMatchesFrozenRun`（`apps/web/src/app/state.ts:179`、`:198`）。
- 评估启动页另有一套自建 `scope`／`scopeVersion` 选择器，与范围条互不相干（`apps/web/src/pages/AssessmentStartSection.tsx:1039-1071`、`:1080`、`:635`）。
- 规格约束：范围条「本次工序」取自当前发布集合中工序模型发布正文的节点，**MUST NOT 推断、补默认值或以示例值代替**（`openspec/specs/platform/web-shell-interaction-primitives/spec.md:503-514`）。改为工程侧工序必须修订此条。

### 5. 识别启动链路：计划身份由输入快照唯一派生，工作项身份不含范围

- 对外 `risk-identification.plan` 只收 `inputSnapshotRef`：`IdentificationPlanCommandV1Schema` 是只有一个成员的判别联合（`packages/contracts/src/ports/index.ts:1788-1794`），**无任何范围字段**。它的真实语义是只读已登记计划：adapter 用 `identificationWorkPlanRefFor` 反推计划引用并读 `work-plan` 行，找不到即 `BUSINESS_BLOCKED / identification-work-plan-unavailable`（`packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts:1653-1656`、`:1692-1695`、`:1700-1742`）。真正建计划的是 worker 图的 I2 节点（`apps/worker/src/identification/graph/graph.ts:1845`）。
- 输入快照正文：`IdentificationInputSnapshotV1Schema`（`packages/contracts/src/workflows/index.ts:175-196`）与 V2（`:198-203`，增加 `retrievalVisibleMembersRef` 与 `projectRuleSnapshot`），构造点 `resolveIdentificationInputSnapshot`（`packages/core/src/identification/graph/service.ts:180`），引用派生 `identificationInputSnapshotRefFor`（`:118-140`）：`entityId = identification-input-snapshot:${projectId}:${preparationSnapshotRef.entityId}`，`versionId = sha256(projectId, preparationSnapshotRef, identificationRunRef, policySetRef, processModelReleaseRef, retrievalEvidenceBaseReleaseRef)`。I1 节点冻结它（`graph.ts:1620`）。
- 准备快照 `IdentificationPreparationSnapshotV1Schema`（`workflows/index.ts:144-171`）含 `spatialScopeRefs`(min1)、`sourceVersionRefs`(min1)、`includedSourceSegmentSetRefs`(min1)、`excludedSegmentDecisionRefs`、`monitoringSnapshotRef?` 等，并 **superRefine 强制 `includedSourceSegmentSetRefs.length === sourceVersionRefs.length`**（`:162-171`）。写入者 `packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts:1709-1741`；准备命令载荷 `IdentificationPreparationCommandPayloadV1Schema`（`ports/index.ts:1311-1317`）。按单元读段后，部分资料版本可能没有绑定段落，这条约束必须修订。
- 计划身份：`identificationWorkPlanRefFor`（`core/identification/graph/service.ts:143-156`）——一个输入快照只对应一个计划身份，登记行只登记一次（`schema.ts:331-337`），幂等唯一索引 `(project_id, result_kind, idempotency_key)`（迁移 `000043_identification_graph.ts:205-209`）。
- **工作项身份 `identificationWorkItemRefFor`（`service.ts:158-173`）的键是 `(projectId, workPlanRef, nodeId)`，不含范围**。多单元并行会撞身份，这是 B3 最硬的一处约束。
- 工作项结构 `IdentificationGraphWorkItemV1Schema`（`core/identification/graph/schema.ts:89-100`）＝`workItemRef`、`nodeId`、`spatialScopeRefs`(min1)、`sourceVersionRefs`(min1)、`sourceSegmentSetRefs`(min1)、`frozenQueryText`。冻结查询文本由 `processNodeFactsOf` 生成为 `identification-process-node-query:${nodeId}`（`service.ts:67-75`）。计划构建 `buildIdentificationWorkPlan`（`:280-331`）覆盖全量节点、不适用节点进 `excludedWorkItems`（原因码 `NOT_APPLICABLE`，`:77`）、无适用工序即阻断。
- 检索身份以 `nodeId` 为前缀派生：`baselineQueryIdFor` 与 `relationshipQueryIdFor`（`packages/core/src/identification/context/service.ts:131-142`），关系请求摘要也含 `nodeId`（`:145-157`）。工作项改为「一个工程工序覆盖多节点」后，这三处派生语义必须一并确认。
- 父运行把范围透传给识别子运行的接缝：`stageIdentification`（`apps/worker/src/risk-flow/graph.ts:2113`）与 `identificationStartCommandFor`（`:750`），命令体 `IdentificationGraphStartCommandV1`（`packages/core/src/identification/graph/ports.ts:225-243`）**无范围字段**。
- 工作流启动载荷 `StartWorkflowPayloadV1Schema`（`ports/index.ts:2196-2270`）：`identify-and-assess` 分支有 `spatialScopeRefs`(min1) 与 `sourceVersionRefs`(min1) 却**没有工序字段**（`:2209-2218`）；`assess` 必填 `spatialScopeRef`（`:2227`）；`reassess` 与 `historical-backfill` 可选（`:2241`、`:2254`）。
- 并行与闸门：数据层已允许同工程多运行并存——`risk_candidate_generation_executions` 主键 `(project_id, execution_id)` 无工程级唯一约束（迁移 `000067:9-17`），`agent_tasks` 无「同工程活跃任务」唯一约束（`000005:10`），`workflow_run_events` 的工程级 advisory lock 只用于事件定序（`000057:50-51`）。worker 领取用租约加 `FOR UPDATE SKIP LOCKED`（`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:3546-3547`）。**不存在「同单元在途拒绝再发起」的任何实现**；`executionBatchId` 只参与入口身份摘要，不是并发闸门。

### 6. 风险记录与识别工作项的工序锚点

- `StandardizedRiskRecordSchema`（`packages/contracts/src/records/index.ts:44-48`）只有 `processNodeId` 一个工序字段，是七字段 SSOT 之一。写入时取候选的泛化 `nodeId`（`packages/core/src/identification/candidate-finalization/service.ts:4875`）。
- 落库只有 JSONB 路径，没有独立列：表 `business.standardized_risk_records` 的 `payload`（迁移 `000042_risk_candidate_finalization.ts:251`）。三处 SQL 直接吃 `payload->'record'->>'processNodeId'`——目录按工序过滤（`postgres-risk-identification-read.ts:1714-1719`）、仪表盘按工序分组（`:2019-2026`、`:2039`）、全文检索（`:2156-2166`、`:2187`）。
- 工序名投影 `#catalogProcessNodeNames`（`:1083-1168`）按运行冻结的工作计划反查发布正文；查不到时抛 `ProcessNodeNameReadFailure`（`:1060-1069`），目录侧走 `undefined` 分支（`:1773`），即**静默留空**。票据 21 要求「冻结版本里也查不到时显示节点 id 并标注未登记」，与此现状相反。
- `processNodeId`／`processNodeName` 出现在四处公开读契约：记录目录（`ports/index.ts:5197-5201`）、工作项覆盖（`:5118-5124`）、追溯（`:3383-3389`）、查询过滤（`:5293-5301`）。新增工程侧工序字段会牵动这四处与上面三处 SQL。
- 记录本体不含空间字段；空间在 `000054_risk_record_assessment_scope.ts:13` 的 `spatial_scope_refs` 列，以及待评目录项 `PendingRiskItemV1Schema.spatialScopeRefs`（`ports/index.ts:5544-5552`）与外部事件项（`:5437-5442`）。
- 追溯读取器 `PostgresRiskRecordTraceReader`（`packages/adapters/src/identification/candidate-finalization/postgres-risk-record-trace-reader.ts:86`，行字段 `:52-59`，有界上限 `:27-29` 为 100 条／256 段／64 机理）。「资料段 → 工序 → 机理 → 记录」四段在一行内闭合：`source_segment_ids` 加 `payload->'record'->>'processNodeId'` 加 `mechanism_entry_ids` 加 `risk_record_id`（`000042:253-256`）。前端链构造唯一入口 `apps/web/src/pages/traceChain.tsx:19-23`。
- 候选与合并：候选带 `nodeId`（`packages/core/src/identification/candidate-finalization/schema.ts:546`），合并组成员带 `nodeIds`（`:564`），工序一致性判定 `mergeNodeConsistency` 是离散相等或 `relatedNodeIds` 白名单（`service.ts:872-884`、`schema.ts:485-486`）。仓库里的相似度只有候选向量余弦与证据集合 Jaccard（`service.ts:840-866`），**不比较名称**。
- 质量评估以 `processNodeId` 对齐样本（`packages/core/src/quality/schema.ts:175`、`evaluate.ts:36`／`:116`），评估输入事实把它作为可引用字段暴露（`packages/adapters/src/identification/read/postgres-standardized-risk-input-facts-reader.ts:353-358`）。

### 7. 资料段落：范围来自整份复制，识别不按段级范围过滤

- `business.source_segments`（迁移 `000008_engineering_context_source_registry.ts:424-470`）：`spatial_scope_refs` 为 **jsonb NOT NULL**，CHECK 要求数组且长度大于 0（`:433`、`:466-469`）；`kind IN ('chapter','table','monitoring-window')`（`:432`、`:462-465`）。段落主键 `makeSourceSegmentId(sourceId, chapterId, segmentId)`（`packages/core/src/engineering-data/context-source/schema.ts:588-595`），唯一约束已被 `000069_material_parse_identity.ts:67-68` 换成 `(source_segment_set_id, chapter_id, segment_id)`。
- 唯一写点 `postgres-engineering-context-source-registry.ts:3517-3536`；取值来自文档转换：每段直接取 `parsed.spatialScopeRefs`（`packages/core/src/engineering-data/document-conversion/service.ts:424-427`），而它由 `bindParsedDocumentBody` 从资料版本整体复制（同文件 `:48-71`）。**同一份资料的所有段落拿到与资料版本完全相同的范围集合。**
- core 侧逐段校验 `scopeIsCovered(segment.spatialScopeRefs, sourceVersion.spatialScopeRefs)`，越界即抛错（`context-source/service.ts:333-335`）；契约 `SourceSegmentV1Schema`（`schema.ts:330-352`）用 `uniqueReferences(..., min 1)`（`:117-121`）。DB 与契约双侧都**无法表达「未绑定」**。
- 生产代码没有 `UPDATE business.source_segments`（唯一 UPDATE 在测试 `packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts:3194`、`:3207`），段落行事实上只追加。
- 段落范围里存的是**授权侧**空间身份：登记时与 `command.authorization.spatialScopeRefs` 比对（`context-source/service.ts:614-625`），而授权上下文的范围读自授权侧表（`packages/adapters/src/auth/postgres-local-identity-access.ts:763-775`）。
- **识别不按段级范围选段**。工作项只引用段集合（`packages/core/src/identification/graph/schema.ts:89-98`），`buildIdentificationWorkPlan`（`service.ts:270-326`）让所有工作项共享同一组 `spatialScopeRefs`／`sourceVersionRefs`／`sourceSegmentSetRefs`，只有 `frozenQueryText` 按节点不同。段集合读取 `#readSourceSegments`（`postgres-engineering-context-source-registry.ts:2138-2172`）里的范围判断是**授权校验**（`:2153-2155`），不是按范围选段。检索层的空间过滤只作用于知识采用与标准适用性（`packages/core/src/retrieval/service.ts:672-690`），不涉及资料段落；检索回路按 `sourceSegmentIds` 精确取段（`packages/core/src/engineering-data/cleaning/schema.ts:191-198`、`:210-217`）。
- 段集合引用的 `versionId` 恒为 `"1"`（`context-source/service.ts:337-340`），**不含段级范围的内容摘要**。因此逐段范围的重放一致性不能由现有快照保证；若将来以 UPDATE 改绑，已冻结快照会读到改绑后的范围。
- 清洗阶段的 Agent 形态：`data-cleaning` 是内嵌触发、按确定性收口**自动生效**（`packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts:782-783`；`ReviewTypeV1Schema` 七类里没有 data-cleaning，`packages/contracts/src/ports/index.ts:413-421`）。候选契约 `DataCleaningCandidateV1Schema`（`cleaning/schema.ts:180-186`）只有 `observations` 与 `exclusions`，**没有任何绑定字段**；正式结果 `DataCleaningResultV1Schema`（`:540-575`）另有 `documentConversionRefs.length === sourceSegmentSetRefs.length` 的 superRefine（`:567-574`）。
- 「待归类」容器不存在：`待归类`／`未归类`／`unclassified`／`pendingClassification`／`outOfScope` 在全仓无任何业务机制命中。

### 8. 监测、预警与处置任务：只有空间，没有工序

- 监测：序列修订与批次各持一个单值 `spatial_scope_ref`（`000011_monitoring_batches_snapshots_features.ts:48`、`:136`）；样本、快照、快照成员、网格点、特征、交付**都没有空间列**，归属只能经序列或批次推导。`pointId` 只是导入期字段（`packages/contracts/src/engineering-workspace/monitoring-workspace.ts:242`、`:222`），写路径的列清单里没有 `point_id`（`postgres-monitoring-store.ts:2306-2334`），**测点不落库**。
- 评估取值的匹配键是 `monitoringIndicator` 加 `parameterCode`（`packages/core/src/risk-assessment/engine/engine.ts:366-378`），既不是空间也不是工序；取值记录的 `source.origin` 只存 `monitoringSnapshotRef`、`monitoringSeriesRef`、真实 `sampledAt` 与可选 `sampleVersionRef`（`:745-770`）。评估读快照时按**准备快照冻结的空间**做授权复验（`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts:1903-1975`，`:1925-1932`）。观测时效在快照冻结期判定并固化（`postgres-monitoring-store.ts:3660-3705`）。
- 预警记录契约本身不含空间也不含工序（`packages/contracts/src/records/index.ts:343-353`），空间落在表列 `spatial_scope_entity_id` 与 `spatial_scope_version_id`（`000044_warning_tasks_and_in_app_notification.ts:99-100`），由准备快照派生（`packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts:894`、`:915`、`:1626-1627`）。
- 处置任务：`warning_response_tasks.spatial_scope_entity_id`（`000044:185`）与 `warning_response_task_versions.spatial_scope_ref` NOT NULL（`:215`）；归集查重按「工程 + 风险输入 kind + 风险输入实体 id + 空间实体 id + status='open'」（`postgres-warning-lifecycle-adapter.ts:1711-1714`），契约 `WarningAggregationKeyV1Schema`（`packages/core/src/warning/schema.ts:319-326`）。规格写明归集键含「处置空间范围的稳定实体标识」（`openspec/specs/domain/warning-tasks-and-in-app-notification/spec.md:52`）。**给任务加工序会直接改变任务身份与去重语义。**
- 处置、预测、执行、反馈、偏差五张表同样带空间两列（`000046_execution_forecast_feedback_deviation.ts:150-151`、`:241-242`、`:332-333`、`:417-418`、`:516-517`），是否同样按单元收窄未核查。
- 读面：监测目录**没有任何范围参数**（`ports/index.ts:4155-4163`）；预警目录与任务目录已有可选 `spatialScopeRef`（`:6231-6246`），但前端三个列表页都不传（`apps/web/src/pages/WarningCenterPage.tsx:38-48`、`ResponseTasksPage.tsx:46-55`、`ResponseRiskMainlineSection.tsx:107-123`）。服务端在未指定空间时按授权全集返回（`postgres-warning-lifecycle-adapter.ts:3411-3428`），监测目录可见性按授权后代闭包（`postgres-engineering-data-catalog-adapter.ts:956-975`、`:977-1002`）。
- 存量先例：`000054_risk_record_assessment_scope.ts` 加三列可空，CHECK 表达「要么三列全空、要么都是非空数组」，读侧对缺登记事实的记录按 blocked 关闭而不是当作空范围（`000054:7-11`、`:17-21`、`:25-37`；读侧 `postgres-risk-identification-read.ts:1628-1636`、`:1653-1670`「绝不用空集合冒充无范围」，`postgres-standardized-risk-input-facts-reader.ts:291-311`）。但该先例只能表达「没有登记事实」，**表达不了「登记了空间、工序未知」**。监测与预警相关表的空间列全部 NOT NULL，目前没有「未登记」态。

### 9. 评估准备快照：单值空间是全链路最窄瓶颈

- 命令载荷 `AssessmentPreparationCommandPayloadV1Schema`（`ports/index.ts:1340-1352`）的 `spatialScopeRef` 是**单值**（`:1343`）；快照契约 `AssessmentPreparationSnapshotV1Schema`（`packages/contracts/src/workflows/index.ts:212-230`）同样单值且**无工序字段**（`:215`）；表列 `business.assessment_preparation_snapshots.spatial_scope_ref jsonb NOT NULL`（`000032_deterministic_risk_assessment.ts:86`，CHECK `:131`）。
- 输入快照表没有空间列（`000032:140-199`），只引用准备快照并冻结一批策略版本引用。写入点 `postgres-engineering-context-source-registry.ts:4399-4429`；重放读按 `declared.spatialScopeRef` 复验授权并回传（`postgres-risk-assessment-engine.ts:1275-1330`，`:1297-1301`、`:1307`、`:1316`）。
- 启动载荷里 `identify-and-assess` 已是「空间数组 + 每空间一项上下文」（`ports/index.ts:2214`、`:2219`），但每个上下文内部仍是单空间单工序。前端提交处 `apps/web/src/pages/AssessmentStartSection.tsx:1479`。
- 结论：下游一切空间相关事实（预警、处置任务）都从准备快照这一个值派生，单元引用必须先在这里落地，否则下游无处携带工序。

### 10. 绑定先例、Agent 能力与术语约束

- 既有「空间 × 工序」绑定表达是 `ProjectRuleScopeV1Schema`（`packages/contracts/src/project-rules/index.ts:153-159`）：`scopeId` + `processNodeIds`(1–512) + `spatialScopeRefs`(1–128) + `purposes`，**没有名称、没有置信度、没有判断依据字段**。服务端在创建时复验节点确实存在于所选精确发布（`scripts/deployment/composition/project-rules.mjs:1471-1479`，不满足即 `process-node-unavailable`），引用冻结进 manifest（`contracts/project-rules/index.ts:971-976`），发布时展开成 `business.project_rule_input_ranges`（`000070_project_rule_compilation.ts:86-97`）——该表**没有 `process_node_id` 列**，工序只存在于文档 JSON 内。运行期 `scopeCoversContext` 用 `scope.processNodeIds.includes(context.subject.nodeId)`（`packages/core/src/project-rules/service.ts:629-639`）。
- 「映射待人工确认」的现成载体是 `business.material_source_aliases` 的两态模型（`000069_material_parse_identity.ts:36-48`，`resolved`／`needs-source-review` 加 `reason_code`，新版本写新行保留历史）；「人工决定前不可生效」的状态机先例是 `knowledge_review_links`（`000007_governed_definition_lifecycle.ts:131-206`、`:256`）。仓库里**没有**「两对象映射 + 显式撤销 + 版本序列」的完整先例。
- 名称相似度能力不存在：仓库里唯一的相似度是候选向量余弦与证据集合 Jaccard（`packages/core/src/identification/candidate-finalization/service.ts:840-866`），不比较名称；检索管线只索引三类证据库成员（`packages/core/src/retrieval/schema.ts:42-49`），复用需新增成员来源并过质量门；embedding 网关 `#embed`（`packages/adapters/src/model/network-api-model-gateway.ts:508-560`）技术通用，但直接调用会绕过「只在受治理发布集合内召回」的封闭边界。术语表 `CONTEXT.md:264-266` 的 `_Avoid_` 明确禁止把图谱相似度当作工序关联依据。**置信度只能来自 Agent 语义判断加依据。**
- Agent 任务类型是九类封闭枚举（`ports/index.ts:378-388`），运行时强制工具必须同时出现在定义与 `allowedToolRefs`（`packages/core/src/agent-runtime/schema.ts:378-388`、`runtime.ts:942-960`）。Agent 目前没有工具能读工序模型正文，只有 `knowledge-authoring` 在编制目标本身是工序模型时可读。
- 需修订的规格条文：ID-R2「工序模型必须只读呈现且不提供工序维护入口」（`openspec/specs/web/identification-and-review-ui/spec.md:324-335`）；工序模型治理只读（`openspec/specs/web/engineering-and-knowledge-ui/spec.md:171-175`、`:122-133`）；范围条「本次工序」取自工序模型发布正文且不得推断（`openspec/specs/platform/web-shell-interaction-primitives/spec.md:503-514`）；规则编制冻结精确工序模型发布、历史读取不得回查当前模型（`openspec/specs/knowledge/project-rule-compilation/spec.md:336-355`）；PR-R16 选择 Schema 边界（同文件 `:279`）与 PR-R06 按范围发布（`:123-141`）；识别工作项固定工序节点（`openspec/specs/identification/graph/spec.md:10`）；合同内核「不制造独立测点实体」（`openspec/specs/domain/contract-kernel/spec.md:297`）。
- 术语表缺「评估单元」「泛化工序」「具体工序」三个词条；`CONTEXT.md:223-225` 的工序模型定义、`:187-189` 的「规则可用范围」、`:30` 的工程定义都需要消歧。

### 11. 现状流程

```mermaid
flowchart TD
  A["管理员在 /scope 页修订空间<br/>engineering-workspace.revise (kind=spatial)"] --> B["business.engineering_spatial_segments<br/>+ revisions（业务侧，只挡自父）"]
  C["工程开通 open-project"] --> D["business.access_spatial_scopes<br/>+ revisions（授权侧，有祖先环校验）"]
  B -. "无外键、versionId 语义不同<br/>跨侧覆盖判定无桥接" .- D
  E["资料版本 spatial_scope_refs（授权侧身份）"] --> F["文档转换逐段复制<br/>source_segments.spatial_scope_refs NOT NULL"]
  G["data-cleaning 内嵌 Agent<br/>候选只有 observations / exclusions"] --> H["确定性收口自动生效<br/>data_cleaning_results"]
  H --> I["complete-identification-preparation<br/>识别准备快照（段集合数=资料版本数）"]
  I --> J["I1 冻结识别输入快照<br/>entityId 含 preparationSnapshotRef"]
  J --> K["I2 buildIdentificationWorkPlan<br/>覆盖全量工序节点"]
  K --> L["工作项身份 (projectId, workPlanRef, nodeId)<br/>不含范围；共享同一组段集合"]
  L --> M["检索按 sourceSegmentIds 精确取段<br/>冻结查询文本以 nodeId 为前缀"]
  M --> N["候选 nodeId → 合并组 nodeIds<br/>离散相等或 relatedNodeIds 白名单"]
  N --> O["standardized_risk_records<br/>payload.record.processNodeId（JSONB 路径）"]
  O --> P["评估准备快照<br/>单值 spatial_scope_ref NOT NULL"]
  P --> Q["预警记录空间两列（派生）"]
  Q --> R["处置任务归集键<br/>工程+风险输入身份+空间实体 id"]
  S["监测序列 / 批次<br/>单值 spatial_scope_ref；测点不落库"] --> T["评估取值匹配键<br/>monitoringIndicator + parameterCode"]
  T --> P
  U["范围条：空间取工程上下文读<br/>工序取已发布 process-model 正文"] -. "只改地址栏，不写服务端" .- B
```

已核实的关系：空间两套树及其写入点、段落范围的整份复制、准备快照的段集合等长约束、计划与工作项身份派生、风险记录的 JSONB 工序路径、预警与任务空间由准备快照派生、监测取值匹配键不含范围。未核实环节：跨侧空间覆盖判定、检索知识索引内部是否含段落级空间维度、处置下游五张表的收窄口径。

## 能力缺口与证据

| 缺口 | 证据位置 | 本 change 是否依赖 | 承接位置 |
|---|---|---|---|
| 工程侧工序实体（表、契约、录入与维护命令）不存在 | 关键词全仓零命中；`apps/web/src/pages/scope/ScopeUnitsPage.tsx:19-25` 明示不交付 | 是 | 本 change 新增 |
| 工序↔泛化工序绑定实体不存在；仓库无「映射 + 撤销 + 版本序列」完整先例 | `packages/contracts/src/project-rules/index.ts:153-159` 只有范围四元组；`000069:36-48` 只有两态映射 | 是 | 本 change 新增 |
| 段落↔单元绑定实体与「按单元取绑定段落」读路径不存在；「未绑定」在 DB 与契约双侧无法表达 | `000008:433`、`:466-469`；`context-source/schema.ts:117-121` | 是 | 本 change 新增 |
| 监测序列↔单元绑定不存在；监测目录无范围参数 | `000011:29-71`；`ports/index.ts:4155-4163` | 是 | 本 change 新增 |
| 准备快照无工序字段，下游空间事实全部由单值空间派生 | `ports/index.ts:1343`；`workflows/index.ts:215`；`000032:86` | 是 | 本 change 改写 |
| 处置任务归集键不含工序，同一风险在同一空间的不同工序会被归集成一条任务 | `postgres-warning-lifecycle-adapter.ts:1711-1714`；`core/src/warning/schema.ts:319-326` | 是 | 本 change 改写 |
| 识别计划身份不含范围、工作项身份键不含范围，多单元并行会撞身份 | `core/src/identification/graph/service.ts:143-173` | 是 | 本 change 改写 |
| 「同单元在途拒绝再发起」与「同单元单一有效批次」无实现 | `executionBatchId` 只进入口身份摘要（`core/src/workflow/service.ts:768-810`）；`inFlight`／`activeBatch` 无业务语义 | 是 | 本 change 新增 |
| 只读预检命令不存在 | 启动载荷只有 `identify-and-assess`（`ports/index.ts:2209-2218`） | 是 | 契约与路由由 `03` 定，语义与实现由本 change 提供 |
| 风险记录无法带工程侧工序；工序名查不到时静默留空 | `records/index.ts:44-48`；`postgres-risk-identification-read.ts:1060-1069`、`:1773` | 是 | 本 change 改写 |
| 越界产出的「待归类」状态与归位规则不存在 | 关键词全仓零命中 | 是 | 本 change 新增 |
| Agent 无绑定候选的增量契约；九类任务类型封闭 | `ports/index.ts:378-388`；`cleaning/schema.ts:180-186` | 是 | 本 change 新增任务类型或增量契约 |
| 跨侧空间覆盖判定无桥接代码 | `context-source/service.ts:268-279`；`authorization.ts:197-224` | 是 | 本 change 必须在 design 定死 |
| 术语表缺三个词条 | `CONTEXT.md` | 是 | 本 change 补齐 |
| 处置、预测、执行、反馈、偏差五张表是否按单元收窄未核查 | `000046:150-151` 等五处 | 待定 | 实施前补查，必要时纳入本 change |

## 影响方案的未知项与实验

1. **跨侧空间覆盖判定**。业务侧与授权侧无外键、`versionId` 语义不同，`scopeIsCovered` 只做精确 id 加版本比较。段落绑定若存业务侧空间引用，而 `source_segments.spatial_scope_refs` 存授权侧身份，「某段是否落在某单元内」需要一条明确判定。判据：单元过滤与绑定采纳都不得因跨侧比较失效而放行或误拒。本轮为静态阅读，未找到桥接代码，也未做实验。
2. **绑定候选的 Agent 落点**。三类绑定候选是新增任务类型，还是扩展 `data-cleaning` 的增量契约？新增任务类型要动九类封闭枚举与工具白名单；扩展清洗增量会让「自动生效」的收口与「需人工采纳」的绑定混在一条任务里。判据：绑定不得随清洗结果自动生效。
3. **「登记了空间、工序未知」的表达**。`000054` 的可空三态只能表达「没有登记事实」。存量监测与预警行已有空间、缺工序，是否需要与「完全未绑定」区分，仓库内无先例。
4. **逐段范围的重放一致性**。段集合引用 `versionId` 恒为 `"1"` 且不含段级内容摘要。若绑定变更采用 UPDATE 改写段落行，已冻结快照会读到新范围；若采用追加式（新绑定行、新段落版本），旧快照仍指向旧集合。当前代码没有任何机制强制二选一。
5. **在途与批次的落点**。「同单元在途拒绝」与「旧批次作废且下游标依据已作废」需要一个新的登记事实，`executionBatchId` 不足以承载。
6. **`worksite_location` 必填**（1–500 字符）与「空间以自由文本定义为主」的兼容性未确认；业务侧空间修订缺少祖先环校验，嵌套划分后可能出现环。
7. **证据边界**：本轮全部结论来自静态代码与迁移源码，未连库、未运行测试、未做实机渲染取证；`demo/` 与 `apps/desktop` 副本未纳入。

## 结论与承接

已经足够作出的选择：单元不建实体、不设自己的版本；空间沿用业务侧 `business.engineering_spatial_segments`；工程侧工序新建实体（表 + 契约 + 录入维护命令），工序种类词表由系统级授予者扩充；工序↔泛化工序、段落↔单元、监测序列↔单元三类绑定各自是独立多对多实体，自带版本与审计，采纳与撤销都写审计；评估准备快照改为单元引用且仍是单值；处置任务归集键改为「工程 + 风险输入身份 + 单元」，存量加可空单元列、留空即未绑定、读侧区分未绑定与已绑定；识别工作项身份改为「一个工程工序一个工作项、内部覆盖多节点」，节点级检索身份与合并规则保留；风险记录同时带工程侧工序引用与泛化工序节点；规则可用范围维持现状，绑定只决定识别取哪些机理。

真正阻塞的两项，必须在设计阶段定死，不能留到实施：跨侧空间覆盖判定口径（决定单元过滤与段落绑定能否成立），以及绑定候选的 Agent 落点（新增任务类型还是扩展清洗增量）。

剩余验证由后续工作承接：迁移与存量回填、读侧按单元过滤的接线由本 change 的实施承接；处置下游五张表的收窄口径在实施前补查；实机验收与广白案例包取数由 `07-accept-with-guangbai-case-package` 承接；单元参数与六项新增命令的契约形状与路由由 `03-reshape-command-and-read-surfaces` 承接，本 change 只提供端口装配与处理逻辑。