# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph shell["shell/AppShell.tsx（区域顺序）"]
        H["顶栏：工程 / 搜索与命令面板 / ModeSwitch / 停靠开关 / 用户菜单"]
        R["ScopeRibbon：工程 / 评估单元 / 本次工序 + 既有上下文状态"]
        N["NavGroups：条目位 × 模式 × 可用性 × 资格"]
        M["main#main-content（页面 contribution 不变）"]
        D["RightDock：待办 / 助手工作"]
        H --> R --> M
        N --> M
        D --> M
    end
    subgraph facts["事实源（不新增）"]
        E["WEB_NAV_ENTRIES_V1（shell/navigation.ts）"]
        C["WebContextV1 + reduceWebContext（app/state.ts）"]
        REG["WEB_ROUTE_REGISTRY_V1 + applyWebPathAliasV1（app/routes.ts）"]
        CAP["capabilities / sessionAuthenticated"]
        TOK["theme/tokens.css + theme/simple.css"]
        VM["ViewModeProvider（app/viewMode.tsx）"]
    end
    E --> N
    E --> SP["SearchPanel 跳转分组"]
    CAP --> N
    CAP --> D
    CAP --> SP
    C --> R
    REG --> N
    REG --> SP
    VM --> H
    TOK --> shell
```

范围切换的调用与副作用顺序：

```mermaid
sequenceDiagram
    participant U as 用户
    participant R as ScopeRibbon
    participant S as AppShell
    participant C as reduceWebContext
    participant P as 当前页面 contribution
    U->>R: 选择评估单元或本次工序
    R->>S: dispatch(WebContextActionV1)
    S->>C: 原子替换并递增 revision
    C-->>S: 新 WebContextV1（pathname 不变）
    S->>P: 以新 context 重新读取
    P-->>S: 新结果或七态之一
    Note over S,P: 迟到响应由 createRequestRevisionGuard 丢弃；范围条不产生写命令
```

## 方案与接口

复用既有能力，不新增状态容器、框架或组件库：

- 上下文：`WebContextV1`、`WebContextActionV1`、`reduceWebContext`、`createRequestRevisionGuard` 全部沿用；范围条只是把既有 `ContextSelectors` 的三项选择提升为常驻条。
- 路由：`createWebRouteRegistry`、`applyWebPathAliasV1`、`resolveWebRoute` 不改；本变更不新增路径与别名，只固定契约表。
- 导航：`navigationPermission` 三态与 `NavigationItem` 的既有资格呈现（denied 渲染为禁用条目并说明所需能力、unknown 保持可进入）不改；只把条目表从 7 项扩展为 11 个条目位并按模式分组。
- 停靠：`dockContributionsV1` 与 `DOCK_CONTRIBUTIONS_V1` 不改；只改默认页签选择。
- 模式：`ViewModeProvider` 的默认值与账号级持久化不改；只把切换按钮组抽成可复用组件。
- 密度：`tokens.css` 的 `:root[data-view-mode="simple"]` 块改新刻度；`simple.css` 从整体字号放大改为令牌驱动加必要布局规则。
- 命令面板：`SearchPanel` 已有导航快捷入口（当前仅在空态渲染且不过滤），本变更把它改为常驻「跳转」分组并按条目可用性与模式过滤。

删除与合并：`simple.css` 中约 80 个元信息类、40 个正文类与 26 个按钮类的字号覆盖删除（改由令牌驱动）；`AppShell` 内联的三项上下文选择器迁移到 `ScopeRibbon`（`AssessmentSourcePicker` 留在原工程菜单，避免影响评估页选择语义）。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 导航条目使用独立类型 `WebNavEntryIdV1`（11 值）与 `WebNavEntryV1`，由 `WEB_NAV_ENTRIES_V1` 承载；`WebNavigationIdV1`（7 值）保留给路由 `section`；`navigationForRoute` 改为按条目 `routeId` 查找 | 条目位与路由分区语义不同，混用会让 `section` 被迫扩展；备选是扩展 `WebNavigationIdV1`，会让所有 `section` 消费方被迫处理新值 | `shell/navigation.ts`、`shell/AppShell.tsx`、`shell/SearchPanel.tsx`、相关测试 |
| D-02 | 条目带 `available: boolean` 表示规范承载是否已交付；未 available 的条目不渲染、不注册路径、不进命令面板；本变更中仅「单元与工序」为 `false` | 满足「缺口不渲染入口、不留占位」；备选是注册路径显示安全不可用态，会在界面上制造未交付能力的入口 | 导航、命令面板、路由注册（S02 置真） |
| D-03 | 入口资格沿既有三态呈现：`denied` 渲染为禁用条目并说明所需能力，`unknown` 保持可进入；不新增权限交集，也不在客户端判定业务无权 | 会话自省不返回能力清单，客户端判定不可靠（既有 C37 D-17 注释）；隐藏 denied 条目会改变既有可访问性承诺 | `NavigationItem`、命令面板、测试 |
| D-04 | 条目带 `modes: readonly ViewMode[]`；简洁 8 个条目位、完整追加 3 个治理条目位；分组渲染放在新 `shell/NavGroups.tsx`，保留 `data-navigation` 与 `data-navigation-state` | 分组是信息架构重排，不是权限变化；保留 data 属性可让既有断言按条目集合修订而非重写 | 导航渲染、测试 |
| D-05 | 路由与别名契约表按本文件「导航条目与路由契约」定死；本变更不新增路径、不改 `WEB_LEGACY_PATH_ALIASES_V1` 与 `applyWebPathAliasV1`；`/scope` 及其旧地址别名由 S02 注册 | 避免在无承载时注册路径；别名机制已有段边界与目标命中校验，无需改动 | 路由、别名、后续阶段 |
| D-06 | 新增 `shell/ScopeRibbon.tsx`，常驻于顶栏下方；props 复用 `WebProjectOptionV1`、`WebSpatialScopeOptionV1`、`WebProcessNodeOptionV1`、`context` 与 `onContextAction`；`AssessmentSourcePicker` 与 `details.app-context-details` 保持原位 | 范围条只承载范围三元组，不改变评估来源选择语义；避免影响评估页现有选择与 URL 参数 | 壳层、页面不变 |
| D-07 | 范围条只呈现三项选择与既有上下文状态，不新增任何读面；不呈现识别条件就绪检查、覆盖状态等未实现能力 | 就绪与覆盖依赖 B2；呈现未实现能力会制造假状态 | 范围条、后续阶段 |
| D-08 | 简洁模式令牌改为字号行高 12/18、13/20、14/22、16/24、20/28、24/32，`--control-height: 32px`、`--row-height: 36px`、`--topbar-height: 44px`；`--text-kpi` 与图表字号沿用基础值；基础 `:root` 不变 | 采用原型密度并保留完整模式刻度；备选是整体等比缩小，会破坏既有完整模式可读性 | `theme/tokens.css`、全部简洁模式页面 |
| D-09 | `simple.css` 删除整体字号放大覆盖，保留令牌驱动与必要布局规则（顶栏折行、导航行高、表格行高、页面内边距、窄并列改单列、图表宽度约束、用户菜单约束）；不隐藏任何业务内容 | 简洁模式应按信息分层而非放大；隐藏内容属于各业务阶段职责 | `theme/simple.css` |
| D-10 | 简洁模式默认展开停靠区并选中获权页签（优先助手，无助手权时选待办，两类都拒权时保持收起）；移除 `AppShell` 中「simple 强制关闭停靠」 | 与 SV-R3 新语义一致；保留两类入口权独立判断 | 壳层、停靠、测试 |
| D-11 | 新增令牌 `--bp-nav-collapse: 1180px`；`AppShell` 以 `window.matchMedia("(max-width: 1180px)")` 驱动自动折叠，渲染态为「用户手动选择 ?? 自动值」，不持久化；`Ctrl+\` 仍切换手动选择 | 纯 CSS 媒体查询无法保留用户手动选择；1180px 来自原型阈值 | 壳层、样式、测试 |
| D-12 | 命令面板「跳转」分组常驻渲染（不再只在空态），数据来自 `WEB_NAV_ENTRIES_V1` 按 `available` 与 `modes` 过滤；保留 `data-search-shortcut`（值为条目 id）、`data-search-state`、类型筛选、20 条分页与游标语义；动作只读 | 复用既有面板与焦点约束；避免新增第二套面板 | `shell/SearchPanel.tsx`、测试 |
| D-13 | 视图模式切换按钮组抽为 `components/ModeSwitch.tsx`（props：`mode`、`onChange`）；`data-view-mode` 仍在 `.app-shell` 与 `document.documentElement` 上 | 供后续阶段在页面内复用同一开关；不改默认值与持久化 | 壳层、后续阶段 |
| D-14 | 跨阶段共享组件契约按本文件「共享组件契约」定死；后续阶段只能新增字段，不得重命名或删除既有字段，需要改变时按 drift 升级 | 施工图要引用稳定符号；契约变更会连带后续阶段重规划 | S02–S08 |
| D-15 | `PageRegionKindV1` 新增 `comparison` 与 `inspector` 两种区域种类；侧滑抽屉作为页面级 overlay，不新增区域种类 | S04 新旧并列与 S07 同屏检查器需要可声明的区域种类 | `shared/page-shells/PageFrame.tsx` |
| D-16 | 文件所有权：S01 拥有 `shell/*`、`shell/navigation.ts`、`theme/*`、`components/{ModeSwitch,icons}.tsx`、`shared/page-shells/PageFrame.tsx` 的区域种类扩展与相关测试；不修改 `pages/*` 业务实现、`apps/api`、`apps/worker`、`packages/*` | 各阶段共享壳层与路由文件，串行实施避免冲突 | 本变更 |
| D-17 | 升级条件：需要改变既有权限呈现、确认原语、路由匹配或别名语义；需要新增读面或写命令；需要改动 `pages/*` 业务实现；需要新增依赖；浏览器验收宿主不可用且影响结论 | 超出已批准范围，必须回到讨论而不是自行补设计 | 本变更 |
| D-18 | 范围三元组写回 URL：`scopeRef=<entityId>@<versionId>`（评估单元精确引用）与 `processNode=<processNodeId>`（本次工序）由 `api/context.ts` 集中解析与拼装；`selectorFromSearch` 只认这两个参数，`projectPathWithSelector` 与 `searchWithSelector` 只写这两个参数并原样保留目标路径上既有的 `scope`／`scopeVersion`；`main.tsx` 初始上下文与 `App.tsx` 的 `contextChange` 双向同步；URL 未表达范围时上下文范围保持不变；非法或不成套的值按未选择处理，由各读面按自身权限判定 | 已批准计划要求范围条选择写回 URL，而既有机制只表达工程（C37 D-17）；不写回会让刷新与深链退回工程级范围，也会让页面内跳转丢失范围。参数名不复用既有 `scope`／`scopeVersion`：那是被评估启动选择与空间精确修订深链独占的成套参数，复用会删改别人的参数并把深链读成错误态。备选是放宽规格，会与已批准计划的上下文所有权条款冲突 | `api/context.ts`、`api/engineering.ts`、`app/App.tsx`、`main.tsx`、全部内部跳转 |
| D-19 | 页面级上下文动作入口由本变更实现：新增 `app/ScopeActionProvider.tsx`（`ScopeActionProvider`、`useScopeAction`），在 `App.tsx` 的路由内容处包裹；只转发既有 `WebContextActionV1` 并走同一 URL 写回，不新增动作类型、不新建状态容器 | 页面需要发起既有上下文写入，而既有写入口只在壳层；把派发器塞进只读 `EngineeringContextValue` 会破坏该模块职责。后续阶段只消费，不重复实现 | `app/ScopeActionProvider.tsx`、`app/App.tsx`、S02 及后续阶段 |

## 跨阶段公共契约

### 导航条目与路由契约

| 条目位 id | 标签 | routeId | path | access | modes | S01 available |
| --- | --- | --- | --- | --- | --- | --- |
| `workbench` | 工作台 | `overview.root` | `/overview` | project-capability `projection.query` | simple, full | 是 |
| `preparation` | 工程准备 | `projects.root` | `/projects` | project-capability `engineering-data.read` | simple, full | 是 |
| `scope` | 单元与工序 | `scope.root` | `/scope` | project-capability `engineering-data.read` | simple, full | **否**（S02 注册路径并置真） |
| `identification` | 风险识别 | `identification.root` | `/identification` | project-capability `risk-identification.read` | simple, full | 是 |
| `assessment` | 风险评估 | `assessment.root` | `/assessment` | project-capability `risk-assessment.read` | simple, full | 是 |
| `response` | 处置与反馈 | `warnings.root` | `/warnings` | project-capability `warning-response.read` | simple, full | 是 |
| `library` | 资料库 | `materials.root` | `/materials` | authenticated-session | simple, full | 是 |
| `assistant` | 助手对话 | `business.agent` | `/agent` | project-capability `agent-task.read` | simple, full | 是 |
| `governance-mechanism` | 机理与规则治理 | `knowledge.root` | `/knowledge` | project-capability `knowledge-modeling.read` | full | 是 |
| `governance-members` | 成员与授权 | `projects.members` | `/projects/members` | project-capability `engineering-data.read` | full | 是 |
| `governance-audit` | 审计与追溯 | `business.review.audit.audit` | `/review-audit/audit` | project-capability `review-audit.read` | full | 是 |

- 条目顺序即上表顺序；简洁模式渲染前 8 个条目位中 `available` 为真者，完整模式追加后 3 个。
- 既有永久别名全部保留且不扩大旧模板集合：`/project`→`/projects`（五条已知模板）、`/assessment/quality-evaluation`→`/assessment/quality`、`/review-audit/runs` 与 `/review/runs`→`/overview?tab=runs`、`/assessment/start`→`/assessment?mode=start`、`/assessment/reassessments`→`/assessment/records`、`/review-audit` 与 `/review`→`/overview?tab=todo`、旧识别复核与旧通用任务模板→`/review-audit/tasks/:taskId`、`/review/*` 其余子路径→`/review-audit/*`、`/`→`/overview`。
- S02 注册 `/scope` 时必须同时登记 `/projects/spatial-scopes`→`/scope` 的永久别名，并保持 `projects.spatial-scopes` 旧地址可达。
- S02 同时登记工程上下文承载 `projects.context` → `/projects/context`（非导航条目位，属工程准备二级入口）；本变更不注册该路径。
- 条目 `routeId` 必须满足既有 `knownRouteId` 校验（`^[a-z0-9]+(?:[.-][a-z0-9]+)+$`，不含 `..` 与 `--`）。

### 上下文写入规则

- 范围条是唯一的常驻范围入口与唯一选择器；后续阶段不得在页面内新增工程、评估单元、本次工序的选择器，只能读取 `WebContextV1`。
- 页面如需发起范围写入（例如「设为当前范围」），必须经 `useScopeAction()`（D-19）；不得自建派发通道，也不得新增选择器。
- 范围三元组的选择结果写回 URL（D-18）：工程、评估单元精确引用与本次工序都可由 URL 恢复；范围参数名为 `scopeRef`／`processNode`，既有 `scope`／`scopeVersion` 属于页面自己的成套深链参数，本变更的范围读写不得占用或删改它们。
- 内部跳转必须经 `projectPathWithSelector` 携带范围：选择器由 `engineeringContextValueFrom` 从上下文范围并入，页面内链接与壳层跳转带同一份范围。
- 切换范围必须经既有 `WebContextActionV1` 原子替换并递增 `revision`，当前 pathname 不变；页面必须按 `createRequestRevisionGuard` 丢弃迟到响应。
- 范围条不产生写命令；后续阶段需要写操作时仍在所属页面经统一确认原语提交。

### 模式语义与密度令牌

- 模式只改变信息分层与密度，不重建页面、不改变工程、URL、精确引用、筛选、分页、未提交输入、任务与权限。
- 简洁模式令牌由 D-08 固定；后续阶段不得再调整简洁刻度，需要新增令牌时开新 change。
- 简洁模式隐藏运行编号、快照标识、规则权重版本、工具明细与审计入口时，必须用既有 `TechnicalDetails` 与 `ViewDisclosure` 保留可展开或可复制入口，不得直接删除事实。

### 共享组件契约

| 组件 | 实现阶段 | 必备 props（字段语义固定） | 数据来源 | 禁止 |
| --- | --- | --- | --- | --- |
| `ScopeRibbon` | S01 | `context`、`projects`、`spatialScopes`、`processNodes`、`onContextAction`、`status` | AppShell 既有选项与 `WebContextV1` | 新增读面、推断就绪或覆盖状态、产生写命令 |
| `ModeSwitch` | S01 | `mode`、`onChange` | `useViewMode()` | 改默认值或持久化位置、丢状态 |
| `NavGroups` | S01 | `entries`、`mode`、`permissions`、`activeRouteId`、`registry`、`onNavigate` | `WEB_NAV_ENTRIES_V1`、`navigationPermission` | 自行推断权限、隐藏 denied 条目 |
| `RiskCard` | S03 | `subject`（kind/entityId/versionId）、`title`、`summary`、`level`、`state`、`actions`、`onOpenDetail` | 既有风险记录目录与详情读面 | 客户端聚合、重算等级、暴露内部 ID 作为主标题 |
| `RiskDetailDrawer` | S03 | `open`、`subject`、`onClose`、`returnFocus` | 既有风险记录详情与追溯读面 | 新增写命令、绕过统一确认原语、关闭后丢失原范围 |
| `ExcerptDrawer` | S03 | `open`、`target`（`EvidenceTarget`）、`onClose` | 复用 `EvidenceDrawer` 的定位与脱敏两态 | 呈现段正文原文、绕过脱敏、绕取原文 |
| `HistoryBatchList` | S03 实现，S04 复用并只追加可选字段 | `items`（batchRef/kind/startedAt/state）、`activeRef`、`onSelect`、`state` | 既有识别运行与评估记录目录读面 | 客户端聚合、跨页拼接、重算、出现第二份同名组件 |
| `ObservationCompare` | S04 | `previous`、`latest`、`state` | 既有评估记录与预警读面的冻结版本 | 重算 P/C、混用矩阵或规则版本 |
| `MissingItemsNotice` | S04 | `kinds`、`state` | `readAssessmentEntryContext.preparationMissingKinds` | 伪造缺项、要求输入内部 ID |
| `ResultTabs` | 本轮不实现（无真实消费点；需要时另开 change） | `tabs`（key/label/content）、`activeKey`、`onChange` | 所属页面既有读面 | 改变分页所有权、隐藏失败来源 |
| `InspectorPanel` | S07 | `subject`、`chain`、`state` | 既有 trace-chain 读面 | 复制第二套追溯事实、跨权限拼接 |
| `AssistantSession` | S06 | `taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state` | 既有 Agent 任务目录与详情读面 | 确认前执行、采集思维链、暴露原模型响应 |
| `ScopeActionProvider` / `useScopeAction` | S01 | Provider 包裹路由内容；hook 返回 `(action: WebContextActionV1) => void` | `App.tsx` 既有 `contextChange` 与 D-18 的 URL 写回 | 新增动作类型、新建状态容器、在页面内新增范围选择器 |

后续阶段可以新增字段，但不得重命名或删除上表字段；需要改变字段语义时按 D-17 升级。

## 文件变化

新增：

- `apps/web/src/shell/ScopeRibbon.tsx`：常驻范围条。
- `apps/web/src/shell/NavGroups.tsx`：分组导航渲染。
- `apps/web/src/components/ModeSwitch.tsx`：视图模式开关。
- `apps/web/src/shell/ScopeRibbon.css`（如需独立样式；否则并入 `AppShell.css`）。

修改：

- `apps/web/src/shell/navigation.ts`：条目类型与 `WEB_NAV_ENTRIES_V1`、`navigationForRoute`。
- `apps/web/src/shell/AppShell.tsx`：区域顺序、范围条挂载、分组导航、停靠默认、窄宽折叠、命令面板入口文案、`g`+数字与帮助文案。
- `apps/web/src/shell/AppShell.css`：范围条区域与窄宽折叠样式。
- `apps/web/src/shell/SearchPanel.tsx`：常驻跳转分组与过滤。
- `apps/web/src/shell/dock/RightDock.tsx`：仅在需要暴露首个获权页签选择时调整（默认页签选择可由 AppShell 传入）。
- `apps/web/src/theme/tokens.css`、`apps/web/src/theme/simple.css`：简洁密度与 `--bp-nav-collapse`。
- `apps/web/src/components/icons.tsx`：新增 `scope`、`members`、`audit` 图标。
- `apps/web/src/shared/page-shells/PageFrame.tsx`：新增 `comparison`、`inspector` 区域种类。
- 测试：`apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/design-system.test.tsx`、`apps/web/test/view-mode.test.tsx`、`apps/web/test/browser/ui-restoration.spec.ts`、`apps/web/test/browser/search-dock.spec.ts`、`apps/web/test/browser/view-mode.spec.ts`、`apps/web/test/browser/read-only.spec.ts`。

不修改：`apps/web/src/pages/*` 业务实现、`apps/api`、`apps/worker`、`packages/*`、既有别名登记表与路由匹配器。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：`pnpm test apps/web/test`（重点 `routing-context-actions`、`ssr-shells`、`business-routes`、`design-system`、`view-mode`）。
- 规格结构：`pnpm openspec:validate`。
- 浏览器规格修订：`pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本变更只修订断言，实机运行由 S08 承接，宿主不可用时保持未完成。
- 风险一：简洁模式控件从 44px 降到 32px 的可达性。缓解：SV-R2 保留三种桌面尺寸与 200% 缩放的可达要求，S08 实机验收。
- 风险二：条目表扩展后既有计数断言（`data-navigation`、`data-search-shortcut`、`g`+数字）全部失效。缓解：断言改为按 `WEB_NAV_ENTRIES_V1` 的可用与模式过滤结果计算，不写死数字。
- 风险三：范围条迁移选择器可能影响评估页的评估来源选择。缓解：`AssessmentSourcePicker` 与 `details.app-context-details` 保持原位，评估页选择语义与 URL 参数不变。
- 风险四：窄宽自动折叠在 SSR 与无 `window` 环境下的默认值。缓解：自动折叠只在客户端 `matchMedia` 可用时生效，SSR 保持手动选择默认值。
- 风险五：本变更的公共契约变更会连带 S02–S08 重规划，属已知代价。

## 待办边界

- `/scope` 路径注册与 `/projects/spatial-scopes` 别名由 S02 承接；本变更只固定契约表与 `available: false`。
- 治理九页的二级入口归组与同屏检查器由 S07 承接；本变更只固定三个治理条目位及其根地址。
- 助手会话的确认卡与返回原位置由 S06 承接；本变更只固定 `assistant` 条目位与停靠默认页签。
- 简洁模式各业务页的信息分层记录由 S02–S07 按阶段承接。
