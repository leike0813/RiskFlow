# 变更提议

## Why

当前 RiskFlow 生产 Web 的风险评估（S4）、处置与预警（S5）及处置任务详情（S7）页面存在信息层次扁平、关键业务边界缺乏显著视觉声明的问题：待评估页缺乏当前范围准备就绪度概览，启动向导的适用性/监测快照难以一眼核对；运行页的 A0–A9 阶段轨迹仅以纵向文本堆叠且局部失败与已成立评分未作视觉隔离；评分复核缺少原候选与逐项改判并排核对布局；评估记录详情与风险矩阵缺乏 P×C→L 推导结论卡、权重贡献条、初评至重评演变对比条及同版本迁移路径；预警详情与处置任务详情仍沿用旧式纵向时间线，未呈现横向八环交互导航轨、三项确定性校验卡片及语义边界声明条。本变更依据已评审通过的新版 UI 重构原型第 6–7 站，在严守生产真实契约与权限红线的前提下重构 S4、S5、S7 页面呈现与交互层次。

## What Changes

1. **S4 风险评估工作区重构（`/assessment`、`/assessment/runs/:runId`、`/assessment/records/:recordId`）**：
   - **待评估与就地启动（`PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、`ExternalEventImport.tsx`、`AssessmentSourceFields.tsx`）**：新增基于 `readAssessmentEntryContext` 真实 `preparationMissingKinds` 与既有准备状态的四格就绪度摘要条（`.rf-readiness-grid`）；保持标准化风险记录与外部风险事件来源切换栏常驻，就地启动面板采用 `.rf-launch-panel` 与 `.rf-snap-grid` 卡片式快照核对（严禁自动预选默认快照）；`ExternalEventImport.tsx` 保持经 `engineering-data.register-external-risk-event` 合法载荷提交。
   - **运行轨迹与局部失败分层（`AssessmentRunPage.tsx`、`assessmentResponseShared.tsx`）**：升级阶段轨为可交互 `.rf-stage-grid` 卡片网格并严格消费生产 `ASSESSMENT_STAGE_LABELS` 与真实 `value.stages`；A8 下游失败而评分/预警已成立时采用 `.rf-partial-split` 左右分层隔离「已成立成果」与「下游待续环节」；不伪造全工程运行列表，保留 `/assessment/runs/:runId` 精确深链视图。
   - **评分复核并排核对（`AssessmentScoringReview.tsx`、`api/assessmentScoring.ts`）**：在既有 F1 审批详情挂载点内升级为 `.rf-review-split` 左原候选只读表/右逐项改判表单并排对照布局，严禁前端自算 P/C 与风险等级，不将审批写入口迁出 F1。
   - **冻结推导、演变对比与动态风险矩阵（`AssessmentRecordsPage.tsx`、`AssessmentRecordPage.tsx`、`AssessmentMatrixPage.tsx`、`AssessmentMatrixSection.tsx`、`charts/RiskMatrixChart.tsx`）**：评估记录详情顶部新增 `.rf-derive-hero`（P×C→L 冻结推导结论卡）与指标贡献条（`.rf-contrib-track`），重评历史新增横向 `.rf-evo-rail` 演变对比条；`RiskMatrixVersionChart` 保持配置驱动任意维度与 `ordinal` 配色（不硬编码 5×5），仅在同冻结矩阵版本且前驱/后继均在当前已读页内时叠加纯视觉迁移路径连线。
2. **S5 处置与预警工作区重构（`/warnings`、`/warnings/:warningId`、`/warnings/tasks`）**：
   - **预警中心与详情（`WarningCenterPage.tsx`、`WarningDetailPage.tsx`、`ResponseRecordEntryPage.tsx`）**：预警中心 KPI 仅呈现 `readWarningResponseOverview` 真实概览字段（不伪造服务端 `acknowledged` 筛选）；预警详情新增 `.rf-trigger-box` 实测/冻结阈值对照块与 `.rf-semantic-notice` 语义边界声明条（确认预警≠关闭任务/解除风险）；保持无 `ackNote` 字段的真实确认载荷。
   - **处置任务与风险主线（`ResponseTasksPage.tsx`、`ResponseRiskMainlineSection.tsx`、`responseShared.tsx`）**：对齐新版卡片层级与「措施状态」/「最新风险等级」双字段视觉分列，保持风险主线分组、页内口径标注与独立续页。
3. **S7 处置任务详情横向八环重构（`/warnings/tasks/:taskId`）**：
   - **横向八环交互导航轨（`WarningTaskPage.tsx`）**：以 `.rf-ring-rail` 横向八环交互轨承载「预警→建议→人工决定→执行→效果预测→反馈→偏差→校准」真实事实组织（保持可缺席、可独立失败，非强制状态机或百分比进度），同步更新 `EmptyTaskRelations` 为 `.rf-check3-grid` 三项校验卡片视觉（仅呈现真实布尔状态与校验时间，不暴露候选正文、不加假整改按钮）。
   - **各环正文与安全护栏升级（`ResponseRecommendationSection.tsx`、`ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx`）**：
     - Ring ② 建议详情采用 `.rf-prop-card` 与 `.rf-check3-grid` 三项确定性校验网格，保留管理员直接采纳 / 操作员送审及 F1 拒绝路径。
     - Ring ③ 人工决定仅呈现真实 `route-decision`，不伪造处置变更申请与待审变更关闭拦截；任务关闭沿用 `CloseTaskForm` + `.rf-semantic-notice` 语义声明。
     - Ring ④ 效果预测仅呈现真实标量 `predictedValue`/`predictedRiskState` 或 `unavailable(reasonCode)` 与因果边界声明条，绝不伪造预测时序曲线或重算命令。
     - Ring ⑥/⑦ 反馈与偏差共用真实 `feedback` 关系（`forecastAvailability`/`deviation`/`governance`），清晰隔离公共偏差记录与私有只读解释，不虚构独立复测表或 `anomalies[]`。
     - Ring ⑧ 校准建议采用 `.rf-cal-card`，依据 `CalibrationView.operations[].valid` 标红阻断并保留 F1 审批 + 草案创建两步闭环与语义声明（校准≠直接改现行阈值）。
4. **显式剔除原型演示逻辑**：全量剔除 `station6.js` 8 项与 `station7.js` 9 项演示/模拟逻辑与前端硬编码角色判断。

## 完成判据

- 生产构建、类型检查、lint、格式检查、依赖边界检查及 `apps/web/test/` 评估/处置相关单测全部通过，现有 `assessment-scope.test.tsx`、`response-mainline-paging.test.tsx`、`response-risk-mainline.test.ts` 导出符号与语义钩子保持兼容。
- S4 待评估、运行、记录、矩阵与 F1 内嵌评分复核完整消费真实 C25/C11 读面与命令；不伪造运行目录、不前端自算 P/C 与风险等级、不硬编码 5×5 矩阵、不自动选默认快照。
- S5/S7 完整呈现真实预警、风险主线、横向八环交互导航轨、三项校验失败/通过卡片、预测标量/不可用与因果声明、反馈与偏差分离、校准两步闭环与护栏标记；不伪造 `ackNote`、`changeRequests`、预测曲线、独立复测表、`anomalies[]`、一键整改或 `allowedWindow`。
- 全部写操作沿用 `ui-01` 确认原语与原权限/幂等契约，三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放下横向八环轨、阶段轨、表格与矩阵局部滚动可达且无裁剪。

## Capabilities

### Modified Capabilities

- `web/assessment-warning-and-response-ui`: 对齐原型第 6–7 站视觉与交互层次，补充 S4 准备就绪度与局部失败分层、真实 A0–A9 阶段交互轨、F1 评分复核并排核对、P×C→L 推导结论卡与同版本矩阵迁移连线、S5 实测/阈值对照与语义边界声明条、S7 横向八环交互导航轨与三项校验/预测标量/校准护栏呈现契约，同时严守既有所有真实事实与能力边界。

## 依赖与范围外

- **直接依赖**：`ui-01-design-shell-and-overview`（复用其定死的跨阶段公共契约 `D-01`～`D-12`：正序风险四级色与语义令牌 `tokens.css`、共享组件 `Card`/`KpiCard`/`DataTable`/`RiskBadge`/`StatusTag`/`SectionTabs`/`TechnicalDetails`/`ConfirmButton`/`CommandConfirmationDialog`/`Icon`、单一左侧导航与范围条架构）。
- **新增外部依赖**：无（复用现有 React、AntD、原生 SVG 与 CSS 令牌）。
- **服务端能力缺口与明确范围外清单**：
  1. **全工程评估运行目录接口（`run-catalog`）**（证据：`packages/contracts/src/ports/index.ts:7221-7291` 无 `run-catalog` 操作）：不伪造运行台账列表，保留 `/assessment/runs/:runId` 精确深链单运行视图。
  2. **预警确认备注字段（`ackNote`）与服务端 `acknowledged` 筛选**（证据：`packages/contracts/src/ports/index.ts:3318-3324, 7400-7405` 无备注字段；`readWarningCatalog` 无 `acknowledged` 查询参数）：不加假备注输入框，KPI 只展示真实概览字段。
  3. **处置变更申请实体（`changeRequests`）与待审变更关闭拦截**（证据：`packages/contracts/src/ports/index.ts:1260-1276, 3316-3385` 无变更申请分支与实体）：Ring ③ 仅呈现真实 `route-decision`，任务关闭沿用 `CloseTaskForm`。
  4. **建议校验失败「一键整改重校验」命令**（证据：`packages/contracts/src/ports/index.ts:1260-1276` 无整改重校验命令；`WarningTaskRelationsView.failedValidation` 仅含 `recordedAt` 与三项布尔值）：不加整改按钮，不暴露失败候选正文。
  5. **效果预测时序点列/置信带及预测重算命令**（证据：`packages/contracts/src/ports/index.ts:7380-7387` `ForecastAvailabilityV1` 仅含标量 `predictedValue`/`predictedRiskState` 或 `unavailable(reasonCode)`；无 `rerun-forecast` 命令）：严禁伪造预测曲线、置信带或重算入口。
  6. **独立复测观测数组（`retests`）与漏测修订数组（`anomalies`）**（证据：`FeedbackView` 与 `ports/index.ts:7356-7372` 无独立复测表与漏测数组）：Ring ⑥/⑦ 共用真实 `feedback` 关系（`forecastAvailability`/`deviation`/`governance`）。
  7. **校准允许安全窗口（`allowedWindow`）与跳过 F1 直接就地改阈值**（证据：`CalibrationView` 仅含 `operations[].valid` 及 `approvalSubmissionRef`/`knowledgeRevisionRef`）：依据 `operations[].valid` 标红并保留 F1 审批 + 草案创建两步闭环。
  8. **原型演示与模拟逻辑**：明确剔除 `station6.js` 8 项与 `station7.js` 9 项演示逻辑（见 `investigation.md`）。

## RI / RA 追踪

本变更仅重构 S4/S5/S7 前端界面呈现与交互组织，不修改识别步骤（RI-S1–RI-S6）与评估处置步骤（RA-S1–RA-S7）的领域计算、Schema、冻结版本生成与持久化契约；严格保全 RA-S1–RA-S7 的真实准备冻结、稳定运行身份、冻结矩阵解释、独立预警确认/任务关闭、整体校准决定与幂等写确认边界。

## 决策与授权依据

- **用户已批准范围**：用户在本任务明确授权以 `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6` 的最新 UI 重构原型第 6–7 站为蓝本，在目标仓库 `D:\Workspace\Code\JavaScript\RiskFlow` 使用 `riskflow-dev` schema 完整编写 `ui-04-assessment-warning-and-response` 的全部 6 类规划工件，并在工件中显式注明引用的原型文件与关键代码以防实现漂移。
- **操作边界**：本阶段仅编写并校验 OpenSpec 规划工件，不修改任何生产源码、不安装依赖、不执行 Git 操作、不创建 `delivery.md`；实际实施待用户批准 apply。
