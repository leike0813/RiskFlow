# 变更提议

## Why

当前 RiskFlow 生产 Web 界面存在设计令牌与视觉密度分裂（风险四级色编号在 `tokens.css` 与 `DesignSystemProvider.tsx` 中互为倒序、次级文字与边框对比度不足、顶栏与控件高度在两种视图间跳变）、全局导航结构重复（顶栏下方存在横排 `.app-stages` 四阶段条与左侧栏双套导航，挤压主工作区且增加认知负担），以及工程全局看板（S1）缺乏围绕“空间单元 × 工程工序”范围定位的紧凑总览视图。本变更依据已评审通过的新版 UI 重构原型第 1 站，重构生产设计系统令牌、全局外壳布局、搜索与停靠区视觉以及 S1 工程全局看板，同时为后续四个业务域 UI 重构变更定死跨阶段公共契约。

## What Changes

1. **设计系统令牌与基础共享组件统一（`web/design-system`）**：
   - 将生产令牌 `apps/web/src/theme/tokens.css` 对齐原型第 1 站视觉体系：顶栏高度统一为 `44px`，新增常驻范围条高度 `42px`，左栏展开/收起宽度更新为 `196px / 56px`，右停靠区宽度更新为 `356px`，控件统一 `32px` 基准高度；补齐中性表面、边框、警示琥珀色、弹层阴影与风险四级 `solid/border` 层次令牌，并消除 `--risk-1`～`--risk-4` 编号顺序与 `ordinal 1→4` 反向的历史倒挂。
   - 升级共享基础组件（`RiskBadge`、`StatusTag`、`Card`、`KpiCard`、`DataTable`、`ModeSwitch`、`TechnicalDetails`、`icons.tsx`、`CommandConfirmationDialog`、`ConfirmButton`），保留受控 `presentRiskLevel` 映射、原有分页/确认/脱敏边界与唯一折叠机制。
2. **全局外壳与单一左侧分组导航重构（`platform/web-shell-interaction-primitives`）**：
   - 移除顶栏下方的横排 `.app-stages` 四阶段条，将 S2 资料与监测、S3 风险识别、S4 风险评估、S5 处置与预警并入左侧单一分组导航「日常主线」组（共 7 项：S1/S2/S3/S4/S5/S8/S9）；完整视图在左侧续接「准备与治理」组（7 项：F1/F6/F2/F3/F5/F4/F7）；F8 系统管理仍保留在顶栏账号菜单内仅对系统管理员呈现。
   - 顶栏调整为左侧品牌入口 + 右侧工具区（`248px` 搜索命令触发器、管理员视图切换分段器、任务工作台开关、用户菜单）；范围条保留唯一常驻三元组选择器并新增只读范围锁定状态芯片与「回到全部范围」快捷清空动作，以及 URL 携带非当前工程修订时的只读历史修订提示条与切回最新修订入口。
   - 窄宽自动折叠阈值 `<= 1180px` 对应左栏折叠宽度更新为 `56px`。
3. **搜索面板与右侧停靠区视觉及呈现对齐（`web/search-and-dock`）**：
   - 对齐居中宽幅命令检索弹窗（`min(600px, calc(100vw - 32px))`）与 `356px` 右侧双页签停靠区（`待办` / `助手工作`）视觉；严格保留五类闭合服务端检索、四来源独立授权/计数/分页（不合并总数、不宣称个人分派、停靠待办只读）与独立权限隐藏规则。
4. **S1 工程全局看板重构与文档漂移收口（`web/risk-overview-dashboard`）**：
   - 依据原型第 1 站重组 S1 看板：顶部 4 项真实来源动态 KPI、基于 `EngineeringContextView.spatialScopes` 的「空间单元 × 工程工序」范围定位网格（展示已登记状态与 `missingMaterials`，支持一键锁定范围并打开轻量单元侧抽屉）、下半区双栏（左：独立来源待处理摘要；右：按冻结矩阵版本分组的受控风险等级分布 SVG 环形图与最近结论），其余专业分析（工序分布、监测曲线、变化时间线、资料/监测接入概况、当前发布、历史运行）通过 `TechnicalDetails` 按需展开保留。
   - 同步消除 `OV-R8` 与 `SV-R4`/`SD-R5` 关于 `/overview?tab=todo` 与 `?tab=runs` 的既有文档漂移。
5. **显式剔除原型演示控件**：不引入原型中的前端角色视角切换、硬编码示例工程/“变径一号”页脚、硬编码 `R-GB-002` 现场补证弹窗、内存态 `window.RF_DATA`、跨来源合计徽标与前端热搜/本地索引。

## 完成判据

- 生产构建、类型检查、lint、格式检查及 `apps/web/test/` 相关测试全部通过，且页面不请求原型目录或任何外部 CDN。
- `tokens.css` 与 `DesignSystemProvider.tsx` 完成语义令牌升级（`196px/56px`、`44px`、`42px`、`356px` 及 ordinal 正序风险令牌层次），`presentRiskLevel` 仍按 `ordinal` 映射，不可映射等级与操作错误语义分离。
- `AppShell` 不再渲染横排 `.app-stages`，全部已交付导航条目按单一左侧分组导航呈现且保持 17 页唯一规范地址表不变；在 1280×720、1440×900、1920×1080 的 100%/200% 缩放及 `<= 1180px` 自动折叠下键盘可达、焦点恢复可预测。
- 搜索与右侧停靠区延续五类闭合服务端搜索、四来源独立待办与共享助手任务事实，无跨来源合计或只读越权写按钮。
- S1 看板完整消费既有 `RiskDashboardReadSuccessV1` 与 `EngineeringContextView`，单元网格点击经 `useScopeAction` 原子锁定范围并支持轻量抽屉按需查阅，各来源故障与拒权独立呈现、不以零值或 Mock 掩盖。

## Capabilities

### Modified Capabilities

- `web/design-system`: 更新生产语义令牌尺寸（`196px/56px`、`44px`、`42px`、`356px`）、风险四级 `solid/border` 层次及统一排版控件刻度；补齐共享基础组件视觉规范。
- `platform/web-shell-interaction-primitives`: 取消顶栏下方横排四阶段条，改为单一左侧分组导航；更新顶栏工具区、范围条只读状态/一键清空/历史修订提示、壳层几何尺寸与 `<= 1180px` 折叠宽度。
- `web/search-and-dock`: 更新居中命令检索面板与 `356px` 右侧双页签停靠区视觉呈现契约，保留既有五类检索与四来源独立待办语义。
- `web/risk-overview-dashboard`: 重组 S1 看板为真实四项 KPI、空间×工序范围定位网格与轻量抽屉、下半区双栏（待处理摘要 / 冻结矩阵环形分布与最近结论）及按需展开区，并统一 `/overview?tab=todo` 与 `?tab=runs` 规格表述。

## 依赖与范围外

- **直接依赖**：无未归档前序依赖（本变更为全站 5 个 UI 重构 change 的公共基座；基于已归档 `06-migrate-pages-to-new-paradigm` 等现有生产基线）。
- **下游消费者**：同批已规划的 `ui-02-auth-ops-engineering-and-knowledge`、`ui-03-documents-monitoring-and-identification`、`ui-04-assessment-warning-and-response`、`ui-05-decisions-trace-audit-quality-report-and-agent` 均直接依赖本变更定死的跨阶段公共契约（`D-01`～`D-12`）。
- **新增外部依赖**：无（复用现有 `react`、`antd`、`echarts` 与原生 SVG/CSS）。
- **服务端能力缺口与明确范围外清单**：
  1. **跨「空间单元 × 工程工序」实时风险等级/预警/中断状态全景聚合读面**（缺口证据：`packages/contracts/src/ports/index.ts:8443-8532, 9284-9309` 的 `RiskDashboardReadSuccessV1` 仅提供单范围/全工程 6 来源摘要，无二维单元聚合字段）：本变更不新增后端读面，也不在前端做 N×M 循环查询；网格仅呈现 `EngineeringContextView.spatialScopes[].processes[]` 真实登记状态与 `missingMaterials`。
  2. **评估单元态势侧抽屉的“责任人 / 中断步骤保留项 / 就地补证写操作”**（缺口证据：`packages/contracts/src/ports/index.ts:5061-5076` 无责任人字段；原业务写操作归属 S2/S3/S4/S5 各自域命令）：本变更仅在抽屉提供选中单元真实元数据、按需单单元只读摘要与跳转 S2/S3/S4/S5 规范入口。
  3. **工程历史修订版本下的 S1 快照仪表盘与工程下拉多版本选择**（缺口证据：`packages/contracts/src/ports/index.ts:9282` 明确 `projection.dashboard-read` 不接受工程修订参数；`apps/web/src/api/engineeringWorkspace.ts:19` 的 `readMemberProjects` 不返回历史修订列表）：仅当 URL 携带非当前 `revision` 时展示只读提示条与切回最新修订按钮。
  4. **账号显示中文姓名与工程角色显示名**（缺口证据：`SessionMetadataViewV1` 仅含 `accountRef`/`sessionRef`/限制标志）：不伪造姓名与角色标签。
  5. **搜索面板扩展对象类型（机理/规范/措施/外部事件/监测序列）与热搜词**（缺口证据：`packages/contracts/src/ports/index.ts:8857-8863` 的 `SearchObjectTypeV1` 闭合为 5 类）：保持现有 5 类闭合对象 + 只读页面导航。
  6. **停靠区跨来源合并计数徽标与停靠区内直接审批/取消写按钮**（契约禁止：`SD-R3`/`OV-R4` 禁止跨来源相加与停靠越权写操作）：不实现。
  7. **原型第 2–8 站业务页面重构**：分别由 `ui-02`～`ui-05` 承接。

## RI / RA 追踪

本变更仅调整 Web 设计系统、外壳布局、搜索/停靠呈现与 S1 看板只读聚合视图，不修改识别步骤（RI-S1–RI-S6）与评估步骤（RA-S1–RA-S7）的领域计算、Schema 契约、版本冻结与持久化逻辑；继续保持 RI-S5–RI-S6 与 RA-S3–RA-S7 的只读展示、精确版本引用与冻结矩阵重放边界。

## 决策与授权依据

- **用户已批准范围**：用户在本任务明确授权以 `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6` 的最新 UI 重构原型为蓝本，在目标仓库 `D:\Workspace\Code\JavaScript\RiskFlow` 使用 `riskflow-dev` schema 起草并完成全部规划工件，并在工件中显式注明引用的原型文件及关键代码以防实现漂移。
- **操作边界**：本阶段仅创建并校验 OpenSpec 规划工件，不修改生产源码、不安装依赖、不操作 Git 历史或提交，不创建 `delivery.md`；实际代码施工待用户发起 apply 授权。
