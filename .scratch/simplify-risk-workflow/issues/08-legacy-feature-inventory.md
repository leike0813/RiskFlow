# 旧功能盘点：页面 × 功能 × 现状证据

Type: task
Status: resolved

## Question

产出「页面 × 功能 × 现状证据」清单，作为票据 09 裁定的输入。范围是 apps/web/src/pages 下 93 个页面文件及其承载的功能，以及其中未接入 Card、DataTable、TechnicalDetails、ViewDisclosure 的 23 个文件。

每行给出：页面或组件、用户可见功能、当前在两种视图模式下的呈现、是否接入分层组件、依赖的读面或写命令、证据位置（文件与行）。只登记事实，不作保留或退役判断；盘点结果作为资产链接到本票据，不粘贴进票据正文。

## Answer

**盘点已完成，93 个页面文件全部成节**，按域分成四份资产：

- [A 识别与风险主链](08-inventory-a-identification.md)：20 个文件
- [B 评估、预警与处置](08-inventory-b-assessment-response.md)：29 个文件
- [C 工程与资料](08-inventory-c-project-materials.md)：24 个文件
- [D 治理、知识库、系统与助手](08-inventory-d-governance-system.md)：20 个文件

**分层组件接入。** 四项分层组件（Card、DataTable、TechnicalDetails、ViewDisclosure）全部未接入的文件合计 23 个（A 4、B 4、C 10、D 5），与题面一致。口径有两处差异，裁定时要注意：C 组把 `Card simpleDisclosure` 记为间接接入 ViewDisclosure；D 组把经 `AgentCard`／`AgentTaskContent` 间接使用的两个助手页仍记为未接入。

**两种视图的现状差异。** 页面里直接按视图模式分支的只有 3 个：`RiskDetailPage.tsx:264`、`RiskOverviewPage.tsx:416`、`InspectorPanel.tsx:65`。其余差异全部来自共享组件与样式：`ViewDisclosure`（简洁默认折叠）、`Card` 的 `simpleDisclosure`、`DataTable` 的 `secondary` 列，以及 `theme/simple.css` 的密度规则。`secondary` 列全仓库共 4 处，分布在 `WarningCenterPage.tsx:95`、`ReportExportPage.tsx:285`、`RuleSetsPage.tsx:172` 与 `:202`；其余表格列在两种视图下完全一致。

**未确认项 13 条**（A 3、B 4、C 1、D 5），主要是跨组共享件（`knowledgeShared.tsx`、`GovernanceCatalogSection`、`agent/` 目录组件、`SectionTabs`、`PageStateView`）的内部视图模式行为，以及 API 后端语义与两处续办契约；各资产文末逐条列明。

**后续。** 票据 09 的输入已齐，裁定需要时按未确认项补查。全部盘点为只读，未运行测试或构建，视图模式的实际渲染未做实机取证。
