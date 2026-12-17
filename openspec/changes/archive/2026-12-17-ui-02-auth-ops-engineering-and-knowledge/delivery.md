# 实际交付与交接

## 当前状态与成果

- **当前状态**：`ui-02-auth-ops-engineering-and-knowledge` 全部代码实现（`IP-01`～`IP-10`，任务 `1.1`～`5.1`）及全套本地单元回归、静态检查、格式检查、生产构建、依赖边界、OpenSpec 严格校验与源码/产物防漂移扫描均已通过；未提交 Git，未引入新外部依赖，未触碰任何受保护文件（`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`pageAddressTable.ts`、`routes.ts`、`governanceGroups.ts` 及 `ui-03` 资料监测页面）。因当前 Windows 宿主机未安装 Docker、PostgreSQL 及 Linux X11 环境，实机浏览器验收与桌面三窗口 100%/200% 原生缩放检查未运行，任务 `5.2` 保持待续状态。
- **已实现行为与成果入口**：
  1. **共享布局原语与脱敏证据抽屉（`IP-01` / `D-04`、`D-09`）**：
     - 新增 [workspaceLayout.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/workspaceLayout.css)，统一承载第 2–3 站共享工程布局原语（`.rf-subtabs`、`.rf-guide-bar`、`.rf-table`、`.rf-split-aside`、`.rf-dir-list`、`.rf-fact-grid`、`.rf-unit-grid`、`.rf-stepper`、`.rf-compare-grid`、`.rf-gov-nav`、`.rf-gov-grid`、`.rf-dag-wrap`、`.rf-rm5-table`、`.rf-weight-bar`、`.rf-step-ol`、`.rf-k-card`），全部消费 `ui-01` 的 `tokens.css` 令牌。
     - 升级 [EvidenceDrawer.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/EvidenceDrawer.tsx) 与 [EvidenceDrawer.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/EvidenceDrawer.css) 为 480px 三段式侧抽屉与 Escape 关闭回焦，严守 `useEvidenceAccess` 唯一读面与脱敏两态，任何授权状态下均不呈现段正文原文。
  2. **AUTH 登录与首次改密（`IP-02` / `D-01`）**：
     - 重构 [LoginPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/LoginPage.tsx)、[LoginPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/LoginPage.css) 与 [ChangePasswordForm.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/ChangePasswordForm.tsx) 为顶栏 + 居中双栏工程入口壳层；保留登录非阻塞提交与代次守卫，改密严格遵循 `PASSWORD_LENGTH_V1`（8–128 字符，支持中文与空格，仅提交 `newPassword`），无 `oldPw` 与预设账号/模拟控件。
  3. **F8 系统管理五子页（`IP-03` / `D-02`）**：
     - 升级 [OperationsPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/OperationsPage.tsx)、[opsShared.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/opsShared.tsx)、[ops.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/ops.css)、[AccessPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/AccessPage.tsx)、[HealthPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/HealthPage.tsx)、[ModelVersionsPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/ModelVersionsPage.tsx) 与 [WorkflowManagementPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ops/WorkflowManagementPage.tsx)。
     - 完整保留 `SYSTEM_ACCESS_ACTIONS` 7 项受权管理命令、高影响二次勾选、非管理员安全拦截态、`HealthPage` 仅调 `health.reload()` 刷新，以及 `WorkflowManagementPage` 全部 4 类真实写能力（发布、恢复默认、停用、回滚与审计回执）。
  4. **F3 成员与授权（`IP-04` / `D-03`）**：
     - 升级 [ProjectMembersPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/ProjectMembersPage.tsx) 与 [ProjectWorkspace.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/ProjectWorkspace.css)，划分「工程成员与空间授权 / 资料访问授权」双区并补充指向 `/scope` 与 `/ops/access` 的引导条；完整保留既有授权空间创建/修订与有界续页，严禁暴露全局账号目录。
  5. **F6 工程准备四类二级承载（`IP-05`、`IP-06`、`IP-07` / `D-04`、`D-05`、`D-06`）**：
     - 升级 [ProjectNavigationGroups.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/ProjectNavigationGroups.css) 与 [ProjectContextPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/ProjectContextPage.tsx)（三列事实网格、缺项提示、历史只读标识与 `sessionStorage` 草稿保护，保持 `projectNavigation.ts` 不变）。
     - 重构 [ScopeUnitsPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/scope/ScopeUnitsPage.tsx)、[ScopeUnitsPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/scope/ScopeUnitsPage.css)、[SpatialScopeUnits.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/scope/SpatialScopeUnits.tsx) 与 [ScopeBindings.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/scope/ScopeBindings.tsx) 为左目录 + 右单元/绑定主从布局，提供「第 1 步新建授权空间 → 第 2 步空间业务修订」两步独立确认入口，完整保留既有导出与 `useScopeAction()` 原子切换。
     - 升级 [MaterialLibraryPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MaterialLibraryPage.tsx)（`/ops/materials` 与 `/scope/adoption` 卡片化，无伪造清洗队列）与 [ProjectRuleCompilationPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ProjectRuleCompilationPage.tsx) / `.css`（三步步骤条、`.rf-compare-grid` 并排原文对照与已发布/历史草稿只读态，严守 `submit-feedback`/`compile-revision`/`confirm-and-publish`，无前端条款假 CRUD）。
  6. **F2 机理与规则治理（总览 + 8 子页）（`IP-08`、`IP-09` / `D-07`、`D-08`）**：
     - 升级 [GovernanceGroupNav.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/GovernanceGroupNav.tsx)（机理组按知识底座/评估口径/规范与案例/检索分组呈现，保持 `governanceGroups.ts` 不变与 `data-governance-group` 属性）、[GovernanceWorkspacePage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/GovernanceWorkspacePage.tsx)（4 列 8 域卡片总览，单次 `readCurrentReleaseSet` 映射真实版本，不扫描全库、无空库演示切换按钮）与 [governance.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/governance.css)。
     - 升级 [ProcessModelContent.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ProcessModelContent.tsx) / [ProcessModelPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ProcessModelPage.css)，新增由真实 `nodes`/`dependencyEdges` 派生的确定性拓扑分层 SVG 有向节点图（`layoutProcessModelDag`，含环边安全回退、点击与键盘 `Enter`/`Space` 选中联动详情及证据定位），不加单条节点手填表单。
     - 升级 [MechanismLibraryPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MechanismLibraryPage.tsx) / `.css`、[RuleSetsPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RuleSetsPage.tsx) / `.css`、[IndicatorConfigurationPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/IndicatorConfigurationPage.tsx)（分节锚点与权重 `.rf-weight-bar` 占比条）、[AssessmentConfigurationImport.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AssessmentConfigurationImport.tsx)、[RiskMatrixPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskMatrixPage.tsx) / `.css`（动态维度交互矩阵 + 所选单元格口径面板，不硬编码 5×5 或伪造实时落点）、[MeasureLibraryPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MeasureLibraryPage.tsx) / `.css`（`.rf-step-ol` 编号步骤卡片）、[StandardLibraryPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/StandardLibraryPage.tsx) 与 [CaseLibraryPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/CaseLibraryPage.tsx)。
  7. **关键可观察行为测试补充（`IP-10`）**：
     - 在 [ssr-shells.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/ssr-shells.test.tsx) 新增 4 项行为测试，覆盖 `ChangePasswordForm` 真实长度契约与无 `oldPw`/演示控件、`EvidenceAccessBody` 定位摘要与脱敏两态无原文、`ProcessModelContent` 真实 SVG 有向图与环边回退无手填表单、`MatrixGrid` 动态非 5×5 维度与单元格口径面板。
- **架构图核对**：已对照 `design.md` 的变更总览流程图及 F6 两步独立空间创建 / 规则编制三步时序图逐项落地；所有共享令牌与基础组件直接消费 `ui-01` 公共契约 `D-01`～`D-12`，无契约漂移。
- **与 `proposal.md` 完成判据对应**：
  - AUTH 双栏入口与真实密码契约、F8 五子页 7 项命令与工作流完整写能力、F3 无全局账号目录与引导条、F6 四类承载与两步独立建区段、F2 8 域卡片/SVG 工序图/动态矩阵/其余七子页及脱敏证据抽屉、全仓静态检查/构建/依赖边界/OpenSpec 校验与无 16 项演示控件残留：均已通过核实。
  - 桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放与真实 Chromium/PostgreSQL 浏览器验收（`pnpm test:browser`）：因宿主机缺少 Docker/PostgreSQL 及 Linux X11 未运行，详见下节。

## 验收结论

- **结论**：`BLOCKED`（全部代码实现、8 个单元回归套件 159 项测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm build`、`pnpm deps:check`（0 违例）、`pnpm openspec:validate`（57/57）及源码/构建产物无演示控件与外链残留扫描均已 **PASS**；仅因当前 Windows 宿主机无 Docker/PostgreSQL 与 Linux X11 环境而未能执行 `pnpm test:browser` 中 `engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts` 及桌面三窗口 100%/200% 原生缩放实机验收，按真实记录原则暂不标注为 `PASS`）。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| AUTH、F8、F3、F6、F2、`EvidenceDrawer` 与全部既有导出回归（`IP-01`～`IP-10`） | `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/scope-units.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/project-rule-compilation.test.tsx apps/web/test/business-routes.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts` | Windows / Node 24 / Vitest 4.1.11 / 8 suites, 159 tests（含 4 项新增 `ui-02` 行为用例，合成夹具） | **通过**（8/8 套件，159/159 用例） |
| 全仓 Prettier 格式检查（`IP-10`） | `pnpm format:check` | Prettier 3.9.6 / 全仓 | **通过**（All matched files use Prettier code style!） |
| 全仓复合类型检查（`IP-10`） | `pnpm typecheck`（`tsc -b --pretty false`） | Windows / Node 24 / TypeScript 5.9.3 / 全仓 | **通过**（0 错误） |
| 全仓 ESLint（`IP-10`） | `pnpm lint`（`eslint .`） | ESLint 10.9.1 / 全仓 | **通过**（0 错误） |
| 全仓构建与 Web 生产打包（`IP-10`） | `pnpm build`（`tsc -b && vite build apps/web`） | Windows / Node 24 / Vite 8.2.2 / 2409 modules | **通过**（exit 0，Vite 构建耗时 3.64s） |
| 全仓依赖边界检查（`IP-10`） | `pnpm deps:check`（`depcruise --config dependency-cruiser.config.cjs apps packages`） | dependency-cruiser 17.1.0 / 983 modules, 3914 dependencies | **通过**（0 violations） |
| OpenSpec 全仓严格校验 | `pnpm openspec:validate`（`openspec validate --all --strict --no-interactive`） | 53 份主规格 + 4 个变更（57 items） | **通过**（57/57 passed，0 failed） |
| 源码与生产产物 16 项演示控件/外链残留核查（`IP-10`） | `rg -n '广白\|芳白\|变径一号\|陈工\|赵工\|林工\|周工\|auth-pick-account\|auth-switch-mode\|auth-simulate-expired\|f8-toggle-acc-status\|f8-toggle-proj-status\|f6-test-expired-draft\|clean-simulate-recover\|f2-toggle-empty\|rule-resolve-issue\|oldPw' apps/web/src` 与 `rg -n '99a1626e-6b13-4974-8628-f88d94edd7d6\|RF_DATA\|变径一号\|广白\|芳白\|陈工\|赵工\|fonts\.googleapis\|cdn\.jsdelivr\|unpkg\.com\|auth-pick-account\|f2-toggle-empty' apps/web/dist` | `apps/web/src` 与 `apps/web/dist` 最新构建产物 | **通过**（均为 0 匹配） |
| 实机浏览器与三窗口 100%/200% 原生缩放验收（`RAB-U-S06`、`PJ-S04`～`PJ-S20` 等） | `pnpm test:browser`（`engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts` 及原生缩放） | Windows 宿主机未安装 Docker / PostgreSQL / X11（`Get-Command docker`、`Get-Command psql` 均为空） | **未运行**（按 `AGENTS.md` 禁止以 Mock 后端或 CSS/视口缩放冒充实机终态与原生缩放） |

## 审查与问题处理

- **自查发现与处理**：
  1. `GovernanceWorkspacePage.tsx` 与 `GovernanceGroupNav.tsx` 初版将检索结果路径写为 `/identification/retrieval` 且误引了不存在的 `../shared/page-state`；通过 `tsc -b` 检出后已修正为真实路径 `/identification/retrieval-result` 并改用 `ReturnType<typeof usePageQuery<readonly ReleaseSetMemberView[]>>["state"]` 类型推导。
  2. `RiskMatrixPage.tsx` 初版将 `bandIntervalText` 的 `lower`/`upper` 标注为 `number`（实际 `MatrixBandView` 为十进制字符串），且 `RiskMatrixPage.css` 残留的 `.kmx-grid` 规则覆盖了 `.rf-rm5-table` 间距与单元格去边框样式；已同步修正为 `string | number` 与精准样式选择器。
  3. `ssr-shells.test.tsx` 新增的 `EvidenceAccessBody` 测试初版缺少 `EngineeringProvider` 上下文且夹具字段名不匹配 `EvidenceAccessItemView`；已补齐上下文与契约一致夹具并全绿通过。
  4. `prettier --check .` 检出 11 个本次改动文件存在折行/缩进格式差异；已全部通过内置文件编辑修正，全仓 `pnpm format:check` 0 差异通过。
- **独立审查适用性**：本次改动仅限 `apps/web` 前端表现层与单测，不涉及后端端口、数据库迁移、契约 Schema、权限判定逻辑或确定性领域计算；所有写命令均继续走既有 `CommandConfirmationDialog`、预期版本与服务端授权路径，经全套单测与全仓静态/依赖校验无回归。

## 未完成事项与下一步

- **剩余未勾选任务（详见 `tasks.md`）**：
  - `5.2`：需在具备 Docker/PostgreSQL 及 Linux X11/Chromium 的环境中补跑 `pnpm test:browser` 中 `engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts` 与桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放验收，补齐实机证据后将本文件结论更新为 `PASS` 并勾选 `5.2`。
- **后续操作建议**：
  1. 当前全部实现、8 套单元回归、静态检查、格式检查、生产构建与依赖边界校验均已通过，可审阅当前改动并决定是否提交（本次未执行 `git commit`）。
  2. 待具备 Docker/Linux 环境补完浏览器实机与原生缩放验收后，即可执行 `ui-02` 归档并按序推进后续 `ui-03`～`ui-05` 变更。
