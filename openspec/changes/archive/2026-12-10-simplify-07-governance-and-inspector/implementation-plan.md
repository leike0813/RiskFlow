# Implementation Plan

## 1. 实施基线与权威来源

- 原始 base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（规划时的 main）。S01–S06 已依次实现、归档并提交（`00196c31`、`216c61a2`、`a616d806`、`e511bb89`、`e190264e`、`71d43bdf`），实施时以当前工作树为准；本施工图的行号与结构描述是规划快照，与当前代码不一致时以当前代码为准并在 `delivery.md` 记下偏差，涉及公共契约、决策或依赖时按 D-13 升级。
- 直接依赖：同批 `simplify-01-shell-scope-and-view-modes`（S01，已实现并归档 `00196c31`）——本施工图引用其导航条目与路由契约表、共享组件 `InspectorPanel` 契约与 `PageRegionKindV1` 新增 `inspector` 种类（来源 S01 + D-04、D-05、D-14、D-15），不重新定义。S02–S06 亦已归档，跨阶段重叠文件按当前落地结构做最小改动。已归档承载：`2026-09-25-deliver-engineering-and-knowledge-ui`、`2026-10-08-deliver-agent-audit-and-operations-ui`、`2026-10-01-deliver-identification-and-review-ui`、`2026-10-07-deliver-assessment-warning-and-response-ui`。
- 权威规格：`openspec/specs/web/engineering-and-knowledge-ui/spec.md`（`GV-R1` 与其两个场景、`GV-R6` 由本变更 delta 修订/新增）、`openspec/specs/web/agent-audit-and-operations-ui/spec.md`（`GV-A2`、`GV-A3` 由本变更 delta 新增）。只读引用：`openspec/specs/web/identification-and-review-ui/spec.md` 的「证据追溯页必须呈现固定追溯链并可穿透」、`openspec/specs/web/assessment-warning-and-response-ui/spec.md` 的处置与追溯约束——本变更不修订这两份规格。
- 权威设计：本变更 `design.md` 的 D-01～D-13 与「跨阶段公共契约」。
- 就绪判断：规划工件齐备即可进入 apply；本变更不依赖任何服务端能力缺口（B1～B8 均不涉及）。实施前必须先核对 S01 已落地的导航条目与路由契约表是否与本施工图引用一致，不一致时按 D-13 升级，不在实现阶段自行补设计。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/app/business-routes.ts`：`BUSINESS_ROUTE_SEEDS_V1` 中 `knowledge.root`（L397）、九个 `business.knowledge.*`（L407-490）、`projects.members`（L158）、`business.review.audit.audit`（L509）、`business.report.export`（L529）、`business.ops.access`（L563） | 只读核对各组根与组内入口的 routeId、path 与 `contextRequirement`，在分组事实源中登记 | 路由注册、路径匹配、别名语义、`contextRequirement` 判定 |
| IP-01 | S01 导航条目与路由契约表（来源 S01 + D-05）：`governance-mechanism`→`/knowledge`、`governance-members`→`/projects/members`、`governance-audit`→`/review-audit/audit` | 三个组根地址直接取自该契约表，不另设根地址 | 导航条目位、routeId、path、access 语义 |
| IP-02 | `apps/web/src/pages/knowledgeShared.tsx`：`KNOWLEDGE_ROUTE_TITLES_V1`（L27-38）、`KnowledgeRoutePathV1`（L40）、`knowledgeTabs`（L67-86）、`definitionTypeLabel`（L63） | 标题与入口清单改为从分组事实源派生，保持导出名与字面量类型不变 | 重复的地址与文案定义 |
| IP-03 | 九个治理页的页签条挂载点：`MechanismLibraryPage.tsx` L30、`RuleSetsPage.tsx` L229、`IndicatorConfigurationPage.tsx` L64、`RiskMatrixPage.tsx` L24、`MeasureLibraryPage.tsx` L34、`ProcessModelGovernancePage.tsx` L42、`StandardLibraryPage.tsx` L35、`CaseLibraryPage.tsx` L29、`RetrievalResultPage.tsx` 标题块 L74-80 | 逐页把入口条换成 `GovernanceGroupNav`；九个页各自的目录、精确选择与正文读取逻辑不动 | 各页的目录筛选、精确选择、版本与证据语义 |
| IP-04 | `apps/web/src/pages/GovernanceWorkspacePage.tsx`：`GovernanceWorkspacePage`（L23）、`readCurrentReleaseSet` 调用（L28）、`<SectionTabs>`（L42）、`GovernanceStats`（L44-52）、`<Card title="知识承载">`（L54）、`<Card title="当前版本">`（L64） | 保留「当前版本」概览与其技术详情，把页签条与知识承载卡替换为三组索引 | `readCurrentReleaseSet` 读取、无权区域不披露数量、`.gov-releases` 呈现 |
| IP-05 | `apps/web/src/pages/AuditLogPage.tsx`：`AuditLogPage`（L117）、`<SectionTabs items={knowledgeTabs}>`（L328）；`apps/web/src/pages/ReportExportPage.tsx`：`ReportExportPage`（L82）、`<SectionTabs items={knowledgeTabs}>`（L331） | 入口条换成本组入口条，其余读取、筛选、确认与下载逻辑不动 | 审计筛选与续页语义、报告预览与确认契约 |
| IP-06 | `apps/web/src/pages/project/ProjectMembersPage.tsx`：`ProjectMembersPage`（L114）、`<SectionTabs items={[...PROJECT_NAVIGATION_ITEMS_V1]}>`（L213）；`apps/web/src/pages/ops/AccessPage.tsx`：`AccessPage`（L173）、`apps/web/src/pages/ops/opsShared.tsx`：`OpsPage`（L96）与 `OPS_TABS` 使用（L114） | 在既有族导航之上补本组入口条；族导航条不动 | 成员修订命令、账号与权限的系统级身份判定 |
| IP-07 | `apps/web/src/api/operations.ts`：`readTraceChainLinks`（L2662-2678）、`TraceLinkItemView`（L2597-2602）、`readProjectionItems`（L2623 起）、`readRiskRecord`（L2436）、`RiskRecordDetailView`（L2403-2421）；`apps/web/src/pages/RiskTraceSection.tsx`：`downstreamRef`（L32）、`mechanismEntryPath`（L28）、`ChainNode`（L45-50） | 把链边读取与八环节拼装原样搬入新模块，规则与字段语义不变 | 链边判定规则、投影查询参数、环节顺序 |
| IP-08 | `apps/web/src/pages/RiskTraceSection.tsx`：`RiskTraceSectionProps`（L18）、`RiskTraceSection`（L58-357） | 改为调用共享构造点；保留既有 props、卡片结构、说明文案与技术详情条目 | 页签内追溯的地址、状态与重试语义 |
| IP-09 | S01 共享组件契约（来源 S01 + D-14）：`InspectorPanel` 必备 props `subject`、`chain`、`state`，数据来源为既有 trace-chain 读面，禁止复制第二套追溯事实与跨权限拼接；S01 + D-15：`PageRegionKindV1` 新增 `inspector` | 新组件按该契约实现，props 名与语义不得改动；`chain` 的元素类型为 IP-07 导出的 `TraceChainNodeV1` | 组件自行发起第二套链查询、按名称或当前版本推断链边 |
| IP-10 | `apps/web/src/pages/RiskDetailPage.tsx`：`RiskDetailPage`（L261）、`tab` 判定（L275）、`<RiskTraceSection>` 挂载（L385）、`<SectionTabs items={identificationTabs]}>`（L353）；`apps/web/src/app/viewMode.tsx`：`useViewMode`（L61） | 完整模式渲染检查器并隐藏页签内追溯页签，简洁模式保持现状 | `tab=trace` 地址、识别域的正文与命令语义 |
| IP-11 | `apps/web/src/pages/WarningDetailPage.tsx`：`WarningDetailPage`（L55）、`readRiskRecord` 调用（L170）、「追溯与重放」卡（L489-564） | 完整模式在该页已读到的记录正文基础上渲染检查器；既有精确引用清单保留 | 预警确认、通知与处置命令语义 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 治理三组（GV-R6、GV-S13）；审计与追溯组（GV-A2、GV-A-S05、GV-A-S07） | 新增 `apps/web/src/pages/governanceGroups.tsx`：`GOVERNANCE_GROUPS_V1`、`GovernanceGroupIdV1`、`GovernanceGroupNav` | 登记三个组（id、标签、根 routeId 与 path）与组内入口（routeId、标签、path、上下文语义 `project`/`system`）；`GovernanceGroupNav` 渲染 `<nav className="section-tabs gov-group-nav" data-governance-group={groupId}>`，工程上下文入口经 `useProjectPath()`（`apps/web/src/api/engineering.ts` L67）生成链接，系统级入口直接用其规范地址 | 三个组根地址必须等于 S01 + D-05 契约表；不新增客户端权限判定；不产生写命令 |
| IP-02 | 1.2 | 治理三组（GV-R6、GV-S13） | `apps/web/src/pages/knowledgeShared.tsx`：`KNOWLEDGE_ROUTE_TITLES_V1`（L27）、`knowledgeTabs`（L67） | 标题表与入口清单改为从 `GOVERNANCE_GROUPS_V1` 派生，删除重复的地址与文案定义，保留导出名与字面量类型 | `KnowledgeRoutePathV1`（L40）与 `definitionTypeLabel`（L63）语义；各治理页的目录与精确选择逻辑 |
| IP-03 | 1.3 | 治理三组（GV-R6、GV-S13、GV-S14） | 九个治理页的入口条挂载点（见第 2 节 IP-03 行） | 把 `<SectionTabs items={knowledgeTabs}>` 换成 `<GovernanceGroupNav groupId="governance-mechanism" />`；`RetrievalResultPage.tsx` 在标题块之后新增同一条入口条 | 各页目录筛选、精确选择、版本读取、证据脱敏与写操作 |
| IP-04 | 1.4 | 治理三组（GV-R6、GV-S13、GV-S15） | `apps/web/src/pages/GovernanceWorkspacePage.tsx`：`GovernanceWorkspacePage`（L23） | 删除 `<SectionTabs>`（L42）、`GovernanceStats`（L44-52）与知识承载卡（L54），改为按三组分区列出组根与组内入口；保留「当前版本」卡（L64）及其技术详情 | `readCurrentReleaseSet` 读取、无权区域不披露数量、`.gov-releases` 呈现 |
| IP-05 | 1.5 | 审计与追溯组（GV-A2、GV-A-S05、GV-A-S06、GV-A-S07） | `apps/web/src/pages/AuditLogPage.tsx` L328、`apps/web/src/pages/ReportExportPage.tsx` L331 | 入口条换为 `<GovernanceGroupNav groupId="governance-audit" />` | 审计活动读取、筛选、续页与三类时间呈现；报告预览、统一确认、生成与下载 |
| IP-06 | 1.6 | 治理三组（GV-R6、GV-S13、GV-S15） | `apps/web/src/pages/project/ProjectMembersPage.tsx` L213 之后、`apps/web/src/pages/ops/AccessPage.tsx` 标题区 | 在既有族导航条之上新增 `<GovernanceGroupNav groupId="governance-members" />` | 工程导航条与系统管理条；成员修订命令；账号与权限的系统管理员身份判定 |
| IP-07 | 2.1 | 同屏追溯检查器（GV-A3、GV-A-S08、GV-A-S09、GV-A-S12） | 新增 `apps/web/src/pages/traceChain.ts`：`TraceChainNodeV1`、`useRiskTraceChain` | 从 `RiskTraceSection.tsx` 移出 `ChainNode`（L45-50）与 `downstreamRef`（L32）规则，实现读取 `readTraceChainLinks` 并拼装八个环节节点，返回 `{ state, chain }` | 环节顺序、链边判定规则、投影查询参数、缺席语义 |
| IP-08 | 2.2 | 同屏追溯检查器（GV-A3、GV-A-S09、GV-A-S10、GV-A-S11） | `apps/web/src/pages/RiskTraceSection.tsx`：`RiskTraceSection`（L58） | 改为调用 `useRiskTraceChain`，保留 props、卡片结构、说明文案与技术详情条目 | 页签内追溯的地址、状态、重试与证据脱敏 |
| IP-09 | 2.3 | 同屏追溯检查器（GV-A3、GV-A-S08、GV-A-S10、GV-A-S12） | 新增 `apps/web/src/pages/InspectorPanel.tsx`：`InspectorPanel` | props `subject`、`chain`、`state` 按 S01 + D-14 固定；根节点承载 `data-region-kind="inspector"`（S01 + D-15 的区域种类名称）；按固定顺序渲染八个环节，未成立环节按既有结果说明缺席；组件只渲染不读取 | 不重算链、不跨权限拼接、不混用版本；props 名不得改动 |
| IP-10 | 2.4 | 同屏追溯检查器（GV-A3、GV-A-S08、GV-A-S11） | `apps/web/src/pages/RiskDetailPage.tsx`：`RiskDetailPage`（L261）、L275、`RiskTraceSection` 挂载（L385） | 用 `useViewMode()`（`apps/web/src/app/viewMode.tsx` L61）判定模式；完整模式渲染检查器并隐藏页签内追溯页签，简洁模式保持现状 | `tab=trace` 地址与状态；识别域正文、命令与权限语义 |
| IP-11 | 2.5 | 同屏追溯检查器（GV-A3、GV-A-S08、GV-A-S10） | `apps/web/src/pages/WarningDetailPage.tsx`：`WarningDetailPage`（L55） | 完整模式在该页已读到的记录正文（`readRiskRecord` L170）基础上构造链并渲染检查器；简洁模式不渲染；既有「追溯与重放」卡保留 | 预警确认、通知登记、处置任务与命令语义 |
| IP-12 | 3.1 | 治理三组（GV-R6、GV-S13、GV-S14、GV-S15）；审计与追溯组（GV-A2、GV-A-S05、GV-A-S06） | 新增 `apps/web/test/governance-groups.test.ts` | 断言三组根地址等于 S01 契约表对应行、组内入口归属与上下文语义、派生标题与入口清单一致、组内入口条渲染本组条目且系统级入口不带工程选择器 | 只断言结构化字段与稳定属性，不断言完整文案或字段顺序 |
| IP-13 | 3.2 | 同屏追溯检查器（GV-A3、GV-A-S08、GV-A-S09、GV-A-S10、GV-A-S11、GV-A-S12） | 新增 `apps/web/test/trace-inspector.test.tsx` | 断言完整模式渲染检查器而简洁模式不渲染、环节顺序固定、未成立环节呈现缺席、检查器失败不清空宿主正文 | 不断言完整文案、DOM 快照或内部实现细节 |
| IP-14 | 3.3 | 全部 Requirement 与场景 | `apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/read-only.spec.ts` | 断言按分组事实源计算：治理页只呈现本组入口、审计与报告页不再呈现知识组入口、完整模式处置页存在检查器 | `read-only.spec.ts` 的导航宽度、停靠宽度与零跨 origin 断言保持不变；不请求原型目录或外部 CDN；不引入 Mock 后端 |
| IP-15 | 3.4 | 全部 Requirement 与场景 | 全仓 | 核对受保护文件未被修改、design 的跨阶段公共契约字段未被实现改写、S01 契约表引用仍一致 | 发现漂移时按 D-13 升级 |

## 4. 调用与副作用顺序

- 治理组入口点击：组内入口条渲染 `Link` → 浏览器导航到承载的规范地址 → 承载按既有上下文重新读取。组内入口条不发起业务查询、不写 URL 查询串之外的状态、不产生写命令。
- 治理根索引渲染：先按 `readCurrentReleaseSet` 读取当前发布集合（既有读面），再渲染三组索引；索引只含地址与标签，不含任何组的条目数量或正文。
- 检查器读取（完整模式）：宿主页面先按既有读面取得记录正文（风险详情用 `readRiskRecord` 的精确引用，处置页用 `readRiskRecord` 的窄解析结果）→ `useRiskTraceChain` 以该主体的精确引用发起 `projection.query`（`queryType: "trace-chain"`）→ `projection.result-read` 有界续页 → 按既有关系与种类规则拼装八个环节 → 宿主把 `{ subject, chain, state }` 交给 `InspectorPanel` 渲染。整条链路无写操作、无事务、无审计写入。
- 失败与迟到：链读取失败或无权只影响检查器状态（可重试或安全拒权），宿主正文保持已成立的合法状态；切换工程、版本或注销时，既有 `createRequestRevisionGuard` 丢弃迟到响应，页面按既有规则清空旧链。
- 模式切换：既有 `ViewModeProvider` 改变 `mode` → 宿主按模式决定是否渲染检查器；不重建页面、不改工程、URL、筛选与精确引用。
- 归组不改变任何既有命令、确认原语、权限判定与审计写入顺序。

## 5. Schema、状态与持久化落实

- 不新增或修改任何领域 Schema、数据库表、迁移或服务端契约；`apps/api`、`apps/worker`、`packages/*` 不在本变更范围。
- 界面状态：新增的只有两个派生模块（治理分组事实源、追溯链构造点），它们不持有跨页状态；界面上下文仍只有 `WebContextV1`（`apps/web/src/app/state.ts` L14），本变更的页面只读不写。
- 持久化：不新增任何存储键；视图模式沿用既有账号级键，检查器不持久化任何内容。
- 权限：客户端不新增权限判定；组内入口条的可见性不由客户端推断业务无权，无权区域由目标承载自身的权限骨架呈现，组间拒权与故障互不阻断。
- 事务与审计：本变更不产生业务写操作，因此不引入事务或审计写入；各治理承载的既有审计语义不变。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 治理三组 / GV-S13 | IP-01、IP-02、IP-03、IP-04、IP-12 | `apps/web/test/governance-groups.test.ts` | 分组事实源与三组根地址 | 三个组按各自根地址分区呈现；九个治理二级入口与成员、审计、报告、账号权限承载均在其规范地址；入口条只呈现本组条目 | `pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts` |
| 治理三组 / GV-S14 | IP-03、IP-05、IP-06、IP-12 | `apps/web/test/governance-groups.test.ts` | 各治理承载的既有受权入口 | 归组前后同一承载的命令、权限判定与版本读取入口集合一致；未新增写入口 | `pnpm test apps/web/test/governance-groups.test.ts` |
| 治理三组 / GV-S15 | IP-04、IP-05、IP-06、IP-12 | `apps/web/test/governance-groups.test.ts` | 组内某承载拒权或读取失败 | 其它组的入口与正文仍可用；无权区域不披露数量与名称 | `pnpm test apps/web/test/governance-groups.test.ts` |
| 审计与追溯组 / GV-A-S05、GV-A-S07 | IP-01、IP-05、IP-12 | `apps/web/test/governance-groups.test.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts` | 审计与报告承载各一条 | 审计页与报告页只呈现本组两个入口；确认、重试与深链语义不变 | `pnpm test apps/web/test/governance-groups.test.ts` |
| 审计与追溯组 / GV-A-S06 | IP-05、IP-14 | `apps/web/test/browser/agent-audit-operations.spec.ts` | 有报告资格无审计读能力 | 报告承载仍可用，审计承载呈现真实拒权或可重试故障 | `pnpm test:browser`（需实机宿主；不可用时保持未完成并如实记录，不在 S08 验收范围） |
| 同屏追溯检查器 / GV-A-S08、GV-A-S09 | IP-07、IP-08、IP-09、IP-10、IP-11、IP-13 | `apps/web/test/trace-inspector.test.tsx` | 完整模式、已成立链边 | 检查器与宿主正文同屏；八个环节顺序固定；链边来自该主体精确引用登记的 `trace-chain` 投影结果 | `pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx` |
| 同屏追溯检查器 / GV-A-S10 | IP-07、IP-09、IP-11、IP-13 | `apps/web/test/trace-inspector.test.tsx` | 链尾未成立与链读取失败 | 未成立环节按结果说明缺席；检查器失败不清空宿主正文 | `pnpm test apps/web/test/trace-inspector.test.tsx` |
| 同屏追溯检查器 / GV-A-S11 | IP-08、IP-10、IP-13 | `apps/web/test/trace-inspector.test.tsx` | 简洁模式 | 不呈现检查器；`tab=trace` 地址与状态不变 | `pnpm test apps/web/test/trace-inspector.test.tsx` |
| 同屏追溯检查器 / GV-A-S12 | IP-07、IP-09、IP-13 | `apps/web/test/trace-inspector.test.tsx` | 部分环节无读取资格 | 未获准对象不被并入同屏；不同版本不被呈现为同一条链的相邻环节 | `pnpm test apps/web/test/trace-inspector.test.tsx` |
| 全部 Requirement 的浏览器断言 | IP-14 | `apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/read-only.spec.ts` | 真实 PostgreSQL、正式构建、HTTPS 会话 | 治理入口条按组归属；完整模式处置页存在检查器；零跨 origin 请求 | `pnpm test:browser`（需实机宿主；不可用时保持未完成并如实记录，不在 S08 验收范围） |
| 结构与静态检查 | IP-01～IP-15 | 全仓 | 无 | 类型、lint、格式与规格结构 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：`apps/web/src/pages/governanceGroups.tsx`、`apps/web/src/pages/traceChain.ts`、`apps/web/src/pages/InspectorPanel.tsx`、`apps/web/test/governance-groups.test.ts`、`apps/web/test/trace-inspector.test.tsx`。

修改：`apps/web/src/pages/knowledgeShared.tsx`、`apps/web/src/pages/GovernanceWorkspacePage.tsx`、九个治理页（`MechanismLibraryPage.tsx`、`RuleSetsPage.tsx`、`IndicatorConfigurationPage.tsx`、`RiskMatrixPage.tsx`、`MeasureLibraryPage.tsx`、`ProcessModelGovernancePage.tsx`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx`、`RetrievalResultPage.tsx`）、`apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/pages/ReportExportPage.tsx`、`apps/web/src/pages/project/ProjectMembersPage.tsx`、`apps/web/src/pages/ops/AccessPage.tsx`、`apps/web/src/pages/RiskTraceSection.tsx`、`apps/web/src/pages/RiskDetailPage.tsx`、`apps/web/src/pages/WarningDetailPage.tsx`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/read-only.spec.ts`。

实施补记（2026-12-10，实际落地与本节原清单的差异）：

- 新增 `apps/web/src/pages/governanceGroups.ts`：治理分组事实源（组、组根、组内入口与上下文语义），纯数据、不依赖 React 与样式，单元测试与浏览器规格都从它计算预期。
- 新增 `apps/web/src/pages/GovernanceGroupNav.tsx`：组内入口条组件。原清单中的单个 `governanceGroups.tsx` 按「事实／视图」拆成上述两个模块；拆分只改变文件落点，组划分、地址、标签与上下文语义未变。
- 新增 `apps/web/src/pages/traceChain.tsx`：原清单写 `traceChain.ts`。该模块必须构造八个环节的 `ReactNode` 内容，JSX 需要 `.tsx` 扩展名；模块职责、导出名与链边规则未变。
- 新增 `apps/web/src/pages/InspectorPanel.css`：检查器的局部布局样式，沿用生产令牌。
- 修改 `apps/web/test/browser/identification-review.spec.ts`（计划外）：完整模式隐藏页签内追溯页签后，既有「点击追溯链页签」断言失效，改为按正文既有「查看端到端追溯链」链接进入同一永久地址，并补检查器存在断言；该文件的导航宽度、停靠宽度与零跨 origin 断言未触碰。

受保护（不得修改）：`apps/api`、`apps/worker`、`packages/*`、`apps/web/src/app/routes.ts` 的匹配与别名逻辑、`apps/web/src/app/state.ts`、`apps/web/src/app/viewMode.tsx`、`apps/web/src/components/SectionTabs.tsx`、`apps/web/src/api/operations.ts`、`openspec/specs/*`（由归档同步处理）。

升级条件：

- 需要改变 S01 的导航条目与路由契约表、共享组件 `InspectorPanel` 的 props 或 `PageRegionKindV1` 的区域种类。
- 需要新增服务端读面、写命令、依赖，或改动识别、评估、处置、复核的业务语义。
- 需要改动 S02～S06 已落地的页面结构（尤其是 `RiskDetailPage.tsx`、`RiskTraceSection.tsx`、`WarningDetailPage.tsx`、`ProjectMembersPage.tsx`、`AccessPage.tsx`）。
- 需要改变 design 的 D-01～D-13 或跨阶段公共契约字段语义。
- 浏览器验收宿主不可用且影响结论（保持未完成，不以静态通过替代）。
