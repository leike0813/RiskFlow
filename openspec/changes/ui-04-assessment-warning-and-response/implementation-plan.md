# Implementation Plan

## 1. 实施基线与权威来源

- **固定 Base Commit**：`71707c9c518ad0cdee3b14f13470bf5e1100fe96`
- **基线工作树状态**：干净（无未提交改动）
- **直接依赖 Change**：`ui-01-design-shell-and-overview`（须先落地其 `D-01`～`D-12` 公共契约）
- **权威规格与设计决策**：
  - `openspec/changes/ui-04-assessment-warning-and-response/specs/web/assessment-warning-and-response-ui/spec.md`
  - `openspec/changes/ui-04-assessment-warning-and-response/design.md`（`D-01`～`D-11`）
  - `openspec/changes/ui-01-design-shell-and-overview/design.md`（跨阶段公共契约 `D-01`～`D-12`）
- **权威原型参考（仅作视觉/交互结构参考，禁止运行时加载）**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css`（L3533–L4156）
  - `...\station6.js`（L372–L505, L771–L910, L998–L1760；剔除 8 项演示逻辑）
  - `...\station7.js`（L471–L1265, L1528–L2010；剔除 9 项演示逻辑）
  - `...\data.js`（L3080–L4864，仅作对比核查，禁止导入）
- **就绪判断**：全部规划决策、文件所有权、能力缺口边界与单测兼容契约已闭合，待 `ui-01-design-shell-and-overview` 落地后即可按 `IP-01`～`IP-09` 顺序施工。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/pages/assessment-response.css`, `AssessmentRecordPage.css`, `WarningCenterPage.css`, `WarningDetailPage.css`, `assessmentResponseShared.tsx`；复用令牌 `--risk-{1..4}-{solid\|text\|soft\|border}`、`--warn-amber-*`、`--error-border`、`--blue-border`、`--surface-subtle`、`--surface-muted`、`--text-3`、`--radius-*`（来源：`ui-01-design-shell-and-overview` `D-01`）及 `Card`、`StatusTag`、`RiskBadge`、`TechnicalDetails`、`Icon`（来源：`ui-01-design-shell-and-overview` `D-04`） | 集中新增第 6–7 站域级布局原语类并在 `assessmentResponseShared.tsx` 导出 `SemanticNotice` | 不得重新定义根语义令牌或硬编码风险四级色值 |
| IP-02 | `apps/web/src/pages/PendingAssessmentPage.tsx` (`assessmentBatchItemsV1`), `AssessmentStartSection.tsx` (`MonitoringDirectory`, `ReleaseSetOptions`, `HistoryChangedOptions`), `ExternalEventImport.tsx` (`ExternalEventImport`), `AssessmentSourceFields.tsx`, `assessmentShared.tsx` (`ASSESSMENT_PREPARATION_MISSING_LABELS_V1`, `assessmentPreparationMissingLabel`, `pendingCatalogQueryV1`, `scanFirstPageV1`, `reassessmentEntryFactsV1`, `assessmentTabsFor`), `components/MissingItemsNotice.tsx`, `ObservationCompare.tsx`, `HistoryBatchList.tsx`；复用 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | 原位升级就绪度四格条、常驻来源切换与卡片式快照选择，保留全部读面查询与确认载荷 | 不得自动选中首个适用性/监测快照；不得伪造缺项种类或绕过 `register-external-risk-event` 合法载荷 |
| IP-03 | `apps/web/src/pages/AssessmentRunPage.tsx`, `assessmentResponseShared.tsx` (`AssessmentRunResults`, `AssessmentWaitingFields`), `assessmentShared.tsx` (`ASSESSMENT_STAGE_LABELS`, `parseAssessmentRunSelection`)；复用 `StatusTag`/`TechnicalDetails`/`ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-04`, `D-05`） | 升级为 `.rf-stage-grid` 阶段交互轨与 `.rf-partial-split` 局部失败双栏 | 不得使用原型 `data.js:3114-3125` 阶段名；不得伪造运行目录或 A8 假一键续办按钮 |
| IP-04 | `apps/web/src/pages/AssessmentScoringReview.tsx` (`AssessmentScoringReview`, `ScoringReviewForm`), `api/assessmentScoring.ts` (`readAssessmentScoringReview`, `buildScoringRevision`, `prepareScoringRevision`, `sendScoringRevision`), `pages/ReviewDetailPage.tsx:648`（只读挂载点）；复用 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | 原位升级 `ScoringReviewForm` 为 `.rf-review-split` 并排核对视图 | 不得迁出 F1 审批点；不得在前端自算 P/C 分值、分带或风险等级 |
| IP-05 | `apps/web/src/pages/AssessmentRecordsPage.tsx`, `AssessmentRecordPage.tsx`, `AssessmentMatrixPage.tsx`, `AssessmentMatrixSection.tsx`, `charts/RiskMatrixChart.tsx` (`RiskMatrixVersionChart`, `RiskMatrixDefinition`, `RiskMatrixPlot`)；复用 `RiskBadge`（来源：`ui-01-design-shell-and-overview` `D-04`）及正序 `presentRiskLevel`（来源：`ui-01-design-shell-and-overview` `D-01`） | 升级顶部 `.rf-derive-hero`、指标贡献条、重评 `.rf-evo-rail` 与动态矩阵同版页内迁移连线 | 不得硬编码 5×5 矩阵或四级字面量；不得重算分带或跨矩阵版本连线 |
| IP-06 | `apps/web/src/pages/WarningCenterPage.tsx`, `WarningDetailPage.tsx` (`WarningRecordSection`), `ResponseTasksPage.tsx`, `ResponseRiskMainlineSection.tsx` (`MainlinePaging`), `ResponseRecordEntryPage.tsx`, `responseShared.tsx` (`groupResponseTasksByRisk`, `responseLatestRiskLevel`, `responseMeasureStatusLabel`, `responseRiskMainlineKey`, `RESPONSE_MEASURE_STATUS_FIELD_LABEL`, `RESPONSE_LATEST_RISK_LEVEL_LABEL`)；复用 `KpiCard`/`DataTable`/`RiskBadge`/`StatusTag`（来源：`ui-01-design-shell-and-overview` `D-04`）与 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | 原位升级 S5 预警列表/详情与处置任务风险主线视觉与对照块 | 不得新增假 `ackNote` 输入框或假 `acknowledged` 服务端筛选；不得合并措施状态与最新风险等级或破坏 `MainlinePaging`/主线导出符号 |
| IP-07 | `apps/web/src/pages/WarningTaskPage.tsx` (`EmptyTaskRelations`, `WarningTaskPage`), `ReviewQueueSection.tsx` (`CloseTaskForm`), `responseShared.tsx` (`RESPONSE_EIGHT_RING_STEPS`, `parseResponseWorkspaceSelection`, `responseRecordSelection`)；复用 `StatusTag`/`RiskBadge`/`TechnicalDetails`（来源：`ui-01-design-shell-and-overview` `D-04`） | 以 `.rf-ring-rail` 横向八环交互轨替换旧纵向时间线，升级 `EmptyTaskRelations` 为 `.rf-check3-grid` | 不得伪造 `changeRequests` 与待审变更关闭拦截；不得计算八环完成百分比；`EmptyTaskRelations` 必须零破坏兼容 `assessment-scope.test.tsx:105-123` |
| IP-08 | `apps/web/src/pages/ResponseRecommendationSection.tsx`, `ResponseForecastSection.tsx`, `ResponseExecutionSection.tsx` (`ResponseMonitoringPicker`, `SourceEvidencePicker`), `ResponseFeedbackSection.tsx`, `ResponseCalibrationSection.tsx` (`calibrationOperationSummary`)；复用 `Card`/`StatusTag`/`TechnicalDetails`（来源：`ui-01-design-shell-and-overview` `D-04`）与 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | 原位升级五类关系正文卡片、校验网格、预测因果声明、反馈/偏差双栏与校准 `.rf-cal-card` 护栏标红 | 不得加建议假整改按钮或 `MON-SNAP-LOW` 假选项；不得伪造预测曲线/重算、独立复测表、`anomalies[]` 或校准 `allowedWindow` |
| IP-09 | `apps/web/test/assessment-scope.test.tsx`, `response-mainline-paging.test.tsx`, `response-risk-mainline.test.ts`, `ssr-shells.test.tsx`, `business-routes.test.ts`, `view-mode.test.tsx`, `confirmation.test.ts` | 运行既有测试验证零破坏，并补充同版本矩阵迁移投影与三项校验卡片的稳定可观察行为测试 | 不得断言大段文案、HTML/CSS 细节或删除既有回归用例 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | `C34 页面必须复用 v2 设计并只展示真实事实` (`真实数据与页面可达`)、`UI-AR1` (`UI-AR-S02`) | `apps/web/src/pages/assessment-response.css`, `AssessmentRecordPage.css`, `WarningCenterPage.css`, `WarningDetailPage.css`, `assessmentResponseShared.tsx` (`SemanticNotice`) | 参照原型 `styles.css:3533-4156` 在域样式表中补齐第 6–7 站全部布局原语（消费 `ui-01` `D-01` 令牌），确保 `WarningDetailPage.css` 无残留倒序风险令牌；在 `assessmentResponseShared.tsx` 导出 `SemanticNotice` 声明条组件 | `ui-01` 根令牌定义；`ActionGate`、`useResponseReceipt`、`AssessmentEvidenceCoverage` 既有签名与语义 |
| IP-02 | 2.1 | `C34 页面必须复用 v2 设计并只展示真实事实` (`AS-S01`)、`UI-AR1` (`UI-AR-S02`) | `apps/web/src/pages/PendingAssessmentPage.tsx`, `AssessmentStartSection.tsx`, `ExternalEventImport.tsx`, `AssessmentSourceFields.tsx`, `assessmentShared.tsx` | 参照原型 `station6.js:372-505, 771-910`：在待评估页基于 `entry.state` 真实 `preparationMissingKinds` 渲染 `.rf-readiness-grid` 四格就绪度摘要；保持来源切换栏在异常/受限态下常驻；将 `AssessmentStartSection` 就地启动区升级为 `.rf-launch-panel` + `.rf-snap-grid`/`.rf-snap-card`；对齐 `ExternalEventImport` 与 `AssessmentSourceFields` 表单控件样式 | `assessmentBatchItemsV1` 与 `assessmentShared.tsx` 全部导出符号；`MissingItemsNotice` / `ObservationCompare` / `HistoryBatchList` 语义钩子；工程切换 `lastSelectionProjectId` 立即失效；不自动选默认快照；`register-external-risk-event` 合法载荷 |
| IP-03 | 2.2 | `运行与重评历史必须保持已成立事实` (`运行等待或失败仍可追溯`, `AS-S04`, `AS-S14`, `AS-S15`, `AS-S18`) | `apps/web/src/pages/AssessmentRunPage.tsx`, `assessmentResponseShared.tsx` (`AssessmentRunResults`) | 参照原型 `station6.js:998-1082`：将阶段列表升级为可点击 `.rf-stage-grid` 交互卡片与 `.rf-stage-inspector`（严格渲染生产 `ASSESSMENT_STAGE_LABELS` 与真实 `value.stages`）；将 `AssessmentRunResults` 的 A8 下游失败升级为 `.rf-partial-split` 双栏分层卡（左已成立评分/预警链接，右下游待续说明与 `/warnings/tasks` 链接） | 稳定启动身份与 `stateVersion` 分离；裸 ID 解析写回；单在途 5s 轮询与终态停止；`data-supplement-auxiliary` 辅助输入例外；不新增运行列表或假续办命令 |
| IP-04 | 2.3 | `评估页面展示评分依据与人工裁决` (`浏览器完成评分复核`, `AS-S20`) | `apps/web/src/pages/AssessmentScoringReview.tsx` (`AssessmentScoringReview`, `ScoringReviewForm`, `ScoringCandidateTable`, `ScoringItemEditor`) | 参照原型 `station6.js:1139-1362` 的视觉结构（仅复用左右对照布局）：将 `ScoringReviewForm` 升级为 `.rf-review-split` 左冻结原候选表 / 右逐项改判编辑卡，清晰标注客观/暂评/缺证据状态与改判失效提示 | F1 `ReviewDetailPage.tsx:648` 挂载归属；`api/assessmentScoring.ts` 解码与 `buildScoringRevision` 校验逻辑；绝不前端计算 P/C 或风险等级 |
| IP-05 | 2.4 | `评估记录与矩阵必须解释冻结评分依据` (`历史记录按原矩阵解释`, `缺失解释不补造`, `AS-S05`, `AS-S06`, `AS-S07`, `AS-S19`) | `apps/web/src/pages/AssessmentRecordsPage.tsx`, `AssessmentRecordPage.tsx`, `AssessmentMatrixPage.tsx`, `AssessmentMatrixSection.tsx`, `charts/RiskMatrixChart.tsx` | 参照原型 `station6.js:1400-1760`：① `AssessmentRecordPage` 顶部采用 `.rf-derive-hero`（P×C→L），指标表增加轴内相对比例 `.rf-contrib-track` 贡献条并清晰区隔客观实测与模型判断标签；② `AssessmentRecordsPage` 重评历史顶部新增横向 `.rf-evo-rail` 演变节点条；③ `RiskMatrixVersionChart` 新增可选 `migrations` SVG 箭头连线叠加（动态基于 `cellX`/`cellY` 计算）；`AssessmentMatrixSection` 仅在同冻结矩阵分组且前驱/后继均在当前已读页内且格位变化时计算并传入 `migrations` | 任意配置驱动维度（禁止硬编码 5×5）；`presentRiskLevel(ordinal)` 正序配色；冻结分数原值精度；独立故障隔离；无导航旧矩阵路径精确解析与冲突拒绝 |
| IP-06 | 3.1 | `预警与任务必须区分确认和闭环` (`确认只形成确认事实`, `触发与通知忠实于冻结事实`, `措施状态与最新风险等级分列呈现`, `等级不可读不影响其余处置事实`)、`UI-AR1` (`UI-AR-S02`) | `apps/web/src/pages/WarningCenterPage.tsx`, `WarningDetailPage.tsx`, `ResponseTasksPage.tsx`, `ResponseRiskMainlineSection.tsx`, `ResponseRecordEntryPage.tsx`, `responseShared.tsx` | 参照原型 `station7.js:471-862`：① 预警中心采用新版 `KpiCard`（来源：`ui-01` `D-04`）四格真实概览与触发类型筛选；② 预警详情采用 `.rf-trigger-box` 实测/冻结阈值对照与 `SemanticNotice`（确认预警≠关闭任务/解除风险）；③ 处置任务与风险主线对齐新版卡片、措施状态/最新等级双列标签与局部滚动表格 | 无 `ackNote` 确认载荷；无假 `acknowledged` 筛选；`MainlinePaging`、`groupResponseTasksByRisk`、`responseLatestRiskLevel`、`responseMeasureStatusLabel`、`responseRiskMainlineKey` 等全部导出符号与 `data-response-*` 钩子 |
| IP-07 | 3.2 | `WR-R1 处置任务工作区必须组合七类关系和八环真实事实` (`WR-S05`, `WR-S06`, `WR-S08`)、`预警与任务必须区分确认和闭环` (`WR-S01`)、`处置任务显示未形成正式建议的校验结果` (`操作员查看未通过的建议`, `没有可见校验或已有正式建议`) | `apps/web/src/pages/WarningTaskPage.tsx` (`WarningTaskPage`, `EmptyTaskRelations`) | 参照原型 `station7.js:867-1094`：以顶部横向 `.rf-ring-rail` 八环交互导航轨替代纵向 `.wrt-timeline`，保留 `aria-current="step"`、键盘导航与 URL 参数语义（`tab` + 三键）；在关闭任务区附 `SemanticNotice`；将 `EmptyTaskRelations` 升级为 `.rf-check3-grid` 三项校验卡片（通过项仅显「触发指标一致性 / 规范合规性 / 现场可执行性 · 通过」，仅未通过项渲染核对方向，无 `<button>`） | 七类关系独立游标与精确版本；Ring ③ 仅读真实 `route-decision`（无 `changeRequests`）；关闭沿用 `CloseTaskForm`（无待审变更拦截）；`EmptyTaskRelations` 对 `assessment-scope.test.tsx:105-123` 的全部断言 |
| IP-08 | 3.3 | `预测偏差与校准必须按真实结果只读解释` (`无预测或未越限`, `校准批准只生成草案`, `WR-S03`, `WR-S07`)、`UI-AR1` (`UI-AR-S01`, `UI-AR-S02`) | `apps/web/src/pages/ResponseRecommendationSection.tsx`, `ResponseForecastSection.tsx`, `ResponseExecutionSection.tsx`, `ResponseFeedbackSection.tsx`, `ResponseCalibrationSection.tsx` | 参照原型 `station7.js:1158-1265, 1528-1609, 1899-2010`（剔除假逻辑）：① Ring ② 升级 `.rf-prop-card`、`.rf-step-ol` 与 `.rf-check3-grid`；② Ring ④ 升级真实标量/不可用指标卡并附 `SemanticNotice` 因果边界声明（绝无 SVG 假曲线或重算按钮）；③ Ring ⑤ 对齐双来源执行与反馈表单样式；④ Ring ⑥/⑦ 升级公共偏差与只读计算偏差双栏卡并附 `SemanticNotice`；⑤ Ring ⑧ 升级 `.rf-cal-card`（`operations` 含 `valid===false` 时加 `.is-oob` 护栏警示）并附「批准只生成未发布草案」`SemanticNotice` | `ResponseMonitoringPicker` 不自动选最新且无 `MON-SNAP-LOW` 假项；操作员送审/管理员直接采纳/F1 拒绝路径；`calibrationOperationSummary` 导出；F1 审批 + `approvalDecisionRef` 草案创建两步闭环 |
| IP-09 | 4.1 | 全部变更 Requirement 的单元与回归验证 | `apps/web/test/assessment-scope.test.tsx`, `apps/web/test/response-risk-mainline.test.ts`（按需追加，不删改既有断言） | 运行全套评估/处置/壳层单测与静态/构建检查；补充动态非 5×5 矩阵同版本迁移连线投影与 `EmptyTaskRelations` 三项状态卡片回归测试 | 所有既有导出符号测试与契约断言 |

## 4. 调用与副作用顺序

1. **S4 初评/重评提交顺序**：保持 `AssessmentStartSection` 现有顺序：用户输入/选择精确引用（任意改动刷新 `intentRevision` 使旧确认失效）→ 打开 `ConfirmButton` 冻结快照计划 → 若含人工声明资料字段或补充证据，先以独立命令身份经 C11 冻结准备快照，失败立即收口不继续 → 成功后以返回准备引用经 `risk-assessment.initial` / `reassessment` 提交有限评估并返回精确运行深链。
2. **F1 评分复核改判顺序**：保持 `ReviewDetailPage` → `AssessmentScoringReview` 顺序：读取 `scoring-read` → 复核者编辑改判草稿（不计算 P/C，只经 `buildScoringRevision` 校验合法性）→ 打开 `ConfirmButton` 冻结计划 → 提交 `risk-assessment.revise-scoring` 返回 `approvalDecisionRef` → 回调 `onRevised()` 刷新 F1 审批详情。
3. **S5 预警确认与 S7 任务关闭顺序**：
   - 预警确认：校验 `warning-response.acknowledge` 动作可用性 → 打开 `ConfirmButton`（仅含 `warningRecordRef` + `warningResponseTaskRef`，无 `ackNote`）→ 提交返回确认记录 → 刷新预警详情（任务状态保持不变）。
   - 任务关闭：校验 `warning-response.close-task` 可用性 → 经 `CloseTaskForm` 高影响二次勾选确认 → 提交关闭原因码返回新版本 `closed` 引用 → 替换 URL `version` 参数。
4. **S7 校准两步闭环顺序**：在 Ring ⑧ 校准详情核对 `operations[].valid` 护栏状态 → 跳转 F1 `approvalSubmissionRef` 完成整体批准/退回/拒绝 → 返回校准详情经 `ConfirmButton` 以真实 `approvalDecisionRef` 提交 `warning-response.calibration-governance-draft` 或 `warning-response.calibration-review-outcome` → 刷新呈现未发布草案引用或收口结果（现行阈值保持不变）。

## 5. Schema、状态与持久化落实

- **不涉及**数据库表、后端迁移、`apps/api/**`、`apps/worker/**` 或 `packages/contracts/**` 变更。
- **SSOT 落实**：
  - 评估阶段字典 SSOT：`apps/web/src/pages/assessmentShared.tsx` (`ASSESSMENT_STAGE_LABELS`)。
  - 评估/处置 URL 精确选择与八环映射 SSOT：`assessmentShared.tsx`、`responseShared.tsx` (`RESPONSE_EIGHT_RING_STEPS`、`parseResponseWorkspaceSelection`、`responseRecordSelection`)。
  - 风险矩阵定义与配色 SSOT：服务端冻结 `GovernanceReleaseView` (`risk-matrix`) + `ui-01` `DesignSystemProvider` / `presentRiskLevel(ordinal)`。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| `C34`、`UI-AR1`、`评估候选与启动`、`处置任务显示未形成正式建议的校验结果` | IP-01, IP-02, IP-07, IP-09 | `apps/web/test/assessment-scope.test.tsx` | 既有范围上下文、缺项、并列比较、批次与 `failedValidation` 固件 | `EmptyTaskRelations` 仅对未通过项输出核对指引且无 `<button>`；`MissingItemsNotice`、`ObservationCompare`、`HistoryBatchList` 与 `assessmentShared` 导出符号全部通过 | `pnpm vitest run apps/web/test/assessment-scope.test.tsx` |
| `预警与任务必须区分确认和闭环`、`WR-R1`、`WR-R3` | IP-06, IP-07, IP-09 | `apps/web/test/response-mainline-paging.test.tsx`, `apps/web/test/response-risk-mainline.test.ts` | 既有风险主线、多工序单元与分页固件 | `MainlinePaging` 两按钮禁用态与 `data-response-mainline-paging` 钩子；`groupResponseTasksByRisk` 按风险+单元分组；措施状态与最新等级分列 | `pnpm vitest run apps/web/test/response-mainline-paging.test.tsx apps/web/test/response-risk-mainline.test.ts` |
| `评估记录与矩阵必须解释冻结评分依据` (`AS-S07`, `AS-S19`) | IP-05, IP-09 | `apps/web/test/assessment-scope.test.tsx`（新增矩阵迁移与非 5×5 维度断言） | 合成非 5×5（如 4×3）冻结矩阵定义与同版/跨版记录固件 | 动态维度正确渲染；仅同冻结矩阵版本且前驱后继均在本页内时输出迁移连线，跨版本不连线 | `pnpm vitest run apps/web/test/assessment-scope.test.tsx` |
| 壳层、路由、双视图与确认原语回归 | IP-01–IP-09 | `apps/web/test/ssr-shells.test.tsx`, `business-routes.test.ts`, `view-mode.test.tsx`, `confirmation.test.ts` | 既有壳层与确认测试固件 | 17 页地址表与旧路径不变；双视图表单保持输入；统一确认原语与幂等不变 | `pnpm vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts apps/web/test/view-mode.test.tsx apps/web/test/confirmation.test.ts` |
| 全仓类型、规范、构建与依赖边界 | IP-01–IP-09 | 全仓 | 干净依赖树 | 0 TypeScript/ESLint/Prettier/DepCruise 错误；生产包无原型路径或演示开关残留 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check` |

## 7. 文件清单与升级条件

- **新增文件**：无（全部在既有文件原位升级，`SemanticNotice` 放入 `assessmentResponseShared.tsx`）。
- **修改文件**：
  - 样式：`apps/web/src/pages/{assessment-response.css,AssessmentRecordPage.css,WarningCenterPage.css,WarningDetailPage.css}`
  - S4 评估：`apps/web/src/pages/{assessmentShared.tsx,assessmentResponseShared.tsx,PendingAssessmentPage.tsx,AssessmentStartSection.tsx,ExternalEventImport.tsx,AssessmentSourceFields.tsx,AssessmentRunPage.tsx,AssessmentRecordsPage.tsx,AssessmentRecordPage.tsx,AssessmentMatrixPage.tsx,AssessmentMatrixSection.tsx,AssessmentScoringReview.tsx}`、`apps/web/src/charts/RiskMatrixChart.tsx`
  - S5/S7 预警与处置：`apps/web/src/pages/{responseShared.tsx,WarningCenterPage.tsx,WarningDetailPage.tsx,ResponseTasksPage.tsx,ResponseRiskMainlineSection.tsx,ResponseRecordEntryPage.tsx,WarningTaskPage.tsx,ResponseRecommendationSection.tsx,ResponseForecastSection.tsx,ResponseExecutionSection.tsx,ResponseFeedbackSection.tsx,ResponseCalibrationSection.tsx}`
  - 测试：`apps/web/test/{assessment-scope.test.tsx,response-risk-mainline.test.ts}`（按需补充）
- **删除文件**：无。
- **受保护文件（禁止在本次改动）**：`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/pages/ReviewDetailPage.tsx`（只读挂载点，属 `ui-05` 范围）、`apps/web/src/api/assessmentScoring.ts`（只读消费，不改写载荷契约）、`apps/web/src/app/pageAddressTable.ts`、`apps/web/src/shared/confirmation.ts`。
- **升级条件**：实施中若发现需要新增 `run-catalog` / `ackNote` / `changeRequests` / `remediate-proposal` / `rerun-forecast` / 预测时序点列 / `retests` / `anomalies` / `allowedWindow` 等任何后端接口或契约字段，或需要改动 `ui-01` 跨阶段公共契约、F1 审批归属或新增外部依赖，必须立即暂停并升级回规划修订，严禁在 apply 中私自补设计或造假实现。
