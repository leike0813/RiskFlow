# 调查依据

## 当前事实与复用选择

### 1. 原型第 1 站权威参考与精确行号映射（静态阅读）

原型根目录：`C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6`

| 原型文件（总行数） | 精确行号区间 | 对应模块与关键设计事实 |
| --- | --- | --- |
| `index.html`（146 行） | L1–L70 | `@layer od-layout` 布局原语（`.od-stack`/`.od-row`/`.od-cluster`/`.od-grid`/`.od-icon`/`.od-truncate`） |
| `index.html` | L74–L98, L134 | 原生居中确认 `<dialog id="rf-confirm-dialog">`、宽幅命令检索 `<dialog id="rf-search-dialog">`、`aria-live="polite"` Toast 容器 `#rf-toasts` |
| `styles.css`（4508 行） | L9–L122 | `:root` 语义令牌（表面/边框 L10–18、文本 L20–23、工程蓝 L25–29、风险四级正序 `solid/text/soft/border` L31–50、业务状态色 L52–66、错误色 L68–71、字体与排版 L73–88、4/8 间距与圆角 L90–100、壳层几何 L102–108、动效/阴影/z-index L110–121） |
| `styles.css` | L124–L423 | 焦点环（`:focus-visible`）、控件高度 `var(--control-h)`、按钮体系（`.btn`）、语义芯片（`.chip`）、风险徽标（`.risk-badge` + `.risk-badge__dot`） |
| `styles.css` | L425–L905 | 全局壳层 `.rf-shell`、44px 顶栏 `.rf-topbar`（含 `248px` 搜索触发器、分段器、账号菜单）、42px 范围条 `.rf-scope-bar` + 旧版警示条 `.rf-version-banner`、三栏主体 `.rf-body`、196px/56px 单一左侧导航 `.rf-nav` |
| `styles.css` | L907–L1408 | 主区 `.rf-main`/`.rf-page`（最大宽 `1220px`）、卡片 `.rf-card`、4 列 KPI 网格 `.rf-kpi-grid`、筛选条 `.rf-filter-*`、全景矩阵 `.rf-matrix-*`、逐层依据 `.rf-evidence`、下半区双栏 `.rf-board-split`（`1.32fr : 1fr`）、环形图 `.rf-donut-*`、最近结论 `.rf-recent-*` |
| `styles.css` | L1410–L1899 | 356px 右停靠区 `.rf-dock`、引导/边界态 `.rf-state-panel`/`.rf-step-cards`、480px 单元侧抽屉 `.rf-drawer`、居中确认与检索 `dialog.rf-dialog`、Toast `.rf-toasts`、`<=1180px` 响应式规则 |
| `app.js`（2760 行） | L17–L72, L248–L360 | 26 个线性 SVG 图标（`stroke-width="1.8"`）、`showToast`/`restoreFocus`、`<details class="rf-evidence">`、`renderRiskDonut`（128×128 SVG 环形图） |
| `app.js` | L363–L760 | `renderTopbar`（左侧品牌 + 右侧工具区）、`renderScopeRibbon`（三元组 + 锁定态 + 历史修订条）、`renderNav`（单一左侧两组导航）、`renderDock`（双页签停靠区） |
| `app.js` | L763–L1486 | `renderFirstUseGuidance`、`renderOverviewBoard`（4 KPI + 空间×工序网格 + 下半区双栏）、`renderUnitDrawer`（480px 侧抽屉）、`render` 壳层总装 |
| `app.js` | L1489–L1540, L2252–L2727 | `openConfirmDialog`（目标/范围/影响 + 高影响勾选）、全局键盘 `Ctrl/Meta+K` 与 `Escape` 及单元格 Enter/Space 委托 |
| `data.js`（6354 行） | L1–L922 | 第 1 站数据结构参考（17 规范页面分组映射 L104–L308、空间单元与工序示例 L310–L402；**仅作结构参考，生产严禁导入**） |

#### 关键原型代码摘录（防实现漂移锚点）

1. **核心语义与几何令牌（`styles.css:9-122`）**：

```css
/* styles.css:10-50, 102-108 */
--page-bg: #f7f7f8;  --card: #ffffff;  --surface-subtle: #fbfbfc;  --surface-muted: #f2f3f5;
--border: #e4e4e7;   --border-strong: #d4d4d8;
--text: #18181b;     --text-2: #52525b;  --text-3: #71717a;
--blue: #2166d1;     --blue-hover: #1a54b0;  --blue-soft: #eaf1fc;  --blue-border: #bfd5f7;
/* 风险四级色：ordinal 1(低) → 4(重大) */
--risk-1-solid: #1b9a6c;  --risk-1-text: #12633d;  --risk-1-soft: #e6f5ee;  --risk-1-border: #b8e4cf;
--risk-2-solid: #d99b06;  --risk-2-text: #855f04;  --risk-2-soft: #fdf6e0;  --risk-2-border: #f2dc9b;
--risk-3-solid: #f97316;  --risk-3-text: #9a3412;  --risk-3-soft: #fef1e7;  --risk-3-border: #fbd0b1;
--risk-4-solid: #dc2626;  --risk-4-text: #a61e24;  --risk-4-soft: #fdebec;  --risk-4-border: #f8c4c7;
/* 壳层几何 */
--topbar-h: 44px;  --scope-h: 42px;  --nav-w: 196px;  --nav-w-compact: 56px;
--dock-w: 356px;   --control-h: 32px;
```

2. **全局三栏壳层与折叠网格（`styles.css:425-433, 768-787`）**：

```css
/* styles.css:425-433 */
.rf-shell {
  display: grid;
  grid-template-rows: var(--topbar-h) auto auto minmax(0, 1fr);
  height: 100dvh;
  overflow: hidden;
}
/* styles.css:768-787 */
.rf-body {
  display: grid;
  grid-template-columns: var(--nav-w) minmax(0, 1fr) var(--dock-w);
  min-height: 0;
  overflow: hidden;
}
.rf-body[data-nav="collapsed"] { grid-template-columns: var(--nav-w-compact) minmax(0, 1fr) var(--dock-w); }
.rf-body[data-dock="closed"]   { grid-template-columns: var(--nav-w) minmax(0, 1fr); }
.rf-body[data-nav="collapsed"][data-dock="closed"] { grid-template-columns: var(--nav-w-compact) minmax(0, 1fr); }
```

3. **S1 下半区双栏与 4 列 KPI 网格（`styles.css:986-992, 1294-1299`）**：

```css
.rf-kpi-grid    { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
.rf-board-split { display: grid; grid-template-columns: minmax(0, 1.32fr) minmax(0, 1fr); gap: 16px; align-items: start; }
```

### 2. 目标生产仓库现状核查（静态阅读，基线 `71707c9c518ad0cdee3b14f13470bf5e1100fe96`）

- **风险色令牌倒序现状**：
  - `apps/web/src/theme/tokens.css:23-35` 将 `--risk-1` 定义为重大红（`#d9363e`）、`--risk-4` 定义为低风险绿（`#20a464`）；而 `apps/web/src/theme/DesignSystemProvider.tsx:44-56` 与 `apps/web/src/charts/types.ts:38-50` 为抵消此倒序，不得不以 `["--risk-4-soft", "--risk-3-soft", "--risk-2-soft", "--risk-1-soft"]` 反序装配 `levelPalette`。
  - 全仓仅 5 处直接引用 `--risk-*`：`tokens.css`、`DesignSystemProvider.tsx`、`charts/types.ts`、`components/KpiCard.css:48-49`、`pages/WarningDetailPage.css:64`。
  - `apps/web/src/theme/riskPresentation.ts` 的 `presentRiskLevel(input, theme)` 严格按 `ordinal - 1` 索引 `theme.levelPalette` / `theme.levelForegroundPalette`，不可映射时返回 `mapped: false` 与 `RISK_COLOR_UNDEFINED_MESSAGE`，属于核心不变量，必须原样保留并仅扩展可选 `levelSolidPalette` / `levelBorderPalette`。
- **横排四阶段导航条真实位置**：
  - 现有横排四阶段导航**不在** `components/StageBar.tsx`（该组件仅被 `pages/IdentificationRunPage.tsx:410` 用作运行阶段纵向指示条），而位于 `apps/web/src/shell/AppShell.tsx:666-679` 的 `<nav className="app-stages" aria-label="业务阶段">`，其数据来源是 `apps/web/src/shell/navigation.ts:34` 的 `stageLink: page.contextRequirement === "process"`（S2/S3/S4/S5），同时 `NavGroups.tsx:66` 过滤 `!entry.stageLink`。因此只需移除 `stageLink` 分拆与 `.app-stages` 容器，即可将 4 项无缝收拢进左侧「日常主线」组。
- **壳层、搜索与停靠区现有实现（直接复用）**：
  - `apps/web/src/app/pageAddressTable.ts`（17 页唯一地址事实源）、`apps/web/src/app/routes.ts`、`apps/web/src/app/business-routes.ts`、`apps/web/src/app/state.ts`、`apps/web/src/app/ScopeActionProvider.tsx`、`apps/web/src/app/scopeOptions.ts`、`apps/web/src/app/viewMode.tsx` 均已完备。
  - `apps/web/src/shell/ScopeRibbon.tsx` 已实现三元组受控 `<select>` 与层级联动（未选工程禁选空间、未选空间禁选工序，与 `state.ts:177` 强一致）。
  - `apps/web/src/shell/SearchPanel.tsx`（原生 `<dialog>`、250ms 防抖、IME 保护、5 类闭合服务端搜索、互斥游标、只读导航跳转）、`apps/web/src/shell/dock/RightDock.tsx`（独立权限页签、键盘方向键与 Escape 回焦）、`apps/web/src/shell/dock/TodoPanel.tsx`（4 来源独立查询与分页、`UNSUPPORTED_CONTRACT` 合并中文说明、只读链接）均直接复用并升级视觉。
  - `apps/web/src/shared/confirmation.ts` + `CommandConfirmationDialog.tsx` + `components/ConfirmButton.tsx` 已实现冻结快照确认、高影响二次勾选、作用域隔离失效与 AntD 自动消退 Toast，继续复用为全站唯一确认与提示通道。
- **S1 看板现状与文档漂移**：
  - `apps/web/src/pages/RiskOverviewPage.tsx` 与 `RiskOverviewCharts.tsx` 当前消费 `readRiskDashboard`（`projection.dashboard-read`）与 `useEngineering()`（`EngineeringContextView`）。
  - **已发现文档漂移**：`openspec/specs/web/risk-overview-dashboard/spec.md` 中 `OV-R8`（L129）声称“旧运行与旧待办深链 MUST NOT 再解析”，但同规格 `SV-R4`（L114）、`web/search-and-dock` 的 `SD-R5`（L72）、生产代码 `RiskOverviewPage.tsx:492-499, 1035-1047, 1088` 以及现有单测 `apps/web/test/ssr-shells.test.tsx:1432-1467` 均仍支持 `/overview?tab=todo` 与 `/overview?tab=runs`。本变更在 `web/risk-overview-dashboard` delta 中统一对齐代码事实：保留 `/overview?tab=todo` 与 `/overview?tab=runs` 作为 S1 页内受控标签参数（旧独立路由仍未找到）。

### 3. 现状数据流与依赖边界（已核实 vs 缺失环节）

```mermaid
flowchart LR
  subgraph Shell["AppShell / ScopeRibbon (已核实)"]
    URL["URL 查询参数\nproject/revision/scopeRef/processRef"] --> State["state.ts\nWebContextV1"]
    State --> Ribbon["ScopeRibbon\n三元组选择 + 锁定态"]
    ScopeAct["ScopeActionProvider\nuseScopeAction()"] --> State
  end

  subgraph Reads["既有受控读面 (已核实)"]
    EngCtx["EngineeringContextView\nspatialScopes[].processes[]\n(status, kindRef, missingMaterials)"]
    Dash["projection.dashboard-read\nkind=read (6来源摘要+timeline)"]
    Todo["projection.dashboard-read\nkind=todo (4来源独立分页)"]
    Search["projection.search\n(5类闭合对象)"]
    Rel["readKnowledgeRelease\n(冻结矩阵等级元数据)"]
  end

  subgraph Missing["后端缺失能力 (范围外)"]
    M1["跨 空间×工序 二维聚合\n(每格风险等级/预警/中断状态)"]
    M2["历史修订版仪表盘快照\n& 账号中文名/角色名"]
  end

  Ribbon --> EngCtx
  State --> Dash
  State --> Todo
  State --> Search
  Dash --> Rel
  EngCtx --> S1Grid["S1 空间×工序范围定位网格\n(仅真实登记/缺失资料)"]
  Dash --> S1Kpi["S1 4项独立KPI + 环形分布 + 最近结论"]
  S1Grid -. "点击锁定范围" .-> ScopeAct
  M1 -. "不调用/不伪造" .-> S1Grid
```

## 能力缺口与证据

| 编号 | 原型能力 | 证据位置 | 是否依赖 | 处理与承接位置 |
| --- | --- | --- | --- | --- |
| G-01 | S1 跨（空间单元 × 工程工序）实时风险等级、预警态、识别中断态二维聚合 | `packages/contracts/src/ports/index.ts:8443-8532, 9284-9309`（`RiskDashboardReadSuccessV1` 无 `spatialScopeRef × processRef` 聚合数组；`riskRecords.processCounts` 仅按泛化工序 ID 计数） | 否（可降级为范围定位网格） | 转入 `proposal.md` 范围外清单；网格只消费 `EngineeringContextView.spatialScopes[].processes[]` 真实的 `status`/`kindRef`/`missingMaterials`，禁止前端 N×M 轮询编造 |
| G-02 | S1 评估单元侧抽屉内的责任人、中断步骤保留项、就地补证写弹窗 | `packages/contracts/src/ports/index.ts:5061-5076`（无责任人字段）；`index.html:100-132` 与 `app.js:1881-2132` 为硬编码 `R-GB-002` 演示弹窗 | 否 | 转入范围外清单；抽屉仅呈现所选单元真实元数据、按需单单元只读摘要与跳 S2/S3/S4/S5 入口 |
| G-03 | 工程历史修订快照仪表盘与范围条历史版本列表 | `packages/contracts/src/ports/index.ts:9282`（明确不接受工程修订参数）；`apps/web/src/api/engineeringWorkspace.ts:19`（`readMemberProjects` 无修订历史列表） | 否 | 转入范围外清单；仅当 URL 已携带非当前 `revision` 时展示只读警示条并提供切回最新修订按钮 |
| G-04 | 顶栏账号中文显示名与工程角色显示名 | `apps/web/src/main.tsx` 与 `apps/web/test/ssr-shells.test.tsx:64-71`（`SessionMetadataViewV1` 仅含 `accountRef`/`sessionRef`/限制标志） | 否 | 转入范围外清单；顶栏账号菜单沿用既有安全标签与真实权限判定，不硬编码演示姓名 |
| G-05 | 全局搜索扩展至机理/规范/措施/外部事件/监测序列与热搜词 | `packages/contracts/src/ports/index.ts:8857-8863`（`SearchObjectTypeV1` 闭合 5 类） | 否 | 转入范围外清单；沿用现有 5 类服务端检索 + 只读页面导航 |
| G-06 | 顶栏/导航聚合待办总数徽标及停靠区就地审批按钮 | `openspec/specs/web/search-and-dock/spec.md` `SD-R3`、`openspec/specs/web/risk-overview-dashboard/spec.md` `OV-R4` 明确禁止跨来源合计与停靠写命令 | 否（契约红线） | 明确剔除，不实现 |

### 原型演示控件剔除清单（施工硬约束）

- `window.RF_DATA` 静态底座（`data.js:6-922`、`index.html:136-144`）
- 账号菜单角色视角切换（`app.js:376-388, 445-446, 2367-2384`）与“退出登录/体验首登改密”跳转（`app.js:449-452`）
- 工程下拉演示项 `unselected`/`hp-restricted`/`gb-v1`（`data.js:44-101`）
- 左栏底部硬编码“变径一号”页脚（`app.js:615-625`、`styles.css:892-899`）、未实装「第 N 站」徽章与 `renderBlueprintPage`（`app.js:581-583, 1252-1277`）
- `#rf-evidence-dialog` 硬编码补证弹窗（`index.html:100-132`、`app.js:1881-2132`）
- 右侧停靠区硬编码服务提示条（`app.js:698-707`）与就地审批/取消按钮（`app.js:688-691, 720-727`）
- `HOT_QUERIES` 与内存检索（`app.js:1543-1868`）、`formatLocalNow` 硬编码日期（`app.js:241-246`）与个人分派文案（`app.js:875-908, 1010-1021`）

## 影响方案的未知项与实验

无会改变契约、设计或任务拆分的未解决未知项。所有代码路径、符号、测试与契约字段均已通过静态源码阅读核实；本规划阶段未执行测试或构建命令（实跑验证归 `apply` 阶段按 `implementation-plan.md` 第 6 节执行）。

## 结论与承接

- 现有 `AppShell`、`NavGroups`、`ScopeRibbon`、`SearchPanel`、`RightDock`、`TodoPanel`、`CommandConfirmationDialog`、`DesignSystemProvider` 与 `RiskOverviewPage` 结构清晰且单测覆盖完整，可直接原位重构，无需新建平行壳层或新增第三方依赖。
- 跨阶段公共令牌、共享组件类名、壳层几何与单一导航契约在 `design.md` 的 `D-01`～`D-12` 与「跨阶段公共契约」中定死，供 `ui-02`～`ui-05` 直接引用。
- 真机浏览器原生缩放与真实 PostgreSQL/HTTP 组合验证在实施阶段按 `tasks.md` 承接。
