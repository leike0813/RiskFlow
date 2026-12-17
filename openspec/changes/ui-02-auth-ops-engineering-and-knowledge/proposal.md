# 变更提议

## Why

完成 `ui-01-design-shell-and-overview` 壳层与总览重构后，登录与首次改密（AUTH）、系统管理（F8）、成员与授权（F3）、工程准备（F6）以及机理与规则治理（F2）仍停留在旧版多表单堆叠样式，信息层级松散、缺项与历史只读态辨识弱、规则编制缺少分步对照结构、工序模型缺少有向节点总览且风险矩阵与指标权重缺少清晰视觉分区。本变更依据已评审 UI 重构原型第 2–3 站，在复用 `ui-01` 公共令牌、共享组件与统一壳层的前提下，按真实后端端口完成上述五大模块与证据抽屉的视觉和交互重构，严守权限隔离、版本保真与脱敏边界。

## What Changes

1. **AUTH 登录与首次改密重构（`LoginPage.tsx`、`ChangePasswordPage.tsx`、`ChangePasswordForm.tsx`）**：
   - 将 `/login` 与 `/change-password` 升级为对齐原型第 2 站的左右双栏工程入口壳层（左侧系统定位与状态说明，右侧登录/改密表单与会话失效提醒横幅）。
   - 改密页严格沿用生产 `PASSWORD_LENGTH_V1`（8–128 字符，支持中文与空格，仅提交 `newPassword`），不引入原型 `oldPw` 字段与大小写强制校验，保留登录代次守卫与 `next` 安全回跳。
2. **F8 系统管理重构（`OperationsPage.tsx`、`AccessPage.tsx`、`HealthPage.tsx`、`ModelVersionsPage.tsx`、`WorkflowManagementPage.tsx`、`MaterialLibraryPage.tsx`）**：
   - 升级 `/ops` 及 5 个子页的二级页签条（`.rf-subtabs` 风格）、台账表、主从分栏与卡片布局；非管理员访问显示结构化安全拦截态。
   - `/ops/access` 仅保留真实 7 项受权管理命令（创建/停用/重置账号、开通/暂停工程、成员修订、公共资料维护授权修订）及既有高影响二次勾选；`/ops/workflows` **完整保留**发布配置、恢复默认、停用与回滚全部真实写能力；`/ops/health` 与 `/ops/model-versions` 仅呈现服务端安全元数据。
3. **F3 成员与授权重构（`ProjectMembersPage.tsx`、`ProjectMembershipForm.tsx`）**：
   - 以“工程成员与空间授权 / 资料访问授权”清晰双区结构组织既有受权能力，补齐“新建空间区段归位至 F6”与“新增非成员账号在 `/ops/access`”的真实引导条，保留既有授权空间修订与工程内共享/指定可见维护，绝不向工程侧暴露全局账号目录。
4. **F6 工程准备重构（`ScopeUnitsPage.tsx`、`SpatialScopeUnits.tsx`、`ScopeBindings.tsx`、`ProjectContextPage.tsx`、`ProjectRuleCompilationPage.tsx`、`MaterialLibraryPage.tsx`）**：
   - 统一工程准备 4 类二级入口（`/scope`、`/scope/context`、`/scope/adoption`、`/scope/rules`）与工程上下文三列事实网格、缺项提示及 sessionStorage 草稿保护。
   - `/scope` 单元与工序采用左区段目录 + 右单元/绑定详情主从布局，保留文字字段辨认与「设为当前范围」原子切换，同时将“新建授权空间”与“追加空间业务修订”保持为两步独立确认命令，不假造跨模块原子事务。
   - `/scope/adoption` 聚焦公共资料采用、范围调整与撤回的卡片化核对（不编造公共资料清洗队列）；`/scope/rules` 引入三步步骤条与并排原文对照面板，所有修订与发布仍严格走 `submit-feedback`、`compile-revision` 与 `confirm-and-publish`。
5. **F2 机理与规则治理（总览 + 8 子页）与证据抽屉视觉升级**：
   - `/knowledge` 总览升级为分组子导航 + 8 域卡片总览，仅消费 `readCurrentReleaseSet` 真实生效版本，不扫描全库统计总数；8 个子页（`ProcessModelGovernancePage.tsx`/`ProcessModelContent.tsx`、`MechanismLibraryPage.tsx`、`RuleSetsPage.tsx`、`IndicatorConfigurationPage.tsx`/`AssessmentConfigurationImport.tsx`、`RiskMatrixPage.tsx`、`MeasureLibraryPage.tsx`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx`）统一采用新版台账/卡片/权重占比条/有向 SVG 工序节点图（由真实 `nodes` 与 `dependencyEdges` 派生）与动态维度风险矩阵（不硬编码 5×5）。
   - 保留既有 JSON 首版草稿导入、评估配置批次登记与草稿确认发布链路，不添加无后端支撑的单条草稿手填 CRUD 表单。
   - 升级 `EvidenceDrawer.tsx` & `.css` 为 480px 三段式侧抽屉视觉，严守 `evidence-access` 脱敏两态，在任何授权状态下均**禁止**呈现资料段正文原文。
6. **显式剔除原型第 2–3 站全部 16 项演示控件**（登录预填账号/一键填入、模拟过期/重登恢复按钮、F8 切管理员按钮、F2 切换空库视角按钮、前端假 CRUD 表单、广白/芳白/陈工/赵工硬编码等）。

## 完成判据

- `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check` 及相关单元测试（含 `governance-groups.test.ts`、`scope-units.test.tsx`、`engineering-bindings.test.tsx`、`project-rule-compilation.test.tsx`、`business-routes.test.ts`、`ssr-shells.test.tsx`）全部通过，既有导出函数签名保持向后兼容。
- `/login` 与 `/change-password` 完成双栏布局重构，严格遵守 `PASSWORD_LENGTH_V1`（8–128 字符，无 `oldPw`），无任何预设账号或模拟会话控件。
- F8 5 子页仅呈现当前服务端系统管理员身份允许的真实能力，7 项管理命令与 `/ops/workflows` 全部真实写能力（发布/恢复默认/停用/回滚）完整可用，无假启用/假恢复/假探测入口。
- F3 与 F6 各二级承载沿既有规范地址与 `useScopeAction()` 原子范围替换运行；F3 不泄露全局账号目录；F6 授权空间创建与业务修订保持独立确认；`/scope/adoption` 不出现伪造清洗队列；`/scope/rules` 三步视觉与原文对照严格绑定既有编译会话命令。
- F2 总览与 8 子页完成分组导航、SVG 工序有向图、动态维度矩阵与业务字段卡片/台账升级，不扫描全库、不新增单条假 CRUD；`EvidenceDrawer` 完成抽屉视觉升级且在任何授权下均不输出段正文原文。
- 在 1280×720、1440×900、1920×1080 窗口与 100%/200% 原生缩放下，全部页面键盘可达、焦距不被遮挡、宽表与矩阵局部滚动且页面无整体横向溢出。

## Capabilities

### Modified Capabilities

- `web/engineering-and-knowledge-ui`: 更新 AUTH、F3、F6、F2 所属 12 条既有 Requirement 的视觉组织、交互呈现与防漂移边界（独占本批次，不触碰归属 `ui-03` 的 S2 资料与监测 Requirement）。
- `web/agent-audit-and-operations-ui`: 更新 F8 所属 2 条既有系统管理 Requirement 的布局组织、7 项管理命令边界与身份呈现（独占本批次，不触碰归属 `ui-05` 的 F1/F4/F5/F7/S8/S9 Requirement）。

## 依赖与范围外

- **直接依赖**：`ui-01-design-shell-and-overview`（复用其跨阶段公共契约 `D-01`～`D-12`：正序风险四级色令牌、壳层尺寸、共享基础组件与单一左侧导航）。
- **新增外部依赖**：无（复用现有 `react`、`antd` 与原生 SVG/CSS）。
- **服务端能力缺口与明确范围外清单**：
  1. **改密原口令校验与复杂度规则**（证据：`apps/web/src/api/http.ts:94` `SessionChangePasswordInputV1` 仅含 `newPassword`；`apps/web/src/components/ChangePasswordForm.tsx:1-6` 遵循 `PASSWORD_LENGTH_V1` 8–128 字符）：不新增 `oldPw` 输入框与大小写/数字强制规则。
  2. **F8 账号重新启用、工程恢复、简称/部门/最后登录时间/服务延迟**（证据：`apps/web/src/pages/ops/opsShared.tsx:166-174` 仅 7 项命令；`apps/web/src/api/agentAuditOperations.ts:997-1035, 1337-1356` 无上述字段）：不伪造启用/恢复命令、部门/延迟/最后登录列或假健康重测。
  3. **F3 工程侧从全局账号目录新增非成员**（证据：`apps/web/src/pages/project/ProjectMembershipForm.tsx:9-11` 与 `PJ-R2` 禁止向工程成员暴露全局账号目录）：新增非成员继续在 `/ops/access` 完成。
  4. **F6 新建授权空间与业务修订跨模块原子提交**（证据：`PJ-R1` 明确禁止假装跨模块原子事务；`apps/web/src/api/engineeringWorkspace.ts:329, 431` 为两套独立命令）：保留两步独立确认与阶段容错。
  5. **F6 `/scope/adoption` 公共资料级清洗队列与重登恢复演示横幅**（证据：`apps/web/src/api/materials.ts:90` 仅支持 `adopt`/`adjust-scope`/`withdraw`，无公共资料级清洗端口；工程资料清洗归属 S2 `SourceProcessingActions.tsx`）：不编造公共资料清洗队列。
  6. **F6 `/scope/rules` 前端单条条款 CRUD 改写与点击标绿 issue**（证据：`apps/web/src/api/projectRules.ts:16-36` 仅支持会话准备、反馈提交、编译修订与确认发布）：严禁前端假改条款或假解决 issue。
  7. **F2 单条草稿手填 CRUD 表单、全库统计总数、风险矩阵实时落点聚合与证据抽屉段正文原文**（证据：`apps/web/src/api/operations.ts:657, 1700, 1836, 1985`、`证据抽屉必须经 evidence-access 呈现脱敏两态`）：保留既有 JSON 导入/配置批次登记/草稿发布，总览仅读 `readCurrentReleaseSet`，矩阵动态适配维度不拉取全库风险落点，证据抽屉永不显示段正文原文。
  8. **S2 资料与监测、S3 风险识别、S4/S5 评估处置、F1/F4/F5/F7/S8/S9**：分别由 `ui-03`、`ui-04`、`ui-05` 承接。

## RI / RA 追踪

本变更仅重构 AUTH、F8、F3、F6、F2 界面与证据抽屉的视觉层次和受控交互，不改变识别步骤（RI-S1–RI-S6）与评估步骤（RA-S1–RA-S7）的领域模型、规则编译冻结语义、知识版本发布授权与追溯链路；继续保持 RI-S1/RI-S3/RI-S4/RI-S6 与 RA-S1–RA-S7 的版本保真、授权隔离与证据脱敏边界。

## 决策与授权依据

- **用户已批准范围**：用户已授权以原型目录 `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6` 第 2–3 站为视觉和交互蓝本，在 `D:\Workspace\Code\JavaScript\RiskFlow` 下使用 `riskflow-dev` schema 编写 `ui-02-auth-ops-engineering-and-knowledge` 全部 6 类规划工件，并复用 `ui-01-design-shell-and-overview` 已定死的跨阶段公共契约 `D-01`～`D-12`。
- **操作边界**：本阶段仅编写并严格校验 OpenSpec 规划工件，不创建 `delivery.md`，不修改任何生产源码，不安装依赖，不执行 Git 修改操作；实际施工待后续 apply 授权。
