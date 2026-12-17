# 执行任务

```mermaid
flowchart LR
  T11["1.1 共享布局原语与证据抽屉 (IP-01)"] --> T12["1.2 AUTH 登录与改密 (IP-02)"]
  T11 --> T21["2.1 F8 系统管理五子页 (IP-03)"]
  T11 --> T22["2.2 F3 成员与授权 (IP-04)"]
  T11 --> T31["3.1 F6 工程上下文与导航 (IP-05)"]
  T31 --> T32["3.2 F6 评估单元与两步建区段 (IP-06)"]
  T31 --> T33["3.3 F6 公共采用与规则编制 (IP-07)"]
  T11 --> T41["4.1 F2 总览/分组导航/工序SVG图 (IP-08)"]
  T41 --> T42["4.2 F2 其余七子页重构 (IP-09)"]
  T12 --> T51["5.1 全量回归与无演示控件核查 (IP-10)"]
  T21 --> T51
  T22 --> T51
  T32 --> T51
  T33 --> T51
  T42 --> T51
  T51 --> T52["5.2 完成 delivery.md"]
```

## 1. 共享布局原语、证据抽屉与 AUTH 入口

- [ ] 1.1 按 `IP-01` 新增 `apps/web/src/pages/workspaceLayout.css`（消费 `ui-01` 的 `D-01`/`D-04` 令牌与组件）并升级 `EvidenceDrawer.tsx` & `.css` 为 480px 三段式侧抽屉视觉与 Escape 关闭，严格保留 `evidence-access` 脱敏两态且绝不呈现段正文原文；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx`。
- [ ] 1.2 按 `IP-02` 重构 `LoginPage.tsx`、`LoginPage.css`、`ChangePasswordPage.tsx` 与 `ChangePasswordForm.tsx` 为双栏工程入口壳层，严格沿用 `PASSWORD_LENGTH_V1`（8–128 字符，无 `oldPw` 与预设账号/模拟控件）；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx`。

## 2. F8 系统管理与 F3 成员授权（写入无重叠，可并行）

- [ ] 2.1 按 `IP-03` 升级 `pages/ops/` 全部页面（`OperationsPage`/`opsShared`/`AccessPage`/`HealthPage`/`ModelVersionsPage`/`WorkflowManagementPage`），保留 7 项真实管理命令、非管理员安全拦截与 `WorkflowManagementPage` 全部真实写能力（发布/恢复默认/停用/回滚），剔除原型演示按钮与虚构字段；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts`。
- [ ] 2.2 按 `IP-04` 重构 `ProjectMembersPage.tsx`、`ProjectMembershipForm.tsx` 为成员空间授权与资料访问授权双区并补充指向 `/scope` 与 `/ops/access` 的引导条，保留既有授权空间维护与有界续页，严禁暴露全局账号目录；运行 `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/engineering-bindings.test.tsx`。

## 3. F6 工程准备四类二级承载

- [ ] 3.1 按 `IP-05` 升级 `ProjectNavigationGroups` 与 `ProjectContextPage`（三列事实网格、缺项提示与两列修订表单，保留 `projectNavigation.ts` 导出、`sessionStorage` 草稿与历史只读）；运行 `pnpm vitest run apps/web/test/scope-units.test.tsx`。
- [ ] 3.2 按 `IP-06` 重构 `ScopeUnitsPage`、`SpatialScopeUnits` 与 `ScopeBindings` 为左目录 + 右单元/绑定主从布局，增设“第 1 步新建授权空间 → 第 2 步空间业务修订”两步独立确认入口，保留全部既有导出与 `useScopeAction()` 原子切换（与 `3.3` 无写入重叠，可并行）；运行 `pnpm vitest run apps/web/test/scope-units.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/routing-context-actions.test.ts`。
- [ ] 3.3 按 `IP-07` 重构 `MaterialLibraryPage`（`/ops/materials` 与 `/scope/adoption` 卡片化，无伪造清洗队列）与 `ProjectRuleCompilationPage`（三步步骤条 + 并排原文对照 + 已发布只读态，严守 `submit-feedback`/`compile-revision`/`confirm-and-publish` 且无前端条款 CRUD，与 `3.2` 无写入重叠，可并行）；运行 `pnpm vitest run apps/web/test/project-rule-compilation.test.tsx`。

## 4. F2 机理与规则治理（总览 + 8 子页）

- [ ] 4.1 按 `IP-08` 升级 `GovernanceWorkspacePage`（4 列 8 域总览卡片，仅消费 `readCurrentReleaseSet`）、`GovernanceGroupNav`（机理组分组子导航，保持 `governanceGroups.ts` 不变）与 `ProcessModelGovernancePage`/`ProcessModelContent`（基于真实 `nodes`/`dependencyEdges` 派生的 SVG 有向节点图）；运行 `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/ssr-shells.test.tsx`。
- [ ] 4.2 按 `IP-09` 升级 F2 其余 7 个子页（`MechanismLibraryPage`、`RuleSetsPage`、`IndicatorConfigurationPage`/`AssessmentConfigurationImport`、`RiskMatrixPage` 动态维度与单元格口径面板、`MeasureLibraryPage` 编号步骤、`StandardLibraryPage`、`CaseLibraryPage`），保留既有 JSON 导入/配置批次登记/草稿确认发布，不加单条草稿手填 CRUD；运行 `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx`。

## 5. 整合验证与交付记录

- [ ] 5.1 按 `IP-10` 完成全套单元回归、静态检查、生产构建与依赖边界校验，并核查生产代码中无 16 项原型演示控件与硬编码示例文案残留；运行 `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/scope-units.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/project-rule-compilation.test.tsx apps/web/test/business-routes.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`（若宿主支持 Chromium/PostgreSQL 则补充运行 `pnpm test:browser` 中 `engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts` 与原生缩放验证）。
- [ ] 5.2 根据实际执行结果完成 `delivery.md`，逐项核对完成判据、Requirement/Scenario/IP-ID 证据与桌面三窗口 100%/200% 缩放验证记录，再更新本项状态。

## 续做入口

- 前置依赖：确认 `ui-01-design-shell-and-overview` 已实施并合入基线后，再启动本变更施工。
- 下一步：确认批准规划后，从任务 `1.1` 开始按 `openspec instructions apply --change ui-02-auth-ops-engineering-and-knowledge --json` 顺序实施。
- 关键入口：`openspec/changes/ui-02-auth-ops-engineering-and-knowledge/design.md`（`D-01`～`D-10`）、`openspec/changes/ui-02-auth-ops-engineering-and-knowledge/implementation-plan.md`（`IP-01`～`IP-10`）。
