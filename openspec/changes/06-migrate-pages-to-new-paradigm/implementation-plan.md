# Implementation Plan

## 1. 实施基线与权威来源

- **Base commit**：`13685b2df3ea213d064ca39a4059867699f50a68`（`git rev-parse HEAD`）。
- **工作树状态**：会话前既有的 `.scratch/simplify-risk-workflow/**` 未提交改动与未跟踪的 `openspec/changes/01`–`07` 保持原样；本 change 不触碰 `.scratch/**`。
- **直接依赖 change**：`02-unify-authorization-on-actions`、`03-reshape-command-and-read-surfaces`、`04-establish-evaluation-units-and-bindings`、`05-rework-assistant-workspace` 必须先归档。归档顺序 02→03→04→05→06。
- **权威规格**：本 change 的 8 份 delta（57 条 Requirement）与 `design.md` 的 D-01～D-17；原型与落位依据 `.scratch/simplify-risk-workflow/simple-view-board-prototype-v2/`、`.scratch/simplify-risk-workflow/full-view-admin-prototype/`、`.scratch/simplify-risk-workflow/walkthrough-04/`、`.scratch/simplify-risk-workflow/page-migration-matrix.md`、`.scratch/simplify-risk-workflow/legacy-adjudication.md`。
- **就绪判断**：规划工件齐备，`openspec validate 06-migrate-pages-to-new-paradigm --strict --no-interactive` 通过。实施前置是 02–05 已归档并提供动作判权、闭合命令目录与读面归并、审批提交与决定、单元与绑定与只读预检、助手会话与取消入口、提交评分／提交处置建议／工作流停用与回滚命令；任一命令缺失时对应入口不渲染并按 §7 升级条件上报。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | 新增 `apps/web/src/app/pageAddressTable.ts`（无既有符号） | 新建页面身份与地址表，作为路由注册、导航与深链的唯一事实源 | 页面根地址、页内地址、所属视图、门禁类型与导航归属只在该模块定义一次 |
| IP-02 | `apps/web/src/app/routes.ts`（`resolveWebRoute:580`、`applyWebPathAliasV1:444`、`registeredTargetMatches:432`、`staticShapeOf:237`、`knownRouteId:184`）；`apps/web/src/app/business-routes.ts`（`BusinessRouteSeedV1:31-44`、`BUSINESS_ROUTE_SEEDS_V1`、`createBusinessRouteRegistryV1:658`） | 保留精确逐段匹配、静态段优先与相交模板拒绝；注册表改为由地址表派生 | 路由路径不得在种子、导航与深链三处各写一份 |
| IP-03 | `apps/web/src/app/App.tsx`（门禁 `:309-326`、`contextChange:664`）；`apps/web/src/app/routes.ts:42` | 门禁判定集中到壳层，按地址表门禁类型执行 | 门禁类型不得在页面内再判断一次 |
| IP-04 | `apps/web/src/api/client.ts:312`（`requestedSpatialScopeRefs: []`）、`:392`（`input.spatialScopeRefs`）；`apps/web/src/app/App.tsx`（`writeProjectToUrl:613`、`writeScopeToUrl:638`、`writeProcessToUrl:654`） | 沿用既有上下文动作与地址写回；补范围三元组下发与全部范围开关 | 范围三元组只由范围条与既有上下文动作写入，开关不得改写 |
| IP-05 | `apps/web/src/shell/navigation.ts`（条目位表 `:55-171`、`navEntriesForMode:173`、`navigationPermission:189`）；`apps/web/src/shell/NavGroups.tsx`（`:52-77`、`:88-121`）；`apps/web/src/shell/AppShell.tsx`（`:40`、`:589`、`:636`、`:687-694`）；`apps/web/src/components/ModeSwitch.tsx:18-25`；`apps/web/src/app/viewMode.tsx`（`ViewMode:3`、存储键 `:5`、`saveViewModePreference:17`、`ViewModeProvider:31-59`、默认 `:48-49`） | 沿用资格三态、禁用形态与账号偏好存储；条目改为引用页面身份 | 导航条目集合不得与地址表分叉；模式开关可见性只由服务端身份决定 |
| IP-06 | `apps/web/src/components/ViewDisclosure.tsx`（`viewDisclosureOpenV1:11`、定义 `:27-81`）；`apps/web/src/components/ViewDisclosure.css:43-70`；`apps/web/src/components/Card.tsx`（`:11`、`:18`、`:32-35`）；`apps/web/src/components/DataTable.tsx`（`:13`、`:45`、`:76-86`）；`apps/web/src/theme/simple.css`；`apps/web/src/theme/global.css:1`；`apps/web/src/theme/tokens.css:131-159`、`:161-165` | 呈现深度改由既有令牌与设计系统组件承担；四件旧分层组件整体删除 | 不得保留第二套折叠、展开或列隐藏机制；颜色只取自生产令牌 |
| IP-07 | `apps/web/src/pages/RiskOverviewPage.tsx`、`apps/web/src/pages/RiskOverviewPage.css:32/:37`、`apps/web/src/pages/ProjectOverviewPage.tsx`（`:115`、`:376/:554`） | 沿用既有总览读面与七态；风险态势摘要、历史运行区与工程概览读侧内容并入 | 看板不新增写入口；统计口径与时点沿用原读面 |
| IP-08 | `apps/web/src/pages/DocumentListPage.tsx`、`apps/web/src/pages/DocumentDetailPage.tsx`、`apps/web/src/pages/MonitoringDetailPage.tsx`、`apps/web/src/pages/project/IngestionPage.tsx` | 三址合一为资料与监测页，资料详情、监测序列与接入任务转为页内地址 | 段落级范围绑定与监测序列绑定状态只来自既有读面 |
| IP-09 | 识别相关页面（`apps/web/src/pages/`）、`apps/web/src/pages/traceChain.tsx:109` | 沿用识别读面与既有任务详情；补按范围启动识别与只读预检入口；检索结果查看迁为识别页深链视图 | 检索结果查看只有一份视图，不在两页各建一份 |
| IP-10 | 评估相关页面（`apps/web/src/pages/`） | 沿用评估读面与命令；补评分与规则事实提交入口 | 接受与改判仍在决定队列页 |
| IP-11 | `apps/web/src/pages/WarningCenterPage.tsx`（`:95`）、`apps/web/src/pages/WarningDetailPage.tsx`（`:405/:459/:498`）、`apps/web/src/pages/ResponseRecommendationSection.tsx`（`:54`、`:381`） | 沿用预警与处置读面；补处置建议与校准建议提交入口 | 采纳、拒绝与关闭仍在决定队列页 |
| IP-12 | 风险详情与关联图相关页面（`apps/web/src/pages/`）、`apps/web/src/pages/traceChain.tsx:109` | 关联图谱并入风险记录详情页分区；页签内追溯沿用既有 `trace-chain` 读面 | 八段链拼装只有前端一处实现 |
| IP-13 | 处置任务工作区相关页面（`apps/web/src/pages/`） | 沿用七类关系与八环事实；子记录寻址改为任务详情页的页内地址 | 任务与子记录仍分别授权与核验版本 |
| IP-14 | 报告导出相关页面（现状 `/report/export`） | 沿用范围预览、统一确认与工件下载 | 报告范围由来源固定，不回落其它来源 |
| IP-15 | `apps/web/src/agent/agentShared.tsx:85`；助手工作台与任务详情相关页面 | 沿用助手运行时；补取消任务提交入口 | 助手运行时与对话语义归 `05`，本 change 不改 |
| IP-16 | `apps/web/src/pages/ReviewQueueSection.tsx`（`:71`）、`apps/web/src/pages/ReviewDetailPage.tsx` | 沿用 03 的审批提交与决定读面；提升为独立决定队列页 | 批量决定是多个独立命令，不新增批量端口 |
| IP-17 | `apps/web/src/pages/RuleSetsPage.tsx`（`:212`、`:172/:202`）；治理目录相关页面 | 沿用治理目录与精确修订／发布读取；九个二级入口与四个只读目录落在治理页 | 治理状态只来自修订／发布事实 |
| IP-18 | 成员与资料访问相关页面（现状 `/projects/members`） | 地址沿用；入口归完整视图治理与管理组 | 授权修订仍写审计 |
| IP-19 | 审计活动与台账相关页面（现状 `/review-audit/audit`） | 地址沿用；台账行内核对与独立台账筛选沿用既有读面 | 审计记录不可异步静默丢弃 |
| IP-20 | `apps/web/src/pages/traceChain.tsx:109`；`apps/web/test/trace-inspector.test.tsx` | 沿用既有 `trace-chain` 投影读面与检查器实现；落到风险详情与追溯页 | 不重算链边、不跨权限拼接、不混版本 |
| IP-21 | `apps/web/src/pages/scope/ScopeUnitsPage.tsx`、`apps/web/src/pages/scope/SpatialScopeUnits.tsx`（`:266-275`、`:292`）、`apps/web/src/pages/project/ProjectContextPage.tsx`、`apps/web/src/pages/ProjectRuleCompilationPage.tsx`、`apps/web/src/app/ScopeActionProvider.tsx:28` | 单元与工序、上下文、规则编制与公共资料采用并入工程准备页 | 页面级范围写入仍只经 `useScopeAction` |
| IP-22 | `apps/web/src/quality/QualityPage.tsx`（`createQualityAssessmentRouteContribution:267`、`/assessment/quality`）、`apps/web/src/main.tsx:314-320` | 地址与七项指标窄投影沿用；入口归完整视图治理与管理组 | 不做全库投影 |
| IP-23 | `apps/web/src/pages/ops/DataSourcesPage.tsx:1-49`、`apps/web/src/pages/MaterialLibraryPage.tsx`；系统管理相关页面（现状 `/ops/*`） | 系统管理页根 `/ops`，五项与公共资料维护分区；工作流停用与回滚入口；备份与恢复整族移除 | 不呈现假恢复按钮；命令未提供时不渲染入口 |
| IP-24 | `apps/web/test/business-routes.test.ts`、`routing-context-actions.test.ts`、`scope-units.test.tsx`、`ssr-shells.test.tsx`、`view-mode.test.tsx`、`design-system.test.tsx`、`governance-groups.test.ts`、`identification-scope.test.tsx`、`assessment-scope.test.tsx`、`scope-ribbon-options.test.ts`、`trace-inspector.test.tsx`、`confirmation.test.ts`、`quality.test.tsx`、`apps/web/test/browser/*.spec.ts` | 改写固化旧地址与旧页面集合的断言；新增地址表、门禁、全部范围开关、视图模式与旧组件移除的断言 | 断言落在可观察行为与结构化字段，不锁定文案、字段顺序或 CSS 类名 |
| IP-25 | `apps/web/test/browser/business-server.mjs`（`startBusinessBrowserServer`）、`apps/web/test/browser/server.mjs`、`playwright.config.ts`、既有原生缩放脚本 `apps/web/test/browser/simplified-workflow-native-zoom.mjs`（调用形态参考） | 复用真实生产构建 + 真实 HTTPS/授权/投影接缝 + 真实 PostgreSQL 夹具；新增十七页验收 spec 与原生缩放取证脚本 | 不以视口尺寸、`deviceScaleFactor` 或 CSS 缩放冒充原生缩放 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 页面集合与唯一规范地址（十七页各有唯一规范地址、旧深链直接失效、地址表是唯一事实源） | 新增 `apps/web/src/app/pageAddressTable.ts` | 导出十七页页面身份、页面根地址、页内地址模板、所属视图、门禁类型与导航归属；按 design D-01／D-02 登记 | 不引入后端契约；不导出第二份地址清单 |
| IP-02 | 1.2、1.3 | SH-R1 路由必须精确匹配已登记规范地址（SH-S07～SH-S10）；页面集合与唯一规范地址 | `apps/web/src/app/routes.ts`、`apps/web/src/app/business-routes.ts` | 删除 `WEB_LEGACY_PATH_ALIASES_V1:310`、`REVIEW_LEGACY_ROOT_PATHS_V1:326`、`reviewLegacyRootTarget:329`、`reviewLegacyTaskTarget:341`、`LEGACY_PROJECT_PATH_TEMPLATES_V1:361`、`matchesLegacyProjectTemplate:369`、`LEGACY_RUN_RECORD_PATHS_V1:385`、`assessmentLegacyStartTarget:396`、`assessmentLegacyReassessmentTarget:408`、`applyWebPathAliasV1:444` 及其旧空间区段别名分支 `:486`；注册表由地址表派生；删除被合并、移除或迁址页面的种子与页面组件 | 保留静态段优先、相交模板注册拒绝与未知路径统一未找到；不得保留任何别名或重定向 |
| IP-03 | 2.1 | 四页整页门禁与详情页不门禁（缺范围时整页只剩范围条、详情页按对象自身范围呈现、缺工程不泄露业务内容） | `apps/web/src/app/App.tsx`、`apps/web/src/app/routes.ts` | 门禁按地址表门禁类型判定；缺工程、缺评估单元、缺本次工序三种状态由壳层统一呈现；详情页按对象自身范围呈现并提供经统一入口的「切到该范围」 | 不在页面内新增门禁判断；不发起空范围或跨范围查询；不新增页面内范围选择器 |
| IP-04 | 2.2、2.3 | 业务列表必须默认按当前范围过滤并提供全部范围只读开关（开关状态写进地址且可还原、开关不解除门禁也不允许写入、列表明示所按范围） | `apps/web/src/api/client.ts`、`apps/web/src/app/App.tsx` | 列表请求下发当前范围三元组（改 `:312` 的硬编码空数组，走 `:392` 的既有入参）；开关状态写进地址；开关打开时写操作先要求落回具体范围 | 不改写范围条管理的当前范围三元组；不构成第二个范围选择器；不在全部范围下提交写命令 |
| IP-05 | 3.1、3.2 | SH-R2 分组导航必须按十七页规范地址组织；SV-R1 双视图与账号偏好（SV-S01、SV-S02） | `apps/web/src/shell/navigation.ts`、`apps/web/src/shell/NavGroups.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/components/ModeSwitch.tsx`、`apps/web/src/app/viewMode.tsx` | 条目改为引用页面身份；简洁视图「日常工作」组与范围条下四段阶段导航；完整视图「治理与管理」组七页；系统管理仍为辅助入口且只在最高系统管理员下出现；模式开关只对系统管理员呈现，一般用户固定简洁视图 | 保留资格三态与禁用形态；切换不改地址、精确引用、筛选、分页、未提交输入、任务与权限 |
| IP-06 | 3.3 | 视图呈现深度必须由唯一令牌与组件机制承担（四件旧分层组件不再存在、颜色只来自生产令牌、展开不丢状态）；SV-R2；UI-R1（UI-S01、UI-S02） | `apps/web/src/components/ViewDisclosure.tsx`、`ViewDisclosure.css`、`Card.tsx`、`DataTable.tsx`、`apps/web/src/theme/simple.css`、`global.css`、`tokens.css`、`apps/web/src/shell/AppShell.tsx:40` | 删除四件旧分层组件；把 `.view-mode-switch` 与 `.data-table-options` 样式迁入设计系统组件；去掉 `global.css:1` 的 `simple.css` 引入；清除页面样式中未受控调色板 fallback | 不保留第二套折叠或列隐藏机制；颜色只取自生产令牌；不请求原型目录或外部资源 |
| IP-07 | 4.1 | OV-R8（OV-S17～OV-S21）；UI-OV1（UI-OV-S01）；风险态势必须按有界所属摘要呈现；历史运行必须聚合两类有界只读运行事实；工程上下文与发布集合（读侧） | `apps/web/src/pages/RiskOverviewPage.tsx`、`RiskOverviewPage.css`、`ProjectOverviewPage.tsx` | 看板首屏三段、单元×工序矩阵、历史运行区与风险态势摘要并入；工程概览读侧内容并入；旧运行与旧待办深链不再解析 | 看板工程级只读、不出现写入口；统计明示范围与时点；不合并为统一待办总数 |
| IP-08 | 4.2 | 资料与监测必须合并为单一页面承载（三址合一、未绑定对象明确标注、失败按原因码归类）；资料库必须按工程资料与公共资料分区呈现（工程资料侧） | `apps/web/src/pages/DocumentListPage.tsx`、`DocumentDetailPage.tsx`、`MonitoringDetailPage.tsx`、`apps/web/src/pages/project/IngestionPage.tsx` | 三址合一到 `/projects/documents`；资料详情、监测序列与接入任务转为页内地址；未绑定段落与未绑定序列分列标注；解析失败、清洗排除与缺测按原因码归类 | 不静默混排未绑定对象；不以成功态或另一对象结果冒充 |
| IP-09 | 4.3 | 识别与复核页面必须只经既有 HTTP 面取得业务事实；ID-R1 识别页必须使用单一业务标题并按范围呈现（ID-S09、ID-S10）；检索结果查看页必须只呈现已登记检索事实 | 识别相关页面（`apps/web/src/pages/`） | 识别页不设二级导航，按范围呈现风险记录、批次与任务历史、任务详情与等待项；补按范围启动识别与只读预检入口；检索结果查看迁为识别页深链视图 `/identification/retrieval-result` | 不提供未接线的重试、取消或治理写入口；不复制第二份检索结果视图；工序模型只读呈现移到治理页 |
| IP-10 | 4.4 | 评估页与处置预警页必须按范围落位并提供补齐入口（评估页的提交入口、两页按当前范围门禁） | 评估相关页面（`apps/web/src/pages/`） | 评估页承载缺项、启动与冻结、评分与规则事实提交、运行与续办、记录与重评历史与等级解释；整页门禁 | 接受与改判不在本页；提交后输入与评分候选冻结；矩阵本体在治理页 |
| IP-11 | 4.5 | 评估页与处置预警页必须按范围落位并提供补齐入口（处置与预警页的建议入口） | `apps/web/src/pages/WarningCenterPage.tsx`、`WarningDetailPage.tsx`、`ResponseRecommendationSection.tsx` | 处置与预警页承载预警查看与确认状态、处置任务与风险主线、执行与反馈登记、偏差与效果预测，以及处置建议与校准建议提交入口 | 操作员不得在本页采纳建议或关闭任务；同空间不同工序的同一风险不合并为一个任务 |
| IP-12 | 4.6 | 关联图谱必须只呈现可证明的投影边（可证明关联正常呈现、不可证明时失败闭合）；ID-R3（简洁侧）；风险记录列表与详情必须呈现识别侧记录事实 | 风险详情与关联图相关页面（`apps/web/src/pages/`）、`apps/web/src/pages/traceChain.tsx` | 风险记录详情页承载识别侧正文、关联图谱分区与页签内追溯；关联图不再作为独立页面 | 不门禁；范围不一致时提示并提供「切到该范围」；图谱失败闭合不编造边 |
| IP-13 | 4.7 | WR-R1 处置任务工作区必须组合七类关系和八环真实事实；处置子记录寻址 | 处置任务工作区相关页面（`apps/web/src/pages/`） | 处置任务详情页承载任务与子记录双引用；子记录页内地址 `/warnings/tasks/:taskId/:recordKind/:recordId`；旧 `/response/*` 地址注销 | 任务与子记录分别授权、核验身份与版本；不得共用 version |
| IP-14 | 4.8 | 报告必须导出可审计的完整有界工件（正式报告可重放下载、超限或权限收窄） | 报告导出相关页面（现状 `/report/export`） | 独立报告导出页；来源对象与报告范围由来源固定并显示；来源三键不合法时整页拒绝 | 不回落其它来源；不导出伪完整报告；不包含资料原文、模型正文或思维链 |
| IP-15 | 4.9 | 助手取消任务入口；S9 助手页落位 | `apps/web/src/agent/agentShared.tsx:85`、助手工作台与任务详情相关页面 | 助手页补取消任务提交入口；`/agent/tasks/:taskId` 为页内地址 | 助手运行时与对话语义归 `05`；命令未提供时不渲染入口 |
| IP-16 | 5.1 | 决定队列页必须按四类审批点分组承载决定（四类审批点齐全可判、批量是多个独立命令、退回空理由被拦下、决定必须落在具体范围）；复核详情深链不依赖队列页 | `apps/web/src/pages/ReviewQueueSection.tsx`、`ReviewDetailPage.tsx` | 决定队列独立页 `/decisions`，页内 `/decisions/:submissionId`；四类审批点分组筛选；行多选与逐项批量；退回必填理由；预警确认单独成组；默认按当前范围收窄并带全部范围只读开关 | 批量是多个独立决定命令、逐项结果；不新增批量端口；详情不依赖队列列表定位 |
| IP-17 | 5.2 | GV-R1；GV-R6（GV-S13～GV-S15）；GV-R5（GV-S11、GV-S12）；工序模型页必须呈现已发布模型与证据定位；知识治理四页必须呈现列表、详情与版本事实 | `apps/web/src/pages/RuleSetsPage.tsx`、治理目录相关页面 | 治理页承载九个二级入口、四个只读目录与工序模型目录；地址取自地址表；不注册 `/review/audit` 等已知别名 | 治理状态只来自修订／发布事实；四个目录保持只读；不新增治理写命令 |
| IP-18 | 5.3 | 成员与授权落位 | 成员与资料访问相关页面（现状 `/projects/members`） | 地址沿用；入口归完整视图治理与管理组 | 授权修订写审计；操作员只读；授权侧空间只决定可见性 |
| IP-19 | 5.4 | GV-A2（GV-A-S05～GV-A-S07）；运行与审计证据必须按所属事实分别分页 | 审计活动与台账相关页面（现状 `/review-audit/audit`） | 审计与追溯页承载台账行内核对与独立台账筛选；报告导出为独立页面；旧运行地址不再解析 | 审计记录不可异步静默丢弃；任一承载拒权或失败不阻断另一承载 |
| IP-20 | 5.5 | GV-A3（GV-A-S08～GV-A-S12）；ID-R3（完整侧） | `apps/web/src/pages/traceChain.tsx` | 风险详情与追溯页 `/trace/:recordId` 同屏呈现八段；简洁视图不呈现同屏检查器 | 不重算链边、不跨权限拼接、不混版本；链尾缺席如实呈现 |
| IP-21 | 5.6 | PJ-R5（PJ-S14～PJ-S16）；PJ-R4；UI-GV2；工程上下文与发布集合（修订侧） | `apps/web/src/pages/scope/ScopeUnitsPage.tsx`、`SpatialScopeUnits.tsx`、`apps/web/src/pages/project/ProjectContextPage.tsx`、`ProjectRuleCompilationPage.tsx`、`apps/web/src/app/ScopeActionProvider.tsx` | 工程准备页根 `/scope`，页内 `/scope/context`、`/scope/rules`、`/scope/adoption`；承载单元与工序、工程业务事实与空间范围、工程规则编制、公共资料采用 | 页面级范围写入仍只经 `useScopeAction`；不新增页面内范围选择器；不渲染未交付承载的入口 |
| IP-22 | 5.7 | 质量评估摘要落位 | `apps/web/src/quality/QualityPage.tsx`、`apps/web/src/main.tsx` | 地址 `/assessment/quality` 沿用；入口归完整视图治理与管理组 | 七项指标与窄投影不变；不做全库投影 |
| IP-23 | 5.8 | 最小系统管理必须使用当前服务端身份（无工程的管理员管理账号、角色判断不可用能力集合替代、管理变更影响当前会话、运维能力缺席）；系统管理员工作流管理界面；资料库必须按工程资料与公共资料分区呈现（公共资料侧）；GV-A1 | `apps/web/src/pages/ops/DataSourcesPage.tsx`、`apps/web/src/pages/MaterialLibraryPage.tsx`、系统管理相关页面 | 系统管理页根 `/ops`，五个导航项与公共资料维护分区；工作流停用与回滚入口；备份与恢复整族移除；数据来源只呈现部署级连接定义事实，读面未注入时如实呈现未接入；公共资料迁到 `/ops/materials` | 不呈现假恢复按钮或未接入占位冒充正常；命令未提供时不渲染入口；系统级访问不依赖工程上下文 |
| IP-24 | 6.1、6.2、6.3 | 全部条文的可观察断言 | `apps/web/test/**`（见 §2） | 改写固化旧地址与旧页面集合的既有断言（含 `routing-context-actions.test.ts:566-760`、`scope-units.test.tsx:252-266`、`business-routes.test.ts:57-81`、`ssr-shells.test.tsx:992` 与 `apps/web/test/browser/**` 多处）；新增地址表、门禁、全部范围开关、视图模式与旧组件移除的断言 | 断言落在可观察行为与结构化字段；不锁定文案、字段顺序或 CSS 类名 |
| IP-25 | 7.1、7.2、7.3 | 页面迁移必须逐页实机验收并记录未覆盖项（逐页取证与记录、缩放与宿主条件如实记录） | 新增 `apps/web/test/browser/page-migration.spec.ts`、新增 `apps/web/test/browser/page-migration-native-zoom.mjs`（复用 `apps/web/test/browser/business-server.mjs`） | 十七页逐页在真实 Chromium、生产构建、真实 PostgreSQL 与 Cookie 会话上取证；三种桌面窗口 100%／200% 原生缩放；记录浏览器版本、命令、场景、终态、失败 trace 与未覆盖项 | 不以静态通过、构建成功、非空截图或跳过关键分支计为通过；宿主不可用保持未完成 |

## 4. 调用与副作用顺序

1. **打开页面**：地址解析（`resolveWebRoute`，精确逐段匹配、静态段优先）→ 地址表查页面身份与门禁类型 → 壳层门禁判定 → 缺范围时不发起任何查询、只呈现范围条与提示 → 范围完整时按当前范围三元组读取 → 分区独立呈现七态。
2. **切换范围**：范围条或页面「切到该范围」→ `contextChange` → `writeProjectToUrl`／`writeScopeToUrl`／`writeProcessToUrl` 原子写回地址并递增上下文修订号 → 当前页面按新上下文重新读取；不产生业务写命令。
3. **全部范围开关**：开关状态写进地址 → 列表按放宽后的读取范围重新读取 → 范围条三元组不变、门禁不解除；写操作被拦下并要求先落回具体范围。
4. **写命令**：统一确认原语展示作用域、目标、精确输入版本、预计事实、副作用与所需动作 → 用户确认 → 所属域命令（幂等键 + 预期版本）→ 审计写入 → 结果回显；取消零副作用。
5. **决定队列批量**：逐项提交所属审批点的独立决定命令 → 逐项返回结果 → 部分失败时已成功项与失败项分别可读，不整体回滚也不伪报成功；退回必填理由，空理由在提交前拦下。
6. **发布切换**：十七页与地址表同批切换，不排空在途运行与助手任务；旧地址、旧别名与被合并页面的原地址一律未找到；在途运行按既有冻结快照与检查点续办。
7. **失败与重试**：任一读面失败按分区独立呈现结构化原因与重试，不清空已成功分区；门禁缺范围不发起查询；命令缺失时入口不渲染并按 §7 上报。

## 5. Schema、状态与持久化落实

- **不涉及后端 Schema、表与迁移**：本 change 不新增后端命令、读面、表或迁移；审批提交与决定状态机沿用 `03`，单元与绑定沿用 `04`，助手会话沿用 `05`。
- **前端新增类型**：地址表模块导出页面身份、页面根地址、页内地址模板、所属视图、门禁类型与导航归属；路由注册表、导航与深链只消费该模块。
- **地址参数**：范围三元组（`project`／`scopeRef`／`processNode`）沿用既有写回；新增「全部范围」只读开关参数与页内分区参数，均写进 URL 并可刷新、收藏与分享还原。
- **持久化**：视图模式偏好沿用既有 localStorage 键 `riskflow:view-mode:v1:${accountId}`；一般用户不写入偏好。
- **权限**：入口资格沿用 `02` 的动作判权与既有资格三态；系统管理入口只在服务端确认的最高系统管理员下出现。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 页面集合与唯一规范地址；SH-R1（SH-S07～SH-S10） | IP-01、IP-02 | `apps/web/test/business-routes.test.ts` | 无 | 注册表恰好十七个页面根；页内地址归属唯一页面；旧地址与被合并页面原地址一律未找到；相交模板仍被拒绝 | `pnpm test apps/web/test/business-routes.test.ts` |
| 四页整页门禁与详情页不门禁 | IP-03 | `apps/web/test/identification-scope.test.tsx`、`apps/web/test/assessment-scope.test.tsx` | 无 | 缺工程、缺评估单元、缺本次工序时四页不发起查询且只呈现范围条与提示；详情页按对象自身范围呈现并提供切到该范围 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 业务列表必须默认按当前范围过滤并提供全部范围只读开关 | IP-04 | `apps/web/test/routing-context-actions.test.ts`、`apps/web/test/scope-units.test.tsx` | 无 | 列表请求带当前范围三元组；开关状态写进地址且不改三元组；全部范围下写操作被拦下 | `pnpm test apps/web/test/routing-context-actions.test.ts` |
| 范围条与阶段导航 | IP-04、IP-05 | `apps/web/test/scope-ribbon-options.test.ts` | 无 | 范围条选项仍来自既有读面；阶段导航指向地址表中的规范地址 | `pnpm test apps/web/test/scope-ribbon-options.test.ts` |
| SH-R2 分组导航；SV-R1（SV-S01、SV-S02） | IP-05 | `apps/web/test/view-mode.test.tsx`、`apps/web/test/ssr-shells.test.tsx` | 无 | 一般用户不呈现模式开关且固定简洁视图；管理员可切换且默认完整；切换不改地址与未提交输入 | `pnpm test apps/web/test/view-mode.test.tsx` |
| 视图呈现深度必须由唯一令牌与组件机制承担；SV-R2；UI-R1 | IP-06 | `apps/web/test/design-system.test.tsx` | 无 | 四件旧分层组件与 `simple.css` 不再存在；无第二套折叠或列隐藏机制；无未受控调色板 fallback | `pnpm test apps/web/test/design-system.test.tsx` |
| GV-R1；GV-R6（GV-S13～GV-S15） | IP-17 | `apps/web/test/governance-groups.test.ts` | 无 | 治理与管理组七页按地址表呈现；三组仍按各自入口归组；报告导出为独立页面 | `pnpm test apps/web/test/governance-groups.test.ts` |
| GV-A3（GV-A-S08～GV-A-S12）；ID-R3 | IP-12、IP-20 | `apps/web/test/trace-inspector.test.tsx` | 无 | 完整视图同屏八段按固定顺序呈现；简洁视图不呈现同屏检查器且页签内追溯可达；链尾缺席如实呈现 | `pnpm test apps/web/test/trace-inspector.test.tsx` |
| 报告必须导出可审计的完整有界工件；决定队列页 | IP-14、IP-16 | `apps/web/test/confirmation.test.ts` | 无 | 写命令仍经统一确认原语；来源三键不合法时整页拒绝；批量决定逐项返回结果 | `pnpm test apps/web/test/confirmation.test.ts` |
| 质量评估摘要落位 | IP-22 | `apps/web/test/quality.test.tsx` | 无 | `/assessment/quality` 仍可达且七项指标读取有界 | `pnpm test apps/web/test/quality.test.tsx` |
| 全量回归 | IP-24 | `apps/web/test/**`（不含 `browser/**`） | 无 | 全部单测与组件测试通过 | `pnpm test` |
| 类型、构建与规范 | IP-01～IP-25 | 仓库级 | 无 | 类型检查、生产构建与 OpenSpec 严格校验通过 | `pnpm build && pnpm typecheck && pnpm lint && pnpm openspec:validate` |
| 页面迁移必须逐页实机验收并记录未覆盖项 | IP-25 | 新增 `apps/web/test/browser/page-migration.spec.ts`（由任务 7.1 创建） | 真实 Chromium、生产构建、真实 PostgreSQL、Cookie 会话 | 十七页逐页可达且各自可观察验收通过；旧地址与退役入口移除有证据 | `pnpm test:browser apps/web/test/browser/page-migration.spec.ts` |
| 原生缩放取证 | IP-25 | 新增 `apps/web/test/browser/page-migration-native-zoom.mjs`（由任务 7.2 创建） | `xvfb-run`、`xdotool`、Chromium、`DISPLAY=:0` | 三种桌面外窗口 100%／200% 原生缩放下关键操作可达；宿主不可用时保持未完成 | `xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/page-migration-native-zoom.mjs` |

## 7. 文件清单与升级条件

**新增**：`apps/web/src/app/pageAddressTable.ts`；十七页页面组件与页内分区组件；`apps/web/test/browser/page-migration.spec.ts`；`apps/web/test/browser/page-migration-native-zoom.mjs`；页面级实机验收记录。

**修改**：`apps/web/src/app/routes.ts`、`apps/web/src/app/business-routes.ts`、`apps/web/src/app/App.tsx`、`apps/web/src/app/viewMode.tsx`、`apps/web/src/app/scopeOptions.ts`、`apps/web/src/api/client.ts`、`apps/web/src/shell/navigation.ts`、`apps/web/src/shell/NavGroups.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/shell/ScopeRibbon.tsx`、`apps/web/src/components/ModeSwitch.tsx`、`apps/web/src/components/Card.tsx`、`apps/web/src/components/DataTable.tsx`、`apps/web/src/theme/tokens.css`、`apps/web/src/theme/global.css`、`apps/web/src/main.tsx`、`apps/web/src/pages/traceChain.tsx`、`apps/web/src/quality/QualityPage.tsx`、`apps/web/src/agent/agentShared.tsx`、十七页相关页面与样式、`apps/web/test/**` 既有断言。

**删除**：`apps/web/src/components/ViewDisclosure.tsx`、`apps/web/src/components/ViewDisclosure.css`、`apps/web/src/theme/simple.css`、被合并／移除／迁址页面的路由种子与页面组件、`/ops/backup` 整族页面与入口、全部旧地址别名常量与特判。

**受保护文件**：`openspec/specs/**`（只由归档同步）、`.scratch/simplify-risk-workflow/**`（会话前既有未提交改动，不触碰）、`openspec/changes/02`–`05`（只读，不回改）。

**升级条件**：

- 02–05 未提供工作流停用与回滚、评分与规则事实提交、处置建议与校准建议提交、按范围启动识别与只读预检命令，或助手取消任务命令在 05 之后形态变化。
- 读面不接受评估单元与本次工序参数，导致列表按当前范围过滤无法实现。
- 系统管理数据来源项需要真实部署级连接定义读面（本 change 不新增后端读面）。
- 实施中出现计划外的公共契约、权限、事务、持久化、迁移、依赖或范围变更。
- 规格与实现出现计划外漂移，或验证命令在当前基线下不可运行。
