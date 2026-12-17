# 调查依据

## 当前事实与复用选择

### 1. 原型第 2–3 站权威参考与精确行号映射（静态阅读）

原型根目录：`C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6`

| 原型文件（总行数） | 精确行号区间 | 对应模块与关键设计事实 |
| --- | --- | --- |
| `styles.css`（4508 行） | L1901–L2424 | 第 2 站组件样式：二级页签 `.rf-subtabs`/`.rf-subtab`（L1906–1961）、引导提示条 `.rf-guide-bar`（L1964–1989）、工程台账表 `.rf-table`（L1992–2040）、双栏与主从分栏 `.rf-grid-2`/`.rf-split-aside`（L2043–2055）、左目录列表 `.rf-dir-list`/`.rf-dir-item`（L2058–2111）、表单网格与缺项/草稿芯片（L2114–2186）、三列事实网格 `.rf-fact-grid`（L2189–2216）、单元卡片网格 `.rf-unit-grid`（L2219–2250）、高影响勾选 `.rf-confirm-ack`（L2253–2271）、登录/改密双栏壳层 `.rf-auth-shell`/`.rf-auth-layout`（L2274–2394）、响应式断点（L2397–2424） |
| `styles.css` | L2426–L2871 | 第 3 站组件样式：规则编制三步步骤条 `.rf-stepper`/`.rf-step-btn`（L2431–2514）、并排原文对照面板 `.rf-compare-grid`/`.rf-source-pane`/`.rf-highlight-mark`（L2517–2550）、问题卡片 `.rf-issue-item`（L2573–2586）、F2 分组子导航 `.rf-gov-nav`/`.rf-gov-group` 与 4 列领域总览卡片 `.rf-gov-grid`/`.rf-gov-card`（L2589–2676）、工序模型 SVG 有向图容器 `.rf-dag-wrap`/`.rf-dag-svg`/`.rf-dag-node`（L2679–2707）、风险矩阵表 `.rf-rm5-wrap`/`.rf-rm5-table`/`.rf-rm5-cell--1..4`（L2710–2803）、指标权重占比条 `.rf-weight-bar`/`.rf-weight-fill`（L2806–2818）、措施编号列表 `.rf-step-ol`（L2821–2830）、知识条目卡片 `.rf-k-card`（L2833–2847）、响应式断点（L2850–2871） |
| `station2.js`（3173 行） | L249–L422 | `renderAuthPage`：左右双栏登录/首次改密壳层、会话过期提示条（**剔除**一键选账号、切换体验按钮、模拟过期按钮与原口令复杂度校验） |
| `station2.js` | L427–L970 | `renderF8Page` 及 5 子页：`renderF8AccountsTab`（L506–786）、`renderF8HealthTab`（L787–832）、`renderF8ModelsTab`（L834–876）、`renderF8WorkflowsTab`（L878–917，**生产必须保留既有写能力，不得退化为只读表**）、`renderF8PublicDocsTab`（L919–970） |
| `station2.js` | L972–L1379 | `renderF3Page`、`renderF3MembersTab`（L1028–1250）、`renderF3DocsTab`（L1251–1379）：F3 成员与空间授权 + 资料可见性双页签与左目录右授权布局（**剔除**工程侧全局账号新增表单与硬编码“陈工”） |
| `station2.js` | L1381–L2025 | `renderF6Page`、`renderF6ContextTab`（L1442–1595，事实三列网格 + 缺项提示 + 草稿编辑）、`renderF6UnitsTab`（L1596–2003，左区段目录 + 右单元卡片与绑定详情） |
| `station3.js`（3125 行） | L147–L372 | `renderF6PublicAdoptTab`：公共资料采用卡片与行内范围/理由表单（**剔除** L246–259 及后续伪造的公共资料级清洗队列与重登恢复按钮） |
| `station3.js` | L374–L887 | `renderF6ProjectRulesTab`：已发布只读态展示（L380–454）、三步步骤条 `.rf-stepper`（L466–490）、步骤 1 来源准备与步骤 2 并排原文对照面板（**剔除**单条条款前端 CRUD 与点击标绿 issue 按钮） |
| `station3.js` | L889–L2167 | `renderF2Page`（分组子导航 L963–986）、`renderF2Overview`（4 列 8 域总览卡片 L1036–1162）、`renderF2ProcessModel`（SVG 有向节点流程图 L1165–1241）、`renderF2RiskSources`（L1344–1505）、`renderF2ScoringRules`（L1506–1597）、`renderF2Indicators`（指标/映射/阈值分区与权重条 L1598–1746）、`renderF2RiskMatrix`（矩阵表+详情面板 L1748–1892，**生产必须动态适配维度且不造实时落点**）、`renderF2Measures`（L1895–1947）、`renderF2Standards`（L1948–2064）、`renderF2Cases`（L2065–2167） |
| `station3.js` | L2169–L2214 | `renderEvidenceDrawer`：480px 三段式侧抽屉视觉外壳（**严禁**移植其段正文原文 `before/highlight/after` 渲染） |
| `data.js`（6354 行） | L926–L1950 | 第 2–3 站静态数据结构参考（账号/成员/上下文/健康/模型/工作流/公共资料/证据/规则编译/8 知识库；**仅作字段展示参考，生产严禁导入**） |

#### 关键原型代码摘录（防实现漂移锚点）

1. **登录与改密双栏入口壳层及二级页签（`styles.css:1906-1942, 2274-2340`）**：

```css
/* styles.css:1906-1942 */
.rf-subtabs { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; padding: 4px; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-md); }
.rf-subtab[aria-selected="true"] { background: var(--blue-soft); color: var(--blue); font-weight: 600; }

/* styles.css:2300-2318 */
.rf-auth-layout { width: min(920px, 100%); display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1.08fr); background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-lg); overflow: hidden; box-shadow: var(--shadow-popover); }
.rf-auth-aside  { padding: 28px 26px; background: var(--surface-subtle); border-right: 1px solid var(--border); display: flex; flex-direction: column; gap: 16px; }
```

2. **F6 主从分栏、三步步骤条与并排对照（`styles.css:2050-2055, 2431-2463, 2517-2522`）**：

```css
/* styles.css:2050-2055 */
.rf-split-aside  { display: grid; grid-template-columns: minmax(250px, 310px) minmax(0, 1fr); gap: 16px; align-items: start; }
/* styles.css:2431-2439 */
.rf-stepper      { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; padding: 6px; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-md); }
/* styles.css:2517-2522 */
.rf-compare-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: stretch; }
```

3. **F2 分组子导航、4 列总览卡片与工序有向图（`styles.css:2589-2633, 2679-2693`、`station3.js:1170-1219`）**：

```css
/* styles.css:2589-2632 */
.rf-gov-nav  { display: flex; flex-direction: column; gap: 8px; padding: 10px 12px; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-md); }
.rf-gov-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; }
/* styles.css:2679-2693 */
.rf-dag-wrap { width: 100%; overflow-x: auto; padding: 12px; background: var(--surface-subtle); border: 1px solid var(--border); border-radius: var(--radius-sm); }
.rf-dag-svg  { display: block; width: 100%; min-width: 680px; height: auto; }
```

### 2. 目标生产仓库现状核查（静态阅读，基线 `71707c9c518ad0cdee3b14f13470bf5e1100fe96`）

- **AUTH 会话与改密（`apps/web/src/pages/LoginPage.tsx`、`ChangePasswordPage.tsx`、`components/ChangePasswordForm.tsx`）**：
  - `LoginPage.tsx:21-40` 刻意不在 `pending` 期间禁用提交按钮（以支持会话代次守卫使后一次登录取代前一次），该行为必须保留。
  - `apps/web/src/api/http.ts:94` 定义 `SessionChangePasswordInputV1 = Readonly<{ newPassword: string }>`；`ChangePasswordForm.tsx:1-6, 35-38` 依据 `@riskflow/contracts/common` 的 `PASSWORD_LENGTH_V1`（8–128 字符，允许中文与空格）校验并提交，无原口令 `oldPw` 字段。
- **F8 系统管理（`apps/web/src/pages/ops/` & `MaterialLibraryPage.tsx`）**：
  - `opsShared.tsx:87-90` 从 `pages.F8.children` 自动生成 5 个子页签（`/ops/access`、`/ops/health`、`/ops/model-versions`、`/ops/workflows`、`/ops/materials`）；`SYSTEM_ACCESS_ACTIONS`（L166-174）精确闭合为 7 项命令：`create-account`、`disable-account`、`reset-password`、`open-project`、`suspend-project`、`revise-membership`、`revise-material-library-grant`。
  - `AccessPage.tsx` 复用 `ProjectOpeningForm.tsx`（跨账号目录刷新保留待开通工程草稿）与 `CommandConfirmationDialog` 高影响二次勾选（`disable-account`/`reset-password`/`suspend-project`），口令不进入任何确认摘要。
  - `WorkflowManagementPage.tsx` 已实现完整写能力：编辑提示词与参数并 `publish`、`restore-default`、`deactivate`、`rollback`（后两项必填 `reasonCode`），均提交 `sendWorkflowCommand` 并展示审计回执。
  - `HealthPage.tsx` 仅读 `readSystemHealth`（组件标识 + 状态 + 安全原因码）；`ModelVersionsPage.tsx` 仅读 `readSystemModelVersions`（任务类型、触发模式、部署/模型/提示/策略引用）。
- **F3 成员与授权（`apps/web/src/pages/project/ProjectMembersPage.tsx`、`ProjectMembershipForm.tsx`）**：
  - 当前 `ProjectMembersPage.tsx` 承载四组真实能力：成员修订/移除、授权空间创建（L811 `create-spatial-scope`）与修订（L941 `revise-spatial-scope`）、资料可见性修订（`project-shared`/`restricted`），并经 `useWorkspaceDirectory` 实行有界服务端游标续页。
  - 工程侧仅读取当前工程成员与 `listWorkspaceMemberOptions`，**不调用全局账号目录**；新增非成员账号在 `/ops/access` 完成。
- **F6 工程准备（`apps/web/src/pages/scope/`、`ProjectContextPage.tsx`、`ProjectRuleCompilationPage.tsx`、`MaterialLibraryPage.tsx`）**：
  - `projectNavigation.ts` 与 `ProjectNavigationGroups.tsx` 统一组织 F6 二级入口（`/scope`、`/scope/context`、`/scope/rules`、`/scope/adoption` 及指向 `/projects/members` 的跨页快捷入口）。
  - `ProjectContextPage.tsx` 已实现 `sessionStorage` 隔离草稿（`projectRevisionDraftKeyV1`）、精确历史修订只读保护及 `notifyProjectDirectoryChanged()` 同步名称。
  - `ScopeUnitsPage.tsx` + `SpatialScopeUnits.tsx` + `ScopeBindings.tsx` 已实现：`unitRowsFor` 按修订链派生单元四项文字字段、`currentScopeActionV1` 经 `useScopeAction()` 原子设置当前范围、`ScopeBindings` 维护工程工序与三类单元绑定（`bind-process`/`bind-segment`/`bind-monitoring-series`）及 `sessionStorage` 工序草稿。
  - `MaterialLibraryPage.tsx` 同时承载 `/ops/materials`（系统级公共资料导入、元数据修订、可见性/状态维护）与 `/scope/adoption`（工程级公共资料采用、范围调整与撤回，见 `prepareMaterialAdoptionCommand`/`prepareMaterialAdoptionWithdrawal`）。
  - `ProjectRuleCompilationPage.tsx` 完整接通 `readRuleCompilation`/`prepareRuleCompilation`/`sendRuleCompilation`，覆盖未装配/缺绑定/缺工序/缺策略诊断、选择表单准备、冻结清单、草稿各分节审阅、来源原文 `SourceDocumentContent` 高亮对照、`submit-feedback`、`compile-revision` 与 `confirm-and-publish`。
- **F2 机理与规则治理（`GovernanceWorkspacePage.tsx` + 8 子页 + `knowledgeShared.tsx` + `governanceGroups.ts`）与 `EvidenceDrawer.tsx`**：
  - `governanceGroups.ts` 是治理三组入口的唯一事实源（`governance-groups.test.ts` 强依赖其导出）；`GovernanceWorkspacePage.tsx` 仅调用 `readCurrentReleaseSet` 呈现当前生效版本，不扫描全库。
  - `knowledgeShared.tsx` 提供 `GovernanceCatalogSection`（有界目录、审核状态筛选、精确发布/修订深链闭合拒绝、首版 JSON 草稿导入与草稿确认发布、检索依据准备）；`IndicatorConfigurationPage.tsx` 独立渲染 7 类配置并由 `AssessmentConfigurationImport.tsx` 承接最多 11 项配置批次登记与确认发布；`RiskMatrixPage.tsx` 已实现动态维度 `MatrixGrid` + `presentRiskLevel` 配色。
  - `EvidenceDrawer.tsx` 唯一经 `readEvidenceAccess` 取得定位摘要（段标识、章节路径、来源版本、跳转锚点、引用对象），无授权时收口固定脱敏提示，**任何状态下均不输出段正文原文**。

### 3. 现状数据流与依赖边界（已核实 vs 缺失环节）

```mermaid
flowchart LR
  subgraph UI01["ui-01 公共基座 (依赖 D-01~D-12)"]
    T["tokens.css / 共享组件 / AppShell\nuseScopeAction / CommandConfirmationDialog"]
  end

  subgraph RealPorts["既有生产 HTTP 接缝 (已核实)"]
    AuthAPI["api/session.ts & http.ts\nlogin / change-password(仅newPassword)"]
    OpsAPI["api/agentAuditOperations.ts & workflowManagement.ts\n7项管理命令 / 健康 / 模型 / 工作流读写"]
    EngAPI["api/engineeringWorkspace.ts & unitMaintenance.ts\n工程/空间修订 / 授权空间 / 成员与来源访问 / 单元绑定"]
    MatRuleAPI["api/materials.ts & projectRules.ts\n公共资料 / 工程采用 / 规则编制会话与确认发布"]
    KnowAPI["api/operations.ts\nreadCurrentReleaseSet / 治理目录 / JSON草稿导入与发布 / evidence-access"]
  end

  subgraph Missing["后端缺失或契约禁止能力 (范围外)"]
    G1["改密oldPw与复杂度 / F8启用恢复延迟部门\nF3工程侧全局账号目录"]
    G2["F6跨模块原子创建 / 公共资料清洗队列\n前端条款CRUD与标绿issue"]
    G3["F2单条草稿手填CRUD / 全库计数\n矩阵实时落点 / 证据段正文原文"]
  end

  T --> AUTH["AUTH: Login / ChangePassword"]
  T --> F8["F8: /ops + 5子页"]
  T --> F3["F3: /projects/members"]
  T --> F6["F6: /scope + context/adoption/rules"]
  T --> F2["F2: /knowledge + 8子页 + EvidenceDrawer"]

  AuthAPI --> AUTH
  OpsAPI --> F8
  EngAPI --> F3
  EngAPI --> F6
  MatRuleAPI --> F8
  MatRuleAPI --> F6
  KnowAPI --> F2
  G1 -. "不调用/不伪造" .-> F8
  G2 -. "不调用/不伪造" .-> F6
  G3 -. "不调用/不伪造" .-> F2
```

## 能力缺口与证据

| 编号 | 原型能力 | 证据位置 | 是否依赖 | 处理与承接位置 |
| --- | --- | --- | --- | --- |
| G-01 | 改密页原口令 `oldPw` 输入与大小写/数字/≥10 位规则 | `apps/web/src/api/http.ts:94`（`SessionChangePasswordInputV1` 仅 `{ newPassword }`）；`apps/web/src/components/ChangePasswordForm.tsx:1-6`（`PASSWORD_LENGTH_V1` 8–128 字符，允许中文空格） | 否 | 转入 `proposal.md` 范围外；改密表单仅展示真实长度规则提示与双次输入校验 |
| G-02 | F8 账号重新启用（`enable-account`）、工程恢复（`resume-project`）、工程简称、部门、最后登录时间、组件响应延迟与“立即核检” | `apps/web/src/pages/ops/opsShared.tsx:166-174`（7 项命令）；`apps/web/src/api/agentAuditOperations.ts:997-1035, 1337-1356`（无上述字段） | 否 | 转入范围外；仅保留 7 项真实命令与既有字段，“刷新”按钮仅重调 `health.reload()` |
| G-03 | F8 `/ops/workflows` 原型只读清单 vs 生产全量读写能力 | `apps/web/src/pages/ops/WorkflowManagementPage.tsx:71-143`（含 `publish`/`restore-default`/`deactivate`/`rollback`）；原型 `station2.js:878-917` 仅为只读表 | 否（不可退化） | 仅升级视觉容器，**完整保留**全部 4 类真实工作流写命令与审计回执 |
| G-04 | F3 工程侧全局账号目录新增非成员 | `apps/web/src/pages/project/ProjectMembershipForm.tsx:9-11`、`PJ-R2` 明确禁止向工程成员暴露全局账号目录 | 否（契约红线） | 转入范围外；保留 F3 现有成员修订/移除，提供清晰指引前往 `/ops/access`（系统管理员）添加非成员 |
| G-05 | F6 一步原子创建新空间区段（授权空间 + 业务修订合并提交） | `apps/web/src/api/engineeringWorkspace.ts:329, 431`、`PJ-R1` 明确禁止假装跨模块原子事务 | 否（契约红线） | 转入范围外；在 F6 单元页提供清晰的“第 1 步：新建授权空间 → 第 2 步：登记空间业务修订”两步独立确认链路，阶段失败保留已成功事实 |
| G-06 | F6 `/scope/adoption` 公共资料级清洗队列与重登恢复演示横幅 | `apps/web/src/api/materials.ts:90` 仅支持采用/调范围/撤回；工程资料清洗归属 S2 `SourceProcessingActions.tsx` | 否 | 转入范围外；`/scope/adoption` 专注公共资料采用生命周期，工程资料清洗由 `ui-03` 在 S2 承接 |
| G-07 | F6 `/scope/rules` 前端单条条款编辑/删除/恢复与点击标绿解决 issue | `apps/web/src/api/projectRules.ts:16-36`、`ProjectRuleCompilationPage.tsx:146-190` 仅支持 `submit-feedback`/`compile-revision`/`confirm-and-publish` | 否 | 转入范围外；采用三步视觉引导与并排原文对照，但不加前端假 CRUD |
| G-08 | F2 单条知识草稿手填 CRUD、全库条目总数、风险矩阵硬编码 5×5 与实时落点、证据抽屉原文正文 | `apps/web/src/api/operations.ts:657, 1700, 1836, 1985`、`RiskMatrixPage.tsx:71-144`、`EvidenceDrawer.tsx:150-255` | 否（含脱敏红线） | 转入范围外；保留 JSON 导入与草稿发布、总览仅读 `readCurrentReleaseSet`、矩阵动态维度适配、`EvidenceDrawer` 绝不呈现段正文原文 |

### 原型第 2–3 站 16 项演示控件剔除清单（施工硬约束）

1. 登录页实名账号一键填入列表（`station2.js:298-323, 2209-2218` `auth-pick-account`）
2. 登录页“直接体验首次改密”与改密页“返回常规登录”模式切换按钮（`station2.js:294, 366, 2202-2208` `auth-switch-mode`）
3. 登录页“模拟会话过期回跳”按钮（`station2.js:295, 2219-2226` `auth-simulate-expired`）
4. 登录页顶栏演示免责提示条与“返回当前工作台”按钮（`station2.js:383-386`）
5. F8 非管理员拦截页“切换为系统管理员（赵工）体验”按钮及硬编码联系人“赵工”（`station2.js:439, 443, 447` `switch-role`）
6. F8 假启用账号（`f8-toggle-acc-status` 启用分支）、假恢复工程（`f8-toggle-proj-status` 恢复分支）与假服务核检翻转（`station2.js:2370-2394, 2494-2534`）
7. F3 工程侧从全局账号目录添加新成员表单（`station2.js:1029-1040, 2550-2593` `f3-toggle-add`/`f3-submit-add`）
8. F6 工程上下文“模拟会话超时保留草稿”按钮（`station2.js:2714-2721` `f6-test-expired-draft`）
9. F6 单元与工序“点击标绿已补齐缺项 / 快速添加缺项 / 快捷初始化空白单元”内存写按钮（`station2.js:2884-2973` `f6-init-unit`/`f6-resolve-missing`/`f6-add-missing`）
10. F6 `/scope/adoption` 伪造的公共资料级清洗队列与“模拟刷新/重登恢复清洗任务”横幅按钮（`station3.js:246-259, 2402-2524` `clean-*`/`clean-simulate-recover`）
11. F6 `/scope/rules` 前端单条条款编辑/删除/恢复与“确认口径并解决”一键标绿 issue 按钮（`station3.js:659, 2574-2626` `rule-start-edit`/`rule-save-edit`/`rule-delete-clause`/`rule-restore-clauses`/`rule-resolve-issue`）
12. F2 顶部“切换空库引导视角 / 恢复广白区间已发布视图”按钮（`station3.js:957-959, 1027, 2697-2701` `f2-toggle-empty`）
13. F2 工序模型/风险源/指标体系/规范库/案例库单条草稿手填表单（`station3.js:1243-1277, 2728-2760, 2847-2880, 2917-2922, 2974-3011, 3042-3074` `*-submit-draft`）
14. F2 风险矩阵页硬编码 5×5 维度与广白风险台账实时落点及“定位至 S1 单元”按钮（`station3.js:1748-1892`、`data.js:1740-1775`）
15. 证据抽屉呈现资料段原文前后文与 `<mark>` 条文高亮（`station3.js:2169-2214`、`data.js:1191-1260` `evidenceDocs`）
16. 原型第 2–3 站硬编码示范工程与虚构人物文案（“广白区间”“芳白城际”“变径一号”“陈工”“赵工”“林工”“周工”及 `data.js:926-1950`）

## 影响方案的未知项与实验

无会改变契约、设计或任务拆分的未解决未知项。全部既有生产页面路径、导出符号、API 契约与既有测试（`governance-groups.test.ts`、`scope-units.test.tsx`、`engineering-bindings.test.tsx`、`project-rule-compilation.test.tsx`）均已通过静态源码阅读核实；本规划阶段未执行测试或构建命令（实跑验证归 `apply` 阶段按 `implementation-plan.md` 第 6 节执行）。

## 结论与承接

- 现有 AUTH、F8、F3、F6、F2 与 `EvidenceDrawer` 均已接通完整生产 HTTP 端口与权限/确认原语，可直接复用 `ui-01-design-shell-and-overview` 的 `D-01`～`D-12` 公共令牌与共享组件实施原位重构。
- `governanceGroups.ts`、`knowledgeShared.tsx`、`SpatialScopeUnits.tsx`、`ScopeUnitsPage.tsx`、`ScopeBindings.tsx`、`ProjectRuleCompilationPage.tsx`、`MaterialLibraryPage.tsx` 与 `EvidenceDrawer.tsx` 的全部既有导出符号在重构中必须保持签名兼容，避免破坏既有单测与跨页复用。
- 真机桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放及真实 HTTP/PostgreSQL 验收由实施阶段按 `tasks.md` 承接。
