# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（main）。工作树在基线上只有本轮新增的未跟踪目录：`openspec/schemas/riskflow-dev/`、`openspec/changes/simplify-01…08-*/`、`docs/design/simplified-ui-prototype/`；`apps/web` 与 `packages/*` 无改动。
- 直接依赖（均已归档）：`2026-09-05-deliver-web-shell-and-interaction-primitives`、`2026-10-19-establish-web-design-system`、`2026-10-19-prepare-web-shell-route-and-access-seams`、`2026-10-20-deliver-risk-overview-dashboard`、`2026-10-24-deliver-search-dock-and-navigation`、`2026-11-01-add-simple-user-view-mode`、`2026-10-26-restore-approved-ui-prototype`。
- 权威规格：`openspec/specs/platform/web-shell-interaction-primitives/spec.md`、`openspec/specs/web/design-system/spec.md`、`openspec/specs/web/search-and-dock/spec.md`、`openspec/specs/web/risk-overview-dashboard/spec.md`，以及本变更 `specs/` 下的四份 delta。
- 权威设计：本变更 `design.md` 的 D-01～D-19 与「跨阶段公共契约」。
- 就绪判断：规划工件齐备即可进入 apply；本变更不依赖任何服务端能力缺口（B1–B8 均不涉及）。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/shell/navigation.ts`：`NavigationPermissionStateV1` L5、`NavigationAccessV1` L7-12、`WebNavigationItemV1` L14-20、`WEB_NAVIGATION_V1` L29-79、`navigationForRoute` L81-82、`navigationPermission` L84-94；`apps/web/src/app/routes.ts`：`WebNavigationIdV1` L9-16、`WebRouteContributionV1.section` L56、`knownRouteId` L184-185；`apps/web/src/shell/AppShell.tsx`：`NavigationItem` L464-514、权限映射 L565-566、导航渲染 L800、`g`+数字 L613-626、帮助文案 L864 | 扩展条目类型与表，保留资格三态与 `data-navigation`/`data-navigation-state` | 权限判定逻辑、`section` 语义、路由匹配器 |
| IP-02 | `apps/web/src/app/routes.ts`：`createWebRouteRegistry` L243-299、`WEB_LEGACY_PATH_ALIASES_V1` L310-313、`applyWebPathAliasV1` L444-505、`resolveWebRoute` L575-599；`apps/web/src/app/business-routes.ts`：`BUSINESS_ROUTE_SEEDS_V1` L42-622、`createBusinessRouteRegistryV1` L647-649 | 只读校验 `/scope` 未注册并保持别名不变 | 别名表、段边界校验、目标命中校验 |
| IP-03 | `apps/web/src/shell/AppShell.tsx`：`ContextSelectors` L341-462、`div.context-bar` L398、工程选择 L401-418、空间区段选择 L423-437、工序选择 L441-452、上下文状态 L455-459、`AssessmentSourcePicker` L201-339、`details.app-engineering-menu` L710-724、`details.app-context-details` L830；`apps/web/src/app/state.ts`：`WebContextV1` L14-19、`WebContextActionV1` L50-55、`reduceWebContext` L112-167、`nextRevision` L100-104、`createRequestRevisionGuard` L221-262 | 迁移三项选择器到常驻条，保留动作与状态语义 | 上下文结构、`revision` 语义、评估来源选择、页面级上下文详情 |
| IP-04 | `apps/web/src/theme/tokens.css`：基础 `:root` L4-123（`--text-*` L54-67、`--control-height` L117、`--row-height` L118、`--topbar-height` L116、`--bp-*` L109-111）、`:root[data-view-mode="simple"]` L126-161、媒体查询 L162-166 | 只改 simple 块并新增 `--bp-nav-collapse` | 基础令牌、颜色与风险语义、动效与焦点令牌 |
| IP-05 | `apps/web/src/theme/simple.css` L1-345（字号覆盖 L2-235、表格 L237-254、页面内边距 L256-258、顶栏 L260-271、导航 L301-305、弹窗 L307-310、图表 L312-315、单列布局 L318-340、KPI 网格 L342-344）；`apps/web/src/theme/global.css` L1 | 删除字号放大覆盖，保留布局规则 | 颜色、风险语义、任何业务内容隐藏逻辑 |
| IP-06 | `apps/web/src/shell/AppShell.tsx`：`dockPanel` 初值 L550-552、simple 强制关闭 L558-560、`RightDock` 挂载 L840；`apps/web/src/shell/dock/RightDock.tsx`：`DOCK_CONTRIBUTIONS_V1` L44-47、`dockContributionsV1` L49-55、`DOCK_TAB_LABEL_V1` L57-60、`data-dock-tabs` L138/146 | 只改默认页签选择 | 两类入口权独立判断、停靠状态不缓存正文 |
| IP-07 | `apps/web/src/shell/AppShell.tsx`：`navCompact` 状态与 `Ctrl+\` L599-603、折叠按钮 L788-798、`data-nav` L676；`apps/web/src/shell/AppShell.css`：网格 L53、compact 换宽度 L59、compact 样式 L193-209 | 新增自动折叠来源，保留手动选择 | 手动折叠语义、停靠下沉、浏览器缩放 |
| IP-08 | `apps/web/src/shell/SearchPanel.tsx`：`isSearchShortcutV1` L37-45、`SEARCH_TYPE_FILTERS_V1` L31-34、`searchRequestForV1` L53-66、`stateBody` L262-306、导航快捷入口 L283-305、`data-search-shortcut` L295、结果区 L308-360 | 把快捷入口改为常驻跳转分组并过滤 | 搜索分支、分页与游标、焦点约束、`data-search-*` 语义 |
| IP-09 | `apps/web/src/shell/AppShell.tsx`：视图模式按钮组 L725-736、`useViewMode()` L543、`data-view-mode` L675；`apps/web/src/components/icons.tsx`：`IconName` L8-22、`paths` L24-；`apps/web/src/theme/DesignSystemProvider.tsx`：`documentElement.dataset.viewMode` L128 | 抽出 `ModeSwitch`，补三个图标 | 默认值规则、账号级持久化、`data-view-mode` 位置 |
| IP-10 | `apps/web/src/shared/page-shells/PageFrame.tsx`：`PageRegionKindV1` L7-19、`PageRegionDescriptorV1` L29-31、`PageRegionV1` L33-36、`data-region-kind` L100；`apps/web/src/shared/page-shells/index.ts` L1-19 | 新增两种区域种类 | 既有 12 种区域种类与七态 |
| IP-13 | `apps/web/src/api/context.ts`：`EngineeringSelector`、`selectorFromSearch`、`searchWithSelector`、`projectPathWithSelector`；`apps/web/src/api/engineering.ts`：`engineeringContextValueFrom`、`useProjectPath`；`apps/web/src/main.tsx`：`readProjectSelection`、`webContext` 初值；`apps/web/src/app/App.tsx`：URL→上下文同步 effect、`writeProjectToUrl`、`writeScopeToUrl`、`writeProcessToUrl`、`contextChange`；`apps/web/src/shell/AppShell.tsx`：`AssessmentSourcePicker` 提交 | 扩展选择器解析与拼装（范围参数名 `scopeRef`／`processNode`），沿既有 project／revision／assessmentSources 语义 | 工程修订解析规则、评估来源选择语义、别名与路由匹配、页面自有的 `scope`／`scopeVersion` 成套参数 |
| IP-14 | `apps/web/src/app/App.tsx`：`routeContentFor` L264-323、路由内容 Fragment L632、`contextChange` L573-582；`apps/web/src/app/state.ts`：`WebContextActionV1` L50-55 | 新增 Provider 与 hook，只转发既有动作 | `WebContextActionV1` 动作集合、`reduceWebContext` 语义、页面内不得新增选择器 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 分组导航（SH-S01、SH-S02、七项导航与路由一一对应、SH9-S01、SH9-S02、分组导航条目与已交付承载一致、助手对话与系统管理的入口资格）；UI-SH1（UI-SH-S01）；SV-R1（SV-S01、SV-S02） | `shell/navigation.ts`、新增 `shell/NavGroups.tsx`、`shell/AppShell.tsx` | 新增 `WebNavEntryIdV1`（11 值）与 `WebNavEntryV1`（`id`/`label`/`routeId`/`path`/`access`/`icon`/`modes`/`available`）、`WEB_NAV_ENTRIES_V1`；`navigationForRoute` 按条目 `routeId` 查找；`AppShell` 改用条目表并按 `modes` 与 `available` 渲染，导航渲染迁到 `NavGroups`；`g`+数字与帮助文案按当前渲染条目集合计算 | `navigationPermission` 三态语义、`NavigationItem` 的 denied 禁用呈现、`WebNavigationIdV1` 与 `section`、`data-navigation`/`data-navigation-state` |
| IP-02 | 1.2 | 分组导航（未交付承载不渲染入口、未交付根页面不伪装业务能力、未登记路径安全失败、既有旧地址继续解析、会话门禁与根地址语义不变） | `shell/navigation.ts`、`app/routes.ts`（只读核对）、`app/business-routes.ts`（只读核对） | `scope` 条目 `available: false`；确认 `/scope` 未在注册表与别名表中；不改 `WEB_LEGACY_PATH_ALIASES_V1` 与 `applyWebPathAliasV1` | 别名表内容、段边界与目标命中校验、既有 15 条特判分支 |
| IP-03 | 1.3 | 范围条（4 个场景）；UI-SH1（UI-SH-S01） | 新增 `shell/ScopeRibbon.tsx`、`shell/AppShell.tsx`、`shell/AppShell.css` | 在 `header.app-header` 之后、`main` 之前常驻渲染 `ScopeRibbon`（`data-scope-ribbon="true"`）；三项选择器从 `ContextSelectors` 迁出并保留 `aria-label`、选项来源与 `dispatch` 动作；范围条只呈现三项与既有上下文状态 | `AssessmentSourcePicker` 位置与语义、`details.app-context-details`、`WebContextV1` 结构与 `revision` 语义、URL 写回机制 |
| IP-04 | 2.1 | UI-R1（UI-S01、UI-S02）；SV-R2（SV-S03） | `theme/tokens.css` | simple 块字号行高改为 12/18、13/20、14/22、16/24、20/28、24/32；`--control-height: 32px`、`--row-height: 36px`、`--topbar-height: 44px`；`--text-kpi` 与图表字号沿用基础值；新增 `--bp-nav-collapse: 1180px` | 基础 `:root` 全部令牌、颜色与风险语义、焦点与动效 |
| IP-05 | 2.2 | UI-R1（UI-S01、UI-S02）；SV-R2（SV-S03） | `theme/simple.css` | 删除元信息类、正文类与按钮类的字号覆盖及 `min-height` 重复声明；保留顶栏折行、导航行高、表格行高、页面内边距、弹窗与图表宽度约束、窄并列改单列、KPI 网格与用户菜单约束 | 任何隐藏业务内容的规则、颜色与风险语义、`global.css` 的 import 关系 |
| IP-06 | 2.3 | SV-R3（SV-S04、SV-S06） | `shell/AppShell.tsx`、必要时 `shell/dock/RightDock.tsx` | 移除 simple 强制关闭停靠；简洁模式默认选中首个获权页签（优先 `agent`，无助手权时 `todo`，都拒权时 `closed`） | `dockContributionsV1` 与两类入口权独立判断、`data-dock`/`data-dock-tabs` 语义、停靠不缓存正文 |
| IP-07 | 2.4 | 窄宽自动折叠（3 个场景） | `shell/AppShell.tsx`、`shell/AppShell.css`、`theme/tokens.css` | 以 `window.matchMedia("(max-width: 1180px)")` 维护自动折叠值；渲染态为「手动选择 ?? 自动值」；`Ctrl+\` 与折叠按钮只改手动选择；SSR 与无 `window` 时保持手动默认值 | 手动折叠语义、停靠不下沉、浏览器缩放、`data-nav` 取值 |
| IP-08 | 3.1 | SH9-R1（SH9-S03、SH9-S06） | `shell/SearchPanel.tsx` | 导航快捷入口改为常驻「跳转」分组，数据来自 `WEB_NAV_ENTRIES_V1` 按 `available` 与当前模式过滤；`data-search-shortcut` 值改为条目 id；动作只跳转，不发起写命令 | 搜索分支与请求构造、20 条分页与游标、`data-search-state`/`data-search-type`/`data-search-result` 语义、焦点约束与 Escape 行为 |
| IP-09 | 2.5 | UI-SH1（UI-SH-S01）；SV-R1（SV-S01、SV-S02） | 新增 `components/ModeSwitch.tsx`、`shell/AppShell.tsx`、`components/icons.tsx` | 抽出 `ModeSwitch`（props `mode`、`onChange`）并在顶栏复用；`IconName` 增加 `scope`、`members`、`audit` 三个线性图标 | `ViewModeProvider` 默认值与持久化、`data-view-mode` 在 `.app-shell` 与 `documentElement` 的位置 |
| IP-10 | 3.2 | 跨阶段契约 D-15（本阶段无独立 Requirement，供 S04、S07 使用） | `shared/page-shells/PageFrame.tsx`、`shared/page-shells/index.ts` | `PageRegionKindV1` 增加 `comparison` 与 `inspector` | 既有 12 种区域种类、七态、`data-region-kind`/`data-region-variant` |
| IP-11 | 4.1 | 全部 Requirement 的单元与组件断言 | `apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/design-system.test.tsx`、`apps/web/test/view-mode.test.tsx` | 导航条目集合与计数断言改为按 `WEB_NAV_ENTRIES_V1` 的可用与模式过滤结果计算；`data-search-shortcut` 计数同步；简洁模式令牌桩与停靠默认断言按新语义修订 | 断言对象仍为稳定可观察行为，不断言完整文案或字段顺序 |
| IP-13 | 1.4 | 范围条（范围条常驻并写回 URL、页面动作经统一入口写入范围） | `api/context.ts`、`api/engineering.ts`、`app/App.tsx`、`main.tsx` | `EngineeringSelector` 增加 `spatialScopeRef` 与 `processNodeId`；`selectorFromSearch` 只解析 `scopeRef=<entityId>@<versionId>` 与 `processNode=<processNodeId>`；`projectPathWithSelector` 与 `searchWithSelector` 只写这两个参数并原样保留目标路径上既有的 `scope`／`scopeVersion`；`engineeringContextValueFrom` 把上下文范围并入选择器，使页面内跳转携带范围；`main.tsx` 初始上下文从 URL 恢复三元组；`App.tsx` 的 `contextChange` 在范围变化时以 replace 写回 URL，并扩展 URL→上下文同步 effect 覆盖范围参数 | 既有 `project`／`revision`／`assessmentSources` 语义、别名与路由匹配、`AssessmentSourcePicker` 基于当前 search 重建参数的方式、页面自有的 `scope`／`scopeVersion` 成套参数 |
| IP-14 | 1.5 | 范围条（页面动作经统一入口写入范围） | 新增 `app/ScopeActionProvider.tsx`、`app/App.tsx` | 新增 `ScopeActionProvider` 与 `useScopeAction()`，在路由内容外层包裹；hook 只把既有 `WebContextActionV1` 转发到 `contextChange`，并复用 IP-13 的 URL 写回 | `WebContextActionV1` 动作集合、`reduceWebContext` 语义、页面内新增范围选择器 |
| IP-12 | 4.2 | 全部 Requirement 的浏览器断言 | `apps/web/test/browser/ui-restoration.spec.ts`、`apps/web/test/browser/search-dock.spec.ts`、`apps/web/test/browser/view-mode.spec.ts`、`apps/web/test/browser/read-only.spec.ts` | 导航条目与分组断言、简洁模式 `body` 字号 16px→14px、简洁停靠 `data-panel` 由 `closed` 改为获权页签、范围条与窄宽折叠断言新增；`read-only.spec.ts` 的导航宽度 152/48、停靠 22rem 与零跨 origin 断言保持不变 | 不请求原型目录或外部 CDN、不引入 Mock 后端、不断言完整文案 |

## 4. 调用与副作用顺序

- 范围切换：用户选择 → `ScopeRibbon` 调用 `onContextAction` → `reduceWebContext` 原子替换并递增 `revision` → `AppShell` 以新 `context` 重新渲染当前 pathname → 页面 contribution 重新读取；写命令不参与，失败时保持旧上下文与原页面状态。
- 模式切换：`ModeSwitch` → `setMode` → `ViewModeProvider` 更新并写账号级偏好 → `data-view-mode` 同步到 `.app-shell` 与 `documentElement` → 令牌与停靠默认重算；不触发任何业务读或写。
- 停靠默认：模式或能力变化 → 重新计算首个获权页签 → `RightDock` 切换页签；被收起或隐藏的页签停止刷新。
- 窄宽折叠：`matchMedia` 变化 → 更新自动值 → 渲染态重算；不改变路由、上下文与页面内容。
- 命令面板：打开 → 焦点约束 → 跳转分组按条目可用性与模式过滤 → 选择后 `Link` 跳转并关闭面板；不构造写命令、不调用确认原语。
- 失败与迟到：范围或模式变化后的迟到响应由 `createRequestRevisionGuard` 丢弃；面板错误保持视图、URL 与重试。

## 5. Schema、状态与持久化落实

- 不新增或修改任何领域 Schema、数据库表、迁移或服务端契约。
- 界面状态：`WebContextV1` 结构与 `revision` 语义不变；范围条不新增状态容器。
- 持久化：仅 `ViewModeProvider` 既有账号级 `localStorage` 键 `riskflow:view-mode:v1:<accountId>` 继续使用；导航折叠的手动选择与自动折叠值不持久化。
- 权限：客户端只呈现 `navigationPermission` 三态，所有读取与写入仍由服务端授权。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 分组导航 / 分组导航条目与已交付承载一致、助手对话与系统管理的入口资格 | IP-01、IP-11 | `apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx` | 能力集合与未认证两种会话 | 条目集合等于条目表按模式与可用性过滤的结果；denied 仍为禁用形态 | `pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx` |
| 分组导航 / 未交付承载不渲染入口、未登记路径安全失败、既有旧地址继续解析、会话门禁与根地址语义不变 | IP-02、IP-11 | `apps/web/test/business-routes.test.ts` | 现有注册表 | `/scope` 为 not-found；既有 15 条别名与特判分支结果不变 | `pnpm test apps/web/test/business-routes.test.ts` |
| 范围条 / 4 个场景 | IP-03、IP-11 | `apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx` | 上下文切换与无工程两种状态 | 范围条常驻且三项选择写回上下文；`revision` 递增；无工程时不发起查询 | `pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx` |
| UI-R1 / UI-S01、UI-S02；SV-R2 / SV-S03 | IP-04、IP-05、IP-11 | `apps/web/test/design-system.test.tsx`、`apps/web/test/view-mode.test.tsx` | 令牌读取桩 | 简洁模式字号 14px、控件 32px、行高 36px、顶栏 44px；完整模式刻度不变 | `pnpm test apps/web/test/design-system.test.tsx apps/web/test/view-mode.test.tsx` |
| SV-R3 / SV-S04、SV-S06 | IP-06、IP-11 | `apps/web/test/ssr-shells.test.tsx`、`apps/web/test/view-mode.test.tsx` | 能力集合含/不含 `agent-task.read` | 简洁模式默认选中获权页签；无助手权时不渲染助手页签 | `pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx` |
| 窄宽自动折叠 / 3 个场景 | IP-07、IP-11 | `apps/web/test/ssr-shells.test.tsx` | 无 `window` 的 SSR 渲染 | 自动折叠不改变路由与上下文；SSR 保持手动默认值 | `pnpm test apps/web/test/ssr-shells.test.tsx` |
| SH9-R1 / SH9-S03、SH9-S06 | IP-08、IP-11 | `apps/web/test/ssr-shells.test.tsx` | 面板打开与空态 | 跳转分组常驻且与导航条目集合一致；不发起写命令 | `pnpm test apps/web/test/ssr-shells.test.tsx` |
| 跨阶段契约 D-15 | IP-10 | `apps/web/test/ssr-shells.test.tsx` | 多区域页面 | 新区域种类可声明且 `data-region-kind` 正确 | `pnpm typecheck && pnpm test apps/web/test/ssr-shells.test.tsx` |
| 全部 Requirement 的浏览器断言 | IP-12 | `apps/web/test/browser/*.spec.ts` | 真实 PostgreSQL、正式构建、HTTPS 会话 | 导航分组、简洁密度、停靠默认、范围条与窄宽折叠；零跨 origin 请求 | `pnpm test:browser`（需实机宿主；不可用时保持未完成并由 S08 承接） |
| 范围条 / 范围条常驻并写回 URL、页面动作经统一入口写入范围 | IP-13、IP-14、IP-11 | `apps/web/test/routing-context-actions.test.ts`、`apps/web/test/business-routes.test.ts` | 现有注册表与上下文 | 切换单元或工序后 URL 含 `scopeRef`／`processNode` 且与上下文一致；刷新或深链恢复三元组；非法或不成套的值按未选择处理；既有 `scope`／`scopeVersion` 原样保留且不被当作范围；页面内跳转链接携带上下文范围；`useScopeAction` 派发后 `revision` 递增且 URL 同步 | `pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/business-routes.test.ts` |
| 结构与静态检查 | IP-01～IP-14 | 全仓 | 无 | 类型、lint、格式与规格结构 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：`apps/web/src/shell/ScopeRibbon.tsx`、`apps/web/src/shell/NavGroups.tsx`、`apps/web/src/components/ModeSwitch.tsx`、`apps/web/src/app/ScopeActionProvider.tsx`（如需独立样式可新增 `apps/web/src/shell/ScopeRibbon.css`）。

修改：`apps/web/src/shell/navigation.ts`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/api/context.ts`、`apps/web/src/api/engineering.ts`、`apps/web/src/app/App.tsx`、`apps/web/src/main.tsx`、`apps/web/src/shell/AppShell.css`、`apps/web/src/shell/SearchPanel.tsx`、`apps/web/src/theme/tokens.css`、`apps/web/src/theme/simple.css`、`apps/web/src/components/icons.tsx`、`apps/web/src/shared/page-shells/PageFrame.tsx`、`apps/web/src/shared/page-shells/index.ts`，以及第 3 节 IP-11、IP-12 列出的九个测试文件。

受保护（不得修改）：`apps/web/src/pages/*` 业务实现、`apps/web/src/app/routes.ts` 的匹配与别名逻辑、`apps/web/src/app/state.ts` 的上下文结构与动作集合、`apps/web/src/api/context.ts` 中既有 `project`／`revision`／`assessmentSources` 的解析语义、`apps/web/src/app/viewMode.tsx` 的默认值与持久化、`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/*`（由归档同步处理）。

升级条件：

- 需要改变既有权限呈现、确认原语、路由匹配或别名语义。
- 需要新增读面、写命令或服务端能力。
- 需要修改 `pages/*` 业务实现或新增依赖。
- 需要改变 D-01～D-19 或「跨阶段公共契约」中的字段语义。
- 浏览器验收宿主不可用且影响结论（保持未完成，不以静态通过替代）。
