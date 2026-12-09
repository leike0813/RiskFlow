# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（main）。工作树在该基线上只有本轮新增的未跟踪目录：`openspec/schemas/riskflow-dev/`、`openspec/changes/simplify-01…08-*/`、`docs/design/simplified-ui-prototype/`；`apps/web`、`apps/api`、`apps/worker` 与 `packages/*` 无改动。
- 直接依赖（已归档）：`2026-10-07-deliver-assessment-warning-and-response-ui`、`2026-10-24-deliver-search-dock-and-navigation`、`2026-09-05-deliver-web-shell-and-interaction-primitives`、`2026-10-19-establish-web-design-system`、`2026-11-01-add-simple-user-view-mode`。
- 同批前序依赖：`simplify-01-shell-scope-and-view-modes`（S01）。本施工图只引用 S01 design 的 D-01～D-17，不重新定义其中任何公共契约。
- 权威规格：`openspec/specs/web/assessment-warning-and-response-ui/spec.md`、`openspec/specs/web/search-and-dock/spec.md`，以及本变更 `specs/` 下的两份 delta。
- 权威设计：本变更 `design.md` 的 D-01～D-12 与「跨阶段公共契约」。
- 就绪判断：规划工件齐备即可进入 apply；本变更不依赖任何服务端能力缺口（B5／B6 均不涉及），不需要新增读面、写命令或依赖。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/pages/responseShared.tsx`：`responseTabs` L20、`RESPONSE_ROUTE_TITLES` L28、`RESPONSE_TITLE` L36、`RESPONSE_RELATION_KINDS` L39、`RESPONSE_RELATION_LABELS` L52、`RESPONSE_EIGHT_RING_STEPS` L66、`RESPONSE_RECORD_KINDS` L78、`RESPONSE_RELATION_RECORD_KINDS` L91、`relationOfRecordKind` L108、`parseResponseWorkspaceSelection` L171、`responseRecordSelection` L186、`buildResponseWorkspacePath` L222、`responseRecordRef` L250、`RESPONSE_LEGACY_TEMPLATES` L263、`responseLocatedRecordPath` L297、`ResponseRecordLink` L354、`parseLegacyResponseSelection` L436 | 在同一模块内追加风险主线键、分组函数与标签常量；既有关系、八环、记录种类与地址语义原样保留 | 七类关系与八环映射、记录 kind 绑定、规范地址三键语义、旧地址模板表 |
| IP-02 | `apps/web/src/pages/ResponseTasksPage.tsx`：`WARNING_TABS` L22、`ResponseTasksPage` L33；`apps/web/src/api/operations.ts`：`readWarningTaskCatalog` L3863、`WarningTaskCatalogItemView` L3780；`apps/web/src/components/DataTable.tsx`：`DataTableColumn` L7、`DataTable` L34；`apps/web/src/components/PageStateView.tsx`：`PageStateView` L11；`apps/web/src/components/StatusTag.tsx`：`StatusTag` L8 | 目录改为按风险主线分组呈现，条目、筛选、分页与页内口径沿用既有目录读面 | 目录条目的字段形状、服务端分页游标、页内计数口径 |
| IP-03 | `apps/web/src/api/operations.ts`：`readWarningCatalog` L3818、`WarningCatalogItemView` L3749、`readAssessmentRecordCatalog` L3325、`AssessmentRecordCatalogItemView` L2940、`RiskMatrixPlotView` L2896；`apps/web/src/components/RiskBadge.tsx`：`RiskBadge` L13；`apps/web/src/theme/riskPresentation.ts`：`presentRiskLevel` L31、`RISK_COLOR_UNDEFINED_MESSAGE` L29；`apps/web/src/components/TechnicalDetails.tsx`：`TechnicalDetails` L5；`apps/web/src/pages/assessmentResponseShared.tsx`：`tableRow` L25、`FieldRow` L177、`NextPageButton` L190 | 新组件按既有读面取数并复用既有等级徽章与表格封装 | 风险等级的重新计算、当前矩阵对历史记录的解释、跨来源计数合并 |
| IP-04 | `apps/web/src/pages/WarningTaskPage.tsx`：`TASK_STATUS_LABEL` L49、`DECISION_LABEL` L53、`ResponseEightRingStep` L58、`relationOfStep` L60、`stepLabel` L63、`WarningTaskPage` L73、`selectTab` L247、`selectStep` L256、`closePlan` L282、任务概览卡 L348、处置闭环卡 L471、`ResponseRecordBody` L604、`ResponseDecisionBody` L638；`apps/web/src/api/operations.ts`：`readWarningTask` L4067、`WarningTaskView` L4055、`readWarningTaskRelations` L4115、`WarningTaskRelationsView` L4031、`locateWarningResponseRecord` L4161 | 任务概览卡增列独立字段并挂载风险主线面板；八环导航、子记录三键、关闭确认与写入流程原样保留 | 关闭命令语义与统一确认原语、八环关系分页、任务版本与子记录版本的独立性 |
| IP-05 | `apps/web/src/shell/dock/TodoPanel.tsx`：`TODO_GROUPS_V1` L19、`TODO_SOURCE_LABEL_V1` L24、`reviewTodoItemPath` L37、`TodoSourceBlock` L78、`TodoPanel` L258；`apps/web/src/api/searchDock.ts`：`ReviewTodoRequestV1` L32、`readReviewTodo` L68；`packages/contracts/src/ports/index.ts`：`ReviewTodoReviewItemV1Schema` L7674、`ReviewTodoWarningItemV1Schema` L7683、`ReviewTodoCommandItemV1Schema` L7693、`ReviewTodoRecommendationItemV1Schema` L7707、`ReviewTodoItemV1Schema` L7719、`ReviewTodoSourceStatusV1Schema` L7731 | 逐来源读取、分页、计数与失败状态沿用既有实现，只改条目呈现与链接构造 | 四来源的独立授权与独立分页、逐来源「本页 N 条」口径、`data-todo-*` 属性语义 |
| IP-06 | `apps/web/src/api/engineering.ts`：`usePageQuery` L109、`useProjectPath` L67、`useEngineering` L51；`apps/web/src/app/state.ts`：`WebContextV1` L14、`createRequestRevisionGuard` L221；`apps/web/src/shell/dock/RightDock.tsx`：`dockContributionsV1` L49、`DOCK_CONTRIBUTIONS_V1` L44 | 页面读取沿用既有请求与七态钩子，上下文变化按既有修订号丢弃迟到响应 | 上下文结构与修订号语义、页面自行发起的写请求 |
| IP-07 | 来源 S01 + D-06、D-07：`apps/web/src/shell/ScopeRibbon.tsx` 的 `ScopeRibbon`（S01 引入，本变更不修改） | 处置域页面只读 `WebContextV1`，不在页面内新增工程、评估单元与本次工序选择器 | 范围条的写入入口唯一性、范围切换的原子替换与修订号语义 |
| IP-08 | 来源 S01 + D-01、D-05：`apps/web/src/shell/navigation.ts` 的 `WEB_NAV_ENTRIES_V1`（S01 引入，本变更不修改） | 处置与反馈条目位与 `/warnings` 路径不变，本变更不新增路径也不改别名表 | 导航条目集合、路由与别名匹配语义 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | WR-R3（风险主线分组保留每个任务的身份、聚合不合并不同口径的计数）；预警与任务必须区分确认和闭环（措施状态与最新风险等级分列呈现） | `apps/web/src/pages/responseShared.tsx`（新增 `responseRiskMainlineKey`、`groupResponseTasksByRisk`、`RESPONSE_RISK_MAINLINE_LABEL`） | 新增 `responseRiskMainlineKey(ref: KindRef): string`（kind + entityId + versionId 三元组）与 `groupResponseTasksByRisk(items)`：只按当前页条目的 `riskInput` 分组，输出顺序沿输入顺序稳定，不重排、不合并、不跨页；每组保留该组条目的原始对象与各自 `taskRef`；新增措施状态与最新风险等级的字段标签常量 | 既有七类关系、八环步骤、记录种类、规范地址三键与旧地址模板表 |
| IP-02 | 1.2 | WR-R3（风险主线分组保留每个任务的身份、聚合不合并不同口径的计数）；预警与任务必须区分确认和闭环（措施状态与最新风险等级分列呈现、等级不可读不影响其余处置事实） | `apps/web/src/pages/ResponseTasksPage.tsx`：`ResponseTasksPage` L33 | 目录改为按风险主线分组呈现：顶部保留 `WARNING_TABS` 二级入口与主标题「处置任务」；每条风险主线给出风险输入摘要、空间范围与该主线下的任务条目，每条任务条目保留自身精确引用、措施状态（沿 `status` 映射 open／closed）与关联预警计数；选中主线时挂载 `ResponseRiskMainlineSection` 并传入该主线的 `riskInput` 与首个任务的 `taskRef`；筛选与续页沿用既有 `readWarningTaskCatalog` 调用与页内口径 | 主标题与二级入口、目录条目字段形状、分页游标、页内计数口径 |
| IP-03 | 1.3 | WR-R3（选中风险主线读取同风险预警与最新等级）；预警与任务必须区分确认和闭环（等级不可读不影响其余处置事实） | 新增 `apps/web/src/pages/ResponseRiskMainlineSection.tsx`（`ResponseRiskMainlineSection`） | 组件 props 为 `riskInput: KindRef`、`taskRef: KindRef`、`spaceName?: string`；内部三段独立读取：同风险任务 `readWarningTaskCatalog({ riskInput })`、同风险已登记预警 `readWarningCatalog({ riskInput })`、最新风险等级 `readAssessmentRecordCatalog({ riskInput })` 取返回页首条的 `matrixPlot.riskLevelId` 与 `matrixPlot.riskLevelOrdinal` 并用 `RiskBadge` 呈现；三段各自用 `PageStateView` 独立呈现，失败只收口自身；面板不发起写命令，不重算等级 | 风险等级的计算、跨来源与跨任务计数合并、任务版本与子记录版本混用 |
| IP-04 | 1.4 | 预警与任务必须区分确认和闭环（措施状态与最新风险等级分列呈现、等级不可读不影响其余处置事实）；WR-R3（选中风险主线读取同风险预警与最新等级） | `apps/web/src/pages/WarningTaskPage.tsx`：`WarningTaskPage` L73、任务概览卡 L348 | 任务概览卡在既有「任务状态」行之外新增独立「最新风险等级」行，取值来自 `readAssessmentRecordCatalog({ riskInput: task.riskInput })` 首条的 `matrixPlot`，不可读时该行单独呈现不可用或暂无已登记评估结论；概览卡下方挂载 `ResponseRiskMainlineSection`；八环导航、子记录三键、`closePlan` L282 与确认流程不变 | 任务状态语义（持续归集／已停止归集）、八环关系分页、关闭命令与统一确认原语、任务版本与子记录版本的独立性 |
| IP-05 | 2.1 | SD-R3（四来源并列呈现且不合并计数、待办条目的风险主线与规范承载链接）；SD-S06 真实状态决定四来源收录；SD-S07 仅入口权不扩大来源权 | `apps/web/src/shell/dock/TodoPanel.tsx`：`TODO_GROUPS_V1` L19、`reviewTodoItemPath` L37、`TodoSourceBlock` L78、`TodoPanel` L258 | 四来源仍按 `TODO_GROUPS_V1` 的两个语义组并列，每来源保留自己的 `data-todo-source`／`data-todo-state`／「本页 N 条」与续页；条目补风险主线标识（安全摘要与处置任务引用）；`reviewTodoItemPath` 中 warnings 与 recommendations 两个来源改用 `buildResponseWorkspacePath` 构造 `/warnings/tasks/:taskId?version=&tab=&recordKind=&recordId=&recordVersion=` 规范地址，warnings 用 `item.taskRef` + `item.warningRecordRef`，recommendations 用 `item.taskRef` + `item.recommendationRef`；等级标识只按 `risk.levelId` 原样显示，不补等级序；reviews 与 commands 两个来源的路径不变 | 四来源的独立授权、独立分页与独立失败、逐来源计数口径、`data-todo-*` 属性、跨来源无合计 |
| IP-06 | 3.1 | WR-R3（风险主线分组保留每个任务的身份、聚合不合并不同口径的计数）；预警与任务必须区分确认和闭环（措施状态与最新风险等级分列呈现） | 新增 `apps/web/test/response-risk-mainline.test.ts` | 断言风险主线键按 kind + entityId + versionId 区分；分组保持输入顺序、保留每个任务自身引用与状态、不合并不同风险输入；同主线多任务的关联预警计数不被相加；措施状态与最新风险等级的标签与取值分别取自各自来源 | 不锁定完整文案、字段顺序或 CSS 类名 |
| IP-07 | 4.1 | WR-R3（全部场景）；预警与任务必须区分确认和闭环（全部场景）；SD-R3（全部场景） | `apps/web/test/browser/assessment-warning-response.spec.ts`、`apps/web/test/browser/search-dock.spec.ts` | 处置域断言按新的风险主线分组与分列字段修订，保留既有主标题、二级入口与深链断言；待办断言保留全部 `data-todo-*` 断言，并增加处置类条目指向规范承载地址与风险主线标识的断言 | 不删除既有可观察行为断言，不新增对完整文案或 DOM 顺序的脆弱断言 |

## 4. 调用与副作用顺序

- 处置任务目录（只读）：`usePageQuery` → `readWarningTaskCatalog(projectId, { status?, cursor? })` → 当前页条目 → `groupResponseTasksByRisk`（客户端分组，不发请求）→ 渲染风险主线列表。
- 风险主线面板（只读，选中主线后挂载）：`readWarningTaskCatalog({ riskInput })` → `readWarningCatalog({ riskInput })` → `readAssessmentRecordCatalog({ riskInput })`；三段互不依赖，各自进入 `PageStateView` 的 loading／ready／empty／error／forbidden／unavailable 状态之一；任一段失败只收口自身。
- 任务工作区（只读增量）：既有 `readWarningTask` → `readWarningTaskRelations` → `locateWarningResponseRecord` 之外，新增一次 `readAssessmentRecordCatalog({ riskInput })` 用于「最新风险等级」行；不改变既有请求顺序与依赖。
- 停靠待办（只读）：既有 `TodoSourceBlock` 的 `readReviewTodo` 逐来源请求、游标与失败处理不变；新增部分只有呈现与链接构造。
- 上下文变化：处置域页面沿用 `usePageQuery` 的依赖数组与既有修订号机制；工程、上下文修订或对象选择变化时重新读取，迟到响应按 `createRequestRevisionGuard` 丢弃。
- 写入：本变更不新增任何写命令。既有关闭（`prepareWarningTaskClosure`／`sendWarningTaskClosure`）与采纳／拒绝（`prepareRecommendationDecision`／`sendRecommendationDecision`）的确认、幂等与审计流程原样保留。

## 5. Schema、状态与持久化落实

- 不涉及：本变更不新增或修改任何服务端 Schema、数据库表、迁移、事务或持久化事实。
- 领域事实来源不变：处置任务、预警、八环子记录与评估记录各自保持既有精确版本与授权；本变更只在客户端读取并按既有契约分组。
- 状态语义不变：处置任务的 `open`／`closed` 仍只表达是否继续归集预警；`closed` 不表示风险解除。风险等级只从评估记录已冻结的矩阵落点读取，页面不重算 P/C、不按当前矩阵解释历史记录。
- 权限不变：评估读权缺失只影响「最新风险等级」这一字段的呈现，处置域其余获准事实仍可读取；页面不从读取成功推断写权限，也不新增写动作。
- 版本与授权：处置任务版本与子记录版本各自独立；子记录三键仍须成套且与页签一致，不以子记录版本充当任务版本。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| WR-R3 风险主线分组保留每个任务的身份 | IP-01、IP-02、IP-06 | `apps/web/test/response-risk-mainline.test.ts`、`apps/web/test/browser/assessment-warning-response.spec.ts` | 合成任务目录条目：同一 `riskInput` 两个任务、另一 `riskInput` 一个任务 | 分组键为 kind + entityId + versionId；组内每个任务保留自身 `taskRef` 与状态；不同风险输入不并组；分组只作用于当前页 | `pnpm test apps/web/test/response-risk-mainline.test.ts` |
| WR-R3 选中风险主线读取同风险预警与最新等级 | IP-03、IP-04、IP-07 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 已登记预警与已登记评估记录的合成工程 | 面板按 `riskInput` 读出预警与该风险输入最新评估记录的等级；等级取自 `matrixPlot`，不按当前矩阵重算 | `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts` |
| WR-R3 聚合不合并不同口径的计数 | IP-01、IP-02、IP-06、IP-07 | `apps/web/test/response-risk-mainline.test.ts`、`apps/web/test/browser/assessment-warning-response.spec.ts` | 同主线多任务，各带不同关联预警计数 | 组内计数不被相加；页面标明页内口径；无统一风险事件总数 | `pnpm test apps/web/test/response-risk-mainline.test.ts` |
| 预警与任务必须区分确认和闭环 / 措施状态与最新风险等级分列呈现 | IP-01、IP-02、IP-04、IP-06、IP-07 | `apps/web/test/response-risk-mainline.test.ts`、`apps/web/test/browser/assessment-warning-response.spec.ts` | 一条 open 任务与一条 closed 任务，附一条已登记评估记录 | 措施状态与最新风险等级为两个独立字段，取值分别来自任务 `status` 与评估记录 `matrixPlot`；措施状态不表达风险解除 | `pnpm test apps/web/test/response-risk-mainline.test.ts` |
| 预警与任务必须区分确认和闭环 / 等级不可读不影响其余处置事实 | IP-03、IP-04、IP-07 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 撤权场景或无评估记录场景 | 等级字段单独呈现不可用或暂无已登记评估结论；措施状态与八环事实仍可用；无伪造等级与占位标签 | `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts` |
| 预警与任务必须区分确认和闭环 / 确认只形成确认事实、触发与通知忠实于冻结事实、WR-S01 独立关闭与历史只读（回归） | IP-04、IP-07 | `apps/web/test/browser/assessment-warning-response.spec.ts`、`apps/web/test/browser/risk-level-response-verification.spec.ts` | 既有合成闭环工程 | 确认、关闭、八环关系与子记录定位行为与变更前一致 | `pnpm test:browser apps/web/test/browser/risk-level-response-verification.spec.ts` |
| SD-R3 四来源并列呈现且不合并计数 | IP-05、IP-07 | `apps/web/test/browser/search-dock.spec.ts` | 四来源均有可见事项的合成工程 | 每来源各自 `data-todo-state` 与「本页 N 条」；无跨来源合计人数或统一事件数 | `pnpm test:browser apps/web/test/browser/search-dock.spec.ts` |
| SD-R3 待办条目的风险主线与规范承载链接 | IP-05、IP-07 | `apps/web/test/browser/search-dock.spec.ts` | 未确认预警与待决建议各一条 | 处置类条目显示风险主线标识并跳转到 `/warnings/tasks/:taskId` 规范地址且保留精确版本；等级标识不补等级序 | `pnpm test:browser apps/web/test/browser/search-dock.spec.ts` |
| SD-S06 真实状态决定四来源收录、SD-S07 仅入口权不扩大来源权（回归） | IP-05、IP-07 | `apps/web/test/browser/search-dock.spec.ts` | 撤权与故障场景 | 来源独立裁剪与失败状态不变；无权对象不披露名称、引用与数量 | `pnpm test:browser apps/web/test/browser/search-dock.spec.ts` |
| 全量静态与回归检查 | IP-01～IP-07 | 仓库既有检查 | 基线工作树 | 类型、静态、格式、单元与规格校验通过 | `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test apps/web/test`、`pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：

- `apps/web/src/pages/ResponseRiskMainlineSection.tsx` —— 风险主线面板。
- `apps/web/test/response-risk-mainline.test.ts` —— 风险主线分组与分列的单元断言。

修改：

- `apps/web/src/pages/responseShared.tsx` —— 风险主线键、分组函数与标签常量。
- `apps/web/src/pages/ResponseTasksPage.tsx` —— 按风险主线分组的目录呈现与面板挂载。
- `apps/web/src/pages/WarningTaskPage.tsx` —— 措施状态与最新风险等级分列、风险主线面板挂载。
- `apps/web/src/shell/dock/TodoPanel.tsx` —— 风险主线标识与规范承载链接。
- `apps/web/test/browser/assessment-warning-response.spec.ts` —— 处置域呈现断言修订。
- `apps/web/test/browser/search-dock.spec.ts` —— 待办呈现断言修订。

受保护（不修改，只读核对）：`apps/web/src/pages/WarningCenterPage.tsx`、`apps/web/src/pages/WarningDetailPage.tsx`、`apps/web/src/pages/ResponseRecordEntryPage.tsx`、五个 `apps/web/src/pages/Response*Section.tsx`、`apps/web/src/api/operations.ts`、`apps/web/src/api/searchDock.ts`、`apps/web/src/pages/RiskOverviewPage.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/shell/navigation.ts`、`apps/web/src/app/routes.ts`、`apps/web/src/app/state.ts`、`apps/api`、`apps/worker`、`packages/*`。

升级条件（出现即停止实现并回到讨论，按 S01 D-17 与本变更 design D-12 处理）：

- 需要新增服务端读面或写命令，或需要修改 `packages/contracts`、`packages/core`、`packages/adapters`、`apps/api`、`apps/worker`。
- 需要改变处置方案提交与管理员决定语义、变更申请与「决定前原方案继续有效」、本轮措施完成登记，或需要按人员身份排除自批（B5／B6）。
- 需要改变任务与子记录的双版本规则、子记录三键与页签一致性判定，或需要跨来源合并计数。
- 需要改变统一确认原语、幂等信封、审计语义或权限呈现规则。
- 需要新增或修改处置域路径、旧地址解析与别名表，或改动 S01 已定死的导航条目、范围条、模式语义与密度令牌。
- 需要实现四项待定能力中的任何一项，或在界面用占位标签代替真实状态。
- 浏览器验收宿主不可用且影响结论时，保持相关验证未完成并如实记录，不得以静态通过替代。
