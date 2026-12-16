# 旧功能盘点 A 组：识别与范围域页面

Type: asset
Status: resolved
Scope: 票据 08「旧功能盘点：页面 × 功能 × 现状证据」A 组
Range: apps/web/src/pages/identification/、apps/web/src/pages/scope/ 全部 .tsx，以及 apps/web/src/pages 下 17 个指定文件，共 20 个文件

> 本册是票据 08 的盘点资产，随票据 08 结案；保留、重排或退役的裁定由票据 09 做。

本文件只登记事实，不判断保留或退役。裁定由票据 09 做。

## 盘点方法与视图模式事实基线

- 视图模式来源：apps/web/src/app/viewMode.tsx。模式为 `simple | full`；账号无本地偏好时，系统管理员为 `full`，其余账号为 `simple`（viewMode.tsx:47-56）。
- 分层组件中只有两个按模式分支：
  - `ViewDisclosure`（apps/web/src/components/ViewDisclosure.tsx:19-24、43-59）：完整视图恒展开且折叠标题隐藏（heading `hidden={!collapsible && mode === "full"}`，ViewDisclosure.tsx:52）；简洁视图显示标题、内容默认收起，可点击展开；`required` 强制展开；`lazy` 在首次展开前不挂载子节点。
  - `DataTable`（apps/web/src/components/DataTable.tsx:43-44、78-85）：只有列为 `secondary` 时，简洁视图才隐藏该列并给出「显示完整列」开关。本组 20 个文件没有任何 `secondary` 列定义，因此表格列在两种模式下一致。
- apps/web/src/theme/simple.css 只改字号、行高、控件最小高度、表格行高、页面内边距、顶栏与导航布局，并把若干并列栏改为单列（simple.css:1-3 注释、55-70 表格行高、133-157 并列栏与统计栅格）。该文件没有任何 `display:none` 规则，不隐藏业务内容。
- 除上述两个组件外，apps/web/src/components 下其余组件都不读 `useViewMode`（对 components 目录检索 `useViewMode|data-view-mode` 仅命中 DataTable.tsx:3、43 与 ViewDisclosure.tsx:2、43）。

---

## apps/web/src/pages/identification/ScopedIdentificationPage.tsx

1. **用户可见功能**
   - 页头标题「风险记录」与副标题「按当前范围阅读已验收入库的风险记录」（ScopedIdentificationPage.tsx:285-289）；识别域四页签（SectionTabs，:291）。
   - 只读范围说明：工程、评估单元、本次工序三项；选中评估单元时显示「记录清单未按当前评估单元收窄」（:122-166）。
   - 识别批次区：本次批次／历史批次分组列表（HistoryBatchList），条目显示状态、阶段、启动时间与触发原因；可翻页（返回首屏／下一页），:296-333。
   - 「更多筛选」折叠区：按验收方式筛选（全部／自动验收／人工复核验收），:341-378。
   - 风险记录卡片列表：卡片标题为风险事件摘要，摘要给出置信度依据、工序、验收方式、置信度、现行／已被取代（RiskCard，:388-420）；点击卡片标题打开风险记录详情抽屉（RiskDetailDrawer，:442-448）。
   - 记录分页：返回首屏／下一页（:417-435）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`。唯一模式敏感点是「更多筛选」用的 `ViewDisclosure`（:343）：完整视图恒展开且标题隐藏；简洁视图默认收起，只显示折叠标题与当前筛选摘要，用户点击标题才展开筛选下拉。
   - 其余内容（范围说明、批次列表、记录卡片、分页）在两种模式下完全一致；只有 simple.css 的密度规则（控件高度、行高、页面内边距）不同。
3. **是否接入分层组件**
   - Card：已接入（:388）。
   - DataTable：未接入（用 `<ul className="risk-card-list">` 卡片列表，:389-420，无 DataTable 导入）。
   - TechnicalDetails：未直接接入（本文件无导入；卡片与批次列表内部各自渲染 TechnicalDetails）。
   - ViewDisclosure：已接入（:6、343）。
4. **依赖的读面或写命令**
   - 读：`listRiskRecords`（定义 apps/web/src/api/operations.ts:2338，调用 :213）；`listIdentificationRuns`（定义 apps/web/src/api/operations.ts:2007，调用 :234）。
   - 写命令：无（批次选择、筛选、分页均为页面局部状态，不写回服务端）。
5. **证据位置**：apps/web/src/pages/identification/ScopedIdentificationPage.tsx:6、64、76、115、122、213、234、285-291、296-333、341-378、388-448。

---

## apps/web/src/pages/scope/ScopeUnitsPage.tsx

1. **用户可见功能**
   - 页头「单元与工序」与副标题「评估单元的业务字段与维护入口，以及已发布工序模型」（ScopeUnitsPage.tsx:133-138）。
   - 上半区「评估单元」：按 URL 参数 `revision`／`scope`／`scopeVersion` 定位空间区段，参数不可定位或不成套时给出错误说明且不回落当前修订（:139-158）；正常时渲染 `SpatialScopeUnits`（:153-158）。
   - 下半区「工序模型」：显式给出 `release`+`releaseVersion` 时只读该精确发布版本，缺项／重复／错版／类型不符一律按 NOT_FOUND 拒绝且不回落到当前发布集合；未显式选择时读当前发布集合中的 `process-model` 成员（:35-64）；治理空态显示「当前工程无已发布工序模型版本（治理空态）」（:95-102）；正文由 `ProcessModelContent` 渲染（:106-121）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，因此两种模式内容一致。
   - 差异只来自 simple.css：单元字段列表（子组件 `.pjwf-facts`，SpatialScopeUnits.tsx:207、875）在简洁视图下改为单列。
3. **是否接入分层组件**
   - Card：已接入（:98、106、152、159）。
   - DataTable：未接入。
   - TechnicalDetails：未直接接入（由子组件 `SpatialScopeUnits` 渲染，SpatialScopeUnits.tsx:256）。
   - ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readKnowledgeRelease`（定义 apps/web/src/api/operations.ts:1684，调用 :47、:61）；`readCurrentReleaseSet`（定义 apps/web/src/api/operations.ts:1769，调用 :58）。
   - 写命令：无（评估单元维护命令由 `SpatialScopeUnits` 承接）。
5. **证据位置**：apps/web/src/pages/scope/ScopeUnitsPage.tsx:12-13、35-64、95-121、133-158。

---

## apps/web/src/pages/scope/SpatialScopeUnits.tsx

1. **用户可见功能**
   - 「评估单元」卡：按授权空间范围与当前区段业务修订汇总单元行，每行显示名称、场地、里程（米或 K 桩号）、三维适用性（施工方法／地层条件／工序阶段）、状态；字段缺项整项缺席，不以技术标识代替业务名称（UnitCard，:191-279；行模型 `unitRowsFor`，:141-176）。
   - 单元行操作：「设为当前范围」按钮（经页面级上下文动作入口派发，:266-270）与「维护修订／建立业务修订」链接（:272-275）。
   - 「加载更多区段业务修订」与「加载更多空间范围」续页（:412-426）。
   - 「单元业务修订」卡：区段名称、工点位置、起止里程、区段状态、父范围、施工方法／地层条件／工序阶段覆盖、生效／失效时间表单；字段级错误与错误汇总（:588-606、:918-924）；「确认追加空间区段修订」经确认流程提交（:924-962）；地址指向历史工程或历史空间版本时本节只读（:356、:911-915）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，两种模式内容一致。
   - simple.css 影响：字段列表 `.pjwf-facts` 在简洁视图下为单列（:207、:875）；表单字段与按钮密度随 simple.css 调整。
3. **是否接入分层组件**
   - Card：已接入（:379、:429、:433）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（:8、:256）。
   - ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readEngineeringWorkspaceContext`（定义 apps/web/src/api/engineeringWorkspace.ts:173，调用 :300、:479、:559）；`listWorkspaceSpatialScopes`（定义 apps/web/src/api/engineeringWorkspace.ts:388，调用 :319）；`listEngineeringWorkspaceSpatialRevisions`（定义 apps/web/src/api/engineeringWorkspace.ts:284，调用 :325）。
   - 读面辅助纯函数：`currentSpatialRevisionByScope`（engineeringWorkspace.ts:93）、`spatialRevisionBelongsToProjectRevision`（engineeringWorkspace.ts:113）、`spatialRevisionSelectionLabel`（engineeringWorkspace.ts:126）。
   - 写命令：`prepareEngineeringWorkspaceRevision`（定义 apps/web/src/api/engineeringWorkspace.ts:322，调用 :621）；`sendEngineeringWorkspaceRevision`（定义 apps/web/src/api/engineeringWorkspace.ts:338，调用 :957）；范围切换经 `useScopeAction` 派发上下文动作 `spatial-scope-selected`（:182-186、:292、:358-361）。
5. **证据位置**：apps/web/src/pages/scope/SpatialScopeUnits.tsx:8、32、141-176、182-186、191-279、281-441、452-962。

---

## apps/web/src/pages/identificationShared.tsx

1. **用户可见功能**
   - 本文件不是页面，是识别域共享常量与呈现辅助：识别域四页签 `identificationTabs`（:4）；六条规范地址的业务标题 `IDENTIFICATION_ROUTE_TITLES`（:15）；I0–I9 阶段中文标签 `STAGE_LABEL`（:35）；运行状态标签与色调 `RUN_STATUS_LABEL`／`RUN_STATUS_TONE`（:48、:58）；终态集合 `TERMINAL_RUN_STATUSES`（:68）；状态标签组件 `RunStatusTag`（:73，未知取值如实显示原文）；验收方式标签（:81）；复核类型标签（:86）；工序名称缺省说明（:98）；置信度形成依据标签（:105）；记录效力标签「现行／已被取代」（:111）；批次分组标签（:116）；范围收窄提示文案（:126）；合并组状态标签与色调（:128、:134）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，渲染的唯一组件 `StatusTag` 也不按模式分支，两种模式呈现完全一致。
3. **是否接入分层组件**
   - Card：未接入；DataTable：未接入；TechnicalDetails：未接入；ViewDisclosure：未接入。仅使用 `StatusTag`（:1）。
4. **依赖的读面或写命令**
   - 无读面、无写命令（纯常量与标签渲染）。
5. **证据位置**：apps/web/src/pages/identificationShared.tsx:1、4、15、35、48、58、68、73、81、86、98、105、111、116、126、128、134。

---

## apps/web/src/pages/IdentificationRunsPage.tsx

1. **用户可见功能**
   - 页头「识别任务」与副标题「按启动时间倒序查看当前工程的风险识别任务」（IdentificationRunsPage.tsx:105-118）；识别域四页签（:111）。
   - 「识别任务」卡右上角：状态筛选下拉（全部状态 + 7 个运行状态，取值来自既有状态词表，:19-23、:125）与本页条数。
   - 表格四列：识别任务（触发原因、启动时间、「在风险记录中查看」链接，:37-52）、状态、当前阶段、验收结果（验收／待复核／拒收计数，:69-79）。
   - 点行进详情（:149-158）；返回首屏／下一页（:162-181）；卡内「编号与版本」列出任务标识、阶段、启动时间、启动账号（:183-199）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式内容一致。
   - `DataTable` 会读模式，但本页没有任何 `secondary` 列（:35-81 全部列未标 secondary），因此两模式下列集合相同、也无「显示完整列」开关。
   - `TechnicalDetails` 是原生 `<details>`，两模式都默认收起。
   - simple.css 只调整表格行高与控件密度。
3. **是否接入分层组件**
   - Card：已接入（:120）；DataTable：已接入（:4、:146）；TechnicalDetails：已接入（:7、:183）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`listIdentificationRuns`（定义 apps/web/src/api/operations.ts:2007，调用 :88）。
   - 写命令：无（状态筛选与游标为页面局部状态）。
5. **证据位置**：apps/web/src/pages/IdentificationRunsPage.tsx:4、7、19-23、35-81、105-118、120-199。

---

## apps/web/src/pages/IdentificationRunPage.tsx

1. **用户可见功能**
   - 页头「识别任务详情」+ 副标题（运行时间或通用说明）+ 运行状态与当前阶段标签（IdentificationRunPage.tsx:221-247）。
   - 「当前等待」卡：等待类型说明（知识准备／人工复核／智能助手任务／工程规则核查／用户确认／人工决定／业务准备缺项）、待核查工序列表，等待为人工复核时给出「打开复核」链接（:273-301、:57-80）。
   - 等待类型为 `agent-task` 且任务类型为 `rule-fact-extraction` 时，插入规则事实续办控件 `RuleFactRunContinuation`（:313-317）。
   - 「阶段推进」卡：I0–I9 阶段条 `StageBar`，失败阶段与错误码、自动刷新暂停提示与刷新按钮、启动时间；有版本时给出「查看该识别任务的最新进展」链接（:321-377）。
   - 「工序执行状态」卡：工序节点、工作项序号、状态（待核查／运行状态）、失败环节（:379-403）。
   - 「验收结果」卡：合并结果序号、归集状态、验收方式（:405-425）。
   - 「相关任务」卡：智能助手任务与复核任务条目、复核类型、「查看复核任务」与「前往复核队列」链接（:427-480）。
   - 「本次结果」卡：计划／完成／失败／零结果计数，验收／待复核／拒收计数，已入库风险记录、待复核组、拒收组链接（:482-556）。
   - 自动轮询刷新：5 秒一次、最多 6 次，页面隐藏或终态时停止（:36-37、:176-206）。
2. **两种视图模式下的呈现**
   - 本文件不直接读 `useViewMode`，但「相关任务」卡使用了 `Card` 的 `simpleDisclosure` 属性（:427-430）：简洁视图下该卡被包成 `ViewDisclosure`，默认收起、标题可点击展开；完整视图恒展开且标题隐藏。等待类型为人工复核时 `disclosureRequired` 强制展开（:428）。
   - 其余卡片两模式一致；`DataTable` 无 `secondary` 列，列集合两模式相同。
3. **是否接入分层组件**
   - Card：已接入（:273、:321、:379、:405、:427、:482）。
   - DataTable：已接入（:5、:384、:410）。
   - TechnicalDetails：已接入（:10、:295、:363、:392、:417、:468、:540）。
   - ViewDisclosure：间接接入（本文件不直接导入，通过 `Card simpleDisclosure`，组件实现在 apps/web/src/components/Card.tsx:30-36、ViewDisclosure.tsx）。
4. **依赖的读面或写命令**
   - 读：`readIdentificationRun`（定义 apps/web/src/api/operations.ts:2220，调用 :159）。
   - 写命令：本文件无；规则事实续办由 `RuleFactRunContinuation`（apps/web/src/agent/AgentTaskContent.tsx:225）承担，其读面为 `readAgentTaskDetail`（定义 apps/web/src/api/agentAuditOperations.ts:437，调用 AgentTaskContent.tsx:251），写命令为工作流续办分支 `workflow.resume-run`（AgentTaskContent.tsx:320-334）——该组件不在本组范围，续办链细节未确认。
5. **证据位置**：apps/web/src/pages/IdentificationRunPage.tsx:36-37、57-80、116-138、159、176-206、221-247、273-317、321-377、379-425、427-480、482-556。

---

## apps/web/src/pages/RiskRecordListPage.tsx

1. **用户可见功能**
   - 纯承载组件：路由 `/identification/records` 的规范地址与下游目录不变，只把读面换成按当前范围阅读的 `ScopedIdentificationPage`（RiskRecordListPage.tsx:1、:8-10）。本文件自身不渲染任何标题、列表或操作。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无任何条件渲染；两种模式的呈现完全由 `ScopedIdentificationPage` 决定（见该文件第 2 项：简洁视图下「更多筛选」默认折叠）。
3. **是否接入分层组件**
   - Card：未接入；DataTable：未接入；TechnicalDetails：未接入；ViewDisclosure：未接入（本文件只导入子页面与样式，:1-2）。
4. **依赖的读面或写命令**
   - 无读面、无写命令（全部委托 `ScopedIdentificationPage`）。
5. **证据位置**：apps/web/src/pages/RiskRecordListPage.tsx:1-2、:8-10。

---

## apps/web/src/pages/RiskDetailPage.tsx

1. **用户可见功能**
   - 页头标题为风险事件，副标题为「风险因素 · 工序名称」；标签显示验收方式（自动验收／人工复核验收）与「已被取代」（RiskDetailPage.tsx:322-355）。
   - 识别域四页签与 `AgentContextNote`（:354-355）。
   - 页签「记录正文」／「追溯链」（:357-375）。
   - 正文内容：治理统计（置信度百分比、风险要素关系数、风险机理数，:390-404）；「为什么是这个等级」评估历史表（评估入口、P、C、风险等级、评估时间、查看指标与矩阵依据，:152-255）；识别正文 `RiskIdentificationBody`（外部组件，:405-412）；完整模式下的同屏「全链路追溯检查器」（:412）；「相关预警」与「相关处置任务」原生表格（:38-140）；「记录操作」表（:422-425）；「关联对象」（:426）。
   - 无版本旧地址解析成功后自动回写唯一登记版本（:299-306）。
2. **两种视图模式下的呈现**
   - 本文件是本组模式分支最明确的页面：`useViewMode()`（:264），`full = inspectorVisibleForMode(mode)`（:265；判定函数 apps/web/src/pages/InspectorPanel.tsx:69，仅 `full` 为真）。
   - 简洁视图：保留页签内「追溯链」，地址 `tab=trace` 时渲染 `RiskTraceSection`（:276、:387-388）。
   - 完整视图：页签只剩「记录正文」（:367-375 条件渲染），页内同屏渲染 `ViewModeInspector` 追溯检查器（:412）。
   - 两种模式下追溯链都存在，只是承载位置不同；地址 `tab=trace` 在完整模式下不渲染第二套页签内追溯。
   - `DataTable` 未使用；原生 `<table className="data-table">`（:66、:182）的行高在简洁视图下由 simple.css 收紧。
3. **是否接入分层组件**
   - Card：已接入（:7、:59、:174）。
   - DataTable：未接入（用原生 table）。
   - TechnicalDetails：已接入（:13、:225）。
   - ViewDisclosure：未接入（页面内没有折叠区；追溯由页签与检查器承担）。
4. **依赖的读面或写命令**
   - 读：`readRiskRecord`（定义 apps/web/src/api/operations.ts:2436，调用 :291）；`readAssessmentRecordCatalog`（定义 apps/web/src/api/operations.ts:3325，调用 :162）；`readWarningCatalog`（定义 apps/web/src/api/operations.ts:3818，调用 :50）；`readWarningTaskCatalog`（定义 apps/web/src/api/operations.ts:3863，调用 :45）。
   - 追溯链读取：`readTraceChainLinks`（定义 apps/web/src/api/operations.ts:2662，调用 apps/web/src/pages/traceChain.tsx:328）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RiskDetailPage.tsx:6、7、13、34、38-140、152-255、264-276、291、299-306、322-355、357-375、387-426。

---

## apps/web/src/pages/RiskOverviewPage.tsx

1. **用户可见功能**
   - 页头「本工程风险态势」与三个动作：查看待办、资料目录、监测数据（后两者在对应来源未就绪或无权限时置灰禁用，RiskOverviewPage.tsx:901-930）。
   - 六个来源摘要（风险记录／评估／预警／复核／资料／监测）各自独立呈现成功或失败，失败给错误码与重试按钮，不折算成零（:53-86、:243-266）。
   - 「当前范围状态」：工程、评估单元、本次工序与各来源口径及时点（:210-266）。
   - 「最近结论」：最近登记的评估结论与最新登记的预警，含冻结矩阵等级分组、未确认预警等级分布与详情链接（:295-401）。
   - 「态势分布」：评估等级分布（含冻结矩阵版本切换下拉与 P/C 汇总表）、工序风险记录分布、监测曲线（:540-620、:842-852）。
   - 「变化时间线」：按登记时间倒序，附各来源就绪状态、「继续读取更早变化」（:621-666）。
   - 「待我处理」：待复核（含复核分类）、未确认预警（含预警等级分布）、开放处置任务（含任务关联信息）（:668-770）。
   - 「资料与监测接入」：资料接入（解析状态、清洗状态）与监测接入（可见序列数等）（:771-836、:880-884）。
   - 待办页签（`tab=todo`）：`TodoPanel` 与 `ReviewQueueSection`（:1005-1016）。
   - 「历史运行」：`OverviewRunsSection`（:1019-1024）。
2. **两种视图模式下的呈现**
   - `useViewMode()`（:416）。
   - 分区顺序不同：简洁视图为 当前范围状态 → 待我处理 → 最近结论 → 态势分布 → 变化时间线 → 资料与监测接入；完整视图为 当前范围状态 → 态势分布 → 变化时间线 → 待我处理 → 最近结论 → 资料与监测接入（:397-413、:890）。
   - KPI 行在简洁视图隐藏、完整视图显示四个 KpiCard（:937-967）。
   - 简洁视图额外在顶部给出失败来源的简化提示与重试（:971-985）；完整视图的失败提示留在各来源卡片内。
   - 折叠区（完整视图恒展开且标题隐藏，简洁视图默认折叠、可点标题展开；带 `lazy` 的首次展开前不挂载）：复核分类（:683）、预警等级分布（:713）、任务关联信息（:752）、工序风险分布（:845）、监测曲线（:846，lazy）、变化时间线（:855）、资料与监测接入（:879）、历史运行（:1019，`required={tab === "runs"}` 且 lazy）。
   - `tab=runs` 时「历史运行」强制展开并滚动定位（:467-475、:1019）。
3. **是否接入分层组件**
   - Card：已接入（:22、:71、:626）。
   - DataTable：未接入（无 DataTable 导入；分布与统计用原生 table 或自绘条形）。
   - TechnicalDetails：已接入（:24、:323、:365、:496、:717、:731）。
   - ViewDisclosure：已接入（:44、:683、:713、:752、:845、:846、:855、:879、:1019）。
4. **依赖的读面或写命令**
   - 读：`readRiskDashboard`（定义 apps/web/src/api/operations.ts:2784，调用 :442）。
   - 子组件读面：`OverviewMonitoringChart` → `listMonitoringSeries`（operations.ts:407）、`readMonitoringSnapshot`（operations.ts:715）、`readKnowledgeRelease`（operations.ts:1684），调用点见 apps/web/src/pages/RiskOverviewCharts.tsx:46、:299、:319；`OverviewRunsSection` → `listIdentificationRuns`（operations.ts:2007，OverviewRunsSection.tsx:39）、`readRiskOverviewRunPage`（operations.ts:2726，OverviewRunsSection.tsx:222）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RiskOverviewPage.tsx:22、24、42、44、53-86、210-266、295-401、397-413、416、442、467-475、540-666、668-836、838-884、890、901-930、937-985、1005-1024。

---

## apps/web/src/pages/RiskOverviewCharts.tsx

1. **用户可见功能**
   - `AssessmentMatrixSummary`：按冻结矩阵版本呈现风险等级分布色条与等级表（等级／记录数／占比）、P/C 汇总表（P、C、风险等级、记录数）；矩阵等级说明不可读时如实说明并可重试（RiskOverviewCharts.tsx:26-195）。
   - `OverviewMonitoringChart`：监测序列下拉选择、冻结窗口与覆盖率说明、`TrendLine` 冻结监测曲线、「查看同值数据」明细表（每页 50 点，缺测保留为缺测，:218-281）、继续读取后续监测序列（:292-455）。
   - `ProcessDistributionBars`：按工序的风险记录版本数条形表（:457-498）。
   - 本文件不含路由，是被总览页使用的展示组件集合。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，两种模式内容一致。
   - 全部表格为原生 `<table className="data-table">`（:103、:141、:235、:473），简洁视图下行高由 simple.css 收紧；`Card` 密度与字号随 simple.css 调整。
3. **是否接入分层组件**
   - Card：已接入（:13、:341）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（:16、:186、:425、:485）。
   - ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readKnowledgeRelease`（定义 apps/web/src/api/operations.ts:1684，调用 :46）；`listMonitoringSeries`（定义 apps/web/src/api/operations.ts:407，调用 :299）；`readMonitoringSnapshot`（定义 apps/web/src/api/operations.ts:715，调用 :319）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RiskOverviewCharts.tsx:16、26-195、218-281、292-455、457-498。

---

## apps/web/src/pages/RiskRecordActivities.tsx

1. **用户可见功能**
   - 「记录操作」卡：按时间列出已登记活动——时间、活动类型（业务登记／复核任务／复核拒绝／安全审计）、结果（成功／已拒绝／已登记）；每条活动的活动码、动作码、结果码与操作者放入 TechnicalDetails（RiskRecordActivities.tsx:17-73）。
   - 分页：下一页／返回首页（:64-79）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式内容一致；原生 `<table className="data-table">`（:24）在简洁视图下只受 simple.css 行高规则影响。
3. **是否接入分层组件**
   - Card：已接入（:5、:17）；DataTable：未接入；TechnicalDetails：已接入（:7、:44）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readReviewActivities`（定义 apps/web/src/api/agentAuditOperations.ts:810，调用 :13）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RiskRecordActivities.tsx:2、5、7、13、17-79。

---

## apps/web/src/pages/RiskTraceSection.tsx

1. **用户可见功能**
   - 「端到端追溯链」卡：说明文案、跳转「查看该记录的审计活动」链接（RiskTraceSection.tsx:47-58）；八环节链 `TraceChainView`（资料段标识、工序节点、风险机理条目、标准化风险记录、风险评估记录、预警信息、处置建议、偏差／校准，:59）；「编号与版本」列出记录标识、工序节点、机理条目、资料段、评估／预警／处置建议／偏差／校准引用与审计引用（:61-116）。
   - 组件自带独立加载态与重试：追溯失败或无权不清空宿主正文（:36-44）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，两种模式内容一致。
   - 是否出现在页面上由宿主 `RiskDetailPage` 的模式分支决定（简洁模式页签内、完整模式同屏检查器），不是本组件自身的行为。
3. **是否接入分层组件**
   - Card：已接入（:2、:45）；DataTable：未接入；TechnicalDetails：已接入（:4、:61）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：经 `useRiskTraceChain` 调用 `readTraceChainLinks`（定义 apps/web/src/api/operations.ts:2662，调用 apps/web/src/pages/traceChain.tsx:328）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RiskTraceSection.tsx:2、4、7、36-44、45-116。

---

## apps/web/src/pages/traceChain.tsx

1. **用户可见功能**
   - 本文件是全链路追溯链的单一构造点，不含路由：
     - `traceChainRefs`：按链关系与对象种类解析下游引用（评估记录、预警、处置建议、偏差、校准）（traceChain.tsx:109-115）。
     - `buildTraceChainNodes`：拼装固定顺序的八个环节节点，含「暂无该环节事实」的缺席语义、机理条目深链、工序模型深链、资料段证据链接（:123-286）。
     - `TraceChainView`：按 order 渲染环节列表与连接线（:288-320）。
     - `useRiskTraceChain`：发起唯一一次 `trace-chain` 投影读取并拼装，链读取与宿主正文各有独立状态与重试（:324-347）。
   - 被 `RiskTraceSection`（页签内追溯）与 `InspectorPanel`（同屏检查器）共用，页面上不出现第二套链事实。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式渲染完全一致；呈现位置差异由宿主页决定。
3. **是否接入分层组件**
   - Card：未接入；DataTable：未接入；TechnicalDetails：已接入（:6、:151）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readTraceChainLinks`（定义 apps/web/src/api/operations.ts:2662，调用 :328）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/traceChain.tsx:6、9、109-115、123-286、288-320、324-347。

---

## apps/web/src/pages/TraceRedirectPage.tsx

1. **用户可见功能**
   - 旧证据追溯地址的永久解析入口：读 URL 的 `subject`／`version` 参数，解析成功后 replace 到规范风险记录详情的 `?version=…&tab=trace`；无主体时转到同工程风险记录列表（TraceRedirectPage.tsx:31-71）。
   - 重复主体、空主体、冲突版本一律按 NOT_FOUND 拒绝，不猜测任何对象（:33-45）。
   - 解析中显示「旧追溯地址正在解析到规范风险记录详情」与「正在跳转到风险记录详情…」，无权或不存在给出对应提示（:74-87）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无任何条件渲染，两种模式呈现一致；跳转目标 `tab=trace` 在完整模式下由 `RiskDetailPage` 改以同屏检查器承载，地址本身不变（见 RiskDetailPage 第 2 项）。
3. **是否接入分层组件**
   - Card：未接入；DataTable：未接入；TechnicalDetails：未接入；ViewDisclosure：未接入（只使用 `PageStateView`，:5）。
4. **依赖的读面或写命令**
   - 读：`readRiskRecord`（定义 apps/web/src/api/operations.ts:2436，调用 :46）。
   - 写命令：无（仅导航 replace）。
5. **证据位置**：apps/web/src/pages/TraceRedirectPage.tsx:5、7、31-71、74-87。

---

## apps/web/src/pages/AssociationGraphPage.tsx

1. **用户可见功能**
   - 页头「工序风险关联图谱」与识别域四页签（AssociationGraphPage.tsx:288-296）。
   - 「选择风险记录」卡：从有界风险记录目录来的下拉选择（选项显示风险事件摘要），含下一页／返回首屏（:191-272）。
   - 「关联关系」卡：可拖动节点、滚轮缩放的关联图 `GraphView`（height 480）、图例 `GraphLegend`、节点清单（风险记录节点给「查看风险记录」深链）、节点与关系的精确标识 TechnicalDetails、「前往风险记录列表」链接（:141-183）。
   - 未选主体时提示「请在上方选择一条风险记录」（:98-104）；无权限或空态有专门文案（:105-111）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式呈现一致；`Card` 与图区在简洁视图下只受 simple.css 密度规则影响。
3. **是否接入分层组件**
   - Card：已接入（:3、:101、:141、:210）；DataTable：未接入；TechnicalDetails：已接入（:7、:165、:266）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`listRiskRecords`（定义 apps/web/src/api/operations.ts:2338，调用 :197）；`readRiskRecord`（定义 apps/web/src/api/operations.ts:2436，调用 :68、:69）；`readAssociationGraphLinks`（定义 apps/web/src/api/operations.ts:2680，调用 :79）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/AssociationGraphPage.tsx:7、11-17、60-95、98-111、141-183、191-272、288-299。

---

## apps/web/src/pages/RetrievalResultPage.tsx

1. **用户可见功能**
   - 检索结果查看页，只作为深链目标，不提供自由文本检索或发起检索的入口（RetrievalResultPage.tsx:23-26）。
   - 读 URL 的 `result`／`version` 参数；四种状态各有独立文案：加载中、未指定检索结果引用、无权访问或不存在、读取失败（含错误码）（:37-102）。
   - 混合证据结果：检索命中表（名次、来源库、命中条目、融合得分、向量贡献、BM25 贡献）与「排序分数不参与风险等级、矩阵与预警判定」说明（:103-148）；TechnicalDetails 列出检索结果、检索策略、命中条目、来源版本、原件、解析成果与资料段（:150-183）。
   - 关系上下文结果：当前工序卡（工序、输入、输出、状态参数、监测指标、证据定位链接）、邻接工序节点表、入选机理条目表、筛除机理条目表（:185-246）；TechnicalDetails 列出检索结果、当前工序、邻接工序、依赖边与工序模型版本（:248-272）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式内容一致。
   - simple.css 影响：当前工序字段列表 `.rr-node`（:276）在简洁视图下改为单列；`DataTable` 无 `secondary` 列，两模式列集合相同。
3. **是否接入分层组件**
   - Card：已接入（:4、:86、:88、:93、:98、:105、:187、:192、:210、:229）。
   - DataTable：已接入（:5、:106、:196、:214、:233）。
   - TechnicalDetails：已接入（:7、:150、:248）。
   - ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readRetrievalResult`（定义 apps/web/src/api/operations.ts:1834，调用 :45）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/RetrievalResultPage.tsx:4、5、7、23-26、37-102、103-183、185-272、276。

---

## apps/web/src/pages/ProcessModelPage.tsx

1. **用户可见功能**
   - 「工序模型」识别域只读页：页头与识别域四页签（ProcessModelPage.tsx:70-78）。
   - 显式 `release`+`releaseVersion` 时只读该精确发布版本；缺项、重复、错版与类型不符一律按 NOT_FOUND 拒绝且不回落到当前发布集合（:30-43）。
   - 未显式选择时读当前发布集合中的 `process-model` 成员（:44-54）。
   - 治理空态显示「当前工程无已发布工序模型版本（治理空态），模型发布后此处呈现节点与依赖关系」（:76-83）；正文由 `ProcessModelContent` 渲染（:84-104）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，两种模式呈现一致；只有 simple.css 的密度规则不同。
3. **是否接入分层组件**
   - Card：已接入（:2、:79）；DataTable：未接入；TechnicalDetails：未直接接入（由 `ProcessModelContent` 渲染，ProcessModelContent.tsx:199）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：`readCurrentReleaseSet`（定义 apps/web/src/api/operations.ts:1769，调用 :47）；`readKnowledgeRelease`（定义 apps/web/src/api/operations.ts:1684，调用 :36、:50）。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/ProcessModelPage.tsx:2、13、30-54、70-104。

---

## apps/web/src/pages/ProcessModelContent.tsx

1. **用户可见功能**
   - 工序模型正文，供治理承载与识别业务只读视图共用；只抽取内容本身，选择、状态与地址由各自承载拥有（ProcessModelContent.tsx:12-17）。
   - 版本头：工序模型发布／修订、版本号、所选历史版本、已停用标记（:51-56）。
   - 统计：工序节点数、必含工序覆盖 X/Y、节点间依赖数、装备与构件数（:58-78）。
   - 节点定位提示：所选版本没有该节点时如实说明无法定位（:78-84）。
   - 「工序节点」表：工序节点、输入、输出、装备与构件、状态参数、监测量测、证据定位链接，以及「定位该节点」链接（:83-142）。
   - 「装备部件与构件」chips 与「依赖关系」表（上游工序、依赖类型、下游工序）（:151-191）。
   - 「编号与版本」列出工序模型标识、各节点 nodeId 与定位参数（:199-206）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，`Card` 未使用 `simpleDisclosure`，两种模式内容一致。
   - 表格为原生 `<table className="data-table">`（:92、:177），简洁视图下仅行高随 simple.css 收紧。
3. **是否接入分层组件**
   - Card：已接入（:4、:78、:83、:152、:173）；DataTable：未接入；TechnicalDetails：已接入（:6、:199）；ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 无读面、无写命令（纯展示组件，数据全部由 props 传入：`nodes`、`dependencyEdges`、`subjectRef`、`nodeId`、`linkPath`）。
5. **证据位置**：apps/web/src/pages/ProcessModelContent.tsx:4、6、12-17、34-50、51-78、78-142、151-191、199-206。

---

## apps/web/src/pages/ProcessModelGovernancePage.tsx

1. **用户可见功能**
   - 知识治理分组下的「工序模型」只读页：页头与 `GovernanceGroupNav`（ProcessModelGovernancePage.tsx:24-38）。
   - `GovernanceCatalogSection` 列出工序模型目录版本；正文由 `renderBody` 按所选引用渲染 `ProcessModelContent`（:40-71）。
   - 引用种类与 URL 参数区分：修订（`knowledgeRevision`）与发布（`release`）各用成套参数，不互相冒充（:44-63）。
   - `entry` 参数只认单一值定位节点，缺省或重复一律不定位，不猜测首个节点（:16-19）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式内容一致；正文的密度差异只来自 simple.css。
3. **是否接入分层组件**
   - Card：未直接接入（由 `ProcessModelContent` 与 `GovernanceCatalogSection` 渲染，ProcessModelContent.tsx:78、83、152、173）。
   - DataTable：未接入。
   - TechnicalDetails：未直接接入（由 `ProcessModelContent` 渲染，ProcessModelContent.tsx:199）。
   - ViewDisclosure：未接入。
4. **依赖的读面或写命令**
   - 读：目录读取由 `GovernanceCatalogSection`（apps/web/src/pages/knowledgeShared.tsx，不在本组范围）承担，内部调用 `readKnowledgeRelease`（定义 apps/web/src/api/operations.ts:1684，调用 knowledgeShared.tsx:295）与 `readKnowledgeRevision`（定义 apps/web/src/api/operations.ts:1660，调用 knowledgeShared.tsx:305）；本页其余部分无读面。
   - 写命令：无。
5. **证据位置**：apps/web/src/pages/ProcessModelGovernancePage.tsx:4、16-19、24-38、40-71。

---

## apps/web/src/pages/OverviewRunsSection.tsx

1. **用户可见功能**
   - 总览「历史运行」承载：识别运行表（识别运行链接、启动时间、状态、阶段、启动者、触发原因）与「继续读取识别运行」（OverviewRunsSection.tsx:30-145）。
   - 评估与处置链运行表（链运行链接、状态；条目无启动时间时如实写「时间未登记」）+「继续读取」+「导出报告」链接（:192-380）。
   - URL `revision` 参数解析：完整 `工程@版本` 必须与所选工程一致，裸版本号按既有身份规则解释，空值、多段、矛盾或属于别的工程一律不可定位且不回落当前修订（:163-190）。
   - 链运行在工程修订上下文未就绪或不可用时分别给出对应提示与重试（:247-273）。
   - 首次进入会固定该投影的查询身份，续页与原页共用同一 `queryResultRef`（:235-245）。
2. **两种视图模式下的呈现**
   - 本文件不读 `useViewMode`，无 `ViewDisclosure`，两种模式内部内容一致。
   - 整段被 `RiskOverviewPage` 的 `ViewDisclosure`「历史运行」包裹（RiskOverviewPage.tsx:1019，`required={tab === "runs"}`、lazy）：完整视图恒展开；简洁视图默认折叠，`tab=runs` 时强制展开。
3. **是否接入分层组件**
   - Card：已接入（:13、:119、:252、:259、:266、:315）。
   - DataTable：已接入（:14、:124、:322）。
   - TechnicalDetails：已接入（:15、:88、:125、:323、:366）。
   - ViewDisclosure：未直接接入（由宿主 `RiskOverviewPage` 包裹）。
4. **依赖的读面或写命令**
   - 读：`listIdentificationRuns`（定义 apps/web/src/api/operations.ts:2007，调用 :39）；`readRiskOverviewRunPage`（定义 apps/web/src/api/operations.ts:2726，调用 :222）。
   - 写命令：无（导出为跳转链接，不是本页发起的写命令）。
5. **证据位置**：apps/web/src/pages/OverviewRunsSection.tsx:13-19、30-145、163-190、192-245、247-273、315-380。

---

## 本组未接入分层组件的文件清单

以下文件在本组 20 个文件中未接入 Card、DataTable、TechnicalDetails、ViewDisclosure 中的任何一项：

| 文件 | 说明 |
| --- | --- |
| apps/web/src/pages/identificationShared.tsx | 共享常量与标签模块，只有 `StatusTag`；无任何分层组件导入（:1）。 |
| apps/web/src/pages/RiskRecordListPage.tsx | 纯承载组件，只渲染 `ScopedIdentificationPage`（:1-2、:8-10）。 |
| apps/web/src/pages/TraceRedirectPage.tsx | 只用 `PageStateView`，解析后即跳转（:5、:74-87）。 |
| apps/web/src/pages/ProcessModelGovernancePage.tsx | 本文件只做目录与参数解析，正文的 Card／TechnicalDetails 由 `ProcessModelContent` 渲染（:4、:40-71）。 |

部分接入情况（供裁定时区分「完全未接入」与「接入不全」）：

- 未接入 DataTable 的文件（16 个）：ScopedIdentificationPage.tsx、ScopeUnitsPage.tsx、SpatialScopeUnits.tsx、identificationShared.tsx、RiskRecordListPage.tsx、RiskDetailPage.tsx、RiskOverviewPage.tsx、RiskOverviewCharts.tsx、RiskRecordActivities.tsx、RiskTraceSection.tsx、traceChain.tsx、TraceRedirectPage.tsx、AssociationGraphPage.tsx、ProcessModelPage.tsx、ProcessModelContent.tsx、ProcessModelGovernancePage.tsx。已接入的 4 个：IdentificationRunsPage.tsx、IdentificationRunPage.tsx、RetrievalResultPage.tsx、OverviewRunsSection.tsx。
- 未接入 ViewDisclosure 的文件（18 个）：除 ScopedIdentificationPage.tsx、RiskOverviewPage.tsx 外的其余文件；IdentificationRunPage.tsx 通过 `Card simpleDisclosure` 间接使用，未直接导入。
- 未直接接入 TechnicalDetails 的文件（6 个）：identificationShared.tsx、ScopeUnitsPage.tsx、RiskRecordListPage.tsx、TraceRedirectPage.tsx、ProcessModelPage.tsx、ProcessModelGovernancePage.tsx；其中后两项由子组件 `ProcessModelContent` 渲染（ProcessModelContent.tsx:199）。
- 未接入 Card 的文件（4 个）：identificationShared.tsx、RiskRecordListPage.tsx、TraceRedirectPage.tsx、ProcessModelGovernancePage.tsx。

## 未确认项

- `ProcessModelGovernancePage.tsx` 的目录读面实现位于 `apps/web/src/pages/knowledgeShared.tsx`（不在本组范围），本组只登记其调用的 `readKnowledgeRelease`／`readKnowledgeRevision` 两个读函数名与定义位置，目录选择与状态逻辑未逐行核实。
- `IdentificationRunPage.tsx` 的规则事实续办控件 `RuleFactRunContinuation`（apps/web/src/agent/AgentTaskContent.tsx:225）不在本组范围，其续办写命令分支 `workflow.resume-run` 的完整契约未确认。
- 本组 20 个文件均未读取构建产物、缓存目录或 node_modules；未启动开发服务器、未运行测试与构建，视图模式的实际渲染效果未做实机取证。
