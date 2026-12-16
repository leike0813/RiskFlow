# 08-B 旧功能盘点资产：评估域与处置域（apps/web/src/pages）

Type: asset
Status: resolved
Scope: 票据 08「旧功能盘点：页面 × 功能 × 现状证据」B 组

> 只登记事实，不作保留或退役判断。判断由票据 09 做；本册随票据 08 结案。
> 盘点范围：本组 29 个文件，全部位于 `apps/web/src/pages/`。
> 视图模式机制依据：`apps/web/src/app/viewMode.tsx`（模式来源、`data-view-mode` 属性挂载于 `apps/web/src/shell/AppShell.tsx:589`）与 `apps/web/src/theme/simple.css`（简洁视图密度与栅格规则）。
> 分层组件依据：`apps/web/src/components/Card.tsx`、`DataTable.tsx`、`TechnicalDetails.tsx`、`ViewDisclosure.tsx`。
> 分层组件的视图语义（供各节引用）：
> - `Card` 的 `simpleDisclosure` 属性 → 简洁视图下整块折叠、完整视图恒展开（`Card.tsx:36-46`、`ViewDisclosure.tsx:20-27`）。
> - `DataTable` 的 `secondary: true` 列 → 简洁视图默认隐藏，提供「显示完整列」开关（`DataTable.tsx:52-56`、`DataTable.tsx:85-99`）。
> - `ViewDisclosure` → 完整视图恒展开且标题隐藏，简洁视图默认折叠（`ViewDisclosure.tsx:44-76`）。
> - `TechnicalDetails` 恒为 `<details>` 折叠，两种视图一致（`TechnicalDetails.tsx:15-19`）。
> 未在本组任何文件中出现 `useViewMode()` 直接调用；视图差异全部来自上述分层组件的 `simpleDisclosure` / `secondary` 标记与 `simple.css` 的 CSS 规则。

---

## apps/web/src/pages/assessmentShared.tsx

1. **用户可见功能**：无界面。本文件是评估域的纯函数与常量模块，供页面引用：触发事实文本 `triggerFactText`（`assessmentShared.tsx:23`）、三个二级入口 `assessmentTabs`（`assessmentShared.tsx:67`）、路由标题表 `ASSESSMENT_ROUTE_TITLES`（`assessmentShared.tsx:77`）、缺项标签 `assessmentPreparationMissingLabel`（`assessmentShared.tsx:104`）、候选查询构造 `pendingCatalogQueryV1`（`assessmentShared.tsx:111`）、结论侧装配 `assessmentConclusionSideV1`（`assessmentShared.tsx:156`）、有界扫描 `scanFirstPageV1` 与页预算 `ASSESSMENT_SCAN_PAGE_BUDGET_V1`（`assessmentShared.tsx:202`、`188`）、最新未确认预警 `latestUnacknowledgedWarningV1`（`assessmentShared.tsx:228`）、阶段标签 `ASSESSMENT_STAGE_LABELS`（`assessmentShared.tsx:309`）、URL 选择解析器四族（`assessmentShared.tsx:448`、`487`、`501`、`514`、`528`）与选择写回（`assessmentShared.tsx:548`、`561`、`570`）。
2. **两种视图模式下的呈现**：无 JSX 渲染，不产生视图差异。
3. **是否接入分层组件**：Card 未接入；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：无 API 读函数或写命令调用。仅类型导入 `api/operations.ts`（`assessmentShared.tsx:14-20`）与 `api/engineering.ts` 的 `PageState` 类型（`assessmentShared.tsx:13`）。
5. **证据位置**：`apps/web/src/pages/assessmentShared.tsx:23`、`67`、`77`、`87`、`104`、`111`、`156`、`188`、`202`、`228`、`309`、`448`、`487`、`501`、`514`、`528`、`548`、`561`、`570`。

---

## apps/web/src/pages/assessmentResponseShared.tsx

1. **用户可见功能**：评估与处置域共享界面件。证据覆盖说明 `AssessmentEvidenceCoverage`（`assessmentResponseShared.tsx:39`，列出未参与评分指标与原因、暂评项与依据、无法判定的监测规则）、版本引用 `VersionRefText`（`85`）、契约引用 `ContractRefText`（`105`）、深链 `RefLink`（`127`）、写动作门控 `ActionGate`（`145`，按 `actions` 分支渲染 allowed / hidden / denied / business-unavailable）、字段分组 `FieldCard`（`169`）与 `FieldRow`（`178`）、有界续页 `NextPageButton`（`191`）、状态色调 `stateTone`（`211`）、等待事项字段 `AssessmentWaitingFields`（`246`）、运行结果卡 `AssessmentRunResults`（`273`，列出已出评分与已登记预警数量及跳转链接）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用；`<Card title={partial ? "评估部分完成" : "已登记业务结果"}>`（`assessmentResponseShared.tsx:279`）未加 `simpleDisclosure`，两种视图恒展开。引用呈现走 `TechnicalDetails`（`93`、`118`），两种视图均为 `<details>` 折叠，行为一致。
3. **是否接入分层组件**：Card 已接入（`assessmentResponseShared.tsx:279`）；DataTable 未接入（仅导出 `tableRow` 取行辅助，`assessmentResponseShared.tsx:26`）；TechnicalDetails 已接入（`93`、`118`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `actionAvailability`（`api/operations.ts:2846`，门控分支判定）；经 `useProjectPath`（`api/engineering.ts:67`）拼工程路径。无写命令。
5. **证据位置**：`apps/web/src/pages/assessmentResponseShared.tsx:26`、`39`、`85`、`105`、`127`、`145`、`169`、`178`、`191`、`211`、`246`、`273`、`279`。

---

## apps/web/src/pages/AssessmentStartSection.tsx

1. **用户可见功能**：就地初评 / 重评启动表单。选工程修订与空间范围（`AssessmentStartSection.tsx:1036`「入口上下文」、空间下拉 `1046`）、选适用性元数据快照（`1095`）、查看运行策略是否可用（`1138`）、选风险输入（标准化风险记录 / 外部风险事件，`1163`）、选入口模式初评或重评（`1260`）、选前驱评估记录与重评原因并登记 1～64 项变化引用（`1260-1370`，可从当前发布 `349`、历史已登记引用 `397`、粘贴 `460` 三条路径）、填写资料字段与评分依据（内嵌 `AssessmentSourceFields`，`1368`）、选可选监测输入的序列与快照（`1390`）、提交启动评估（`1449`）。
2. **两种视图模式下的呈现**：三处 `ViewDisclosure` 直接使用——「工程与空间范围」（`AssessmentStartSection.tsx:1031`，`required={scope === null || context.state.kind !== "ready"}`，未就绪时简洁视图也恒展开）、「运行策略」（`1138`，`required={value.runPolicy.kind !== "available"}`，策略不可用时必展开）、「可选监测输入」（`1390`，`required={monitoringOpen}`）。三块在完整视图恒展开且标题行隐藏，在简洁视图默认折叠为可点击标题。六个 `Card`（`1036`、`1079`、`1163`、`1260`、`1395`、`1449`）均未加 `simpleDisclosure`，两种视图恒展开。另有 `ar-two-col` 双栏容器（`223`、`1094`），简洁视图由 `simple.css:143-152` 的 `.ar-two-col` 规则改为单列。
3. **是否接入分层组件**：Card 已接入（`AssessmentStartSection.tsx:1036`、`1079`、`1163`、`1260`、`1395`、`1449`）；DataTable 未接入（候选以 `<ul className="ar-ref-list">` 列表呈现）；TechnicalDetails 已接入（`251`、`321`、`384`、`435`、`500`、`1119`、`1167`、`1230`、`1322`、`1429`）；ViewDisclosure 已接入（`1031`、`1138`、`1390`）。
4. **依赖的读面或写命令**：读 `readEngineeringContext`（`api/operations.ts:197`）、`readAssessmentEntryContext`（`3262`）、`readPendingRiskCatalog`（`3160`）、`readAssessmentRecordCatalog`（`3325`）、`readAssessmentRecord`（`3430`）、`readRiskRecord`（`2436`）、`readCurrentReleaseSet`（`1769`）、`readReassessmentHistory`（`3371`）、`listMonitoringSeries`（`407`）、`readMonitoringSeriesDetail`（`444`）；写 `prepareStartAssessment`（`api/operations.ts:4807`，调用点 `AssessmentStartSection.tsx:1474`）→ `sendStartAssessment`（`4915`，调用点 `1580`），操作 ID `workflow.start-run`。
5. **证据位置**：`apps/web/src/pages/AssessmentStartSection.tsx:185`、`349`、`397`、`460`、`586`、`1031`、`1036`、`1079`、`1095`、`1138`、`1163`、`1229`、`1260`、`1368`、`1390`、`1395`、`1429`、`1449`、`1474`、`1580`。

---

## apps/web/src/pages/AssessmentSourceFields.tsx

1. **用户可见功能**：评分依据与资料字段编辑器。列出已保存的资料字段（文档类型 · 字段路径：值，含证据段与「查看证据资料」外链，可逐条移除，`AssessmentSourceFields.tsx:143-175`）、直接加入 / 移除「评分依据」资料段（`181-217`）、展开后选择资料版本（仅列 `parseStatus === "parsed"` 且 `accessStatus === "ready"` 的资料，`236-286`）、续页读资料目录（`287`）、选择当前空间内的证据段（`294-330`）、填写字段路径 / 值类型 / 资料字段值并保存或放弃（`332-405`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`AssessmentSourceFields.tsx:141`）未加 `simpleDisclosure`，两种视图恒展开；展开 / 收起由本地 `open` 状态控制，与视图模式无关。无 `ViewDisclosure`、无 `DataTable`。
3. **是否接入分层组件**：Card 已接入（`AssessmentSourceFields.tsx:141`）；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `listSourceCatalog`（`api/operations.ts:268`，调用点 `AssessmentSourceFields.tsx:46`）、`readSourceSegments`（`579`，调用点 `54`）。无写命令——保存只回写给父组件的 `onChange` / `onEvidenceChange`。
5. **证据位置**：`apps/web/src/pages/AssessmentSourceFields.tsx:19`、`46`、`54`、`141`、`143-175`、`181-217`、`236-286`、`287`、`294-330`、`332-405`。

---

## apps/web/src/pages/AssessmentRunPage.tsx

1. **用户可见功能**：评估运行详情。运行登记（引用、状态、等待事项、入口模式、当前阶段、图版本、发起主体、登记时间、状态版本、失败引用，`AssessmentRunPage.tsx:221-260`）、已登记业务结果或「部分评分 · 未定级」（含暂评与触发指标，`263-292`）、阶段轨迹（`294-323`）、评估子运行选择与子运行状态（`325-373`）、已登记结果引用与人工复核任务（`375-411`）、运行控制（准备完成继续 / 补充准备快照引用续办，`414-520`）。页面按 5 秒间隔轮询，隐藏页与终态停止轮询（`45-47`、`130-137`）。
2. **两种视图模式下的呈现**：`<Card simpleDisclosure title="阶段轨迹">`（`AssessmentRunPage.tsx:294`）在简洁视图默认折叠、完整视图恒展开。其余五个 `Card`（`208`、`221`、`263`、`325`、`414`）未加 `simpleDisclosure`，两种视图恒展开。`ar-two-col` 双栏（`374`）在简洁视图由 `simple.css:143-152` 改为单列。发起主体走 `TechnicalDetails`（`244`），两种视图一致。
3. **是否接入分层组件**：Card 已接入（`AssessmentRunPage.tsx:208`、`221`、`263`、`294`、`325`、`414`）；DataTable 未接入；TechnicalDetails 已接入（`244`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readAssessmentRun`（`api/operations.ts:3598`，调用点 `AssessmentRunPage.tsx:92`）、`readAssessmentResolve`（`3670`，调用点 `134`）；写 `prepareAssessmentPreparationResume`（`3548`，调用点 `490`）→ `sendAssessmentPreparationResume`（`3584`，调用点 `518`），操作 ID `workflow.resume-run`。另有 `actionAvailability`（`api/operations.ts:2846`，调用点 `155`）取 `workflow.resume-run` 分支。
5. **证据位置**：`apps/web/src/pages/AssessmentRunPage.tsx:45-47`、`56`、`92`、`130-137`、`134`、`155`、`194`、`208`、`221`、`244`、`263`、`294`、`325`、`374`、`375`、`414`、`490`、`518`。

---

## apps/web/src/pages/AssessmentRecordPage.tsx

1. **用户可见功能**：评估记录详情。评分与风险等级结论（P、C 分值与聚合策略、风险等级徽标，`AssessmentRecordPage.tsx:201-238`）、证据覆盖说明、评估入口 / 时间 / 风险主体 / 重评原因 / 记录说明 / 前次评估 / 入口变化（`239-282`）、适用条件（施工方法 / 地层条件 / 工程阶段，`284-290`）、落点与矩阵（`292-307`）、指标取值与贡献表（取值、规范化值、基础分、P/C 贡献、证据定位，`309-409`）、触发事实表（触发类型、触发值、阈值、联合规则、证据数，`411-457`）、记录证据（`459-475`）、追溯与重放引用（`477-601`）。
2. **两种视图模式下的呈现**：四个 `Card simpleDisclosure`——适用条件（`AssessmentRecordPage.tsx:284`）、指标取值与贡献（`309`）、记录证据（`459`）、追溯与重放（`477`）——在简洁视图默认折叠、完整视图恒展开。一个 `ViewDisclosure`（`292`「落点与矩阵」，`required={tab === "matrix"}`、`lazy`）在 `tab=matrix` 时必展开，简洁视图其余情况默认折叠。评估结论与触发事实两个 `Card`（`196`、`411`）恒展开。`.ard-verdict`（`202`）与 `.ard-applicability`（`285`）在简洁视图由 `simple.css:132-133` 改为单列。
3. **是否接入分层组件**：Card 已接入（`AssessmentRecordPage.tsx:196`、`201`、`284`、`309`、`411`、`459`、`477`）；DataTable 未接入（两处指标 / 触发事实表为手写 `<table className="data-table">`，`316`、`421`）；TechnicalDetails 已接入（`440`、`478`）；ViewDisclosure 已接入（`292`）。
4. **依赖的读面或写命令**：读 `readAssessmentResolve`（`api/operations.ts:3670`，调用点 `AssessmentRecordPage.tsx:99`）、`readAssessmentRecord`（`3430`，调用点 `117`）、`readRiskRecord`（`2436`，调用点 `138`）。无写命令。
5. **证据位置**：`apps/web/src/pages/AssessmentRecordPage.tsx:84`、`99`、`117`、`138`、`180`、`196`、`201`、`202`、`239-282`、`284`、`285`、`292`、`309`、`316`、`411`、`421`、`440`、`459`、`477`、`478`。

---

## apps/web/src/pages/AssessmentRecordsPage.tsx

1. **用户可见功能**：评估记录目录与重评历史。两个分区（评估记录 / 重评历史，`AssessmentRecordsPage.tsx:283-305`）、入口模式筛选（全部 / 首次评估 / 重新评估 / 历史补录，`326-357`）、按风险输入分组展示记录表（评估记录、风险输入、入口模式、前驱记录、P/C、风险状态、矩阵落点、登记时间，`358-382`）、清空风险输入筛选（`316-330`）、重评历史表（重评记录、前驱记录、原因、变化引用、P/C、登记时间，`389-470`）。各区各自持有游标与状态（`63-84`）。
2. **两种视图模式下的呈现**：两个 `Card`（`AssessmentRecordsPage.tsx:324`、`389`）未加 `simpleDisclosure`，两种视图恒展开。唯一 `DataTable`（`370`）未标记任何 `secondary` 列，简洁视图不隐藏列，也不出现「显示完整列」开关。三处 `TechnicalDetails`（`226`、`298`、`368`）两视图一致。本文件无 `.assessment-bottom` 类名，`simple.css:134` 对应规则在本文件不生效。
3. **是否接入分层组件**：Card 已接入（`AssessmentRecordsPage.tsx:324`、`389`）；DataTable 已接入（`370`，无 secondary 列）；TechnicalDetails 已接入（`226`、`298`、`368`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readAssessmentRecordCatalog`（`api/operations.ts:3325`，调用点 `AssessmentRecordsPage.tsx:84`）、`readReassessmentHistory`（`3371`，调用点 `108`）。无写命令。
5. **证据位置**：`apps/web/src/pages/AssessmentRecordsPage.tsx:39`、`84`、`108`、`226`、`283-305`、`298`、`316-330`、`324`、`326-357`、`358-382`、`368`、`370`、`389`、`412`。

---

## apps/web/src/pages/AssessmentMatrixPage.tsx

1. **用户可见功能**：无导航 P/C 风险矩阵读面。精确记录定位到该记录详情的矩阵区（选择不成套或记录与风险输入互斥时整页拒绝，`AssessmentMatrixPage.tsx:30-59`、`90-104`）；无引用时保留当前页矩阵分组与合法空网格（`123`）。二级入口复用 `assessmentTabs`（`97`）。
2. **两种视图模式下的呈现**：本文件不直接渲染视图差异元素。矩阵正文委托给 `AssessmentMatrixSection`（`123`），其内部呈现差异见该文件条目。自身只用 `FieldCard`（`114`）与 `PageStateView` / `SectionTabs`。
3. **是否接入分层组件**：Card 未接入；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readAssessmentRecord`（`api/operations.ts:3430`，调用点 `AssessmentMatrixPage.tsx:45`），用于核对记录冻结的矩阵发布；矩阵正文由 `AssessmentMatrixSection` 读取。无写命令。
5. **证据位置**：`apps/web/src/pages/AssessmentMatrixPage.tsx:22`、`30-59`、`45`、`90-104`、`93`、`97`、`102`、`109`、`114`、`123`。

---

## apps/web/src/pages/AssessmentMatrixSection.tsx

1. **用户可见功能**：共享冻结矩阵区。按目标四态（记录 / 矩阵发布 / 风险输入 / 当前页目录）取矩阵定义与落点（`AssessmentMatrixSection.tsx:98-116`），绘制 P/C 风险矩阵图（`329`）、列出两轴分带区间（`337-355`）、矩阵发布 / 定义 / 生效时点 / 本页落点数（`357-372`），并列出该发布组下的评估记录表（记录、矩阵版本、落点、风险等级，`374-430`）。各发布组独立失败，互不影响（`268-279`）；读目录分支页内无记录时才读当前发布以呈现合法空网格（`251-263`）。页尾有有界续页（`432-437`）。
2. **两种视图模式下的呈现**：本文件不使用 `Card` / `DataTable` / `ViewDisclosure`；正文容器是共享件 `FieldCard`（`AssessmentMatrixSection.tsx:307`、`315`），两种视图恒展开。评估记录表为手写 `<table className="data-table">`（`380`），不随视图模式隐藏列。矩阵图由 `RiskMatrixVersionChart` 渲染，简洁视图下由 `simple.css:124-127` 限制图表最大宽度。
3. **是否接入分层组件**：Card 未接入；DataTable 未接入；TechnicalDetails 已接入（`AssessmentMatrixSection.tsx:418`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readAssessmentRecordCatalog`（`api/operations.ts:3325`，调用点 `AssessmentMatrixSection.tsx:227`）、`readCurrentReleaseSet`（`1769`，调用点 `256`）、`readKnowledgeRelease`（`1684`，调用点 `273`）。无写命令。
5. **证据位置**：`apps/web/src/pages/AssessmentMatrixSection.tsx:25`、`98-116`、`191`、`227`、`251-263`、`256`、`268-279`、`273`、`301`、`307`、`315`、`329`、`337-355`、`357-372`、`374-430`、`380`、`418`、`432-437`。

---

## apps/web/src/pages/AssessmentScoringReview.tsx

1. **用户可见功能**：评分复核编辑器。读冻结评分上下文与候选（`AssessmentScoringReview.tsx:77-86`），只读呈现原候选表（指标、状态、档位、分数、候选依据，`270-300`），逐指标改判档位、分数、允许时的数值估计与改判依据（`306-393`），逐项勾选证据（`381-393`）与证据要求覆盖（`395-410`），保存修订候选（`242-262`）。无候选或无证据时给出对应提示（`346-352`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`AssessmentScoringReview.tsx:92`）未加 `simpleDisclosure`，两种视图恒展开。候选表为手写 `<table className="data-table">`（`270`），不随视图模式隐藏列。编辑器栅格 `rv-field-grid`（`334`）在简洁视图由 `simple.css:144` 改为单列。
3. **是否接入分层组件**：Card 已接入（`AssessmentScoringReview.tsx:92`）；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readAssessmentScoringReview`（`api/assessmentScoring.ts:242`，调用点 `AssessmentScoringReview.tsx:79`）；写 `prepareScoringRevision`（`api/assessmentScoring.ts:280`，调用点 `AssessmentScoringReview.tsx:144`）→ `sendScoringRevision`（`307`，调用点 `187`），操作 ID `ASSESSMENT_SCORING_REVISION_BRANCH`。
5. **证据位置**：`apps/web/src/pages/AssessmentScoringReview.tsx:71`、`77-86`、`79`、`92`、`106`、`144`、`187`、`242-262`、`270-300`、`306-393`、`334`、`346-352`、`381-393`、`395-410`。

---

## apps/web/src/pages/PendingAssessmentPage.tsx

1. **用户可见功能**：待评估风险队列。按风险来源筛选（标准化风险记录 / 外部风险事件，`PendingAssessmentPage.tsx:427-455`）、候选表（待评估风险、空间范围、证据条目数、评估状态、最近评估记录、启动评估入口，`456-470`）、就地启动表单（`mode=start` 时展开 `AssessmentStartSection`，`475-477`）、候选口径说明（当前页条目数、范围内总量不作推算，`481-497`）、准备缺项通知（`499-503`）、前后对照区（`505-517`）、评估批次列表与翻页（`520-568`）。
2. **两种视图模式下的呈现**：两个 `Card`（`PendingAssessmentPage.tsx:426`、`481`）未加 `simpleDisclosure`，两种视图恒展开。唯一 `DataTable`（`466`）无 `secondary` 列，简洁视图不隐藏列。空间范围列内的 `TechnicalDetails`（`270`）两视图一致。
3. **是否接入分层组件**：Card 已接入（`PendingAssessmentPage.tsx:426`、`481`）；DataTable 已接入（`466`，无 secondary 列）；TechnicalDetails 已接入（`270`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readPendingRiskCatalog`（`api/operations.ts:3160`，调用点 `PendingAssessmentPage.tsx:115`）、`readAssessmentEntryContext`（`3262`，调用点 `130`）、`readAssessmentRecordCatalog`（`3325`，调用点 `155`）、`readWarningCatalog`（`3818`，调用点 `198`）、`readAssessmentRecord`（`3430`，调用点 `218`）。无写命令（启动经内嵌 `AssessmentStartSection` 提交）。
5. **证据位置**：`apps/web/src/pages/PendingAssessmentPage.tsx:88`、`115`、`130`、`155`、`198`、`218`、`270`、`413`、`426`、`427-455`、`456-470`、`466`、`475-477`、`481-497`、`499-503`、`505-517`、`520-568`。

---

## apps/web/src/pages/IndicatorConfigurationPage.tsx

1. **用户可见功能**：指标体系与量化标准只读页。按七类配置分区分区呈现（`IndicatorConfigurationPage.tsx:65-74`）：指标体系（指标项、分组、可能性 / 严重性指标数、规范单位、量化区间、适用条件，`83-133`）、指标字段映射（来源、单位换算、换算式，`135-208`）、权重集（可能性 / 后果权重两张表，`209-243`）、评分策略（两轴策略与取整口径，`244-265`）、风险可接受阈值（`266-305`）、监测预警阈值（`306-352`）、联合触发策略（`353-390`）、预测策略（`391-414`）与偏差策略（`415-453`）。每个治理区由 `GovernanceCatalogSection` 提供目录筛选与精确正文读取。
2. **两种视图模式下的呈现**：两个 `Card`（`IndicatorConfigurationPage.tsx:218`、`221`）未加 `simpleDisclosure`，两种视图恒展开。权重表为手写 `<table className="data-table">`（`481`），不随视图模式隐藏列。`.gov-field-grid`（`110`、`159`、`250`、`287`、`365`）与 `.gov-wide-table`（`217`）在简洁视图由 `simple.css:136-137` 改为单列。量化区间区明确标注「无已登记关联的量化区间正文」（`117-119`）。
3. **是否接入分层组件**：Card 已接入（`IndicatorConfigurationPage.tsx:218`、`221`）；DataTable 未接入；TechnicalDetails 已接入（`128`、`192`、`225`、`254`、`293`、`299`、`339`、`371`、`402`、`436`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：本文件无直接 API 调用。目录与精确正文读取由共享件承担：`GovernanceCatalogSection`（`pages/knowledgeShared.tsx:412`）内部调用 `listKnowledgeDefinitions`（`api/operations.ts:802`，`knowledgeShared.tsx:466`）与 `readExactGovernanceBody`（`knowledgeShared.tsx:288`，内部走 `readKnowledgeRelease`（`api/operations.ts:1684`）/ `readKnowledgeRevision`（`1660`））。无写命令。
5. **证据位置**：`apps/web/src/pages/IndicatorConfigurationPage.tsx:52`、`58`、`65-74`、`67`、`82`、`83-133`、`110`、`117-119`、`128`、`135-208`、`192`、`209-243`、`217`、`218`、`221`、`225`、`244-265`、`266-305`、`287`、`293`、`299`、`306-352`、`339`、`353-390`、`365`、`371`、`391-414`、`402`、`415-453`、`436`、`481`。

---

## apps/web/src/pages/RuleSetsPage.tsx

1. **用户可见功能**：评分规则只读页。类型切换（结构化评分规则 / 适用规则集，`RuleSetsPage.tsx:230-255`）、结构化评分规则统计（成员规则、已复核、待复核、例外条款，`286-306`）与成员表（指标项、适用条件、审核状态、规则版本、阈值·区间·例外、来源与证据，`302-317`）、适用规则集正文（评估时点、适用性元数据快照、入选规则、未入选规则与原因、逐条筛选决定，`347-425`）。每项规则可下钻证据链接 `EvidenceLink`（`108-119`）。
2. **两种视图模式下的呈现**：本文件不使用 `Card` / `ViewDisclosure`。唯一 `DataTable`（`RuleSetsPage.tsx:302`）有两列标记 `secondary: true`——`ruleDetail`（阈值·区间·例外，`172`）与 `evidenceReferences`（来源与证据，`202`）——简洁视图默认隐藏这两列并显示「显示完整列」开关，完整视图全部显示（依据 `DataTable.tsx:52-56`、`85-99`）。`.krs-ruleset-grid`（`351`）在简洁视图由 `simple.css:136` 改为单列。
3. **是否接入分层组件**：Card 未接入；DataTable 已接入（`RuleSetsPage.tsx:302`，含 2 个 secondary 列 `172`、`202`）；TechnicalDetails 已接入（`164`、`190`、`319`、`373`、`397`、`416`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：本文件无直接 API 调用。目录与精确正文读取由 `GovernanceCatalogSection`（`pages/knowledgeShared.tsx:412`）承担，内部走 `listKnowledgeDefinitions`（`api/operations.ts:802`）与 `readExactGovernanceBody`（`knowledgeShared.tsx:288` → `readKnowledgeRelease` / `readKnowledgeRevision`）。无写命令。
5. **证据位置**：`apps/web/src/pages/RuleSetsPage.tsx:108-119`、`164`、`172`、`190`、`202`、`212`、`222`、`230-255`、`258`、`277`、`286-306`、`302`、`319`、`347-425`、`351`、`373`、`397`、`416`。

---

## apps/web/src/pages/RuleFactsReview.tsx

1. **用户可见功能**：运行事实复核编辑器。事实表逐行呈现输入与对象、值、来源、校验状态（`RuleFactsReview.tsx:394-402`、`405-500`）；可编辑时按值类型给出选择框 / 数字输入 / 文本域，并可填写修订依据（`421-467`）；「查看依据」展开证据行（`482-500`）；证据区按来源分组列出候选来源并可切换，正文给出语义摘录高亮或结构化取值（`118-300`）；来源目录分页（`265-287`）。修订入口：取消 / 从原候选重新修订、修订原因、保存修订（最多 50 项，`501-643`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`RuleFactsReview.tsx:388`）未加 `simpleDisclosure`，两种视图恒展开。事实表为手写 `<table className="ag-table rf-facts-table">`（`394`），不随视图模式隐藏列。「展开全文」与「查看依据」由本地状态控制，与视图模式无关。
3. **是否接入分层组件**：Card 已接入（`RuleFactsReview.tsx:388`）；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readRuleFactReview`（`api/operations.ts:5281`，调用点 `RuleFactsReview.tsx:130`、`159`、`187`）；写 `prepareRuleFactRevision`（`5315`，调用点 `605`）→ `sendRuleFactRevision`（`5337`，调用点 `631`），操作 ID `rule-facts.revise`。
5. **证据位置**：`apps/web/src/pages/RuleFactsReview.tsx:118`、`130`、`159`、`187`、`265-287`、`297`、`388`、`394`、`405-500`、`421-467`、`482-500`、`501-643`、`605`、`631`。

---

## apps/web/src/pages/RiskMatrixPage.tsx

1. **用户可见功能**：风险矩阵版本与分级区间只读页。目录（由 `GovernanceCatalogSection` 提供，`RiskMatrixPage.tsx:26`）选中矩阵后呈现矩阵版本标签、矩阵网格（可能性 P × 后果严重性 C 的分带区间与单元格等级，`72-128`）、分级图例（`37-47`）、矩阵与各等级标识的辅助详情（`49-59`）、关联对象（`61`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`RiskMatrixPage.tsx:37`）未加 `simpleDisclosure`，两种视图恒展开。矩阵网格为手写 `<table className="kmx-grid">`（`82`），不随视图模式隐藏列。`.kmx-layout` 规则在本文件未使用（该类名只出现在 `RiskMatrixPage.css:1`），`simple.css:135` 对应规则在本文件不生效。
3. **是否接入分层组件**：Card 已接入（`RiskMatrixPage.tsx:37`）；DataTable 未接入；TechnicalDetails 已接入（`49`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：本文件无直接 API 调用。目录与精确正文读取由 `GovernanceCatalogSection`（`pages/knowledgeShared.tsx:412`）承担，内部走 `listKnowledgeDefinitions`（`api/operations.ts:802`）与 `readExactGovernanceBody`（`knowledgeShared.tsx:288` → `readKnowledgeRelease` / `readKnowledgeRevision`）。无写命令。
5. **证据位置**：`apps/web/src/pages/RiskMatrixPage.tsx:13`、`19`、`26`、`28`、`37`、`47`、`49`、`59`、`61`、`72`、`82`。

---

## apps/web/src/pages/WarningCenterPage.tsx

1. **用户可见功能**：预警中心。KPI 概览（生效预警、开放任务、预警等级种类、统计时点，取自独立概览读面，`WarningCenterPage.tsx:157-169`）、按触发类型筛选（`179-193`）、预警列表（预警事项、预警等级、触发类型、确认状态、登记时间、关联任务，`52-140`）、行点击进入预警详情（`203-208`）、续页（`214-221`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`WarningCenterPage.tsx:177`）未加 `simpleDisclosure`，两种视图恒展开。唯一 `DataTable`（`201`）有一列 `secondary: true`——`triggerType`（触发类型，`95`）——简洁视图默认隐藏该列并提供「显示完整列」开关，完整视图显示（依据 `DataTable.tsx:52-56`、`85-99`）。预警等级列内的 `TechnicalDetails`（`89`）两视图一致。`.wc-kpis`（`157`）在简洁视图由 `simple.css:154` 改为自适应单列栅格。
3. **是否接入分层组件**：Card 已接入（`WarningCenterPage.tsx:177`）；DataTable 已接入（`201`，含 1 个 secondary 列 `95`）；TechnicalDetails 已接入（`89`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readWarningCatalog`（`api/operations.ts:3818`，调用点 `WarningCenterPage.tsx:39`）、`readWarningResponseOverview`（`3910`，调用点 `50`）。无写命令。
5. **证据位置**：`apps/web/src/pages/WarningCenterPage.tsx:31`、`39`、`50`、`52-140`、`89`、`95`、`150`、`157`、`157-169`、`177`、`179-193`、`201`、`203-208`、`214-221`。

---

## apps/web/src/pages/WarningTaskPage.tsx

1. **用户可见功能**：处置任务工作区。任务概览（措施状态、最新风险等级、风险主体、开立时间、关闭信息，`WarningTaskPage.tsx:351-484`）、关闭任务（输入关闭原因码后确认，`451-483`）、风险主线面板（`479`）、八环事实导航（预警→建议→人工决定→执行→预测→反馈→偏差→校准，`486-610`）、按环有界续页的关系引用列表与选中子记录正文（`511-610`）、人工决定正文（`703-748`）。关闭为独立人工操作，只表达停止后续预警归集（`283-303`、`436-449`）。
2. **两种视图模式下的呈现**：四个 `Card`（`WarningTaskPage.tsx:339`、`351`、`486`、`705`）均未加 `simpleDisclosure`，两种视图恒展开。八环内容由本地 `activeStep` 状态控制展开（`180-189`、`520-527`），与视图模式无关。风险主线面板与八环区不使用分层折叠件。
3. **是否接入分层组件**：Card 已接入（`WarningTaskPage.tsx:339`、`351`、`486`、`705`）；DataTable 未接入；TechnicalDetails 已接入（`444`、`548`、`724`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readWarningTask`（`api/operations.ts:4067`，调用点 `WarningTaskPage.tsx:110`）、`readRiskRecord`（`2436`，调用点 `124`）、`readWarningResponseResolve`（`4738`，调用点 `139`）、`readWarningTaskRelations`（`4115`，调用点 `189`）、`locateWarningResponseRecord`（`4161`，调用点 `217`）、`readWarningDecision`（`4213`，调用点 `706`）、`readAssessmentRecordCatalog`（`3325`，调用点 `653`）；写 `prepareWarningTaskClosure`（`4976`，调用点 `288`）→ `sendWarningTaskClosure`（`4994`，调用点 `414`），操作 ID `warning-response.close-task`。另有 `actionAvailability`（`2846`，调用点 `236`）取 `warning-response.close-task` 分支。
5. **证据位置**：`apps/web/src/pages/WarningTaskPage.tsx:76`、`110`、`124`、`139`、`189`、`217`、`236`、`283-303`、`288`、`323`、`339`、`351`、`414`、`436-449`、`444`、`451-483`、`479`、`486`、`511-610`、`520-527`、`548`、`577`、`653`、`671`、`675`、`678`、`682`、`688`、`690`、`703-748`、`706`、`724`。

---

## apps/web/src/pages/WarningDetailPage.tsx

1. **用户可见功能**：预警详情。确认状态与「确认预警」操作（`WarningDetailPage.tsx:207-266`）、预警结论（触发类型、风险等级、通知状态与正文说明，`281-359`）、关联风险记录检查器（完整视图同屏，`363-365`）、触发指标列表（`367-402`）、冻结阈值与触发事实（评估记录不可读时该块必展开，`404-457`）、通知登记（区分已记录意图与已登记投递，`459-496`）、追溯与重放引用（`498-580`）。版本解析后回填 URL（`77-89`）。
2. **两种视图模式下的呈现**：三个 `Card simpleDisclosure`——冻结阈值与触发事实（`WarningDetailPage.tsx:404-407`，`disclosureRequired={assessment.state.kind !== "ready"}`，评估不可读时简洁视图也必展开）、通知登记（`459`）、追溯与重放（`498`）——简洁视图默认折叠、完整视图恒展开。预警结论与触发指标两个 `Card`（`281`、`367`）恒展开。`<ViewModeInspector detail={riskRecordDetail} />`（`363`）只在完整视图渲染，简洁视图不呈现全链路追溯检查器（依据 `pages/InspectorPanel.tsx:64-70` 的 `inspectorVisibleForMode` 判定）。`.wd-summary`（`289`）与 `.wd-trigger-list`（`369`）在简洁视图由 `simple.css:148-149` 改为单列。
3. **是否接入分层组件**：Card 已接入（`WarningDetailPage.tsx:281`、`367`、`404`、`459`、`498`）；DataTable 未接入；TechnicalDetails 已接入（`389`、`439`、`500`）；ViewDisclosure 未接入（视图模式差异通过 `ViewModeInspector` 间接实现，本文件未直接引入 `ViewDisclosure`）。
4. **依赖的读面或写命令**：读 `readWarningResponseResolve`（`api/operations.ts:4738`，调用点 `WarningDetailPage.tsx:65`）、`readWarningRecord`（`3982`，调用点 `136`）、`readAssessmentRecord`（`3430`，调用点 `157`）、`readRiskRecord`（`2436`，调用点 `171`）；写 `prepareWarningAcknowledgement`（`4946`，调用点 `230`）→ `sendWarningAcknowledgement`（`4964`，调用点 `262`），操作 ID `warning-response.acknowledge`。另有 `actionAvailability`（`2846`，调用点 `185`）取 `warning-response.acknowledge` 分支。
5. **证据位置**：`apps/web/src/pages/WarningDetailPage.tsx:31`、`56`、`65`、`77-89`、`101`、`117`、`136`、`157`、`171`、`185`、`193`、`207-266`、`230`、`262`、`281`、`289`、`359`、`363-365`、`367`、`369`、`389`、`402`、`404-457`、`439`、`459`、`500`、`498-580`。

---

## apps/web/src/pages/responseShared.tsx

1. **用户可见功能**：处置域共享界面件与地址解析。关系种类与标签（`responseShared.tsx:41`、`54`）、风险主线分组键与分组函数（`72`、`88`）、措施状态与最新风险等级的标签与投影（`108`、`114`、`120`、`123`、`132`）、八环事实导航（`146`）、关系与子记录种类映射（`158`、`171`、`188`）、规范地址解析与构造（`251`、`266`、`302`、`330`）、旧地址模板与解析（`343`、`377`、`516`）、`ResponseRecordLink` 定位按钮（点击后才定位一次，失败给出提示，`434-514`）。
2. **两种视图模式下的呈现**：无 JSX 布局，仅一个定位按钮与提示文本（`responseShared.tsx:486-513`），两种视图一致。`ResponseRecordLink` 自带 `ar-chip` 样式，不随视图模式变化。
3. **是否接入分层组件**：Card 未接入；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `locateWarningResponseRecord`（`api/operations.ts:4161`，调用点 `responseShared.tsx:467`），仅在用户点击时触发一次；无写命令。另用 `clientError`（`api/client.ts`）作契约错误。
5. **证据位置**：`apps/web/src/pages/responseShared.tsx:30`、`38`、`41`、`54`、`72`、`88`、`105`、`108`、`114`、`120`、`123`、`132`、`146`、`158`、`171`、`188`、`251`、`266`、`302`、`330`、`343`、`377`、`434`、`467`、`516`。

---

## apps/web/src/pages/ResponseTasksPage.tsx

1. **用户可见功能**：处置任务目录。按措施状态筛选（全部 / 持续归集 / 已停止归集，`ResponseTasksPage.tsx:156-172`）、按精确风险输入分组为风险主线（组标题、风险输入引用、空间范围，`191-224`）、每组一张任务表（处置任务、措施状态、空间范围、关联预警数、登记时间，`52-134`）、展开「查看风险主线」显示风险主线面板（`230`）、本页条目数说明与续页（`176`、`245-249`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`ResponseTasksPage.tsx:153`）未加 `simpleDisclosure`，两种视图恒展开。唯一 `DataTable`（`225`）无 `secondary` 列，简洁视图不隐藏列。风险主线分组容器是手写 `<section className="ar-card">`（`191`），展开 / 收起由本地 `selectedMainline` 状态控制（`205-212`），与视图模式无关。
3. **是否接入分层组件**：Card 已接入（`ResponseTasksPage.tsx:153`）；DataTable 已接入（`225`，无 secondary 列）；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readWarningTaskCatalog`（`api/operations.ts:3863`，调用点 `ResponseTasksPage.tsx:47`）。无写命令。
5. **证据位置**：`apps/web/src/pages/ResponseTasksPage.tsx:39`、`47`、`52-134`、`138`、`153`、`156-172`、`176`、`191`、`191-224`、`205-212`、`225`、`230`、`245-249`。

---

## apps/web/src/pages/ResponseRecordEntryPage.tsx

1. **用户可见功能**：处置子记录入口。五类旧地址永久精确解析与定位：记录类旧地址先解析自身版本再定位任务归属，有任务链时 replace 到规范承载地址，合法独立来源保留原地址只回填版本（`ResponseRecordEntryPage.tsx:34-166`）。解析结果卡（列出解析到的引用，`198-218`）、纯登记入口提示（`220-223`）、记录正文容器（按关系类别渲染共享正文组件，`225-240`、`245-263`）、非法选择的「无法定位」提示（`168-172`）。
2. **两种视图模式下的呈现**：四个 `Card`（`ResponseRecordEntryPage.tsx:168`、`198`、`220`、`225`）均未加 `simpleDisclosure`，两种视图恒展开。正文内容由被内嵌的共享正文组件决定，其内部差异见各组件条目。
3. **是否接入分层组件**：Card 已接入（`ResponseRecordEntryPage.tsx:168`、`198`、`220`、`225`）；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readWarningResponseResolve`（`api/operations.ts:4738`，调用点 `ResponseRecordEntryPage.tsx:50`）、`locateWarningResponseRecord`（`4161`，调用点 `91`）。无写命令。
5. **证据位置**：`apps/web/src/pages/ResponseRecordEntryPage.tsx:34`、`50`、`91`、`164`、`168`、`168-172`、`183`、`193`、`198`、`198-218`、`220`、`220-223`、`225`、`225-240`、`245-263`、`252`、`254`、`256`、`258`、`260`。

---

## apps/web/src/pages/ResponseRecommendationSection.tsx

1. **用户可见功能**：正式处置建议正文与采纳 / 拒绝。措施实施顺序（`ResponseRecommendationSection.tsx:205-217`）、建议状态与所属任务（`218-232`）、目标指标与现场资源工序约束（`231-252`）、三项确定性校验（触发指标一致性 / 规范合规性 / 现场资源与工序可执行性，`254-284`）、人工决定（结论、决定时间、后续路径，`286-317`）、采纳 / 拒绝（先选执行前监测快照再分别确认，`319-379`）。执行前监测快照沿地址保留，切换上下文即清空（`70-80`）。
2. **两种视图模式下的呈现**：五个 `Card`（`ResponseRecommendationSection.tsx:198`、`231`、`254`、`286`、`319`）未加 `simpleDisclosure`，恒展开；`<Card simpleDisclosure title="追溯与重放">`（`381`）在简洁视图默认折叠、完整视图恒展开。校验表为手写 `<table className="data-table">`（`258`），不随视图模式隐藏列。`.ar-two-col`（`232`）在简洁视图由 `simple.css:146` 改为单列。
3. **是否接入分层组件**：Card 已接入（`ResponseRecommendationSection.tsx:198`、`231`、`254`、`286`、`319`、`381`）；DataTable 未接入；TechnicalDetails 已接入（`383`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readResponseRecommendation`（`api/operations.ts:4321`，调用点 `ResponseRecommendationSection.tsx:91`）；写 `prepareRecommendationDecision`（`5012`，调用点 `134`）→ `sendRecommendationDecision`（`5040`，调用点 `347` 采纳、`373` 拒绝），操作 ID `warning-response.adopt-recommendation`。另有 `actionAvailability`（`2846`，调用点 `98`）。
5. **证据位置**：`apps/web/src/pages/ResponseRecommendationSection.tsx:54`、`70-80`、`91`、`98`、`134`、`180`、`198`、`205-217`、`218-232`、`231`、`232`、`254`、`258`、`286`、`319`、`347`、`373`、`381`、`383`。

---

## apps/web/src/pages/ResponseExecutionSection.tsx

1. **用户可见功能**：执行登记与反馈登记。监测选择器（列监测序列 → 选精确快照，`ResponseExecutionSection.tsx:66-205`）、证据选择器（资料目录 → 资料段，`226-408`）、登记执行（选执行来源：已采纳建议 / 独立行动（已发布措施）；选正式建议或已发布措施；选执行时间、证据，`709-903`）、执行记录与反馈（执行引用、来源、发生时间、证据数，`928-962`）、登记反馈输入（反馈资料、处置后监测、实际评估记录、反馈时间，`968-1108`）、已登记反馈列表与「登记反馈」（`1110-1180`）。命令身份按输入内容缓存，同一输入复用 commandId（`419-427`）。
2. **两种视图模式下的呈现**：两个 `Card`（`ResponseExecutionSection.tsx:709`、`928`）未加 `simpleDisclosure`，恒展开。六处 `TechnicalDetails`（`287`、`346`、`719`、`950`、`959`、`1033`）两视图一致。`.ar-two-col`（`721`、`967`）在简洁视图由 `simple.css:146` 改为单列。
3. **是否接入分层组件**：Card 已接入（`ResponseExecutionSection.tsx:709`、`928`）；DataTable 未接入；TechnicalDetails 已接入（`287`、`346`、`719`、`950`、`959`、`1033`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `listMonitoringSeries`（`api/operations.ts:407`，调用点 `ResponseExecutionSection.tsx:80`）、`readMonitoringSeriesDetail`（`444`，调用点 `91`）、`listSourceCatalog`（`268`，调用点 `237`）、`readSourceSegments`（`579`，调用点 `244`）、`readFeedbackArtifactCatalog`（`3716`，调用点 `449`）、`readExecutionRecord`（`4502`，调用点 `456`）、`locateWarningResponseRecord`（`4161`，调用点 `468`）、`readWarningResponseResolve`（`4738`，调用点 `490`）、`readWarningTask`（`4067`，调用点 `499`）、`readWarningTaskRelations`（`4115`，调用点 `506`）、`readResponseRecommendation`（`4321`，调用点 `519`）、`listKnowledgeDefinitions`（`802`，调用点 `526`）、`readAssessmentRecordCatalog`（`3325`，调用点 `541`）；写 `prepareExecutionRecord`（`5062`，调用点 `592`）→ `sendExecutionRecord`（`5092`，调用点 `905`）、`prepareResponseFeedback`（`5101`，调用点 `630`）→ `sendResponseFeedback`（`5125`，调用点 `1163`）。另有 `actionAvailability`（`2846`，调用点 `881`、`1139`）。
5. **证据位置**：`apps/web/src/pages/ResponseExecutionSection.tsx:55`、`66`、`66-205`、`80`、`91`、`226-408`、`237`、`244`、`287`、`346`、`419-427`、`449`、`456`、`468`、`490`、`499`、`506`、`519`、`526`、`541`、`592`、`630`、`709`、`721`、`878`、`881`、`905`、`928`、`950`、`959`、`967`、`968`、`1033`、`1110`、`1136`、`1139`、`1163`。

---

## apps/web/src/pages/ResponseFeedbackSection.tsx

1. **用户可见功能**：反馈正文。反馈登记（反馈引用、执行记录、处置后监测快照、反馈工件、实际评估记录、反馈时间、预测可用性，`ResponseFeedbackSection.tsx:84-124`）、公共偏差记录（带精确引用与记录正文；不可用时给出原因与重试，`127-151`）、计算偏差解释（只读，字段平铺，`153-171`）、校准建议列表与续页（校准，`172-205`）。
2. **两种视图模式下的呈现**：两个 `Card`（`ResponseFeedbackSection.tsx:84`、`172`）未加 `simpleDisclosure`，恒展开。偏差解释以 `<dl>` 平铺，无折叠件。`.ar-two-col`（`126`）在简洁视图由 `simple.css:146` 改为单列。
3. **是否接入分层组件**：Card 已接入（`ResponseFeedbackSection.tsx:84`、`172`）；DataTable 未接入；TechnicalDetails 未接入（版本引用经共享件 `VersionRefText` 间接使用 `TechnicalDetails`，本文件未直接引入）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readFeedbackRecord`（`api/operations.ts:4562`，调用点 `ResponseFeedbackSection.tsx:57`）。无写命令。
5. **证据位置**：`apps/web/src/pages/ResponseFeedbackSection.tsx:45`、`57`、`75`、`84`、`84-124`、`126`、`127-151`、`153-171`、`172`、`172-205`。

---

## apps/web/src/pages/ResponseForecastSection.tsx

1. **用户可见功能**：效果预测正文。预测登记（预测引用、关联建议、路由决定、预测运行、输入快照、冻结评估依据、执行前监测快照、基准评估记录、预测策略，`ResponseForecastSection.tsx:69-114`）、预测方法（方法、目标指标、单位、预测步长，`116-131`）、预测结果（可用时给出预测值与预测 P/C/等级，不可用时只给原因码，`133-176`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`ResponseForecastSection.tsx:69`）未加 `simpleDisclosure`，恒展开。预测方法与结果以共享 `FieldCard` 双栏呈现（`116`、`133`），`.ar-two-col`（`115`）在简洁视图由 `simple.css:146` 改为单列。
3. **是否接入分层组件**：Card 已接入（`ResponseForecastSection.tsx:69`）；DataTable 未接入；TechnicalDetails 未接入（版本引用经共享件 `VersionRefText` 间接使用 `TechnicalDetails`，本文件未直接引入）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readEffectForecast`（`api/operations.ts:4428`，调用点 `ResponseForecastSection.tsx:39`）。无写命令。
5. **证据位置**：`apps/web/src/pages/ResponseForecastSection.tsx:32`、`39`、`61`、`69`、`69-114`、`115`、`116`、`116-131`、`133`、`133-176`。

---

## apps/web/src/pages/ResponseCalibrationSection.tsx

1. **用户可见功能**：校准建议正文与复核决定。校准建议（理由、状态、校准目标、治理结果、决定口径，`ResponseCalibrationSection.tsx:291-313`）、变化内容与逐项校验（按变化种类给出标题与明细，`315-341`）、证据与冻结策略（证据引用、模型/提示/工具/预算策略冻结情况，`343-372`）、复核决定（读取复核任务并选择已登记的整体决定，`374-401`）、三条独立分支命令：记录拒绝 / 记录退回 / 创建治理草案（各自确认，`403-515`）、追溯与重放引用（`516-612`）。
2. **两种视图模式下的呈现**：五个 `Card`（`ResponseCalibrationSection.tsx:291`、`315`、`343`、`374`、`516`）均未加 `simpleDisclosure`，恒展开。变化摘要与命令分支以共享 `FieldCard` 双栏呈现（`403`、`476`），`.ar-two-col`（`402`）在简洁视图由 `simple.css:146` 改为单列。
3. **是否接入分层组件**：Card 已接入（`ResponseCalibrationSection.tsx:291`、`315`、`343`、`374`、`516`）；DataTable 未接入；TechnicalDetails 已接入（`518`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readCalibrationSuggestion`（`api/operations.ts:4650`，调用点 `ResponseCalibrationSection.tsx:177`）、`readReviewTaskDetail`（`api/agentAuditOperations.ts:735`，调用点 `192`）；写 `prepareCalibrationGovernanceDraft`（`api/operations.ts:5193`，调用点 `212`）→ `sendCalibrationGovernanceDraft`（`5213`，调用点 `509`）、`prepareCalibrationReviewOutcome`（`5146`，调用点 `217`）→ `sendCalibrationReviewOutcome`（`5167`，调用点 `436`、`469`）。另有 `actionAvailability`（`2846`，调用点 `265`、`269`）。
5. **证据位置**：`apps/web/src/pages/ResponseCalibrationSection.tsx:160`、`177`、`192`、`212`、`217`、`265`、`269`、`285`、`291`、`291-313`、`315`、`315-341`、`343`、`343-372`、`374`、`374-401`、`402`、`403`、`403-515`、`407`、`436`、`441`、`469`、`476`、`481`、`509`、`516`、`518`、`516-612`。

---

## apps/web/src/pages/ResponseRiskMainlineSection.tsx

1. **用户可见功能**：风险主线面板。三段事实各自呈现、各自失败：同风险处置任务列表（含措施状态与关联预警数，`ResponseRiskMainlineSection.tsx:145-198`）、同风险已登记预警列表（含等级、触发类型、确认状态，`199-265`）、最新风险等级（取该风险输入最新一条已登记评估记录的冻结落点，`266-292`）。每段各自有界续页（`43-77`、`185`、`255`）。面板末尾给出当前处置任务引用（`294-299`）。
2. **两种视图模式下的呈现**：本文件不使用 `Card` / `DataTable` / `TechnicalDetails` / `ViewDisclosure`。面板容器是手写 `<section className="ar-card">`（`139`），三段用 `<h3 className="ar-card-title">` / `<h4>` 标题，恒展开。翻页由本地游标状态控制，与视图模式无关。
3. **是否接入分层组件**：Card 未接入；DataTable 未接入；TechnicalDetails 未接入；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：读 `readWarningTaskCatalog`（`api/operations.ts:3863`，调用点 `ResponseRiskMainlineSection.tsx:107`）、`readWarningCatalog`（`3818`，调用点 `116`）、`readAssessmentRecordCatalog`（`3325`，调用点 `124`）。无写命令。
5. **证据位置**：`apps/web/src/pages/ResponseRiskMainlineSection.tsx:43`、`43-77`、`82`、`107`、`116`、`124`、`139`、`145-198`、`151`、`185`、`199-265`、`201`、`255`、`266-292`、`268`、`294-299`。

---

## apps/web/src/pages/MeasureLibraryPage.tsx

1. **用户可见功能**：处置措施库只读页。统计条（措施项数、覆盖风险事件数、处置步骤数，`MeasureLibraryPage.tsx:55-69`）、措施项表（适用风险事件、适用条件（工法/地层/阶段）、触发类型、处置步骤、资源约束、证据要求、禁忌，`78`、`88-124`）、措施标识辅助详情（`80-86`）、关联对象（`88`）。
2. **两种视图模式下的呈现**：唯一 `Card`（`MeasureLibraryPage.tsx:71`）未加 `simpleDisclosure`，恒展开。唯一 `DataTable`（`78`）无 `secondary` 列，简洁视图不隐藏列。空版本时显示「该版本不含措施项」（`76`）。
3. **是否接入分层组件**：Card 已接入（`MeasureLibraryPage.tsx:71`）；DataTable 已接入（`78`，无 secondary 列）；TechnicalDetails 已接入（`80`）；ViewDisclosure 未接入。
4. **依赖的读面或写命令**：本文件无直接 API 调用。目录与精确正文读取由 `GovernanceCatalogSection`（`pages/knowledgeShared.tsx:412`）承担，内部走 `listKnowledgeDefinitions`（`api/operations.ts:802`）与 `readExactGovernanceBody`（`knowledgeShared.tsx:288` → `readKnowledgeRelease` / `readKnowledgeRevision`）。无写命令。
5. **证据位置**：`apps/web/src/pages/MeasureLibraryPage.tsx:22`、`28`、`35`、`49`、`55-69`、`71`、`72`、`76`、`78`、`80`、`80-86`、`88`、`88-124`。

---

## apps/web/src/pages/ReportExportPage.tsx

1. **用户可见功能**：报告导出。报告范围策略选择（单选策略、内容类型、页/条/字节上限，`ReportExportPage.tsx:340-404`）、报告来源选择（从历史报告带入或由总览任务记录带入，`407-450`）、生成报告（确认后生成并登记审计记录，`452-540`）、报告范围预览（登记时点、本页条目数、更多内容、工程规则依据，`542-690`）、历史报告列表与下载（真实 JSON 下载，文件名由服务端给定，`692-744`）、报告内容说明（`746-763`）。来源由 URL 三键 `sourceKind/sourceId/sourceVersion` 固定，不合法时整页拒绝（`100-107`、`144`）。预览、下载、生成各自使用请求序号与 AbortController，迟到响应不覆盖新上下文（`153-175`、`185-191`、`222-230`）。
2. **两种视图模式下的呈现**：两个 `ViewDisclosure`——历史报告（`ReportExportPage.tsx:694`，`required` 在历史未就绪 / 下载失败 / 已下载时为真，故这些状态下简洁视图也必展开）、报告内容说明（`746`）——简洁视图默认折叠、完整视图恒展开。页面主体使用 `<section className="au-card">` 而非 `Card`。唯一 `DataTable`（`715`）有一列 `secondary: true`——`technical`（核对，`285`）——简洁视图默认隐藏并提供「显示完整列」开关，完整视图显示（依据 `DataTable.tsx:52-56`、`85-99`）。策略表为手写 `<table className="au-table">`（`348`）。预览区 `rv-field-grid`（`580`）在简洁视图由 `simple.css:144` 改为单列。
3. **是否接入分层组件**：Card 未接入（使用 `au-card` 区块）；DataTable 已接入（`ReportExportPage.tsx:715`，含 1 个 secondary 列 `285`）；TechnicalDetails 已接入（`291`、`383`、`439`、`525`、`541`、`606`、`650`）；ViewDisclosure 已接入（`694`、`746`）。
4. **依赖的读面或写命令**：读 `readReportPolicies`（`api/agentAuditOperations.ts:889`，调用点 `ReportExportPage.tsx:55`）、`readReportHistory`（`1082`，调用点 `136`）、`readReportPreview`（`928`，调用点 `193`）、`downloadReportArtifact`（`983`，调用点 `233`）；另用本地 `readReferenceTriple`（`pages/knowledgeShared.tsx:380`，调用点 `ReportExportPage.tsx:92`）解析来源三键。写 `prepareReportExport`（`agentAuditOperations.ts:1035`，调用点 `468`）→ `sendReportExport`（`1060`，调用点 `501`），操作 ID `projection.export`。
5. **证据位置**：`apps/web/src/pages/ReportExportPage.tsx:55`、`82`、`92`、`100-107`、`136`、`144`、`153-175`、`185-191`、`193`、`222-230`、`233`、`285`、`291`、`326`、`340-404`、`348`、`383`、`407-450`、`439`、`452-540`、`456`、`468`、`501`、`525`、`541`、`542-690`、`580`、`606`、`650`、`692-744`、`694`、`695`、`715`、`746`、`746-763`。

---

## 本组未接入分层组件的文件清单

以下文件在本组 29 个文件中**未使用任何一项**分层组件（Card / DataTable / TechnicalDetails / ViewDisclosure）：

| 文件 | 说明 |
| --- | --- |
| `apps/web/src/pages/assessmentShared.tsx` | 纯函数与常量模块，无 JSX 渲染。 |
| `apps/web/src/pages/responseShared.tsx` | 处置域共享常量、地址解析与定位按钮，无分层组件。 |
| `apps/web/src/pages/AssessmentMatrixPage.tsx` | 仅用 `PageStateView` / `SectionTabs` / 共享件 `FieldCard`；矩阵正文委托 `AssessmentMatrixSection`。 |
| `apps/web/src/pages/ResponseRiskMainlineSection.tsx` | 使用手写 `<section className="ar-card">`（:139）而非 `Card`；其余三项均未接入。 |

仅接入部分分层组件（缺某一或多项）的文件，登记如下：

| 文件 | Card | DataTable | TechnicalDetails | ViewDisclosure |
| --- | --- | --- | --- | --- |
| assessmentShared.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| assessmentResponseShared.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| AssessmentStartSection.tsx | 已接入 | 未接入 | 已接入 | 已接入 |
| AssessmentSourceFields.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| AssessmentRunPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| AssessmentRecordPage.tsx | 已接入 | 未接入 | 已接入 | 已接入 |
| AssessmentRecordsPage.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| AssessmentMatrixPage.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| AssessmentMatrixSection.tsx | 未接入 | 未接入 | 已接入 | 未接入 |
| AssessmentScoringReview.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| PendingAssessmentPage.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| IndicatorConfigurationPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| RuleSetsPage.tsx | 未接入 | 已接入 | 已接入 | 未接入 |
| RuleFactsReview.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| RiskMatrixPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| WarningCenterPage.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| WarningTaskPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| WarningDetailPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| responseShared.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| ResponseTasksPage.tsx | 已接入 | 已接入 | 未接入 | 未接入 |
| ResponseRecordEntryPage.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| ResponseRecommendationSection.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| ResponseExecutionSection.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| ResponseFeedbackSection.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| ResponseForecastSection.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| ResponseCalibrationSection.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| ResponseRiskMainlineSection.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| MeasureLibraryPage.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| ReportExportPage.tsx | 未接入 | 已接入 | 已接入 | 已接入 |

---

## 本组盘点中的「未确认」事项

1. `AssessmentScoringReview.tsx` 与 `RuleFactsReview.tsx` 由复核页（不在本组范围）承载，其在整体页面中的容器是否另有视图模式折叠逻辑，**未确认**（本组范围外）。
2. `IndicatorConfigurationPage.tsx`、`RuleSetsPage.tsx`、`RiskMatrixPage.tsx`、`MeasureLibraryPage.tsx` 的正文经共享件 `GovernanceCatalogSection` 读取；该共享件内部是否有视图模式相关渲染，**未确认**（共享件 `pages/knowledgeShared.tsx` 不在本组范围，本次只读确认其不引入 `useViewMode`）。
3. `AssessmentStartSection.tsx` 的 `ViewDisclosure` 标题文案与折叠语义由 `ViewDisclosure.tsx:37-46` 决定，本次未逐条核对 `summary` 属性的渲染细节，**未确认**。
4. 各文件所依赖的 API 读函数与写命令的后端语义（返回字段、失败模式）**未确认**，本次只核对前端调用点与函数定义位置。
