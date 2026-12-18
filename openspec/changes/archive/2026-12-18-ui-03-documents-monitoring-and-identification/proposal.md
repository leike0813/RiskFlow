# 变更提议

## Why

当前 RiskFlow 生产 Web 的资料与监测（S2）、风险识别（S3）及风险记录详情（S6）三大高频核心业务承载在信息密度、操作连续性与阅读层次上仍存在显著割裂：S2 工程资料目录、双栏对照、监测趋势与多测点批量导入缺乏紧凑的同屏工作流组织，且未绑定对象与工程缺项提示分散；S3 识别预检、运行任务、I0–I9 阶段诊断、混合检索依据及候选修正之间切换成本高，阶段条仅做静态展示而缺少可点击检查器；S6 风险详情的因果链、独立下游目录、关联图谱与固定八段追溯链缺少与新版原型一致的视觉结构。本变更在复用 `ui-01-design-shell-and-overview` 公共契约的基础上，依据原型第 4–5 站完成 S2、S3、S6 界面重构，并严守全部后端能力、脱敏与权限边界。

## What Changes

1. **S2 资料与监测一体化工作区重构（`web/engineering-and-knowledge-ui` 仅 S2 相关 Requirement）**：
   - 在 `/projects/documents` 单一承载与既有子路由（`/:documentId`、`/monitoring/:seriesId`、`/ingestion/:taskId`）下，统一对齐原型第 4 站的页内分区与视觉层次：工程资料（目录多选 + 联合清洗准备条 + 原件/解析结果切换与并排对照 + 工程上下文 `missingMaterials` 只读缺项提示）、监测目录与详情（全工程可见/当前范围已绑定口径、真实单序列趋势与可选用户手动并排对比两条真实序列、批次/更正/补录/冻结快照区分）、监测导入与整理（复用 `SourceIngestionReview` 与 `MonitoringImport` 的同类测点批量设置、逐点微调及右侧状态列固定）、接入任务（`IngestionPage`）及管理员评估单元资料段/监测绑定（按真实权限复用 `ScopeBindings`）。
   - 保持 `DocumentWorkspace` 游标分页、精确版本直达、原件默认查看、`SourceProcessingActions` 联合清洗正式任务与恢复确认语义不变。
2. **S3 风险识别一体化工作区重构（`web/identification-and-review-ui` S3 相关 Requirement）**：
   - 在 `/identification` 及子路由（`/runs/:runId`、`/retrieval-result`）下，保持唯一业务主标题与 `WebContextV1` 唯一范围来源，重组页内分区呈现：按单元预检与独立/顺序确认启动（逐单元调用 `preflightUnit` / `startUnitIdentification`，展示真实 `canStart`、`missing`、`sources`、`readableSegmentCount`、`unboundSegmentCount`）、识别任务列表与运行详情（升级 `StageBar.tsx` 支持 I0–I9 阶段网格与点击检查器，仅展示真实 `stage`/`status`/`failureCode`/`retryable`；按真实等待对象区分知识准备/人工核查/智能助手/复核等待；惰性消费 `readRetrievalResult` 展示真实 `denseContribution`/`bm25Contribution`/`fusionScore` 融合排序对比条；保留 `ManualChecks`、`RuleFactsReview`、`IdentificationCandidateCorrection` 与 `api/sse.ts` / 单在途有界刷新）、范围化风险记录清单与侧滑抽屉回焦。
   - 严守审批边界：候选修正不绕过 F1 `review-audit.decide-review` 直接入库，修正后仍按原审批点流转至 F1 决定队列由有权人员验收或退回。
3. **S6 风险记录详情重构（`web/identification-and-review-ui` S6 相关 Requirement）**：
   - 在 `/identification/records/:recordId` 下，重构顶部结论头（严格仅展示识别侧事实：验收方式、当前效力、依据作废提示，绝不混入评估等级徽标、P/C 或处置正文）、三段式风险因果链（风险源 → 风险因素 → 风险事件）、四格识别指标带、固定八段追溯链（`traceChain.tsx` / `RiskTraceSection.tsx`）与关联图谱（`AssociationGraphPage.tsx` / `GraphView.tsx`，只呈现可证明的投影边与失败闭合）。
   - 下游评估、预警、处置任务与操作留痕（`RiskRecordActivities`）继续作为识别正文之外的独立读区呈现，各自保留服务端 `riskInput` 精确版本筛选、独立失败隔离与有界分页；`EvidenceDrawer` 在任何授权状态下严禁呈现段正文原文，保持定位摘要与无权固定脱敏两态。
4. **显式剔除原型第 4–5 站全部 10 项演示逻辑**：
   - 彻底剔除原型中全部演示与假数据机制：① 硬编码 `R-GB-002` 就地补证弹窗；② 监测导入 `DBC-09` 必败演练与假重试；③ 监测 `S05` 16:05 初报 / 16:20 更正演示切换器与硬编码 `GB-MON-S-01`/`GB-MON-P-01` 自动双指标配对；④ 资料绑定 `GB-EU-02` 自动消缺联动；⑤ S3 预检「模拟命中未授权受限资料」勾选框；⑥ 知识等待三原因演示切换器（`waitDiagPreview`）；⑦ 候选修正假重校验置信度加分（`+0.06`）及 S3 就地直接入库；⑧ 硬编码人物姓名（陈工、林工）与角色视角切换；⑨ `window.RF_DATA` 内存态假资料/假风险/7 节点补图；⑩ 候选修正虚构 `fieldNote` 表单字段。

## 完成判据

- 生产构建、类型检查、lint、格式检查、依赖边界检查及 S2/S3/S6 相关单元测试全部通过，无新增外部依赖，生产代码不引用原型目录。
- S2 在单一页面及既有子路由内完成工程资料、监测目录与详情、监测导入、接入记录与管理员绑定入口的视觉与交互重构；目录游标、精确版本直达、联合清洗、同类测点批量设置、未绑定分离标注及 `missingMaterials` 只读展示全部基于真实读面与写命令。
- S3 保持唯一业务标题与 `WebContextV1` 只读范围源，逐单元预检/启动、I0–I9 阶段检查器、真实等待对象分类、惰性融合检索对比条、现场核查与候选修正均忠实映射既有后端契约，候选验收/退回不绕过 F1；侧滑抽屉按关闭路径归还焦点。
- S6 识别正文区与独立下游目录严格分离，正文不混入评估等级徽标、P/C 或处置正文；固定八段追溯链、可证明投影边图谱与 `EvidenceDrawer` 脱敏两态（绝无段正文原文）经测试验证成立。
- 三种桌面窗口（1280×720、1440×900、1920×1080）与 100%/200% 原生缩放下，双栏对照、多测点固定状态列宽表、I0–I9 阶段网格、因果链、关联图谱与八段追溯网格键盘可达且局部滚动无整页横向溢出。

## Capabilities

### Modified Capabilities

- `web/engineering-and-knowledge-ui`: 仅修订 S2 资料与监测相关的 6 条 Requirement（资料目录与详情、监测序列详情、已选资料联合清洗、资料整理原件与派生结果核对、资料与监测单一页面承载、同类测点一次设置并逐项核对），不触碰 AUTH/F3/F6/F2 相关 Requirement。
- `web/identification-and-review-ui`: 修订 S3 风险识别与 S6 风险记录详情相关的 12 条 Requirement（运行列表与详情、风险记录列表与详情、业务事实阅读、独立下游读区、识别结果优先、等待对象展示、唯一范围来源、按单元预检、固定八段追溯链、可证明投影边图谱、单一业务标题与范围呈现、按实际准备与核查等待继续）。

## 依赖与范围外

- **基线与直接依赖**：基于固定 base commit `71707c9c518ad0cdee3b14f13470bf5e1100fe96`（工作树干净）；直接依赖同批已规划的 `ui-01-design-shell-and-overview`（消费其跨阶段公共契约 `D-01`～`D-12`，不重定义令牌、壳层导航与确认原语）。
- **主规格独占边界**：`web/engineering-and-knowledge-ui` 中 AUTH/F3/F6/F2 相关 Requirement 独占归属 `ui-02-auth-ops-engineering-and-knowledge`，本变更严禁修改；S4/S5 归属 `ui-04`，F1/F4/F5/F7/S8/S9 归属 `ui-05`。
- **新增外部依赖**：无（沿用现有 `react`、`antd`、`echarts` 与原生 SVG/CSS）。
- **服务端能力缺口与明确范围外清单**：
  1. **单命令批量启动多评估单元识别**（证据：`packages/contracts/src/ports/index.ts:2072-2096` 仅提供单单元 `preflight-unit` 与 `start-unit` 命令）：本变更不新增批量命令，S3 按单元逐一预检并逐单元独立或顺序确认启动，不伪造服务端跨单元原子批启动。
  2. **监测自动双指标配对与单样本初报/更正快照切换**（证据：`apps/web/src/api/operations.ts:385-426` `MonitoringSeriesItemView`/`MonitoringSeriesDetailView` 无 `dualPairId` 与单样本 `S05` 初报切换字段）：本变更默认展示真实单序列趋势与批次/样本表，可选允许用户手动并排对比两条真实已读序列，绝不虚构配对关系或伪造曲线。
  3. **独立缺失资料实体（`missingDocs`）及绑定自动消缺**（证据：`packages/contracts/src/engineering-workspace/document-workspace.ts:240-433` `SourceDocumentQueryV1`/`SourceDocumentResultV1` 无独立 `missingDocs` 实体）：本变更只读消费工程上下文 `missingMaterials` 与预检 `UnitPreflightV1.missing`，不做前端假消缺。
  4. **识别阶段时间戳/说明、合并组独立标题与检索命中条目中文名**（证据：`apps/web/src/api/operations.ts:2009-2020, 2267-2287` `IdentificationRunStageEntryView` 无 `at`/`note`、`IdentificationMergeGroupView` 无独立标题、`RetrievalHitView` 无条目中文名）：本变更阶段检查器仅呈现真实 `stage/status/failureCode/retryable`；合并组保持真实序号与状态；融合检索对比条惰性消费 `readRetrievalResult` 的 `denseContribution/bm25Contribution/fusionScore`，缺失中文名时如实回退不编造。
  5. **候选修正现场附注与 S3 就地直接验收/退回入库**（证据：`packages/contracts/src/ports/index.ts:2947-2971` `IdentificationCandidateRevisionFieldsV1Schema` 仅允许 `ModelOutputResultSchema` 裁剪字段，无 `fieldNote`；验收与退回归属 F1 `review-audit.decide-review`）：本变更不虚构 `fieldNote`，S3 仅保留候选修正与跳转 F1 审批入口，绝不绕过 F1 直接入库；同时严守 `EvidenceDrawer` 无段正文原文通路、S6 识别正文不混入评估/处置字段、关联图谱不编造 7 节点补图。

## RI / RA 追踪

本变更覆盖识别主链路 Web 呈现与交互重构（触及 RI-S1 资料与监测登记/整理/绑定呈现、RI-S2 资料分段/解析清洗与证据脱敏定位、RI-S5 单元预检/I0–I9 运行/检索结果/候选修正、RI-S6 风险记录精确版本/固定八段追溯链/可证明投影图谱），并保持 RA-S1（监测快照与越限事实只读界定）及 RA-S5–RA-S7（风险详情独立下游目录穿透）的既有边界；不改变任何领域计算、Schema 契约、版本冻结与持久化规则。

## 决策与授权依据

- **用户已批准范围**：用户已授权以 `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6` 的原型第 4–5 站（`station4.js`、`station5.js`、`styles.css`、`data.js`）为视觉与交互蓝本，在 `D:\Workspace\Code\JavaScript\RiskFlow` 使用 `riskflow-dev` schema 编写 `ui-03-documents-monitoring-and-identification` 全部 6 类规划工件，并显式标注原型锚点与防漂移摘录。
- **操作边界**：本阶段仅创建并校验规划工件，不创建 `delivery.md`，不修改任何生产源码、不安装依赖、不执行 Git 操作；实际代码实施待用户确认方案并授权 apply 后执行。
