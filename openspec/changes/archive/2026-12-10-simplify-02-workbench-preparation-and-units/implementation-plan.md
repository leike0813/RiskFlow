# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（main）。基线上的工作树只有本轮新增的未跟踪目录（`openspec/schemas/riskflow-dev/`、`openspec/changes/simplify-01…08-*/`、`docs/design/simplified-ui-prototype/`）；`apps/web` 与 `packages/*` 无改动。
- 直接依赖：同批 `simplify-01-shell-scope-and-view-modes`（S01，已实现并归档于 `openspec/changes/archive/2026-12-10-simplify-01-shell-scope-and-view-modes`）。本变更引用 S01 的公共契约：导航条目表 `WEB_NAV_ENTRIES_V1`（S01 + D-01/D-02）、别名契约表（S01 + D-05）、范围条与上下文写入规则（S01 + D-06）、模式语义（S01 + D-08/D-09）。S01 引入的符号已存在于代码中，下表标注其来源以便追溯。
- 已归档依赖：`2026-09-25-deliver-engineering-and-knowledge-ui`、`2026-10-20-deliver-risk-overview-dashboard`、`2026-10-01-deliver-identification-and-review-ui`、`2026-09-05-deliver-web-shell-and-interaction-primitives`、`2026-10-19-prepare-web-shell-route-and-access-seams`。
- 权威规格：`openspec/specs/web/risk-overview-dashboard/spec.md`、`openspec/specs/web/identification-and-review-ui/spec.md`、`openspec/specs/web/engineering-and-knowledge-ui/spec.md`，以及本变更 `specs/` 下的三份 delta。
- 权威设计：本变更 `design.md` 的 D-01～D-12 与「跨阶段公共契约」。
- 就绪判断：本变更只使用既有读面与写命令，不依赖 B1～B8 任何服务端缺口；实现前置条件为 S01 的导航条目表与别名契约落地（S01 的 apply 完成）。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/app/business-routes.ts`：`BUSINESS_ROUTE_SEEDS_V1` L42-622、旧种子 `projects.spatial-scopes` L147-154、`createBusinessRouteRegistryV1` L647-651；`apps/web/src/app/routes.ts`：`WEB_LEGACY_PATH_ALIASES_V1` L310-313、`applyWebPathAliasV1` L444-505、`matchCandidate` L418-430、`registeredTargetMatches` L434-439、`knownRouteId` L184-185 | 只增删路由种子与一条别名分支，沿既有"已知模板＋目标命中校验" | 路由匹配器、段边界校验、别名目标校验 |
| IP-02 | `apps/web/src/shell/navigation.ts`：`WEB_NAV_ENTRIES_V1`（**来源 S01 + D-01/D-02**；基线上对应 `WEB_NAVIGATION_V1` L29-79） | 只把 `scope` 条目的 `available` 置为 true | 条目表其余字段、资格三态、分组规则（S01 + D-03/D-04） |
| IP-03 | `apps/web/src/app/state.ts`：`WebContextV1` L14-19、`WebContextActionV1` L50-55、`reduceWebContext` L112-167、`createRequestRevisionGuard` L221-262；`apps/web/src/app/App.tsx`：`contextChange` L572-581、`routeContentFor` L264-323、`const [context, setContext]` L375-377 | 新 Provider 只转发现有 `WebContextActionV1`，不改归约与状态结构 | 上下文结构、`revision` 语义、确认原语 |
| IP-04 | `apps/web/src/pages/ProcessModelPage.tsx`：`ProcessModelPage` L22-60；`apps/web/src/pages/ProcessModelContent.tsx`：`ProcessModelContent` L18-34；`apps/web/src/api/operations.ts`：`readCurrentReleaseSet`、`readKnowledgeRelease`（经既有导出） | 工序只读区复用既有发布读取与正文组件，不复制只读分支 | 工序发布与修订的读取语义、节点定位与历史版本处理 |
| IP-05 | `apps/web/src/pages/project/ProjectContextPage.tsx`：`chainageMeters` L83-100、`ContextBody` L166-321、`SpatialSection` L595-674、`SpatialRevision` L675-1183（含字段 `:958-980`）；`apps/web/src/api/engineeringWorkspace.ts`：`listEngineeringWorkspaceSpatialRevisions` L285-300、`prepareEngineeringWorkspaceRevision` L323-337、`sendEngineeringWorkspaceRevision` L339-361、`currentSpatialRevisionByScope` L88-112、`spatialRevisionBelongsToProjectRevision` L114-125、`spatialRevisionSelectionLabel` L127-172 | 空间区段维护整体迁入新模块，读取、命令、确认与幂等调用不改 | 确认原语与预期版本语义、里程解析规则、历史精确修订只读 |
| IP-06 | `apps/web/src/pages/project/ProjectContextPage.tsx`：`ProjectContextPage` L112-165、`ProjectRevisionFacts` L322-353、`ProjectRevisionForm` L354-594 | 工程业务上下文维护留在原页原位，只调整标题与地址 | 工程业务修订命令、适用性维度缺项呈现 |
| IP-07 | `apps/web/src/pages/project/projectNavigation.ts`：`PROJECT_NAVIGATION_ITEMS_V1` L7-15、`PROJECT_INGESTION_NAVIGATION_ITEMS_V1` L17-22、`PROJECT_PAGE_TITLE_V1` L24、`PROJECT_PAGE_SUBTITLE_V1` L25；消费方 `ProjectOverviewPage.tsx:293`、`MonitoringDetailPage.tsx:723`、`MonitoringImport.tsx:1580`、`ProjectMembersPage.tsx:213`、`ProjectOpeningPage.tsx:92`、`ProjectContextPage.tsx:137` | 分组结构取代平铺条目表，条目地址与资格语义沿用 | 条目集合、既有规范地址、接入任务入口的三项构成 |
| IP-08 | `apps/web/src/pages/RiskOverviewPage.tsx`：`RiskOverviewPage` L172-727、`SourceCard` L57-90、`readRiskDashboard` 调用 L193-201、`useViewMode` L173、sections 组装 L546-580、页头 L594-604、`TodoPanel` 引入 L28、`ViewDisclosure` 引入 L38；`apps/web/src/api/operations.ts`：`readRiskDashboard` L2784-2800 | 首屏三段取自既有总览读面、既有待办来源与 `WebContextV1` | 七态契约、来源独立失败语义、矩阵版本分组口径、深链行为 |
| IP-09 | `apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx` 现有用例；新增 `apps/web/test/scope-units.test.tsx` | 扩展既有断言并新增一份单元与工序承载的组件测试 | 断言对象为稳定可观察行为，不断言完整文案或字段顺序 |
| IP-10 | `apps/web/test/browser/read-only.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/identification-review.spec.ts` | 只修订导航条目、工程域与识别域的可达性断言 | 不请求原型目录或外部 CDN、不引入 Mock 后端 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | PJ-S20 旧单元地址永久解析；PJ-S14 分组不丢入口与地址 | `app/business-routes.ts`（`BUSINESS_ROUTE_SEEDS_V1`、`createBusinessRouteRegistryV1`）、`app/routes.ts`（`applyWebPathAliasV1`） | 移除 `projects.spatial-scopes`（`/projects/spatial-scopes`）种子；新增 `scope.root`（`/scope`，section 沿 `projects` 分区语义，contextRequirement `project`）与 `projects.context`（`/projects/context`）种子；在 `applyWebPathAliasV1` 内按既有分支形态新增 `/projects/spatial-scopes` → `/scope` 永久别名，保留 search 并校验目标命中 | 既有 15 条别名与特判分支、routeId 命名规则、`knownRouteId` 校验 |
| IP-02 | 1.2 | PJ-S14、PJ-S16；S01 导航条目与已交付承载一致 | `shell/navigation.ts` 的 `WEB_NAV_ENTRIES_V1`（**来源 S01 + D-01/D-02**） | 把 `scope` 条目的 `available` 由 false 改为 true | 条目标签、routeId、path、modes、资格呈现、其余条目 |
| IP-03 | 2.1 | PJ-S18 设为当前范围原子生效；OV-S18 当前范围状态只呈现真实范围 | `apps/web/src/app/ScopeActionProvider.tsx`（**来源 S01 + D-19**，本变更不修改）；单元页消费 `useScopeAction()` | 单元行的「设为当前范围」调用 `useScopeAction()` 派发既有 `spatial-scope-selected`；不新增派发通道、不改 `app/App.tsx`、不在页面内新增范围选择器 | 上下文结构、`revision` 递增规则、URL 写回机制（S01 D-18）、既有选择器位置 |
| IP-04 | 3.1 | ID-S11 只读呈现且无维护入口；ID-S12 历史版本与节点定位保持；PJ-S16 未交付承载不出现 | 新增 `pages/scope/ScopeUnitsPage.tsx`、`pages/scope/ScopeUnitsPage.css` | 页面分「评估单元」与「工序模型」两区；工序区复用 `readCurrentReleaseSet`＋`readKnowledgeRelease`＋`ProcessModelContent` 只读呈现，支持既有 `release`／`releaseVersion`／`node` 定位；不出现任何工序创建、修订、删除或发布按钮 | 工序发布读取语义、节点定位规则、治理空态措辞语义 |
| IP-05 | 3.2 | PJ-S17 单元按文字字段辨认；PJ-S19 单元维护沿既有修订语义 | 新增 `pages/scope/SpatialScopeUnits.tsx`；自 `pages/project/ProjectContextPage.tsx` 迁入 `SpatialSection`（L595-674）与 `SpatialRevision`（L675-1183）及 `chainageMeters`（L83-100） | 单元列表按名称、场地、里程、三维适用性、状态与精确版本呈现；单元行"设为当前范围"调用 `useScopeAction()` 派发 `spatial-scope-selected`；"修订"按精确 `scope`／`scopeVersion` 参数进入既有修订表单，不新增页内选择器；新建与修订沿既有确认原语与命令 | 确认原语、预期版本、幂等键、取消零提交、里程解析与单位说明 |
| IP-06 | 3.3 | PJ-S14 分组不丢入口与地址；PJ-S19 单元维护沿既有修订语义 | `pages/project/ProjectContextPage.tsx`（`ProjectContextPage` L112-165、`ContextBody` L166-321、`ProjectRevisionFacts` L322-353、`ProjectRevisionForm` L354-594） | 移除空间区段相关块，保留工程业务上下文维护；标题改为「工程上下文」，副标题只描述工程业务修订 | 工程业务修订命令、适用性维度缺项呈现、历史精确修订只读 |
| IP-07 | 4.1 | PJ-S14 分组不丢入口与地址；PJ-S15 分组不扩大资格；PJ-S16 未交付承载不出现 | 新增 `pages/project/ProjectNavigationGroups.tsx`；改 `pages/project/projectNavigation.ts`（`PROJECT_NAVIGATION_ITEMS_V1` L7-15 等）；改六个消费页的二级入口渲染（`ProjectOverviewPage.tsx:293`、`MonitoringDetailPage.tsx:723`、`MonitoringImport.tsx:1580`、`ProjectMembersPage.tsx:213`、`ProjectOpeningPage.tsx:92`、`ProjectContextPage.tsx:137`） | 条目表改为三组结构（资料与监测组：资料、监测、接入任务；工程准备组：工程规则、工程上下文；组织与开通组：成员、开通）；"工程上下文"条目地址改为 `/projects/context`；新增分组渲染组件并替换平铺 `SectionTabs` | 条目集合、地址语义、资格三态、接入任务入口三项构成、页面标题与副标题 |
| IP-08 | 5.1 | OV-S17 首屏三段与简洁顺序；OV-S18 当前范围状态只呈现真实范围；OV-S19 待我处理不宣称个人分派；OV-S20 最近结论只用已登记事实；OV-S21 单段失败不掩盖其它段 | `pages/RiskOverviewPage.tsx`（`RiskOverviewPage` L172-727、`SourceCard` L57-90、sections 组装 L546-580、页头 L594-604） | 新增「当前范围状态」区（读 `context` 与各来源 `scope`／`asOf`）、「最近结论」区（取 `timeline.items` 中 `assessments`／`warnings` 来源事件与评估冻结矩阵等级分组，附精确主体深链）；待办段沿既有待办来源与 `/overview?tab=todo` 深链；简洁模式顺序改为当前范围状态 → 待我处理 → 最近结论，其余按需展开；完整模式保留既有分区顺序并同含三段 | 七态契约、来源独立失败语义、不披露无权对象、矩阵版本分组口径、runs／todo 深链行为 |
| IP-09 | 6.1 | 全部 Requirement 的单元与组件断言 | `apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx`、新增 `apps/web/test/scope-units.test.tsx` | 路由与别名断言：`/scope` 已登记、`/projects/context` 已登记、`/projects/spatial-scopes` 解析到 `/scope` 且保留 search；导航计数断言按条目表可用与模式过滤结果计算；新增组件测试覆盖单元字段呈现、"设为当前范围"派发 `spatial-scope-selected`、工序区无维护按钮 | 断言不断言完整文案、字段顺序或私有结构 |
| IP-10 | 7.1 | 全部 Requirement 的浏览器断言 | `apps/web/test/browser/read-only.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/identification-review.spec.ts` | 修订导航条目与分组断言、`/scope` 与旧单元地址的可达性断言、单元字段与"设为当前范围"、工序区无维护入口的断言；工程上下文页新地址可达 | 不请求原型目录或外部 CDN、不引入 Mock 后端、不断言完整文案 |

## 4. 调用与副作用顺序

- 路由与别名：旧地址 `/projects/spatial-scopes` 进入 `applyWebPathAliasV1` → 命中已知模板且 `/scope` 在注册表中命中 → 返回 `/scope` 并保留 search → `resolveWebRoute` 解析 `scope.root` → 页面按当前工程上下文读取。未知后缀不命中该模板，仍按原规则未找到。
- 设为当前范围：单元行动作 → `useScopeAction()` → `ScopeActionProvider` 派发 `spatial-scope-selected` → `contextChange` → `reduceWebContext` 原子替换并递增 `revision` → 宿主镜像同步 → 页面子树按新 `revision` 重挂 → 旧范围内容清除。派发不产生写命令、不产生服务端调用。
- 单元新建与修订：既有确认原语 → 冻结请求信封（预期版本、幂等键、载荷）→ 提交 → 服务端精确回执 → 列表重读。取消零提交；陈旧或非法输入由原领域拒绝，界面显示类型化失败并保留输入。
- 工作台首屏：`usePageQuery` 按 `projectId`＋范围键发起 `readRiskDashboard` → 六来源分别成功或失败 → 三段各自渲染；简洁模式只渲染首屏所需来源，其余图表按需展开；迟到响应由既有代次判定丢弃。
- 失败与恢复：任一来源失败只影响该段，其余两段保持各自真实结果；重试沿既有 `retryPage`；权限不足呈现中性不可访问状态，不披露对象存在性。

## 5. Schema、状态与持久化落实

- 不新增或修改任何领域 Schema、数据库表、迁移或服务端契约；`EngineeringWorkspaceCommandPayloadV1Schema` 与 `SpatialBusinessRevisionV1Schema` 保持不变。
- 界面状态：`WebContextV1` 结构与 `revision` 语义不变；新增 Provider 只持有派发函数，不新增状态容器。
- 持久化：不新增本地存储键；范围不写入 URL（与壳层既有范围选择行为一致）。
- 权限：客户端只呈现既有资格三态与来源状态；所有读取与写入仍由服务端授权。
- 审计与幂等：单元写入沿既有空间区段修订命令的审计与幂等语义，不新增审计路径。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| PJ-S20 旧单元地址永久解析；PJ-S14 分组不丢入口与地址 | IP-01 | `apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts` | 现有注册表与别名表 | `/scope` 与 `/projects/context` 已登记；`/projects/spatial-scopes` 解析到 `/scope` 且保留 search；未知后缀不误伤 | `pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` |
| PJ-S14、PJ-S16；S01 导航条目与已交付承载一致 | IP-02 | `apps/web/test/ssr-shells.test.tsx`、`apps/web/test/business-routes.test.ts` | 条目表与能力集合 | `scope` 条目在两种模式下均渲染且指向已登记路径；条目集合等于条目表按模式与可用性过滤的结果 | `pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts` |
| PJ-S18 设为当前范围原子生效 | IP-03、IP-05 | `apps/web/test/scope-units.test.tsx`、`apps/web/test/routing-context-actions.test.ts` | 单元列表夹具与可写上下文 | 动作派发 `spatial-scope-selected`；`revision` 递增；pathname 不变；旧范围内容清除 | `pnpm test apps/web/test/scope-units.test.tsx apps/web/test/routing-context-actions.test.ts` |
| PJ-S17 单元按文字字段辨认；PJ-S19 单元维护沿既有修订语义 | IP-05 | `apps/web/test/scope-units.test.tsx` | 空间区段业务修订夹具 | 名称、场地、里程、三维适用性呈现；缺项缺席；确认提交后按服务端回执重读；取消零提交 | `pnpm test apps/web/test/scope-units.test.tsx` |
| PJ-S14、PJ-S15 分组不丢入口、不扩大资格 | IP-06、IP-07 | `apps/web/test/ssr-shells.test.tsx`、`apps/web/test/scope-units.test.tsx` | 能力集合含/不含成员与开通资格 | 三组条目集合与既有地址一一对应；资格不足的条目按既有三态呈现且不隐藏 | `pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/scope-units.test.tsx` |
| ID-S11 只读呈现且无维护入口；ID-S12 历史版本与节点定位保持 | IP-04 | `apps/web/test/scope-units.test.tsx` | 已发布工序模型与治理空态两种夹具 | 工序区呈现节点、依赖与覆盖核对；无工序维护按钮；历史版本不被当前发布替换 | `pnpm test apps/web/test/scope-units.test.tsx` |
| OV-S17～OV-S21 首屏三段与取数边界 | IP-08 | `apps/web/test/scope-units.test.tsx`、`apps/web/test/routing-context-actions.test.ts` | 总览读面成功/失败/无权三种夹具 | 三段顺序与简洁顺序；三类事项分别呈现且不合并；最近结论只含已登记事件；单段失败不影响其它段 | `pnpm test apps/web/test/scope-units.test.tsx apps/web/test/routing-context-actions.test.ts` |
| 全部 Requirement 的浏览器断言 | IP-10 | `apps/web/test/browser/*.spec.ts` | 真实 PostgreSQL、正式构建、HTTPS 会话 | 导航分组、`/scope` 与旧地址可达、单元字段与设为当前范围、工序区无维护入口；零跨 origin 请求 | `pnpm test:browser`（需实机宿主；不可用时保持未完成并由 S08 承接） |
| 结构与静态检查 | IP-01～IP-10 | 全仓 | 无 | 类型、lint、格式与规格结构 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：`apps/web/src/pages/scope/ScopeUnitsPage.tsx`、`apps/web/src/pages/scope/ScopeUnitsPage.css`、`apps/web/src/pages/scope/SpatialScopeUnits.tsx`、`apps/web/src/pages/project/ProjectNavigationGroups.tsx`、`apps/web/test/scope-units.test.tsx`。

修改：`apps/web/src/app/business-routes.ts`、`apps/web/src/app/routes.ts`、`apps/web/src/pages/RiskOverviewPage.tsx`、`apps/web/src/pages/ProjectOverviewPage.tsx`、`apps/web/src/pages/project/projectNavigation.ts`、`apps/web/src/pages/project/ProjectContextPage.tsx`、`apps/web/src/pages/MonitoringDetailPage.tsx`、`apps/web/src/pages/MonitoringImport.tsx`、`apps/web/src/pages/project/ProjectMembersPage.tsx`、`apps/web/src/pages/project/ProjectOpeningPage.tsx`、`apps/web/src/shell/navigation.ts`（仅置真一个字段）、`apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/browser/read-only.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/identification-review.spec.ts`。

不修改：`apps/api`、`apps/worker`、`packages/*`、既有领域 Schema 与数据库；`openspec/specs/`（主规格修订只经本 change 的 delta 归档）；S01 已归属的壳层、设计系统与搜索停靠主规格。

升级条件：需要改变既有权限呈现、确认原语、别名语义或上下文结构；需要新增读面或写命令；需要新增依赖；需要改动 S01 已归属的 Requirement；工程准备分组或单元字段需要突破本变更定死的公共契约；浏览器验收宿主不可用且影响结论。
