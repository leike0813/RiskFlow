# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph Base["ui-01 公共契约 (只引用不重定义: D-01~D-12)"]
    T["tokens.css 正序风险四级色\n+ 中性/警示/错误/圆角令牌 (D-01)"]
    SC["共享组件 Card/KpiCard/DataTable\nRiskBadge/StatusTag/SectionTabs\nTechnicalDetails/ConfirmButton (D-04,D-05)"]
  end

  subgraph Styles["S4/S5/S7 域共享视觉层"]
    CSS["assessment-response.css\nAssessmentRecordPage.css\nWarningCenterPage.css / WarningDetailPage.css\n(.rf-readiness-grid/.rf-stage-grid/.rf-partial-split\n.rf-derive-hero/.rf-evo-rail/.rf-semantic-notice\n.rf-ring-rail/.rf-check3-grid/.rf-cal-card)"]
  end

  subgraph S4["S4 风险评估 (第 6 站)"]
    PA["PendingAssessmentPage + AssessmentStartSection\n+ ExternalEventImport + AssessmentSourceFields\n(就绪度四格条 / 常驻来源切换 / 快照卡片)"]
    AR["AssessmentRunPage + assessmentResponseShared\n(真实A0-A9阶段交互轨 / A8局部失败分层)"]
    SR["AssessmentScoringReview (挂载于 F1)\n(原候选 vs 逐项改判并排对照 / 禁自算P/C)"]
    RM["AssessmentRecordsPage + AssessmentRecordPage\n+ AssessmentMatrixPage/Section + RiskMatrixChart\n(P×C→L推导卡 / 贡献条 / 演变条 / 动态矩阵+同版迁移线)"]
  end

  subgraph S5["S5 处置与预警 (第 7 站上半)"]
    WC["WarningCenterPage + WarningDetailPage\n+ ResponseRecordEntryPage\n(真实KPI / 实测-阈值对照 / 无ackNote确认)"]
    RT["ResponseTasksPage + ResponseRiskMainlineSection\n(风险主线分组 / 措施状态与最新等级分列)"]
  end

  subgraph S7["S7 处置任务详情 横向八环 (第 7 站下半)"]
    WT["WarningTaskPage\n(.rf-ring-rail横向八环 / EmptyTaskRelations三项校验卡)"]
    R2["ResponseRecommendationSection\n(.rf-prop-card + .rf-check3-grid / F1拒绝)"]
    R4["ResponseForecastSection\n(真实标量/unavailable + 因果声明 / 禁假曲线)"]
    R5["ResponseExecutionSection\n(双来源执行 + 反馈登记表单)"]
    R67["ResponseFeedbackSection\n(共用feedback关系: 公共偏差 vs 私有解释)"]
    R8["ResponseCalibrationSection\n(.rf-cal-card护栏标红 + F1审批→草案两步闭环)"]
  end

  T --> CSS
  SC --> S4
  SC --> S5
  SC --> S7
  CSS --> S4
  CSS --> S5
  CSS --> S7
  WT --> R2
  WT --> R4
  WT --> R5
  WT --> R67
  WT --> R8
```

## 方案与接口

### 1. S4/S5/S7 域共享视觉原语与语义边界声明（`D-01`）

- **上游依赖**：直接消费 `ui-01-design-shell-and-overview` 定死的 `D-01`（正序风险四级令牌 `--risk-{1..4}-{solid|text|soft|border}`、`--warn-amber-*`、`--error-border`、`--blue-border`、`--surface-subtle`、`--surface-muted`、`--text-3`）与 `D-04`/`D-05` 共享组件，不另建第二套令牌、表格分页或折叠原语。
- **原型锚点**：`styles.css:3533-4156`。
- **共享视觉模式**：在 `apps/web/src/pages/assessment-response.css` 集中承接第 6–7 站域级布局原语（`.rf-readiness-grid`、`.rf-launch-panel`、`.rf-snap-grid`、`.rf-partial-split`、`.rf-review-split`、`.rf-derive-hero`、`.rf-contrib-track`、`.rf-evo-rail`、`.rf-semantic-notice`、`.rf-trigger-box`、`.rf-ring-rail`、`.rf-prop-card`、`.rf-check3-grid`、`.rf-cal-card`）与既有 `.ar-*` / `.wrt-*` 样式衔接；新增纯展示原语 `SemanticNotice`（位于 `assessmentResponseShared.tsx`，支持 `info`/`warn`/`error` 三色调，渲染 `role="note"` 或 `role="status"`），统一承载四个关键业务语义边界声明：
  1. 预警确认：确认预警只登记已查看事实，不关闭处置任务、不表示风险解除。
  2. 任务关闭：关闭仅表达停止该任务后续预警归集，不表示风险解除或八环全部完成。
  3. 效果预测：预测仅基于冻结输入与策略的条件推演，不构成现场因果证明；不可用时仅呈原因码。
  4. 偏差校准：批准只生成 F2 未发布治理草案，不直接改写现行生效阈值或历史冻结评估。

### 2. S4 待评估、就地启动、外部事件与资料字段（`D-02`）

- **原型锚点**：`station6.js:372-505, 771-910`、`styles.css:3539-3623`。
- **准备就绪度四格条（仅真实事实）**：在 `PendingAssessmentPage.tsx` 既有 `MissingItemsNotice` 位置上方/内联升级呈现 `.rf-readiness-grid` 摘要条，数据**唯一**取自 `readAssessmentEntryContext` 返回的 `preparationMissingKinds` 与既有上下文状态（1. 工程资料：`materials`；2. 知识与规则：`knowledge` / `scoring-configuration`；3. 处置/预测/校准配置：`response-configuration` / `forecast-configuration` / `calibration-configuration`；4. 人工审核前置：`human-review`）。严格保留 `MissingItemsNotice` 及其 `data-missing-item` / `data-missing-items-state` 语义钩子（缺项为空时不渲染 `MissingItemsNotice`）。
- **常驻来源切换与就地启动**：
  - 标准化风险记录 / 外部风险事件切换栏保持在 `PageStateView` 外层常驻，任一目录异常、空态或受限时用户仍可切回另一来源；剔除原型 `simExternalDenied` 开关。
  - `AssessmentStartSection.tsx` 就地启动面板采用 `.rf-launch-panel` 容器，适用性快照与监测快照选择项升级为 `.rf-snap-grid` / `.rf-snap-card` 视觉卡片，**严禁自动预选首个快照**，保持“未显式选择不得提交”、工程切换立即失效（`lastSelectionProjectId`）与改写任意输入即刷新 `intentRevision` 的不变量。
  - `ExternalEventImport.tsx` 保持经 `engineering-data.register-external-risk-event` 提交合法 JSON 载荷与事件发生时间（不引入原型绕过契约的 `extForm` 简版字段）；`AssessmentSourceFields.tsx` 保持当前空间证据段选择与人工声明字段校验。

### 3. S4 运行阶段交互轨、局部失败分层与 F1 评分复核并排核对（`D-03`, `D-04`）

- **原型锚点**：`station6.js:998-1362`、`styles.css:3626-3667`。
- **真实 A0–A9 阶段交互轨（`AssessmentRunPage.tsx`）**：
  - 保留 `/assessment/runs/:runId` 精确深链单运行视图（因 `ports/index.ts:7221-7291` 无 `run-catalog`，不伪造运行列表）。
  - 将既有 `.ar-stage-bar` 升级为可交互 `.rf-stage-grid` 卡片网格：严格渲染生产 `ASSESSMENT_STAGE_LABELS`（`assessmentShared.tsx:319-334`）与服务端返回的 `value.stages` 真实登记项（父图 `preparing`/`identification`/`assessment`/`result-summary` 与子图 `A0`～`A9` 名称均取自生产字典，绝不套用原型 `data.js:3114-3125` 虚构阶段名）。选中阶段节点后在下方 `.rf-stage-inspector` 呈现该阶段真实登记状态与关联运行等待/错误字段。
  - 局部失败分层（`AssessmentRunResults`）：当 `outcomes.assessmentRecordCount > 0` 且 A8 阶段 `terminal-failure` / `retryable-failure` 时，使用 `.rf-partial-split` 双栏清晰隔离左卡「1. 已成立并生效的评估与预警成果（保留精确记录/预警深链）」与右卡「2. 下游建议未生成说明（提供前往 `/warnings/tasks` 的只读链接）」，绝不渲染假「一键继续准备」按钮。
- **F1 评分复核并排核对（`AssessmentScoringReview.tsx`）**：
  - 保持挂载于 `ReviewDetailPage.tsx:648`（`approvalPoint === "scoring-acceptance"`），严禁把审批写入口迁至评估运行页。
  - 升级 `ScoringReviewForm` 为 `.rf-review-split` 双栏并排对照：左栏固定呈现 `ScoringCandidateTable`（冻结原候选的指标状态、档位、分数、简短依据与候选覆盖证据），右栏呈现逐项 `ScoringItemEditor`（按已发布准则改判档位、分数、允许时的数值估计、依据、冻结证据勾选与证据要求逐项覆盖）。
  - **严禁前端自算 P/C 与风险等级**：保持由 `buildScoringRevision` 仅校验改判项合法性，确认后经 `risk-assessment.revise-scoring` 提交并由服务端完成最终 P/C 与定级。

### 4. S4 冻结推导结论卡、演变对比条与动态风险矩阵（`D-05`, `D-06`）

- **原型锚点**：`station6.js:1400-1760`、`styles.css:3670-3816`。
- **评估记录详情（`AssessmentRecordPage.tsx`）**：
  - 顶部 `.ard-verdict` 升级为 `.rf-derive-hero`（`发生可能性 P` × `后果严重性 C` → `冻结风险等级`），完整呈现真实聚合策略标签、暂评标识（若含 `excludedIndicators`/`provisionalIndicators`）与 `RiskBadge`。
  - 指标取值与贡献表新增纯可视化权重/贡献进度条（`.rf-contrib-wrap` / `.rf-contrib-track` / `.rf-contrib-fill`），条宽仅按该记录已冻结的轴内最大贡献值做相对比例缩放，原始精确字符串分值原样保留，不重新求和或重新分带；客观实测值与模型判断/估计分别以不同语义 `StatusTag` 标识。
- **重评演变对比条（`AssessmentRecordsPage.tsx`）**：
  - 在「重评历史」分区表格上方，按当前已读页内的真实重评条目渲染横向可滚动 `.rf-evo-rail` 演变节点条，每个节点带完整版本链接跳转 `assessment/records/:id?version=:v`；保持「记录列表」与「重评历史」独立游标、按完整风险输入分组与页内口径声明。
- **动态维度风险矩阵与同版本迁移路径（`AssessmentMatrixSection.tsx`、`charts/RiskMatrixChart.tsx`）**：
  - `RiskMatrixVersionChart` 保持完全由 `RiskMatrixDefinition` 驱动的任意维度（`pCount × cCount`）与 `presentRiskLevel(ordinal)` 配色，严禁硬编码 5×5 或四级字面量。
  - 新增可选只读 prop `migrations?: readonly RiskMatrixMigration[]`（每项为 `{ fromPossibilityBandId, fromConsequenceBandId, toPossibilityBandId, toConsequenceBandId, label? }`），由 `AssessmentMatrixSection` **仅在满足以下全部条件时**投影传入：
    1. 同一冻结矩阵发布分组（同 `riskMatrixRef.entityId + versionId`）；
    2. 当前已读页 `group.records` 中某条记录存在 `previousAssessmentRecordRef`，且该前驱记录**也在同一页的 `group.records` 内**；
    3. 前驱与后继落点格位不同（`possibilityBandId` 或 `consequenceBandId` 变化）。
  - 满足条件时在 SVG 矩阵上叠加带箭头标记的纯视觉连线与开关复选框（默认勾选），绝不跨矩阵版本连线、绝不额外发跨页请求补前驱。

### 5. S5 预警中心/详情与处置任务/风险主线（`D-07`）

- **原型锚点**：`station7.js:471-862`、`styles.css:3850-3903`。
- **预警中心（`WarningCenterPage.tsx`）**：
  - 顶部 4 项 KPI 仅展示 `readWarningResponseOverview` 真实概览字段（生效预警、开放任务、预警等级种类、统计时点），采用 `ui-01` `KpiCard`；筛选栏仅保留真实服务端支持的 `triggerType` 过滤，不虚构服务端 `acknowledged` 筛选。
- **预警详情（`WarningDetailPage.tsx`）**：
  - 确认动作区保持 `ConfirmButton` 经 `warning-response.acknowledge` 提交（仅携带 `warningRecordRef` + `warningResponseTaskRef`，**绝不增加假 `ackNote` 输入框**），紧邻确认区放置 `.rf-semantic-notice` 语义声明条。
  - 冻结阈值与触发事实区升级为 `.rf-trigger-box` 实测值 vs 冻结阈值双栏对照块，并继续保持与评估记录读面的故障隔离。
- **处置任务与风险主线（`ResponseTasksPage.tsx`、`ResponseRiskMainlineSection.tsx`）**：
  - 保持按精确风险输入 + 评估单元分组（`groupResponseTasksByRisk`）、页内口径说明、任务「措施状态」与「最新风险等级」双字段分列及 `MainlinePaging` 导出符号与语义钩子；对齐 `Card`/`DataTable`/`StatusTag`/`RiskBadge` 新版密度与视觉层级。

### 6. S7 处置任务详情横向八环交互工作区（`D-08`, `D-09`, `D-10`）

- **原型锚点**：`station7.js:867-1265, 1528-2010`、`styles.css:3906-4156`。
- **横向八环交互导航轨（`WarningTaskPage.tsx`）**：
  - 将既有纵向 `.wrt-timeline` 升级为顶部横向 `.rf-ring-rail` 八环交互导航轨（1. 预警 → 2. 建议 → 3. 人工决定 → 4. 执行 → 5. 效果预测 → 6. 反馈 → 7. 偏差 → 8. 校准，与 `RESPONSE_EIGHT_RING_STEPS` 一致；小屏/200% 缩放下支持平滑局部横向滚动），下方紧接选中环的关系列表与精确子记录正文区。
  - 每个环按钮通过 `aria-current={selected ? "step" : undefined}` 标记当前选中环，不显示“完成百分比”或假全局汇总数，仅对当前已读活跃环显示真实状态提示，严守「八环可缺席、可独立失败，非强制顺序状态机」契约。
  - 顶部的任务关闭区保留 `CloseTaskForm` + `.rf-semantic-notice--warn` 语义声明（`closed` 仅停止预警归集，不表示风险解除），不伪造待审变更关闭拦截。
- **建议校验失败三项卡片与单测兼容（`EmptyTaskRelations`）**：
  - 升级 `EmptyTaskRelations` 为 `.rf-check3-grid` 三栏卡片呈现 `failedValidation` 的三项真实布尔状态（触发指标一致性、规范合规性、现场可执行性）与 `recordedAt` 校验时间，不暴露候选正文、不加任何 `<button>`。
  - **既有测试兼容保障**：仅对未通过项（`false`）渲染对应核对指引文本（`!triggerConsistency` → 指标映射与措施目标；`!standardsCompliance` → 规范依据、工程规则与措施禁忌；`!siteFeasibility` → 现场条件、可用资源与工序限制），通过项（`true`）卡片仅展示「通过」状态与对应校验项标题（如「现场可执行性 · 通过」），确保 `apps/web/test/assessment-scope.test.tsx:105-123` 全部断言 100% 保持通过。
- **各环正文与关键交互时序**：

```mermaid
sequenceDiagram
  actor U as 获权用户 (操作员 / 项目管理员)
  participant WT as WarningTaskPage (.rf-ring-rail)
  participant Sec as 选中环正文 Section (R2/R4/R6-7/R8)
  participant F1 as F1 审批详情 (/reviews)
  participant C26 as C26 公开接口 (warning-response.*)

  U->>WT: 点击横向八环轨切换环节 (tab=recommendation|decision|forecast|execution|feedback|calibration)
  WT->>C26: readWarningTaskRelations(taskRef, activeTab, cursor)
  C26-->>WT: 返回该环精确引用页 或 recommendation.failedValidation
  alt Ring ② 无正式建议且存在 failedValidation
    WT-->>U: 渲染 .rf-check3-grid 三项布尔状态与时间 (无整改/送审按钮)
  else 选中一条精确子记录 (recordKind/recordId/recordVersion)
    WT->>Sec: 按三键读取对应子记录正文 (独立故障隔离)
    Sec->>C26: readResponseRecommendation / readEffectForecast / readFeedbackRecord / readCalibrationSuggestion
    C26-->>Sec: 返回真实冻结事实
    alt Ring ④ 效果预测
      Sec-->>U: 仅呈真实标量或 unavailable(reasonCode) + 因果声明 (无假曲线)
    else Ring ⑧ 校准建议两步闭环
      Sec-->>U: 渲染 .rf-cal-card，对 operations[].valid=false 标红护栏警示
      U->>F1: 进入 approvalSubmissionRef 完成整体批准/退回/拒绝
      U->>Sec: 返回校准详情经 ConfirmButton 执行 calibration-governance-draft / calibration-review-outcome
      Sec->>C26: 以 approvalDecisionRef 创建 F2 未发布草案或收口结果
    end
  end
```

  - **Ring ② 建议详情（`ResponseRecommendationSection.tsx`）**：升级为 `.rf-prop-card` + `.rf-step-ol` 措施顺序 + `.rf-check3-grid` 三项确定性校验卡片；保留管理员直接采纳（复用 `ResponseMonitoringPicker`，剔除 `MON-SNAP-LOW` 假选项）与操作员填写理由送审，建议拒绝走 F1。
  - **Ring ③ 人工决定（`WarningTaskPage.tsx` `DecisionRecordSection`）**：仅呈现真实 `route-decision`（采纳/拒绝结论、原因、时间、关联预测运行引用），绝不虚构处置变更申请实体（`changeRequests`）。
  - **Ring ④ 效果预测（`ResponseForecastSection.tsx`）**：增加 `.rf-semantic-notice` 因果边界声明，标量预测值与 `predictedRiskState` 以结构化指标格清晰呈现，`unavailable` 显式突出 `reasonCode`，绝不绘制假曲线或添加重算按钮。
  - **Ring ⑤ 执行登记（`ResponseExecutionSection.tsx`）**：对齐新版卡片与表单控件密度，保留「已采纳建议」与「已发布措施独立行动」双来源表单及独立反馈登记区段、有界目录选择与统一确认原语。
  - **Ring ⑥/⑦ 反馈与偏差（`ResponseFeedbackSection.tsx`）**：两环共用真实 `feedback` 关系；清晰以双栏隔离「公共偏差记录（C29 精确引用）」与「只读计算偏差解释（冻结策略推导）」，顶部呈现 `forecastAvailability` 状态与偏差语义声明，不虚构 `retests` 或 `anomalies[]`。
  - **Ring ⑧ 校准建议（`ResponseCalibrationSection.tsx`）**：采用 `.rf-cal-card`；当 `operations` 存在 `valid === false` 时对卡片加 `.is-oob` 红色护栏边框与警示声明条（不虚构 `allowedWindow` 数值）；保留前往 F1 审批链接、审批决定回读以及经 `ConfirmButton` 创建 F2 未发布治理草案或收口退回/拒绝的真实两步闭环，并附语义声明条（批准只生成未发布草案，不改动现行生效阈值）。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 复用 `ui-01` `D-01`/`D-04`/`D-05` 公共令牌与共享组件，在 `assessment-response.css` 集中承载第 6–7 站域级原语类并在 `assessmentResponseShared.tsx` 新增纯展示 `SemanticNotice` | 保持 DRY 与单视觉事实源；备选为每个页面各自复制 CSS（拒绝，易导致色调与断点漂移） | `assessment-response.css`、`assessmentResponseShared.tsx`、全部 S4/S5/S7 页面 |
| D-02 | S4 待评估页准备就绪度四格条仅消费 `readAssessmentEntryContext` 真实 `preparationMissingKinds`，保留 `MissingItemsNotice` 钩子；来源切换常驻；启动面板卡片化但不自动预选默认快照 | 既还原原型第 6 站信息层次，又严守不猜缺项、不自动选最新监测与 `assessment-scope.test.tsx` 契约 | `PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、`ExternalEventImport.tsx`、`AssessmentSourceFields.tsx` |
| D-03 | S4 运行页保持 `/assessment/runs/:runId` 精确深链（不伪造运行台账）；阶段交互轨严格消费生产 `ASSESSMENT_STAGE_LABELS` 与真实 `value.stages`；A8 局部失败采用 `.rf-partial-split` 且无假续办按钮 | 遵循 `ports/index.ts:7221-7291` 无 `run-catalog` 的真实边界与 `RGR-WR-03` 真实阶段契约 | `AssessmentRunPage.tsx`、`assessmentResponseShared.tsx`、`assessmentShared.tsx` |
| D-04 | 评分复核保持归属 F1（`ReviewDetailPage.tsx:648`），在 `AssessmentScoringReview.tsx` 内升级 `.rf-review-split` 并排对照布局，严禁前端自算 P/C 与风险等级 | 保持审批写入口唯一归属 F1 与服务端唯一评分计算权威 | `AssessmentScoringReview.tsx`、`api/assessmentScoring.ts`（只读复用） |
| D-05 | 评估记录详情采用 `.rf-derive-hero` 与轴内相对比例贡献条，重评历史增加横向 `.rf-evo-rail` 演变对比条，所有分值与落点严格取自冻结工件 | 直观解释 P×C→L 推导与重评演变，不违反“页面不重算分带与分值”红线 | `AssessmentRecordPage.tsx`、`AssessmentRecordPage.css`、`AssessmentRecordsPage.tsx` |
| D-06 | `RiskMatrixVersionChart` 保持配置驱动任意维度与 `ordinal` 配色（禁硬编码 5×5），新增可选纯视觉 `migrations` 连线，仅在同冻结矩阵版本且前驱后继均在当前已读页内时叠加 | 满足原型迁移可视化诉求同时杜绝跨版本混画与跨页轮询 | `charts/RiskMatrixChart.tsx`、`AssessmentMatrixSection.tsx`、`AssessmentMatrixPage.tsx` |
| D-07 | S5 预警中心 KPI 仅呈真实概览、仅保留 `triggerType` 筛选；预警详情增加 `.rf-trigger-box` 与语义声明条，保持无 `ackNote` 确认载荷；处置任务保持风险主线分组与双字段分列 | 遵循 `ports/index.ts:3318-3324, 7400-7405` 真实契约与 `WR-R3`、`response-risk-mainline.test.ts` | `WarningCenterPage.*`、`WarningDetailPage.*`、`ResponseTasksPage.tsx`、`ResponseRiskMainlineSection.tsx`、`ResponseRecordEntryPage.tsx`、`responseShared.tsx` |
| D-08 | S7 处置任务详情以 `.rf-ring-rail` 横向八环交互导航轨替代纵向旧时间线，保持可缺席、可独立失败语义；Ring ③ 仅呈真实 `route-decision`，关闭沿用 `CloseTaskForm` + 语义声明 | 忠实还原原型第 7 站横向八环效率与导航清晰度，同时剔除不存在的 `changeRequests` 与假进度百分比 | `WarningTaskPage.tsx`、`assessment-response.css` |
| D-09 | `EmptyTaskRelations` 升级为 `.rf-check3-grid` 三项校验卡片且不加整改按钮、不暴露候选正文，通过项不输出未通过指引词以 100% 兼容 `assessment-scope.test.tsx` | 消除视觉落差同时零破坏既有测试与安全脱敏契约 | `WarningTaskPage.tsx`、`ResponseRecommendationSection.tsx` |
| D-10 | Ring ④ 效果预测仅呈真实标量/不可用与因果声明（禁假曲线/重算）；Ring ⑥/⑦ 共用 `feedback` 关系分离公共偏差与私有解释（禁假复测/漏测表）；Ring ⑧ 校准按 `operations[].valid` 标红并保留 F1 + 草案两步闭环（禁假 `allowedWindow`） | 严格守住 C26 真实返回结构与治理两步闭环安全红线 | `ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx` |
| D-11 | 显式剔除 `station6.js` 8 项与 `station7.js` 9 项原型演示逻辑（清单见 `investigation.md`） | 防止原型演示开关、硬编码角色与内存造假数据渗入生产代码 | 全部 S4/S5/S7 改动文件 |

## 跨阶段公共契约

本变更不新增跨阶段公共契约，完全消费 `ui-01-design-shell-and-overview` 的 `D-01`～`D-12` 公共契约，并对外保持全部既有测试与跨模块导出符号（`assessmentShared.tsx`、`PendingAssessmentPage.tsx:assessmentBatchItemsV1`、`WarningTaskPage.tsx:EmptyTaskRelations`、`ResponseRiskMainlineSection.tsx:MainlinePaging`、`responseShared.tsx`）签名向后兼容。

## 文件变化

| 动作 | 文件路径（相对 `D:\Workspace\Code\JavaScript\RiskFlow`） | 目的 |
| --- | --- | --- |
| 修改 | `apps/web/src/pages/assessment-response.css`、`AssessmentRecordPage.css`、`WarningCenterPage.css`、`WarningDetailPage.css` | 引入第 6–7 站域级布局样式（`.rf-readiness-grid`、`.rf-launch-panel`、`.rf-snap-grid`、`.rf-stage-grid`、`.rf-partial-split`、`.rf-review-split`、`.rf-derive-hero`、`.rf-contrib-*`、`.rf-evo-rail`、`.rf-semantic-notice`、`.rf-trigger-box`、`.rf-ring-rail`、`.rf-prop-card`、`.rf-check3-grid`、`.rf-cal-card`）与三窗口 100%/200% 缩放局部滚动适配 |
| 修改 | `apps/web/src/pages/assessmentResponseShared.tsx` | 新增 `SemanticNotice` 纯展示原语；将 `AssessmentRunResults` 的 A8 局部失败升级为 `.rf-partial-split` 双栏分层 |
| 修改 | `apps/web/src/pages/PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、`ExternalEventImport.tsx`、`AssessmentSourceFields.tsx`、`assessmentShared.tsx` | S4 就绪度四格条、常驻来源切换、`.rf-launch-panel`/`.rf-snap-grid` 快照核对卡、资料字段与合法外部事件导入视觉对齐（保留全部导出符号与工程切换立即失效） |
| 修改 | `apps/web/src/pages/AssessmentRunPage.tsx` | S4 运行页 `.rf-stage-grid` 真实 A0–A9 阶段交互轨与阶段详情检查器，保留单运行深链、稳定启动身份、单在途轮询与待准备辅助输入例外 |
| 修改 | `apps/web/src/pages/AssessmentScoringReview.tsx` | F1 评分复核 `.rf-review-split` 原候选表与逐项改判表单并排对照布局（只读复用 `api/assessmentScoring.ts`，禁前端重算 P/C） |
| 修改 | `apps/web/src/pages/AssessmentRecordsPage.tsx`、`AssessmentRecordPage.tsx`、`AssessmentMatrixPage.tsx`、`AssessmentMatrixSection.tsx`、`apps/web/src/charts/RiskMatrixChart.tsx` | S4 顶部 `.rf-derive-hero` 推导卡、指标贡献条、重评横向 `.rf-evo-rail` 演变条、配置驱动动态维度矩阵与同冻结版本当前页纯视觉迁移连线 |
| 修改 | `apps/web/src/pages/WarningCenterPage.tsx`、`WarningDetailPage.tsx`、`ResponseTasksPage.tsx`、`ResponseRiskMainlineSection.tsx`、`ResponseRecordEntryPage.tsx`、`responseShared.tsx` | S5 真实 KPI 与触发筛选对齐、`.rf-trigger-box` 实测/冻结阈值对照、无 `ackNote` 确认 + 语义声明条、风险主线与双字段分列卡片升级（保留全部导出符号） |
| 修改 | `apps/web/src/pages/WarningTaskPage.tsx` | S7 横向八环交互导航轨 `.rf-ring-rail`、`EmptyTaskRelations` 三项校验卡片升级（兼容既有单测）、Ring ③ 真实 `route-decision` 呈现与 `CloseTaskForm` 语义声明 |
| 修改 | `apps/web/src/pages/ResponseRecommendationSection.tsx`、`ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx` | Ring ② 建议卡与三项校验网格、Ring ④ 预测标量/不可用与因果声明、Ring ⑤ 执行与反馈表单密度对齐、Ring ⑥/⑦ 反馈与偏差分离、Ring ⑧ 校准护栏 `.is-oob` 标红与 F1+草案两步闭环 |
| 修改 | `apps/web/test/assessment-scope.test.tsx`（仅按需补充新行为覆盖，保留全部既有断言）、`apps/web/test/response-risk-mainline.test.ts`（按需补充） | 补充矩阵同版本迁移投影、横向八环及 `EmptyTaskRelations` 三项校验卡片边界的稳定行为单测 |

## 验证与风险

- **最小必要验证**：
  - 单元测试：`pnpm vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/response-mainline-paging.test.tsx apps/web/test/response-risk-mainline.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts apps/web/test/view-mode.test.tsx apps/web/test/confirmation.test.ts`
  - 静态与构建：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
  - 浏览器与缩放验证（真实构建与 Chromium）：`pnpm test:browser` 中 C34 评估与预警处置主路径及 1280×720 / 1440×900 / 1920×1080 原生 100%/200% 缩放核验（按实跑结果登记于 `delivery.md`）。
- **主要风险与缓解**：
  1. **`EmptyTaskRelations` 文本意外触发既有反向断言**：`assessment-scope.test.tsx:118` 断言当 `siteFeasibility=true` 时输出不含 `"现场条件"`。通过让通过项仅显示「现场可执行性 · 通过」而仅在失败项渲染核对方向文案，确保零回归。
  2. **矩阵迁移连线越界或跨版本混画**：迁移连线严格限定在同一个 `MatrixGroupV1`（同一冻结 `riskMatrixRef`）且 `previousAssessmentRecordRef` 命中当前已读 `group.records` 且两格位 `possibilityBandId|consequenceBandId` 均可映射到当前矩阵刻度时才渲染；坐标全部由 `cellX(c)`/`cellY(p)` 动态计算，任意非 5×5 矩阵均可精确对齐。
  3. **200% 缩放下横向八环轨与推导卡溢出**：`.rf-ring-rail` 显式保留 `overflow-x: auto`、`min-width: 0` 与键盘聚焦可见；`.rf-derive-hero`、`.rf-review-split`、`.rf-partial-split`、`.rf-check3-grid` 在窄宽断点自动折为双列或单列，避免主区出现整页横向滚动条。
