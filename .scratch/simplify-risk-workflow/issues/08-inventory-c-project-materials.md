# 旧功能盘点 C 组：工程准备与资料/监测页面

Type: asset
Status: resolved
Ticket: 08
Group: C（工程准备 + 资料/监测）

本文件只登记事实，不做保留或退役判断（判断归票据 09）；本册随票据 08 结案。

## 组内通用事实（判断两种视图模式的依据）

- 视图模式上下文在 `apps/web/src/app/viewMode.tsx:1-65`。模式取值：`preference.mode ?? (accountId === null || systemAdministrator === true ? "full" : "simple")`（`viewMode.tsx:52-54`）。即未登录会话与系统管理员默认 `full`，一般账号默认 `simple`；偏好存 `localStorage` 键 `riskflow:view-mode:v1:<accountId>`（`viewMode.tsx:6`）。
- 模式标记挂在外壳根节点：`apps/web/src/shell/AppShell.tsx:589` 的 `data-view-mode={mode}`。
- 密度样式集中在 `apps/web/src/theme/simple.css`（共 156 行）。文件头注释明确：「不整体放大字号，也不隐藏业务内容或改变风险颜色」（`simple.css:1-2`）。本组相关的规则只作用于全局字号/行高/控件高度（`simple.css:3-52`）、表格行高（`simple.css:59-66`）、页面内边距（`simple.css:68-70`）、KPI 栅格（`simple.css:154-156`）以及 `.gov-field-grid`、`.pjov-dims`、`.pjwf-facts` 三类栅格在简洁视图下塌成单列（`simple.css:130-152`）。
- 组件级模式差异只有三处实现：`apps/web/src/components/DataTable.tsx:43-45,76-86`（简洁视图隐藏 `secondary: true` 列并给出「显示完整列/仅显示主要列」开关）、`apps/web/src/components/ViewDisclosure.tsx:11-21,43-79`（完整视图恒展开且隐藏折叠标题；简洁视图默认折叠、标题可点）、`apps/web/src/components/Card.tsx:11-38`（`simpleDisclosure` 时用 `ViewDisclosure` 包裹）。
- 全仓 `useViewMode` 调用点只在这三个组件内（`apps/web/src/components/` 下检索结果：`DataTable.tsx:3,43`、`ModeSwitch.tsx:3`、`ViewDisclosure.tsx:2,43`）。**本组 24 个文件没有任何一个直接调用 `useViewMode`**，视图模式差异全部由上述组件与 CSS 间接产生。
- 本组所有 `DataTable` 列定义均未设置 `secondary: true`（全仓仅 `WarningCenterPage.tsx:95`、`ReportExportPage.tsx:285`、`RuleSetsPage.tsx:172,202` 使用）。因此本组页面在简洁视图下不会出现 DataTable 的列隐藏与「显示完整列」开关。

---

## apps/web/src/pages/project/IngestionFacts.tsx

1. **用户可见功能**：接入事实区域卡（`Card title="接入事实"`，`:310`）。按阶段列出资料处理关系：文档转换（转换状态、资料段/页/表数量、耗时、限制码）、资料分段（段数）、识别准备、数据清洗（可用/部分可用/不可用标签、保留数与保留率）、监测批次（原始/更正/补充批次、时间窗、样本量）、监测快照（可用性、覆盖率、截止时间）。提供按需「读取安全失败摘要」按钮（失败原因码 + 资料段，`:66-100`）、「核对正式排除范围」展开面板（逐条排除决定与理由码，游标续读「继续读取后续排除项」，`:200-290`）、「继续读取后续接入记录」（`:334`）。缺席阶段按空列表表达，不折算为「未清洗」。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用、无按模式的 `hidden`/条件渲染分支。`Card` 未传 `simpleDisclosure`，因此正文在两种模式下始终展开。内部 `TechnicalDetails` 是原生 `<details>`，两种模式下都可手动折叠，与视图模式无关。
3. **是否接入分层组件**：Card：已接入（`:310`）。DataTable：未接入。TechnicalDetails：已接入（`:112,119,130,141,162,185,198,311`）。ViewDisclosure：未接入（仅经 `Card` 的 `simpleDisclosure` 间接可用，本文件未使用该参数）。
4. **依赖的读面或写命令**：读——`readEngineeringWorkspaceIngestion`（`apps/web/src/api/engineeringWorkspace.ts:213`）、`readEngineeringWorkspaceConversionFailure`（`engineeringWorkspace.ts:301`）、`readEngineeringWorkspaceCleaningExclusions`（`engineeringWorkspace.ts:253`），均经 `usePageQuery`（`apps/web/src/api/engineering.ts:109`）调用。无写命令。
5. **证据位置**：`apps/web/src/pages/project/IngestionFacts.tsx:6-13`（导入）、`:56-100`（失败摘要按需读）、`:200-290`（排除范围面板）、`:310-352`（Card 与分页）。

## apps/web/src/pages/project/IngestionPage.tsx

1. **用户可见功能**：接入任务页。页头「接入任务」（`:167-172`）与二级导航 `SectionTabs`。「接入来源」卡内用「资料 / 监测」切换（`:175-190`）；资料来源以表格列出版本与解析状态前的原始目录（`:209`），监测来源列出监测对象/指标/版本（`:254`）；点行把 `kind/source/version` 写入 URL 并联动下方「接入事实」区（`:290-300`）。可选「清洗任务（Agent）」卡仅在会话具备 Agent 读取资格时渲染（`:305-345`），列出任务、状态、更新时间与「打开任务详情」链接。各列表带「继续读取后续页 / 后续清洗任务」游标续读按钮。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。`Card` 未用 `simpleDisclosure`，正文两模式同样展开。三处 `DataTable` 的列均未标 `secondary`，简洁视图下不隐藏任何列，也不出现「显示完整列」开关；差异仅来自 `simple.css` 的全局字号/行高与 `.page` 内边距。
3. **是否接入分层组件**：Card：已接入（`:173,288,294,307`）。DataTable：已接入（`:209,254,323`）。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`listSourceCatalog`（`apps/web/src/api/operations.ts:268`）、`listMonitoringSeries`（`operations.ts:407`）、`readAgentTaskList`（`apps/web/src/api/agentAuditOperations.ts:191`）。无写命令（页面只切换 URL 选择与分页状态）。
5. **证据位置**：`apps/web/src/pages/project/IngestionPage.tsx:5-20`（导入）、`:29-74`（三组列定义）、`:104-145`（三个 `usePageQuery`）、`:173-345`（渲染）。

## apps/web/src/pages/project/ProjectContextPage.tsx

1. **用户可见功能**：工程上下文页。页头「工程上下文」与二级导航（`:78-92`）。地址带 `revision` 时只读历史修订，并提示「本页不回退到当前修订」（`:67-73,88-94`）。主卡「工程业务修订」以 `<dl>` 列出工程名称、生命周期、施工方法、地层条件、工序阶段、生效/失效时间、登记时间与业务版本（`:176-202`）。历史模式只给只读说明；读取失败时不构造命令（`:152-157`）。「追加工程业务修订」卡提供 7 个字段的表单（工程名称、生命周期下拉、施工方法、地层条件、工序阶段、生效时间、失效时间）、逐条校验错误列表与「确认追加工程业务修订」按钮（`:208-331`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无按模式的隐藏或折叠。历史只读、读取失败只读是业务状态分支，与视图模式无关（`:149-157`）。两模式差异只有 `simple.css` 的全局密度规则。
3. **是否接入分层组件**：Card：已接入（`:83,139,153,159,312`）。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）。写——`prepareEngineeringWorkspaceRevision`（`engineeringWorkspace.ts:322`）、`sendEngineeringWorkspaceRevision`（`engineeringWorkspace.ts:338`）；成功后调用 `notifyProjectDirectoryChanged`（`apps/web/src/api/context.ts`）。
5. **证据位置**：`apps/web/src/pages/project/ProjectContextPage.tsx:8-22`（导入）、`:67-105`（修订解析与只读分支）、`:176-202`（事实列表）、`:208-331`（表单与确认）。

## apps/web/src/pages/project/ProjectMembersPage.tsx

1. **用户可见功能**：成员与资料访问页。四个主卡：「工程成员」表格（成员、账号、预设角色、空间范围、状态）（`:218-240`）；「成员修订」表单（选成员 → 预设角色多选 → 空间范围多选 → 成员状态有效/移除 → 提交并确认，`:247-320`）；「授权空间」含新建子空间与修订授权空间（状态、父子空间）两套表单（`:325-357`）；「资料访问授权」先选资料版本，再按当前授权回填可见范围（工程内共享/指定可见）、指定账号、空间范围并确认修订（`:359-560`）。每个目录都有「加载更多…」续页按钮（`WorkspacePageMore`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。四个 `Card` 均未用 `simpleDisclosure`，内容两模式一致展开。成员 `DataTable` 的列未标 `secondary`，简洁视图不隐藏列、无「显示完整列」开关。数据表下的 `.pjwf-facts` 栅格在简洁视图下由多列塌为单列（`simple.css:130-152`）。
3. **是否接入分层组件**：Card：已接入（`:218,247,325,359`）。DataTable：已接入（`:226`）。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`listWorkspaceMemberships`（`apps/web/src/api/engineeringWorkspace.ts:375`）、`listWorkspaceSpatialScopes`（`:388`）、`listWorkspaceMemberOptions`（`:401`）、`readWorkspaceSourceAccess`（`:414`）、`listSourceCatalog`（`apps/web/src/api/operations.ts:268`）。写——`prepareWorkspaceAccessCommand`（`engineeringWorkspace.ts:424`）、`sendWorkspaceAccessCommand`（`:440`）；三类写动作共用同一命令族（成员修订/移除、新建与修订授权空间、单来源访问修订）。
5. **证据位置**：`apps/web/src/pages/project/ProjectMembersPage.tsx:9-38`（导入）、`:61-97`（成员列定义）、`:118-140`（四个目录读）、`:218-410`（四个主卡）、`:412-560`（资料访问授权编辑区）。

## apps/web/src/pages/project/ProjectMembershipForm.tsx

1. **用户可见功能**：成员修订表单与工程目录续页工具。`ProjectMembershipForm` 提供：选择现有成员、预设角色多选（最多 4 个）、空间范围多选、成员状态（有效/移除）四项输入，逐项错误提示与「提交成员修订」按钮，并说明「本页只修改或移除现有成员；新增成员仍在系统管理入口登记」（`:270-383`）。`WorkspacePageMore` 是「加载更多…」续页按钮，只在确有下一页时出现（`:180-206`）。`useWorkspaceDirectory` 是有界目录 hook：首页经页面查询取得，续页只在显式点击时按原游标追加，切工程/上下文即作废在途请求与续页（`:85-177`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无按模式的条件渲染或折叠。表单在两种模式下呈现完全一致。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：间接读——通过 `usePageQuery`（`apps/web/src/api/engineering.ts:109`）调用调用方传入的 `load` 函数；本页不直接绑定任何具体读函数，也不发任何写命令（写命令由 `ProjectMembersPage.tsx` 发起）。本页导入的 `PageState` 类型来自 `api/engineering.ts:78`，`WorkspacePageView` 来自 `apps/web/src/api/engineeringWorkspace.ts`。
5. **证据位置**：`apps/web/src/pages/project/ProjectMembershipForm.tsx:3-4`（导入）、`:85-177`（`useWorkspaceDirectory`）、`:180-206`（`WorkspacePageMore`）、`:208-383`（表单）。

## apps/web/src/pages/project/ProjectNavigationGroups.tsx

1. **用户可见功能**：工程准备二级入口的分组导航。把既有条目表按组重排，每组一个组标签加一组 `SectionTabs`（`:20-27`）。只重排层级，不隐藏因资格不足而不可进入的条目，也不渲染未交付的承载。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。两种模式下分组与标签一致；差异仅来自 `simple.css` 的全局密度规则（`SectionTabs` 不在任何模式感知组件之列）。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无 API 调用。数据来自 props `groups`，缺省取 `PROJECT_NAVIGATION_GROUPS_V1`（`apps/web/src/pages/project/projectNavigation.ts`）；渲染使用 `SectionTabs`（`apps/web/src/components/SectionTabs.tsx`）。
5. **证据位置**：`apps/web/src/pages/project/ProjectNavigationGroups.tsx:1-5`（导入）、`:7-18`（注释与类型）、`:20-28`（渲染）。

## apps/web/src/pages/project/ProjectOpeningForm.tsx

1. **用户可见功能**：工程开通表单（系统管理页与工程开通页共用）。「工程标识」字段新建时生成一次（`project-<12位>`，`:41`）并提示可复制后用于其它配置；「初始工程风险负责人」从系统账号目录中 status 为 active 的账号下拉选择，无可用账号时提示先在系统管理中创建账号；「开通工程」按钮在字段不全时禁用（`:60-106`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。两种模式一致。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无 API 调用，纯 props 驱动（`accounts`、`onSubmit`）。页面侧的读/写分别在 `ProjectOpeningPage.tsx`。
5. **证据位置**：`apps/web/src/pages/project/ProjectOpeningForm.tsx:1-2`（导入）、`:41-42`（`newProjectId`）、`:60-106`（表单）。

## apps/web/src/pages/project/ProjectOpeningPage.tsx

1. **用户可见功能**：工程开通页。页头「工程开通」与二级导航（`:88-96`）。非系统管理员会话只显示「当前会话不具备系统管理身份」卡，不披露任何系统对象（`:163-169`）。管理员可见：「最近一次开通结果」卡（`:106-108`）、「开通工程」卡内嵌 `ProjectOpeningForm`（`:110-127`）、「确认开通工程」确认按钮（`:129-160`）。开通只写入访问与成员事实。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。三个 `Card` 均未用 `simpleDisclosure`，内容两模式一致。系统管理员身份判定来自服务端读面，与视图模式无关。
3. **是否接入分层组件**：Card：已接入（`:106,110,163`）。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readSystemIdentity`（`apps/web/src/api/agentAuditOperations.ts:1129`）、`listSystemAccounts`（`:1209`），经 `useSystemRead`（`apps/web/src/pages/ops/opsShared.tsx`）调用。写——`prepareOpenSystemProject`（`:1398`）、`sendAdministrationCommand`（`:1326`）。
5. **证据位置**：`apps/web/src/pages/project/ProjectOpeningPage.tsx:3-16`（导入）、`:26-36`（读）、`:38-79`（确认计划）、`:88-169`（渲染）。

## apps/web/src/pages/project/SourceProcessingActions.tsx

1. **用户可见功能**：资料处理卡（`Card title="资料处理"`，`:195`）。显示解析状态标签（可以解析/当前格式不支持解析/解析服务未配置/解析完成）与清洗状态标签（清洗准备已就绪/需先完成解析/清洗未配置，`:200-241`），并对不支持格式、未配置 MinerU、未配置清洗策略分别给出提示（`:242-252`）。动作：「确认解析 / 重新解析」（需 `engineering-data.write`）、「确认启动清洗」（需 `engineering-data.freeze` 且需已有成功转换与清洗策略，`:253-330`）、「清洗任务已发起」列表里的「确认完成清洗准备」（`:334-395`），以及结果状态文案与任务引用的 `TechnicalDetails`（`:397-431`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。`Card` 未用 `simpleDisclosure`，内容两模式一致展开。动作可用性由业务能力（`engineering-data.write` / `engineering-data.freeze`）决定，不是视图模式分支。
3. **是否接入分层组件**：Card：已接入（`:195`）。DataTable：未接入。TechnicalDetails：已接入（`:424`）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readSourceProcessing`（`apps/web/src/api/sourceProcessing.ts:24`）、`C09_CLIENT_V1.readProjectAccessPresentation`（`apps/web/src/api/http.ts:798`）。写——`prepareSourceProcessingCommand`（`sourceProcessing.ts:52`）、`sendSourceProcessingCommand`（`:71`）、`cleaningTaskFromCommandResult`（`:114`）、`sourceProcessingCommandFailure`（`:102`）。
5. **证据位置**：`apps/web/src/pages/project/SourceProcessingActions.tsx:14-31`（导入）、`:100-118`（读）、`:120-190`（命令提交与结果分支）、`:195-431`（渲染）。

## apps/web/src/pages/documents/DocumentLibraryPane.tsx

1. **用户可见功能**：资料列表正文（受控展示组件，只呈现调用方给出的当前页项目）。可选的批量选择工具条：本页全选复选框（含半选态）、「N 项已选」、「查看已选」按钮（`:53-72`）。列表项展示类型后缀（扩展名大写）、名称、副标题 detail 与状态节点，当前项加 `dw-current` 并设 `aria-current`（`:76-106`）。空列表用 `Empty` 呈现（`:73-75`）。底部「回到开头 / 下一批」分页（`:107-114`）。`selectable=false` 时整块选择列不渲染（`:43-51`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。使用 antd `Button`/`Checkbox`/`Empty`，受 `simple.css:8-22` 的控件最小高度与按钮换行规则影响（简洁视图下按钮最小高度抬到 `--control-height`、允许换行）；页面级 CSS 中仅 `DocumentWorkspace.css:481-484` 对 `.dw-file-row` 在简洁视图下调整 `padding-block`。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无 API 调用。全部通过 props（`items`、`currentKey`、`selectedKeys`、`onOpen`、`onToggle`、`onTogglePage`、`onShowSelection`、分页回调）由调用方注入。
5. **证据位置**：`apps/web/src/pages/documents/DocumentLibraryPane.tsx:1-13`（类型定义）、`:15-51`（props 契约）、`:53-114`（渲染）。

## apps/web/src/pages/documents/DocumentReaderPane.tsx

1. **用户可见功能**：阅读器布局（受控展示组件）。未选中资料时呈现欢迎区「选择资料开始阅读 / 可拖入文件导入，或从左侧选择已有资料」或调用方传入的 `welcome`（`:35-41`）。选中后呈现标题、元信息、动作区，并用 antd `Tabs` 提供「原件 / 解析结果 / 并排对照」三个视图（`:57-70`）。正文按视图切换渲染：对照视图同时渲染原件与解析结果，其余视图各渲染其一（`:71-74`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。三个视图页签在两种模式下完全一致；差异仅来自 `simple.css` 全局密度规则。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无 API 调用。全部内容由 props（`title`、`metadata`、`actions`、`original`、`parsed`、`view`、`onViewChange`）注入。
5. **证据位置**：`apps/web/src/pages/documents/DocumentReaderPane.tsx:1-11`（类型与视图枚举）、`:14-36`（props）、`:37-66`（渲染）。

## apps/web/src/pages/documentShared.tsx

1. **用户可见功能**：资料域共享辅助。导出 `DOCUMENT_DELIVERY_LABEL`（文件上传/数据库快照/接口快照）、`documentCategory()`（工程资料/监测快照/未登记）、`documentTime()`（UTC 格式化）三个标签/格式化函数（`:5-20`）。`DocumentCoverage` 组件按已读取上下文把 `KindRef` 解析为空间区段名称（名称未登记时如实显示），并用 `TechnicalDetails` 列出每条覆盖区段的 `entityId@versionId`（`:23-45`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。名称行始终可见；`TechnicalDetails` 为原生 `<details>`，两种模式下都可手动折叠，与视图模式无关。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：已接入（`:38`）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`useEngineering`（`apps/web/src/api/engineering.ts:51`），取上下文中的 `spatialScopes` 做名称解析；不额外发请求。无写命令。
5. **证据位置**：`apps/web/src/pages/documentShared.tsx:1-20`（标签与格式化）、`:23-45`（`DocumentCoverage`）。

## apps/web/src/pages/DocumentWorkspace.tsx

1. **用户可见功能**：工程资料工作区（本组体量最大的页面，2553 行）。工具栏：返回监测导入、资料名称搜索、解析状态筛选（全部/待解析/已解析）、刷新、导入文件、共享摘要、最大化阅读（`:1355-1424`）；整页支持拖放文件导入（`:1342-1359`）。左侧三个页签：资料、待整理、处理任务（`:1452-1458`）。资料页用 `DocumentLibraryPane` 列出目录；待整理页逐条显示文件名/字节数、上传状态、解析状态、理解状态标签，失败项可「重试」，已登记资料可「查看资料」，有整理任务的草稿可「核对整理结果」（`:1626-1706`），并支持批量「移除待整理文件」与批次翻页（`:1707-1745`）。阅读区动作：返回目录、资料信息、历史版本、解析历史、适用范围、登记解析纠错、处理与清洗（`:1765-1810`）；原件区用 `DocumentOriginalView` 预览，解析区用 `SourceDocumentContent` 渲染正文，两者均有游标翻页（`:1263-1340`）。三个抽屉分别承载资料适用范围、登记解析纠错、解析历史（`:1812-1830`）；共享摘要走模态框并调用材料命令（`:2410,2476,2529`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无按模式的条件渲染或隐藏。页面级 CSS 只在 `DocumentWorkspace.css:477-484` 提供两条简洁视图密度规则（`.dw-toolbar` 与 `.dw-file-row/.dw-drafts > li` 的 `padding-block`），并附注释「The two view modes share layout」（`DocumentWorkspace.css:476`）。两种模式下功能与信息量完全相同。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。本页大量使用 antd `Tabs`/`Table`/`Drawer`/`Modal` 与自建的 `.dw-*` 结构，属未接入分层组件的典型形态。
4. **依赖的读面或写命令**：读——`readSourceDocument`（`apps/web/src/api/documentWorkspace.ts:52`）、`readSourceImports`（`:36`）、`readSourceIngestionWorkspace`（`apps/web/src/api/sourceIngestion.ts:89`）、`readCurrentReleaseSet`（`apps/web/src/api/operations.ts:1769`）、`readPublishedProjectRuleSet`（`:1736`）、`readShareableKnowledgeRelease`（`:1712`）、`readMaterialImports`（`apps/web/src/api/materials.ts:62`）、`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）、`listWorkspaceSpatialScopes`（`:388`）、`C09_CLIENT_V1.readProjectAccessPresentation`（`apps/web/src/api/http.ts:798`）、`readUploadBase64`（`documentWorkspace.ts:69`）。写——`prepareSourceImport`（`:16`）、`sendSourceImport`（`:29`）、`prepareMaterialCommand`（`materials.ts:117`）、`sendMaterialCommand`（`:128`）、`uploadStagedFiles`（`documentWorkspace.ts:131`）、`matchRecoveryFiles`（`:94`）。
5. **证据位置**：`apps/web/src/pages/DocumentWorkspace.tsx:26-68`（导入）、`:437-560`（读面装配）、`:1043-1060`（上传发送）、`:1355-1460`（工具栏与页签，拖放落点在 `:1357`）、`:1626-1830`（列表与阅读区）、`:2410-2540`（共享摘要与材料命令）。

## apps/web/src/pages/DocumentListPage.tsx

1. **用户可见功能**：单行再导出文件 `export { default } from "./DocumentWorkspace";`（`:1`）。作为路由组件时，用户看到的就是 `DocumentWorkspace` 的全部功能（工程资料工作区），没有任何本页自有内容。
2. **两种视图模式下的呈现**：本页无任何渲染代码，视图模式表现完全继承 `DocumentWorkspace.tsx`（无 `useViewMode`、仅 `DocumentWorkspace.css:477-484` 的密度规则）。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入（作为再导出文件本身不含任何组件）。
4. **依赖的读面或写命令**：无本页自有调用；全部读写经由 `DocumentWorkspace` 转发，见该文件第 4 项。
5. **证据位置**：`apps/web/src/pages/DocumentListPage.tsx:1`。

## apps/web/src/pages/DocumentDetailPage.tsx

1. **用户可见功能**：单行再导出文件 `export { default } from "./DocumentWorkspace";`（`:1`）。与 `DocumentListPage` 指向同一组件，用户看到的就是工程资料工作区，本页不区分列表态与详情态。
2. **两种视图模式下的呈现**：本页无渲染代码，表现完全继承 `DocumentWorkspace.tsx`。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无本页自有调用；全部经由 `DocumentWorkspace` 转发，见该文件第 4 项。
5. **证据位置**：`apps/web/src/pages/DocumentDetailPage.tsx:1`。

## apps/web/src/pages/DocumentOriginalView.tsx

1. **用户可见功能**：资料原件预览。顶部文件条显示文件名与字节数并提供「下载原件」链接（`:358-366`）。按 `previewKind` 分四种呈现：PDF 用 pdfjs 渲染画布 + 文本层，支持上一页/下一页、缩小/放大（0.5～2 倍）与所选资料段的原件区域高亮（`:30-215,377-380`）；图片支持缩放（`:367-376`）；纯文本以 `<pre` 展示（`:364`）；不可预览格式提示下载原文件（`:355`）。读取失败给出「无法预览原件，请下载原文件查看」（`:357`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。缩放按钮、页码与下载在两种模式下一致；差异仅来自 `simple.css:8-22` 的控件高度/换行规则。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`submitQuery`（分支 `engineering-data.source-original-read`，`apps/web/src/api/client.ts:342`）、`readSourceOriginalBytes`（`client.ts:234`）、`sourceOriginalPath`（`client.ts:225`）、`readMaterialDocument`（`apps/web/src/api/materials.ts:185`）、`readMaterialOriginalBytes`（`materials.ts:175`）、`materialDocumentPath`（`materials.ts:166`）、`useEngineering`（`apps/web/src/api/engineering.ts:51`）。无写命令。
5. **证据位置**：`apps/web/src/pages/DocumentOriginalView.tsx:11-21`（导入）、`:22-31`（高亮类型）、`:32-215`（PDF 渲染）、`:222-345`（取数与预览分支）、`:347-388`（渲染）。

## apps/web/src/pages/SourceDocumentContent.tsx

1. **用户可见功能**：解析正文渲染。块按 `sequence` 排序，标题按层级渲染成 h1～h6，段落、代码块（可聚焦）、题注分别呈现（`:163-186`）。表格块支持行列跨度合并，每次最多渲染 50 行，超出时给「加载更多表格行」按钮（`:92-160`）。每块附定位器：可点「定位」按钮（回调 `onLocate`）与页内锚点「#」（`:54-80`）。可按 `highlightSegmentId` 高亮某一资料段（`:203-215`）。空块集提示「暂无可显示的解析正文」。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。正文块、表格与定位器在两种模式下一致；差异仅来自 `simple.css` 全局密度规则。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：无 API 调用。纯 props 渲染（`blocks`、`onLocate`、`onMoreTable`、`highlightSegmentId`）；块类型来自 `@riskflow/contracts/engineering-workspace` 的 `SourceDocumentBlockV1`。
5. **证据位置**：`apps/web/src/pages/SourceDocumentContent.tsx:1-14`（类型与 props）、`:16-51`（标签与定位计算）、`:54-160`（定位器与表格）、`:163-235`（渲染）。

## apps/web/src/pages/SourceIngestionReview.tsx

1. **用户可见功能**：资料智能整理核对工作区。头部显示状态标签（读取中/待处理/进行中/已确认/失败）、方案版本、「刷新整理结果」与「返回资料选择」（`:1282-1306`）。状态区按 `configuration-missing`/`failed`/`pending`/`running`/`confirmed` 给出不同 Alert（`:1320-1348`）。四张卡：「1. 原件与整理结果核对」左边选资料并并排看原件与解析正文，右边是整理结果预览表（校验通过/存在阻断项、观测条数、逐行排除测点、「读取后续预览」，`:1358-1448`）；「2. 资料分类」逐资料选资料类型（`:1449-1491`）；「3. 来源列语义与表格方案」选表格、设表布局（长表/宽表）、表头行与来源列语义（`:1492-1725`）；「4. 疑点与来源更正」逐条「接受更正 / 拒绝更正」（`:1726-1798`）。底部「保存核对方案」与「确认资料整理结果」（`:1800-1837`）。页面在 pending/running 时每 4 秒自动轮询，最多 450 次（`:1082-1093`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。四张 `Card` 均未用 `simpleDisclosure`，两种模式下内容一致展开。轮询、脏标记（`dirty`）与「先保存方案再预览」提示都是业务状态分支，与视图模式无关。
3. **是否接入分层组件**：Card：已接入（`:1358,1449,1492,1726`）。DataTable：未接入（预览表格是自建的 `PreviewTable`/`SourceTable` 组件，不使用 antd `Table` 也不使用 `DataTable`）。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readSourceIngestionWorkspace`（`apps/web/src/api/sourceIngestion.ts:89`）、`readSourceIngestionSlice`（`:126`）、`previewSourceIngestionWorkspace`（`:109`）。写——`prepareSourceIngestionCommand`（`:57`，`save-review` 与 `confirm` 两种 payload）、`sendSourceIngestionCommand`（`:75`）。
5. **证据位置**：`apps/web/src/pages/SourceIngestionReview.tsx:23-31`（导入）、`:1055-1110`（主组件与轮询）、`:1136-1280`（方案编辑与两条写命令）、`:1282-1846`（渲染）。

## apps/web/src/pages/MaterialLibraryPage.tsx

1. **用户可见功能**：资料库页（1991 行），按 URL 参数分两个分区（`Segmented`：工程资料库 / 公共资料库，`:353-371`）。公共资料库分区：工具栏含搜索、刷新、「工程已采用」、「导入文件」（仅维护资格时渲染，`:880-922`）；左侧页签「资料 / 导入记录」（`:963-969`），资料列表复用 `DocumentLibraryPane`（含批量选择与「查看已选」），导入记录按批次列出文件、状态与失败原因，并可「重试失败项」「恢复未上传文件」（`:1000-1073`）。阅读区动作为「返回目录 / 资料信息 / 解析历史 / 重新解析 / 采用到当前工程」（仅规范类且已发布可采用，`:1115-1188`），原件与解析正文并排对照。四个抽屉/模态：导入公共资料（含失败恢复）、解析历史、「资料信息」（名称、文档类型、可见范围「库内共享 / 指定账号」、发布、撤回发布）、采用到当前工程（选区段范围后「确认采用」）；另有「工程已采用」抽屉列出采用列表，可按精确修订读取并「撤回采用」（`:1200-1400,1477-1500,1520-1560,1690-1860`）。工程资料库分区只读列出本工程已登记资料（名称、版本、解析状态），点击跳到 `/projects/documents/:docId` 深链（`:1893-1991`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。所有抽屉、模态与页签在两种模式下完全一致；差异仅来自 `simple.css:8-22`（控件高度、按钮换行）与 `:119-123`（antd 模态/抽屉字号）。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入（列表走 `DocumentLibraryPane` 自绘 `<ul>`）。TechnicalDetails：已接入（`:247-262`，仅在 `MaterialAdoptionSummary` 的 `detail` 分支列出采用/发布/原件/授权范围/记录时间）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readMaterialCatalog`（`apps/web/src/api/materials.ts:75`）、`readMaterialImports`（`:62`）、`readMaterialDocument`（`:185`）、`readMaterialOriginalBytes`（`:175`）、`readMaterialAdoptions`（`:140`）、`readSourceDocument`（`apps/web/src/api/documentWorkspace.ts:52`）、`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）、`listEngineeringWorkspaceSpatialRevisions`（`:284`）、`listWorkspaceSpatialScopes`（`:388`）、`readUploadBase64`（`documentWorkspace.ts:69`）。写——`prepareMaterialImport`（`materials.ts:37`）、`sendMaterialImport`（`:50`）、`prepareMaterialCommand`（`:117`）、`sendMaterialCommand`（`:128`）、`prepareMaterialAdoptionCommand`（`:88`）、`sendMaterialAdoptionCommand`（`:102`）、`uploadStagedFiles`（`documentWorkspace.ts:131`）、`matchRecoveryFiles`（`:94`）。
5. **证据位置**：`apps/web/src/pages/MaterialLibraryPage.tsx:1-73`（导入）、`:79-133`（公共导入准备与上传）、`:218-262`（采用摘要与 `TechnicalDetails`）、`:341-378`（分区与页组件）、`:466-620`（读面装配）、`:963-1290`（公共分区渲染）、`:1290-1880`（抽屉与模态）、`:1888-1991`（工程分区）。

## apps/web/src/pages/StandardLibraryPage.tsx

1. **用户可见功能**：规范标准库页（只读）。页头「规范标准库」与副标题「规范标准身份、条款定位与已登记条文（只读）」（`:26-32`），下方是治理分组导航 `GovernanceGroupNav`（`:34`）。目录主体来自 `GovernanceCatalogSection`，先给三个统计：标准条目数、已登记条文数、证据定位数（`:48-62`）。逐条列出标准身份、版本、标准层级（国家/行业/企业）、条款定位、适用性（工法/地层/阶段）、已登记条文正文（未登记时显式说明「该条目未登记条文正文」）、证据定位链接（`:63-97`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。统计区 `GovernanceStats` 与条目列表在两种模式下一致；`.gov-field-grid` 栅格在简洁视图下塌成单列（`simple.css:130-152` 中的 `.gov-field-grid` 规则）。`TechnicalDetails` 是原生 `<details>`，两模式均可手动折叠。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：已接入（`:98`）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——本页不直接发请求；数据来自 `GovernanceCatalogSection`（`apps/web/src/pages/knowledgeShared.tsx:412`），其读面为 `listKnowledgeDefinitions`（`apps/web/src/api/operations.ts:802`）与 `readExactGovernanceBody`（`apps/web/src/pages/knowledgeShared.tsx:288`），均经 `usePageQuery` 调用。无写命令。
5. **证据位置**：`apps/web/src/pages/StandardLibraryPage.tsx:1-10`（导入）、`:12-15`（层级标签）、`:26-99`（渲染）。

## apps/web/src/pages/MonitoringImport.tsx

1. **用户可见功能**：导入监测数据页（2634 行）。页头「导入监测数据」与副标题，右侧「返回资料目录 / 返回监测目录」链接（`:1564-1578`）。卡「手工录入与标准接口交付」用 `Segmented` 切换手工录入与标准接口，直填精确监测序列、本次记录键、观测时间、原始值、单位等字段，给出交付预览与提交（`:1581-1870`）。卡「1. 选择监测资料」提供「恢复已有整理任务」「选择已解析资料」「选择关联基准资料」「导入新资料」链接与「开始智能整理」；关联资料可逐个移除（`:1874-1993`）。卡「2. 智能整理与核对」内嵌 `SourceIngestionReview`（`:1995-2018`）。卡「3. 测点设置与预览」选监测所属区段、看整理结果预览表、逐测点填单位换算与来源基准、「核验测点设置」、再「确认导入这批监测数据」（`:2103-2260`）。卡「4. 导入结果」列出导入任务与失败项，可刷新与重试（`:2263-2410`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。四张 `Card` 均未用 `simpleDisclosure`，两模式一致展开。页面使用 antd `Table` 直接渲染多张表（`:652,1814,2026,2143,2165,2232,2287,2352,2398`），这些表不受 `DataTable` 的简洁视图列隐藏规则影响。
3. **是否接入分层组件**：Card：已接入（`:1553,1581,1874,1995,2103,2263`）。DataTable：未接入。TechnicalDetails：未接入。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）、`readSourceDocument`（`apps/web/src/api/documentWorkspace.ts:52`）、`listMonitoringSeries`（`apps/web/src/api/operations.ts:407`）、`C09_CLIENT_V1.readProjectAccessPresentation`（`apps/web/src/api/http.ts:798`）、`readSourceIngestionWorkspace`（`apps/web/src/api/sourceIngestion.ts:89`）。写——`prepareSourceIngestionCommand`（`sourceIngestion.ts:57`）、`sendSourceIngestionCommand`（`:75`）、`prepareMonitoringDeliveryCommand`（`apps/web/src/api/monitoringWorkspace.ts:238`）、`prepareCommitPreparedMonitoringImportCommand`（`:181`）、`prepareRetryMonitoringImportCommand`（`:194`）、`sendMonitoringWorkspaceCommand`（`:226`）。
5. **证据位置**：`apps/web/src/pages/MonitoringImport.tsx:41-70`（导入）、`:701-900`（读面装配）、`:1045-1290`（命令准备与提交）、`:1553-1870`（交付卡）、`:1874-2410`（四步主流程）。

## apps/web/src/pages/MonitoringDetailPage.tsx

1. **用户可见功能**：监测数据页（序列列表态 + 单序列详情态，1629 行）。列表态：三个 KPI（监测序列条数、本页列出、已有冻结数据）、监测序列表（点行进入详情）、逐序列引用的 `TechnicalDetails`、「下一批监测序列」（`:722-802`）。详情态：序列抬头（指标、单位、批次数、版本标签）、「当前知识阈值」卡、「实测趋势」卡（趋势图与批次入口，`:100-215`）、「计算策略与快照生成」卡（策略表、「登记计算策略」按钮、「为此序列导入新批次」链接，`:847-1030`）、「快照目录」卡（按监测截止点、可用性、覆盖率选择快照，`:1043-1120`）、「监测快照」卡（监测曲线、快照特征、可用性、快照证据定位，`:1122-1285`）、「批次与快照登记事实」卡（表格 + 引用详情，`:1286-1330`）。策略登记抽屉里可冻结快照（`:1497-1620`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用。多个 `Card` 均未用 `simpleDisclosure`，两模式一致。监测序列 `DataTable`（`:759`）的列未标 `secondary`，简洁视图不隐藏列。另有两处直接使用 antd `Table`（`:879` 策略表、`:1400` 样本表），不受 `DataTable` 规则影响。
3. **是否接入分层组件**：Card：已接入（`:100,745,807,821,833,847,1043,1047,1122,1131,1147,1151,1172,1263,1286`）。DataTable：已接入（`:759,1287`）。TechnicalDetails：已接入（`:788,1232,1311`）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readMonitoringSeriesDetail`（`apps/web/src/api/operations.ts:444`）、`readMonitoringSnapshot`（`:715`）、`listMonitoringSeries`（`:407`）、`readCurrentReleaseSet`（`:1769`）、`readEngineeringWorkspaceSnapshots`（`apps/web/src/api/engineeringWorkspace.ts:239`）、`materialDocumentPath`（`apps/web/src/api/materials.ts:166`）、`C09_CLIENT_V1.readProjectAccessPresentation`（`apps/web/src/api/http.ts:798`）。写——`prepareRegisterMonitoringPolicyCommand`（`apps/web/src/api/monitoringWorkspace.ts:200`）、`prepareFreezeMonitoringSnapshotCommand`（`:213`）、`sendMonitoringWorkspaceCommand`（`:226`）。
5. **证据位置**：`apps/web/src/pages/MonitoringDetailPage.tsx:23-47`（导入）、`:78-320`（趋势与批次组件）、`:487-570`（读面装配）、`:637-650`（命令发送）、`:700-830`（列表态与详情抬头）、`:833-1030`（阈值与策略）、`:1043-1330`（快照区）。

## apps/web/src/pages/ProjectOverviewPage.tsx

1. **用户可见功能**：工程概览页。页头标题为工程名（未就绪时「工程概览」），副标题「工程概况、版本、空间区段与获准成员」，右上角工程状态标签（`:287-299`）与二级导航（`:301`）。上下文未就绪时给出四种状态卡：未选择工程、加载中、无权访问、加载失败（带重试）（`:303-330`）。查看历史修订时给出只读横幅与「回到当前修订」（`:332-342`）。四个 KPI：登记资料、监测序列、知识版本、适用性缺失维度（`:344-368`）。「工程口径」卡按三个必含维度显示施工工法/地层条件/工程阶段，缺失者标「缺失」（`:369-390`）。「工程业务版本」卡列出历次业务修订并可「查看该版本」（`:391-427`）。「空间与适用性」卡默认只显示当前有效区段，可勾选「显示历史区段修订」，表列含区段、工点、业务修订链接、生效期间、上级区段、里程、状态、适用性（`:428-482`）。「获准成员」卡列表并给出「成员维护」链接（`:483-522`）。「资料概况」「监测概况」两卡只给条数（`:523-552`）。「知识版本」卡按对象类型列出已发布版本（`:553-580`）。页尾一份 `TechnicalDetails` 汇总工程、修订、区段与知识版本引用（`:582-614`）。
2. **两种视图模式下的呈现**：本页是本组唯一接入 `ViewDisclosure` 语义的文件，且不直接调用 `useViewMode`，而是通过 `Card` 的 `simpleDisclosure` 参数间接生效：「工程业务版本」（`:375-377`）与「知识版本」（`:553-555`）两张卡传了 `simpleDisclosure`。按 `components/Card.tsx:32-38` 与 `components/ViewDisclosure.tsx:11-21,55-66`：完整视图下这两张卡恒展开且折叠标题不可见；简洁视图下默认折叠、标题变成可点按钮。两张卡的 `disclosureRequired` 分别取 `versions.state.kind !== "ready" || versions.moreError !== null`（`:376`）与 `releases.state.kind !== "ready"`（`:554`），即数据未就绪或续页失败时强制展开且按钮禁用。其余 `Card`（工程口径、空间与适用性、获准成员、资料概况、监测概况、四个状态卡）无 `simpleDisclosure`，两模式一致展开。三处 `DataTable`（`:387,446,493`）列均未标 `secondary`，简洁视图不隐藏列。`.pjov-dims` 与 `.pjov-kpis` 在简洁视图下分别塌成单列与自适应多列（`simple.css:130-152,154-156`）。
3. **是否接入分层组件**：Card：已接入（`:295,300,305,310,356,375,409,482,523,538,553`）。DataTable：已接入（`:387,446,493`）。TechnicalDetails：已接入（`:584`）。ViewDisclosure：已接入（经 `Card` 的 `simpleDisclosure`，`:376,554`；本页未直接 import `ViewDisclosure`）。
4. **依赖的读面或写命令**：读——`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）、`listSourceCatalog`（`apps/web/src/api/operations.ts:268`）、`listMonitoringSeries`（`:407`）、`readCurrentReleaseSet`（`:1769`）、`listEngineeringWorkspaceProjectRevisions`（`engineeringWorkspace.ts:268`）、`listEngineeringWorkspaceSpatialRevisions`（`:284`）、`listWorkspaceMemberships`（`:375`）、`currentSpatialRevisionByScope`（`engineeringWorkspace.ts`）。无写命令；「查看该版本」「回到当前修订」只改 URL 选择器。
5. **证据位置**：`apps/web/src/pages/ProjectOverviewPage.tsx:5-30`（导入）、`:136-170`（读面装配）、`:218-278`（三组列定义）、`:287-614`（渲染，含 `:375-377` 与 `:553-555` 两处 `simpleDisclosure`）。

## apps/web/src/pages/ProjectRuleCompilationPage.tsx

1. **用户可见功能**：工程规则页（2358 行）。页头「工程规则」，链接「评分规则」「公共资料」，按钮「刷新」「新建编制」「修订来源」（`:1609-1630`）。能力不可用时给出「工程规则编制尚未启用」说明与返回入口（`:1631-1640`）。左侧会话列表（会话标签、回到开头、下一批会话，`:1642-1690`）。主区显示会话摘要、规则/条款/来源/缺项计数、会话与冻结清单引用的 `TechnicalDetails`、「查看最近草稿」「确认发布」「查看阻断原因」「查看编制任务」链接（`:1691-1786`）。十个页签：规则正文、条款、来源、覆盖、差异、待解决、校验、发布范围、配置、来源影响；「来源影响」页签额外有「包含已解决」复选框（`:1787-1806`）。各页签正文分别渲染规则成员、条款、来源条目与来源原件链接、覆盖情况、差异对比、缺项、校验发现、发布范围、配置版本与来源影响（`:1810-1990`）。页尾分页（`:1990-2000`）。三个模态：「来源正文」（宽 960，含原件定位，`:2001-2045`）、「新建编制会话 / 修订编制来源」（选范围、节点、参考件、补充说明与理由，`:2046-2248`）、「确认发布」（选发布范围与工件，`:2249-2355`）。
2. **两种视图模式下的呈现**：无 `useViewMode` 调用，无模式分支。十个页签、两处 `TechnicalDetails` 组（草稿引用 `:326`、会话/冻结清单 `:1721`）与各条目内的 `TechnicalDetails` 在两种模式下完全一致。页签内容靠 URL 参数 `section` 切换，不是视图模式分支。
3. **是否接入分层组件**：Card：未接入。DataTable：未接入。TechnicalDetails：已接入（`:326,507,616,684,777,957,985,1043,1721,1856,1878,1893,1914,1921,1928,1971`）。ViewDisclosure：未接入。
4. **依赖的读面或写命令**：读——`readRuleCompilation`（`apps/web/src/api/projectRules.ts:43`）、`readCurrentReleaseSet`（`apps/web/src/api/operations.ts:1769`）、`readKnowledgeRelease`（`:1684`）、`readMaterialCatalog`（`apps/web/src/api/materials.ts:75`）、`readEngineeringWorkspaceContext`（`apps/web/src/api/engineeringWorkspace.ts:173`）。写命令通过 `readRuleCompilation` 的写分支与 `compilationPlan`/`compilationConfirmAction`（`:145,199`）构造，具体发送函数未确认。
5. **证据位置**：`apps/web/src/pages/ProjectRuleCompilationPage.tsx:20-40`（导入）、`:145-253`（确认动作与计划构造）、`:1157-1300`（读面装配）、`:1425-1510`（准备与发布读面）、`:1609-1786`（页头与会话区）、`:1787-2000`（页签与正文）、`:2001-2355`（三个模态）。

---

## 本组未接入分层组件的文件清单

分层组件口径：`Card`、`DataTable`、`TechnicalDetails`、`ViewDisclosure`（`Card` 的 `simpleDisclosure` 视为间接接入 `ViewDisclosure`）。

### 四项全部未接入（10 个）

1. `apps/web/src/pages/project/ProjectMembershipForm.tsx`
2. `apps/web/src/pages/project/ProjectNavigationGroups.tsx`
3. `apps/web/src/pages/project/ProjectOpeningForm.tsx`
4. `apps/web/src/pages/documents/DocumentLibraryPane.tsx`
5. `apps/web/src/pages/documents/DocumentReaderPane.tsx`
6. `apps/web/src/pages/DocumentWorkspace.tsx`
7. `apps/web/src/pages/DocumentListPage.tsx`
8. `apps/web/src/pages/DocumentDetailPage.tsx`
9. `apps/web/src/pages/DocumentOriginalView.tsx`
10. `apps/web/src/pages/SourceDocumentContent.tsx`

### 逐项接入矩阵

| 文件 | Card | DataTable | TechnicalDetails | ViewDisclosure |
| --- | --- | --- | --- | --- |
| project/IngestionFacts.tsx | ✅ 310 | ❌ | ✅ 112 等 | ❌ |
| project/IngestionPage.tsx | ✅ 173 | ✅ 209/254/323 | ❌ | ❌ |
| project/ProjectContextPage.tsx | ✅ 83 | ❌ | ❌ | ❌ |
| project/ProjectMembersPage.tsx | ✅ 218 | ✅ 226 | ❌ | ❌ |
| project/ProjectMembershipForm.tsx | ❌ | ❌ | ❌ | ❌ |
| project/ProjectNavigationGroups.tsx | ❌ | ❌ | ❌ | ❌ |
| project/ProjectOpeningForm.tsx | ❌ | ❌ | ❌ | ❌ |
| project/ProjectOpeningPage.tsx | ✅ 106 | ❌ | ❌ | ❌ |
| project/SourceProcessingActions.tsx | ✅ 195 | ❌ | ✅ 424 | ❌ |
| documents/DocumentLibraryPane.tsx | ❌ | ❌ | ❌ | ❌ |
| documents/DocumentReaderPane.tsx | ❌ | ❌ | ❌ | ❌ |
| documentShared.tsx | ❌ | ❌ | ✅ 38 | ❌ |
| DocumentWorkspace.tsx | ❌ | ❌ | ❌ | ❌ |
| DocumentListPage.tsx | ❌ | ❌ | ❌ | ❌ |
| DocumentDetailPage.tsx | ❌ | ❌ | ❌ | ❌ |
| DocumentOriginalView.tsx | ❌ | ❌ | ❌ | ❌ |
| SourceDocumentContent.tsx | ❌ | ❌ | ❌ | ❌ |
| SourceIngestionReview.tsx | ✅ 1358 | ❌ | ❌ | ❌ |
| MaterialLibraryPage.tsx | ❌ | ❌ | ✅ 247 | ❌ |
| StandardLibraryPage.tsx | ❌ | ❌ | ✅ 98 | ❌ |
| MonitoringImport.tsx | ✅ 1553 | ❌ | ❌ | ❌ |
| MonitoringDetailPage.tsx | ✅ 100 | ✅ 759/1287 | ✅ 788/1232/1311 | ❌ |
| ProjectOverviewPage.tsx | ✅ 295 | ✅ 387/446/493 | ✅ 584 | ✅（经 Card simpleDisclosure 376/554） |
| ProjectRuleCompilationPage.tsx | ❌ | ❌ | ✅ 326 等 | ❌ |

### 未确认项

- `ProjectRuleCompilationPage.tsx` 的实际写命令发送函数：页面只见到 `readRuleCompilation`（`apps/web/src/api/projectRules.ts:43`）与本地计划构造（`:145-253`），未在本组检索中定位到独立的发送函数名，记为「未确认」。
