# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph Tokens["设计系统基座 (apps/web/src/theme & components)"]
    T["tokens.css\n几何/色彩/排版/ordinal正序风险四级色"]
    DSP["DesignSystemProvider.tsx\n+ charts/types.ts"]
    RP["riskPresentation.ts\npresentRiskLevel(ordinal 1->4)"]
    UI["共享组件\nRiskBadge/StatusTag/Card/KpiCard\nDataTable/ModeSwitch/TechnicalDetails/icons"]
    CF["CommandConfirmationDialog\n+ ConfirmButton"]
  end

  subgraph Shell["全局壳层 (apps/web/src/shell & app)"]
    AS["AppShell.tsx & AppShell.css\n44px顶栏 / 42px范围条 / 196/56左栏 / 356右栏"]
    NAV["navigation.ts & NavGroups.tsx\n单一左侧分组导航(移除.app-stages)"]
    SR["ScopeRibbon.tsx\n三元组 + 锁定芯片 + 历史修订条"]
    SP["SearchPanel.tsx\n600px居中命令面板(5类闭合检索)"]
    RD["RightDock.tsx + TodoPanel.tsx\n356px双页签(独立权限/只读待办)"]
  end

  subgraph S1["S1 工程全局看板 (apps/web/src/pages)"]
    OV["RiskOverviewPage.tsx & .css\n4项真实KPI / 空间×工序定位网格 / 双栏下区"]
    OVC["RiskOverviewCharts.tsx\n冻结矩阵受控SVG环形图 + 展开图表"]
    UD["OverviewUnitDrawer\n480px轻量单单元侧抽屉(只读)"]
  end

  T --> DSP --> RP --> UI
  T --> AS
  UI --> AS
  UI --> OV
  CF --> AS
  NAV --> AS
  SR --> AS
  SP --> AS
  RD --> AS
  AS --> OV
  OV --> OVC
  OV --> UD
  UD -. "useScopeAction(replace)" .-> SR
```

## 方案与接口

### 1. 设计令牌与风险四级色 ordinal 统一（`D-01`）

- **原型锚点**：`styles.css:9-122`（令牌）、`styles.css:325-423`（`.chip`/`.risk-badge`）。
- **核心修正**：现有 `apps/web/src/theme/tokens.css:23-35` 将 `--risk-1` 定义为红（高）、`--risk-4` 定义为绿（低），迫使 `DesignSystemProvider.tsx:44-56` 与 `charts/types.ts:38-50` 反序拼装数组。本次统一改为与原型一致的 ordinal 正序语义，并显式区分四层后缀：
  - `--risk-1-solid: #1b9a6c; --risk-1-text: #12633d; --risk-1-soft: #e6f5ee; --risk-1-border: #b8e4cf;`（ordinal 1：低风险）
  - `--risk-2-solid: #d99b06; --risk-2-text: #855f04; --risk-2-soft: #fdf6e0; --risk-2-border: #f2dc9b;`（ordinal 2：一般风险）
  - `--risk-3-solid: #f97316; --risk-3-text: #9a3412; --risk-3-soft: #fef1e7; --risk-3-border: #fbd0b1;`（ordinal 3：较大风险）
  - `--risk-4-solid: #dc2626; --risk-4-text: #a61e24; --risk-4-soft: #fdebec; --risk-4-border: #f8c4c7;`（ordinal 4：重大风险）
- **存量消费者同步**：同步更新全仓全部 5 处引用点（`tokens.css`、`DesignSystemProvider.tsx`、`charts/types.ts`、`components/KpiCard.css:48-49`、`pages/WarningDetailPage.css:64`），不再保留倒序别名以免静默反色。
- **不变量保护**：`apps/web/src/theme/riskPresentation.ts` 的 `presentRiskLevel(input, theme)` 仍按 `ordinal - 1` 映射，不可映射或缺失元数据时返回 `mapped: false` 与 `RISK_COLOR_UNDEFINED_MESSAGE`。扩展 `ChartTheme` 增加可选 `levelSolidPalette` 与 `levelBorderPalette`（默认由 `DesignSystemProvider` 从 `--risk-{1..4}-solid` 与 `--risk-{1..4}-border` 解析），供 `RiskBadge` 渲染前置色点与边框，以及 S1 SVG 环形图消费。
- **中性色、排版与几何令牌**：对齐原型 `styles.css:10-29, 52-121`：
  - 文本与表面：`--text-3: #71717a`、`--surface-muted: #f2f3f5`、`--border-strong: #d4d4d8`、`--blue-hover: #1a54b0`、`--blue-soft: #eaf1fc`、`--blue-border: #bfd5f7`、`--warn-amber: #92400e`、`--warn-amber-soft: #fef3c7`、`--warn-amber-border: #f3d280`、`--error-border: #f7c7c3`、`--shadow-popover`、`--shadow-dialog`。
  - 壳层几何（双视图共享）：`--topbar-height: 44px`、`--scope-height: 42px`、`--nav-width: 196px`、`--nav-width-compact: 56px`、`--dock-width: 356px`、`--control-height: 32px`、`--bp-nav-collapse: 1180px`。
  - 排版刻度：`--text-xs: 12px/18px`、`--text-sm: 13px/20px`、`--text-md: 14px/22px`、`--text-lg: 16px/24px`、`--text-xl: 18px/26px`、`--text-2xl: 22px/30px`；完整视图正文默认 `var(--text-sm)`（`13px/20px`）、表格行高 `32px`，简洁视图正文默认 `var(--text-md)`（`14px/22px`）、表格行高 `36px`。

### 2. 全局壳层与单一左侧分组导航（`D-02`, `D-03`）

- **原型锚点**：`styles.css:425-905`、`app.js:363-628, 1411-1486`。
- **移除横排四阶段条**：
  - 删除 `AppShell.tsx:666-679` 的 `<nav className="app-stages" aria-label="业务阶段">` 与 `AppShell.css` 中 `.app-stages` 规则；移除 `navigation.ts:34` 的 `stageLink` 分拆（或统一为单列分组），`NavGroups.tsx:66` 不再过滤 `!entry.stageLink`。
  - 保留 `components/StageBar.tsx` 原状（仅 `IdentificationRunPage.tsx:410` 消费）。
- **单一左侧分组导航顺序**：
  - 「日常主线」组（`mode === "simple"`，简洁与完整视图均可见）：`S1 工程全局看板` → `S2 资料与监测` → `S3 风险识别` → `S4 风险评估` → `S5 处置与预警` → `S8 报告导出` → `S9 助手`。
  - 「准备与治理」组（`mode === "full"`，仅管理员完整视图可见）：`F1 决定队列` → `F6 工程准备` → `F2 机理与规则治理` → `F3 成员与授权` → `F5 风险详情与追溯` → `F4 审计与追溯` → `F7 质量评估摘要`。
  - `S6`、`S7` 保持 `navigation: null`（激活态由 `activeNavEntryV1` 分别归属 S3/S5）；`F8 系统管理` 保持顶栏用户菜单内辅助入口（仅确认的最高系统管理员可见）。
  - 在 `NavGroups` 顶部提供收起/展开按钮（与 `Ctrl/Meta+\` 同步），`<= 1180px` 自动折叠为 `56px`（保留用户手动偏好）；不渲染原型硬编码“变径一号”页脚与「第 N 站」未实装徽章。
- **顶栏与范围条**：
  - 顶栏 `.app-header`（高 `44px`）：左侧为品牌与返回 `/overview` 入口（文案保持 `RiskFlow`，不硬编码演示项目名），右侧为 `248px` `.app-omnibox` 检索按钮（`Ctrl K`）、资料来源菜单（既有 `AssessmentSourcePicker` 保留在菜单中不丢失）、管理员 `ModeSwitch`、右停靠区开关按钮（无跨来源合计数字徽标）与用户菜单（含 F8 入口、快捷键弹窗、真实 `onLogout`）。
  - 范围条 `.app-scope-ribbon`（最小高 `42px`）：保持工程/评估单元/本次工序三元组 `<select>` 及层级约束（未选工程禁选空间、未选空间禁选工序，复用 `state.ts:177` 与 `useScopeRibbonOptions`）；在右端呈现只读范围态标识（已锁定具体范围时提供「回到全部范围」按钮，派发清除 `spatialScopeRef` 与 `engineeringProcessRef` 的上下文替换动作）；当 `selector.revisionId` 非空且不等于 `engineering.context?.currentProjectRevisionRef?.reference.versionId` 时，在范围条正下方渲染 `.app-version-banner` 只读提示条与「切回最新修订」按钮（清除 URL `revision` 参数并递增上下文修订号）。

### 3. 搜索面板、停靠区与确认原语（`D-05`, `D-06`, `D-07`）

- **原型锚点**：`index.html:74-98, 134`、`styles.css:1410-1510, 1642-1815`、`app.js:631-760, 1489-1540`。
- **确认与提示**：`CommandConfirmationDialog.tsx` 与 `CommandConfirmationDialog.css` 对齐 `styles.css:1642-1710` 的原生 `<dialog>` 视觉（表头/关键事实表格/影响说明/高影响二次勾选）；保留 `confirmation.ts` 递归冻结、默认取消聚焦、Escape 保护与 `ConfirmButton.tsx` 的 AntD 自动消退 Toast。
- **命令检索**：`SearchPanel.tsx` & `.css` 对齐 `styles.css:1711-1788` 居中 `600px` 宽幅面板，保留 250ms 防抖、IME 保护、5 类闭合服务端搜索、互斥游标续页与获权只读页面导航；不引入原型热搜与本地全量索引。
- **右侧停靠区**：`RightDock.tsx` 宽度对齐 `356px`、头部 `44px`，`TodoPanel.tsx` 与 `AgentDock.tsx` 对齐卡片化视觉与 `.rf-service-note` 不可用提示条，严格保留 `read-audit-and-trace` / `read-project-business-facts` 独立权限门禁、`SV-R3` 默认展开策略、四来源独立分页与只读链接。

### 4. S1 工程全局看板与轻量单元侧抽屉（`D-08`, `D-09`, `D-10`）

- **原型锚点**：`styles.css:986-1408, 1512-1640`、`app.js:295-360, 763-1408`。
- **关键交互时序（单元定位网格 → 壳层范围锁定 + 按需轻量抽屉）**：

```mermaid
sequenceDiagram
  actor U as 获权工程成员
  participant Grid as S1 空间×工序范围定位网格
  participant Scope as ScopeActionProvider / AppShell
  participant Drawer as OverviewUnitDrawer (480px)
  participant API as 既有 C09 只读接口

  U->>Grid: 点击/键盘激活某 (spatialScopeRef, processRef) 单元格
  Grid->>Scope: useScopeAction().setScope(spatialScopeRef, processRef)
  Scope-->>Scope: reduceWebContext 原子替换 + contextRevision++ + 写回 URL
  Scope->>API: 按新单元重读 projection.dashboard-read (kind=read)
  Grid->>Drawer: 打开单单元只读抽屉 (展示 EngineeringContextView 登记事实与 missingMaterials)
  opt 用户查看当前单元在管风险摘要
    Drawer->>API: 单次有界 listRiskRecords(当前单元, pageSize=5)
    API-->>Drawer: 返回受权记录或独立失败/拒权态
  end
  U->>Drawer: 点击直达 S2/S3/S4/S5 链接或 Escape 关闭
  Drawer-->>Grid: 关闭并将焦点归还触发单元格
```

- **四区真实数据映射**：
  1. **顶部 4 项真实来源独立 KPI（`.ov-kpi-grid`）**：
     - 卡片 1「风险记录版本」：`summaries.riskRecords.data.recordedVersionCount`（无权/失败时单卡降级，不显示 0）。
     - 卡片 2「已登记评估」：`summaries.assessments.data.recordedAssessmentCount`。
     - 卡片 3「未确认预警」：`summaries.warnings.data.unacknowledgedWarningCount`（附开放任务数 `openTaskCount` 说明）。
     - 卡片 4「待决定复核」：`summaries.reviews.data.pendingCount`（明确工程级口径，不与预警/任务相加）。
  2. **空间单元 × 工程工序范围定位网格**：
     - 唯一数据来源：`EngineeringContextView.spatialScopes`（`packages/contracts/src/ports/index.ts:5061-5076`）。
     - 行轴为 `spatialScopes`，列轴为去重后的工程工序名称/引用；单元格仅展示该单元真实登记态（已登记有效 / 存在缺失资料 `missingMaterials.length > 0` / 未绑定泛化工序 `!kindRef` / 未登记该工序），支持按「全部 / 含缺失资料 / 未绑定工序 / 仅当前范围」客户端过滤（均为已读 `EngineeringContextView` 内存集合内过滤，不发额外请求）。
     - 选中单元格通过 `useScopeAction()` 锁定范围并可打开 `OverviewUnitDrawer`（480px 三段式侧抽屉），抽屉内呈现空间工点、工序绑定态、缺失资料清单、按需对当前单单元发起的最多 5 条风险记录窄读，以及直达 S2/S3/S4/S5 的规范 `<Link>`。关闭后焦点回到触发单元格。
  3. **下半区双栏（`1.32fr : 1fr`）**：
     - 左栏「待处理摘要」：按既有 `OV-R4`/`OV-R8` 分别呈现待决审批（跳 F1）、未确认预警（跳 S5）、开放处置任务（跳 S5/tasks），各自独立状态与计数，绝不相加、绝不宣称个人分派。
     - 右栏「风险等级分布 + 最近结论」：
       - 上半区：基于 `summaries.assessments.data.matrixLevelCounts` 与 `readKnowledgeRelease`，按冻结矩阵版本分组渲染受控 SVG 环形图（参考原型 `app.js:295-360` 128×128 圆环 + 图例，颜色唯一取自 `presentRiskLevel` 的 `solid/text/soft` 令牌，不同矩阵版本分别渲染不混算，不可映射等级单独列出并附说明）。
       - 下半区：保留既有 `RecentConclusionsSection` 真实登记的评估与预警结论引用及规范详情链接。
  4. **按需展开专业区（`TechnicalDetails`）**：保留既有 `ProcessDistributionBars`、`OverviewMonitoringChart`、变化时间线分页、`AssessmentMatrixSummary`（P/C 汇总表）、资料/监测接入概况与只读入口、`CurrentReleases`、`OverviewRunsSection`；简洁视图默认折叠并在展开时惰性读取独立图表，完整视图按既有分区顺序呈现。
- **既有文档漂移收口（`D-10`）**：保留 `/overview?tab=todo`（`TodoPanel`）与 `/overview?tab=runs`（`OverviewRunsSection`）受控页内参数，并在 `web/risk-overview-dashboard` delta 中统一 `OV-R8` 与 `SV-R4`/`SD-R5` 的口径，旧独立路由仍返回未找到。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 将 `tokens.css` 风险四级色令牌统一为 ordinal 正序（`--risk-1-*` 低→`--risk-4-*` 重大）并补齐 `solid/text/soft/border` 四层，同步更新全部 5 处直接引用 | 消除现存 `tokens.css` 与 `DesignSystemProvider.tsx` 倒序互抵隐患，直接对齐原型 `styles.css:31-50`；备选为保留旧倒序并新增第二套变量（会导致新旧两套命名漂移，拒绝） | `tokens.css`、`DesignSystemProvider.tsx`、`charts/types.ts`、`RiskBadge`、`KpiCard.css`、`WarningDetailPage.css`、全部下游 change |
| D-02 | 移除 `AppShell.tsx` 中的横排 `.app-stages` 四阶段条，将 S2/S3/S4/S5 合并入左侧单一分组导航「日常主线」组，壳层尺寸定为 `44px / 42px / 196px(56px) / 356px` | 消除原型第 1 站重点解决的双导航割裂与主区空间挤压；`StageBar.tsx` 实际仅用于识别运行页，保留不受影响 | `AppShell.tsx`、`AppShell.css`、`navigation.ts`、`NavGroups.tsx`、`ssr-shells.test.tsx`、全部 17 页容器 |
| D-03 | 范围条保留既有三元组层级约束（未选空间禁选工序），仅新增只读范围锁定芯片、「回到全部范围」快捷清空及非最新 `revision` 警示横幅 | 与 `state.ts:177` 和服务端授权契约保持一致；不因原型允许脱离空间选工序而破坏生产上下文不变量 | `ScopeRibbon.tsx`、`AppShell.tsx`、`App.tsx`、`scope-ribbon-options.test.ts`、`routing-context-actions.test.ts` |
| D-04 | 升级共享基础组件（`RiskBadge`、`StatusTag`、`Card`、`KpiCard`、`DataTable`、`ModeSwitch`、`TechnicalDetails`、`icons.tsx`）并导出统一样式原语类，禁止业务页自建第二套折叠/芯片/表格分页 | 保障 DRY 与 `web/design-system` 唯一呈现深度机制，供 `ui-02`～`ui-05` 直接复用 | `apps/web/src/components/*`、`apps/web/src/theme/global.css`、全部下游 change |
| D-05 | 居中确认弹窗与自动消退 Toast 继续由 `CommandConfirmationDialog` + `ConfirmButton` 唯一承载，视觉对齐原型 `.rf-dialog`，剔除原型 `#rf-evidence-dialog` | 严守统一确认原语与冻结快照重试语义，不增加写入口 | `shared/CommandConfirmationDialog.*`、`components/ConfirmButton.*`、`confirmation.test.ts` |
| D-06 | `SearchPanel` 对齐 `600px` 宽幅居中命令面板视觉，保持 5 类闭合对象服务端搜索与只读导航，不引入热搜词和前端内存全量索引 | 遵循 `SD-R1`/`SD-R2` 与 `SearchObjectTypeV1` 闭合契约 | `shell/SearchPanel.tsx`、`SearchPanel.css` |
| D-07 | `RightDock`（`356px`）与 `TodoPanel` 保持独立权限门禁、四来源独立计数/分页和只读跳转，不渲染跨来源合计红点与就地审批写按钮 | 遵循 `SD-R3`/`SD-R5`/`SV-R3`，防止越权与计数误导 | `shell/dock/RightDock.tsx`、`TodoPanel.tsx`、`agent/AgentDock.*`、`view-mode.test.tsx` |
| D-08 | S1 重组为 4 项真实来源独立 KPI + 基于 `EngineeringContextView` 的「空间×工序范围定位网格」+ 下半区双栏（待处理摘要 / 冻结矩阵受控 SVG 环形图与最近结论）+ `TechnicalDetails` 按需展开专业区 | 忠实还原原型第 1 站信息层次，同时严格受限于 `RiskDashboardReadSuccessV1` 与 `EngineeringContextView` 真实字段，禁止前端 N×M 轮询或虚构跨单元风险聚合 | `pages/RiskOverviewPage.tsx`、`RiskOverviewPage.css`、`RiskOverviewCharts.tsx` |
| D-09 | 新增 `OverviewUnitDrawer`（480px 三段式侧抽屉）呈现选中单元真实元数据、缺项资料与按需单单元最多 5 条风险窄读 + 直达 S2/S3/S4/S5 入口 | 承接原型单元抽屉交互而不越过后端能力边界；关闭时归还焦点至触发单元格 | `pages/OverviewUnitDrawer.tsx`（新增）、`RiskOverviewPage.tsx` |
| D-10 | 保留 `/overview?tab=todo` 与 `/overview?tab=runs` 作为 S1 页内受控标签参数，并在 `web/risk-overview-dashboard` delta 中消除 `OV-R8` 与 `SV-R4`/`SD-R5` 的既有文档漂移 | 与现有生产代码（`RiskOverviewPage.tsx:492-499`）及既有单测（`ssr-shells.test.tsx:1432-1467`）一致，避免破坏合法入口 | `openspec/specs/web/risk-overview-dashboard/spec.md`、`RiskOverviewPage.tsx` |
| D-11 | 显式剔除全部 15 项原型演示控件（角色视角切换、“变径一号”页脚、演示工程项、`window.RF_DATA`、模拟补证、硬编码日期/姓名、蓝图占位页等） | 守住生产安全、脱敏与真实会话边界 | 全站 `apps/web/src` |
| D-12 | 沿用桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放及 `<= 1180px` 导航自动折叠验收，不扩大为移动端适配承诺 | 与 `DS-R5`、`web-shell-interaction-primitives` 和 `AGENTS.md` §4.6 一致 | `AppShell.css`、`global.css`、浏览器验收 |

## 跨阶段公共契约

本节契约由 `ui-01-design-shell-and-overview` 定死，后续 `ui-02`～`ui-05` **只引用不重定义**：

1. **生产语义令牌表（`D-01`，源文件 `apps/web/src/theme/tokens.css`）**：
   - 表面与边框：`--page-bg` (`#f7f7f8`)、`--card` (`#ffffff`)、`--surface-subtle` (`#fbfbfc`)、`--surface-muted` (`#f2f3f5`)、`--border` (`#e4e4e7`)、`--border-strong` (`#d4d4d8`)。
   - 文本：`--text` (`#18181b`)、`--text-2` (`#52525b`)、`--text-3` (`#71717a`)。
   - 强调与业务状态：`--blue` (`#2166d1`)、`--blue-hover` (`#1a54b0`)、`--blue-soft` (`#eaf1fc`)、`--blue-border` (`#bfd5f7`)、`--success`/`--success-soft`/`--success-border`、`--review`/`--review-soft`/`--review-border`、`--warn-amber`/`--warn-amber-soft`/`--warn-amber-border`、`--error`/`--error-soft`/`--error-border`。
   - 风险四级正序令牌：`--risk-{1..4}-{solid|text|soft|border}`（ordinal 1 低→4 重大），禁止任何业务页硬编码色值或反向引用。
   - 几何与排版：`--topbar-height: 44px`、`--scope-height: 42px`、`--nav-width: 196px`、`--nav-width-compact: 56px`、`--dock-width: 356px`、`--control-height: 32px`、`--space-1..7`、`--radius-sm/md/lg/full`、`--shadow-popover`、`--shadow-dialog`。
2. **共享页面框架与通用视觉类（`D-02`, `D-04`，源文件 `apps/web/src/theme/global.css` 及 `components/`）**：
   - 所有业务页主内容容器位于 `AppShell` 主列内（最大内容宽 `1220px`，内边距 `20px 24px 32px`），保持唯一 `<h1>` 主标题。
   - 共享基础组件公开接口：`Card`、`KpiCard`、`DataTable`（无客户端分页）、`RiskBadge`（色点+边框+`presentRiskLevel`）、`StatusTag`（支持 `success`/`running`/`review`/`warn`/`failed`/`neutral`）、`SectionTabs`（页内二级页签对齐原型 `.rf-subtabs`）、`TechnicalDetails`（唯一逐层展开依据组件）、`ConfirmButton` + `CommandConfirmationDialog`（唯一写确认与 Toast 通道）、`PageStateView`（七态）、`Icon`（线性 24×24 SVG 扩展集）。
3. **单一主导航与唯一规范地址表（`D-02`, `D-03`）**：
   - `apps/web/src/app/pageAddressTable.ts` 保持 17 页唯一规范地址与所有子路由，下游 change 不新增旧别名或第二套导航栏；页内二级页签统一通过 URL query 或已登记子路由表达。
   - 页面级「设为当前范围」动作唯一经 `useScopeAction()` 派发，页面内禁止新增工程/评估单元/本次工序选择器。
4. **权限与确认边界（`D-05`, `D-07`, `D-11`）**：
   - 所有操作可用性严格遵循四态（可执行 / 原生禁用无权限 / 业务状态不可用 / 不可披露隐藏），一切写操作经 `ConfirmButton` / `CommandConfirmationDialog` 提交。

## 文件变化

| 动作 | 文件路径（相对 `D:\Workspace\Code\JavaScript\RiskFlow`） | 目的 |
| --- | --- | --- |
| 修改 | `apps/web/src/theme/tokens.css` | 更新中性/状态/风险四级正序四层令牌、壳层几何尺寸（`44/42/196/56/356/32px`）、统一排版刻度与阴影令牌 |
| 修改 | `apps/web/src/theme/global.css` | 对齐原型页面容器（`max-width: 1220px`）、焦点环、表单控件、按钮/芯片与通用辅助布局样式 |
| 修改 | `apps/web/src/theme/DesignSystemProvider.tsx`、`apps/web/src/charts/types.ts`、`apps/web/src/theme/riskPresentation.ts` | 按正序 `--risk-{1..4}-*` 解析 `levelPalette`/`levelForegroundPalette`/`levelSolidPalette`/`levelBorderPalette`，保持 `presentRiskLevel` 映射与未定义回退 |
| 修改 | `apps/web/src/components/RiskBadge.tsx` & `.css`、`StatusTag.tsx` & `.css`、`Card.tsx` & `.css`、`KpiCard.tsx` & `.css`、`DataTable.tsx` & `.css`、`ModeSwitch.tsx`、`SectionTabs.tsx` & `.css`、`TechnicalDetails.tsx` & `.css`、`icons.tsx` | 升级共享基础组件视觉与图标集，同步修正 `KpiCard.css` 的风险令牌引用 |
| 修改 | `apps/web/src/pages/WarningDetailPage.css` | 仅同步第 64 行旧 `--risk-1` 令牌引用为 `--risk-4-solid`，防止风险色反转 |
| 修改 | `apps/web/src/shared/CommandConfirmationDialog.tsx` & `.css`、`apps/web/src/components/ConfirmButton.tsx` | 对齐原型 `.rf-dialog` 居中确认视觉，保持冻结快照、高影响勾选与 Toast 语义 |
| 修改 | `apps/web/src/shell/navigation.ts`、`NavGroups.tsx`、`AppShell.tsx`、`AppShell.css`、`ScopeRibbon.tsx`、`app/App.tsx`、`app/pageAddressTable.ts`（仅如需对齐治理组呈现顺序，保持全部路由与 ID 不变） | 移除 `.app-stages` 横排条并合并入左侧「日常主线」组、更新顶栏与 `196px/56px/356px` 壳层网格、为范围条新增只读锁定态/「回到全部范围」与非最新修订提示条 |
| 修改 | `apps/web/src/shell/SearchPanel.tsx` & `.css`、`shell/dock/RightDock.tsx`、`shell/dock/TodoPanel.tsx`、`agent/AgentDock.css` | 对齐居中宽幅搜索面板与 `356px` 停靠区卡片样式，保留五类搜索与四来源独立只读待办 |
| 修改 | `apps/web/src/pages/RiskOverviewPage.tsx` & `.css`、`RiskOverviewCharts.tsx` | 重构 S1 工程全局看板四区：4 项真实来源独立 KPI、空间×工序范围定位网格、下半区双栏（待处理摘要 + 冻结矩阵受控 SVG 环形图与最近结论）及按需展开专业区 |
| 新增 | `apps/web/src/pages/OverviewUnitDrawer.tsx` & `.css` | 480px 轻量单单元范围侧抽屉（只呈现真实登记/缺失资料与按需单单元风险摘要 + 规范跳转，关闭回焦） |
| 修改 | `apps/web/test/design-system.test.tsx`、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/view-mode.test.tsx`、`apps/web/test/routing-context-actions.test.ts` | 同步更新正序风险令牌断言、单一左侧导航断言（移除 `.app-stages` 依赖）、范围条锁定/清空与历史修订提示断言及 S1 范围定位网格断言 |

## 验证与风险

- **最小必要验证**：
  - 单元测试：`pnpm vitest run apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts apps/web/test/scope-ribbon-options.test.ts apps/web/test/business-routes.test.ts apps/web/test/focus.test.ts apps/web/test/confirmation.test.ts`
  - 静态与构建：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
  - 浏览器与缩放验证（真实构建与 Chromium）：`pnpm test:browser` 中 `ui-restoration` 与壳层/总览路径（受宿主环境约束，按实跑结果在 `delivery.md` 登记）。
- **主要风险与缓解**：
  1. **风险色倒序替换遗漏**：通过全仓检索 `--risk-` 已确认仅 5 处引用，随 `IP-01` 一次性更新并用 `design-system.test.tsx` 锁定 ordinal 1=绿、ordinal 4=红。
  2. **既有测试对 `.app-stages` 或旧导航标签的依赖**：`IP-03` 同步核查 `ssr-shells.test.tsx` 与 `business-routes.test.ts`，保持 `data-navigation` 总数、17 页地址表与 `aria-label="业务导航"` 稳定。
  3. **S1 范围定位网格误发 N×M 请求**：`IP-07` 严禁在网格渲染期循环请求各单元；仅当用户显式打开 `OverviewUnitDrawer` 时对单个选中单元发最多 1 次有界窄读（`pageSize: 5`）。
