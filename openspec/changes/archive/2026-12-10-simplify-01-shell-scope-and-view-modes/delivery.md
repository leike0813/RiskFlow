# 实际交付与交接

## 当前状态与成果

S01（`simplify-01-shell-scope-and-view-modes`）的代码实现与测试修订已完成，tasks 中 4.2 因实机宿主不可用保持未勾选，其余全部勾选。

本变更只改造呈现层与界面上下文编排：未新增读面、写命令、依赖或领域 Schema，识别与评估算法、专利步骤、权限与确认原语均未改动。

按 IP-ID 交付的成果：

| IP-ID | 成果入口 | 实际行为 |
| --- | --- | --- |
| IP-01 | `apps/web/src/shell/navigation.ts`、新增 `apps/web/src/shell/NavGroups.tsx` | 导航条目位独立成表（`WebNavEntryIdV1` 11 值、`WebNavEntryV1`、`WEB_NAV_ENTRIES_V1`），`navigationForRoute` 按条目 `routeId` 查找；分组导航按模式与承载交付状态渲染，保留 `data-navigation`／`data-navigation-state` 与无权条目的禁用呈现与所需能力说明 |
| IP-02 | `shell/navigation.ts` | 「单元与工序」条目 `available: false`：不渲染入口、不注册路径、不进命令面板；`/scope` 直接打开得到统一未找到；既有别名表与匹配器未改 |
| IP-03 | 新增 `apps/web/src/shell/ScopeRibbon.tsx`、`shell/AppShell.tsx`、`shell/AppShell.css` | 常驻范围条位于顶栏下方（`data-scope-ribbon="true"`），承载工程／评估单元／本次工序三项选择与既有上下文状态；`AssessmentSourcePicker` 留在原工程菜单，`details.app-context-details` 保持原位 |
| IP-04 | `theme/tokens.css` | 简洁模式刻度改为 12/18、13/20、14/22、16/24、20/28、24/32；`--control-height: 32px`、`--row-height: 36px`、`--topbar-height: 44px`；KPI 与图表字号沿用基础值；新增 `--bp-nav-collapse: 1180px` |
| IP-05 | `theme/simple.css` | 删除元信息类、正文类与按钮类的字号覆盖及重复 `min-height`；保留顶栏折行、导航行高、表格行高、页面内边距、弹窗与图表约束、窄并列改单列、KPI 网格与用户菜单约束；不隐藏任何业务内容 |
| IP-06 | `shell/AppShell.tsx` | 移除简洁模式强制关闭停靠；简洁模式默认展开并选中首个获权页签（优先助手，无助手权选待办，两类都拒权时收起）；完整视图沿用既有待办默认 |
| IP-07 | `shell/AppShell.tsx`、`theme/tokens.css` | 以 `window.matchMedia("(max-width: 1180px)")` 驱动自动折叠；渲染态为「用户手动选择 ?? 自动值」，不持久化；SSR 与无 `window` 时保持手动默认值 |
| IP-08 | `shell/SearchPanel.tsx` | 导航快捷入口改为常驻「跳转」分组，数据来自条目表按 `available` 与当前模式过滤；`data-search-shortcut` 值为条目 id；动作只跳转，不产生写命令 |
| IP-09 | 新增 `apps/web/src/components/ModeSwitch.tsx`、`components/icons.tsx` | 视图模式开关抽为可复用组件（props `mode`／`onChange`），`data-view-mode` 位置不变；`IconName` 增加 `scope`／`members`／`audit` |
| IP-10 | `shared/page-shells/PageFrame.tsx` | `PageRegionKindV1` 增加 `comparison` 与 `inspector`，`data-region-kind` 随之正确 |
| IP-13 | `api/context.ts`、`api/engineering.ts`、`app/App.tsx`、`main.tsx` | 范围三元组写回 URL：`scopeRef=<entityId>@<versionId>` 与 `processNode=<processNodeId>` 由 `api/context.ts` 集中解析与拼装，只写自己的参数并原样保留既有的 `scope`／`scopeVersion`；`engineeringContextValueFrom` 把上下文范围并入选择器，页面内跳转据此携带范围；`main.tsx` 初始上下文与 `App.tsx` 的 `contextChange`／URL→上下文同步双向同步；非法或不成套的值按未选择处理 |
| IP-14 | 新增 `apps/web/src/app/ScopeActionProvider.tsx`、`app/App.tsx` | `ScopeActionProvider`／`useScopeAction` 在路由内容外层包裹；只转发既有 `WebContextActionV1` 并复用同一 URL 写回；页面内未新增范围选择器 |
| IP-11 | 五个单元与组件测试文件 | 导航计数、条目集合、令牌桩与停靠默认断言改为按条目表与令牌计算，不写死数量 |
| IP-12 | 四个浏览器规格文件 | 导航分组、简洁密度（正文 16px→14px）、停靠默认获权页签、范围条常驻与窄宽折叠断言已修订；`read-only.spec.ts` 的导航宽度 152/48、停靠 22rem 与零跨 origin 断言保持不变 |

与 proposal 完成判据的对应结论：

- 「范围条在全部已交付业务页常驻可见，选择写回 URL」：范围条在壳层常驻，选择经既有 `WebContextActionV1` 原子替换上下文并递增修订号，当前 pathname 不变（组件级与单元级证据见下）。
- 「两种模式可在任意已交付业务页切换」：`ModeSwitch` 只切换信息分层与密度，`ViewModeProvider` 的默认值与账号级持久化未改。
- 「导航按分组呈现，条目集合等于「已交付承载 × 当前入口资格」」：条目表按 `available` 与 `modes` 过滤，入口资格沿既有三态。
- 「既有全部旧地址与已知别名继续解析」：别名表与匹配器未改，既有 15 条别名的解析结果不变。
- 「现有壳层、设计系统、搜索停靠与总览的行为测试按本变更规格同步修订并通过」：`pnpm test apps/web/test` 259 项全绿；总览页本身的信息分层不在本轮范围（见「未完成事项」）。
- 「后续阶段可直接引用本变更 design 中的公共契约与 D-ID」：实现未改写任何契约字段语义。

## 验收结论

PASS 表示本轮可在本机取得的证据全部通过；BLOCKED 表示宿主不可用或按已批准范围由后续阶段承接，未以静态通过替代。

**platform/web-shell-interaction-primitives**

- Requirement「Web shell 必须按承载就绪启用分组导航」（SH-S01、SH-S02、七项导航与路由一一对应、SH9-S01、SH9-S02、分组导航条目与已交付承载一致、未交付承载不渲染入口、助手对话与系统管理的入口资格、会话门禁与根地址语义不变、既有旧地址继续解析）：**PASS**（单元与组件级）。条目集合由 `WEB_NAV_ENTRIES_V1` 按 `available`×`modes` 过滤得出；未交付条目位不注册路径也不进命令面板；别名表与 `applyWebPathAliasV1` 未改，既有别名解析结果不变。实机浏览器复核 **BLOCKED**（见「未完成事项」）。
- Requirement「UI-SH1 外壳必须使用批准的图标导航和中央搜索」（UI-SH-S01）：**PASS**（结构级）。152px/48px 导航、340px 搜索与命令面板入口、22rem 可收起停靠区与用户菜单均保持；顶栏改为复用 `ModeSwitch`。实机缩放可达性 **BLOCKED**（由 S08 承接）。
- Requirement「SV-R1 双视图与账号偏好」（SV-S01、SV-S02）：**PASS**。`app/viewMode.tsx` 的默认值与持久化未改，`ModeSwitch` 不读写偏好。
- Requirement「SH9-R1 搜索和复核覆盖层必须保全 URL 与焦点生命周期」（SH9-S03、SH9-S06）：**PASS**（组件级）。搜索分支、请求构造、20 条分页与游标、焦点约束与 Escape 行为未改；「跳转」分组与导航条目集合一致且只读跳转。实机 **BLOCKED**。
- Requirement「范围条必须是界面上下文的唯一常驻入口」（范围条常驻并写回 URL、范围条只呈现真实事实、无工程上下文时的范围条、页面动作经统一入口写入范围、范围条不产生业务写入）：**PASS**（组件级与单元级）。范围条只呈现三项选择与既有上下文状态，未新增读面、未推断就绪或覆盖状态；无工程时评估单元与工序选择器禁用且不发起查询；`useScopeAction` 只转发既有 `WebContextActionV1`；范围条不产生业务写入。实机 **BLOCKED**。
- Requirement「窄宽窗口必须自动折叠导航并保持可达」（窄宽自动折叠、恢复宽度回到手动选择、折叠态键盘可达）：**PASS**（SSR 与代码级）／**BLOCKED**（实机）。SSR 与无 `window` 时保持手动默认值；自动折叠不改变路由、上下文与页面内容；折叠条目仍带 `aria-label` 与 `aria-current`。实机折叠与键盘复核 **BLOCKED**。

**web/design-system**

- Requirement「UI-R1 批准原型必须落实到全站业务呈现」（UI-S01、UI-S02）：**PASS**（令牌级）。简洁模式正文 14px/22px、控件最小 32px、表格行高 36px、顶栏 44px；完整模式刻度与 KPI 字号未变。
- Requirement「SV-R2 简洁呈现必须保全交互和可访问性」（SV-S03）：**PASS**（样式级）。未改交互与可访问性要求，未隐藏任何业务内容；200% 缩放下 32px 控件的可达性实机 **BLOCKED**（S08 承接）。

**web/search-and-dock**

- Requirement「SV-R3 简洁停靠默认展开工程助手」（SV-S04、SV-S06）：**PASS**（组件级）。有助手读权时默认选中 `agent`；无助手读权时默认选中 `todo` 且不渲染助手页签；两类入口权都被拒时整体收起。实机 **BLOCKED**。

**web/risk-overview-dashboard**

- Requirement「SV-R4 简洁总览优先待处理」（SV-S05、SV-S07）：**BLOCKED**（本轮范围外）。本变更只提供常驻范围条与范围三元组上下文，使总览可读到真实范围状态；总览页自身的信息分层按 proposal「范围外」由 S02–S04 承接，`apps/web/src/pages/*` 为受保护文件，本轮不改。

**跨阶段公共契约 D-15**

- `PageRegionKindV1` 新增 `comparison` 与 `inspector`：**PASS**（类型与渲染级）。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01、IP-02（分组导航、未交付条目） | `pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` | Node 24 / pnpm / vitest 4.1.11 / Windows，本机合成注册表 | 通过（PASS）：条目按 `available`×`modes` 过滤后逐条命中已登记根路由；`/scope` 为 not-found 且不进入别名表 |
| IP-03、IP-11（范围条常驻、唯一范围选择器） | `pnpm test apps/web/test/ssr-shells.test.tsx` | 同上 | 通过（PASS）：`data-scope-ribbon="true"` 常驻，范围内恰好 3 个选择器，受限会话无范围条 |
| IP-06、IP-11（停靠默认） | `pnpm test apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx` | 同上 | 通过（PASS）：有助手权默认 `agent`、无助手权默认 `todo` 且不渲染助手页签、都拒权时 `closed` |
| IP-07、IP-11（窄宽折叠 SSR 默认） | `pnpm test apps/web/test/ssr-shells.test.tsx` | 同上（无 `window`） | 通过（PASS）：SSR 渲染 `data-nav="expanded"` |
| IP-08、IP-11（命令面板跳转分组） | `pnpm test apps/web/test/ssr-shells.test.tsx` | 同上 | 通过（PASS）：`data-search-shortcut` 数量等于条目表按模式过滤结果 |
| IP-13（范围三元组 URL 往返） | `pnpm test apps/web/test/routing-context-actions.test.ts` | 同上 | 通过（PASS，退出码 0）：`scopeRef=<entityId>@<versionId>` 与 `processNode=` 解析与拼装正确；非法、多段、空值与不成套（无工程）均按未选择处理；既有 `scope`／`scopeVersion` 不被当作范围，且在拼装时原样保留；页面内跳转链接携带上下文范围 |
| IP-14（页面级上下文动作入口） | `pnpm test apps/web/test/ssr-shells.test.tsx` | 同上 | 通过（PASS）：路由内容位于 `ScopeActionProvider` 内，`useScopeAction` 返回可派发函数 |
| IP-04、IP-05（简洁密度令牌） | `pnpm test apps/web/test/design-system.test.tsx apps/web/test/view-mode.test.tsx` | 同上 | 通过（PASS）：简洁模式正文 14px/22px、控件 32px、图表字号沿用基础值 |
| IP-10（区域种类） | `pnpm typecheck` | 同上 | 通过（PASS）：`comparison`／`inspector` 可声明 |
| IP-12（浏览器规格断言修订） | `pnpm test:browser` | 需要真实 PostgreSQL、正式构建与 HTTPS 会话 | **未运行（BLOCKED）**：本机无 Docker／PostgreSQL／xdotool，无法执行实机浏览器验收；四个规格文件的断言修订已完成，由 S08 承接实机运行 |
| 全部 IP-ID 的静态门禁 | `$env:NODE_OPTIONS='--max-old-space-size=12288'; pnpm typecheck` | Node 24 / tsc 5.9.3 / Windows | 通过（PASS，退出码 0）。默认堆上限下 `tsc -b` 以 `FATAL ERROR: Reached heap limit`（退出码 134）终止，属本机环境限制，必须提高 `--max-old-space-size` 才能完成。本轮复审修复后重跑仍为退出码 0 |
| 全部 IP-ID 的静态门禁 | `npx eslint apps/web` | eslint 10.9.0 | 通过（PASS，退出码 0）。全仓 `pnpm lint` 另有 1 处既有错误（`packages/core/test/risk-assessment/scoring.test.ts:356` `'_unit' is assigned a value but never used`），该文件本轮未改。本轮复审修复后重跑仍为退出码 0 |
| 全部 IP-ID 的静态门禁 | `npx prettier --check --end-of-line auto <本轮 24 个改动文件>` | prettier 3.9.6 | 通过（PASS，退出码 0）。全仓 `pnpm format:check` 在本机必然失败（964 个文件）：工作树因 `git config core.autocrlf=true` 为 CRLF，而 prettier 默认 `endOfLine: lf`；本轮全部改动文件保持原有 CRLF |
| 本轮复审修复（范围参数改名、页面内跳转携带范围） | `npx prettier --check --end-of-line auto apps/web/src/api/context.ts apps/web/src/api/engineering.ts apps/web/src/app/App.tsx apps/web/test/routing-context-actions.test.ts` | prettier 3.9.6 | 通过（PASS，退出码 0）：四个改动文件符合既有代码风格，保持原有 CRLF |
| 规格结构 | `openspec validate simplify-01-shell-scope-and-view-modes --strict --no-interactive` | openspec CLI（本机） | 通过（PASS，退出码 0，`Change 'simplify-01-shell-scope-and-view-modes' is valid`）。全仓 `pnpm openspec:validate` 为 56 passed / 5 failed，失败项是 5 份既有归档主规格的「Requirement 正文超过 500 字符」告警，与本轮无关。本轮复审修复后重跑仍为退出码 0 |
| 单元与组件测试 | `pnpm test apps/web/test` | Node 24 / vitest 4.1.11 | 通过（PASS，退出码 0）：14 个测试文件、261 项测试全部通过（上一轮 259 项，本轮新增 2 项回归断言） |
| 全仓单元测试 | `pnpm test` | 同上 | 未运行（BLOCKED）：`packages/*` 与 `apps/worker` 的大量测试依赖 testcontainers 启动 PostgreSQL，本机无容器运行时（`Could not find a working container runtime strategy`），与本轮无关 |

## 审查与问题处理

- 受保护文件核对：`apps/web/src/pages/*`、`apps/web/src/app/routes.ts`、`apps/web/src/app/state.ts`、`apps/web/src/app/viewMode.tsx`、`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/*` 均未出现在本轮改动清单中（`git status` 可证）。`apps/web/src/api/context.ts` 只新增 `spatialScopeRef`／`processNodeId` 与解析拼装，既有 `project`／`revision`／`assessmentSources` 语义未改。
- 跨阶段公共契约核对：design 的 D-01～D-19 与「跨阶段公共契约」字段名与语义未被实现改写；`ScopeRibbon`／`ModeSwitch`／`NavGroups`／`ScopeActionProvider` 的 props 与 design 表一致，`PageRegionKindV1` 只新增两种区域种类。
- 自查发现并在本轮修复的两处实现缺陷：
  1. 停靠默认页签在完整视图下不可用时，停靠区会在渲染后把状态改写成「收起」，从而把用户未选择的收起记成显式选择，使之后切到简洁视图不再按首个获权页签展开。改为在壳层先收口到获权页签，缺页签时直接收起（`shell/AppShell.tsx` 的 `permittedDockPanel`）。
  2. 重新选择同一工程时，上下文替换会清掉评估单元与本次工序，但地址栏仍保留旧的 `scope`／`process`，刷新会把已清掉的范围读回来。改为工程写回时无条件清除范围参数（`app/App.tsx` 的 `writeProjectToUrl`）。
- 复审发现并在本轮修复的两处缺陷（范围参数名与页面内跳转）：
  1. 范围参数名与既有深链参数冲突。既有约定把 `scope`／`scopeVersion` 当作成对参数（`assessmentShared.tsx` 的 `parseAssessmentStartSelection`、`project/ProjectContextPage.tsx` 的空间精确修订深链、`ProjectOverviewPage.tsx` 与浏览器规格构造的链接），D-18 原先选用的 `scope`／`process` 正好占用它们。实际后果有三：`projectPathWithSelector`／`searchWithSelector` 在选择器没有范围时 `delete("scope")`，把目标路径上既有的 `scope` 删掉只剩 `scopeVersion`，读方判为不成套；`App.tsx` 的 `writeProjectToUrl` 删 `scope`、`writeScopeToUrl` 写 `scope`，在上述页面上覆盖或删除自己的参数制造错误态；URL→上下文同步把旧 `scope=scope-1`（不含 `@`）解析为「未选择」，打开旧深链时把上下文里已有的范围清空。修法：范围参数改名为 `scopeRef`／`processNode`，参数名由 `api/context.ts` 集中持有；`selectorFromSearch` 只认这两个参数，不读也不解释既有的 `scope`／`scopeVersion`／`process`；`projectPathWithSelector` 与 `searchWithSelector` 只 set／delete 这两个参数，对目标路径上既有的 `scope`／`scopeVersion` 原样保留；`App.tsx` 的三个写回函数同样只动这两个参数；URL 未表达范围时上下文范围保持不变，不再因旧 `scope` 参数被清空。既有 `project`／`revision`／`assessmentSources` 的解析与拼装语义未改，「没有工程就不认范围」不变。
  2. 页面内跳转丢失范围。`api/engineering.ts` 的 `engineeringContextValueFrom` 构造的 `selector` 只带 `projectId`／`revisionId`／`assessmentSources`，约 50 个页面与组件经 `useProjectPath()` → `projectPathWithSelector(path, selector)` 生成的链接因此不带范围参数，URL→上下文同步会把上下文里的评估单元与本次工序清空，与 D-18「内部跳转必须经 `projectPathWithSelector` 携带」相抵。修法：`engineeringContextValueFrom` 在上下文已有工程时把 `context.spatialScopeRef` 与 `context.processNodeId` 并入 `selector`（范围条是唯一写入入口，上下文是范围的真实来源），`App.tsx` 的壳层跳转按同一规则携带范围；`usePageQuery` 仍只读 `projectId`／`revisionId`／`assessmentSources`，行为不变。
- 本轮新增的回归断言（`apps/web/test/routing-context-actions.test.ts`）：`selectorFromSearch` 解析 `scopeRef=<entityId>@<versionId>` 与 `processNode=<id>`，多段、空值与缺工程一律按未选择处理；`selectorFromSearch` 忽略既有的 `scope`／`scopeVersion`，不把它们当作范围；`projectPathWithSelector` 与 `searchWithSelector` 在带范围时写出 `scopeRef`／`processNode`，并原样保留目标路径上既有的 `scope`／`scopeVersion`（不删除、不覆盖），没有范围时也不删既有参数；`engineeringContextValueFrom` 得到的 `selector` 携带上下文范围，经 `projectPathWithSelector` 生成的页面内链接含 `scopeRef`／`processNode`，上下文无工程时不带范围。断言只覆盖稳定可观察行为，不断言完整文案或字段顺序。
- 文件清单补充：`apps/web/src/api/engineering.ts` 原不在 §7 文件清单内，本轮按 D-18「内部跳转必须携带范围」补入（`useProjectPath` 的实现处）。除该文件与 `api/context.ts`、`app/App.tsx`、两个测试文件外，未改动任何受保护文件。
- 未做独立审查：本变更只涉及呈现层与界面上下文编排，未触及识别与评估算法、权限判定、确认原语或持久化结构；实机浏览器验收按已批准范围由 S08 承接。

## 未完成事项与下一步

- **tasks 4.2（IP-12 实机运行）保持未勾选**：四个浏览器规格文件的断言修订已完成，但 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话，本机无 Docker／PostgreSQL／xdotool，无法执行。不得以静态通过替代；由 S08 在具备宿主的机器上承接实机运行。
- **SV-R4／SV-S05／SV-S07（简洁总览信息分层）**：按 proposal 的范围划分，总览页自身的信息分层由 S02–S04 承接；本轮只提供常驻范围条与范围三元组，使总览可读到真实范围状态。
- 已知限制（后续阶段可在取得文件所有权后处理）：
  1. `apps/web/src/api/engineering.ts` 原不在本变更的文件清单内，页面内经 `useProjectPath` 的跳转曾不携带范围三元组。本轮按 D-18「内部跳转必须经 `projectPathWithSelector` 携带」把该文件补入 §7 文件清单并修复：`engineeringContextValueFrom` 把上下文范围并入选择器，壳层跳转（`App.tsx` 的 `navigate`）与命令面板跳转按同一规则携带范围。
  2. `/report/export` 路由的分区是 `knowledge` 而其路径不在三个治理条目根路径之下，因此该页没有处于激活态的导航条目。
  3. 完整视图的停靠默认仍为待办页签（既有行为）；SV-R3 只约束简洁视图，完整视图默认未被本变更改写。
