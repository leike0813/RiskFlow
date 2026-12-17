# 调查依据

## 当前事实与复用选择

### 1. 原型第 6–7 站权威参考与精确行号映射（静态阅读）

原型根目录：`C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6`

| 原型文件（总行数） | 精确行号区间 | 对应模块与关键设计事实 |
| --- | --- | --- |
| `styles.css`（4508 行） | L3533–L3843 | 第 6 站组件样式：`.rf-readiness-grid`/`.rf-readiness-item`（就绪度四格条 L3539–L3576）、`.rf-launch-panel`/`.rf-snap-grid`/`.rf-snap-card`（就地启动与快照选择 L3579–L3623）、`.rf-partial-split`/`.rf-partial-box--ok\|fail`（局部失败分层 L3626–L3649）、`.rf-review-split`/`.rf-model-card`（评分复核并排核对 L3652–L3667）、`.rf-derive-hero`/`.rf-derive-box`/`.rf-derive-num`（P×C→L 推导结论卡 L3670–L3712）、`.rf-contrib-wrap`/`.rf-contrib-track`/`.rf-contrib-fill`（指标贡献条 L3715–L3737）、`.rf-evo-rail`/`.rf-evo-node`（重评演变对比条 L3740–L3780）、`.rf-matrix-viz-box`/`.rf-matrix-svg`/`.rf-rm5-pin`（矩阵与迁移轨迹容器 L3783–L3816）、响应式断点（L3819–L3843） |
| `styles.css`（4508 行） | L3845–L4156 | 第 7 站组件样式：`.rf-semantic-notice`（语义边界声明条 L3850–L3873）、`.rf-trigger-box`/`.rf-trigger-cell`（实测/阈值对照块 L3876–L3903）、`.rf-ring-rail`/`.rf-ring-btn`/`.rf-ring-num`（横向八环交互导航轨 L3906–L4010）、`.rf-prop-card`/`.rf-check3-grid`/`.rf-check3-item`/`.rf-step-ol`（建议卡与三项校验网格 L4013–L4068）、`.rf-cal-card`/`.rf-cal-card.is-oob`/`.rf-cal-metrics`（校准护栏卡 L4121–L4140）、响应式断点（L4143–L4156） |
| `station6.js`（3019 行） | L372–L505, L771–L910 | S4 待评估就绪度四格条 `computeReadinessForScope`/`renderQueueTab`、常驻来源切换条、不丢范围就地启动面板 `renderLaunchPanel` 与快照核对卡片 |
| `station6.js`（3019 行） | L998–L1362 | S4 运行详情 `renderRunDetail`：`.rf-stage-grid` 交互阶段轨（L1008–L1043）、`.rf-partial-split` 局部失败分层卡（L1046–L1082）、`renderReviewGateCard` 并排复核结构（L1139–L1362，**生产归属 F1**） |
| `station6.js`（3019 行） | L1368–L1760 | S4 记录详情与演变对比条 `renderRecordsTab`（`.rf-evo-rail` L1430–L1449、`.rf-contrib-wrap` 贡献条 L1451–L1499）、矩阵与迁移连线 `renderMatrixTab`（L1639–L1760，**生产保持动态维度，不硬编码 5×5**） |
| `station7.js`（2935 行） | L471–L862 | S5 预警中心与处置任务列表 `renderS5Page`/`renderS5WarningsTab`/`renderS5TasksTab`（实测/阈值对照块、语义边界声明） |
| `station7.js`（2935 行） | L867–L1265, L1528–L2010 | S7 横向八环交互导航轨 `renderS7Page`（L900–L1002）、Ring ② 三项校验网格 `renderRing2Proposals`（L1158–L1265）、Ring ④ 不可用/因果声明结构（L1528–L1624，**严禁复用 SVG 假曲线**）、Ring ⑧ 校准护栏卡片 `renderRing8Calibration`（L1899–L2010） |
| `data.js`（6354 行） | L3080–L4864 | 第 6–7 站原型数据结构参考（`riskMatrixVersions` L3080–L3111、`assessStageDefs` L3114–L3125、`initialApplicabilitySnapshots` L3128+；**仅作对比参考，生产严禁导入，且 A0–A9 名称与生产不同**） |

#### 关键原型代码摘录（防实现漂移锚点）

1. **S4 准备就绪度四格条、局部失败分层与 P×C→L 推导结论卡（`styles.css:3539-3712`）**：

```css
/* styles.css:3539-3563 */
.rf-readiness-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.rf-readiness-item.is-ready   { background: var(--card); border-color: var(--success-border); }
.rf-readiness-item.is-missing { background: var(--warn-amber-soft); border-color: var(--warn-amber-border); }

/* styles.css:3626-3649 */
.rf-partial-split { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.rf-partial-box--ok   { border-color: var(--success-border); background: var(--success-soft); }
.rf-partial-box--fail { border-color: var(--error-border);   background: var(--error-soft); }

/* styles.css:3670-3702 */
.rf-derive-hero {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr) auto minmax(0, 1.1fr);
  gap: 10px; align-items: stretch; padding: 14px;
  border: 1px solid var(--border); border-radius: var(--radius-md); background: var(--surface-subtle);
}
```

2. **S5/S7 语义边界声明条、横向八环交互导航轨与三项确定性校验网格（`styles.css:3850-4058`）**：

```css
/* styles.css:3850-3873 */
.rf-semantic-notice {
  display: flex; align-items: flex-start; gap: 8px; padding: 10px 12px;
  border-radius: var(--radius-sm); border: 1px solid var(--blue-border); background: var(--blue-soft);
}
.rf-semantic-notice--warn  { border-color: var(--warn-amber-border); background: var(--warn-amber-soft); color: var(--warn-amber); }
.rf-semantic-notice--error { border-color: var(--error-border);      background: var(--error-soft);      color: var(--error); }

/* styles.css:3906-3945 */
.rf-ring-rail {
  display: grid; grid-template-columns: repeat(8, minmax(112px, 1fr)); gap: 6px;
  overflow-x: auto; padding: 8px; background: var(--card); border: 1px solid var(--border); border-radius: var(--radius-md);
}
.rf-ring-btn[aria-current="step"] { border-color: var(--blue); background: var(--blue-soft); box-shadow: 0 0 0 1px var(--blue); }

/* styles.css:4033-4057 */
.rf-check3-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.rf-check3-item.is-pass { border-color: var(--success-border); background: var(--success-soft); }
.rf-check3-item.is-fail { border-color: var(--error-border);   background: var(--error-soft); }
```

### 2. 目标生产仓库现状核查（静态阅读，基线 `71707c9c518ad0cdee3b14f13470bf5e1100fe96`）

- **S4 评估域核心模块（直接原位复用升级）**：
  - `apps/web/src/pages/assessmentShared.tsx`：维护唯一路由标题 `ASSESSMENT_ROUTE_TITLES`、页内标签 `assessmentTabsFor`、7 类缺失前置枚举 `ASSESSMENT_PREPARATION_MISSING_LABELS_V1`、生产真实阶段字典 `ASSESSMENT_STAGE_LABELS`（L319–L334：`A0 评估准备`～`A9 汇总评估结果` 以及父图 `preparing`/`identification`/`assessment`/`result-summary`）、有界扫描 `scanFirstPageV1` 与重评入口事实 `reassessmentEntryFactsV1`。**必须严格保留全部导出符号以兼容 `apps/web/test/assessment-scope.test.tsx`**。
  - `apps/web/src/pages/PendingAssessmentPage.tsx`（670 行）：消费 `readPendingRiskCatalog`、`readAssessmentEntryContext`、`readAssessmentRecordCatalog`、`readWarningCatalog`，导出 `assessmentBatchItemsV1` 并已集成 `MissingItemsNotice`、`ObservationCompare`、`HistoryBatchList` 与内嵌 `AssessmentStartSection` / `AssessmentRecordsPage` / `AssessmentMatrixPage`。
  - `apps/web/src/pages/AssessmentStartSection.tsx`（1663 行）：已实现工程标识变化立即失效（`lastSelectionProjectId`）、适用性快照与监测序列/快照两级有界选择（不自动选最新）、`AssessmentSourceFields` 资料字段与评分依据、以及 `ExternalEventImport`（经 `engineering-data.register-external-risk-event` 合法提交）。
  - `apps/web/src/pages/AssessmentRunPage.tsx`（546 行）：已实现稳定启动身份与状态版本分离、裸 ID 经 `readAssessmentResolve` 解析写回、单在途终态停轮询、多子运行显式选择、部分评分（`partialAssessment`）、A8 局部失败提示（`AssessmentRunResults`）与待准备辅助输入例外（`data-supplement-auxiliary`）。
  - `apps/web/src/pages/AssessmentScoringReview.tsx`（431 行）与 `apps/web/src/api/assessmentScoring.ts`（500 行）：挂载于 `apps/web/src/pages/ReviewDetailPage.tsx:648`（`approvalPoint === "scoring-acceptance"`），消费 `scoring-read` 并经 `risk-assessment.revise-scoring` 提交逐项改判，严禁前端重算 P/C 与风险等级。
  - `apps/web/src/pages/AssessmentRecordsPage.tsx`（505 行）、`AssessmentRecordPage.tsx`（602 行）、`AssessmentMatrixPage.tsx`（143 行）、`AssessmentMatrixSection.tsx`（451 行）与 `apps/web/src/charts/RiskMatrixChart.tsx`（320 行）：已实现记录按精确风险输入分组、重评历史独立游标读取、同页冻结矩阵解释与动态配置驱动 SVG 矩阵（行/列刻度与等级配色均由 `RiskMatrixDefinition` + `presentRiskLevel(ordinal)` 决定，无 5×5 硬编码）。
- **S5/S7 处置与预警域核心模块（直接原位复用升级）**：
  - `apps/web/src/pages/responseShared.tsx`（571 行）：维护 `RESPONSE_ROUTE_TITLES`、`RESPONSE_RELATION_KINDS`、`RESPONSE_EIGHT_RING_STEPS`、`groupResponseTasksByRisk`、`responseMeasureStatusLabel`、`responseLatestRiskLevel`、`parseResponseWorkspaceSelection` 与 `ResponseRecordLink`。**必须严格保留全部导出符号以兼容 `apps/web/test/response-risk-mainline.test.ts`**。
  - `apps/web/src/pages/WarningCenterPage.tsx`（267 行）、`WarningDetailPage.tsx`（581 行）、`ResponseTasksPage.tsx`（284 行）、`ResponseRiskMainlineSection.tsx`（320 行，导出 `MainlinePaging` 供 `response-mainline-paging.test.tsx` 断言）、`ResponseRecordEntryPage.tsx`（50 行）。
  - `apps/web/src/pages/WarningTaskPage.tsx`（684 行）：当前以纵向 `.wrt-timeline` 承载八环，导出 `EmptyTaskRelations`（`apps/web/test/assessment-scope.test.tsx:105-123` 断言：当 `triggerConsistency=false, standardsCompliance=false, siteFeasibility=true` 时，HTML 包含 `"指标映射"` 与 `"规范依据"`、不包含 `"现场条件"`、不包含 `"<button"`；无 `failedValidation` 时不包含 `"未通过"`）。升级为 `.rf-check3-grid` 视觉时必须精准保持此可观察契约。
  - `ResponseRecommendationSection.tsx`（356 行）、`ResponseForecastSection.tsx`（179 行）、`ResponseExecutionSection.tsx`（1191 行）、`ResponseFeedbackSection.tsx`（208 行）、`ResponseCalibrationSection.tsx`（516 行）：已完整接入 C26 读面、F1 审批决策回读与两步闭环命令。

### 3. 现状数据流与前后端边界（已核实 vs 缺失能力）

```mermaid
flowchart LR
  subgraph S4["S4 风险评估 (已核实 C25/C11)"]
    PA["PendingAssessmentPage\n+ AssessmentStartSection"] -->|pending-catalog / entry-context| C25["risk-assessment.read"]
    PA -->|register-external-risk-event| C11["engineering-data"]
    AR["AssessmentRunPage\n(/assessment/runs/:runId)"] -->|run-read / resolve| C25
    ARC["AssessmentRecords/Record/Matrix\n+ RiskMatrixVersionChart"] -->|record-catalog / record-read\nreassessment-history / knowledge-release| C25
    F1["ReviewDetailPage:648\nAssessmentScoringReview"] -->|scoring-read / revise-scoring| C25
  end

  subgraph S5S7["S5/S7 预警与处置八环 (已核实 C26)"]
    WC["WarningCenterPage\n+ WarningDetailPage"] -->|warning-catalog / overview\nwarning-read / acknowledge| C26["warning-response.*"]
    RT["ResponseTasksPage\n+ ResponseRiskMainlineSection"] -->|task-catalog / warning-catalog\nrecord-catalog| C26
    WT["WarningTaskPage (横向八环)\n+ 5类Section"] -->|task-read / task-relations\nrecommendation/decision/forecast\nexecution/feedback/calibration| C26
  end

  subgraph Gaps["后端缺失能力 (严禁伪造，转入范围外)"]
    G1["run-catalog / ackNote\nacknowledged筛选 / changeRequests"]
    G2["remediate-proposal / rerun-forecast\n预测时序点列 / retests / anomalies / allowedWindow"]
  end

  G1 -. "不调用/不造假" .-> S4
  G1 -. "不调用/不造假" .-> S5S7
  G2 -. "不调用/不造假" .-> WT
```

## 能力缺口与证据

| 编号 | 原型能力 | 证据位置 | 是否依赖 | 处理与承接位置 |
| --- | --- | --- | --- | --- |
| G-01 | 原型 A0–A9 阶段字典（如 A0 输入冻结、A4 模型辅助判读、A7 复核门禁）与生产不同 | 生产 `apps/web/src/pages/assessmentShared.tsx:319-334`（`A0 评估准备`～`A9 汇总评估结果`） vs 原型 `data.js:3114-3125` | 否 | 复用 `.rf-stage-grid` 交互轨视觉，严格渲染生产 `ASSESSMENT_STAGE_LABELS` 与真实 `value.stages` |
| G-02 | 全工程评估运行台账列表（`run-catalog`） | `packages/contracts/src/ports/index.ts:7221-7291`（`riskAssessmentReadOperationPayloadV1` 仅含 `scoring-read`/`pending-catalog`/`entry-context`/`record-catalog`/`record-read`/`reassessment-history`/`overview`/`resolve`/`run-read`，无 `run-catalog`） | 否 | 转入 `proposal.md` 范围外；不伪造运行目录，保留 `/assessment/runs/:runId` 精确深链单运行视图 |
| G-03 | 在评估运行页内直接完成评分审批改判并前端预览 P/C 定级 | `apps/web/src/pages/ReviewDetailPage.tsx:648`（`scoring-acceptance` 归属 F1）与 `apps/web/src/api/assessmentScoring.ts:28-29` | 否 | 在 F1 `AssessmentScoringReview.tsx` 内升级并排对照布局，严禁前端自算 P/C 与风险等级，不将审批写入口迁出 F1 |
| G-04 | 预警确认备注（`ackNote`）与服务端确认态筛选（`acknowledged`） | `packages/contracts/src/ports/index.ts:3318-3324`（`acknowledge` 载荷仅含 `warningRecordRef`/`warningResponseTaskRef`）、L7400–L7405（`WarningAcknowledgementViewV1Schema` 无备注字段）；`readWarningCatalog` 无 `acknowledged` 参数 | 否 | 转入范围外；不加假备注输入框，预警中心 KPI 仅呈现真实概览字段 |
| G-05 | 处置变更申请实体（`changeRequests`）与待审变更关闭门禁拦截 | `packages/contracts/src/ports/index.ts:1260-1276, 3316-3385`（无 `changeRequests` 实体与命令） | 否 | 转入范围外；Ring ③ 仅呈现真实 `route-decision`，任务关闭沿用 `CloseTaskForm` + 语义声明 |
| G-06 | 建议校验失败「一键整改并重新校验」命令 | `packages/contracts/src/ports/index.ts:1260-1276` 无整改重校验命令；`WarningTaskRelationsView.failedValidation` 仅含 `recordedAt` 与三项布尔值 | 否 | 转入范围外；升级 `EmptyTaskRelations` 为三项校验网格视觉，不加整改按钮、不暴露失败候选正文；建议拒绝经 F1 |
| G-07 | 效果预测时序点列/置信带 SVG 曲线与重算命令（`rerun-forecast`） | `packages/contracts/src/ports/index.ts:7380-7387`（`forecastAvailabilityV1Schema` 仅含标量 `predictedValue`/`predictedRiskState` 或 `unavailable(reasonCode)`） | 否 | 转入范围外；仅呈现真实标量结果或 `unavailable(reasonCode)` 与因果边界声明条，绝不伪造预测曲线 |
| G-08 | 独立复测观测数组（`retests`）与漏测修订数组（`anomalies`） | `packages/contracts/src/ports/index.ts:7356-7372` 与 `apps/web/src/pages/ResponseFeedbackSection.tsx:55-204`（Ring ⑥/⑦ 共用真实 `feedback` 关系） | 否 | 转入范围外；Ring ⑥/⑦ 共用 `feedback` 关系，分离呈现 `forecastAvailability`、公共偏差记录与私有计算偏差解释 |
| G-09 | 校准允许安全窗口（`allowedWindow`）与跳过 F1 直接改现行阈值 | `apps/web/src/pages/ResponseCalibrationSection.tsx:289-419`（仅含 `operations[].valid` 及两步闭环） | 否 | 转入范围外；依据 `operations[].valid` 标红阻断并保留 F1 审批 + 草案创建两步闭环 |
| G-10 | 外部事件简版演示表单字段 | `apps/web/src/pages/ExternalEventImport.tsx:48-110`（经 `engineering-data.register-external-risk-event` 提交含 `fields` 与来源段落的合法 JSON 载荷） | 否 | 保留 `ExternalEventImport.tsx` 合法载荷提交契约，不虚构绕过契约的演示字段 |

### 原型演示逻辑显式剔除清单（施工硬约束）

#### `station6.js` 须剔除的 8 项演示逻辑
1. 外部目录受限模拟开关 `simExternalDenied`（`station6.js:28, 482-490`）
2. 模型辅助判读演练复选框 `includeModelAssist`（`station6.js:40, 885, 1998, 2071-2153, 2938`）
3. 前端自算 P/C 分带与矩阵定级函数 `pToBand` / `cToBand` / `calcMatrixLevel`（`station6.js:96-120, 1261, 2068-2069, 2320-2321, 2696, 2791, 2965`）
4. 启动面板自动默认选中首个快照 `appSnaps[0]` / `monSnaps[0]`（`station6.js:780-783`）
5. 客户端直写全局评估记录 `commitAssessmentRecordToGlobal` 与内存运行台账 `getScopedAssessRuns`（`station6.js:161-269, 915-995`）
6. A8 局部失败假一键续办按钮 `continue-downstream`（`station6.js:1073, 2611`）
7. 运行页内嵌审批写表单 `renderReviewGateCard` / `finalizeReviewDecision`（`station6.js:1139-1362, 2318-2438`，审批归属 F1）
8. 绕过合法载荷结构的外部事件简版演示表单 `extForm`（`station6.js:30-38, 2003-2035`）

#### `station7.js` 须剔除的 9 项演示逻辑
1. 硬编码角色判定 `isProjectAdmin()` / `isOperator()` / `canAckWarning()` 与硬编码人名“陈工/林工”（`station7.js:95-106, 670, 1286, 1941-1945`）
2. 预警确认假备注字段 `ackNoteDraft` / `activeWarn.ackNote`（`station7.js:21, 656, 677-679`）
3. 采纳建议低覆盖率演练快照选项 `MON-SNAP-LOW`（`station7.js:32, 145-151, 1243`）
4. 建议校验失败假整改重校验按钮 `remediate-proposal`（`station7.js:1203-1205`）
5. 假处置变更申请实体 `changeRequests` 与待审变更关闭拦截条 `closeBlockedByChange`（`station7.js:135-137, 237-273, 880-881, 1006-1015, 1350-1525`）
6. 假效果预测曲线生成 `buildForecastForTask` / `renderForecastSvg` 与假重算按钮 `rerun-forecast`（`station7.js:144-199, 333-465, 1549, 1611`）
7. 假独立复测观测数组 `task.retests` 与前端自加复测表单 `renderRing6Retests`（`station7.js:339-340, 940, 1706-1795`）
8. 假漏测修订数组 `task.anomalies` 与合成偏差曲线 `renderRing7AnomaliesAndDeviation`（`station7.js:946, 1798-1896`）
9. 校准假安全窗口 `allowedWindow` 与跳过 F1 直接就地批准/改阈值动作（`station7.js:898, 1914-2010`）

## 影响方案的未知项与实验

无会改变契约、设计或任务拆分的未知项。上述代码路径、导出符号、接口 Schema 与既有测试断言均已通过静态源码阅读核实；规划阶段未运行单测或构建命令（实跑验证由 `apply` 阶段按 `implementation-plan.md` 第 6 节执行）。

## 结论与承接

- 现有 S4、S5、S7 生产文件已具备完整的真实读面、写命令、幂等确认与权限边界，可直接复用 `ui-01-design-shell-and-overview` 的 `D-01`～`D-12` 公共契约原位重构视觉与交互层次，无需新增第三方依赖或修改后端契约。
- `EmptyTaskRelations`、`assessmentBatchItemsV1`、`MainlinePaging`、`assessmentShared.tsx` 及 `responseShared.tsx` 导出符号与语义钩子在施工中必须完整保全，以零破坏兼容既有单测。
- 真实浏览器构建与三窗口 100%/200% 原生缩放验收在实施阶段按 `tasks.md` 承接。
