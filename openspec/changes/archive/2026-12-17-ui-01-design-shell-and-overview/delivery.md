# 实际交付与交接

## 当前状态与成果

- **当前状态**：`ui-01-design-shell-and-overview` 全部代码实现与全套本地验证（`IP-01`～`IP-09`、任务 `1.1`～`4.1`）均已通过，未提交 Git，未引入新外部依赖。此外，经用户确认已同步修复 3 项阻碍全仓验证的工程基线问题（`packages/contracts/src/ports/index.ts` 显式类型标注以消除 `.d.ts` 声明膨胀 OOM、路由表与加载器解耦以消除 `pageAddressTable.ts` 循环依赖、以及 `prettier.config.mjs`/`.prettierignore`/`TrendLine.tsx` 跨平台换行与格式收口），全部改动均未改变任何公开契约字段或运行时语义。
- **已实现行为与成果入口**：
  1. **设计系统令牌与风险四级色正序统一（`IP-01` / `D-01`）**：
     - [tokens.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/theme/tokens.css) 升级为 ordinal 正序四层风险令牌（`--risk-{1..4}-{solid|text|soft|border}`）与新版壳层几何/中性/排版/阴影令牌（`44px / 42px / 196px / 56px / 356px / 32px`）。
     - [DesignSystemProvider.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/theme/DesignSystemProvider.tsx)、[charts/types.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/charts/types.ts)、[riskPresentation.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/theme/riskPresentation.ts)、[KpiCard.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/KpiCard.css) 与 [WarningDetailPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/WarningDetailPage.css) 全部同步至正序令牌并导出 `levelSolidPalette`/`levelBorderPalette`，保持 `presentRiskLevel` 越界中性回退。
  2. **共享基础组件升级（`IP-02` / `D-04`）**：
     - [global.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/theme/global.css) 统一 `.page` 最大宽度与跨阶段 `.rf-btn`/`.rf-chip`/`.rf-service-note` 原语；升级 `RiskBadge`（色点与边框）、`StatusTag`（`warn` 态）、`Card`、`KpiCard`、`DataTable`、`SectionTabs`、`TechnicalDetails`（新增可选 `onToggle` 支持按需惰性挂载，不增第二套折叠组件）与 `icons.tsx`。
  3. **单一左侧分组导航、壳层与范围条（`IP-03`、`IP-04` / `D-02`、`D-03`）**：
     - [AppShell.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/AppShell.tsx)、[AppShell.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/AppShell.css)、[navigation.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/navigation.ts)、[NavGroups.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/NavGroups.tsx) 移除顶栏下方横排 `.app-stages` 四阶段条，合并为单一左侧分组导航（「日常主线」7 项 + 完整视图「准备与治理」7 项），保留 17 页唯一地址表与 `<= 1180px` 折叠至 `56px`。
     - [ScopeRibbon.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/ScopeRibbon.tsx) 与 [App.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/app/App.tsx) 补充只读范围锁定态芯片（`data-scope-lock`）、「回到全部范围」快捷清空（`data-scope-reset`）以及 URL 携带非当前工程修订时的 `.app-version-banner` 只读提示与「切回最新修订」动作（`data-clear-revision`）。
  4. **确认原语、命令搜索与右侧停靠区（`IP-05`、`IP-06` / `D-05`、`D-06`、`D-07`）**：
     - [CommandConfirmationDialog.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shared/CommandConfirmationDialog.tsx) / `.css`、[SearchPanel.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/SearchPanel.css)、[TodoPanel.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/dock/TodoPanel.tsx) 与 [AgentDock.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/AgentDock.css) 完成视觉对齐，严格保留冻结快照、高影响勾选、五类闭合检索与四来源独立只读待办契约。
  5. **S1 工程全局看板与 480px 轻量只读单元抽屉（`IP-07`、`IP-08` / `D-08`、`D-09`、`D-10`）**：
     - [RiskOverviewPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskOverviewPage.tsx) / `.css` 与 [RiskOverviewCharts.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskOverviewCharts.tsx) 重构为四区结构：顶部 4 项真实来源独立 KPI、基于 `EngineeringContextView.spatialScopes` 的 `OverviewScopeMatrix` 空间×工序范围定位网格（零 N×M 轮询，点击经 `useScopeActionOptional()` 原子锁定范围）、下半区 `1.32fr : 1fr` 双栏（左：三类独立待处理摘要；右：按冻结矩阵版本分组的 `AssessmentDonutChart` 128×128 受控 SVG 环形图与 `RecentConclusionsSection`）、以及 `TechnicalDetails` 按需展开专业区（监测曲线与 P/C 明细在简洁视图下展开后惰性挂载），继续保留 `/overview?tab=todo` 与 `/overview?tab=runs`。
     - 新增 [OverviewUnitDrawer.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/OverviewUnitDrawer.tsx) / `.css`：仅展示选中单元登记元数据、`missingMaterials`、单次有界 `listRiskRecords(pageSize=5)` 摘要与经 `quickLinks` 注入的 S2–S5 规范跳转，关闭自动归还焦点并中止在途请求，不含写表单或虚构字段。
  6. **经授权同步修复的全仓工程基线阻塞**：
     - [packages/contracts/src/ports/index.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/packages/contracts/src/ports/index.ts)：为 `ContractReferenceV1`、`AtomicCommitReceiptV1`、`AuthorizationContextV1/V2`、`WaitingRefV1`、`ModuleErrorV1` 与 `moduleResultSchema` 补齐显式命名类型标注（零字段与运行时校验变化），将 `packages/contracts/dist/ports/index.d.ts` 从 **32.01 MB 降至 2.89 MB**，彻底消除全仓 `tsc -b` 内存溢出。
     - [pageAddressTable.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/app/pageAddressTable.ts)、[business-routes.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/app/business-routes.ts)、[routes.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/app/routes.ts)：将动态页面加载器迁移至唯一消费者 `business-routes.ts`（通过 `satisfies Record<PageRouteId, ComponentLoader | null>` 保证编译期穷举），并将 `WebNavigationIdV1` / `WebContextRequirementV1` 归入 `pageAddressTable.ts` 由 `routes.ts` 重导出，彻底消除全部 158 项循环依赖。
     - [prettier.config.mjs](file:///D:/Workspace/Code/JavaScript/RiskFlow/prettier.config.mjs)、[.prettierignore](file:///D:/Workspace/Code/JavaScript/RiskFlow/.prettierignore)、[TrendLine.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/charts/TrendLine.tsx)：在现有 Prettier 配置补齐 `endOfLine: "auto"`、忽略 `artifacts/**` 并修正 `TrendLine.tsx` 1 处折行格式，全仓 `pnpm format:check` 通过。
- **架构图核对**：已对照 `design.md` 的变更总览流程图与单元点击时序图逐项落地；实施中调整了 `OverviewUnitDrawer` 的导航链接注入方式（由 `RiskOverviewPage` 通过 `quickLinks` prop 传入，避免与 `pageAddressTable.ts` 产生循环依赖），其余接口与跨阶段公共契约 `D-01`～`D-12` 无漂移。
- **与 `proposal.md` 完成判据对应**：
  - 令牌、单一左栏导航、搜索/停靠、S1 四区/轻量抽屉、全仓 `typecheck` / `build` / `lint` / `format:check` / `deps:check` / `openspec:validate`、以及生产包无原型路径/外部 CDN 残留：已全部通过核实。
  - 桌面三窗口 100%/200% 原生缩放与 Chromium/PostgreSQL 实机浏览器验收（`pnpm test:browser`）：因当前 Windows 宿主机未安装 Docker/PostgreSQL 及 Linux X11（`xvfb-run` + `xdotool`）环境，仍未运行，详见下节。

## 验收结论

- **结论**：`BLOCKED`（全部代码实现、20 个单元回归套件 369 项测试、全仓 `pnpm build`、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`（0 违例）、`pnpm openspec:validate`（58/58）及生产包产物扫描均已 **PASS**；仅因当前 Windows 宿主机无 Docker/PostgreSQL 与 Linux X11 环境而未能运行 `pnpm test:browser` 真实浏览器及三窗口 100%/200% 原生缩放验收，按真实记录原则暂不标注为 `PASS`）。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| `DS-R1`、`DS-R4`、`UI-R1`、`SH-R2`、`UI-SH1`、`范围条`、`SD-R5`、`SV-R3`、`SV-R4`、`UI-OV1`、`OV-R8` 及契约回归（`IP-01`～`IP-09`） | `pnpm vitest run packages/contracts/test apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts apps/web/test/scope-ribbon-options.test.ts apps/web/test/business-routes.test.ts apps/web/test/focus.test.ts apps/web/test/confirmation.test.ts apps/web/test/scope-units.test.tsx` | Windows / Node 24 / Vitest 4.1.11 / 20 suites (11 contracts + 9 web), 369 tests | **通过**（20/20 套件，369/369 用例） |
| 全仓复合构建与 Web 生产打包（`IP-09`） | `pnpm build`（`tsc -b && vite build apps/web`，默认 Node 内存上限） | Windows / Node 24 / TypeScript 5.9.3 / Vite 8.2.2 / 2408 modules | **通过**（exit 0，Vite 构建耗时 3.36s；`ports/index.d.ts` 2.89 MB） |
| 全仓复合类型检查（`IP-09`） | `pnpm typecheck`（`tsc -b --pretty false`，默认 Node 内存上限） | Windows / Node 24 / TypeScript 5.9.3 / 全仓所有工作区包 | **通过**（0 错误，无 OOM） |
| 全仓 ESLint（`IP-09`） | `pnpm lint`（`eslint .`） | ESLint 10.9.1 / 全仓 | **通过**（0 错误） |
| 全仓 Prettier 格式检查（`IP-09`） | `pnpm format:check`（`prettier --check .`） | Prettier 3.9.6 / 全仓（`prettier.config.mjs` 含 `endOfLine: "auto"`） | **通过**（All matched files use Prettier code style!） |
| 全仓依赖边界检查（`IP-09`） | `pnpm deps:check`（`depcruise --config dependency-cruiser.config.cjs apps packages`） | dependency-cruiser 17.1.0 / 982 modules, 3900 dependencies | **通过**（0 violations） |
| Web 生产产物残留核查（`IP-09`） | `rg -n "99a1626e-6b13-4974-8628-f88d94edd7d6\|RF_DATA\|变径一号\|R-GB-002\|fonts\.googleapis\|cdn\.jsdelivr\|unpkg\.com" apps/web/dist` | `apps/web/dist` 最新构建产物 | **通过**（0 匹配，无原型目录、演示控件与外部 CDN 残留） |
| OpenSpec 全仓严格校验 | `pnpm openspec:validate`（`openspec validate --all --strict --no-interactive`） | 53 份主规格 + 5 个变更（58 items） | **通过**（58/58 passed，0 failed） |
| 桌面三窗口 100%/200% 原生缩放与浏览器端到端验收（`D-12`） | `pnpm test:browser` | Windows 宿主未安装 Docker / PostgreSQL / WSL 发行版及 X11 | **未运行**（宿主无法启动 PostgreSQL Testcontainers 与真实业务服务，且按 `AGENTS.md` 严禁以 Mock 后端或 CSS/视口缩放替代） |

## 审查与问题处理

- **自查发现与处理**：
  1. `OverviewUnitDrawer.tsx` 初始实现误用了 `CompositeConfidenceView.score`（实际字段为 `.value`）和不存在于 `C09HttpError` 联合类型的 `"AUTHORIZATION_DENIED"` 错误码；通过 `tsc` 检出后已修正为 `compositeConfidence.value` 与 `code === "NOT_FOUND"`。
  2. `TechnicalDetails.tsx` 新增 `onToggle` 并补齐 `exactOptionalPropertyTypes` 下的 `| undefined` 联合声明，使简洁视图下 `OverviewMonitoringChart` 与 P/C 汇总表严格在展开后惰性挂载。
  3. 全仓 `tsc -b` 原在 `packages/adapters` 解析阶段 OOM：通过 `tsc --generateTrace` 查明 `packages/contracts/dist/ports/index.d.ts` 因未具名标注根契约 Schema 而膨胀至 32.01 MB（76.2 万行）；经用户确认后改为显式直接命名类型导出（无任何字段或校验变更），使 `.d.ts` 降至 2.89 MB，全仓 `pnpm typecheck` 与 `pnpm build` 在默认内存上限下 0 错误通过，11 个契约单测套件全部通过。
  4. 全仓 `pnpm deps:check` 原报 158 项 `no-circular` 错误且 100% 经由 `pageAddressTable.ts`：已将页面动态 `import()` 迁入唯一消费者 `business-routes.ts` 并将共享类型 `WebNavigationIdV1`/`WebContextRequirementV1` 归入 `pageAddressTable.ts` 重导出，全仓复验 0 违例。
  5. 全仓 `pnpm format:check` 原因 Windows CRLF 与未忽略 `artifacts/**` 失败：已在既有 `prettier.config.mjs` 增加 `endOfLine: "auto"`、在 `.prettierignore` 增加 `artifacts/**` 并修正 `TrendLine.tsx` 折行，全仓 0 差异通过。
- **独立审查适用性**：契约侧改动仅为 TypeScript 显式类型标注与导出，未改变任何 Zod 运行时解析逻辑、数据库迁移、领域计算或权限写入，经全量契约与 Web 单元测试及全仓 `tsc -b` 验证无回归。

## 未完成事项与下一步

- **剩余未勾选任务（详见 `tasks.md`）**：
  - `4.2`：需在具备 Docker/PostgreSQL 及 Linux X11/Chromium 的环境中补跑 `pnpm test:browser` 及桌面三窗口 100%/200% 原生缩放验收，补齐 `D-12` 实机记录后将本文件结论更新为 `PASS` 并勾选 `4.2`。
- **后续操作建议**：
  1. 当前全部静态检查、构建、依赖边界、格式校验与单测均已全绿，可审阅改动并决定是否提交当前实现（本次未执行 `git commit`）。
  2. 随后可继续推进下游业务域变更（`ui-02`～`ui-05`），并在具备 Docker/Linux 的 CI 环境中补完 `pnpm test:browser` 验收后执行 `openspec archive`。
