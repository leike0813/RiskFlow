# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph U1["前序公共基座 (ui-01-design-shell-and-overview D-01~D-12)"]
    T["tokens.css & global.css\nD-01 语义色/正序风险四级色/32px控件"]
    C["共享组件\nCard/KpiCard/DataTable/StatusTag(warn)\nSectionTabs/TechnicalDetails/ConfirmButton (D-04/D-05)"]
    SH["AppShell 单一左栏 + ScopeRibbon\nWebContextV1 唯一范围源 (D-02/D-03)"]
  end

  subgraph S2["S2 资料与监测 (/projects/documents)"]
    DL["DocumentListPage.tsx\n页内分区路由 (资料/监测/接入/绑定)"]
    DW["DocumentWorkspace.tsx\nDocumentLibraryPane + DocumentReaderPane\nDocumentOriginalView + SourceDocumentContent"]
    SP["SourceProcessingActions.tsx\n多选联合清洗条与任务恢复"]
    MON["MonitoringDetailPage.tsx\n全工程/本范围口径 + 单序列趋势 + 可选手动并排对比"]
    IMP["SourceIngestionReview.tsx + MonitoringImport.tsx\n工作表诊断 + 同类测点共享设置(固定状态列)"]
    ING["project/IngestionPage.tsx\n接入记录精确阶段"]
    BND["scope/ScopeBindings.tsx\n管理员段/监测绑定复用"]
  end

  subgraph S3["S3 风险识别 (/identification)"]
    IR["IdentificationRunsPage.tsx\n单一业务标题 + 页内分区组织"]
    UIC["UnitIdentificationControls.tsx\n按单元预检卡片阵列 + 逐单元确认启动"]
    RUN["IdentificationRunPage.tsx + StageBar.tsx(升级)\nI0-I9交互网格/检查器 + 等待分支 + 惰性融合检索条"]
    RET["RetrievalResultPage.tsx\n深链混合检索/关系上下文"]
    MC["ManualChecks.tsx + RuleFactsReview.tsx\n现场核查与规则事实续办"]
    CC["IdentificationCandidateCorrection.tsx\n仅允许字段修正 -> 跳转 F1 审批"]
    SC["ScopedIdentificationPage.tsx\n批次列表 + 范围清单 + RiskDetailDrawer"]
  end

  subgraph S6["S6 风险记录详情 (/identification/records/:recordId)"]
    RD["RiskDetailPage.tsx\n识别结论头 + 三段因果链 + 四格指标带"]
    RB["RiskDetailDrawer.tsx (RiskIdentificationBody)\n识别正文与侧滑抽屉回焦"]
    DOWN["独立下游读区\nRiskAssessments / RiskDownstream / RiskRecordActivities"]
    TR["RiskTraceSection.tsx + traceChain.tsx\n固定八段卡片网格"]
    GR["AssociationGraphPage.tsx + GraphView.tsx\n仅可证明投影边 + 失败闭合"]
    EV["EvidenceDrawer.tsx\n定位摘要/无权固定脱敏(绝无原文)"]
  end

  U1 --> S2 & S3 & S6
  DL --> DW & MON & ING & BND
  DW --> SP & IMP
  DW & MON & RET & RB & TR --> EV
  IR --> UIC & RUN & SC
  RUN --> RET & MC & CC
  CC -. "approvalSubmissionRefs" .-> F1["F1 决定队列 (review-audit.decide-review)"]
  SC --> RB --> RD
  RD --> DOWN & TR & GR
```

## 方案与接口

### 0. 对 `ui-01-design-shell-and-overview` 跨阶段公共契约的复用声明

本变更严格消费 `ui-01-design-shell-and-overview/design.md` 定死的 `D-01`～`D-12` 公共契约，不重定义任何令牌、壳层尺寸、导航分组、范围条行为或确认原语：
- 令牌来源（`ui-01` `D-01`）：`apps/web/src/theme/tokens.css` 中的 `--surface-subtle`、`--surface-muted`、`--border`、`--border-strong`、`--text-2`、`--text-3`、`--blue`、`--blue-soft`、`--blue-border`、`--success-*`、`--review-*`、`--warn-amber-*`、`--error-*`、`--risk-{1..4}-{solid|text|soft|border}`、`--control-height`。
- 壳层与地址表（`ui-01` `D-02`, `D-03`）：保持 `apps/web/src/app/pageAddressTable.ts` 中 `S2`、`/projects/documents` 及其 3 个子路由、`S3` `/identification` 及其 2 个子路由、`S6` `/identification/records/:recordId` 原状；业务页内不新增工程/评估单元/本次工序选择器。
- 共享组件与确认（`ui-01` `D-04`, `D-05`）：页内页签消费 `SectionTabs`、状态胶囊消费 `StatusTag`（含 `warn` 态）、风险色徽标消费 `RiskBadge`（仅用于允许展示评估/预警等级的独立下游读区，严禁用于 S6 识别正文）、技术细节消费 `TechnicalDetails`、所有写命令唯一经 `ConfirmButton` / `CommandConfirmationDialog` 提交。

### 1. S2 资料与监测一体化工作区设计（`D-01`, `D-02`, `D-03`, `D-04`）

- **原型锚点**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css:2873-3126`
  - `...\station4.js:196-320, 927-1165, 1300-1620, 1710-1988`
- **页内分区与路由兼容（`DocumentListPage.tsx`）**：
  - 保留 `/projects/documents` 为单一规范入口，`?tab=` 支持默认（工程资料 `DocumentWorkspace`）、`tab=monitoring`（监测目录与详情 `MonitoringDetailPage`）、`tab=ingestion`（接入任务 `IngestionPage`），并新增受权可见的 `tab=binding`（直接复用 `scope/ScopeBindings.tsx` 承接管理员资料段与监测序列绑定维护，无管理权时不渲染绑定写入口且不渲染硬编码人名）；既有子路由 `/:documentId`、`/monitoring/:seriesId`、`/ingestion/:taskId` 保持精确直达与刷新重建。
- **工程资料双栏与联合清洗条（`DocumentWorkspace.tsx`, `DocumentLibraryPane.tsx`, `DocumentReaderPane.tsx`, `DocumentOriginalView.tsx`, `SourceDocumentContent.tsx`, `SourceProcessingActions.tsx`）**：
  - 顶部放置多选联合清洗准备操作条（参照原型 `styles.css:2950-2960` `.rf-batch-bar` 与 `station4.js:270-296`），直接驱动 `SourceProcessingActions` 的真实联合清洗确认与待完成任务恢复，无新写接口。
  - 目录窗格与阅读器保持同屏双栏，支持原件 / 解析结果 / 并排对照切换；目录项保留勾选框与解析状态标签（参照原型 `styles.css:2883-2908`）。
  - 缺项只读提示：从 `useEngineering()` 读取 `EngineeringContextView.spatialScopes[].processes[].missingMaterials`（按当前选中范围或工程汇总去重），在目录上方以紧凑只读提示条展示真实登记的缺项名称，不虚构 `missingDocs` 资料实体，不做绑定自动消缺。
- **监测目录与真实单序列/手动并排对比（`MonitoringDetailPage.tsx`）**：
  - 顶部保留「全工程可见序列（含未绑定）」与「当前范围已绑定」两类真实口径切换（分别对应 `listMonitoringSeries(projectId, {})` 与 `listMonitoringSeries(projectId, { unit: currentUnit })`），明确标出未绑定序列并保持其按监测指标与参数代码可用。
  - 默认以 `TrendLine` 渲染当前选中精确序列的真实观测点趋势、批次/更正/补录表与冻结快照详情（快照与当前知识阈值显式分离）；可选提供「并排对比另一条序列」受控选择器，由用户显式挑选目录中另一条已获权真实序列，并排渲染两条各自独立的真实趋势图与单位，绝不虚构 `dualPairId` 自动配对、S05 初报切换或假曲线。
- **监测整理与同类测点批量设置（`SourceIngestionReview.tsx`, `MonitoringImport.tsx`）**：
  - 以 4 步进度条（参照原型 `styles.css:2878-2880` `.rf-stepper--4`）与工作表诊断卡片（`.rf-sheet-card`）组织 `SourceIngestionReview`（列语义编辑、排除非观测表、疑点处理、方案恢复）与 `MonitoringImport`（同类测点共享设置栏 `.rf-bulk-bar` + 测点逐行微调宽表 `.rf-bulk-table-wrap`，最右侧状态列使用 `position: sticky; right: 0` 固定可读）。
  - 入库回执仅消费真实 `MonitoringDeliveryReceiptView`，严禁内置 `DBC-09` 必败演练。

- **防漂移关键代码摘录（S2 样式结构锚点）**：
  > 来源：`...\styles.css:2950-2960, 3027-3091`
  ```css
  /* 共同清洗多选操作条 */
  .rf-batch-bar { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px 14px; padding: 10px 14px; border: 1px solid var(--blue-border); border-radius: var(--radius-md); background: var(--blue-soft); }
  /* 多测点宽表右侧状态列固定，防止横向溢出截断 */
  .rf-bulk-table-wrap { position: relative; overflow-x: auto; width: 100%; border: 1px solid var(--border); border-radius: var(--radius-sm); }
  .rf-bulk-table .rf-sticky-col { position: sticky; right: 0; z-index: 2; background: var(--card); border-left: 1px solid var(--border); white-space: nowrap; }
  ```

### 2. S3 风险识别一体化工作区设计（`D-05`, `D-06`, `D-07`, `D-08`）

- **原型锚点**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css:3133-3375`
  - `...\station5.js:345-780, 982-1070, 1215-1324`
- **关键交互时序（逐单元预检与启动 → 实时状态跟踪 → 候选修正与 F1 审批交接）**：

```mermaid
sequenceDiagram
  actor U as 获权工程成员
  participant Pre as UnitIdentificationControls
  participant API as C09 HTTP / SSE
  participant Run as IdentificationRunPage + StageBar
  participant Ret as readRetrievalResult (惰性)
  participant F1 as F1 决定队列

  U->>Pre: 勾选 1..N 个评估单元并点击「预检所选单元」
  loop 按所选单元逐个预检
    Pre->>API: preflightUnit(unit, projectRevisionRef)
    API-->>Pre: UnitPreflightV1 (canStart/missing/sources/readableSegmentCount/unboundSegmentCount)
  end
  Pre-->>U: 卡片阵列呈现各单元可启动性、缺项与段落数（缺项不阻塞其他单元）
  U->>Pre: 对可启动单元点击独立确认启动（或按序逐个确认）
  Pre->>API: ConfirmButton -> startUnitIdentification(单单元冻结载荷)
  API-->>Pre: 返回 workflowRunRef，进入运行跟踪
  Run->>API: 无版本直读最新状态 + SSE/单在途有界刷新（历史版本不轮询）
  API-->>Run: IdentificationRunDetailView (stageEntries/waitingRef/workItemCoverage/mergeGroups)
  U->>Run: 点击 StageBar 任一 I0-I9 阶段
  Run-->>U: 检查器仅展示真实 stage/status/failureCode/retryable
  opt 展开已登记检索结果引用
    U->>Run: 展开融合检索依据对比
    Run->>Ret: readRetrievalResult(projectId, knowledgeQueryResultRef)
    Ret-->>Run: 渲染 denseContribution/bm25Contribution/fusionScore 对比条（缺中文名如实回退）
  end
  opt 存在待复核候选需要修正
    U->>Run: IdentificationCandidateCorrection 提交允许字段（无 fieldNote）
    Run->>API: sendIdentificationCandidateCorrection
    API-->>Run: 返回新候选版本引用（不直接入库）
    U->>F1: 点击 approvalSubmissionRefs 链接赴 F1 执行 review-audit.decide-review
  end
```

- **单一业务标题与范围读面（`IdentificationRunsPage.tsx`, `ScopedIdentificationPage.tsx`, `identificationShared.tsx`）**：
  - 维持唯一 `<h1>` 主标题 `pages.S3.title`（「风险识别」）且不设独立顶层二级导航条；页面内以清晰的业务分区承接「按单元预检与启动」、「识别批次与任务历史」、「范围风险记录清单」，完全只读消费 `WebContextV1`（页面内无工程/单元/工序选择器）。
  - 保留 `allScopes` 受控开关与 `IDENTIFICATION_SCOPE_NARROWING_NOTE`（「记录清单未按当前评估单元收窄」）如实提示；侧滑详情 `RiskDetailDrawer` 严格保持触发元素焦点归还（仅按钮关闭回焦，导航离开或卸载不抢焦点）。
- **按单元预检卡片阵列（`UnitIdentificationControls.tsx`）**：
  - 参照原型 `.rf-precheck-grid` / `.rf-precheck-card`（`styles.css:3134-3195`）升级为双列预检卡片阵列，按单元展示真实 `canStart`、`missing`、`sources`（文件数与段落数）、`readableSegmentCount`、`unboundSegmentCount` 及续办入口（`resumeKnowledge` / `resumeWaiting`）。
  - 因为无单命令跨单元批启动接口，每个可启动单元保留独立 `ConfirmButton` 确认启动，多选时提供「按序逐单元确认启动」辅助流（逐个弹出真实 `CommandConfirmationDialog`，每个单元独立提交与独立回执，绝不伪造单命令原子批启动）；彻底移除原型 `sim-restricted` 勾选框。
- **`StageBar.tsx` 升级与运行详情（`components/StageBar.tsx`, `IdentificationRunPage.tsx`, `RetrievalResultPage.tsx`, `ManualChecks.tsx`, `RuleFactsReview.tsx`, `IdentificationCandidateCorrection.tsx`, `api/sse.ts`）**：
  - **受控组件升级（`D-06`）**：原位升级 `apps/web/src/components/StageBar.tsx` 及其 CSS：保持 `StageItem` 既有必填字段（`id`, `label`, `hint`, `status`）与向后兼容默认行为，新增可选 `code?: string`、`selectedId?: string`、`onSelect?: (id: string) => void` 及可选状态 `"waiting"`；当传入 `onSelect` 时以 5×2 网格按钮（参照原型 `.rf-stage-grid` / `.rf-stage-pill`，`styles.css:3198-3286`）渲染 `aria-pressed`，并在下方展示受控阶段检查器（仅渲染真实 `stage`、`status`、`failureCode`、`retryable`，绝不编造 `at` 时间戳或 `note`）。
  - **实时刷新与等待对象**：保留历史版本不轮询、无版本单在途有界刷新与 `api/sse.ts` 订阅能力；严格按服务端真实 `waitingRef.kind`（`knowledge-preparation` / `project-rule-check` / `agent-task` / `approval` / `user-confirmation` / `human-decision` / `business-preparation`）渲染对应指引卡片，剔除原型 `waitDiagPreview` 三原因演示切换器。
  - **惰性融合检索对比条**：当运行详情关联检索结果引用或用户在 `RetrievalResultPage.tsx` 查看 `hybrid-evidence` 时，按需调用 `readRetrievalResult` 渲染向量语义（`denseContribution`）、关键词 BM25（`bm25Contribution`）与融合得分（`fusionScore`）三色进度条（参照原型 `.rf-rank-bars`，`styles.css:3289-3338`）；`RetrievalHitView` 缺中文名时如实回退显示 `名称未登记` 与 `sourceEntryId`，不编造标题；证据入口统一唤起 `EvidenceDrawer`（无段正文原文）。
  - **候选修正边界**：`IdentificationCandidateCorrection.tsx` 仅提交 `IdentificationCandidateRevisionFieldsV1Schema` 允许字段，无 `fieldNote`、无前端置信度假加分；验收/退回动作统一通过 `approvalSubmissionRefs` 链接跳转 F1 决定队列完成。

- **防漂移关键代码摘录（S3 I0–I9 阶段网格与融合检索条锚点）**：
  > 来源：`...\styles.css:3198-3243, 3305-3338`
  ```css
  /* I0-I9 十阶段交互网格（窄屏自动降为 2 列/1 列） */
  .rf-stage-grid { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
  .rf-stage-pill[aria-pressed="true"] { border-color: var(--blue); box-shadow: 0 0 0 1px var(--blue); }
  .rf-stage-pill.is-done { background: var(--card); border-color: var(--success-border); }
  .rf-stage-pill.is-waiting { background: var(--warn-amber-soft); border-color: var(--warn-amber-border); }
  .rf-stage-pill.is-failed { background: var(--error-soft); border-color: var(--error-border); }
  /* 融合检索三对比条 */
  .rf-rank-bars { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
  ```

### 3. S6 风险记录详情、关联图谱与八段追溯链设计（`D-09`, `D-10`, `D-11`）

- **原型锚点**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css:3377-3532`
  - `...\station5.js:1328-1940`
- **顶部结论头与三页签收敛（`RiskDetailPage.tsx`）**：
  - 顶部结论头呈现返回识别页链接、唯一主标题（`record.riskEvent`）、工程侧工序与冻结泛化工序节点名（查不到时显示节点 id 并标注未登记）、验收方式标签、当前效力/已取代标签、依据作废提示，以及前往 S4 评估的精确链接。
  - **硬红线隔离**：严格剔除原型 `station5.js:1378, 1386-1389, 1398` 中的评估等级徽标 `C.riskBadge(risk.level)`、`risk.scoreText` 与就地补证按钮；识别正文区绝不混入评估等级、P/C 或处置正文。
  - 保留既有三页签规范地址：「记录正文」（默认）、「关联图谱」（`?tab=graph`）、「追溯链」（`?tab=trace` 或完整视图 `F5` `/trace/:recordId`），同时保持精确 `version` 写回与刷新重建。
- **识别正文与独立下游读区（`RiskDetailPage.tsx`, `RiskDetailDrawer.tsx`, `RiskRecordActivities.tsx`）**：
  - 顶部四格识别指标带（参照原型 `.rf-s6-metrics`）：① 空间区段 × 工程工序 × 泛化工序节点及绑定状态；② 综合置信度与形成依据（`modelConfidence` 只读且人工修正并列标注）；③ 风险要素关系数；④ 关联机理数与来源识别运行精确链接。
  - 三段式因果构成卡（参照原型 `.rf-causal-chain`，`styles.css:3378-3422`）：横向三列（窄屏/高缩放自动纵向）清晰呈现「风险源 → 风险因素 → 风险事件」，下方保留要素关系、机理条目精确深链与本记录证据定位入口（严格只消费本记录 `evidenceReferences`，不遍历工程资料目录）。
  - 独立下游读区（位于识别正文卡之外，显式视觉分区与独立 `PageStateView`）：`RiskAssessments`（已登记评估目录，精确 `riskInput` 筛选、独立续页）、`RiskDownstream`（相关预警与相关处置任务，独立失败隔离）、`RiskRecordActivities`（操作留痕）、`AssociatedObjects`；下游任一来源无权或失败绝不抹除识别正文。
- **固定八段追溯链（`RiskTraceSection.tsx`, `traceChain.tsx`）**：
  - 沿用 `useRiskTraceChain` 发起 `projection.query` (`trace-chain`) + `projection.result-read` 有界读取，将固定八段（资料段 → 工序节点 → 机理条目 → 风险记录 → 评估 → 预警 → 建议 → 偏差/校准）按原型 `.rf-trace-grid` / `.rf-trace-step`（`styles.css:3473-3498`）以 4×2 卡片网格呈现：已连边段高亮成功边框并带精确穿透链接，链尾缺席段以虚线琥珀边框如实标明缺席而不编造；资料段入口复用 `EvidenceDrawer` 脱敏两态；同形拒绝保持安全中性文案。
- **可证明投影边关联图谱（`AssociationGraphPage.tsx`, `charts/GraphView.tsx`）**：
  - 仅消费 `projection.query` (`association-graph`) + `projection.result-read` 返回的可证明节点与边，以 `.rf-topo-wrap` 容器承载 `GraphView`（消费 `ui-01` `D-01` 语义令牌），保留主体选择、节点聚焦、分类图例、精确深链与键盘可访问的节点/边列表浏览；主体不可见、边集合越界或来源资格无法证明时严格失败闭合并提供回规范风险列表入口，绝不按原型 `station5.js:1649-1725` 伪造 7 节点补图。
- **证据抽屉安全边界（`components/EvidenceDrawer.tsx`）**：
  - 仅做视觉对齐（头部、定位元数据键值对、脱敏警示条与资料详情锚点链接对齐 `ui-01` `D-01`/`D-04` 令牌），严守零段正文原文红线：无论有授权或无授权，均不展示段正文原文，无授权时固定展示定位摘要与固定脱敏提示且零替代取数。

- **防漂移关键代码摘录（S6 因果链与固定八段追溯网格锚点）**：
  > 来源：`...\styles.css:3378-3408, 3473-3498`
  ```css
  /* S6 三段因果链（<=960px 转为单列、箭头旋转 90deg） */
  .rf-causal-chain { display: grid; grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1fr); gap: 10px; align-items: stretch; }
  .rf-causal-node--event { border-color: var(--blue-border); background: var(--blue-soft); }
  /* S6 固定八段追溯链网格（4 列 -> 2 列 -> 1 列） */
  .rf-trace-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
  .rf-trace-step.is-linked { border-color: var(--success-border); }
  .rf-trace-step.is-missing { border-style: dashed; border-color: var(--warn-amber-border); background: var(--warn-amber-soft); }
  ```

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | S2 在 `/projects/documents` 单页内保留既有 `tab=monitoring`/`tab=ingestion` 并增受权 `tab=binding` 复用 `scope/ScopeBindings.tsx`，不新增新独立路由 | 严守“三址合一”与 17 页唯一地址表（`ui-01` `D-02`），复用已有绑定校验与确认逻辑避免重复实现；备选为新建独立绑定页（违背单页承载与 DRY，拒绝） | `DocumentListPage.tsx`、`ScopeBindings.tsx`、`projectNavigation.ts` |
| D-02 | S2 资料缺项只读消费 `EngineeringContextView.spatialScopes[].processes[].missingMaterials`，不建 `missingDocs` 实体、不做前端自动消缺 | `document-workspace.ts:240-433` 无独立 `missingDocs` 实体；只读展示真实工程缺项与事实一致 | `DocumentWorkspace.tsx`、`DocumentLibraryPane.tsx` |
| D-03 | S2 监测详情默认展示真实单序列趋势 + 批次/快照表，可选用户手动并排对比两条真实已读序列；剔除 `dualPairId` 与 `S05` 初报切换 | `api/operations.ts:385-426` 无自动配对或单样本初报快照字段；手动并排对比既满足工程比对诉求又不虚构数据关系 | `MonitoringDetailPage.tsx`、`MonitoringDetailPage.css` |
| D-04 | S2 监测导入保留 `SourceIngestionReview` + `MonitoringImport` 4 步结构，新增顶部共享应用栏与宽表右侧 `.rf-sticky-col` 固定状态列，剔除 `DBC-09` 必败演练 | 满足 12+ 测点高密度核对及 200% 缩放横向滚动可读性，入库回执严格以真实服务端结果为准 | `MonitoringImport.tsx`、`SourceIngestionReview.tsx` |
| D-05 | S3 预检卡片阵列按单元逐一调用 `preflightUnit` 并逐单元经 `ConfirmButton` 独立/按序确认调用 `startUnitIdentification`；剔除单命令批启动与模拟受限勾选框 | `ports/index.ts:2072-2096` 仅有单单元命令，逐单元确认保障冻结载荷、幂等与局部失败隔离 | `UnitIdentificationControls.tsx`、`IdentificationRunsPage.tsx` |
| D-06 | 原位升级 `apps/web/src/components/StageBar.tsx` 为向后兼容的受控 I0–I9 交互网格组件（新增可选 `code`/`selectedId`/`onSelect` 与 `waiting` 态），在 `IdentificationRunPage.tsx` 接入检查器并仅渲染真实 `stage`/`status`/`failureCode`/`retryable` | 保留既有唯一阶段组件不另起炉灶，避免破坏任何既有消费者；`IdentificationRunStageEntryView` 无 `at`/`note`，检查器不编造 | `components/StageBar.tsx` & `.css`、`IdentificationRunPage.tsx` |
| D-07 | S3 融合检索对比条惰性消费既有 `readRetrievalResult` 呈现真实 `denseContribution`/`bm25Contribution`/`fusionScore`，缺中文名如实回退；等待卡片严格按 `waitingRef` 映射并剔除三原因演示切换器 | 避免运行详情首屏过度拉取，同时忠实呈现真实融合权重；防止演示切换器误导真实运行状态 | `IdentificationRunPage.tsx`、`RetrievalResultPage.tsx`、`ManualChecks.tsx`、`RuleFactsReview.tsx` |
| D-08 | 候选修正严格限定 `IdentificationCandidateRevisionFieldsV1Schema` 允许字段（无 `fieldNote`、无假重校验加分），验收/退回唯一经 F1 `approvalSubmissionRefs` 跳转 `review-audit.decide-review` | 守住审批权威与 `modelConfidence` 只读不变量，防止 S3 绕过 F1 直接入库 | `IdentificationCandidateCorrection.tsx`、`IdentificationRunPage.tsx` |
| D-09 | S6 风险详情顶部结论头与识别正文严禁混入评估等级徽标、P/C 或处置正文；识别正文以四格识别指标带 + 三段因果链呈现，下游评估/预警/处置/留痕保持独立读区与精确 `riskInput` 筛选 | 严格遵守 `风险记录列表与详情必须呈现识别侧记录事实` 与 `UI-ID2`，防止识别与评估域权威混淆 | `RiskDetailPage.tsx`、`RiskDetailDrawer.tsx`、`RiskRecordActivities.tsx` |
| D-10 | S6 固定八段追溯链升级为 `.rf-trace-grid` 卡片网格且保持八段固定顺序与独立失败状态；关联图谱仅呈现 `association-graph` 可证明投影边，不可证明时失败闭合，不编造 7 节点补图 | 兼顾原型视觉可读性与 `ID-R3` / 关联图谱失败闭合硬红线 | `RiskTraceSection.tsx`、`traceChain.tsx`、`AssociationGraphPage.tsx`、`charts/GraphView.tsx` |
| D-11 | `EvidenceDrawer.tsx` 仅做 `ui-01` 语义令牌视觉升级，任何授权状态下均不读取或展示段正文原文，无授权时固定脱敏且零替代取数 | 遵守 `证据抽屉在识别与复核页面必须保持脱敏两态` 及资料正文无 HTTP 通路约束 | `components/EvidenceDrawer.tsx` |

## 文件变化

| 动作 | 文件路径（相对 `D:\Workspace\Code\JavaScript\RiskFlow`） | 目的 |
| --- | --- | --- |
| 修改 | `apps/web/src/pages/DocumentListPage.tsx`、`apps/web/src/pages/project/projectNavigation.ts`、`apps/web/src/pages/project/ProjectNavigationGroups.tsx` | 统一 S2 单页分区导航（资料/监测/接入/受权绑定），保持旧路由不恢复与子路由直达 |
| 修改 | `apps/web/src/pages/DocumentWorkspace.tsx` & `.css`、`apps/web/src/pages/documents/DocumentLibraryPane.tsx`、`DocumentReaderPane.tsx`、`DocumentOriginalView.tsx`、`SourceDocumentContent.tsx`、`apps/web/src/pages/project/SourceProcessingActions.tsx`、`apps/web/src/pages/project/IngestionPage.tsx` | 对齐 S2 资料双栏、顶部共同清洗准备条、只读 `missingMaterials` 提示、原件/解析并排对照与接入任务视觉层次 |
| 修改 | `apps/web/src/pages/MonitoringDetailPage.tsx` & `.css`、`apps/web/src/pages/MonitoringImport.tsx`、`apps/web/src/pages/SourceIngestionReview.tsx`、`apps/web/src/pages/scope/ScopeBindings.tsx` | 升级监测双口径栏、默认单序列趋势 + 可选手动并排对比、4 步整理/导入引导与右侧固定状态列多测点表；支持在 S2 复用管理员绑定视角 |
| 修改 | `apps/web/src/components/StageBar.tsx` & `.css` | 向后兼容升级为支持 `code`/`selectedId`/`onSelect`/`waiting` 的 I0–I9 5×2 交互网格组件 |
| 修改 | `apps/web/src/pages/IdentificationRunsPage.tsx` & `.css`、`apps/web/src/pages/identification/ScopedIdentificationPage.tsx`、`UnitIdentificationControls.tsx`、`IdentificationCandidateCorrection.tsx`、`ManualChecks.tsx`、`apps/web/src/pages/identificationShared.tsx` | 升级 S3 唯一标题一体化分区、按单元预检卡片阵列（逐单元确认）、批次与范围清单、候选取证与修正视觉及 F1 审批交接 |
| 修改 | `apps/web/src/pages/IdentificationRunPage.tsx` & `.css`、`apps/web/src/pages/RetrievalResultPage.tsx` & `.css`、`apps/web/src/pages/RuleFactsReview.tsx`、`apps/web/src/api/sse.ts`（仅当需要暴露状态连接提示辅助样式，不改协议） | 接入升级版 `StageBar` 与真实字段检查器、真实等待对象分支卡片、惰性 `readRetrievalResult` 融合排序三对比条，保留单在途刷新与 SSE 协议语义 |
| 修改 | `apps/web/src/pages/RiskDetailPage.tsx` & `.css`、`apps/web/src/pages/RiskRecordActivities.tsx`、`apps/web/src/pages/RiskTraceSection.tsx`、`apps/web/src/pages/traceChain.tsx`、`apps/web/src/pages/AssociationGraphPage.tsx`、`apps/web/src/charts/GraphView.tsx`、`apps/web/src/components/RiskDetailDrawer.tsx`、`apps/web/src/components/EvidenceDrawer.tsx` | 重构 S6 识别结论头（无评估/处置混入）、四格识别指标带、三段因果链、独立下游读区、4×2 八段追溯网格、可证明投影图谱容器与脱敏证据抽屉视觉 |
| 修改 | `apps/web/test/document-workspace.test.tsx`、`source-ingestion.test.tsx`、`engineering-bindings.test.tsx`、`identification-scope.test.tsx`、`trace-inspector.test.tsx`、`ssr-shells.test.tsx`、`view-mode.test.tsx`、`focus.test.ts` | 按稳定可观察行为补充/调整 S2 缺项只读与并排对比、S3 逐单元预检/阶段检查器/惰性融合对比/F1 审批边界、S6 识别正文隔离/八段追溯/图谱闭合/证据脱敏回归断言 |

- **受保护文件（本变更禁止修改）**：`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/theme/tokens.css`（归属 `ui-01`）、`apps/web/src/shell/**`（归属 `ui-01`）、`apps/web/src/app/pageAddressTable.ts`、`apps/web/src/app/routes.ts`、`apps/web/src/shared/confirmation.ts`，以及 AUTH/F3/F6/F2/S4/S5/F1/F4/F7/S8/S9 页面文件。

## 验证与风险

- **最小必要验证**：
  - S2 单元测试：`pnpm vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx apps/web/test/source-ingestion.test.tsx apps/web/test/engineering-bindings.test.tsx`
  - S3/S6 单元测试：`pnpm vitest run apps/web/test/identification-scope.test.tsx apps/web/test/sse.test.ts apps/web/test/trace-inspector.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/focus.test.ts apps/web/test/business-routes.test.ts`
  - 静态与构建：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
  - 真实浏览器验证（依赖目标环境具备 Chromium、PostgreSQL 与 API 宿主）：`pnpm test:browser` 覆盖 S2/S3/S6 链路及 1280×720 / 1440×900 / 1920×1080 × 100%/200% 原生缩放，实跑结果记录在 `delivery.md`。
- **主要风险与缓解**：
  1. **S6 视觉向原型靠拢时误把评估等级/P/C 引入识别正文或顶部头**：通过 `D-09` 明确红线，并在 `trace-inspector.test.tsx` / `identification-scope.test.tsx` 增加断言确保识别正文区域不渲染评估等级徽标、P/C 与处置正文。
  2. **监测并排对比导致重复或越权请求**：并排对比严格作为用户显式可选操作，仅对用户主动选择的第二条获权序列发一次有界 `readMonitoringSeriesDetail`，切换工程或关闭对比立即 `AbortController` 取消在途请求。
  3. **S3 运行页融合检索对比条触发首屏 N 次请求**：对比条采用折叠/点击展开后惰性调用 `readRetrievalResult`，且在运行上下文切换时清理在途请求。
  4. **`StageBar.tsx` 升级破坏既有静态渲染测试**：新增 props 全部设为可选，无 `onSelect` 时维持既有 `<ol>` 只读渲染，确保零破坏性变更。
