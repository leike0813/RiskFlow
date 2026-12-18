# 调查依据

## 当前事实与复用选择

### 1. 基线与公共契约来源

- **仓库基线**：`D:\Workspace\Code\JavaScript\RiskFlow` 固定 base commit `71707c9c518ad0cdee3b14f13470bf5e1100fe96`，工作树干净（静态代码核对，无本地改动）。
- **前序公共契约依赖**：直接依赖 `openspec/changes/ui-01-design-shell-and-overview/design.md` 定死的跨阶段公共契约 `D-01`～`D-12`：
  - `D-01`：`apps/web/src/theme/tokens.css` 语义令牌（`--text-3`、`--surface-muted`、`--blue-soft`/`--blue-border`、`--warn-amber-*`、`--error-border`、风险四级正序 `--risk-{1..4}-{solid|text|soft|border}`、`--control-height: 32px`）。
  - `D-02` / `D-03`：单一左侧分组导航（S2/S3 归属「日常主线」，S6 保持 `navigation: null` 由 `activeNavEntryV1` 归属 S3），17 页唯一规范地址表 `apps/web/src/app/pageAddressTable.ts` 不变，页面内禁止自建工程/评估单元/本次工序选择器。
  - `D-04` / `D-05`：共享基础组件（`Card`、`KpiCard`、`DataTable`、`RiskBadge`、`StatusTag` 含 `warn` 态、`SectionTabs`、`TechnicalDetails`、`PageStateView`、`ConfirmButton` + `CommandConfirmationDialog`、`Icon`）为唯一呈现与确认通道。
- **路由现状核实**（证据：`apps/web/src/app/pageAddressTable.ts:39-94, 145-156`）：
  - `S2`：`/projects/documents`（`DocumentListPage.tsx`），子路由 `/:documentId`（`DocumentWorkspace.tsx`）、`/monitoring/:seriesId`（`MonitoringDetailPage.tsx`）、`/ingestion/:taskId`（`AgentTaskDetailPage.tsx`）。
  - `S3`：`/identification`（`IdentificationRunsPage.tsx`），子路由 `/runs/:runId`（`IdentificationRunPage.tsx`）、`/retrieval-result`（`RetrievalResultPage.tsx`）。
  - `S6`：`/identification/records/:recordId`（`RiskDetailPage.tsx`），同时复用承接 `F5` `/trace/:recordId`（`RiskDetailPage.tsx:274-277`）。

### 2. S2 / S3 / S6 现有生产代码与可复用符号（静态阅读核实）

| 业务域 | 现有文件 | 已核实核心符号 | 复用策略与边界 |
| --- | --- | --- | --- |
| S2 入口与资料工作区 | `apps/web/src/pages/DocumentListPage.tsx`, `DocumentWorkspace.tsx`, `DocumentOriginalView.tsx`, `SourceDocumentContent.tsx`, `documents/DocumentLibraryPane.tsx`, `documents/DocumentReaderPane.tsx`, `project/SourceProcessingActions.tsx`, `project/IngestionPage.tsx` | `DocumentListPage`, `DocumentWorkspace`, `readerPagesReducer`, `prepareNewImport`, `prepareRecoveryImport`, `documentWorkspaceParams`, `DocumentOriginalView`, `SourceDocumentContent`, `DocumentLibraryPane`, `DocumentReaderPane`, `SourceProcessingActions`, `cleaningTaskActionStateV1`, `IngestionPage` | 原位重构视觉与布局，完整复用游标分页、精确版本直达、原件默认渲染、并排对照、多选联合清洗及待确认任务恢复逻辑；只读消费 `EngineeringContextView.spatialScopes[].processes[].missingMaterials` |
| S2 监测目录、导入与绑定 | `apps/web/src/pages/MonitoringDetailPage.tsx`, `MonitoringImport.tsx`, `SourceIngestionReview.tsx`, `scope/ScopeBindings.tsx`, `charts/TrendLine.tsx` | `MonitoringDetailPage`, `parseMonitoringPolicyDraft`, `MonitoringImport`, `buildMonitoringImportRequest`, `buildMonitoringPreparedImportRequest`, `copyMonitoringGroupDefaults`, `buildMonitoringDeliveryPlan`, `submitSingleObservation`, `MonitoringDeliveryReceiptView`, `SourceIngestionReview`, `sourceColumnViews`, `buildSourceIngestionReview`, `excludeSourceIngestionTable`, `ScopeBindings`, `unitBindingConfirmationContentV1` | 复用既有监测目录/精确详情/快照读取/手工补录更正/多测点共享设置/整理方案恢复；监测页默认单序列趋势 + 可选手动并排对比两条真实已读序列；管理员单元绑定页签直接复用 `ScopeBindings`（仅 `bind-segment` / `bind-monitoring-series` 相关视角与原权控） |
| S3 风险识别与实时监控 | `apps/web/src/pages/IdentificationRunsPage.tsx`, `IdentificationRunPage.tsx`, `RetrievalResultPage.tsx`, `RuleFactsReview.tsx`, `identification/ScopedIdentificationPage.tsx`, `identification/UnitIdentificationControls.tsx`, `identification/IdentificationCandidateCorrection.tsx`, `identification/ManualChecks.tsx`, `identificationShared.tsx`, `components/StageBar.tsx`, `api/sse.ts` | `IdentificationRunsPage`, `IdentificationRunPage`, `RetrievalResultPage`, `RuleFactsReview`, `ScopedIdentificationPage`, `scopedRecordQueryV1`, `historyBatchItemsV1`, `UnitIdentificationControls`, `identificationUnitOptions`, `IdentificationCandidateCorrection`, `ManualChecks`, `STAGE_LABEL`, `RUN_STATUS_LABEL`, `RunStatusTag`, `TERMINAL_RUN_STATUSES`, `StageBar`, `StageItem`, `createRunSubscription`, `decodeSseDomainEvent` | 升级 `StageBar.tsx` 为支持点击检查器的受控 I0–I9 阶段网格（保持向后兼容）；`IdentificationRunPage.tsx` 复用单在途有界刷新与等待对象分支，新增惰性 `readRetrievalResult` 融合排序对比条；`UnitIdentificationControls` 升级为预检卡片阵列但保持逐单元命令语义；候选修正不绕过 F1 审批 |
| S6 风险详情、追溯与图谱 | `apps/web/src/pages/RiskDetailPage.tsx`, `RiskRecordActivities.tsx`, `RiskTraceSection.tsx`, `traceChain.tsx`, `AssociationGraphPage.tsx`, `charts/GraphView.tsx`, `components/RiskDetailDrawer.tsx`, `components/EvidenceDrawer.tsx` | `RiskDetailPage`, `RiskRecordActivities`, `RiskTraceSection`, `buildTraceChainNodes`, `TraceChainView`, `useRiskTraceChain`, `GraphSection`, `SubjectSelector`, `GraphView`, `GRAPH_CATEGORY_STYLES`, `RiskIdentificationBody`, `RiskDetailDrawer`, `useEvidence`, `useEvidenceAccess`, `EvidenceDrawerShell`, `EvidenceAccessBody` | 重构 S6 顶部结论头、三段因果链与独立下游读区呈现；严禁在识别正文混入评估等级/P/C/处置正文；`EvidenceDrawer` 严禁读取或呈现段正文原文；`GraphSection` 保持可证明投影边与失败闭合 |

- **既有可复用测试资产**（静态目录核实）：
  - S2：`apps/web/test/document-workspace.test.tsx`、`source-document-content.test.tsx`、`source-ingestion.test.tsx`、`engineering-bindings.test.tsx`
  - S3/S6：`apps/web/test/identification-scope.test.tsx`、`sse.test.ts`、`trace-inspector.test.tsx`、`ssr-shells.test.tsx`、`view-mode.test.tsx`、`focus.test.ts`、`business-routes.test.ts`

### 3. 现状数据流与依赖关系（已核实代码事实）

```mermaid
flowchart LR
  subgraph Shell["全局壳层 (ui-01 D-02/D-03)"]
    Ctx["WebContextV1\n(project/revision/spatial/process)"]
    Ev["EvidenceDrawer\n(evidence-access 定位/脱敏两态)"]
  end

  subgraph S2["S2 资料与监测 (/projects/documents)"]
    Doc["DocumentWorkspace\nLibrary + Reader + OriginalView"]
    Clean["SourceProcessingActions\n单份/联合清洗正式任务"]
    Ing["SourceIngestionReview + MonitoringImport\n整理方案 + 同类测点批量设置"]
    Mon["MonitoringDetailPage\n序列目录 + 精确详情 + 快照/批次"]
    Bind["ScopeBindings\n管理员段/监测绑定"]
  end

  subgraph S3["S3 风险识别 (/identification)"]
    Pre["UnitIdentificationControls\n逐单元 preflightUnit / startUnitIdentification"]
    Run["IdentificationRunPage + StageBar\nI0-I9 + Waiting + ManualChecks + CandidateCorrection"]
    Ret["RetrievalResultPage\nreadRetrievalResult 混合检索/关系上下文"]
    ScopeId["ScopedIdentificationPage\n批次列表 + 范围清单 + RiskDetailDrawer"]
  end

  subgraph S6["S6 风险记录详情 (/identification/records/:recordId)"]
    Body["RiskIdentificationBody\n七字段 + 信封 + 置信度"]
    Down["独立下游读区\nAssessments / Warnings / Tasks / Activities"]
    Trace["RiskTraceSection + traceChain\n固定八段链"]
    Graph["GraphSection + GraphView\nassociation-graph 投影边"]
  end

  Ctx --> S2 & S3 & S6
  Doc --> Clean
  Doc --> Ing --> Mon
  Pre --> Run
  Run --> Ret
  Run -. "F1 approvalSubmissionRefs" .-> F1["F1 决定队列 (review-audit.decide-review)"]
  ScopeId --> Body
  Body --> Down & Trace & Graph
  Doc & Mon & Ret & Body & Trace --> Ev
```

*来源：静态核对 `apps/web/src/app/pageAddressTable.ts`、`apps/web/src/pages/{DocumentListPage,DocumentWorkspace,MonitoringDetailPage,MonitoringImport,SourceIngestionReview,IdentificationRunsPage,IdentificationRunPage,RetrievalResultPage,RiskDetailPage,RiskTraceSection,AssociationGraphPage}.tsx`、`apps/web/src/components/{RiskDetailDrawer,EvidenceDrawer,StageBar}.tsx`。所有连线均为当前仓库已实现接口，无未知后端环节。*

### 4. 原型文件参考锚点（防漂移核查）

原型目录：`C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\`

| 原型文件与行号 | 对应生产模块 | 采纳的视觉/交互结构 | 必须剥离或改写的部分 |
| --- | --- | --- | --- |
| `styles.css:2873-3126` | S2 资料与监测样式 | `.rf-stepper--4`、`.rf-doc-dir-row`、`.rf-batch-bar`、`.rf-bulk-bar`、`.rf-bulk-table-wrap`（右侧 `.rf-sticky-col` 固定状态列）、`.rf-sheet-card`、`.rf-chart-box` | 颜色统一映射 `ui-01` `D-01` 语义令牌，禁止硬编码 `#fffbeb`/`#fbfdff` 等散落背景导致主题割裂 |
| `styles.css:3128-3532` | S3 风险识别与 S6 详情样式 | `.rf-precheck-grid`/`.rf-precheck-card`、`.rf-stage-grid`/`.rf-stage-pill`/`.rf-stage-inspector`、`.rf-rank-list`/`.rf-rank-bars`、`.rf-check-card`、`.rf-cand-card`、`.rf-causal-chain`/`.rf-causal-node`、`.rf-s6-metrics`、`.rf-topo-wrap`、`.rf-trace-grid`/`.rf-trace-step` | S6 顶栏/指标带不得放入评估等级徽标；阶段条不再显示假时间戳 `.rf-stage-time` |
| `station4.js:196-320, 927-1165, 1300-1620, 1710-1988` | S2 四分区布局、监测口径栏、测点批量设置表、绑定视角 | 顶部页内页签结构、共同清洗多选条、全工程可见/当前范围已绑定切换、批量应用栏 + 右侧固定状态列宽表 | 剔除模拟上传表单、`GB-MON-S-01`/`GB-MON-P-01` 自动双指标、S05 初报切换、DBC-09 必败演练、GB-EU-02 自动消缺、角色名硬编码 |
| `station5.js:345-780, 982-1070, 1215-1940` | S3 预检卡片、运行列表/详情、I0–I9、融合检索条、S6 正文/图谱/追溯 | 预检卡片状态区分、左侧运行列表+右侧详情分栏、I0–I9 5×2 网格与下方检查器、向量/BM25/融合三对比条、S6 三段因果链与 4×2 八段追溯网格 | 剔除单命令批量启动、模拟受限勾选框、知识等待三原因切换器、候选就地验收/假重校验加分、S6 顶部/正文评估等级与就地补证按钮、7 节点假图谱补图 |
| `data.js:1954-3072` | 原型静态演示数据 | 仅作排版字数与字段层级参考 | 严禁导入或复制任何静态样例工程、文档、测点、风险或人员数据 |

## 能力缺口与证据

| 编号 | 能力缺口 / 硬边界 | 仓库代码证据 | 本变更是否依赖 | 承接与处理方式 |
| --- | --- | --- | --- | --- |
| G-01 | 无单命令批量启动多单元识别接口（仅有单单元 `preflight-unit` 与 `start-unit`） | `packages/contracts/src/ports/index.ts:2072-2096`（`UnitPreflightCommandV1Schema`, `StartUnitCommandV1Schema`） | 否（改用逐单元确认） | 转入 `proposal.md` 范围外；S3 多选后按单元逐一预检，并对可启动单元逐单元独立确认或顺序确认提交 |
| G-02 | 监测序列无 `dualPairId` 自动配对字段，样本无单点初报/更正快照切换字段 | `apps/web/src/api/operations.ts:385-426`（`MonitoringSeriesItemView`, `MonitoringBatchView`, `MonitoringSeriesDetailView`） | 否（默认单序列真实趋势） | 转入 `proposal.md` 范围外；默认单序列趋势 + 批次/样本表，提供可选用户手动并排对比两条真实已读序列，绝不虚构配对或假曲线 |
| G-03 | 资料工作区无独立 `missingDocs` 实体与绑定自动消缺回写命令 | `packages/contracts/src/engineering-workspace/document-workspace.ts:240-433`（`SourceDocumentQueryV1Schema`, `SourceDocumentResultV1Schema`） | 否（只读消费上下文缺项） | 转入 `proposal.md` 范围外；只读消费 `EngineeringContextView.spatialScopes[].processes[].missingMaterials`（`ports/index.ts:2151-2158`）与 `UnitPreflightV1.missing`（`ports/index.ts:2114`） |
| G-04 | 识别阶段条目无 `at`/`note`、合并组无独立标题、检索命中无条目中文名 | `apps/web/src/api/operations.ts:2009-2020`（`RetrievalHitView`）；`apps/web/src/api/operations.ts:2267-2287`（`IdentificationRunStageEntryView`, `IdentificationMergeGroupView`） | 否（按真实字段渲染与回退） | 转入 `proposal.md` 范围外；阶段检查器只展示 `stage`/`status`/`failureCode`/`retryable`；合并组按序号+状态呈现；融合检索对比条惰性调用 `readRetrievalResult` 展示真实 `denseContribution`/`bm25Contribution`/`fusionScore`，无中文名时沿 `RetrievalResultPage.tsx:120-123` 如实回退 |
| G-05 | 候选修正 Schema 无 `fieldNote` 字段；候选验收/退回命令归属 F1 `review-audit.decide-review` | `packages/contracts/src/ports/index.ts:2947-2971`（`IdentificationCandidateRevisionFieldsV1Schema`）；`apps/web/src/pages/IdentificationRunPage.tsx:528-549` | 否（严守 F1 审批边界） | 转入 `proposal.md` 范围外；S3 仅修正允许字段并展示 F1 决定队列/审批提交精确链接，绝不绕过 F1 直接入库 |
| G-06 | S6 识别正文隔离、`EvidenceDrawer` 无段正文原文通路、关联图谱仅可证明投影边 | `openspec/specs/web/identification-and-review-ui/spec.md:80, 105, 371`；`apps/web/src/components/EvidenceDrawer.tsx:154-260`；`apps/web/src/pages/AssociationGraphPage.tsx:44-155` | 硬红线（必须严格遵守） | S6 识别正文严禁混入评估等级徽标、P/C 或处置正文（下游保持独立读区）；`EvidenceDrawer` 严禁呈现段正文原文；关联图谱只展示 `association-graph` 投影返回的真实可证明边，失败闭合 |

### 原型第 4–5 站必须剔除的 10 项演示逻辑清单

1. **硬编码 `R-GB-002` 就地补证弹窗**（`station5.js:1386-1389` `data-action="open-evidence-modal"`）：生产无此命令，剔除。
2. **`DBC-09` 单点必败演练与假局部重试**（`station4.js:2147-2148, 2199, 2226`）：生产仅按 `MonitoringDeliveryReceiptView` 真实回执展示成功/失败项，剔除硬编码失败。
3. **监测 `S05` 16:05 初报 / 16:20 更正切换器与 `GB-MON-S-01`/`GB-MON-P-01` 硬编码配对**（`station4.js:45, 169, 756, 953, 1074-1104`）：无后端对应字段，剔除。
4. **绑定资料至 `GB-EU-02` 自动消缺联动**（`station4.js:2244-2258, 2750`）：无后端消缺写接口，剔除。
5. **S3 预检「模拟命中未授权受限资料」演示勾选框**（`station5.js:483-493` `data-s5-change="sim-restricted"`）：测试边界不应进入生产界面，剔除。
6. **知识等待三原因演示切换器**（`station5.js:982-1017` `data-s5-action="wait-diag"`）：生产仅据服务端真实 `waitingRef` 与 `reason` 映射提示，剔除切换器。
7. **候选修正假重校验加分（`+0.06`）与 S3 就地验收直接写入风险台账**（`station5.js:2212-2304, 2563-2576`）：违反 F1 审批权威与只读 `modelConfidence`，剔除。
8. **硬编码人名（陈工、林工）与前端角色视角切换**（`station4.js:1721`、`station5.js:944, 1065`）：生产只按服务端动作可用性呈现，剔除人名与角色视角切换。
9. **内存态 `window.RF_DATA` 静态样例与 S6 固定 7 节点补图**（`data.js:1954-3072`、`station5.js:1649-1725`）：生产严禁静态样例或伪完整图谱，剔除。
10. **候选修正虚构 `fieldNote` 输入框**（`station5.js:2259, 2568`）：`IdentificationCandidateRevisionFieldsV1Schema` 无此字段，剔除。

## 影响方案的未知项与实验

- **阻塞性未知项**：无。全部 31 个受影响生产文件的符号、Schema、测试路径与 6 项后端能力边界均已通过静态代码阅读核实，不改变公共契约、后端路由或数据库结构。
- **验证边界声明**：本调查阶段仅完成静态代码与规格核对，尚未运行 Vitest、类型检查、构建或真实浏览器验收；相关验证命令全部登记在 `implementation-plan.md` 与 `tasks.md`，在授权 apply 后实跑并记入 `delivery.md`。

## 结论与承接

- 现有 S2/S3/S6 生产代码已具备完整 HTTP 读面、受权命令与单元/范围边界，足以在不新增后端接口、不新增外部依赖的前提下完成对齐原型第 4–5 站的视觉与交互重构。
- 6 项能力缺口已全部转入 `proposal.md` 范围外清单，10 项原型演示逻辑已登记剔除，剩余代码施工与测试验证由 `design.md`、`implementation-plan.md` 与 `tasks.md` 承接。
