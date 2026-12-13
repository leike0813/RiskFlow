# 调查记录

本件只服务 `06-migrate-pages-to-new-paradigm` 的交付结果。第 2–11 节是 2026-12-11 的静态代码基线，保留为历史调查；2026-12-13 的 03–05 契约复核与分段结论见第 13 节，冲突时以第 13 节和实际代码为准。证据分三级：静态代码阅读、未运行项（构建、测试、迁移、连库、实机浏览器）与仓库外事实。票据、裁定表与逐页迁移清单是已裁定意图，代码是事实源。

## 1. 取证范围与方法

- 前端：`apps/web/src/**`、`apps/web/index.html`、`apps/web/vite.config.ts`、`apps/web/test/**`。
- 后端与契约：`apps/api/src/http.ts`、`apps/api/src/app.ts`、`apps/api/src/operations.ts`、`packages/contracts/src/**`、`packages/core/src/**`、`packages/adapters/src/**`、`apps/worker/src/**`、`scripts/deployment/composition/api-ports.mjs`、`deployment/Caddyfile`。
- 规格与规划：`openspec/specs/**`（壳层、六份 web 规格、设计系统、质量验收）、`openspec/changes/03`–`05` 的 delta 与任务、`openspec/changes/07` 的验收边界。
- 原型与落位依据：`.scratch/simplify-risk-workflow/` 下三个原型、`page-migration-matrix.md`、`legacy-adjudication.md`、票据 04／09／10／11／12／13／15／19。
- 方法：四路只读子代理并行取证（前端页面与路由、主规格命中面、后端命令与读面、原型与验收基础设施），主代理复核关键结论并补查旧地址在测试中的固化面与批量决定口径。

## 2. 前端页面与路由现状（2026-12-11 历史基线）

| 事实 | 证据 |
| --- | --- |
| `apps/web/src/pages/**/*.tsx` 共 93 个页面文件，另有 `apps/web/src/quality/QualityPage.tsx` 在 `pages/` 之外 | 文件枚举；质量页 contribution 注册于 `quality/QualityPage.tsx:267-286` |
| 业务路由种子 57 条，注册表最终 59 个 routeId（含质量页与 base 独有的 `review-audit.root`） | `apps/web/src/app/business-routes.ts:50-60` 起、`:619-637`、`:645-651`；`apps/web/src/main.tsx:249-259`；base 路由 `apps/web/src/app/routes.ts:74-197`（`/review-audit` 根 `render: null` 于 `:186-196`） |
| 全部 57 条的 `requiredViewCapability` 均为 `null`，授权一律由服务端逐查询判定 | `business-routes.ts:23-29`（注释说明客户端不得把页面卡在「权限检查中」） |
| 票据把 `business-routes.ts:22-31` 指认为权限判定代码，实际是注释段，种子接口在 `:31-44` | 逐行核对 |
| 地址路径不含工程与范围；范围走查询串 `project`／`revision`／`scopeRef`／`processNode` | `apps/web/src/api/context.ts:29-31`、解析 `:113-135`、拼装 `:170-210` |

旧地址别名共 13 条登记，全部在客户端解析：

| 旧地址 | 目标 | 判定 | 证据 |
| --- | --- | --- | --- |
| `/project` 前缀（含 `/project/documents`、`/project/documents/:id`、`/project/monitoring`、`/project/monitoring/:id`） | `/projects*` | 段边界前缀且必须命中五条模板之一 | `routes.ts:311`、模板集 `:361-365`、判定 `:369-381`、`:504-505` |
| `/assessment/quality-evaluation` | `/assessment/quality` | 目标已注册 | `routes.ts:312`、`:494-508` |
| `/review-audit/runs`、`/review/runs` | `/overview?tab=runs` | 路径完全相等 | `routes.ts:385-388`、`:449-457` |
| `/assessment/start` | `/assessment?mode=start` | 路径完全相等，原 search 保留只覆盖 `mode` | `routes.ts:396-402`、`:459-463` |
| `/assessment/reassessments` | `/assessment/records?entryMode=reassess&tab=history` | 路径完全相等，仅缺省时补参数 | `routes.ts:408-414`、`:464-468` |
| `/review-audit`、`/review` | `/overview?tab=todo` | 路径完全相等 | `routes.ts:326`、`:329-334`、`:471-475` |
| `/review-audit/identification/:taskId`、`/review/identification/:taskId`、`/review/tasks/:taskId` | `/review-audit/tasks/:taskId` | 段数恰为 3 且中段匹配 | `routes.ts:341-358`、`:477-483` |
| `/projects/spatial-scopes` | `/scope` | 路径完全相等 | `routes.ts:485-487` |
| `/review/<其余子路径>` | `/review-audit/<其余子路径>` | 候选路径必须在注册表真实命中 | `routes.ts:490-493` |

别名命中即返回 `redirect`（`routes.ts:589-591`），根 `/` 单独重定向到 `/overview`（`:593`）；目标未在注册表命中则不重定向（`registeredTargetMatches` `:432-442`）。票据记「重定向判定在 `:432-436`」，实际产生点在 `:589-591`。

旧地址在测试中的固化面：`apps/web/test/routing-context-actions.test.ts:566-760`、`apps/web/test/scope-units.test.tsx:252-266`、`apps/web/test/business-routes.test.ts:57-81`、`apps/web/test/ssr-shells.test.tsx:992`，以及浏览器 spec `apps/web/test/browser/agent-audit-operations.spec.ts:588`、`read-only.spec.ts:485`、`assessment-warning-response.spec.ts:476,485,511-512,3184`、`identification-review.spec.ts:1049,1128` 与 `browser/business-server.mjs:7127-7148`。

## 3. 导航与视图模式现状（2026-12-11 历史基线）

- 一级条目位 11 条：`apps/web/src/shell/navigation.ts:55-171`；分组 `shell/NavGroups.tsx:52-77`（简洁视图「日常工作」8 条；完整视图「业务主线」8 条加「治理与管理」3 条）。
- 入口资格三态：`navigation.ts:185-196`（资格未知时保持可进入），呈现 `NavGroups.tsx:88-121`（无权渲染为禁用条目并说明所需动作）。
- 视图模式是纯客户端概念：`app/viewMode.tsx:3` 类型、`:5` localStorage 键 `riskflow:view-mode:v1:${accountId}`、`:48-49` 默认规则（`accountId === null` 或 `systemAdministrator === true` 默认完整）、`ViewModeProvider` `:31-59` 挂载于 `main.tsx:493-495`；切换 UI `components/ModeSwitch.tsx:18-25` 挂在 `shell/AppShell.tsx:636`；模式广播到 `document.documentElement.dataset.viewMode`（`theme/DesignSystemProvider.tsx:128`）与 `.app-shell[data-view-mode]`（`AppShell.tsx:589`）。
- 按模式分支共 7 处：`components/ViewDisclosure.tsx:14-23,43`、`components/DataTable.tsx:43-45,76-86`、`pages/InspectorPanel.tsx:57,65`、`pages/RiskOverviewPage.tsx:412-416`、`shell/navigation.ts:173-178`、`shell/AppShell.tsx:411-417`（停靠区默认页签）、`shell/SearchPanel.tsx:145`。
- 后端完全没有视图模式概念：`apps/api/src/**` 与 `packages/**` 零命中，三处 `viewMode` 命中均为 `viewModel` 标识符子串。

## 4. 范围条与范围三元组现状（2026-12-11 历史基线）

- 范围条 `shell/ScopeRibbon.tsx:35-121`，挂载 `shell/AppShell.tsx:687-694`；三项原生 `select`（工程 `:84-95`、评估单元 `:96-107`、本次工序 `:108-119`）；选项来自 `app/scopeOptions.ts:25-45`（工程上下文 `spatialScopes`）与 `:50-66`（工序发布正文），装配钩子 `:99-127` 由 `main.tsx:169-180` 注入。
- 路由门禁只强制工程：类型含 `none|project|spatial|process`（`routes.ts:42`），业务路由只出现 `none`／`project`；门禁判据 `app/App.tsx:309-326`，缺评估单元或工序不构成门禁。
- 页面级范围写入唯一入口 `pages/scope/SpatialScopeUnits.tsx:292`（`useScopeAction`，全仓仅定义与该处两处引用）。
- 现状收窄能力：识别清单按工序收窄（`pages/identification/ScopedIdentificationPage.tsx:64-73,211-224`），评估单元只作阅读呈现并声明未收窄（`:50-54,150-152,182-184`）；评估启动页自带空间选择器并直接写 `scope`／`scopeVersion`（`pages/AssessmentStartSection.tsx:633-638,977-992,1052-1071`），与范围条三元组并行（`api/context.ts:22-28` 记载两组参数互不相干）；处置任务与预警中心只按工程（`pages/ResponseTasksPage.tsx:45-48,147`、`pages/WarningCenterPage.tsx:37-50,173`）；`selector.spatialScopeRef`／`selector.processNodeId` 在页面代码零消费。
- 切换范围：`App.tsx:696` 以 `key={pathname:context.revision}` 重挂路由子树；`usePageQuery` 依赖变化取消在途并挡迟到响应（`api/engineering.ts:134-175`），queryKey 不含单元与工序（`:119-124`）；`freezeRunContext`／`contextMatchesFrozenRun` 已定义但生产代码无调用点（`app/state.ts:172-205`）。

## 5. 旧分层组件机制与设计系统现状（2026-12-11 历史基线）

| 机制 | 定义 | 引用点 |
| --- | --- | --- |
| `ViewDisclosure` | `components/ViewDisclosure.tsx:27-81`，判定 `:14-23`，样式 `components/ViewDisclosure.css` | `components/Card.tsx:3,33-35`；`shell/AppShell.tsx:40`（仅取 `.view-mode-switch` 与 `.data-table-options` 样式 `ViewDisclosure.css:43-70`）；`agent/AgentTaskContent.tsx:25,752-906`；`pages/AssessmentRecordPage.tsx:4,292,308`；`pages/RiskOverviewPage.tsx:44,683-1024`；`pages/AssessmentStartSection.tsx:16,1031-1442`；`pages/knowledgeShared.tsx:6,593-595`；`pages/ReportExportPage.tsx:7,694-756`；`pages/identification/ScopedIdentificationPage.tsx:6,343,378` |
| `Card simpleDisclosure` | `components/Card.tsx:11,18,32-35` | `pages/AssessmentRecordPage.tsx:284,309,459,477`；`pages/AssessmentRunPage.tsx:294`；`pages/ResponseRecommendationSection.tsx:381`；`components/RiskDetailDrawer.tsx:134`；`pages/ProjectOverviewPage.tsx:376,554`；`pages/WarningDetailPage.tsx:405,459,498` |
| `DataTable secondary` | `components/DataTable.tsx:13,45,76-86` | 列级 4 处：`pages/WarningCenterPage.tsx:95`、`pages/RuleSetsPage.tsx:172,202`、`pages/ReportExportPage.tsx:285`（`pjwf-secondary` 是按钮类名，不属该机制） |
| `theme/simple.css` | 71 行，24 个规则块全部以 `:root[data-view-mode="simple"]` 限定 | 唯一引入点 `theme/global.css:1`（`main.tsx:53-54` 导入 `tokens.css` 与 `global.css`）；含 19 个并列栏强制单列 `:130-152` 与 5 组 KPI 网格 `:154-156` |

四件共用同一个 `viewMode` 概念，不是四个独立机制。移除 `ViewDisclosure` 时必须同时迁出 `ViewDisclosure.css:43-70` 的 `.view-mode-switch` 与 `.data-table-options` 样式，否则顶栏模式开关与「显示完整列」按钮失去样式。

设计系统：`theme/tokens.css`（165 行）是唯一令牌源，完整视图框架尺寸在 `:122-129`，简洁视图覆盖在 `:131-159`；`theme/DesignSystemProvider.tsx:77-114` 读计算值生成 AntD 主题。存在未受控调色板 fallback 16 处（`pages/project/ProjectWorkspace.css`、`pages/DocumentOriginalView.css` 使用 `var(--primary, #1967d2)` 等形式，而 `--primary`／`--danger`／`--surface`／`--muted`／`--accent` 在 `apps/web/src` 内无定义），另有白色字面量 5 处 CSS 与 2 处 TSX。

## 6. 目标页面集合的差距（2026-12-11 历史基线）

| 目标页 | 现状 | 承载 |
| --- | --- | --- |
| S1 工程全局看板 | 已有承载 | `pages/RiskOverviewPage.tsx`（`/overview`）、`pages/RiskOverviewCharts.tsx`、`pages/OverviewRunsSection.tsx` |
| S2 资料与监测 | 部分承载（三个独立地址与三个二级入口，未合并为一页） | `/projects/documents`（`DocumentWorkspace`）、`/projects/monitoring`（`MonitoringDetailPage`）、`/projects/ingestion-tasks`（`project/IngestionPage`） |
| S3 识别 | 已有承载 | `/identification`（`IdentificationRunsPage`）、`pages/identification/ScopedIdentificationPage.tsx` |
| S4 评估 | 已有承载 | `/assessment`（`PendingAssessmentPage`）与 `pages/AssessmentStartSection.tsx`（`?mode=start`） |
| S5 处置与预警 | 已有承载（两址） | `/warnings`（`WarningCenterPage`）、`/warnings/tasks`（`ResponseTasksPage`） |
| S6 风险记录详情 | 已有承载 | `/identification/records/:recordId`（`pages/RiskDetailPage.tsx`） |
| S7 处置任务详情 | 已有承载 | `/warnings/tasks/:taskId`（`pages/WarningTaskPage.tsx`） |
| S8 报告导出 | 已有承载 | `/report/export`（`pages/ReportExportPage.tsx`） |
| S9 助手页与右侧助手 | 已有承载 | `/agent`（`AgentWorkbenchPage`）、`/agent/tasks/:taskId`（`AgentTaskDetailPage`）、`agent/AgentDock.tsx`、`shell/dock/RightDock.tsx` |
| F1 决定队列 | 部分承载（挂在 `/overview?tab=todo`，不占导航条目位，无独立页） | `pages/ReviewQueueSection.tsx:71`、`/review-audit/tasks/:taskId`（`ReviewDetailPage.tsx`） |
| F2 机理与规则治理 | 已有承载 | `/knowledge`（`GovernanceWorkspacePage`）与 `pages/governanceGroups.ts` 九个组内入口 |
| F3 成员与授权 | 已有承载（分属工程域与系统管理域） | `/projects/members`（`project/ProjectMembersPage`）、`/ops/access`（`ops/AccessPage`） |
| F4 审计与追溯 | 已有承载 | `/review-audit/audit`（`AuditLogPage`）、`/review-audit/trace`（`TraceRedirectPage`） |
| F5 风险详情与追溯 | 已有承载（检查器仅完整视图 `pages/InspectorPanel.tsx:57`） | `pages/RiskDetailPage.tsx`、`pages/RiskTraceSection.tsx`、`pages/traceChain.tsx` |
| F6 工程准备 | 已有承载（单元与工序是独立地址 `/scope`，未并入） | `/projects`（`ProjectOverviewPage`）、`pages/project/projectNavigation.ts`、`pages/scope/ScopeUnitsPage.tsx` |
| F7 质量评估摘要 | 已有承载 | `/assessment/quality`（`quality/QualityPage.tsx`） |
| F8 系统管理 | 已有承载（6 页，`/ops/backup` 整项能力未接入 `pages/ops/BackupPage.tsx:13`） | `pages/ops/*` 与顶栏用户菜单 `shell/AppShell.tsx:146-153` |

无承载的目标页 0 项；需要重组而非新建的 3 项：S2 三址合一、F1 决定队列提升为独立页、F6 单元与工序并入工程准备。

## 7. 后端命令与读面现状（2026-12-11 历史基线）

| 需求项 | 判定 | 证据 |
| --- | --- | --- |
| 按范围启动识别与只读预检 | 无 | 最接近 `risk-identification.plan`（`apps/api/src/http.ts:1085`，请求 `IdentificationPlanCommandV1Schema` `packages/contracts/src/ports/index.ts:1788-1794` 只带 `inputSnapshotRef`）；冻结命令 `engineering-data.identification-preparation`（`http.ts:1015`）。规划来源 `03` D-17、`04` D-11／D-12 |
| 处置建议与校准建议页面提交 | 路由已有，页面无提交路径 | `http.ts:1150,1151,1163`；生产调用点只在 worker 与适配器（`apps/worker/src/assessment/graph.ts:3861,3940,3011,3465`）；前端只调 acknowledge／close-task／adopt-recommendation／record-execution／record-feedback／calibration-review-outcome／calibration-governance-draft（`apps/web/src/api/operations.ts:4956-5203`）。规划来源 `03` D-09 `submit-recommendation` |
| 评分与规则事实提交 | 规则事实已有；评分接受只由 worker 产生 | 规则事实 `http.ts:2185-2192`（前端 `operations.ts:5315-5330`）；`risk-assessment.accept-scoring`（`http.ts:1133`）调用点在 `apps/worker/src/assessment/graph.ts:3267` 与适配器，前端只走 `revise-scoring`（`apps/web/src/api/assessmentScoring.ts:25`）。规划来源 `03` D-09 `submit-scoring`、D-08 |
| 助手任务取消 | 后端已有，前端只有常量名 | `agent-task.cancel-task`（`http.ts:1214`，`CancelAgentTaskCommandV1Schema` `ports/index.ts:3273-3276`）；前端仅 `apps/web/src/agent/agentShared.tsx:85,93`。规划来源 `05` D-22 |
| 工作流包停用与回滚 | 无 | `WorkflowManagementCommandV1Schema` 只有 `publish`／`restore-default`（`packages/contracts/src/workflows/governance.ts:97-103`），`WorkflowReleaseV1Schema.action` 枚举 `:52-59`；读面已有（`:61-68`，路由 `http.ts:2327-2345`）。规划来源 `03` D-09 |
| F1 待决清单与单项决定 | 已有 | `review-audit.queue-read`（`http.ts:1318`，`ReviewQueueReadQueryV1Schema` `ports/index.ts:5350-5359`）；`review-audit.decide-review`（`http.ts:1190`） |
| F1 批量操作 | 无，且口径已定为多个独立命令 | `packages/core/src/review-audit/ui-read.ts:158` 明确不批量、不加 bulk API；`03` delta `platform/review-and-audit-runtime/spec.md:246` 规定批量解释为多个标准审批决定命令、逐项独立授权与结果 |
| F1 退回必填理由 | 现状只要求原因码 | `ReviewDecisionCommandPayloadV1Schema`（`ports/index.ts:2759-2788`）必填 `reasonCode`，无自由文本理由。规划来源 `03` D-08 |
| F1 预警确认分组 | 单条确认，无分组语义 | `warning-response.acknowledge`（`http.ts:1160`，载荷 `ports/index.ts:2007-2014`） |
| F1 审批提交模型 | 无 | 55 个迁移文件对 `approval_submissions`／`approval_decisions` 零命中，最大序号 `000075`。规划来源 `03` D-04／D-05 |
| F4 台账行内核对 | 已有 | `review-audit.read`（`http.ts:1345-1351`）；`ReviewActivityEntryV1Schema`（`packages/core/src/review-audit/ui-read.ts:85-101`）；`ReviewTaskDetailV1Schema` 有 `requestedBy` 与 `decision.actorRef`（`:44-77`），无独立对象版本字段，理由是码非文本 |
| F4 独立台账筛选与游标 | 已有 | 载荷 `packages/core/src/review-audit/ui-read.ts:116-128`；实现 `packages/adapters/src/review-audit/postgres-review-audit-read.ts:313-314,616,748` |
| F5 八段追溯 | 服务端无聚合读面，由前端拼装 | `review-audit.trace` 只返回 `auditTrailRef` 或 `queryResultRef`（`ports/index.ts:3258-3262`）；链构造在 `apps/web/src/pages/traceChain.tsx:109`，边集来自 `trace-chain` 投影 |
| F7 质量评估摘要 | 已有且为窄投影 | 七项指标常量 `QUALITY_EVALUATION_METRIC_CODES_V1`（`ports/index.ts:2416-2424`）；窄端口 `qualityProjectionQuery`（`scripts/deployment/composition/api-ports.mjs:396`）；适配器按 `project_id` 过滤（`packages/adapters/src/quality/postgres-quality-evaluation.ts:569,697,731`） |
| F8 账号与权限、健康、模型版本、工作流管理 | 已有 | `http.ts:2287-2313`、`apps/api/src/operations.ts:84-95`、`http.ts:2327-2345`；`systemOperationsRead` 注入位 `http.ts:661-666`，未注入即端点不激活（`:2491-2496`、`:2316-2324`、`app.ts:1167-1169`） |
| F8 数据来源 | 页面实读工程侧目录，连接定义只呈现缺席事实 | `apps/web/src/pages/ops/DataSourcesPage.tsx:1-49`（`listSourceCatalog`、`listMonitoringSeries`） |
| S8 报告导出 | 已有 | `projection.export`（`http.ts:1264`，`ProjectionExportRequestV1Schema` `ports/index.ts:2579-2588`），来源多重校验 `packages/adapters/src/workflow/postgres-report-export.ts:521-556`；下载 `projection.report-read`（`http.ts:1353-1359`，kind `policies`／`preview`／`artifact`／`history` `packages/core/src/workflow/report.ts:196-201`） |
| 范围参数 | 只有空间维度可选，无单元与工序，无「全部范围」开关 | 读面 `spatialScopeRef` 可选（`ports/index.ts:2533,2554` 等）；前端 `apps/web/src/api/client.ts:312` 硬编码 `requestedSpatialScopeRefs: []`，`:392` 写命令侧无调用点传入；命令信封无 `unit`（`ports/index.ts:845,1314`）。规划来源 `03` D-10／D-19、`04` D-01 |
| 服务端页面级重定向 | 无 | `apps/api/src` 无 redirect／301／302；Caddy 只做 SPA 回落（`deployment/Caddyfile`） |

`02`–`05` 的契约产物尚未进入代码：`packages/contracts/src/**` 对 `requiredActions`、`EvaluationUnitRefV1Schema`、`ApprovalSubmissionV1Schema`、`submit-scoring`、`submit-recommendation` 零命中。

## 8. 原型与验收基础设施现状（2026-12-11 历史基线）

- 简洁视图原型 `.scratch/simplify-risk-workflow/simple-view-board-prototype-v2/app.js`（586 行）：`renderHeader` `:193-207`（用户菜单写死「简洁视图 · 无模式开关」`:203`）、`renderRibbon` `:209-234`、`NAV` `:237-246`、`renderMatrix` `:261-295`、`renderTodos` `:299-337`、`renderRecent` `:340-362`、`renderDenied` `:364-374`、`renderDock` `:399-457`、`render` `:473-497`；地址写 `project`／`unit`／`process`（`:64-71`），`denied` 与 `first` 情形不读地址范围（`:57-58`）；点格写范围、再点同一格回全部范围（`:518-519`）；导航 8 项全是 stub（`:556-558`）。
- 完整视图原型 `.scratch/simplify-risk-workflow/full-view-admin-prototype/app.js`（1203 行）：`renderQueue` `:263-359`（审批点 chips `:271-280`、批量工具条 `:283-292`）、`renderGovernance` `:408-473`、`renderMembers` `:475-507`、`renderAudit` `:518-559`、`renderRisk` `:561-605`（八段链 `:570-588`）、`renderOps` `:784-812`（六页签含备份 `:706-718`）、`renderDock` `:827-870`（双页签 `:829-836`）；范围条只切本地状态不写地址（`:978-981`）；`?user=super` 才出系统管理（`:222`）。
- 走查件 `.scratch/simplify-risk-workflow/walkthrough-04/app.js`（1115 行）：`STEPS` `:609-733` 共 11 步、`renderNav` `:753-771`、`renderRibbon` `:773-790`、`renderDock` `:792-810`、`renderRail` `:812-829`、`applyTheme` `:831-836`；有未提交输入时切换范围先确认（`:923-929`）。
- 原型与设计资产的差距：「全部范围」在三个原型里都是状态标签而非写进地址的开关；整页门禁没有整页形态；F6、F7 与 S6、S7、S8 在原型中零覆盖；完整视图原型 README 仍写系统管理六项，与裁定表「备份与恢复整族退役」漂移。
- 验收基础设施：`apps/web/test/**` 24 个单测文件；`apps/web/test/browser/**` 11 个 spec 与 7 个 harness，`server.mjs` 用生产构建、真实 HTTPS、Testcontainers PostgreSQL 与 Cookie 会话（`server.mjs:1-5,41-44,78-90,356-424`）；原生缩放脚本 4 个（`native-zoom.mjs` 等，需 `xvfb-run` 与 `xdotool`）；根 `vitest.config.ts` 排除 `apps/web/test/browser/**`；`playwright.config.ts` 两个项目、`testMatch: **/*.spec.ts`、`workers: 1`。
- `scripts/acceptance/**` 与 `scripts/quality/**` 不驱动浏览器；`references/acceptance/**` 有六个子目录，含广白案例包 `芳白城际广白区间-v3/`。
- 本机宿主：`xvfb-run`、`xdotool`、`google-chrome` 可用，`DISPLAY=:0`，Playwright 缓存含 `chromium-1243`。

## 9. 规格命中面与避让（2026-12-11 历史基线）

- `02`–`05` 共命中范围内主规格 147 条 Requirement；`operations/**` 44 条零命中。
- 旧地址相关条文 9 条：可改 `SH-R1`（`openspec/specs/platform/web-shell-interaction-primitives/spec.md:241`）、`AS-R1`（`openspec/specs/web/assessment-warning-and-response-ui/spec.md:289`）、`WR-R2`（`:315`）、`PJ-R4`（`openspec/specs/web/engineering-and-knowledge-ui/spec.md:352`）、`PJ-R5`（`:619`）、`跨页深链与版本追溯必须使用领域标识`（`:258`）；已被占用 `SD-RV1`（`openspec/specs/web/identification-and-review-ui/spec.md:230`，02+03）、`OV-R6`（`openspec/specs/web/risk-overview-dashboard/spec.md:78`，02+03）、`跨页深链必须使用领域标识`（`openspec/specs/web/identification-and-review-ui/spec.md:183`，03）。
- 壳层 22 条中 8 条已被 `02`–`05` 改写，可改 14 条（含 `SH-R1` 与 `SV-R1`）。
- 整页门禁、「全部范围」只读开关、退役组件机制、F7 七项指标页、工作流停用与回滚在主规格中没有对应条文，须新增。
- 在办 `fix-simplified-workflow-acceptance-defects` 以 ADDED 占用 5 个标题（`quality/evaluation-and-browser-acceptance`、`web/agent-audit-and-operations-ui`、`web/assessment-warning-and-response-ui`、`web/engineering-and-knowledge-ui`、`web/identification-and-review-ui` 各一条），本 change 不得复用同名标题。
- 严格校验的正文 500 字符上限：`openspec/specs/web/identification-and-review-ui/spec.md:110`（590 字符）若被改写必须缩短；`openspec/specs/platform/http-command-query-sse-shell/spec.md:364`（663 字符）已被 02+03 占用。
- 用户已定口径：允许后手 change 改写前手 delta 已命中的条目，承载包含前手改写的完整新文本。

## 10. 现状流程（2026-12-11 历史基线）

```mermaid
flowchart TB
  URL["地址（含 project/revision/scopeRef/processNode）"] --> ALIAS["applyWebPathAliasV1：13 条旧地址别名"]
  ALIAS -->|命中且目标已注册| REDIR["redirect（routes.ts:589-591）"]
  ALIAS -->|未命中| REG["路由注册表 59 条"]
  REDIR --> REG
  REG --> PAGE["页面组件（93 个页面文件）"]
  PAGE --> MODE["viewMode 分支：ViewDisclosure / DataTable secondary / simple.css / 导航 / 停靠默认页签"]
  PAGE --> API["闭合 HTTP 读面与命令"]
  RIBBON["范围条 ScopeRibbon"] --> CTX["WebContextV1（修订号只增）"]
  CTX --> URL
  CTX --> PAGE
  SCOPEACT["页面级 useScopeAction（仅单元页）"] --> CTX
  STARTSEL["评估启动页自有 scope/scopeVersion 选择器"] --> URL
  API -->|范围参数仅空间维度可选| DB[("PostgreSQL")]
```

## 11. 能力缺口（2026-12-11 历史基线）

| 缺口 | 现状 | 本 change 处理 |
| --- | --- | --- |
| 页面集合与地址体系 | 59 条路由按旧域分页，17 个目标页中 3 项需重组 | 新增页面集合与唯一规范地址条文；S2 三址合一、F1 独立页、F6 并入 |
| 旧地址 | 13 条别名永久解析，6 条规格条文要求永久解析 | 全部移除，不保留别名或重定向；改写或移除 6 条规格条文 |
| 整页门禁 | 只有工程被门禁强制，缺单元或工序不阻断 | 新增四页整页门禁与详情页不门禁条文 |
| 全部范围开关 | 无 | 新增列表默认按范围过滤与「全部范围」只读开关条文 |
| 视图模式 | 切换对所有用户可见 | 改写 `SV-R1`：一般用户无模式开关，管理员可切换 |
| 旧分层组件 | 四件仍在承载简洁视图差异 | 整体移除，呈现深度改由唯一令牌与组件机制承担 |
| 五处补齐入口 | 页面层缺位；后端命令由 `02`–`05` 规划引入 | 页面入口落位，不新增后端命令 |
| 退役三族 | 风险态势总览、备份与恢复、校准复核仍在 | 并入 S1、整族移除、由 F1 与 F6 承接 |
| 页面级验收 | 无逐页实机验收条文 | 新增逐页实机验收与未覆盖项记录条文 |
| 未受控调色板 | 16 处 fallback 实际生效 | 随设计系统条文清理 |

## 12. 2026-12-11 未知项与结论（历史）

未知项：

- F8「数据来源」迁移后的口径：现状页读工程侧目录，而票据 09 已把工程资料与监测目录划归工程准备；连接定义读面不存在，页面只呈现缺席事实。
- 八段追溯链的完整性判定在前端，服务端无聚合读面；本 change 沿用前端拼装，不新增服务端读面。
- `apps/web/test` 的 24 个单测文件未逐条穷尽是否还有其它固化旧地址的断言；已核 6 个文件。
- `apps/web/dist` 构建产物是否需随上线清理未核实。
- 票据 08 的四册未做实机渲染取证，本件的现状判断沿用静态代码口径。

历史结论（已撤回）：页面落位、地址体系、门禁、呈现深度、组件退役与页面级验收可在一次 change 内完成，前置是 `02`、`03`、`04`、`05` 已归档。该整体施工门与 05 收缩后的真实边界不一致。

## 13. 2026-12-13 契约复核与分段结论

### 13.1 实际代码与依赖状态

- `03` 的审批、查询/命令接缝已进入当前代码：`ApprovalSubmissionV1`、`risk-assessment.submit-scoring`、`warning-response.submit-recommendation`、工作流 `deactivate`/`rollback` 均可在 `packages/contracts/src/**` 中找到；`03` 任务 1.1–5.1 已完成，5.2 起的处理器、路由、Web API 调用点迁移与全量验证仍未完成。当前不能把 03 的“已规划”当“已可运行”。
- `04` 的任务尚未实施；当前代码只有 `03` 引入的 `EvaluationUnitRefV1` 等信封形状，没有工序实体、人工三类绑定、完整按单元预检与按单元启动的闭环。依赖它的工程准备和识别段必须等待 04 的对应端口，而非等待整个 06 或 05。
- `05` 的旧规划仍含会话/自由对话等内容，与用户最新收缩口径不一致。06 只接其真实任务进度、原任务必要回应/取消、返回来源和排队；`05` 拥有任务内容与运行时，06 拥有 S9 地址和页面装配。
- 生产页面与路由的当前事实仍是：`ViewDisclosure`、`Card simpleDisclosure`、`DataTable secondary` 与 `theme/simple.css` 存在；`routes.ts` 仍含旧别名；完整视图切换只按 `systemAdministrator` 启用；页面查询范围仍只传授权空间引用。`06` 只在 `03` 的生产 API 客户端恢复后改页面装配，不重做旧页面。

### 13.2 真实分段与验证交接

| 阶段 | 页面/IP | 真实启动条件 | 07 可获得的内容 |
| --- | --- | --- | --- |
| A 壳层基础 | 地址表、路由、门禁、范围、导航、视图、旧组件（IP-01～IP-06） | 03 已恢复构建与生产 API 客户端，页面调用方无旧端点 | 稳定规范地址、权限门禁、页面导航与真实 HTTP 适配层 |
| B 工程准备与资料 | F6、S1、S2（IP-07、IP-08、IP-21） | 04 的工序、人工三类绑定与按单元读取端口；06 页面承载 | 可建立单元/工序与绑定、可读取资料与监测的真实页面 |
| C 识别与追溯 | S3、S6、F5（IP-09、IP-12、IP-20） | 04 的按单元预检和启动识别端到端可提交 | 全范围识别、风险详情与八段追溯页面 |
| D 评估与审批 | S4、F1（IP-10、IP-16） | 03 的评分提交与四类审批点，04 的单元准备快照 | 评估正文/依据和独立决定队列 |
| E 预警与处置 | S5、S7（IP-11、IP-13） | 03 的建议提交，04 的预警/任务单元读面 | 预警、任务与反馈的真实页面 |
| F 管理外围 | F2、F3、F4、F7、F8、S8（IP-14、IP-17～IP-19、IP-22、IP-23） | 03 的审计、报告与工作流停用/回滚；05 尚未提供的内容不进入本阶段 | 治理、授权、审计、报告、质量与系统管理页面 |
| G 助手 | S9（IP-15） | 05 的任务进度、必需回应/取消、返回来源与排队接口 | 助手页和任务详情的页面装配；不产生第二套任务内容 |
| H 整合发布 | IP-24、IP-25 | A–G 均完成；真实 Chromium、生产构建、PostgreSQL、Cookie 会话 | 十七页逐页实机验收与 07 最终验收输入 |

阶段 A–H 是开发验证顺序，不是对外灰度。页面源码可在开发树上逐段建立，但最终发布只切换一次；未满足依赖的页面不渲染入口、不注册路径，不提供占位按钮。每段结束都要留下对应页面的真实 smoke 结果。
