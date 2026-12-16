# 旧功能盘点 D 组：治理与系统管理域

Type: task
Status: resolved

本组是产品票据 08「旧功能盘点：页面 × 功能 × 现状证据」的一个分组资产，登记事实，不判断保留或退役；随票据 08 结案，裁定由票据 09 做。

## 范围

- 目录：`apps/web/src/pages/ops/` 下全部 7 个 `.tsx`
- 文件（均在 `apps/web/src/pages/` 下）13 个：`knowledgeShared.tsx`、`MechanismLibraryPage.tsx`、`CaseLibraryPage.tsx`、`GovernanceWorkspacePage.tsx`、`GovernanceGroupNav.tsx`、`ReviewQueueSection.tsx`、`ReviewDetailPage.tsx`、`AuditLogPage.tsx`、`InspectorPanel.tsx`、`AgentWorkbenchPage.tsx`、`AgentTaskDetailPage.tsx`、`LoginPage.tsx`、`ChangePasswordPage.tsx`

合计 20 个文件，全部覆盖。

## 判断依据的公共事实

- 视图模式定义：`apps/web/src/app/viewMode.tsx:3`（`type ViewMode = "simple" | "full"`）、`:31`（`ViewModeProvider`）、`:61`（`useViewMode`）。
- 默认模式：`apps/web/src/app/viewMode.tsx:48-49` —— 账号为空或系统管理员默认 `full`，其余默认 `simple`；用户选择按账号存 localStorage（`:17-24`）。
- `ViewDisclosure` 的模式语义：`apps/web/src/components/ViewDisclosure.tsx:11-21`（`viewDisclosureOpenV1`：完整视图恒展开、简洁视图默认折叠；`required` 或用户展开时强制展开；`collapsible` 在任何模式都从收起开始）、`:47`、`:55`（完整视图隐藏折叠标题）。
- `DataTable` 的模式语义：`apps/web/src/components/DataTable.tsx:43-45`（简洁视图过滤 `secondary: true` 的列）、`:76-86`（简洁视图下提供「显示完整列」开关）。
- `Card` 的模式语义：`apps/web/src/components/Card.tsx:11`、`:32-38` —— 只有传 `simpleDisclosure` 才包 `ViewDisclosure`。本组 20 个文件均未传该属性（全目录检索命中仅在 `AssessmentRecordPage.tsx`、`WarningDetailPage.tsx` 等非本组文件）。
- 简洁视图的纯样式规则：`apps/web/src/theme/simple.css`（共 157 行）。该文件只改字号、行高、控件高度、页面 padding 与并列栏转单列（`:3-6`、`:8-22`、`:59-66`、`:68-70`、`:130-152`），注释明确「不隐藏业务内容或改变风险颜色」（`:1-2`）。
- `components/SectionTabs.tsx` 与 `components/PageStateView.tsx` 全目录检索均未出现 `useViewMode` 或 `data-view-mode`，故二者不随视图模式折叠。

---

## `apps/web/src/pages/ops/AccessPage.tsx`

1. **用户可见功能**
   - 系统管理身份确认后进入账号与工程开通；非系统管理员只看到「当前会话不具备系统管理身份」卡（`:363-370`）。
   - 上下文行显示系统管理员账号、获准管理动作数量，以及「系统管理身份不授予任何工程业务或资料访问权限」的固定说明（`:374-380`）。
   - 创建账号：登录名、姓名、初始口令三个输入框 + 「创建账号」按钮；初始口令不提供默认值、提交后立即清空（`:407-482`）。
   - 账号目录表：账号（姓名 + 登录名）、状态、是否需首次改密、公共资料维护资格（管理员默认 / 已授予 / 未授予）、重置口令、停用账号；公共资料维护资格列内直接提供「授予维护」/「撤销授予」按钮（`:484-694`）。
   - 重置口令：行内展开新口令输入框 + 「确认重置」/「取消」（`:566-635`）。
   - 停用账号按钮（高影响，已停用账号禁用）（`:637-670`）。
   - 开通工程：内嵌 `ProjectOpeningForm`（工程标识 + 初始工程风险负责人），提交前进入确认（`:696-735`）。
   - 工程开通状态表：工程、访问状态、「查看成员」、「暂停工程」（`:737-824`）。
   - 成员与空间范围：所选工程的成员表（成员、角色、空间范围个数、状态、修订）与空间范围目录（空间范围、状态）；「修订」后出现成员权限修订表单（角色 chips、空间范围 chips、成员状态下拉、提交修订 / 取消）（`:826-1199`）。
   - 最近一次管理命令结果卡，列出动作、对象与命令标识（`:382-400`）。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`，未使用 `ViewDisclosure`，也未给 `Card` 传 `simpleDisclosure`，因此两种模式下**内容与折叠状态完全一致**，没有按模式隐藏或折叠的区域。
   - 唯一差异来自 `apps/web/src/theme/simple.css`：简洁视图下 `.op-master-detail`、`.op-field-grid` 变为单列（`simple.css:130-152`），页面 padding 改为 `--page-padding`（`simple.css:68-70`），表单控件字号与最小高度提升（`simple.css:8-16`）。
   - 本页数据表为原生 `<table class="op-table">`（`:490`、`:853`、`:967`），不经过 `DataTable`，因此不受「简洁视图隐藏 secondary 列」机制影响。

3. **是否接入分层组件**
   - Card：已接入（`:365`、`:383`、`:407`、`:484`、`:696`、`:737`、`:826`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:390`、`:676`、`:814`、`:833`、`:928`、`:996`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readSystemIdentity`（`apps/web/src/api/agentAuditOperations.ts:1129`）、`listSystemAccounts`（`:1209`）、`listSystemProjects`（`:1229`）、`listSystemMemberships`（`:1244`）、`listSystemSpatialScopes`（`:1265`）。
   - 写命令准备：`prepareCreateSystemAccount`（`:1347`）、`prepareResetSystemAccountPassword`（`:1381`）、`prepareDisableSystemAccount`（`:1365`）、`prepareOpenSystemProject`（`:1398`）、`prepareSuspendSystemProject`（`:1414`）、`prepareReviseSystemMembership`（`:1429`）、`prepareReviseMaterialLibraryGrant`（`:1460`）。
   - 写命令提交：`sendAdministrationCommand`（`:1326`）。
   - 辅助：`useSystemRead`（`apps/web/src/pages/ops/opsShared.tsx:37`）、`useSystemConfirmationScope` / `ConfirmButton`（`apps/web/src/components/ConfirmButton`）、`ProjectOpeningForm`（`apps/web/src/pages/project/ProjectOpeningForm.tsx`）。

5. **证据位置**：`apps/web/src/pages/ops/AccessPage.tsx:174-353`（身份门禁与命令计划）、`:407-482`（创建账号）、`:484-694`（账号目录）、`:696-824`（工程开通与状态）、`:826-1199`（成员与空间范围）、`:1210-1264`（确认原语与提交）、`:212-215`、`:242-245`（口令只存在于组件状态）。

---

## `apps/web/src/pages/ops/WorkflowManagementPage.tsx`

1. **用户可见功能**
   - 工作流管理页，非系统管理员显示「无权访问」卡（`:129-132`）。
   - 左列表：工作流目录（标题 + 有效版本），点击切换选中项（`:138-152`）。
   - 右侧详情卡：工作流类型、代码版本、有效配置版本、发布动作、执行阶段有序列表、「阶段流转」原生折叠（`:174-200`）。
   - 配置卡：标题随状态在「当前配置」/「历史配置」间切换；每个提示词一项，折叠区显示默认提示词，正文为 `textarea`（可编辑或只读）；每个参数一项，显示默认值与上限，`input type=number` 限 min/max（`:201-295`、`:209-259`）。
   - 「发布」与「恢复默认」按钮 → AntD `Modal` 二次确认（`:260-279`、`:337-350`）。
   - 命令结果：已发布 / 发布冲突 / 配置未通过校验三种状态文案（`:285-294`）。
   - 发布历史列表，含「返回最新记录」与「更早记录」按钮（`:296-324`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致，无按模式折叠。
   - 简洁视图下 `.op-master-detail`（左右主从栏，`:136`）与 `.op-field-grid`（`:175`、`:108`）变为单列（`simple.css:130-152`）。
   - 「阶段流转」与「查看默认提示词」使用原生 `<details>`（`:189-199`、`:214-220`），两种模式都默认收起、由用户展开，与视图模式无关。

3. **是否接入分层组件**
   - Card：已接入（`:130`、`:157`、`:174`、`:201`、`:296`）。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readSystemIdentity`（`apps/web/src/api/agentAuditOperations.ts:1129`）、`readWorkflowCatalog`（`apps/web/src/api/workflowManagement.ts:42`）、`readWorkflowDetail`（`:50`）。
   - 写：`sendWorkflowCommand`（`apps/web/src/api/workflowManagement.ts:67`）。
   - 参数枚举来自 `@riskflow/contracts/workflows` 的 `WorkflowPackageParameterV1Schema`（`:5-10`、`:23`）。

5. **证据位置**：`apps/web/src/pages/ops/WorkflowManagementPage.tsx:28-54`（状态与读）、`:68-107`（命令构造与提交）、`:120-200`（目录与详情）、`:201-295`（配置编辑）、`:296-324`（发布历史）、`:337-350`（确认弹窗）。
   - 补充事实：本页使用 `OpsPage`，而 `OpsPage` 渲染的 `OPS_TABS`（`apps/web/src/pages/ops/opsShared.tsx:85-91`）只含账号与工程开通、数据源、运行健康、模型版本、备份与恢复五项，**不含工作流管理**；本页路由为 `/ops/workflows`（`apps/web/src/app/business-routes.ts:624-631`）。

---

## `apps/web/src/pages/ops/opsShared.tsx`

1. **用户可见功能**
   - 本文件是系统管理域的共享件，不是独立路由页面。它承载五类可见输出：
   - `OpsPage`（`:96-119`）：系统管理页外框 —— 一级标题、副标题、五个二级页签（账号与工程开通 / 数据源 / 运行健康 / 模型版本 / 备份与恢复，`:85-91`）与页面内容。
   - `SystemReadView`（`:122-162`）：把系统读的五种非就绪态（loading / forbidden / unavailable / error）映射为统一骨架，并支持 `emptyMessage`、`forbiddenHint`、`onRetry`。
   - `Field`（`:263-276`）：字段分组中的一格（标签在上、取值在下）。
   - 显示映射常量（用户可见文案来源）：系统管理动作与标签（`:167-185`）、账号 / 工程 / 成员 / 空间范围状态标签（`:194-212`）、预置角色名（`:214-220`）、状态色调（`:223-233`）、健康状态与原因码（`:235-247`）、资料解析状态（`:249-254`）、清洗可用性（`:256-260`）、时间格式化（`:279`）。
   - `useSystemRead`（`:37-81`）：单在途请求、卸载即中止、迟到响应不覆盖新一次读取；鉴权类失败（`NOT_FOUND` / `AUTHENTICATION_REQUIRED`）收敛为 forbidden，路由不可用收敛为 unavailable，其余只保留结构化错误码。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`，未使用 `ViewDisclosure` / `DataTable` / `Card` → 两种模式下共享件自身行为一致。
   - 间接影响：`OpsPage` 渲染的 `.page` 在简洁视图下使用 `--page-padding`（`simple.css:68-70`）；`SectionTabs` 与 `PageStateView` 经检索未引用 `useViewMode`，不随模式折叠。

3. **是否接入分层组件**
   - Card：未接入。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 无业务读函数、无写命令。仅引入基础设施：`C09HttpError` / `clientErrorCode`（`apps/web/src/api/client`）、`makeSafeHttpError`（`apps/web/src/api/http`）、`C09RouteUnavailableError`（`apps/web/src/api/openapi`）、`PageStateView`、`SectionTabs`。
   - 记录一项代码事实：无权提示的固定能力语义为 `FORBIDDEN_CAPABILITY = "agent-task.read"`（`:21`），五类系统页共用（`:144`）。

5. **证据位置**：`apps/web/src/pages/ops/opsShared.tsx:21`、`:37-81`、`:85-91`、`:96-119`、`:122-162`、`:167-279`。

---

## `apps/web/src/pages/ops/ModelVersionsPage.tsx`

1. **用户可见功能**
   - 系统管理身份门禁；非管理员显示「当前会话不具备系统管理身份」卡（`:167-171`）。
   - 左列表：按任务类型列出模型版本条目，每项显示任务类型名与支持触发模式（内嵌执行 / 交互执行），点击切换选中项（`:70-103`）。
   - 右侧详情卡：任务类型、支持模式（`:107-119`）。
   - 编号与版本折叠区：任务类型、部署、模型版本、提示模板、工具策略、预算策略、服务构建（存在时）（`:120-155`）。
   - 页面顶部上下文行显示任务类型项数（`:64`）。
   - 明确不含发布、回退、微调动作（文件头注释 `:8-9`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致。
   - 简洁视图下 `.op-master-detail`（左右主从栏，`:70`）与 `.op-field-grid`（`:108`）变为单列（`simple.css:130-152`）。
   - 编号与版本为原生 `<details>`（`apps/web/src/components/TechnicalDetails.tsx:15-16`），两种模式都默认收起。

3. **是否接入分层组件**
   - Card：已接入（`:66`、`:107`、`:167`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:120`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readSystemIdentity`（`apps/web/src/api/agentAuditOperations.ts:1129`）、`readSystemModelVersions`（`:1531`）。
   - 无写命令。
   - 标签来源：`AGENT_TASK_TYPE_LABELS`（`apps/web/src/agent/agentShared.tsx`）、`TRIGGER_MODE_LABEL`（本地常量 `:24-27`）。

5. **证据位置**：`apps/web/src/pages/ops/ModelVersionsPage.tsx:29-49`（身份与读）、`:59-103`（主从列表）、`:105-160`（详情与折叠区）、`:166-172`（无权分支）。

---

## `apps/web/src/pages/ops/HealthPage.tsx`

1. **用户可见功能**
   - 系统管理身份门禁；无系统管理身份时**不发请求**，直接抛出结构化失败（`:36-44`），页面显示「当前会话不具备系统管理身份」卡（`:126-130`）。
   - 组件状态上下文行：组件数量、采集时点（`:65-70`）。
   - 组件状态表：组件（API / PostgreSQL / 工件存储 / 模型网关，未登记则原样显示）、状态标签（可用 / 不可用 / 降级 / 未知）、说明（稳定原因码的中文映射，未登记显示「—」）（`:71-107`）。
   - 空态「当前部署未提供组件健康状态」（`:59`、`72-74`）。
   - 编号与版本折叠区：每个组件的原始标识与原因码（`:108-118`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致。
   - 本页使用原生 `<table class="op-table">`（`:77`），不经过 `DataTable`；`simple.css:59-66` 的行高规则只作用于 `.data-table tbody td` 与 `.ant-table-tbody > tr > td`，对本页原生表格不生效。

3. **是否接入分层组件**
   - Card：已接入（`:71`、`:126`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:108`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readSystemIdentity`（`apps/web/src/api/agentAuditOperations.ts:1129`）、`readSystemHealth`（`:1514`）。
   - 无写命令。
   - 辅助：`useSystemRead`（`apps/web/src/pages/ops/opsShared.tsx:37`）、`SystemReadView`（`:122`）、`HEALTH_STATUS_LABEL` / `HEALTH_REASON_LABEL` / `STATUS_TONE`（`opsShared.tsx:223-247`）。

5. **证据位置**：`apps/web/src/pages/ops/HealthPage.tsx:27-32`（组件标签）、`:34-44`（身份门禁与请求抑制）、`:46-121`（组件状态表）、`:126-131`（无权分支）。

---

## `apps/web/src/pages/ops/DataSourcesPage.tsx`

1. **用户可见功能**
   - 工程上下文取自 URL 查询参数 `project`（`:35-36`）；未选工程时显示说明卡，提示已登记资料与监测系列属工程业务事实、系统管理本身不需要工程上下文（`:56-61`）。
   - 已选工程时的「当前工程」编号折叠区（`:52-54`）。
   - 已登记资料表：资料（来源名称 / 文档类型）、文档类型、形成时间、来源单位、解析状态（已登记 / 处理中 / 已解析 / 解析失败）、清洗可用性（全部可用 / 部分可用 / 不可用）（`:72-105`）。
   - 监测系列表：监测指标、监测对象、标准单位、批次数（`:134-156`）。
   - 连接定义卡：明确「当前没有可查看的连接定义，也没有可执行的连接操作」（`:183-185`）。
   - 编号与版本折叠区：资料标识与版本、资料段集引用、监测系列标识与版本、空间范围引用、最新快照引用（`:106-121`、`:157-176`）。
   - 无权提示文案明确「系统管理身份不等于工程资料访问权限」（`:68`、`:130`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致。
   - 本页使用原生 `<table class="op-table">`（`:74`、`:136`），不经过 `DataTable`。

3. **是否接入分层组件**
   - Card：已接入（`:57`、`:72`、`:134`、`:183`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:53`、`:106`、`:157`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`listSourceCatalog`（`apps/web/src/api/operations.ts:268`）、`listMonitoringSeries`（`:407`）。
   - 无写命令。
   - 辅助：`useSystemRead`（`apps/web/src/pages/ops/opsShared.tsx:37`）、`formatDateTime` / `SOURCE_PARSE_STATUS_LABEL` / `CLEANING_AVAILABILITY_LABEL`（`opsShared.tsx:249-279`）。

5. **证据位置**：`apps/web/src/pages/ops/DataSourcesPage.tsx:32-47`（工程参数与两次读）、`:49-62`（未选工程分支）、`:64-181`（两个目录分区）、`:183-185`（连接定义缺席）。

---

## `apps/web/src/pages/ops/BackupPage.tsx`

1. **用户可见功能**
   - 整项能力当前未接入，页面只呈现缺席事实（文件头注释 `:3-7`）。
   - 「暂无可查看的备份策略或恢复点」上下文行（`:16`）。
   - 备份策略卡：策略版本、覆盖范围、频率与保留、发布审计，四项全部显示「未提供」（`:18-33`）。
   - 恢复点卡：「当前没有可列出的恢复点，也没有可执行的恢复操作」（`:35-37`）。
   - 返回运行健康的链接（`:39-41`）。
   - 页面不发任何备份恢复相关 HTTP 请求，也不提供恢复或危险动作按钮（注释 `:5-7`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致。
   - 简洁视图下 `.op-field-grid` 变为单列（`simple.css:130-152`）。

3. **是否接入分层组件**
   - Card：已接入（`:18`、`:35`）。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 无读函数、无写命令（页面不发任何请求）。

5. **证据位置**：`apps/web/src/pages/ops/BackupPage.tsx:1-11`（缺席声明）、`:13-43`（页面内容）。

---

## `apps/web/src/pages/knowledgeShared.tsx`

1. **用户可见功能**
   - 治理域规范标题与知识对象类型中文名（`:28-54`），供各治理页共用。
   - 治理状态筛选行：全部 / 草稿 / 待审核 / 已发布 / 已停用（`:106-141`），写入地址栏；切换筛选会清空发布、修订与条目参数（`:494-512`）。
   - 治理状态标签（草稿 / 待审核 / 已发布 / 已停用，配色见 `:99-104`）（`:144-151`）。
   - 紧凑统计条（`:154-169`）。
   - `GovernanceCatalogSection` 的可见输出（`:412-607`）：
     - 目录 `Card` + `DataTable`：对象类型、治理状态、当前版本、更新时间；行点击写回精确选择参数（`release`+`releaseVersion` 或 `knowledgeRevision`+`knowledgeRevisionVersion`）（`:521-552`、`:252-272`）。
     - 目录分页：总数与「继续下一页」（`:553-564`）。
     - 所选版本 `Card`：版本条（已发布版本 / 审核版本、版本号、状态标签、生效时间、停用时间）（`:577-592`）。
     - 「详细内容」折叠区包裹正文（`:593-595`）。
     - 精确引用折叠区（对象标识@版本）（`:596-603`）。
   - 精确选择参数的读取规则：发布与修订两套互斥且必须成套，缺项/重复/空值/冲突一律拒绝，不回落当前发布或首条（`:192-238`）；条目定位只在本正文内定位（`:317-323`、`:325-372`）。

2. **两种视图模式下的呈现**
   - **本组唯一直接按视图模式分支的组件用法**：`ViewDisclosure title={`${title}详细内容`} required={searchParams.has("entry")}`（`:593`）。依据 `apps/web/src/components/ViewDisclosure.tsx:11-21`、`:47`、`:55`：
     - 完整视图：正文恒展开，折叠标题本身被隐藏（`hidden={!collapsible && mode === "full"}`）。
     - 简洁视图：正文默认收起，只显示可点击的标题，用户点击后展开。
     - `required` 为真（地址栏带 `entry`）时，两种模式都强制展开且标题按钮禁用。
   - `DataTable`（`:525`）本身按模式过滤 `secondary: true` 列（`apps/web/src/components/DataTable.tsx:43-45`），但本文件的四列（`:526-531`）没有 `secondary` 标记，因此简洁与完整视图的列集合相同；简洁视图也不会出现「显示完整列」开关（该开关只在存在 secondary 列时出现，`DataTable.tsx:76-86`）。
   - `Card`（`:521`、`:577`）未传 `simpleDisclosure`，不随模式折叠。

3. **是否接入分层组件**
   - Card：已接入（`:521`、`:577`）。
   - DataTable：已接入（`:525`）。
   - TechnicalDetails：已接入（`:596`）。
   - ViewDisclosure：已接入（`:593`）。

4. **依赖的读面或写命令**
   - 读：`listKnowledgeDefinitions`（`apps/web/src/api/operations.ts:802`）、`readKnowledgeRelease`（`:1684`）、`readKnowledgeRevision`（`:1660`）。
   - 无写命令：目录点击只写 URL 查询参数（`:543-550`、`:252-272`、`:494-512`）。
   - 辅助：`useEngineering` / `usePageQuery`（`apps/web/src/api/engineering`）、`clientError`（`apps/web/src/api/client`）、`GOVERNANCE_MECHANISM_ENTRIES_V1` / `governancePathTitlesV1`（`apps/web/src/pages/governanceGroups`）。

5. **证据位置**：`apps/web/src/pages/knowledgeShared.tsx:28-115`（标题、类型、生命周期）、`:118-169`（筛选、标签、统计）、`:192-238`（精确选择）、`:252-272`、`:317-372`（写回与条目断言）、`:412-607`（目录与正文装配），其中模式分支点 `:593`。

---

## `apps/web/src/pages/MechanismLibraryPage.tsx`

1. **用户可见功能**
   - 风险机理条目库（只读）。地址栏 `?entry=` 可定位单条机理并据此过滤（`:16-17`、`:38-40`）。
   - 统计条：风险事件数、已登记监测征兆数、证据定位数（`:43-58`）。
   - 每条机理卡片（`:115-189`）：标题取后果首项（未登记时显示「风险事件未登记」）、机理类型、适用工序（由工序模型节点名解析，读取失败时显示「工序名称暂不可读」并给重试按钮，`:94-101`）、地质水文适用、触发条件与前提、监测征兆标签、演化路径、状态参数、证据定位链接（`EvidenceLink`）。
   - 关联对象区（`AssociatedObjects`，`:63`）。
   - 编号与版本折叠区：机理条目标识与适用工序节点标识（`:181-186`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，未使用 `Card` → 两种模式内容一致。
   - 简洁视图下 `.kme-field` 字段格变为单列（`simple.css:130-152` 中 `.kme-field` 条目，`:142`）。
   - 「工序名称暂不可读 + 重试」是读失败分支，与视图模式无关。

3. **是否接入分层组件**
   - Card：未接入（使用原生 `<section class="kme-item">`，`:123`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:181`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readKnowledgeRelease`（`apps/web/src/api/operations.ts:1684`）读取工序模型发布版（`:82-88`）。
   - 目录与正文读取由 `GovernanceCatalogSection` 承担 → `listKnowledgeDefinitions`（`:802`）、`readKnowledgeRelease`（`:1684`）、`readKnowledgeRevision`（`:1660`）。
   - 无写命令。

5. **证据位置**：`apps/web/src/pages/MechanismLibraryPage.tsx:15-71`（页面装配）、`:73-113`（工序名读取与失败分支）、`:115-189`（机理卡片字段）。

---

## `apps/web/src/pages/CaseLibraryPage.tsx`

1. **用户可见功能**
   - 类比工程案例库（只读）。
   - 统计条：类比案例数、覆盖工法数、证据定位数（`:38-50`）。
   - 每条案例：工法名、工程条件、过程、事件、结果、处置、适用性（工法 / 地层 / 阶段）、证据定位链接（`:51-100`）。
   - 编号与版本折叠区：类比案例标识（`:97`）。
   - 空态「当前工程尚无已发布类比案例库」（`:33`）。
   - 页面显式标注「只读」（`:24`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，未使用 `Card` → 两种模式内容一致。
   - 简洁视图下 `.gov-field-grid` 变为单列（`simple.css:136`）。

3. **是否接入分层组件**
   - Card：未接入。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:97`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：目录与正文读取由 `GovernanceCatalogSection` 承担 → `listKnowledgeDefinitions`（`apps/web/src/api/operations.ts:802`）、`readKnowledgeRelease`（`:1684`）、`readKnowledgeRevision`（`:1660`）。
   - 无写命令。

5. **证据位置**：`apps/web/src/pages/CaseLibraryPage.tsx:17-108`（页面装配）、`:30-50`（目录与统计）、`:51-100`（案例字段与证据）。

---

## `apps/web/src/pages/GovernanceWorkspacePage.tsx`

1. **用户可见功能**
   - 治理根索引页：三个治理组各一张 `Card`，列出组根与组内入口的链接（地址与标签，不含条目数量或正文，`:38-56`）。
   - 「当前版本」卡：当前发布集合的各知识对象类型名与版本标签（`VersionTag`）；空态「当前工程尚无已发布知识版本」（`:58-90`）。
   - 精确引用折叠区：各对象的 `entityId@versionId`（`:83-88`）。
   - 文件注释明确：概览只读服务端已登记的当前发布集合，无权区域不披露数量或名称，根页不加载全工程正文（`:13-18`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure`，`Card` 未传 `simpleDisclosure` → 两种模式内容一致。
   - 简洁视图下 `.gov-field-grid` 会转单列，但本页未使用该类名，故无版式差异。

3. **是否接入分层组件**
   - Card：已接入（`:41`、`:58`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:83`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readCurrentReleaseSet`（`apps/web/src/api/operations.ts:1769`）。
   - 无写命令。

5. **证据位置**：`apps/web/src/pages/GovernanceWorkspacePage.tsx:19-26`（读）、`:28-56`（治理组索引）、`:58-90`（当前版本卡）。

---

## `apps/web/src/pages/GovernanceGroupNav.tsx`

1. **用户可见功能**
   - 组内入口条：按 `groupId` 渲染本组入口的 `NavLink`，当前项高亮（`:16-27`）。
   - 工程上下文入口经 `useProjectPath()` 携带当前工程与修订；系统级入口直接使用规范地址（`:20`、文件注释 `:8-12`）。
   - 入口条不发起业务查询，也不产生写命令（注释 `:10-11`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用任何分层组件 → 两种模式内容一致；无按模式隐藏或折叠。

3. **是否接入分层组件**
   - Card：未接入。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 无读函数、无写命令。
   - 辅助：`useProjectPath`（`apps/web/src/api/engineering`）、`governanceGroupEntriesV1` / `GovernanceGroupIdV1`（`apps/web/src/pages/governanceGroups`）。

5. **证据位置**：`apps/web/src/pages/GovernanceGroupNav.tsx:1-29`。

---

## `apps/web/src/pages/ReviewQueueSection.tsx`

1. **用户可见功能**
   - 复核队列区域，由 `/overview?tab=todo` 承载（注释 `:66-69`）。
   - 筛选行：复核类型、状态（全部 / 待决定 / 已决定 / 已取代），写入地址栏以保证深链可复现；改动筛选会清空旧游标与已选行（`:92-99`、`:393-424`）。
   - 队列卡标题区显示「待决定 N 项 · 本页 N 项」（`:483-491`）。
   - 多选工具条：已选数量、清空选择、全选可决定、批量通过（`:492-525`）。
   - 行内操作：通过、拒绝（各走 `ConfirmButton` 确认流）、详情链接；已过期任务给禁用的通过/拒绝并提示「目标版本已被取代，请重新领取」（`:261-390`）。
   - 批量通过：冻结多份同样的单条命令逐项执行，`impact: "high"`，不新增 bulk API（`:518-614`、注释 `:117-121`）。
   - 决定提交结果卡：每条结果含任务标识、决定标签、已登记决定标识；失败项显示错误码；等待中的运行给「查看等待运行」链接（`:430-462`）。
   - 编号与版本折叠区：复核任务、复核对象、等待中的识别任务、复核类型（`:632-652`）。
   - 游标续读「继续读取复核队列」（`:653-664`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure` → 两种模式内容一致，无按模式折叠。
   - `DataTable`（`:630`）本身按模式过滤 `secondary: true` 列（`apps/web/src/components/DataTable.tsx:43-45`），但本文件的五列（`:182-391`）都没有 `secondary` 标记，因此简洁与完整视图列集合相同，也不会出现「显示完整列」开关。
   - 本页未使用 `.rv-field-grid`，因此 `simple.css:147` 的单列规则对本页不生效。

3. **是否接入分层组件**
   - Card：已接入（`:431`、`:483`）。
   - DataTable：已接入（`:630`）。
   - TechnicalDetails：已接入（`:632`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readReviewQueue`（`apps/web/src/api/operations.ts:2506`）。
   - 写：`prepareReviewTaskDecision`（`apps/web/src/pages/ReviewDetailPage.tsx:187`）→ `prepareReviewDecision`（`apps/web/src/api/operations.ts:2558`）；`sendReviewTaskDecision`（`ReviewDetailPage.tsx:202`）= `sendReviewDecision`（`api/operations.ts:2587`）。
   - 辅助：`usePageQuery` / `useProjectPath`（`apps/web/src/api/engineering`）、`ConfirmButton` / `useProjectConfirmationScope`（`apps/web/src/components/ConfirmButton`）、`asContractReference`（`api/operations`）。

5. **证据位置**：`apps/web/src/pages/ReviewQueueSection.tsx:71-113`（筛选与队列读）、`:122-161`（决定请求与确认计划）、`:182-391`（列定义与行内动作）、`:393-424`（筛选行）、`:430-462`（结果卡）、`:483-665`（队列卡、批量通过、折叠区、续页）。

---

## `apps/web/src/pages/ReviewDetailPage.tsx`

1. **用户可见功能**
   - 复核详情页（深链 `/review-audit/tasks/:taskId?version=`）：标题「复核详情」，副标题「核对复核任务、决定依据与后续引用」（`:1115-1120`）。
   - 无法定位时给「无法定位这条复核任务，请返回复核队列重新选择」及返回链接（`:1142-1151`）。
   - 复核任务事实卡：复核类型、等待中的识别/评估任务链接、请求人、请求时间、决定时间、取代时间（`:405-484`）。
   - 按复核类型分支的正文（`:787-799`）：
     - `rule-facts` → `RuleFactsReview`（事实候选审阅）+ 统一正文（`:801-824`）。
     - `assessment-scoring` → `AssessmentScoringReview`（评分逐项改判）或「未登记可定位的评分上下文」卡（`:830-869`）。
     - `identification-group` → 修正候选读取区 + 候选正文（`:871-944`）。
     - `knowledge-revision` → 草案正文预览 `KnowledgeRevisionPreview`，按类型渲染工序模型 / 机理 / 规则 / 规范 / 案例 / 矩阵 / 措施 / 指标配置（`:950-1011`）。
   - 识别候选与证据卡：候选列表、候选正文（风险源、风险因素、风险事件、风险要素关系、机理与现场证据定位、模型置信度）（`:549-688`）。
   - 校准逐项确定性校验卡：只读逐项结果，失败不影响整体三类决定（`:694-785`）。
   - 提交决定卡：按复核类型列出其合法分支按钮（契约联合原样分支，不归并为通用「原样通过」），并可单选修正候选（`:241-402`、`:1040-1054`）。
   - 已登记决定卡：决定结果、决定人、决定时间、所选候选（`:487-543`）。
   - 决定提交结果卡：每次提交的成功/失败文案（`:1122-1132`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure` → 两种模式内容一致，无按模式折叠。
   - 简洁视图下 `.rv-field-grid` 字段格变为单列（`simple.css:147`）。
   - 本页所有编号与版本信息均放在 `TechnicalDetails`（原生 `<details>`）内，两种模式都默认收起。

3. **是否接入分层组件**
   - Card：已接入（`:411`、`:489`、`:567`、`:765`、`:862`、`:924`、`:958`、`:1040`、`:1123`、`:1144`、`:1154`）。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:386`、`:461`、`:519`、`:586`、`:653`、`:744`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readReviewTaskDetail`（`apps/web/src/api/agentAuditOperations.ts:735`）、`readCalibrationSuggestion`（`apps/web/src/api/operations.ts:4650`）、`readIdentificationRun`（`:2220`）、`readKnowledgeRevision`（`:1660`）。
   - 写：`prepareReviewDecision`（`apps/web/src/api/operations.ts:2558`）、`sendReviewDecision`（`:2587`）。
   - 本文件同时是队列页的决定构造器来源：`prepareReviewTaskDecision`（`:187`）、`sendReviewTaskDecision`（`:202`）、`reviewDecisionOptions`（`:125`）、`decideAvailability`（`:207`）。

5. **证据位置**：`apps/web/src/pages/ReviewDetailPage.tsx:83-126`（决定分支表）、`:146-202`（决定构造与提交）、`:241-402`（决定面板）、`:405-484`（事实卡）、`:487-543`（已登记决定）、`:549-688`（候选与证据）、`:694-785`（校准校验）、`:787-1011`（类型分支正文）、`:1013-1059`（统一正文装配）、`:1064-1093`（深链窄读）、`:1095-1178`（页面）。

---

## `apps/web/src/pages/AuditLogPage.tsx`

1. **用户可见功能**
   - 版本与操作审计页：按发生时间倒序查看复核、决定与授权活动（`:321-324`）。
   - 筛选与操作卡：按活动来源筛选的 chips（全部 / 业务审计 / 复核任务 / 复核拒绝 / 安全审计）、「记录时间不晚于」输入框与「应用截止时间」、刷新按钮、精确主题说明（当前显示本工程全部可查看活动 / 只显示所选对象的活动 / 所选对象信息不完整）（`:330-386`）。
   - 活动记录卡：已显示条数、截止时间（`:404-407`）。
   - 活动表列：发生时间、活动（闭合活动码中文）、来源、操作者（未登记 / 已登记操作账号）、结果（成功 / 已拒绝 / 未获授权 / 已被替代 / 失败）（`:218-268`）。
   - 「核对」列折叠区：活动编号、活动码、结果码、已登记动作、主体、目标、复核任务、复核决定、等待任务、命令、安全原因、记录时间、写入时间（`:269-313`）。
   - 游标续读「加载更早一页」，读完显示「已显示全部活动」；续页失败给可重试提示（`:413-429`）。
   - 精确主题由三键成套参数（subjectKind / subjectId / subjectVersion）定位，缺项/重复/空值被拒绝，不回落整个工程（`:126-136`、`:379-381`）。

2. **两种视图模式下的呈现**
   - 未 import `useViewMode`、未使用 `ViewDisclosure` → 两种模式内容一致。
   - `DataTable`（`:411`）本身按模式过滤 `secondary: true` 列（`apps/web/src/components/DataTable.tsx:43-45`），但本文件六列（`:218-314`）都没有 `secondary` 标记，因此简洁与完整视图列集合相同，也不会出现「显示完整列」开关。
   - 「核对」列为原生 `<details>`（`TechnicalDetails`），两种模式都默认收起。

3. **是否接入分层组件**
   - Card：已接入（`:330`、`:404`）。
   - DataTable：已接入（`:411`）。
   - TechnicalDetails：已接入（`:251`、`:280`、`:380`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 读：`readReviewActivities`（`apps/web/src/api/agentAuditOperations.ts:810`），首屏与续页各调用一次（`:84-93`、`:192-203`）。
   - 无写命令：筛选与截止时间只写 URL 查询参数（`:339-344`、`:351-358`）。
   - 辅助：`readReferenceTriple`（`apps/web/src/pages/knowledgeShared.tsx:380`）、`useEngineering` / `usePageQuery`（`apps/web/src/api/engineering`）。

5. **证据位置**：`apps/web/src/pages/AuditLogPage.tsx:20-58`（文案与映射）、`:67-108`（活动读）、`:123-216`（筛选与续页）、`:218-314`（列定义）、`:316-386`（页面与筛选卡）、`:388-437`（活动表）。

---

## `apps/web/src/pages/InspectorPanel.tsx`

1. **用户可见功能**
   - 同屏全链路追溯检查器：标题「全链路追溯检查器」、主体说明（资料、工序、机理、记录、评估、预警、处置与偏差的八环节顺序核对）（`:28-34`）。
   - 链渲染由 `TraceChainView` 承担（`:42`）；空态「该主体暂无可证明的追溯链边」、无权提示「该追溯目标当前不可读取，请核对目标及访问范围」，可选重试（`:35-43`）。
   - 编号与版本折叠区：被检视主体的 kind 与 `entityId@versionId`（`:44-51`）。
   - 检查器自身不发起任何读取、不重算链、不跨权限拼接、不混用版本（注释 `:20-25`）；根节点唯一承载 `data-region-kind="inspector"`（`:28`）。

2. **两种视图模式下的呈现**
   - **本组唯一按视图模式显式分支的文件**：
     - `inspectorVisibleForMode = (mode) => mode === "full"`（`:57`）。
     - `ViewModeInspector` 通过 `useViewMode()`（`:65`）判定：完整模式同屏挂载检查器，简洁模式返回 `null` 完全不呈现（`:66-67`）。
     - 注释明确「检查器只在完整模式呈现：简洁模式保留既有页签内追溯」（`:56`）。
   - `RiskTraceInspector`（`:74-84`）负责在宿主正文已成立后发起唯一一次链读取（`useRiskTraceChain`，`apps/web/src/pages/traceChain.tsx:324`），检查器失败或无权不影响宿主正文。
   - `apps/web/src/theme/simple.css` 未对 `.inspector-panel` 定义规则；`TechnicalDetails` 为原生 `<details>`，与模式无关。

3. **是否接入分层组件**
   - Card：未接入。
   - DataTable：未接入。
   - TechnicalDetails：已接入（`:44`）。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 检查器组件本身无读函数、无写命令；只渲染宿主传入的 `subject` / `chain` / `state`（`:26-53`）。
   - 宿主组合 `RiskTraceInspector`（`:74-84`）经 `useRiskTraceChain`（`apps/web/src/pages/traceChain.tsx:324`）读取追溯链。

5. **证据位置**：`apps/web/src/pages/InspectorPanel.tsx:9-18`（入参契约）、`:26-53`（渲染）、`:56-67`（模式判定与挂载）、`:69-85`（宿主组合）。

---

## `apps/web/src/pages/AgentWorkbenchPage.tsx`

1. **用户可见功能**
   - 智能助手工作台：标题、副标题「查看当前工程的助手任务、处理过程与正式结果」、「立即刷新」按钮（`:71-79`）。
   - 任务记录卡：任务条数、「继续读取任务」游标按钮；每条任务显示任务类型、触发模式、创建时间、状态芯片、更新时间；点击进入任务详情（`:82-154`）。
   - 会话视图（`AssistantSession`）：与停靠栏、任务详情共用同一组件（`:157-168`）。
   - 可执行操作卡：当前账号可执行的操作列表 + 发起交互任务面板（`AgentLaunchPanel`）（`:170-188`）。
   - 读取状态卡：最近刷新时间、切换工程会重新读取的说明（`:190-198`）。
   - 页面不另发轮询、不缓存第二份任务列表、不提供自由输入或客户端工具执行（注释 `:3-6`）。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`、未使用 `ViewDisclosure` / `DataTable` → 两种模式下本页自身内容一致。
   - 间接的按模式行为来自会话视图：`AssistantSession` 渲染 `AgentTaskContent`（`apps/web/src/agent/AssistantSession.tsx:525`），后者使用 `ViewDisclosure`（`apps/web/src/agent/AgentTaskContent.tsx:752`、`:777`、`:850`）与 `DataTable`（`:764`、`:794`、`:836`）。按 `apps/web/src/components/ViewDisclosure.tsx:11-21`，这些折叠区带 `collapsible`，因此**两种视图模式都默认收起**，由用户点击展开；带 `required` 的区在失败时强制展开。
   - 本页用的是 `AgentCard`（`apps/web/src/agent/agentShared.tsx:167`），其内部渲染 `components/Card`（`agentShared.tsx:177`），未传 `simpleDisclosure`，故卡片本身不随模式折叠。

3. **是否接入分层组件**
   - Card：直接未使用；间接通过 `AgentCard` 使用 `components/Card`（`apps/web/src/agent/agentShared.tsx:177`）。
   - DataTable：直接未接入；间接经 `AgentTaskContent` 使用。
   - TechnicalDetails：已接入（`:134`、`:197`）。
   - ViewDisclosure：直接未接入；间接经 `AgentTaskContent` 使用。

4. **依赖的读面或写命令**
   - 本文件无直接 API 调用，全部经 `useAgentTask()`（`apps/web/src/agent/AgentTaskProvider.tsx:163`）。
   - 该 Provider 内调用的读面（均在 `apps/web/src/api/agentAuditOperations.ts`）：`readAgentTaskList`（`:191`）、`readAgentTaskDetail`（`:437`）、`readAgentLaunchContext`（`:658`）、`readAgentTaskActions`、`readAgentTaskCandidates`、`readAgentCandidateValidation`（`AgentTaskProvider.tsx:27-32` 引入）。
   - 发起交互任务经 `AgentLaunchPanel`（`apps/web/src/agent/agentShared.tsx`）发起，命令提交路径在 `apps/web/src/agent/` 内，不在本组范围。

5. **证据位置**：`apps/web/src/pages/AgentWorkbenchPage.tsx:35-66`（共享状态与选中）、`:68-79`（页头）、`:82-154`（任务列表）、`:157-168`（会话视图）、`:170-188`（可执行操作）、`:190-198`（读取状态）。

---

## `apps/web/src/pages/AgentTaskDetailPage.tsx`

1. **用户可见功能**
   - 智能助手任务详情页：标题取任务类型（未读到时显示「智能助手任务」）、副标题为创建时间或读取状态说明（`:74-92`）。
   - 「立即刷新」按钮与「返回工作台」链接（`:93-101`）。
   - 地址缺少任务标识或版本时显示「任务地址缺少必要信息，无法定位具体任务」（`:104-107`）。
   - 会话视图（`AssistantSession`），与停靠栏、工作台共用同一组件（`:111-119`）。
   - 可执行操作卡：当前任务可执行操作列表 + 发起交互任务面板（`:120-141`），并说明「页面不会绕过确认或增加模型用量」（`:137-139`）。
   - 页面只保留任务概况与固定依据，处理过程由共享 `AgentTaskContent` 渲染（注释 `:3-6`）。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`、未使用 `ViewDisclosure` / `DataTable` / `TechnicalDetails` → 两种模式下本页自身内容一致。
   - 间接的按模式行为同工作台：`AssistantSession` → `AgentTaskContent` 的 `ViewDisclosure`（`apps/web/src/agent/AgentTaskContent.tsx:752`、`:777`、`:850`）带 `collapsible`，两种模式都默认收起。
   - 使用 `AgentCard`（内部为 `components/Card`，未传 `simpleDisclosure`），卡片不随模式折叠。

3. **是否接入分层组件**
   - Card：直接未使用；间接通过 `AgentCard` 使用 `components/Card`（`apps/web/src/agent/agentShared.tsx:177`）。
   - DataTable：直接未接入；间接经 `AgentTaskContent` 使用。
   - TechnicalDetails：未接入。
   - ViewDisclosure：直接未接入；间接经 `AgentTaskContent` 使用。

4. **依赖的读面或写命令**
   - 本文件无直接 API 调用，全部经 `useAgentTask()`（`apps/web/src/agent/AgentTaskProvider.tsx:163`）。
   - 该 Provider 内调用的读面：`readAgentTaskList`（`apps/web/src/api/agentAuditOperations.ts:191`）、`readAgentTaskDetail`（`:437`）、`readAgentLaunchContext`（`:658`）、`readAgentTaskActions`、`readAgentTaskCandidates`、`readAgentCandidateValidation`。
   - 发起交互任务经 `AgentLaunchPanel`，命令提交路径在 `apps/web/src/agent/` 内，不在本组范围。

5. **证据位置**：`apps/web/src/pages/AgentTaskDetailPage.tsx:30-77`（定位与共享状态）、`:79-102`（页头与操作）、`:104-108`（缺参分支）、`:109-142`（会话视图与可执行操作）。

---

## `apps/web/src/pages/LoginPage.tsx`

1. **用户可见功能**
   - 认证表单，登录与首次改密共用同一份表单与样式（注释 `:9-13`）。
   - 登录模式：标题「登录」、副标题系统全称、登录名输入框（`name="loginName"`、`autoComplete="username"`）、密码输入框（「登录」按钮）。
   - 改密模式：标题「修改密码」、副标题「首次登录需要修改初始密码」、**只有新密码输入框**、按钮「保存」（`:71-95`、`:102-104`）。
   - 错误提示按四类区分：改密失败、登录名或密码不正确、账户不可用或无权访问、登录服务暂时不可用（`:43-54`、`:96`）。
   - 提交中按钮不硬禁用，只标 `aria-busy`（注释 `:97-101`、`:102`）。
   - 成功后按地址栏 `next` 回跳（`:24-27`）。
   - 恢复期与恢复失败由上层门禁呈现，本页不重复表达会话状态（注释 `:12`）。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`、未使用任何分层组件 → 两种模式下表单结构、字段与错误呈现完全一致。
   - 仅受 `apps/web/src/theme/simple.css` 影响：简洁视图下 `h1` / `.login-brand` 字号提升到 `--text-2xl`（`simple.css:29-32`），输入与按钮字号与最小高度提升（`simple.css:8-16`）。

3. **是否接入分层组件**
   - Card：未接入（使用原生 `<form class="login-card">`，`:59`）。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 写：`useSession()`（`apps/web/src/api/session.ts:42`）提供的 `login`（`api/session.ts:30`）与 `changePassword`（`api/session.ts:31`）；两者由 `apps/web/src/api/http.ts:697` 的 `createC09Client` 唯一拥有，实现分别在 `api/http.ts:784`（login）与 `api/http.ts:785`（changePassword）。
   - 读：无业务读函数。
   - 辅助：`sessionReturnTarget`（`api/session.ts:19`）、`C09HttpError`（`apps/web/src/api/client`）。

5. **证据位置**：`apps/web/src/pages/LoginPage.tsx:14-55`（表单状态、提交与错误分类）、`:57-107`（渲染与字段）。

---

## `apps/web/src/pages/ChangePasswordPage.tsx`

1. **用户可见功能**
   - 首次改密入口：直接渲染 `<LoginPage mode="change-password" />`（`:8`）。
   - 与会话受限态共用同一份表单，只切换模式，不复制表单实现或错误语义（注释 `:3-6`）。
   - 可见效果（标题「修改密码」、新密码输入框、「保存」按钮、错误提示）全部由 `LoginPage` 承担，本文件不额外产出任何内容。

2. **两种视图模式下的呈现**
   - 本文件未 import `useViewMode`、未使用任何分层组件 → 两种模式表现完全由 `LoginPage` 决定，本文件无额外差异。
   - 间接影响同 `LoginPage.tsx`：简洁视图下 `.login-brand` 与 `h1` 字号提升（`simple.css:29-32`）。

3. **是否接入分层组件**
   - Card：未接入。
   - DataTable：未接入。
   - TechnicalDetails：未接入。
   - ViewDisclosure：未接入。

4. **依赖的读面或写命令**
   - 自身无读函数、无写命令。
   - 经 `LoginPage` 走 `useSession().changePassword`（`apps/web/src/api/session.ts:31`），实现位于 `apps/web/src/api/http.ts:785`。

5. **证据位置**：`apps/web/src/pages/ChangePasswordPage.tsx:1-9`。

---

## 盘点边界与未确认项

以下事项本次未确认，登记为事实缺口而非推测：

1. `AccessPage` 内嵌的 `ProjectOpeningForm`（`apps/web/src/pages/project/ProjectOpeningForm.tsx`）的字段、默认值与校验细节 —— 不在本组范围，未展开。
2. `ReviewDetailPage` 复用的 `RuleFactsReview`、`AssessmentScoringReview`、`RuleBody`、`MatrixGrid`、`MeasureDetail`、`ProcessModelContent`、`ConfigurationBody`（均不在本组范围）的内部呈现与视图模式行为 —— 未展开。
3. `AgentWorkbenchPage` / `AgentTaskDetailPage` 依赖的 `AgentTaskProvider`、`AssistantSession`、`AgentTaskContent`、`AgentLaunchPanel`（均在 `apps/web/src/agent/`，不在本组范围）的内部实现 —— 仅确认其对外接口、Provider 的读面清单与 `AgentTaskContent` 的折叠区挂载点。
4. `LoginPage` / `ChangePasswordPage` 的最终 HTTP 端点与请求体契约（`api/http.ts` 的 `loginOperation` / 改密操作定义）—— 未展开，仅确认 client 方法归属与行号。
5. `components/SectionTabs.tsx` 与 `components/PageStateView.tsx` 的完整源码未逐行阅读；其「不随视图模式折叠」的判断依据是全目录检索未命中 `useViewMode` / `data-view-mode`。

---

## 本组未接入分层组件的文件清单

判定口径：以 `apps/web/src/components/Card.tsx`、`DataTable.tsx`、`TechnicalDetails.tsx`、`ViewDisclosure.tsx` 为分层组件，页面内是否直接使用（含 JSX 或 import）。

| 文件 | Card | DataTable | TechnicalDetails | ViewDisclosure |
| --- | --- | --- | --- | --- |
| apps/web/src/pages/ops/AccessPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/ops/WorkflowManagementPage.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| apps/web/src/pages/ops/opsShared.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| apps/web/src/pages/ops/ModelVersionsPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/ops/HealthPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/ops/DataSourcesPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/ops/BackupPage.tsx | 已接入 | 未接入 | 未接入 | 未接入 |
| apps/web/src/pages/knowledgeShared.tsx | 已接入 | 已接入 | 已接入 | 已接入 |
| apps/web/src/pages/MechanismLibraryPage.tsx | 未接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/CaseLibraryPage.tsx | 未接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/GovernanceWorkspacePage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/GovernanceGroupNav.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| apps/web/src/pages/ReviewQueueSection.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| apps/web/src/pages/ReviewDetailPage.tsx | 已接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/AuditLogPage.tsx | 已接入 | 已接入 | 已接入 | 未接入 |
| apps/web/src/pages/InspectorPanel.tsx | 未接入 | 未接入 | 已接入 | 未接入 |
| apps/web/src/pages/AgentWorkbenchPage.tsx | 未接入（经 AgentCard 间接） | 未接入（经 AgentTaskContent 间接） | 已接入 | 未接入（经 AgentTaskContent 间接） |
| apps/web/src/pages/AgentTaskDetailPage.tsx | 未接入（经 AgentCard 间接） | 未接入（经 AgentTaskContent 间接） | 未接入 | 未接入（经 AgentTaskContent 间接） |
| apps/web/src/pages/LoginPage.tsx | 未接入 | 未接入 | 未接入 | 未接入 |
| apps/web/src/pages/ChangePasswordPage.tsx | 未接入 | 未接入 | 未接入 | 未接入 |

**四个分层组件全部未接入的文件（5 个）**

1. `apps/web/src/pages/ops/opsShared.tsx`
2. `apps/web/src/pages/GovernanceGroupNav.tsx`
3. `apps/web/src/pages/LoginPage.tsx`
4. `apps/web/src/pages/ChangePasswordPage.tsx`
5. `apps/web/src/pages/AgentTaskDetailPage.tsx`

**按组件分组的未接入清单**

- Card 未接入（9 个）：`ops/opsShared.tsx`、`GovernanceGroupNav.tsx`、`MechanismLibraryPage.tsx`、`CaseLibraryPage.tsx`、`InspectorPanel.tsx`、`AgentWorkbenchPage.tsx`、`AgentTaskDetailPage.tsx`、`LoginPage.tsx`、`ChangePasswordPage.tsx`（其中后两个助手页经 `AgentCard` 间接使用 `components/Card`）。
- DataTable 未接入（17 个）：除 `knowledgeShared.tsx`、`ReviewQueueSection.tsx`、`AuditLogPage.tsx` 外的全部文件（其中两个助手页经 `AgentTaskContent` 间接使用）。
- TechnicalDetails 未接入（7 个）：`ops/opsShared.tsx`、`ops/WorkflowManagementPage.tsx`、`ops/BackupPage.tsx`、`GovernanceGroupNav.tsx`、`AgentTaskDetailPage.tsx`、`LoginPage.tsx`、`ChangePasswordPage.tsx`。
- ViewDisclosure 未接入（19 个）：除 `knowledgeShared.tsx` 外的全部文件（其中两个助手页经 `AgentTaskContent` 间接使用）。
