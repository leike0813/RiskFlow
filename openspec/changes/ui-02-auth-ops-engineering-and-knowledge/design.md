# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph UI01["ui-01 公共契约 (只引用不重定义)"]
    T["tokens.css (D-01)\n正序风险色/几何/阴影/警示色"]
    C["共享组件 (D-04, D-05)\nCard/DataTable/RiskBadge/StatusTag\nSectionTabs/TechnicalDetails/ConfirmButton"]
    S["AppShell & ScopeActionProvider (D-02, D-03)"]
  end

  subgraph Shared23["第 2-3 站共享布局与脱敏抽屉"]
    WL["pages/workspaceLayout.css\n引导条/主从分栏/目录列表/三列事实\n三步步骤条/并排对照/权重条/知识卡片"]
    EV["components/EvidenceDrawer.tsx & .css\n480px 三段式脱敏定位抽屉(严禁正文原文)"]
  end

  subgraph AUTH["AUTH 登录与改密"]
    LG["LoginPage.tsx & LoginPage.css\n双栏工程入口 + 会话失效提醒"]
    CP["ChangePasswordPage.tsx + ChangePasswordForm.tsx\n8-128位新口令(无oldPw)"]
  end

  subgraph F8["F8 系统管理 (/ops + 5子页)"]
    OP["OperationsPage / opsShared / AccessPage(7命令)\nHealthPage / ModelVersionsPage\nWorkflowManagementPage(全量读写) / MaterialLibraryPage(公共)"]
  end

  subgraph F3F6["F3 成员授权 & F6 工程准备"]
    MB["ProjectMembersPage & ProjectMembershipForm\n成员与空间授权 + 资料可见性(无全局账号目录)"]
    CTX["ProjectContextPage\n三列事实网格 + 缺项 + sessionStorage草稿"]
    UNT["ScopeUnitsPage / SpatialScopeUnits / ScopeBindings\n左目录+右详情 / 两步独立建空间 / 原子设范围"]
    ADOPT["MaterialLibraryPage(/scope/adoption)\n采用/调范围/撤回(无伪造清洗队列)"]
    RULE["ProjectRuleCompilationPage(/scope/rules)\n三步步骤条 + 并排原文对照 + 反馈/编译/发布"]
  end

  subgraph F2["F2 机理与规则治理 (/knowledge + 8子页)"]
    GOV["GovernanceWorkspacePage + GovernanceGroupNav\n分组子导航 + 8域总览(仅readCurrentReleaseSet)"]
    PM["ProcessModelGovernancePage + ProcessModelContent\n真实nodes/edges派生SVG有向图"]
    SUB7["Mechanism / RuleSets / Indicators(+Import)\nRiskMatrix(动态维度) / Measures / Standards / Cases"]
  end

  T --> WL
  C --> AUTH
  C --> F8
  C --> F3F6
  C --> F2
  WL --> F8
  WL --> F3F6
  WL --> F2
  S --> F3F6
  S --> F2
  EV --> F2
  EV --> UNT
  MB -. "引导至新建区段" .-> UNT
  MB -. "新增非成员在系统管理" .-> OP
```

## 方案与接口

本设计直接消费 `ui-01-design-shell-and-overview` 已定死的跨阶段公共契约（`D-01`～`D-12`），不重定义令牌名称、壳层几何或公共导航路由，并在 `apps/web/src/pages/workspaceLayout.css` 统一收口第 2–3 站跨页复用的工程布局类（`.rf-guide-bar`、`.rf-split-aside`、`.rf-dir-list`、`.rf-fact-grid`、`.rf-unit-grid`、`.rf-stepper`、`.rf-compare-grid`、`.rf-gov-nav`、`.rf-gov-grid`、`.rf-k-card`、`.rf-weight-bar`、`.rf-step-ol`），避免在 F8/F3/F6/F2 各 CSS 文件中重复定义。

### 1. AUTH 登录与首次改密（`D-01`）

- **原型锚点**：`styles.css:2274-2394`、`station2.js:249-422`。
- **界面重构**：`LoginPage.tsx` 与 `ChangePasswordForm.tsx` 共用 `LoginPage.css` 的双栏工程入口壳层（顶部 `44px` 品牌条 + 居中 `min(920px, 100%)` 左右两栏；左侧呈现系统定位、角色落点与审计提示；右侧呈现登录或改密表单及 `role="status"` 会话失效提示条）。
- **硬边界保持**：
  - `LoginPage.tsx` 保留非阻塞提交按钮（`aria-busy={pending}` 不 `disabled`），延续会话代次守卫与 `sessionReturnTarget(next)` 安全回跳。
  - `ChangePasswordForm.tsx` 仅渲染「新密码」「确认新密码」两项与实时长度状态提示（遵循 `PASSWORD_LENGTH_V1` 8–128 字符、允许中文和空格，调用 `onChangePassword({ newPassword })`），**不增加** `oldPw` 与大小写/数字强制规则，**彻底剔除**测试账号快速填入、体验模式切换与模拟会话过期控件。

### 2. F8 系统管理五子页（`D-02`）

- **原型锚点**：`styles.css:1906-2040, 2114-2186`、`station2.js:427-970`。
- **外壳与安全拦截**：`OperationsPage.tsx` 与 `opsShared.tsx`（`OpsPage`、`OPS_TABS`）升级为 `.rf-subtabs` 风格常驻二级页签；非系统管理员访问时显示结构化安全拦截面板与返回 `/overview` 链接，**不渲染**角色切换演示按钮与硬编码联系人。
- **各子页实现边界**：
  - `AccessPage.tsx`：采用卡片 + 工程台账表 + 表单网格重构账号目录、工程开通（复用 `ProjectOpeningForm.tsx` 保持跨目录刷新草稿不丢失）、快捷添加工程成员与公共资料维护授权；仅保留服务端真实 7 项命令（`SYSTEM_ACCESS_ACTIONS`）与高影响二次勾选（`disable-account`/`reset-password`/`suspend-project`），不加 `enable-account`/`resume-project`/简称/部门/最后登录列。
  - `HealthPage.tsx`：升级组件健康台账表，展示真实组件名称、`StatusTag` 与安全原因码，以及 `capturedAt` 采集时点与“刷新状态”按钮（仅重调 `health.reload()`），不伪造延迟列或假探测。
  - `ModelVersionsPage.tsx`：沿左任务类型目录（`.rf-dir-list`）+ 右版本详情（`.rf-fact-grid` + `TechnicalDetails`）升级主从布局，仅呈现部署/模型/提示模板/策略安全引用。
  - `WorkflowManagementPage.tsx`：采用左工作流目录 + 右阶段/配置/历史详情重构视觉容器，**完整保留全部 4 类真实写能力**（提示词与参数编辑 `publish`、`restore-default`、`deactivate`、`rollback` 及 `reasonCode` 确认与审计结果展示），绝不退化为原型只读清单。
  - `MaterialLibraryPage.tsx`（`/ops/materials` 系统模式）：升级公共资料中心目录与导入/元数据/可见性维护卡片，沿用 `useSystemConfirmationScope` 与 `nextCursor` 翻页。

### 3. F3 成员与授权与 F6 工程准备（`D-03`, `D-04`, `D-05`, `D-06`）

- **原型锚点**：`styles.css:1964-2250, 2431-2586`、`station2.js:972-2025`、`station3.js:147-887`。
- **关键交互时序（F6 两步独立空间创建 & 规则编制真实闭环）**：

```mermaid
sequenceDiagram
  actor M as 项目管理员
  participant F6U as F6 单元与工序 (/scope)
  participant Confirm as CommandConfirmationDialog
  participant API as 既有工程/规则 HTTP 端口

  Note over M,API: 链路 A：新建空间区段两步独立确认（禁止假造跨模块原子事务）
  M->>F6U: 步骤 1 填写父空间并发起「新建授权空间」
  F6U->>Confirm: 冻结 create-spatial-scope 命令与预期版本
  M->>Confirm: 确认提交
  Confirm->>API: sendWorkspaceAccessCommand(create-spatial-scope)
  API-->>F6U: 返回新授权空间精确版本并刷新授权空间目录
  M->>F6U: 步骤 2 为已创建空间填写名称/场地/里程/三维适用性
  F6U->>Confirm: 冻结 revise-spatial 业务修订命令
  M->>Confirm: 确认提交
  Confirm->>API: sendEngineeringWorkspaceRevision(spatial)
  API-->>F6U: 返回空间业务修订回执（若失败，步骤 1 授权空间保留不回滚）

  Note over M,API: 链路 B：工程规则编制三步真实命令流（禁止前端单条条款假 CRUD）
  M->>API: 步骤 1 选择空间/工序/参考资料 -> 取得冻结清单 -> compile-revision
  M->>API: 步骤 2 并排对照来源原文与条款/问题 -> submit-feedback -> compile-revision
  M->>Confirm: 步骤 3 选定已就绪范围并填理由 -> confirm-and-publish
  Confirm->>API: sendRuleCompilation(confirm-and-publish)
  API-->>M: 发布生效后切为只读版本视图并撤下当前草稿发布入口
```

- **F3 `ProjectMembersPage.tsx` & `ProjectMembershipForm.tsx`（`D-03`）**：
  - 使用页内子页签区分「工程成员与空间授权」和「资料访问授权」（左资料目录 + 右可见性/指定人员多选网格），顶部附真实引导条：提示「新增非成员账号由系统管理员在 `/ops/access` 办理」与「维护评估单元与业务字段请前往 `/scope`」。
  - 保留既有授权空间创建/修订能力（保障 `engineering-workspace.spec.ts` 既有回归与完整权限维护）以及 `useWorkspaceDirectory` 有界游标续页；严禁向工程侧暴露全局账号目录。
- **F6 工程上下文与二级导航（`D-04`）**：
  - `ProjectNavigationGroups.tsx` 对齐 `.rf-subtabs` 样式，保持 `projectNavigation.ts` 既有导出与规范地址映射不变。
  - `ProjectContextPage.tsx` 升级上半区三列工程事实网格（`.rf-fact-grid`）与缺项高亮提示条、下半区两列修订表单（保留 `sessionStorage` 草稿保护、`LIFECYCLE_OPTIONS`、历史修订只读标识与 `notifyProjectDirectoryChanged` 同步名称），剔除原型“模拟超时”按钮。
- **F6 评估单元与工序绑定（`D-05`）**：
  - `ScopeUnitsPage.tsx`、`SpatialScopeUnits.tsx`、`ScopeBindings.tsx` 重构为左空间区段目录（`.rf-dir-list`）+ 右区段详情/单元卡片（`.rf-unit-grid`）与工序/绑定详情主从分栏（`.rf-split-aside`）。
  - 保留 `unitRowsFor`、`currentScopeActionV1`、`UnitCard`、`ProcessModelSectionBody`、`scopeProcessDraftKeyV1`、`readScopeProcessDraftV1`、`spatialScopeLabelV1`、`unitBindingConfirmationContentV1`、`unitBindingRelationLabelV1` 全部既有导出与语义。
  - 在右栏/顶部新增明确的“两步建区段”入口（步骤 1 复用 `prepareWorkspaceAccessCommand` 的 `create-spatial-scope`；步骤 2 为已建空间提交 `prepareEngineeringWorkspaceRevision`），每步独立确认；不提供内存点击标绿缺项或快速初始化空白单元按钮。
- **F6 公共资料采用与工程规则编制（`D-06`）**：
  - `MaterialLibraryPage.tsx`（`/scope/adoption` 模式）：按卡片流重构公共资料采用列表、行内/展开范围与理由表单、调整范围与撤回采用操作，保留 `nextCursor` 翻页、空窗口提示与既有导出函数；**不编造**公共资料清洗队列或重登恢复演示横幅。
  - `ProjectRuleCompilationPage.tsx`：新增顶部三步视觉步骤条（`.rf-stepper`：1 准备编制来源 → 2 草稿核对与原文对照 → 3 发布校验与确认生效），草稿核对区采用 `.rf-compare-grid` 宽屏并排/高缩放顺序布局呈现条款列表与 `SourceDocumentContent` 来源原文高亮对照，已发布草稿呈现只读版本卡片并撤下发布按钮；保留全部既有导出函数与未装配/缺项七态诊断，严禁前端单条条款假 CRUD 或点击标绿 issue。

### 4. F2 机理与规则治理（总览 + 8 子页）与证据抽屉（`D-07`, `D-08`, `D-09`）

- **原型锚点**：`styles.css:2589-2871`、`station3.js:889-2214`。
- **F2 总览与分组子导航（`D-07`）**：
  - `GovernanceGroupNav.tsx`（当 `groupId === "governance-mechanism"` 时）按「总览 | 知识底座（工序模型/风险源清单）| 评估口径（评分规则/指标体系与量化标准/风险矩阵/措施库）| 规范与案例（规范标准库/类比工程案例库）| 检索结果」分组渲染 `.rf-gov-nav`，同时完整保留 `data-governance-group` 属性及 `governanceGroups.ts` 全部导出（确保 `governance-groups.test.ts` 全部通过）。
  - `GovernanceWorkspacePage.tsx` 以 4 列 `.rf-gov-grid` 领域卡片呈现治理入口，并仅将 `readCurrentReleaseSet` 返回的真实生效版本号映射至对应卡片徽标；严禁为算总数或草稿数额外扫描各目录，严禁渲染“切换空库引导视角”按钮。
- **F2 8 子页视觉重构与硬边界（`D-08`）**：
  - `ProcessModelContent.tsx` & `ProcessModelGovernancePage.tsx`：基于真实 `nodes` 与 `dependencyEdges` 计算拓扑分层坐标，渲染受控内联 SVG 有向节点流程图（`.rf-dag-wrap` + `.rf-dag-svg`，支持鼠标点击与键盘 `Enter`/`Space` 选中节点联动高亮前后置依赖与定位详情卡片），下方完整保留必含五工序覆盖核对、节点详情表、装备构件及证据定位入口。
  - `MechanismLibraryPage.tsx`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx`：采用 `.rf-k-card` 业务卡片与 `.rf-fact-grid` 呈现完整字段、适用性与 `EvidenceLink`，保留既有 `GovernanceCatalogSection` 筛选、游标分页、精确深链、JSON 首版导入、检索依据准备与草稿确认发布，不加单条手填草稿表单。
  - `RuleSetsPage.tsx`：升级「结构化评分规则 / 适用规则集」子页签视觉与工程台账表，保留中文指标优先、编制条款来源证据、空目录 JSON 导入与草稿发布。
  - `IndicatorConfigurationPage.tsx` & `AssessmentConfigurationImport.tsx`：将 7 类配置按清晰分节/快速定位锚点组织，权重配置增配可视化 `.rf-weight-bar` 占比条，风险可接受阈值与监测预警阈值/联合触发保持物理分区与独立错误/缺席状态；保留最多 11 项配置组 JSON 批次登记与逐件发布确认，不加单条草稿表单。
  - `RiskMatrixPage.tsx`：升级 `MatrixGrid` 消费 `ui-01` 正序 `--risk-{1..4}-{soft|border|text}`（经 `presentRiskLevel` 受控解析），动态渲染任意维度 `possibilityBands × consequenceBands`，支持点击/键盘选中单元格在右侧面板核查该格精确 P/C 档区间、闭合上界与等级说明（不硬编码 5×5，不伪造实时风险落点与 S1 跳转）。
  - `MeasureLibraryPage.tsx`：以清晰卡片/工程台账与 `.rf-step-ol` 编号步骤列表呈现措施项、三维适用性、资源约束、证据要求与禁忌。
- **`EvidenceDrawer.tsx` & `.css` 视觉升级（`D-09`）**：
  - 对齐原型 `styles.css:1576-1640` 的 480px 三段式右侧抽屉（顶栏标题+关闭按钮 / 滚动正文区 / 底部关闭与跳转动作区），补充 Escape 关闭与焦点保护，严格沿用 `useEvidenceAccess` 唯一读取路径与脱敏两态（定位摘要 / 固定脱敏提示 / 错误），**任何授权状态下均禁止呈现段正文原文或 `<mark>` 原文引用**。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 登录与首次改密采用左右双栏工程入口壳层，改密严格遵循 `PASSWORD_LENGTH_V1`（8–128 字符，无 `oldPw`），剔除全部预设账号与模拟控件 | 对齐原型第 2 站质感同时严格匹配 `api/http.ts:94` 与 `ChangePasswordForm.tsx` 真实契约；备选为引入前端假原口令校验（后端不支持，拒绝） | `LoginPage.tsx`、`LoginPage.css`、`ChangePasswordPage.tsx`、`ChangePasswordForm.tsx` |
| D-02 | F8 仅保留服务端真实 7 项管理命令并**完整保留 `WorkflowManagementPage.tsx` 全部写能力**（发布/恢复默认/停用/回滚），不引入未支持字段与只读退化 | 防止原型只读工作流表误删生产写能力，同时杜绝虚构 `enable-account`/`resume-project`/部门/延迟列 | `pages/ops/*`、`MaterialLibraryPage.tsx`（系统模式） |
| D-03 | F3 组织为成员与空间授权 + 资料访问授权双区，保留既有授权空间维护与有界续页，不暴露全局账号目录并引导至 `/ops/access` 与 `/scope` | 遵守 `PJ-R2` 账号隔离红线且兼容既有浏览器测试 `engineering-workspace.spec.ts:766` | `ProjectMembersPage.tsx`、`ProjectMembershipForm.tsx` |
| D-04 | 提取第 2–3 站跨页通用布局原语至 `apps/web/src/pages/workspaceLayout.css`，直接消费 `ui-01` 的 `tokens.css`（`D-01`）与共享组件（`D-04`） | 遵守 DRY 并与 `ui-01` 的 `global.css` 解耦，避免多份样式重复与文件冲突 | `pages/workspaceLayout.css`（新增）、F8/F3/F6/F2 页面样式 |
| D-05 | F6 单元与工序采用左区段目录 + 右详情主从布局，新建空间区段显式拆为「第 1 步新建授权空间 → 第 2 步登记业务修订」两步独立确认 | 忠实落地 `PJ-R1`/`PJ-R6` 与非跨模块原子事务边界，保留 `ScopeUnitsPage`/`SpatialScopeUnits`/`ScopeBindings` 全部导出与单测兼容 | `ScopeUnitsPage.*`、`SpatialScopeUnits.tsx`、`ScopeBindings.tsx` |
| D-06 | F6 `/scope/adoption` 仅做公共资料采用/调整/撤回卡片化（不加伪造清洗队列）；`/scope/rules` 采用三步步骤条 + 并排原文对照但不加前端条款假 CRUD | 匹配 `api/materials.ts` 与 `api/projectRules.ts` 真实端口，严守 `UI-MR01`/`RAB-U02` | `MaterialLibraryPage.tsx`、`ProjectRuleCompilationPage.*` |
| D-07 | F2 总览升级为分组子导航 + 8 域卡片总览，仅消费 `readCurrentReleaseSet` 显示生效版本，保留 `governanceGroups.ts` 全部导出且不扫描全库 | 遵守 `GV-R1` 与 `governance-groups.test.ts` 契约，避免全库扫描与空库演示控件 | `GovernanceWorkspacePage.tsx`、`GovernanceGroupNav.tsx`、`governanceGroups.ts`、`knowledgeShared.tsx` |
| D-08 | F2 工序模型新增真实数据驱动的 SVG 有向节点图；风险矩阵动态适配任意维度并支持单元格口径检查；其余子页升级卡片/台账/权重条与编号步骤，保留既有 JSON 导入与草稿确认发布，不加单条手填草稿 CRUD | 在真实只读/JSON 导入边界内最大化还原原型第 3 站信息密度与可读性 | `ProcessModel*`、`MechanismLibrary*`、`RuleSets*`、`IndicatorConfiguration*`、`RiskMatrix*`、`MeasureLibrary*`、`StandardLibrary*`、`CaseLibrary*` |
| D-09 | `EvidenceDrawer` 升级为 480px 三段式侧抽屉视觉与键盘回焦，严守 `evidence-access` 脱敏两态且绝不呈现段正文原文 | 守住脱敏与权限红线，避免与 `ui-03` 产生主规格重叠 | `components/EvidenceDrawer.tsx` & `.css` |
| D-10 | 显式剔除原型第 2–3 站全部 16 项演示控件，并保护所有既有单测导出符号与桌面三窗口 100%/200% 原生缩放无横向溢出 | 保障生产安全、零回归破坏与可访问性 | 全变更涉及页面与 `apps/web/test/*` |

## 跨阶段公共契约

本变更不新增跨阶段公共契约，完全引用并遵守 `ui-01-design-shell-and-overview/design.md` 定死的 `D-01`～`D-12`（生产语义令牌、正序风险色、壳层尺寸、共享基础组件、17 页唯一规范地址表、`useScopeAction()` 原子范围动作与唯一确认/Toast 原语）。

## 文件变化

| 动作 | 文件路径（相对 `D:\Workspace\Code\JavaScript\RiskFlow`） | 目的 |
| --- | --- | --- |
| 新增 | `apps/web/src/pages/workspaceLayout.css` | 统一承载第 2–3 站共享布局类（引导条、主从分栏、目录列表、三列事实、单元网格、三步步骤条、并排对照、治理分组导航、权重条、知识卡片） |
| 修改 | `apps/web/src/pages/LoginPage.tsx`、`LoginPage.css`、`ChangePasswordPage.tsx`、`components/ChangePasswordForm.tsx` | 双栏工程入口布局重构与真实 8–128 位长度提示，无预设账号/模拟控件/`oldPw` |
| 修改 | `apps/web/src/pages/ops/OperationsPage.tsx`、`opsShared.tsx`、`ops.css`、`AccessPage.tsx`、`HealthPage.tsx`、`ModelVersionsPage.tsx`、`WorkflowManagementPage.tsx` | F8 五子页视觉与台账/主从布局升级，保持 7 项命令、非管理员安全拦截与工作流完整写能力 |
| 修改 | `apps/web/src/pages/project/ProjectMembersPage.tsx`、`ProjectMembershipForm.tsx`、`ProjectWorkspace.css` | F3 成员与空间授权 / 资料访问授权双区与引导条升级，保持授权空间维护与无全局账号目录 |
| 修改 | `apps/web/src/pages/project/ProjectContextPage.tsx`、`ProjectNavigationGroups.tsx`、`ProjectNavigationGroups.css` | F6 工程上下文三列事实网格、缺项提示与二级页签视觉升级（保留 `projectNavigation.ts` 导出不变） |
| 修改 | `apps/web/src/pages/scope/ScopeUnitsPage.tsx`、`ScopeUnitsPage.css`、`SpatialScopeUnits.tsx`、`ScopeBindings.tsx` | F6 单元与工序左目录+右详情主从布局、两步独立新建空间区段与绑定呈现升级，保留既有导出与 `useScopeAction` |
| 修改 | `apps/web/src/pages/MaterialLibraryPage.tsx`、`ProjectRuleCompilationPage.tsx`、`ProjectRuleCompilationPage.css` | 系统公共资料与工程采用卡片化重构（无伪造清洗队列）；规则编制三步步骤条与并排原文对照升级（无前端条款假 CRUD） |
| 修改 | `apps/web/src/pages/GovernanceWorkspacePage.tsx`、`GovernanceGroupNav.tsx`、`knowledgeShared.tsx`、`governance.css`、`ProcessModelGovernancePage.tsx`、`ProcessModelContent.tsx`、`ProcessModelPage.css` | F2 分组子导航、8 域总览卡片（仅消费 `readCurrentReleaseSet`）与真实数据驱动的 SVG 工序有向图 |
| 修改 | `apps/web/src/pages/MechanismLibraryPage.tsx` & `.css`、`RuleSetsPage.tsx` & `.css`、`IndicatorConfigurationPage.tsx`、`AssessmentConfigurationImport.tsx`、`RiskMatrixPage.tsx` & `.css`、`MeasureLibraryPage.tsx` & `.css`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx` | F2 其余 7 个子页卡片、工程台账、权重占比条、动态维度交互风险矩阵与编号步骤视觉升级 |
| 修改 | `apps/web/src/components/EvidenceDrawer.tsx`、`EvidenceDrawer.css` | 升级 480px 三段式侧抽屉视觉与键盘体验，严守 `evidence-access` 脱敏两态不渲染原文 |
| 修改 | `apps/web/test/governance-groups.test.ts`、`scope-units.test.tsx`、`engineering-bindings.test.tsx`、`project-rule-compilation.test.tsx`、`ssr-shells.test.tsx` | 必要时补充新交互行为断言（如动态矩阵、SVG 工序节点、F6 两步独立确认与无演示控件保护），不破坏既有导出断言 |

## 验证与风险

- **最小必要验证**：
  - 单元测试：`pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/scope-units.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/project-rule-compilation.test.tsx apps/web/test/business-routes.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/routing-context-actions.test.ts`
  - 静态与构建：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
  - 浏览器与缩放验证（真实 Chromium + PostgreSQL）：`pnpm test:browser` 中 `engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts` 与桌面三窗口 100%/200% 原生缩放检查（按实跑结果在 `delivery.md` 登记）。
- **主要风险与缓解**：
  1. **误删 `WorkflowManagementPage.tsx` 写能力或 `ProjectMembersPage.tsx` 授权空间表单**：通过 `D-02`、`D-03` 与 `IP-03`/`IP-04` 明确列为「不得改变」项，并在验收中核查发布/停用/回滚及 `确认新建授权空间` 回归。
  2. **既有测试导出符号断裂**：在 `implementation-plan.md` 逐项锁定 `governanceGroups.ts`、`SpatialScopeUnits.tsx`、`ScopeUnitsPage.tsx`、`ScopeBindings.tsx`、`ProjectRuleCompilationPage.tsx`、`MaterialLibraryPage.tsx` 的公开导出签名。
  3. **工序模型 SVG 图节点过密或循环边导致布局错乱**：采用确定性拓扑层级算法 + 环边安全回退（按注册顺序分配列与行），在 `.rf-dag-wrap` 内局部横向滚动，确保 200% 缩放不破坏整体页面布局。
  4. **误引入原型原文或演示文案**：在 `IP-10` 增加生产代码静态核查，确保不含“广白”“芳白”“变径一号”“陈工”“赵工”及演示 action。
