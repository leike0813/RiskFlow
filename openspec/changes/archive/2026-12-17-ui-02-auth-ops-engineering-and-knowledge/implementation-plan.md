# Implementation Plan

## 1. 实施基线与权威来源

- **固定 Base Commit**：`71707c9c518ad0cdee3b14f13470bf5e1100fe96`
- **基线工作树状态**：干净（无未提交改动）
- **直接依赖 Change**：`ui-01-design-shell-and-overview`（须先落地其 `D-01`～`D-12` 跨阶段公共契约：正序风险四级色令牌、壳层几何、共享基础组件与单一左侧导航）
- **权威规格与设计决策**：
  - `openspec/changes/ui-02-auth-ops-engineering-and-knowledge/specs/web/engineering-and-knowledge-ui/spec.md`
  - `openspec/changes/ui-02-auth-ops-engineering-and-knowledge/specs/web/agent-audit-and-operations-ui/spec.md`
  - `openspec/changes/ui-02-auth-ops-engineering-and-knowledge/design.md`（`D-01`～`D-10`）
  - `openspec/changes/ui-01-design-shell-and-overview/design.md`（公共契约 `D-01`～`D-12`）
- **权威原型参考（仅作视觉/交互结构参考，禁止运行时加载或导入静态数据）**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css`（L1901–L2871）
  - `...\station2.js`（L249–L2025）
  - `...\station3.js`（L147–L2214）
  - `...\data.js`（L926–L1950，仅作字段展示参考）
- **就绪判断**：本变更的全部决策、主规格独占边界、后端能力缺口与 16 项演示控件剔除清单均已闭合，在 `ui-01-design-shell-and-overview` 落地后即可按序施工。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/theme/tokens.css`（`--risk-{1..4}-*`、`--blue-*`、`--warn-amber-*`、`--shadow-popover`，来源：`ui-01-design-shell-and-overview` / `D-01`）；`apps/web/src/components/EvidenceDrawer.tsx`（`useEvidence`、`useEvidenceAccess`、`EvidenceDrawerShell`、`EvidenceAccessBody`、`EvidenceProvider`）& `EvidenceDrawer.css`；新增 `apps/web/src/pages/workspaceLayout.css` | 在 `workspaceLayout.css` 统一提供第 2–3 站共享布局类；原位升级 `EvidenceDrawer` 为 480px 三段式视觉与 Escape 关闭 | 严禁在 `EvidenceDrawer` 呈现段正文原文或绕过 `readEvidenceAccess`；不得重定义 `ui-01` 令牌 |
| IP-02 | `apps/web/src/pages/LoginPage.tsx` & `.css`、`ChangePasswordPage.tsx`、`components/ChangePasswordForm.tsx`、`api/session.ts`（`useSession`、`sessionReturnTarget`）、`api/http.ts:94`（`SessionChangePasswordInputV1`） | 重构双栏工程入口壳层与会话失效提醒，保留非阻塞登录提交与 8–128 字符长度校验 | 不得新增 `oldPw` 字段、大小写强制规则、测试账号一键填入、体验切换或模拟过期按钮 |
| IP-03 | `apps/web/src/pages/ops/{OperationsPage.tsx,opsShared.tsx,ops.css,AccessPage.tsx,HealthPage.tsx,ModelVersionsPage.tsx,WorkflowManagementPage.tsx}`、`pages/project/ProjectOpeningForm.tsx`、`components/SectionTabs.tsx`（来源：`ui-01-design-shell-and-overview` / `D-04`）、`shared/CommandConfirmationDialog.tsx`（来源：`ui-01-design-shell-and-overview` / `D-05`） | 升级 5 子页二级页签、台账表、主从分栏与表单网格；保留 7 项命令、`ProjectOpeningForm` 草稿与 `WorkflowManagementPage` 全部写命令 | 不得退化工作流管理为只读表；不得添加 `enable-account`/`resume-project`/部门/延迟/假核检或角色切换演示按钮 |
| IP-04 | `apps/web/src/pages/project/{ProjectMembersPage.tsx,ProjectMembershipForm.tsx,ProjectWorkspace.css}`、`api/engineeringWorkspace.ts`（`listWorkspaceMemberships`、`listWorkspaceSpatialScopes`、`listWorkspaceMemberOptions`、`prepareWorkspaceAccessCommand`） | 组织为成员与空间授权 / 资料访问授权双区与顶部真实引导条，保留既有授权空间创建/修订与有界续页 | 不得向工程侧暴露全局账号目录或提供新增非成员表单；不得删除既有 `create-spatial-scope`/`revise-spatial-scope` 入口 |
| IP-05 | `apps/web/src/pages/project/{ProjectContextPage.tsx,projectNavigation.ts,ProjectNavigationGroups.tsx,ProjectNavigationGroups.css}`、`components/SectionTabs.tsx`（来源：`ui-01-design-shell-and-overview` / `D-04`） | 升级工程准备二级页签与工程上下文三列事实网格、缺项提示和草稿表单 | 不得修改 `projectNavigation.ts` 规范地址导出；不得加入模拟会话超时演示按钮；历史修订保持只读 |
| IP-06 | `apps/web/src/pages/scope/{ScopeUnitsPage.tsx,ScopeUnitsPage.css,SpatialScopeUnits.tsx,ScopeBindings.tsx}`、`app/ScopeActionProvider.tsx`（`useScopeAction`，来源：`ui-01-design-shell-and-overview` / `D-03`）、`api/unitMaintenance.ts` | 重构左区段目录 + 右单元/绑定主从分栏；增设两步独立确认的新建空间区段流程（先授权空间、后业务修订） | 不得假造跨模块原子事务；不得改名或破坏 `unitRowsFor`/`currentScopeActionV1`/`UnitCard`/`ProcessModelSectionBody`/`scopeProcessDraftKeyV1`/`unitBindingConfirmationContentV1` 等导出；不得新增页内范围选择器 |
| IP-07 | `apps/web/src/pages/MaterialLibraryPage.tsx`、`ProjectRuleCompilationPage.tsx` & `.css`、`SourceDocumentContent.tsx`、`api/materials.ts`、`api/projectRules.ts` | `/ops/materials` 与 `/scope/adoption` 卡片化升级（无伪造清洗队列）；`/scope/rules` 新增三步步骤条与并排原文对照，保留全部编译命令与导出 | 不得编造公共资料清洗队列与重登恢复演示横幅；不得新增前端条款 CRUD 或点击标绿 issue 按钮 |
| IP-08 | `apps/web/src/pages/{GovernanceWorkspacePage.tsx,GovernanceGroupNav.tsx,governanceGroups.ts,knowledgeShared.tsx,governance.css,ProcessModelGovernancePage.tsx,ProcessModelContent.tsx,ProcessModelPage.css}`、`api/operations.ts`（`readCurrentReleaseSet`） | F2 分组子导航 + 4 列 8 域总览卡片（仅消费 `readCurrentReleaseSet`）；`ProcessModelContent` 增加基于真实 `nodes`/`dependencyEdges` 的 SVG 有向节点图 | 不得扫描全库算条目总数/草稿数；不得渲染空库切换演示按钮；不得破坏 `governanceGroups.ts` 与 `knowledgeShared.tsx` 既有导出 |
| IP-09 | `apps/web/src/pages/{MechanismLibraryPage.*,RuleSetsPage.*,IndicatorConfigurationPage.tsx,AssessmentConfigurationImport.tsx,RiskMatrixPage.*,MeasureLibraryPage.*,StandardLibraryPage.tsx,CaseLibraryPage.tsx}`、`theme/riskPresentation.ts`（`presentRiskLevel`，来源：`ui-01-design-shell-and-overview` / `D-01`）、`components/RiskBadge.tsx`（来源：`ui-01-design-shell-and-overview` / `D-04`） | 升级 7 子页卡片、工程台账、权重占比条、动态维度交互风险矩阵与编号措施步骤，保留 JSON 首版导入、配置组批次登记与草稿发布 | 不得硬编码 5×5 风险矩阵或伪造实时风险落点；不得新增单条草稿手填 CRUD 表单；不得混算两类阈值 |
| IP-10 | `apps/web/test/{governance-groups.test.ts,scope-units.test.tsx,engineering-bindings.test.tsx,project-rule-compilation.test.tsx,ssr-shells.test.tsx,business-routes.test.ts,view-mode.test.tsx,routing-context-actions.test.ts}` | 验证全部既有单测零回归并补充关键可观察行为断言；检查生产代码无原型硬编码与演示控件 | 不断言大段文案、空白符、HTML 细节或内部实现顺序 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 横切视觉基座与 `证据抽屉必须经 evidence-access 呈现脱敏两态` | `apps/web/src/pages/workspaceLayout.css`（新增）；`apps/web/src/components/EvidenceDrawer.tsx`（`EvidenceDrawerShell`、`EvidenceAccessBody`、`EvidenceProvider`）& `.css` | 参照原型 `styles.css:1906-2871` 新增共享布局类并全部消费 `ui-01` 令牌（`D-01`）；升级 `EvidenceDrawer` 为 480px 三段式侧抽屉与 Escape 关闭回焦 | `useEvidenceAccess` 唯一读面、脱敏两态及严禁展示段正文原文不变量；`data-drawer` 与 `data-evidence-state` 属性 |
| IP-02 | 1.2 | `会话与工程上下文必须显式且可切换`（`未登录访问业务页`、`登录与首次改密沿用真实长度契约`） | `apps/web/src/pages/LoginPage.tsx`、`LoginPage.css`、`ChangePasswordPage.tsx`、`components/ChangePasswordForm.tsx` | 参照原型 `styles.css:2274-2394`、`station2.js:249-422` 重构为顶栏+居中双栏工程入口；改密页显示 8–128 字符实时长度校验状态条与双次密码一致提示；剔除预设账号列表与模拟控件 | `LoginPage` 非阻塞提交与会话代次守卫；`SessionChangePasswordInputV1` 仅提交 `newPassword`；`input[name="newPassword"]` 与 `sessionReturnTarget` |
| IP-03 | 2.1 | `最小系统管理必须使用当前服务端身份`（4 Scenario）、`系统管理员从账号目录添加工程成员`（`从已创建账号授予工程访问`） | `apps/web/src/pages/ops/{OperationsPage.tsx,opsShared.tsx,ops.css,AccessPage.tsx,HealthPage.tsx,ModelVersionsPage.tsx,WorkflowManagementPage.tsx}` | 参照原型 `styles.css:1906-2186`、`station2.js:427-918` 升级常驻 `.rf-subtabs`、安全拦截面板、台账表、主从分栏与表单网格；`HealthPage` 补“刷新状态”按钮调 `health.reload()`；`WorkflowManagementPage` 保留 4 类写操作并升级卡片/编辑区排版 | `SYSTEM_ACCESS_ACTIONS` 7 项命令边界、`HIGH_IMPACT_ACTIONS` 二次勾选、`ProjectOpeningForm` 草稿保持、工作流 `publish`/`restore-default`/`deactivate`/`rollback` 与审计回执、备份恢复已移除 |
| IP-04 | 2.2 | `PJ-R2`（`PJ-S07`–`PJ-S09`） | `apps/web/src/pages/project/{ProjectMembersPage.tsx,ProjectMembershipForm.tsx,ProjectWorkspace.css}` | 参照原型 `styles.css:1964-2186`、`station2.js:972-1379` 将成员与空间授权、资料访问授权（左目录+右勾选网格）分为清晰页内双区，顶部增加前往 `/scope` 与 `/ops/access` 的引导条 | 不暴露全局账号目录；保留既有 `create-spatial-scope`/`revise-spatial-scope` 表单与 `确认新建授权空间` 按钮；保留 `useWorkspaceDirectory` 游标续页 |
| IP-05 | 3.1 | `PJ-R1`（`PJ-S04`–`PJ-S06`）、`PJ-R5`（`PJ-S14`–`PJ-S16`） | `apps/web/src/pages/project/{ProjectContextPage.tsx,ProjectNavigationGroups.tsx,ProjectNavigationGroups.css}` | 参照原型 `styles.css:1906-1989, 2114-2216`、`station2.js:1381-1595` 升级 F6 二级页签样式、工程上下文三列事实网格、缺项醒目提示与两列修订表单 | `projectNavigation.ts` 全部导出与规范地址；`projectRevisionDraftKeyV1` 草稿隔离；历史修订只读保护与 `notifyProjectDirectoryChanged` |
| IP-06 | 3.2 | `PJ-R1`、`PJ-R6`（`PJ-S17`–`PJ-S20`、`空词表下的工序登记`） | `apps/web/src/pages/scope/{ScopeUnitsPage.tsx,ScopeUnitsPage.css,SpatialScopeUnits.tsx,ScopeBindings.tsx}` | 参照原型 `styles.css:2050-2250`、`station2.js:1596-2003` 重构左区段目录 + 右单元/绑定详情主从布局；在 F6 单元区增设「第 1 步新建授权空间（`create-spatial-scope`）→ 第 2 步登记业务修订（`prepareEngineeringWorkspaceRevision`）」两步独立确认入口 | `unitRowsFor`/`currentScopeActionV1`/`UnitCard`/`ProcessModelSectionBody`/`scopeProcessDraftKeyV1`/`readScopeProcessDraftV1`/`spatialScopeLabelV1`/`unitBindingConfirmationContentV1`/`unitBindingRelationLabelV1` 全部导出与契约；禁止假原子提交与页内范围选择器 |
| IP-07 | 3.3 | `PJ-R5`、`UI-MR01`（`UI-MS01`, `UI-MS05`）、`RAB-U02`（`RAB-U-S03`–`RAB-U-S09`） | `apps/web/src/pages/MaterialLibraryPage.tsx`、`ProjectRuleCompilationPage.tsx`、`ProjectRuleCompilationPage.css` | 参照原型 `styles.css:2431-2586`、`station3.js:147-245, 374-887`：① `MaterialLibraryPage`（`/ops/materials` 与 `/scope/adoption`）卡片化重构并保留原命令与翻页，不加清洗队列；② `ProjectRuleCompilationPage` 新增三步步骤条与 `.rf-compare-grid` 并排原文对照面板、已发布只读版本视图 | `MaterialLibraryPage` 与 `ProjectRuleCompilationPage` 全部既有导出（如 `compilationConfirmAction`、`compilationScopeSelection`、`frozenProcessNodeLabel`、`prepareMaterialAdoptionWithdrawal`）；严格走 `submit-feedback`/`compile-revision`/`confirm-and-publish`，无前端条款 CRUD |
| IP-08 | 4.1 | `工序模型页必须呈现已发布模型与证据定位`、`GV-R1`（`GV-S02`, `GV-S03`）、`GV-R2`（`GV-S04`） | `apps/web/src/pages/{GovernanceWorkspacePage.tsx,GovernanceGroupNav.tsx,knowledgeShared.tsx,governance.css,ProcessModelGovernancePage.tsx,ProcessModelContent.tsx,ProcessModelPage.css}` | 参照原型 `styles.css:2589-2707`、`station3.js:889-1241`：① `GovernanceGroupNav` 对机理组渲染分组子导航条（保留 `data-governance-group`）；② `GovernanceWorkspacePage` 改 4 列 8 域卡片并仅映射 `readCurrentReleaseSet` 版本；③ `ProcessModelContent` 新增由真实 `nodes`/`dependencyEdges` 派生的交互式 SVG 有向节点图（键盘+点击联动高亮与定位） | `governanceGroups.ts` 全部导出与 `governance-groups.test.ts` 断言；不扫描全库计算总数；无空库切换演示按钮；无单条节点手填草稿表单；保留 JSON 导入与发布确认 |
| IP-09 | 4.2 | `知识治理四页必须呈现列表、详情与版本事实`、`GV-R2`（`GV-S05`）、`GV-R3`（`GV-S06`, `GV-S07`） | `apps/web/src/pages/{MechanismLibraryPage.*,RuleSetsPage.*,IndicatorConfigurationPage.tsx,AssessmentConfigurationImport.tsx,RiskMatrixPage.*,MeasureLibraryPage.*,StandardLibraryPage.tsx,CaseLibraryPage.tsx}` | 参照原型 `styles.css:2710-2848`、`station3.js:1344-2167`：升级风险源/规范/案例 `.rf-k-card` 卡片与字段网格、评分规则双页签台账、指标配置分节+权重 `.rf-weight-bar`、动态维度交互 `MatrixGrid`（使用 `presentRiskLevel` 与右侧单元格口径说明）、措施 `.rf-step-ol` 编号步骤 | 不硬编码 5×5、不伪造矩阵实时落点；不新增单条草稿手填 CRUD；保持 `AssessmentConfigurationImport` 批次登记/逐件发布、两类阈值分离、精确深链与 `AssociatedObjects` |
| IP-10 | 5.1 | 全变更单测回归、导出兼容与无演示控件核查 | `apps/web/test/{governance-groups.test.ts,scope-units.test.tsx,engineering-bindings.test.tsx,project-rule-compilation.test.tsx,ssr-shells.test.tsx,business-routes.test.ts,view-mode.test.tsx,routing-context-actions.test.ts}` | 核对并补充动态风险矩阵、SVG 工序有向图与 F6 两步独立确认等关键行为测试；全仓检查无原型演示文案/控件泄露 | 保留全部既有权限、精确深链、缩放、确认与旧路径未找到测试 |

## 4. 调用与副作用顺序

1. **AUTH 登录与改密顺序**：`LoginPage` 经 `useSession().login` 提交 `POST /api/v1/session/login`，代次守卫仅接受最新一次登录结果；若返回受限会话跳转 `/change-password`，`ChangePasswordForm` 校验 `PASSWORD_LENGTH_V1` 与二次一致后经 `POST /api/v1/session/change-password` 仅发送 `{ newPassword }`，成功后跳回 `sessionReturnTarget(next)`。
2. **F8 运维与工作流写顺序**：页面先读取 `readSystemIdentity`，未确认 `isSystemAdministrator` 前不发起目录或健康/模型/工作流读请求；7 项管理命令与工作流 4 项命令均在人工确认后提交，口令提交/失败/关闭后立即从本地组件状态清空，不进入确认摘要。
3. **F6 两步新建空间区段顺序**：步骤 1 提交 `create-spatial-scope`（经 `CommandConfirmationDialog` 独立确认）→ 成功后刷新 `listWorkspaceSpatialScopes` 并选中新空间 → 步骤 2 填写业务字段并提交 `prepareEngineeringWorkspaceRevision`（独立确认）。若步骤 2 失败或取消，步骤 1 已登记的授权空间完整保留且可续办，绝不假称整体回滚。
4. **F6 规则编制三步顺序**：步骤 1 选择空间/工序/参考资料并准备会话取得冻结清单 → 启动 `compile-revision` → 步骤 2 在并排面板按需经 `SourceDocumentContent` 读来源正文并提交 `submit-feedback` 后再次 `compile-revision` → 步骤 3 核对就绪范围并经统一确认提交 `confirm-and-publish`，成功后刷新会话并切至只读版本视图。
5. **F2 读取与证据抽屉顺序**：`/knowledge` 根页仅调用一次 `readCurrentReleaseSet`；各子页沿 `GovernanceCatalogSection` 有界游标读取并在筛选/工程变化时取消在途请求；打开 `EvidenceDrawer` 仅发起单次 `readEvidenceAccess` 并在关闭/切换目标时 `AbortController.abort()`。

## 5. Schema、状态与持久化落实

- **不涉及**数据库表、后端迁移或 `packages/contracts` Schema 变更。
- **SSOT 落实**：
  - 治理三组路由与标题 SSOT：`apps/web/src/pages/governanceGroups.ts` → `knowledgeShared.tsx` / `GovernanceGroupNav.tsx` / `GovernanceWorkspacePage.tsx`。
  - 工程准备二级导航 SSOT：`apps/web/src/pages/project/projectNavigation.ts` → `ProjectNavigationGroups.tsx`。
  - 未提交草稿隔离持久化：沿用既有 `sessionStorage` 键（`projectRevisionDraftKeyV1` 与 `scopeProcessDraftKeyV1`，按账号/工程/修订/区段隔离），不新增跨账号持久状态。
  - 视觉与风险色 SSOT：直接引用 `ui-01-design-shell-and-overview`（`D-01`）的 `tokens.css` 与 `presentRiskLevel`。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| `会话与工程上下文必须显式且可切换` | IP-02 | `apps/web/test/ssr-shells.test.tsx` | 模拟匿名/过期/受限会话 | 登录与改密表单正常呈现，改密仅含 `newPassword`/`confirmPassword` 且遵循 8–128 字符，无预设账号与 `oldPw` | `pnpm vitest run apps/web/test/ssr-shells.test.tsx` |
| `最小系统管理必须使用当前服务端身份`、`系统管理员从账号目录添加工程成员` | IP-03 | `apps/web/test/ssr-shells.test.tsx`, `apps/web/test/business-routes.test.ts` | 系统管理员与普通用户会话固件 | 5 子页路由可达、非管理员安全拦截、7 项命令与工作流 4 项写能力完整保留、无备份恢复或假启用入口 | `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts` |
| `PJ-R1`、`PJ-R2`、`PJ-R5`、`PJ-R6` | IP-04, IP-05, IP-06 | `apps/web/test/scope-units.test.tsx`, `apps/web/test/engineering-bindings.test.tsx`, `apps/web/test/routing-context-actions.test.ts` | `SpatialBusinessRevision`、授权空间与单元绑定夹具 | `unitRowsFor` 仅按修订链派生四项文字字段；`currentScopeActionV1` 原子替换范围；两步建空间独立确认；`ScopeBindings` 草稿隔离与确认摘要兼容 | `pnpm vitest run apps/web/test/scope-units.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/routing-context-actions.test.ts` |
| `UI-MR01`、`RAB-U02` | IP-07 | `apps/web/test/project-rule-compilation.test.tsx` | 合成编译会话/草稿/范围固件 | 区分未装配与缺项；发布只携已选就绪范围与条款清单；`frozenProcessNodeLabel` 保真；并排对照与步骤条无假条款 CRUD | `pnpm vitest run apps/web/test/project-rule-compilation.test.tsx` |
| `工序模型页`、`知识治理四页`、`GV-R1`、`GV-R2`、`GV-R3`、`证据抽屉脱敏` | IP-01, IP-08, IP-09 | `apps/web/test/governance-groups.test.ts`, `apps/web/test/ssr-shells.test.tsx`, `apps/web/test/view-mode.test.tsx` | 治理分组、工序模型、动态矩阵与证据定位固件 | `GOVERNANCE_GROUPS_V1` 与 `GovernanceGroupNav` 三组一致；总览仅读当前发布集合；SVG 工序节点由真实数据生成；动态矩阵消费正序风险色；证据抽屉永不渲染原文 | `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx` |
| 全仓静态检查、构建与依赖边界 | IP-01–IP-10 | 全仓 | 干净依赖树 | 0 TypeScript/ESLint/Prettier/DepCruise 错误，生产包无原型路径与硬编码演示文案 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check` |

## 7. 文件清单与升级条件

- **新增文件**：`apps/web/src/pages/workspaceLayout.css`。
- **修改文件**：`apps/web/src/components/{ChangePasswordForm.tsx,EvidenceDrawer.tsx,EvidenceDrawer.css}`、`apps/web/src/pages/{LoginPage.tsx,LoginPage.css,ChangePasswordPage.tsx,MaterialLibraryPage.tsx,ProjectRuleCompilationPage.tsx,ProjectRuleCompilationPage.css,GovernanceWorkspacePage.tsx,GovernanceGroupNav.tsx,knowledgeShared.tsx,governance.css,ProcessModelGovernancePage.tsx,ProcessModelContent.tsx,ProcessModelPage.css,MechanismLibraryPage.tsx,MechanismLibraryPage.css,RuleSetsPage.tsx,RuleSetsPage.css,IndicatorConfigurationPage.tsx,AssessmentConfigurationImport.tsx,RiskMatrixPage.tsx,RiskMatrixPage.css,MeasureLibraryPage.tsx,MeasureLibraryPage.css,StandardLibraryPage.tsx,CaseLibraryPage.tsx}`、`apps/web/src/pages/ops/{OperationsPage.tsx,opsShared.tsx,ops.css,AccessPage.tsx,HealthPage.tsx,ModelVersionsPage.tsx,WorkflowManagementPage.tsx}`、`apps/web/src/pages/project/{ProjectMembersPage.tsx,ProjectMembershipForm.tsx,ProjectContextPage.tsx,ProjectNavigationGroups.tsx,ProjectNavigationGroups.css,ProjectWorkspace.css}`、`apps/web/src/pages/scope/{ScopeUnitsPage.tsx,ScopeUnitsPage.css,SpatialScopeUnits.tsx,ScopeBindings.tsx}`、`apps/web/test/{governance-groups.test.ts,scope-units.test.tsx,engineering-bindings.test.tsx,project-rule-compilation.test.tsx,ssr-shells.test.tsx}`。
- **删除文件**：无。
- **受保护文件（禁止在本次改动）**：`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/app/pageAddressTable.ts`、`apps/web/src/app/routes.ts`、`apps/web/src/pages/DocumentListPage.*`、`apps/web/src/pages/DocumentWorkspace.*`、`apps/web/src/pages/MonitoringDetailPage.*`、`apps/web/src/pages/project/SourceProcessingActions.tsx`、`apps/web/src/pages/governanceGroups.ts`（保持导出事实源不动，如需视觉分组映射在 `GovernanceGroupNav.tsx` 派生）。
- **升级条件**：实施中若发现需要扩展服务端管理命令（如账号启用/工程恢复）、新增跨模块原子创建空间接口、开放单条知识草稿 CRUD、改变证据脱敏契约或调整 `ui-01` 跨阶段公共契约 `D-01`～`D-12`，必须暂停施工并升级回规划修订，不得在 apply 内私自补设计。
