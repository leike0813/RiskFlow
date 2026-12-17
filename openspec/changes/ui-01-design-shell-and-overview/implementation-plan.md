# Implementation Plan

## 1. 实施基线与权威来源

- **固定 Base Commit**：`71707c9c518ad0cdee3b14f13470bf5e1100fe96`
- **基线工作树状态**：干净（无未提交改动）
- **直接依赖 Change**：无未归档前序依赖（本变更为全站 5 个 UI 重构 change 的基座）
- **权威规格与设计决策**：
  - `openspec/changes/ui-01-design-shell-and-overview/specs/web/design-system/spec.md`
  - `openspec/changes/ui-01-design-shell-and-overview/specs/platform/web-shell-interaction-primitives/spec.md`
  - `openspec/changes/ui-01-design-shell-and-overview/specs/web/search-and-dock/spec.md`
  - `openspec/changes/ui-01-design-shell-and-overview/specs/web/risk-overview-dashboard/spec.md`
  - `openspec/changes/ui-01-design-shell-and-overview/design.md`（`D-01`～`D-12` 及「跨阶段公共契约」）
- **权威原型参考（仅作视觉/交互结构参考，禁止运行时加载）**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\index.html`（L1–L98, L134）
  - `...\styles.css`（L9–L1899）
  - `...\app.js`（L17–L72, L248–L760, L763–L1540, L2252–L2727）
- **就绪判断**：全部规划决策、文件所有权与后端边界已闭合，满足施工条件。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/theme/tokens.css`, `DesignSystemProvider.tsx` (`readThemesFromDocument`, `DesignSystemProvider`, `useChartTheme`), `riskPresentation.ts` (`presentRiskLevel`, `RISK_COLOR_UNDEFINED_MESSAGE`), `charts/types.ts` (`ChartTheme`, `DEFAULT_CHART_THEME`), `pages/WarningDetailPage.css` | 原位更新令牌为 ordinal 正序并扩展 `levelSolidPalette`/`levelBorderPalette`；全仓同步 5 处 `--risk-*` 引用 | 不得重写 `presentRiskLevel` 越界回退逻辑，不得从 `levelId` 字符串猜等级 |
| IP-02 | `apps/web/src/components/RiskBadge.tsx`, `StatusTag.tsx`, `Card.tsx`, `KpiCard.tsx`, `DataTable.tsx`, `ModeSwitch.tsx`, `SectionTabs.tsx`, `TechnicalDetails.tsx`, `icons.tsx`, `theme/global.css` | 原位升级组件视觉与图标集，补齐 `RiskBadge` 色点/边框与 `StatusTag` `warn` 态 | 不得在 `DataTable` 启用客户端分页；不得新增第二套折叠组件 |
| IP-03 | `apps/web/src/shell/navigation.ts` (`WEB_NAV_ENTRIES_V1`, `navEntriesForMode`, `activeNavEntryV1`), `NavGroups.tsx` (`NavGroups`), `AppShell.tsx` (`AppShell`, `NAV_COLLAPSE_BREAKPOINT_PX`), `AppShell.css`, `app/pageAddressTable.ts` (`pages`) | 移除 `.app-stages` 横排条与 `stageLink` 分拆，统一到左侧分组导航；更新顶栏与三栏网格尺寸 | 不得修改 `pages` 17 页规范路径、routeId 或新增旧别名；不得删除 `components/StageBar.tsx` |
| IP-04 | `apps/web/src/shell/ScopeRibbon.tsx` (`ScopeRibbon`), `app/state.ts` (`reduceWebContext`), `app/ScopeActionProvider.tsx` (`useScopeAction`), `app/scopeOptions.ts` (`useScopeRibbonOptions`), `app/App.tsx` | 扩展范围条只读锁定芯片、「回到全部范围」与非最新 `revision` 警示横幅，全部复用既有上下文动作与 URL 写回 | 不得放宽“无评估单元禁选工序”契约；不得构造历史版本下拉或推断就绪态 |
| IP-05 | `apps/web/src/shared/CommandConfirmationDialog.tsx`, `shared/confirmation.ts`, `components/ConfirmButton.tsx` | 仅更新确认对话框视觉对齐原型 `.rf-dialog`（目标/范围/影响/高影响勾选） | 不得修改冻结快照、幂等身份生成、作用域失效与自动关闭 Toast 语义 |
| IP-06 | `apps/web/src/shell/SearchPanel.tsx` & `.css`, `shell/dock/RightDock.tsx`, `shell/dock/TodoPanel.tsx`, `agent/AgentDock.css`, `api/searchDock.ts` | 升级居中 `600px` 命令检索面板与 `356px` 右侧双页签停靠区样式 | 不得修改 5 类闭合搜索、互斥游标、四来源独立权限/分页与只读待办契约；不得加跨来源总计徽标 |
| IP-07 | `apps/web/src/pages/RiskOverviewPage.tsx` & `.css`, `RiskOverviewCharts.tsx`, `api/operations.ts` (`readRiskDashboard`, `readKnowledgeRelease`), `api/engineering.ts` (`useEngineering`) | 重组 S1 四区（4 真实 KPI、空间×工序范围定位网格、双栏下区含冻结矩阵受控 SVG 环形图、按需展开区） | 不得跨来源合并计数、不得宣称个人分派、不得混算不同矩阵版本、不得 N×M 轮询 |
| IP-08 | `apps/web/src/pages/OverviewUnitDrawer.tsx`（新增）& `.css`, `api/operations.ts` (`listRiskRecords`), `app/pageAddressTable.ts` (`pages`) | 复用 `EngineeringContextView` 选中单元事实与单次有界窄读构建 480px 三段式只读抽屉 | 不得引入责任人字段、中断步骤假字段或就地补证写表单 |
| IP-09 | `apps/web/test/design-system.test.tsx`, `ssr-shells.test.tsx`, `view-mode.test.tsx`, `routing-context-actions.test.ts` | 同步既有断言并补充正序风险令牌、单一左栏导航、范围条清空/历史修订条及 S1 网格测试 | 不断言大段文案、HTML 细节或内部实现顺序 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | `DS-R1` (`DS-S01`, `DS-S02`)、`UI-R1` (`UI-S02`) | `apps/web/src/theme/tokens.css`; `DesignSystemProvider.tsx` (`LEVEL_PALETTE_TOKENS`, `readThemesFromDocument`); `charts/types.ts` (`ChartTheme`, `DEFAULT_CHART_THEME`); `riskPresentation.ts` (`presentRiskLevel`); `pages/WarningDetailPage.css` | 参照原型 `styles.css:9-122` 重写 `:root` 令牌（`--nav-width: 196px`、`--nav-width-compact: 56px`、`--topbar-height: 44px`、`--scope-height: 42px`、`--dock-width: 356px`、`--control-height: 32px`、`--text-3: #71717a`、风险四级正序 `--risk-{1..4}-{solid\|text\|soft\|border}`、阴影/警示色）；更新 `DesignSystemProvider` 与 `charts/types.ts` 正序读取并导出 `levelSolidPalette`/`levelBorderPalette`；更新 `WarningDetailPage.css:64` 为 `--risk-4-solid` | `presentRiskLevel` 的 `ordinal - 1` 映射与越界回退；`prefers-reduced-motion`；错误色与风险色分离 |
| IP-02 | 1.2 | `DS-R1`、`DS-R4`、`UI-R1` (`UI-S01`, `UI-S02`) | `apps/web/src/theme/global.css`; `components/RiskBadge.*`, `StatusTag.*`, `Card.*`, `KpiCard.*`, `DataTable.*`, `ModeSwitch.tsx`, `SectionTabs.*`, `TechnicalDetails.*`, `icons.tsx` | 参照原型 `styles.css:124-423, 907-1055, 1247-1292` 与 `app.js:17-58` 升级共享组件样式；`RiskBadge` 增前置色点与边框（仅当 `mapped === true`）；`StatusTag` 增 `warn` 语义；`KpiCard.css:48-49` 改为正序 `--risk-4-*`；`icons.tsx` 补齐原型所需线性图标；`global.css` 统一 `.page` 最大宽 `1220px` 与表单控件高度 | `DataTable` `pagination={false}` 与行身份；`TechnicalDetails` 唯一折叠与简洁模式隐藏纯技术项；`ModeSwitch` `aria-pressed` |
| IP-03 | 2.1 | `SH-R2`、`UI-SH1` (`UI-SH-S01`)、`键盘和焦点行为必须可预测`、`窄宽窗口必须自动折叠导航并保持可达` | `apps/web/src/shell/navigation.ts` (`WEB_NAV_ENTRIES_V1`, `navEntriesForMode`); `NavGroups.tsx` (`NavGroups`); `AppShell.tsx` (`AppShell`); `AppShell.css` | 参照原型 `styles.css:425-905` 与 `app.js:363-459, 564-628`：删除 `AppShell.tsx:666-679` 的 `<nav className="app-stages">` 及 `navigation.ts` 的 `stageLink` 分拆；左栏「日常主线」呈现 S1/S2/S3/S4/S5/S8/S9、「准备与治理」呈现 F1/F6/F2/F3/F5/F4/F7；顶栏更新为左品牌 + 右工具区（`248px` 搜索触发器、资料来源菜单、`ModeSwitch`、停靠区开关、用户菜单）；三栏网格消费 `196px/56px/356px` 令牌；`<= 1180px` 自动折叠为 `56px` | 17 页唯一规范地址表；`aria-label="业务导航"`、`#main-heading`、快捷键 `Ctrl/Meta+K`/`Ctrl/Meta+\`/`?`；无权条目原生禁用说明；F8 仅限系统管理员 |
| IP-04 | 2.2 | `范围条必须是界面上下文的唯一常驻入口` | `apps/web/src/shell/ScopeRibbon.tsx` (`ScopeRibbon`); `AppShell.tsx`; `app/App.tsx` | 参照原型 `styles.css:692-766` 与 `app.js:462-561`：范围条设为 `42px` 高度，右侧呈现只读范围锁定态芯片与「回到全部范围」按钮（已选评估单元/工序时可见，调用既有 `onSelectSpatialScope(null)` 原子清空并写回 URL）；当 URL `selector.revisionId` 与 `currentProjectRevisionRef?.reference.versionId` 不一致时，下方渲染 `.app-version-banner` 只读提示与「切回最新修订」按钮（清除 `revision` 查询参数） | 三元组层级约束（无工程禁空间、无空间禁工序）；无工程空态与按角色下一步；范围条不产生业务写命令 |
| IP-05 | 2.3 | `写命令必须经过统一确认原语`、`提交成功后自动退出确认对话框` | `apps/web/src/shared/CommandConfirmationDialog.tsx` & `.css`; `components/ConfirmButton.tsx` | 参照原型 `index.html:74-87`、`styles.css:1642-1710` 与 `app.js:1489-1540` 升级居中 `<dialog>` 视觉（关键信息双列元数据区、高影响警告高亮勾选框、按钮区右对齐） | `confirmation.ts` 冻结快照、取消默认焦点、Escape 保护、失败保留与重试、成功自动关闭 + Toast |
| IP-06 | 2.4 | `SD-R5` (`SD-S10`, `SD-S11`)、`UI-SD1` (`UI-SD-S01`)、`SV-R3` | `apps/web/src/shell/SearchPanel.tsx` & `.css`; `shell/dock/RightDock.tsx`; `shell/dock/TodoPanel.tsx`; `agent/AgentDock.css` | 参照原型 `styles.css:1410-1510, 1711-1788` 更新 `SearchPanel` 居中 `600px` 宽幅面板及结果条目卡片；更新 `RightDock` 为 `356px` 宽 + `44px` 页签头，升级 `TodoPanel` 卡片与 `.rf-service-note` 不可用条 | 5 类闭合服务端搜索、IME 防抖、互斥游标、只读导航；停靠双页签独立权限、四来源独立分页与只读跳转、无跨来源合计 |
| IP-07 | 3.1 | `UI-OV1` (`UI-OV-S01`, `UI-OV-S03`)、`SV-R4` (`SV-S05`, `SV-S07`)、`OV-R8` (`OV-S17`–`OV-S21`) | `apps/web/src/pages/RiskOverviewPage.tsx` & `.css`; `RiskOverviewCharts.tsx` | 参照原型 `styles.css:986-1408` 与 `app.js:295-360, 861-1249` 重构 S1 四区：① 顶部 4 项独立来源 KPI（各来源单独降级）；② 基于 `EngineeringContextView.spatialScopes` 的空间×工序范围定位网格（展示有效/缺失资料/未绑定工序，支持筛选与点击经 `useScopeAction` 锁定范围）；③ 下半区 `1.32fr : 1fr` 双栏（左：三类独立待处理摘要；右：按冻结矩阵版本分组的 128×128 受控 SVG 环形图 + 图例与 `RecentConclusionsSection`）；④ 其余专业图表与接入概况收拢至 `TechnicalDetails` 按需展开；保留 `?tab=todo` 与 `?tab=runs` | 六来源独立七态、不合并待办总数、不宣称个人分派、不同矩阵版本不混算、不发 N×M 轮询、无工程引导态 |
| IP-08 | 3.2 | `UI-OV1` (`UI-OV-S03`)、`OV-R8` | `apps/web/src/pages/OverviewUnitDrawer.tsx`（新增）& `.css`; `RiskOverviewPage.tsx` | 参照原型 `styles.css:1576-1640` 与 `app.js:1280-1408` 新增 480px 三段式只读抽屉：展示所选空间工点、工程工序绑定态、`missingMaterials` 列表、按需单次有界 `listRiskRecords(pageSize=5)` 结果及直达 S2/S3/S4/S5 的规范链接；Escape/关闭归还焦点至触发单元格 | 抽屉只读，无补证写表单；不编造责任人或中断保留步骤；关闭清理在途请求 |
| IP-09 | 4.1 | 全部变更 Requirement 的单元与回归验证 | `apps/web/test/design-system.test.tsx`, `ssr-shells.test.tsx`, `view-mode.test.tsx`, `routing-context-actions.test.ts` | 更新风险令牌正序断言（`design-system.test.tsx:316-360`）；更新 `ssr-shells.test.tsx` 单一左栏导航（无 `.app-stages`）与范围条锁定/清空/历史修订提示验证；补充 S1 范围定位网格只读与 `useScopeAction` 联动测试 | 保留所有现有权限、缩放、焦点、确认与旧路径未找到回归覆盖 |

## 4. 调用与副作用顺序

1. **范围切换与 S1 网格点击顺序**：用户点击 S1 范围定位网格单元格（或操作范围条下拉/「回到全部范围」/「切回最新修订」）→ 经 `ScopeActionProvider` 触发 `reduceWebContext` → 同步递增 `contextRevision`、清空陈旧页面读取请求并写回 URL（pathname 不变）→ 驱动 `RiskOverviewPage` 重新发起一次 `projection.dashboard-read (kind=read)` → 若打开 `OverviewUnitDrawer`，由抽屉对当前单单元发起最多一次 `listRiskRecords(pageSize=5)`，关闭或再次切范围时通过 `AbortController` 与请求代次丢弃迟到响应。
2. **写命令确认顺序**：维持 `CommandConfirmationDialog` 现有顺序（打开冻结计划 → 高影响二次勾选 → 提交中禁用重入 → 成功关闭弹窗并触发 Toast，失败保留原冻结载荷重试），本变更不新增任何写命令。

## 5. Schema、状态与持久化落实

- **不涉及**数据库表、后端迁移或 `packages/contracts` Schema 变更。
- **SSOT 落实**：
  - 视觉与风险色彩 SSOT：`apps/web/src/theme/tokens.css` → `DesignSystemProvider.tsx` → `presentRiskLevel`。
  - 路由与 17 页地址 SSOT：`apps/web/src/app/pageAddressTable.ts` → `routes.ts` / `navigation.ts`。
  - 界面上下文 SSOT：`apps/web/src/app/state.ts`（`WebContextV1`）与 URL 查询参数，不落 `localStorage`（仅 `viewMode` 沿用既有按账号存储键）。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| `DS-R1` (`DS-S01`, `DS-S02`), `UI-R1` (`UI-S02`) | IP-01, IP-02 | `apps/web/test/design-system.test.tsx` | JSDOM 注入 `tokens.css` 令牌 | `readThemesFromDocument()` 按 ordinal 1→4 正序解析 `soft/text/solid/border`；`presentRiskLevel` 越界保持未定义回退；`DataTable` 无客户端分页 | `pnpm vitest run apps/web/test/design-system.test.tsx` |
| `SH-R2`, `UI-SH1`, `窄宽自动折叠`, `范围条唯一入口` | IP-03, IP-04 | `apps/web/test/ssr-shells.test.tsx`, `apps/web/test/routing-context-actions.test.ts`, `apps/web/test/scope-ribbon-options.test.ts`, `apps/web/test/business-routes.test.ts` | 模拟会话、17 页地址表与 `EngineeringContextView` | 不再渲染 `.app-stages`；左侧 `data-navigation` 包含日常主线 7 项（完整视图含准备与治理 7 项）；范围条 3 `<select>` + 清空范围 + 非最新 `revision` 提示；旧路径返回 `not-found` | `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/routing-context-actions.test.ts apps/web/test/scope-ribbon-options.test.ts apps/web/test/business-routes.test.ts` |
| `确认原语`, `SD-R5`, `SV-R3`, `焦点可预测` | IP-05, IP-06 | `apps/web/test/confirmation.test.ts`, `apps/web/test/view-mode.test.tsx`, `apps/web/test/focus.test.ts` | 确认控制器与双视图/停靠区测试固件 | 冻结快照重试、高影响默认取消焦点、独立权限停靠页签、无跨来源合计 | `pnpm vitest run apps/web/test/confirmation.test.ts apps/web/test/view-mode.test.tsx apps/web/test/focus.test.ts` |
| `UI-OV1`, `SV-R4`, `OV-R8` | IP-07, IP-08, IP-09 | `apps/web/test/ssr-shells.test.tsx`（含 S1 新增用例） | 模拟 `RiskDashboardReadSuccessV1` 与 `EngineeringContextView` | 4 项来源独立降级、空间×工序定位网格锁定范围、轻量抽屉只读回焦、冻结矩阵环形图不混算、`?tab=todo`/`?tab=runs` 可用 | `pnpm vitest run apps/web/test/ssr-shells.test.tsx` |
| 全仓构建、类型、规范与依赖边界 | IP-01–IP-09 | 全仓 | 干净依赖树 | 0 TypeScript/ESLint/Prettier/DepCruise 错误，生产包无原型路径引用 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check` |

## 7. 文件清单与升级条件

- **新增文件**：`apps/web/src/pages/OverviewUnitDrawer.tsx`、`apps/web/src/pages/OverviewUnitDrawer.css`。
- **修改文件**：`apps/web/src/theme/{tokens.css,global.css,DesignSystemProvider.tsx,riskPresentation.ts}`、`apps/web/src/charts/types.ts`、`apps/web/src/components/{RiskBadge.*,StatusTag.*,Card.*,KpiCard.*,DataTable.*,ModeSwitch.tsx,SectionTabs.*,TechnicalDetails.*,ConfirmButton.tsx,icons.tsx}`、`apps/web/src/pages/WarningDetailPage.css`、`apps/web/src/shared/CommandConfirmationDialog.*`、`apps/web/src/shell/{navigation.ts,NavGroups.tsx,AppShell.tsx,AppShell.css,ScopeRibbon.tsx,SearchPanel.tsx,SearchPanel.css,dock/RightDock.tsx,dock/TodoPanel.tsx}`、`apps/web/src/agent/AgentDock.css`、`apps/web/src/app/App.tsx`、`apps/web/src/pages/{RiskOverviewPage.tsx,RiskOverviewPage.css,RiskOverviewCharts.tsx}`、`apps/web/test/{design-system.test.tsx,ssr-shells.test.tsx,view-mode.test.tsx,routing-context-actions.test.ts}`。
- **删除文件**：无。
- **受保护文件（禁止在本次改动）**：`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/components/StageBar.tsx`、`apps/web/src/app/routes.ts`、`apps/web/src/shared/confirmation.ts`。
- **升级条件**：实施中若发现需要扩展 `RiskDashboardReadSuccessV1` 以支持跨单元二维风险聚合、调整后端权限动作、变更 `packages/contracts` 公共契约、引入新 npm 依赖或修改跨阶段公共契约 `D-01`～`D-12` 语义，必须暂停实现并升级回规划修订，不得在 apply 内私自补设计。
