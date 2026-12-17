# 实现设计

## 变更总览

```mermaid
flowchart TB
  subgraph UI01["前序基座 (ui-01-design-shell-and-overview D-01~D-12)"]
    T["tokens.css 正序风险色/中性色/排版/几何令牌 (D-01)"]
    COMP["共享组件 Card/KpiCard/DataTable/StatusTag/RiskBadge/TechnicalDetails/SectionTabs (D-04)"]
    CF["ConfirmButton + CommandConfirmationDialog (D-05)"]
    SH["AppShell 唯一左侧分组导航 + 17页规范地址表 (D-02/D-03)"]
  end

  subgraph S8Pages["第 8 站收口六页重构 (apps/web/src)"]
    F1["F1 决定队列与详情\nReviewQueueSection + ReviewDetailPage\nReviewOverlay + commandBatch.ts"]
    F5["F5 风险详情与全链路追溯\nRiskDetailPage + RiskTraceSection\ntraceChain + pages/InspectorPanel + RiskRecordActivities"]
    F4["F4 审计与追溯\nAuditLogPage + GovernanceGroupNav"]
    F7["F7 质量评估摘要\nquality/QualityPage + QualityPage.css\nquality/operation.ts"]
    S8["S8 报告导出\nReportExportPage + .css\napi/agentAuditOperations.ts(preview.items 全量解码)"]
    S9["S9 助手工作台与详情\nAgentWorkbenchPage + AgentTaskDetailPage\nAgentTaskProvider + AssistantSession + AgentTaskContent + agentShared"]
  end

  T --> F1 & F5 & F4 & F7 & S8 & S9
  COMP --> F1 & F5 & F4 & F7 & S8 & S9
  CF --> F1 & S8 & S9
  SH --> F1 & F5 & F4 & F7 & S8 & S9
  F4 -. "风险主体精准跳转" .-> F5
  F5 -. "单记录审计活动跳转" .-> F4
  F4 <-->|"GovernanceGroupNav (governance-audit)"| S8
```

## 方案与接口

本变更严格消费 `ui-01-design-shell-and-overview` 定死的跨阶段公共契约（`D-01`～`D-12`），不重新定义任何全局令牌、壳层尺寸、共享基础组件接口或 17 页地址表。以下按 6 个页面给出模块设计、真实边界与防漂移原型摘录。

### 1. F1 决定队列与决定详情（`D-01`）

- **原型锚点**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\styles.css:4163-4189`（`.rf-batch-bar`、`.rf-dec-layout` `minmax(0, 1.32fr) minmax(0, 1fr)`、`.rf-dec-row.is-selected`）
  - `...\station8.js:293-717`（顶部统计卡、审批点分组芯片、同型批量条、左侧队列 + 右侧核对检查器、底部开放处置任务卡片）
- **生产适配与真实边界**：
  1. **队列列表与主从核对（`ReviewQueueSection.tsx` & `.css`）**：
     - 保留 URL 查询参数 `approvalPoint` 与 `allScopes=1`（全部范围只读模式不改动范围条三元组），顶部提供基于当前页真实返回的分组计数摘要与范围模式切换；
     - 列表采用 `.rf-dec-layout` 主从双栏（`<= 1040px` 折为单列）：左栏展示 `DecisionQueuePageV1.items`，因 `DecisionQueueItemV1Schema`（`ports/index.ts:6802-6812`）不返回决定/理由/证据正文，队列行摘要确定性渲染 `approvalLabels[approvalPoint]`、`targetRef` 实体/版本、提交账号（脱敏折叠）与本地提交时间及 `stale` 标记；
     - 点击队列行可选中并在右栏通过既有 `readApprovalDetail` 按需窄读该提交并复用 `ApprovalBody` 完成同屏核对与决定，同时保留指向 `/decisions/:submissionId?version=...` 的全屏/覆盖层精确深链入口（复用 `shell/ReviewOverlay.tsx` 与 `ReviewDetailPage.tsx`）。
  2. **同审批点多选顺序批量提交**：
     - 仅允许非 `readOnly`、非 `stale`、非 `response-adoption`、非 `warning-ack` 的同审批点待决行勾选；
     - 勾选后顶部呈现 `.rf-batch-bar`（蓝色柔底 `var(--blue-soft)` + `var(--blue-border)`，明确提示“逐项顺序提交，不合并为批量命令”与排除边界），沿用 `shared/commandBatch.ts` 的 `submitCommandBatch` 顺序调用 `sendApproval`；部分失败时逐项保留结果，重试自动跳过已成功项与不可重试项。
  3. **预警确认单列与开放处置任务关闭**：
     - 独立预警确认区沿用 `readWarningCatalog` 读取未确认预警；在具体范围且具备动作权限时，经 `ConfirmButton` + `prepareWarningAcknowledgement`/`sendWarningAcknowledgement`（`api/operations.ts:5218-5242`）登记确认（标明“仅登记已读接管，不关闭处置任务”），并保留跳转 S5 预警详情链接；预警确认绝不进入批准/退回或批量提交。
     - 保留 `OpenTasks` 与导出符号 `CloseTaskForm`（使用真实 `readWarningTaskCatalog`/`readWarningTask`/`sendWarningTaskClosure` 与服务端关闭门禁），按原型卡片化视觉升级。
- **关键交互时序（F1 批量审批与 S8 预览导出边界）**：

```mermaid
sequenceDiagram
  actor U as 获权决策人
  participant F1 as ReviewQueueSection (F1)
  participant CB as commandBatch.submitCommandBatch
  participant API as C09 HTTP 正式端点

  U->>F1: 勾选同审批点多项（非 response-adoption / 非 warning-ack）
  F1->>API: 逐项 readApprovalSubmission 校验 status=submitted 与动作资格
  U->>F1: 点击「批量通过」并经 CommandConfirmationDialog 二次确认
  F1->>CB: submitCommandBatch(requests, resultsMap, sendApproval)
  loop 逐项顺序执行（不合并 bulk）
    CB->>API: POST sendApproval(request_i)
    alt 成功
      API-->>CB: resultRef_i
      CB-->>CB: 记录 succeeded（后续重试跳过）
    else 版本冲突或失败
      API-->>CB: SafeHttpError_i
      CB-->>CB: 隔离记录 failed（继续后续项，不整体回滚）
    end
  end
  CB-->>F1: 返回 batch-result 逐项明细，刷新队列
```

### 2. F5 风险详情与全链路追溯（`D-02`）

- **原型锚点**：
  - `...\styles.css:4191-4317`（`.rf-trace-layout`、`.rf-trace-chain`、`.rf-trace-connector(.is-proved)`、`.rf-trace-seg-btn(.is-unproved/.is-active)`、`.rf-trace-num`、`.rf-replay-box`）
  - `...\station8.js:769-890`（1–8 段链节点序号圆标、实线/虚线区分、右侧段详情与冻结配置说明）
- **防漂移关键样式摘录（`styles.css:4249-4302`）**：
  ```css
  .rf-trace-seg-btn.is-unproved {
    border-style: dashed;
    border-color: var(--border-strong);
    background: var(--surface-subtle);
  }
  .rf-trace-num {
    width: 22px; height: 22px; border-radius: 50%;
    background: var(--blue); color: #ffffff;
  }
  .rf-trace-seg-btn.is-unproved .rf-trace-num { background: #a1a1aa; }
  ```
- **生产适配与真实边界**：
  1. **单一构造点补齐第 6–8 段精确链接（`traceChain.tsx`）**：
     - 保持 `buildTraceChainNodes`、`traceChainRefs`、`TraceChainView`、`useRiskTraceChain` 导出签名与固定 8 环节顺序/名称（`资料段标识`、`工序节点`、`风险机理条目`、`标准化风险记录`、`风险评估记录`、`预警信息`、`处置建议`、`偏差/校准`）100% 不变；
     - 将 `refNode` 扩展为支持自定义跳转文案，为第 6 段 `refs.warning` 生成 `/warnings/:warningId?version=...` 链接、第 7 段 `refs.recommendation` 生成对应处置/任务精准入口（沿 `pages.S5`/`pages.S7` 规范路径带精确引用参数）、第 8 段 `refs.deviation` / `refs.calibration` 各自提供精准只读引用与所属处置/校准详情入口；未成立环节维持 `absent: "暂无该环节事实"` 与 `data-trace-absent="true"` 及虚线样式（`.et-node--absent` 对齐原型 `.is-unproved`）。
  2. **评估冻结配置只读核对（禁止假重放按钮）**：
     - 在 `RiskTraceSection.tsx` 与 `pages/InspectorPanel.tsx`（保留 `data-region-kind="inspector"` 与 `inspectorVisibleForMode` 仅完整模式可见）：当 `refs.assessment` 已成立时，呈现第 5 段评估记录精确详情链接，并可由用户显式展开按需调用既有 `readAssessmentRecord` 只读呈现该评估登记的冻结配置（输入快照、规则集/矩阵/权重版本引用，失败独立报错不影响链与正文）；**严禁出现原型 `station8.js:885` 的「重新执行冻结重放核对」按钮或“重放零偏差”假文案**。
  3. **宿主布局与操作记录（`RiskDetailPage.tsx` & `.css`、`RiskRecordActivities.tsx`）**：
     - 在完整视图下将宿主正文与 `ViewModeInspector` 优化为清晰同屏双栏（窄宽 `<= 1240px` 折为单列），保留 `RiskRecordActivities` 独立游标分页与跳转 `/review-audit/audit?subjectKind=...&subjectId=...&subjectVersion=...` 精确审计入口。

### 3. F4 审计与追溯（`D-03`）

- **原型锚点**：
  - `...\styles.css:4319-4339`（`.rf-audit-layout` `minmax(0, 1.45fr) minmax(0, 0.92fr)`、`.rf-audit-clock-bar`）
  - `...\station8.js:916-1091`（固定读时点条、活动来源筛选芯片、执行结果筛选芯片、左侧活动表 + 右侧核对面板）
- **生产适配与真实边界**：
  1. **补齐后端既有支持的 `resultCode` 筛选 UI（`AuditLogPage.tsx`）**：
     - 后端 `activitiesPayload`（`packages/core/src/review-audit/ui-read.ts:98-105`）已原生接受 `resultCode`，且 `AuditLogPage.tsx:134-136, 199` 已读取 URL `resultCode` 参数；本次在筛选区新增「执行结果」筛选芯片组（全部 / `succeeded` 成功 / `rejected` 已拒绝 / `denied` 未获授权 / `superseded` 已被替代），切换时更新 URL `resultCode` 参数并清空旧游标重查首屏；
     - 顶部渲染 `.rf-audit-clock-bar` 展示首屏固定的 `asOfRecordedAt` 读时点、精确主体筛选标签（如有 `subjectRef`）与已加载条数，保留 `asOfRecordedAt` 截止时间表单与「加载更早一页」真实游标追加（不改既有行序）。
  2. **右侧选中条目核对面板**：
     - 左表支持选中单条 `ReviewActivityEntryV1` 行（高亮 `.is-selected`），右侧核对面板以键值对结构化呈现该条目的真实字段：来源标签、活动码中文/原码、结果状态、脱敏操作账号标识（`actorRef`，不编造中文姓名）、三类时间（发生时间 `occurredAt` / 记录时间 `recordedAt` / 写入时间 `persistedAt`）、全部已登记精确引用（`subjectRef`、`targetRef`、`reviewTaskRef`、`reviewDecisionRef`、`waitingRunRef`）、`commandId`、`actionCode` 与安全原因码 `reasonCode`；
     - 当 `subjectRef?.kind === "standardized-risk-record"` 时，在右侧面板提供直达 F5 `/trace/:entityId?version=:versionId` 的规范 `<Link>`；
     - 保留 `<GovernanceGroupNav groupId="governance-audit" />` 与 `governanceGroups.ts` 唯一事实源不变；**严禁添加原型关键词搜索框 `#s8-f4-kw` 与假「变更前后对照」diff**。

### 4. F7 质量评估摘要（`D-04`）

- **原型锚点**：
  - `...\styles.css:4341-4376`（`.rf-sample-banner`、`.rf-metric-bar-track`、`.rf-metric-bar-fill`、`.rf-metric-bar-fill--pending` 45° 斜纹未计算进度条）
  - `...\station8.js:1096-1252`（样本口径横幅、派生 KPI 卡、7 项指标明细表、批次台账）
- **防漂移关键样式摘录（`styles.css:4354-4376`）**：
  ```css
  .rf-metric-bar-track {
    width: 100%; height: 7px; border-radius: 999px;
    background: var(--surface-muted); overflow: hidden;
  }
  .rf-metric-bar-fill { height: 100%; border-radius: 999px; background: var(--success); }
  .rf-metric-bar-fill--pending {
    background: repeating-linear-gradient(
      -45deg, #d4d4d8, #d4d4d8 6px, #e4e4e7 6px, #e4e4e7 12px
    );
  }
  ```
- **生产适配与真实边界**：
  1. **严格保留 DOM 契约与导出符号（`quality/QualityPage.tsx`、新增 `quality/QualityPage.css`）**：
     - 保留 `QUALITY_METRIC_LABELS_V1`、`QualitySummaryList`、`qualityPageView`、`safeHttpErrorOf`、`loadQualitySummaries`、`QualityPage`、`createQualityAssessmentRouteContribution` 全部导出与签名；
     - 严格保留全部测试断言依赖的 `data-*` 属性：`data-quality-page="1"`、`data-page-state`、`data-quality-summary`、`data-quality-version`、`data-quality-label`、`data-quality-evidence-count`、`data-quality-sample-kind`、`data-quality-metric`（当前选中摘要精确 7 个）、`data-quality-metric-value`（数值或 `"not-computable"`）、`data-quality-metric-reason`。
  2. **真实派生统计与多批次切换**：
     - 默认选中最新一份 `summaries[0]`，顶部呈现 `.rf-sample-banner` 显著声明样本属性（`synthetic` 必显示 `QUALITY_EVALUATION_SYNTHETIC_LABEL_V1` 即「合成样本，待甲方复核」，`deidentified-real` 显示「脱敏真实样例」）、验证数据集引用 `datasetArtifactRef` 与创建时间；
     - 统计卡严格从当前选中 `summary.metrics` 与 `summaries` 派生 4 项真实指标：已计算指标数（`computedCount / 7`）、不可计算指标数（`notComputableCount / 7`）、已登记证据引用数（`summary.evidenceRefs.length`）、当前修订报告批次数（`summaries.length`）——**彻底剔除原型硬编码的“108 例零偏差”“8/8 版本一致”**；
     - 7 项指标按 `QUALITY_EVALUATION_METRIC_CODES_V1` 固定码表渲染表格/列表行：已计算项展示百分比（`(value * 100).toFixed(1)%`）、分子/分母与绿色实心进度条；不可计算项展示「不可计算」标签、45° 斜纹进度条（`.rf-metric-bar-fill--pending`）及可展开的 `reasonCode`（同时保持 `data-quality-metric-reason` 存在）；
     - 多批次时在下方呈现「质量评估报告批次记录」切换选中批次（不提供任何直导 S8 报告的假按钮）。

### 5. S8 报告导出（`D-05`）

- **原型锚点**：
  - `...\styles.css:4378-4420`（`.rf-export-layout` `minmax(0, 1.05fr) minmax(0, 1.15fr)`、`.rf-option-card(.is-selected)`、`.rf-preview-paper`）
  - `...\station8.js:1309-1518`（左栏来源与策略选择卡 + 生成按钮；右栏分节分页预览纸张与历史工件表）
- **生产适配与真实边界**：
  1. **补齐 `preview.items` 全量三类条目解码（`api/agentAuditOperations.ts:784-839`）**：
     - 扩展 `ReportPreviewView` 增加 `readonly items: readonly ReportPreviewItemView[]`（联合类型为 `Extract<ProjectionResultItemV1, { kind: "run-summary" | "report-fact" | "report-absence" }>`），使用 `ProjectionResultItemV1Schema.safeParse` 对服务端 `result.items` 逐项严格解码（非法包体抛出 `drift()`）；同时继续保留既有 `itemCount` 与 `ruleFacts` 字段确保零破坏兼容。
  2. **双栏布局与结构化分节预览（`ReportExportPage.tsx` & `.css`）**：
     - 保留顶部 `<GovernanceGroupNav groupId="governance-audit" />` 与严格三键来源校验（`sourceKind`/`sourceId`/`sourceVersion` 不合法时整页 `NOT_FOUND` 拒绝，绝不回落历史来源）；
     - 左栏：只读来源卡片（展示已选来源或引导前往 `/overview?tab=runs` 及从历史报告引用来源，不伪造全工程来源快照目录）+ 策略卡片列表（`.rf-option-card`，明示格式 `JSON`、章节子集与页/条/字节资源上限）+ 统一 `ConfirmButton` 触发真实 `projection.export`；
     - 右栏：`.rf-preview-paper` 结构化分节预览，按本页已解码的 `items` 提供客户端章节过滤芯片（「全部章节 / 运行摘要 / 业务记录 / 未完成事项」，仅在当前服务端返回页内分节查看，并保留服务端 `nextCursor` 续页按钮），逐项展示：
       - `run-summary`：运行状态、入口身份、最新结果引用与审计引用；
       - `report-fact`：事实引用、证据定位与可展开的 `projectRuleBases`（沿用既有依据运行深链）；
       - `report-absence`：`tailKind`、未完成 `reasonCode` 与 `lastEstablishedRef`；
     - 历史工件表独立查询与下载，仅调用 `downloadReportArtifact` 触发服务端真实 JSON 文件下载（双侧 `URL.revokeObjectURL`），明示合成样本与待甲方复核口径；**严禁前端拼装 `.md` 下载**。

### 6. S9 助手工作台与任务详情（`D-06`）

- **原型锚点**：
  - `...\styles.css:4422-4477`（`.rf-agent-layout` `minmax(0, 1fr) minmax(0, 1.25fr)`、`.rf-step-timeline`、`.rf-step-tl-item(.is-done/.is-waiting/.is-failed)`、`.rf-budget-grid`）
  - `...\station8.js:1548-1759`（顶部统计卡、状态筛选芯片、主从双栏列表与任务详情、阶段处理时间轴与预算卡片）
- **生产适配与真实边界**：
  1. **共享 Provider 暴露只读 `filters`（`agent/AgentTaskProvider.tsx`）**：
     - 在 `AgentTaskContextValue` 新增只读 `readonly filters: AgentTaskFilters`（直接暴露既有 `filters` state，不改变 5s 单在途刷新、代际隔离、切工程/注销清空与四段独立游标语义）。
  2. **主从双栏工作台与真实状态筛选（`AgentWorkbenchPage.tsx` & `.css`）**：
     - 顶部统计卡仅基于当前页真实列表 `list.items` 派生（本页已加载任务数、待回应 `waiting` 数、排队 `pending` 数、执行中 `running` 数），绝不汇总假的全工程累计 Token 或假预算百分比；
     - 筛选条仅提供后端 `agent-task.read(list)` 原生支持的 `status` 筛选芯片（全部 / `waiting` 等待回应 / `pending` 排队中 / `running` 执行中 / `completed` 已完成 / `failed` 已失败 / `cancelled` 已取消），点击调用 `setFilters({ ...filters, status })` 并重置列表游标；**严禁添加原型「仅当前范围」伪过滤开关**；
     - 主体升级为 `.rf-agent-layout` 主从双栏（`<= 1040px` 折为单列）：左栏为可切换选中态的任务卡片列表（点击任务调用 `openTask(itemRef)` 在右栏即时呈现共享 `AssistantSession`，同时每条卡片和右栏头保留直达 `/agent/tasks/:taskId?taskVersion=...` 独立详情页的规范链接）+ 「查看更早的任务」游标续页；右栏为共享 `<AssistantSession />`；
     - `AgentTaskDetailPage.tsx` 保持按深链精确加载与共享 `<AssistantSession />` 渲染。
  3. **行动时间轴视觉与 V2 原台账预算（`AgentTaskContent.tsx`、`AssistantSession.tsx`、`agentShared.tsx`）**：
     - 在 `AgentTaskContent.tsx` 保留全部既有 `data-agent-segment`、`data-assistant-region` 语义钩子与折叠深度契约，将处理步骤区支持紧凑时间轴样式（`.rf-step-timeline` 映射真实 `actionPage.items` 的 `status`）；
     - `AgentBudgetV2Summary` 与 `AgentBudgetCompare` 沿 `.rf-budget-grid` 清晰分组呈现 V2 轮次（`startedTurns / maxTurns`）、加权 Token（`usedWeightedTokens / maxWeightedTokens`）、计量质量（`usageQuality`）与全量策略/已用/预留原台账，不折算百分比、不展示原型 `RF-Workflow-Engine` 假模型。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | F1 决定队列升级为主从双栏布局 + 同审批点批量条，复用 `commandBatch.ts` 顺序独立提交并单列预警确认；队列摘要由目标引用确定性渲染，选中项按需调用既有 `readApprovalDetail` 核对 | 遵守 `review-audit/ui-read.ts:146-148` 与 `DecisionQueueItemV1Schema` 契约，不新增 bulk API 且不伪造列表正文；备选为仅保留纯链接列表（无法满足原型主从效率，拒绝） | `ReviewQueueSection.*`、`ReviewDetailPage.*`、`shell/ReviewOverlay.tsx` |
| D-02 | F5 在 `traceChain.tsx` 单一构造点补齐第 6–8 段已登记下游精确详情链接，并在检查器/追溯区经第 5 段 `refs.assessment` 引导或按需窄读 `readAssessmentRecord` 呈现冻结配置，严禁添加假重放核对按钮 | 保持 `trace-inspector.test.tsx` 全部 8 环节契约与单构造点 SSOT，且严守无重放后端接口事实 | `traceChain.tsx`、`RiskTraceSection.*`、`pages/InspectorPanel.*`、`RiskDetailPage.*`、`RiskRecordActivities.tsx` |
| D-03 | F4 露出后端既有支持的 `resultCode` 筛选芯片并新增右侧选中条目核对面板（三类时间、精确引用、安全原因码、风险主体跳 F5），拒绝添加关键词全文检索与假前后文本 diff | `activitiesPayload` 为严格对象且 `ReviewActivityEntryV1Schema` 无 diff/中文名字段；复用现有 URL 驱动筛选与固定读时点追加游标语义 | `AuditLogPage.tsx`、`ReviewDetailPage.css`、`GovernanceGroupNav.tsx` |
| D-04 | F7 新增 `quality/QualityPage.css`，以样本口径横幅 + 当前批次派生统计卡 + 7 项进度条（含斜纹 `not-computable`）+ 多批次切换升级呈现，严格保留全部 `data-quality-*` DOM 钩子与 `safeHttpErrorOf` 导出，拒绝假直导 S8 | 保障 `quality.test.tsx` 与 `commandBatch.ts` 导入零破坏，严守 `report.ts:35` 仅允许 `risk-overview` 导出边界 | `quality/QualityPage.tsx`、`quality/QualityPage.css`（新增）、`quality/operation.ts` |
| D-05 | 扩展 `api/agentAuditOperations.ts` 的 `readReportPreview` 解码全量三类 `preview.items`（保留 `ruleFacts` 兼容），S8 升级为双栏配置 + 分节纸张预览，严格仅导出真实 JSON 工件 | 修复现有预览只解 `ruleFacts` 导致内容空洞的问题，同时严守 `report.ts:49, 104` 纯 JSON 与非法来源整页拒绝红线 | `api/agentAuditOperations.ts`、`ReportExportPage.tsx` & `.css` |
| D-06 | `AgentTaskProvider` 暴露只读 `filters`，S9 升级为主从双栏并露出真实 `status` 筛选芯片与行动时间轴视觉，保留 `AssistantSession` / `AgentTaskContent` 全部测试钩子与 V2 原台账预算呈现 | 复用既有唯一 Provider 架构与后端 `agent-task.read(list)` 能力，拒绝假范围过滤、假 Token 汇总与假百分比 | `AgentWorkbenchPage.*`、`AgentTaskDetailPage.tsx`、`agent/{AgentTaskProvider,AssistantSession,AgentTaskContent,agentShared}.*` |
| D-07 | 本变更独占修订 `web/agent-audit-and-operations-ui` 中归属 F1/F5/F4/F7/S8/S9 的 7 条 Requirement，绝不触碰归属 `ui-02` 的 F8 系统管理页面与规格 | 保证多 change 并行规划与合并时规格与文件所有权零冲突 | `openspec/changes/ui-05-.../specs/web/agent-audit-and-operations-ui/spec.md` |
| D-08 | 显式剔除 `station8.js` 全部 13 项演示/假逻辑及 `data.js` L4861–6354 广白静态 fixture | 守住生产真实会话、服务端权威、脱敏与可审计性红线 | 全部第 8 站目标文件 |

## 跨阶段公共契约

- 本变更**全部复用** `ui-01-design-shell-and-overview/design.md` 定死的跨阶段公共契约 `D-01`～`D-12`（生产语义与正序风险四级令牌、单一左侧分组导航壳层、升级后的共享组件、`CommandConfirmationDialog` 居中确认与 17 页规范地址表），**不重定义**任何全局壳层或令牌契约。
- 本变更在 `apps/web/src/api/agentAuditOperations.ts` 对 `ReportPreviewView` 仅做向后兼容扩展（新增 `items` 字段，保留 `itemCount`/`ruleFacts`/`scope`/`nextCursor`），在 `apps/web/src/agent/AgentTaskProvider.tsx` 对 `AgentTaskContextValue` 仅做向后兼容扩展（新增只读 `filters` 字段）。

## 文件变化

| 动作 | 文件路径（相对 `D:\Workspace\Code\JavaScript\RiskFlow`） | 目的 |
| --- | --- | --- |
| 修改 | `apps/web/src/pages/ReviewQueueSection.tsx` & `.css`、`apps/web/src/pages/ReviewDetailPage.tsx` & `.css`、`apps/web/src/shell/ReviewOverlay.tsx` | 重构 F1 决定队列为主从双栏 + 同型批量条 + 单列预警确认与开放任务卡片，对齐 `ui-01` 令牌与原型第 8 站视觉；保留 `commandBatch.ts` 顺序独立提交语义与全部导出符号 |
| 修改 | `apps/web/src/pages/traceChain.tsx`、`apps/web/src/pages/RiskTraceSection.tsx` & `.css`、`apps/web/src/pages/InspectorPanel.tsx` & `.css`、`apps/web/src/pages/RiskDetailPage.tsx` & `.css`、`apps/web/src/pages/RiskRecordActivities.tsx` | 补齐 F5 第 6–8 段已登记下游精确详情链接、实线/虚线链节点视觉与第 5 段评估冻结配置只读核对引导；保持 `trace-inspector.test.tsx` 导出与钩子兼容 |
| 修改 | `apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/pages/GovernanceGroupNav.tsx`（仅视觉微调以对齐 `SectionTabs`，不改分组事实源） | 为 F4 新增固定读时点条、后端原生 `resultCode` 筛选芯片与右侧选中条目核对面板（三类时间、精确引用、安全原因码、跳 F5）；保留 `governance-groups.test.ts` 契约 |
| 修改 | `apps/web/src/quality/QualityPage.tsx`、`apps/web/src/quality/operation.ts`（如需补充只读统计派生辅助纯函数） | 升级 F7 为样本口径横幅 + 当前批次派生统计卡 + 7 项进度条（含斜纹 `not-computable`）+ 多批次切换；严格保留全部 `data-quality-*` 钩子与导出 |
| 新增 | `apps/web/src/quality/QualityPage.css` | 承载 F7 样本口径横幅、指标进度条（实心/斜纹）与批次表格样式，全部消费 `ui-01` 语义令牌 |
| 修改 | `apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/pages/ReportExportPage.tsx` & `.css` | 补齐 `readReportPreview` 对 `preview.items` 全量三类条目解码；重构 S8 为双栏配置 + 结构化分节纸张预览 + 历史 JSON 工件表 |
| 修改 | `apps/web/src/agent/AgentTaskProvider.tsx`、`apps/web/src/pages/AgentWorkbenchPage.tsx` & `.css`、`apps/web/src/pages/AgentTaskDetailPage.tsx`、`apps/web/src/agent/AgentTaskContent.tsx`、`apps/web/src/agent/AssistantSession.tsx`、`apps/web/src/agent/agentShared.tsx` | 暴露 `filters`、重构 S9 为主从双栏 + `status` 筛选芯片 + 行动时间轴视觉 + V2 原台账预算卡片；保持 `assistant-session.test.tsx` 契约兼容 |
| 修改 | `apps/web/test/trace-inspector.test.tsx`、`apps/web/test/quality.test.tsx`、`apps/web/test/assistant-session.test.tsx`（仅补充增量行为断言，不破坏既有稳定契约） | 补充第 6–8 段链接、F7 多批次/口径横幅、S8 三类条目解码与 S9 状态筛选/主从契约的最小必要单测覆盖 |

## 验证与风险

- **最小必要验证**：
  - 既有核心测试回归：`pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/quality.test.tsx apps/web/test/assistant-session.test.tsx apps/web/test/governance-groups.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/business-routes.test.ts`
  - 全仓静态与构建检查：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
  - 浏览器真实构建验收（需 Chromium + PostgreSQL 环境，实跑结果写入 `delivery.md`）：覆盖桌面 1280×720 / 1440×900 / 1920×1080（100%/200% 缩放）下的 F1/F5/F4/F7/S8/S9 主从布局、确认弹窗焦点与 JSON 下载。
- **主要风险与缓解**：
  1. **F7 重构破坏 `quality.test.tsx` DOM 钩子或 `commandBatch.ts` 对 `safeHttpErrorOf` 的导入**：在 `IP-04` 明确锁定全部 `data-quality-*` 属性位置与单批次精确 7 个 `data-quality-metric` 的数量不变量，并保留 `safeHttpErrorOf` 导出。
  2. **S8 `readReportPreview` 解码升级破坏旧测试固件**：新增 `items` 字段的同时保留 `itemCount` 与 `ruleFacts`，且当后端返回未知非报告条目时遵循既有 `ProjectionResultItemV1Schema` 校验。
  3. **S9 工作台主从点击误破坏原有路由直达与共享刷新**：点击任务卡片默认 `openTask(itemRef)` 刷新右栏共享 `AssistantSession`（与停靠栏共用单在途刷新），同时在卡片和详情头保留 `/agent/tasks/:taskId?taskVersion=...` 独立深链链接。
  4. **跨 change 误碰 F8 或重定义 `ui-01` 令牌**：将 `apps/web/src/pages/ops/**`、`apps/web/src/theme/**`、`apps/web/src/shell/AppShell.*` 列入受保护文件清单。

## 待办边界

- **前置执行顺序**：本变更直接依赖 `ui-01-design-shell-and-overview` 落地后的语义令牌（`D-01`）与升级共享组件（`D-04`/`D-05`），实际 apply 须在 `ui-01` 完成后执行；全站端到端深链整合（F1↔S3/S4/S5/S7、F5↔F2/S4/S5/S6/S7）在 `ui-02`～`ui-04` 全部落地后完成最终联合浏览器验收。
- **后端能力缺口承接**：若后续产品迭代需要服务端 F5 独立重放核对端口、F4 关键词检索/变更前后 diff 投影、S8 Markdown 导出或质量报告导出类型、S9 按空间/工序筛选或全工程 Token 汇总，须另立独立后端/契约变更评审，不在本变更内变通实现。
