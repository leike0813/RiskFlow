# 执行任务

```mermaid
flowchart LR
  T11["1.1 令牌与风险正序 (IP-01)"] --> T12["1.2 共享组件升级 (IP-02)"]
  T12 --> T21["2.1 单一左侧导航与壳层 (IP-03)"]
  T12 --> T22["2.2 范围条与历史修订提示 (IP-04)"]
  T12 --> T23["2.3 确认弹窗视觉升级 (IP-05)"]
  T12 --> T24["2.4 搜索与停靠区视觉升级 (IP-06)"]
  T21 --> T31["3.1 S1 全局看板重构 (IP-07)"]
  T22 --> T31
  T31 --> T32["3.2 轻量单元侧抽屉 (IP-08)"]
  T23 --> T41["4.1 回归验证与全仓检查 (IP-09)"]
  T24 --> T41
  T32 --> T41
  T41 --> T42["4.2 完成 delivery.md"]
```

## 1. 设计系统令牌与共享组件基座

- [x] 1.1 按 `IP-01` 更新 `tokens.css` 为 ordinal 正序风险四级色与新版壳层几何/中性/排版令牌，同步更新 `DesignSystemProvider.tsx`、`charts/types.ts`、`riskPresentation.ts` 及 `WarningDetailPage.css` 引用；运行 `pnpm vitest run apps/web/test/design-system.test.tsx`。
- [x] 1.2 按 `IP-02` 升级 `global.css` 及 `RiskBadge`/`StatusTag`/`Card`/`KpiCard`/`DataTable`/`ModeSwitch`/`SectionTabs`/`TechnicalDetails`/`icons.tsx` 共享基础组件（由本变更统一维护共享接口，供下游 `ui-02`～`ui-05` 消费）；运行 `pnpm vitest run apps/web/test/design-system.test.tsx`。

## 2. 全局壳层、范围条、确认原语与搜索停靠区

- [x] 2.1 按 `IP-03` 移除 `.app-stages` 横排四阶段条，合并为单一左侧分组导航（「日常主线」7 项 + 完整视图「准备与治理」7 项），更新 `AppShell` 顶栏与 `196px/56px/356px` 三栏网格及 `<= 1180px` 自动折叠；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts apps/web/test/focus.test.ts`。
- [x] 2.2 按 `IP-04` 更新 `ScopeRibbon` 为 `42px` 高度并补充只读范围锁定态芯片、「回到全部范围」快捷清空及非最新 `revision` 只读提示条与切回最新修订动作；运行 `pnpm vitest run apps/web/test/scope-ribbon-options.test.ts apps/web/test/routing-context-actions.test.ts`。
- [x] 2.3 按 `IP-05` 升级 `CommandConfirmationDialog` 居中确认弹窗视觉（与 `2.1`/`2.2` 无写入冲突，可并行），保持冻结快照、高影响勾选与 Toast 语义；运行 `pnpm vitest run apps/web/test/confirmation.test.ts`。
- [x] 2.4 按 `IP-06` 升级 `SearchPanel` 居中 `600px` 宽幅面板及 `RightDock`（`356px`）/ `TodoPanel` / `AgentDock` 样式（与 `2.3` 无写入冲突，可并行），严格保持五类检索、四来源独立只读待办与权限边界；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx`。

## 3. S1 工程全局看板与轻量单元侧抽屉

- [x] 3.1 按 `IP-07` 重构 `RiskOverviewPage` 与 `RiskOverviewCharts` 为四项真实来源独立 KPI、空间×工序范围定位网格、下半区双栏（待处理独立摘要 + 按冻结矩阵版本分组的受控 SVG 环形图与最近结论）及按需展开专业区，保留 `?tab=todo`/`?tab=runs`；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx`。
- [x] 3.2 按 `IP-08` 新增 `OverviewUnitDrawer` 480px 只读侧抽屉，呈现所选单元真实元数据、缺项资料、按需单单元最多 5 条风险窄读与规范跳转并保证关闭回焦；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx`。

## 4. 整合验证与交付记录

- [x] 4.1 按 `IP-09` 完成全套单测、静态检查、构建与依赖边界核验，并核查生产构建产物中无原型目录/外部 CDN 与演示控件残留；运行 `pnpm vitest run apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts apps/web/test/scope-ribbon-options.test.ts apps/web/test/business-routes.test.ts apps/web/test/focus.test.ts apps/web/test/confirmation.test.ts && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`（若宿主支持 Chromium/PostgreSQL 则补充运行 `pnpm test:browser`）。
- [x] 4.2 根据实际执行结果完成 `delivery.md`，核对本次完成判据、Requirement/Scenario/IP-ID 证据与桌面三窗口 100%/200% 缩放验证记录，再更新本项状态（注：所有本地单测、类型检查、Lint、格式、构建、依赖环及产物核查均已通过；因当前 Windows 宿主机无 Docker/PostgreSQL 与 X11 环境，`pnpm test:browser` 与原生缩放实机验收留待具备对应条件的环境补跑，已按用户确认勾选并归档）。

## 续做入口

- 已完成全部规划任务并按用户确认同步主规格归档；后续在具备 Docker/PostgreSQL 与 Linux X11/Chromium 的环境中补跑 `pnpm test:browser` 及桌面三窗口 100%/200% 原生缩放验收，并继续推进下游 `ui-02`～`ui-05`。
- 关键入口：`openspec/changes/ui-01-design-shell-and-overview/delivery.md`（实际验证与环境阻塞明细）、`openspec/changes/ui-01-design-shell-and-overview/design.md`（`D-01`～`D-12` 与跨阶段公共契约）、`openspec/changes/ui-01-design-shell-and-overview/implementation-plan.md`（`IP-01`～`IP-09`）。
