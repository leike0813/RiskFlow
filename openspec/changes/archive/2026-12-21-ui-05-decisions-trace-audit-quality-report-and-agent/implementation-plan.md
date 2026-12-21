# Implementation Plan

## 1. 实施基线与权威来源

- **固定 Base Commit**：`71707c9c518ad0cdee3b14f13470bf5e1100fe96`
- **基线工作树状态**：干净（无未提交改动）
- **直接依赖 Change**：`ui-01-design-shell-and-overview`（本变更消费其定死的跨阶段公共契约 `D-01`～`D-12`；集成验收阶段承接 `ui-02`～`ui-04` 深链）
- **权威规格与设计决策**：
  - `openspec/changes/ui-05-decisions-trace-audit-quality-report-and-agent/specs/web/agent-audit-and-operations-ui/spec.md`
  - `openspec/changes/ui-05-decisions-trace-audit-quality-report-and-agent/design.md`（`D-01`～`D-08`）
  - `openspec/changes/ui-01-design-shell-and-overview/design.md`（`D-01`～`D-12` 及「跨阶段公共契约」）
- **权威原型参考（仅作视觉与交互结构参考，严禁运行时加载或复制演示逻辑）**：
  - `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6\station8.js`（L1–L2424；须剔除 `investigation.md` 所列全部 13 项假逻辑）
  - `...\styles.css`（L4158–L4508）
  - `...\data.js`（L4861–L6354；仅阅览数据密度，严禁复制）
- **就绪判断**：全部规划决策、文件所有权、既有测试契约边界与后端能力红线已闭合；待 `ui-01-design-shell-and-overview` 落地后即可按本施工图顺序执行。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/pages/ReviewQueueSection.tsx` (`ReviewQueueSection`, `CloseTaskForm`), `ReviewDetailPage.tsx` (`approvalLabels`, `canSubmitApproval`, `prepareApproval`, `ApprovalPanel`, `ApprovalBody`, `IdentificationCandidateSection`, `CalibrationValidationList`, `CalibrationValidationPanel`), `shell/ReviewOverlay.tsx` (`ReviewOverlay`), `shared/commandBatch.ts` (`submitCommandBatch`), `api/operations.ts` (`readDecisionQueue`, `readApprovalDetail`, `readApprovalSubmission`, `sendApproval`, `readWarningCatalog`, `prepareWarningAcknowledgement`, `sendWarningAcknowledgement`, `readWarningTaskCatalog`, `readWarningTask`, `prepareWarningTaskClosure`, `sendWarningTaskClosure`)；以及 `tokens.css` 语义/风险正序令牌（来源：`ui-01-design-shell-and-overview` `D-01`）、升级后的 `Card`/`KpiCard`/`StatusTag`/`DataTable`/`TechnicalDetails`（来源：`ui-01-design-shell-and-overview` `D-04`）与 `ConfirmButton`/`CommandConfirmationDialog`（来源：`ui-01-design-shell-and-overview` `D-05`） | 原位升级 F1 为主从双栏 + 同型批量条 + 单列预警确认与开放任务卡片；复用 `submitCommandBatch` 顺序发送独立 `sendApproval`；选中队列项按需窄读 `readApprovalDetail` 并复用 `ApprovalBody` | 不得新增服务端 bulk 审批接口；不得在队列列表伪造 `DecisionQueueItemV1Schema` 未返回的决定/理由/证据正文；不得将 `response-adoption` 或 `warning-ack` 纳入批量；预警确认不得关闭处置任务 |
| IP-02 | `apps/web/src/pages/traceChain.tsx` (`traceChainRefs`, `buildTraceChainNodes`, `TraceChainView`, `useRiskTraceChain`), `RiskTraceSection.tsx` (`RiskTraceSection`), `pages/InspectorPanel.tsx` (`InspectorPanel`, `inspectorVisibleForMode`, `ViewModeInspector`, `RiskTraceInspector`), `RiskDetailPage.tsx` (`RiskDetailPage`), `RiskRecordActivities.tsx` (`RiskRecordActivities`), `api/operations.ts` (`readRiskRecord`, `readTraceChainLinks`, `readAssessmentRecord`), `app/pageAddressTable.ts` (`pages`, `objectPath`)；以及 `tokens.css`（来源：`ui-01-design-shell-and-overview` `D-01`）与共享组件（来源：`ui-01-design-shell-and-overview` `D-04`） | 在 `traceChain.tsx` 单一构造点补齐第 6–8 段已登记下游精确详情链接；升级链节点实线/虚线视觉；在检查器/追溯区经 `refs.assessment` 引导或按需窄读 `readAssessmentRecord` 只读呈现冻结配置；优化完整视图宿主与检查器同屏布局 | 不得重算链边、跨权限拼接或混用版本；不得伪造「执行冻结重放 → 零偏差」假按钮；不得破坏 `trace-inspector.test.tsx` 8 环节顺序、导出签名与 `data-region-kind="inspector"` 契约 |
| IP-03 | `apps/web/src/pages/AuditLogPage.tsx` (`AuditLogPage`), `GovernanceGroupNav.tsx` (`GovernanceGroupNav`), `governanceGroups.ts` (`GOVERNANCE_GROUPS_V1`), `ReviewDetailPage.css`, `api/agentAuditOperations.ts` (`readReviewActivities`)；以及 `tokens.css`（来源：`ui-01-design-shell-and-overview` `D-01`）与 `Card`/`DataTable`/`StatusTag`/`SectionTabs`/`TechnicalDetails`（来源：`ui-01-design-shell-and-overview` `D-04`） | 沿用现有 URL 驱动查询与固定 `asOfRecordedAt` 追加游标，在 F4 露出后端原生支持的 `resultCode` 筛选芯片并新增右侧选中条目核对面板与风险主体跳 F5 入口 | 不得修改 `GOVERNANCE_GROUPS_V1["governance-audit"]` 两承载边界；不得伪造关键词全文检索输入框、前后文本 diff 或中文操作人姓名 |
| IP-04 | `apps/web/src/quality/QualityPage.tsx` (`QUALITY_METRIC_LABELS_V1`, `QualitySummaryList`, `qualityPageView`, `safeHttpErrorOf`, `loadQualitySummaries`, `QualityPage`, `createQualityAssessmentRouteContribution`), `quality/operation.ts` (`QUALITY_EVALUATION_QUERY_OPERATION_V1`, `qualityEvaluationListSelector`, `qualityMetricByCode`), 新增 `quality/QualityPage.css`；以及 `tokens.css`（来源：`ui-01-design-shell-and-overview` `D-01`）与 `Card`/`KpiCard`/`StatusTag`/`SectionTabs`/`TechnicalDetails`（来源：`ui-01-design-shell-and-overview` `D-04`） | 升级 F7 为样本口径横幅、基于当前选中 `QualityEvaluationSummaryV1.metrics` 派生的 4 项统计卡、7 项进度条（含斜纹 `not-computable` 与折叠 `reasonCode`）及多批次切换台账 | 不得删除或改名任何 `data-quality-*` DOM 属性与 `safeHttpErrorOf` 导出；不得硬编码 `108 例` / `8/8` 假数字；不得提供假的质量批次直导 S8 按钮 |
| IP-05 | `apps/web/src/api/agentAuditOperations.ts` (`ReportPreviewView`, `readReportPreview`, `downloadReportArtifact`, `prepareReportExport`, `sendReportExport`), `@riskflow/contracts/ports` (`ProjectionResultItemV1Schema`) | 扩展 `readReportPreview` 解码全量三类条目（`run-summary`/`report-fact`/`report-absence`）并保留既有 `itemCount` 与 `ruleFacts` 兼容 | 不得跳过 `ProjectionResultItemV1Schema` 严格校验；不得放宽 `format: "json"` 或 `risk-overview` 后端边界 |
| IP-06 | `apps/web/src/pages/ReportExportPage.tsx` & `.css`, `GovernanceGroupNav.tsx`, `api/agentAuditOperations.ts` (`readReportPreview` 扩展结果)；以及 `tokens.css`（来源：`ui-01-design-shell-and-overview` `D-01`）、共享组件（来源：`ui-01-design-shell-and-overview` `D-04`）与 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | 重构 S8 为双栏布局（左：来源与策略卡 + 统一确认生成；右：结构化分节分页纸张预览 + 历史 JSON 工件表） | 来源三键不合法必须整页拒绝不得回落；不得前端拼装假 `.md` 下载或伪造全工程来源快照目录；不得破坏双侧 `URL.revokeObjectURL` 释放 |
| IP-07 | `apps/web/src/agent/AgentTaskProvider.tsx` (`AgentTaskProvider`, `useAgentTask`, `AgentTaskContextValue`), `pages/AgentWorkbenchPage.tsx` & `.css`, `pages/AgentTaskDetailPage.tsx`, `agent/AssistantSession.tsx` (`AssistantSession`, `assistantBudgetStateV1`, `assistantProposalPlanV1`, `assistantProposalSubmitV1`, `assistantSessionPropsV1`), `agent/AgentTaskContent.tsx` (`AgentTaskContent`, `prepareFactResponse`, `submitFactResponse`), `agent/agentShared.tsx` (`AgentBudgetV2Summary`, `AgentBudgetCompare`, `agentTaskCancelPlanV1`, `agentTaskCancelSubmitV1`)；以及 `tokens.css`（来源：`ui-01-design-shell-and-overview` `D-01`）、共享组件（来源：`ui-01-design-shell-and-overview` `D-04`）与 `ConfirmButton`（来源：`ui-01-design-shell-and-overview` `D-05`） | `AgentTaskProvider` 暴露只读 `filters`；工作台升级为主从双栏并露出真实 `status` 筛选芯片与行动时间轴/V2 预算卡片视觉；三视图继续共享同一任务与 5s 单在途刷新 | 不得添加未受支持的空间/工序范围筛选开关；不得汇总假全工程 Token 或折算假百分比；不得承诺未登记队位；不得破坏 `assistant-session.test.tsx` 导出与 `data-assistant-*`/`data-agent-*` 钩子 |
| IP-08 | `apps/web/test/trace-inspector.test.tsx`, `apps/web/test/quality.test.tsx`, `apps/web/test/assistant-session.test.tsx`, `apps/web/test/governance-groups.test.ts`（只读回归核对） | 仅针对新增稳定可观察契约（F5 6–8 段链接、F7 口径横幅与多批次/派生态、S8 三类预览条目解码、S9 状态筛选）补充最小必要回归断言 | 不得断言完整文案、HTML 结构细节或内部调用顺序；不得降低既有契约测试覆盖 |
| IP-09 | 全仓校验与 `ui-05` 生产包净度检查 | 运行全套关联 Vitest 测试、`typecheck`、`lint`、`format:check`、`build`、`deps:check` 并核查无原型目录/外部 CDN 与 `station8.js` 13 项假逻辑残留 | 不得以跳过失败或 Mock 替代真实静态与单测验证 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | `决定队列页必须按四类审批点分组承载决定`（全部 5 个 Scenario）、`UI-AO1` | `apps/web/src/pages/ReviewQueueSection.tsx` & `.css`; `apps/web/src/pages/ReviewDetailPage.tsx` & `.css`; `apps/web/src/shell/ReviewOverlay.tsx` | 参照原型 `styles.css:4163-4189` 与 `station8.js:293-717`：升级 F1 顶部派生计数卡、审批点分组芯片（保持 `data-rq-filter-value`）、同审批点 `.rf-batch-bar` 与 `.rf-dec-layout` 主从双栏（左队列确定性展示目标引用/状态/`stale`，右栏按需 `readApprovalDetail` 渲染 `ApprovalBody` 并保留全屏/覆盖层精确深链）；单列预警确认区支持经 `ConfirmButton` + `prepareWarningAcknowledgement`/`sendWarningAcknowledgement` 确认且明示不关闭处置任务；升级 `OpenTasks` 卡片与 `ReviewOverlay` 视觉对齐 `ui-01` `D-01`/`D-05` | `submitCommandBatch` 顺序独立提交与部分失败重试跳过语义；`response-adoption` 与 `warning-ack` 排除批量；退回空理由拦截；`allScopes=1` 只读不改范围条；`ReviewDetailPage.tsx` 与 `CloseTaskForm` 既有导出 |
| IP-02 | 1.2 | `GV-A3 完整模式必须提供同屏全链路追溯检查器`（全部 6 个 Scenario）、`UI-AO1` | `apps/web/src/pages/traceChain.tsx`; `RiskTraceSection.tsx` & `.css`; `pages/InspectorPanel.tsx` & `.css`; `RiskDetailPage.tsx` & `.css`; `RiskRecordActivities.tsx` | 参照原型 `styles.css:4191-4317` 与 `station8.js:769-890`：在 `traceChain.tsx` 为第 6–8 段（`refs.warning`/`refs.recommendation`/`refs.deviation`/`refs.calibration`）补齐带精确实体与版本的详情链接；更新 `.et-node`/`.et-node--absent`/`.et-order`/`.et-connector` 对齐原型实线/虚线视觉；当 `refs.assessment` 存在时在检查器/追溯区提供按需窄读 `readAssessmentRecord` 只读展示冻结配置元数据（无假重放按钮）；完整视图下 `RiskDetailPage` 优化宿主正文与 `ViewModeInspector` 双栏同屏布局 | `buildTraceChainNodes` 固定 8 环节顺序/名称；`data-region-kind="inspector"`、`data-trace-node="1..8"`、`data-trace-absent="true"`；`inspectorVisibleForMode` 仅完整模式显示；检查器与宿主独立错误/拒权状态 |
| IP-03 | 1.3 | `GV-A2 审计与追溯组必须按独立授权与真实读面呈现`（全部 4 个 Scenario）、`UI-AO1` | `apps/web/src/pages/AuditLogPage.tsx`; `ReviewDetailPage.css`; `GovernanceGroupNav.tsx` | 参照原型 `styles.css:4319-4339` 与 `station8.js:916-1091`：顶部增 `.rf-audit-clock-bar` 展示固定 `asOfRecordedAt` 读时点、精确主体筛选与已加载数；在筛选卡补齐 `resultCode` 芯片组（同步 URL 参数并重置游标）；主体改 `.rf-audit-layout` 双栏，左表行可选中，右栏核对面板展示三类时间、全部精确引用、`commandId`、`reasonCode`、脱敏 `actorRef` 及 `standardized-risk-record` 主体直达 F5 链接 | `GovernanceGroupNav` 与 `governanceGroups.ts` 组内两入口不变量；固定 `asOfRecordedAt` 追加游标不重排既有行；非法主体三键/筛选整页 `NOT_FOUND` 拒绝；无关键词搜索框、无假 diff |
| IP-04 | 1.4 | `质量评估摘要页必须如实呈现七项指标与合成样本口径`（全部 2 个 Scenario）、`UI-AO1` | `apps/web/src/quality/QualityPage.tsx`; `apps/web/src/quality/QualityPage.css`（新增）; `apps/web/src/quality/operation.ts` | 参照原型 `styles.css:4341-4376` 与 `station8.js:1096-1252`：新增 `QualityPage.css` 消费 `ui-01` 令牌；升级 `QualitySummaryList`/`qualityPageView` 渲染样本口径横幅（`.rf-sample-banner`）、基于选中 `QualityEvaluationSummaryV1.metrics` 派生的 4 项统计卡、按 7 码固定渲染的进度条表（已计算绿实心条 vs `not-computable` 45° 斜纹条 + `reasonCode`）及多批次切换表 | `data-quality-page="1"`、`data-page-state`、`data-quality-summary`、`data-quality-version`、`data-quality-label`、`data-quality-evidence-count`、`data-quality-sample-kind`、`data-quality-metric`（选中项精确 7 个）、`data-quality-metric-value`、`data-quality-metric-reason`；`safeHttpErrorOf` 及全部既有导出；无假直导 S8 |
| IP-05 | 2.1 | `报告必须导出可审计的完整有界工件`（`报告预览分节呈现三类条目且仅导出真实 JSON 工件`） | `apps/web/src/api/agentAuditOperations.ts` (`ReportPreviewView`, `readReportPreview`) | 扩展 `ReportPreviewView` 新增 `items: readonly ReportPreviewItemView[]`（涵盖 `run-summary`、`report-fact`、`report-absence`）；在 `readReportPreview` 使用 `ProjectionResultItemV1Schema.safeParse` 解码全量 `result.items` 并保留既有 `itemCount` 与 `ruleFacts` 兼容 | 严格校验包体（非法抛 `drift()`）；不改变 `PROJECTION_REPORT_READ_BRANCH` 载荷与 `downloadReportArtifact` / `prepareReportExport` 语义 |
| IP-06 | 2.2 | `报告必须导出可审计的完整有界工件`（全部 3 个 Scenario）、`UI-AO1` | `apps/web/src/pages/ReportExportPage.tsx` & `.css` | 参照原型 `styles.css:4378-4420` 与 `station8.js:1309-1518`：重构为 `.rf-export-layout` 双栏：左栏为只读来源卡片（显示当前来源与总览/历史引用入口）、策略选择卡（`.rf-option-card`，明示 JSON 与资源上限）及 `ConfirmButton` 触发生成；右栏为 `.rf-preview-paper` 结构化分节预览（渲染 `run-summary`/`report-fact`/`report-absence` 与既有 `ruleFacts`，提供本页分节筛选芯片并保留服务端 `nextCursor` 续页）与历史 JSON 工件下载表 | 非法来源三键整页 `NOT_FOUND` 拒绝且不回落；`GovernanceGroupNav groupId="governance-audit"`；统一确认冻结 `queryId`；纯 JSON 真实下载与双侧 `URL.revokeObjectURL`；保留合成样本与待甲方复核标记 |
| IP-07 | 2.3 | `Agent 三种视图必须共享同一任务及有界刷新`（全部 11 个 Scenario）、`UI-AO1` | `apps/web/src/agent/AgentTaskProvider.tsx`; `pages/AgentWorkbenchPage.tsx` & `.css`; `pages/AgentTaskDetailPage.tsx`; `agent/AssistantSession.tsx`; `agent/AgentTaskContent.tsx`; `agent/agentShared.tsx` | 参照原型 `styles.css:4422-4477` 与 `station8.js:1548-1759`：在 `AgentTaskProvider` 暴露只读 `filters`；重构 `AgentWorkbenchPage` 为顶部本页统计卡 + `status` 筛选芯片（调用 `setFilters`）+ `.rf-agent-layout` 主从双栏（左任务卡点击 `openTask` 切换右栏共享 `AssistantSession`，保留独立详情页链接与游标续页）；在 `AgentTaskContent`/`agentShared` 升级行动步骤为 `.rf-step-timeline` 视觉与 V2 预算 `.rf-budget-grid` 原台账卡片 | 唯一 Provider、5s 单在途刷新与代际隔离；四段独立游标与失败态；`pending` 不承诺队位；无空间/工序假过滤、无假全工程 Token 汇总/百分比；`assistant-session.test.tsx` 全部导出与 `data-assistant-*`/`data-agent-*` 钩子 |
| IP-08 | 3.1 | 全量新增/修改 Scenario 稳定单测覆盖 | `apps/web/test/trace-inspector.test.tsx`; `apps/web/test/quality.test.tsx`; `apps/web/test/assistant-session.test.tsx`（及按需新增最小 `report-preview.test.ts`） | 补充验证：F5 第 6–8 段已登记链接与缺席态；F7 样本口径横幅、7 项指标派生与斜纹未计算属性；S8 `readReportPreview` 解码三类条目并保留 `ruleFacts`；S9 `AgentTaskProvider` 状态筛选与既有共享会话不变量 | 不锁定长文案、字段顺序或 HTML 实现细节；不修改既有稳定断言语义 |
| IP-09 | 3.2 | 全仓质量门禁与零原型残留验证 | 全部本次变更文件与生产构建产物 | 执行全套 Vitest 回归 + `typecheck`/`lint`/`format:check`/`build`/`deps:check`，检索确认无原型路径、`RF_STATION8`/`RF_DATA`/假 `.md`/假重放残留 | 0 error、0 warning，未通过项不得标记完成 |

## 4. 调用与副作用顺序

1. **F1 批量审批与预警确认顺序**：
   - 批量：选中同审批点（非 `response-adoption`、非 `warning-ack`）待决项 → 逐项 `readApprovalSubmission` 验证最新 `status === "submitted"` 与动作资格 → 打开 `CommandConfirmationDialog` 冻结全部独立请求与各自 `commandId`/`idempotencyKey` → 确认后经 `submitCommandBatch` 顺序发送 `sendApproval` → 逐项记录成败，失败项可原样重试且自动跳过已成功项 → 完成后刷新决定队列。
   - 预警确认：仅在具体范围（非 `allScopes=1`）下经 `ConfirmButton` 提交 `warning-response.acknowledge`，仅登记已读接管事实，不触发 `warning-response.close-task`。
2. **F5 追溯链与评估冻结配置读取顺序**：
   - 宿主读取 `readRiskRecord` 成立后，检查器（仅完整模式）与页签追溯通过共享 `useRiskTraceChain` 发起唯一一次 `readTraceChainLinks` 有界读尽；检查器失败或无权仅作用于检查器区域，不清空宿主正文；用户展开第 5 段冻结配置时才按需发起 `readAssessmentRecord`，失败独立收口。
3. **F4 审计筛选与固定读时点续页顺序**：
   - 更改 `sourceType`/`resultCode`/`asOfRecordedAt` 同步写回 URL 查询参数 → 递增请求代际、中止在途续页、清空已追加页并重读首屏；点击「加载更早一页」携带首屏固定 `asOfRecordedAt` 与 `nextCursor` 追加至末尾，迟到响应按 `loadSequence` 丢弃。
4. **S8 报告预览、生成与下载顺序**：
   - URL 三键校验失败立即整页拒绝（零读请求、零回落）；合法来源 + 策略下「预览」调用 `readReportPreview` 解码全量三类条目，切换来源/策略/工程时递增值 `previewSequence`/`downloadSequence`/`generateSequence` 并中止在途请求；「生成报告」经统一确认冻结 `queryId` 调用 `projection.export`；「下载」调用 `downloadReportArtifact` 获取真实 JSON 并确保双侧 `URL.revokeObjectURL`。
5. **S9 任务筛选与三视图共享顺序**：
   - 切换 `status` 筛选经 `AgentTaskProvider.setFilters` 清空 `listCursor` 重读第一页；点击左侧任务调用 `openTask` 递增代际中止旧任务段读并同步更新停靠/工作台/详情；切工程、注销、标签页隐藏或任务终态自动清理 5s 定时器与在途请求。

## 5. Schema、状态与持久化落实

- **不涉及**数据库表、持久化迁移、`packages/contracts` 或 `packages/core` 任何后端 Schema 修改。
- **前端解码与状态 SSOT**：
  - 报告预览条目严格由 `ProjectionResultItemV1Schema`（`packages/contracts/src/ports/index.ts:5370`）驱动解码，不自造平行类型镜像。
  - 追溯链 8 环节由 `apps/web/src/pages/traceChain.tsx` 唯一构造。
  - 治理审计组入口由 `apps/web/src/pages/governanceGroups.ts` 唯一声明。
  - 助手任务状态、筛选与四段分页由 `apps/web/src/agent/AgentTaskProvider.tsx` 唯一持有。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| `GV-A3` (`GV-A-S08`～`S12` + 第 6–8 段精确链接) | IP-02, IP-08 | `apps/web/test/trace-inspector.test.tsx` | 模拟 `RiskRecordDetailView` 与含第 5–8 段链边的 `TraceLinkItemView[]` | 8 环节固定顺序与名称、`data-region-kind="inspector"`、简洁模式隐藏、第 6–8 段已登记链接存在、未登记保持 `data-trace-absent="true"`、独立错误/拒权态 | `pnpm vitest run apps/web/test/trace-inspector.test.tsx` |
| `质量评估摘要页必须如实呈现七项指标与合成样本口径` | IP-04, IP-08 | `apps/web/test/quality.test.tsx` | 模拟 `QualityEvaluationSummaryV1[]`（含 `computed` 与 `not-computable`、`synthetic`） | `data-quality-page="1"`、精确 7 个 `data-quality-metric`、`data-quality-metric-value` 与 `reasonCode`、合成样本固定标记、空态/拒权/取消不入错 | `pnpm vitest run apps/web/test/quality.test.tsx` |
| `GV-A2` (`GV-A-S05`～`S07` + 治理分组不变量) | IP-03, IP-08 | `apps/web/test/governance-groups.test.ts` | 生产路由登记表与 `GOVERNANCE_GROUPS_V1` | `governance-audit` 精确仅含 `/review-audit/audit` 与 `/report/export`，与其余治理组互不交叉 | `pnpm vitest run apps/web/test/governance-groups.test.ts` |
| `Agent 三种视图必须共享同一任务及有界刷新` | IP-07, IP-08 | `apps/web/test/assistant-session.test.tsx` | 模拟 V2 预算、待确认提案、取消/续办命令与 `AgentTaskProvider` | `data-assistant-session="true"`、无假聊天消息、V2 原台账预算与耗尽可见、取消/提案确认计划冻结版本与幂等键、原位置返回与清空 | `pnpm vitest run apps/web/test/assistant-session.test.tsx` |
| `决定队列页`、`报告必须导出可审计的完整有界工件`、`UI-AO1` | IP-01, IP-05, IP-06, IP-08 | `apps/web/test/confirmation.test.ts`, `apps/web/test/ssr-shells.test.tsx`, `apps/web/test/view-mode.test.tsx`, `apps/web/test/business-routes.test.ts`（+ 预览解码单测） | 确认控制器、双视图壳层与三类 `ProjectionResultItemV1` 响应固件 | 统一确认与批量结果结构、17 页规范路由不变、`readReportPreview` 完整解码 `run-summary`/`report-fact`/`report-absence` 与 `ruleFacts` | `pnpm vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/business-routes.test.ts` |
| 全仓静态、类型、格式、构建与依赖边界 | IP-09 | 全仓 | 干净依赖树 | 0 TypeScript/ESLint/Prettier/DepCruise/Build 错误，构建产物无原型目录或演示逻辑引用 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check` |

## 7. 文件清单与升级条件

- **新增文件**：`apps/web/src/quality/QualityPage.css`（以及按 `IP-08` 需要的最小报告预览解码单测文件，如 `apps/web/test/report-preview.test.ts`）。
- **修改文件**：
  - F1：`apps/web/src/pages/ReviewQueueSection.tsx`、`apps/web/src/pages/ReviewQueueSection.css`、`apps/web/src/pages/ReviewDetailPage.tsx`、`apps/web/src/pages/ReviewDetailPage.css`、`apps/web/src/shell/ReviewOverlay.tsx`
  - F5：`apps/web/src/pages/traceChain.tsx`、`apps/web/src/pages/RiskTraceSection.tsx`、`apps/web/src/pages/RiskTraceSection.css`、`apps/web/src/pages/InspectorPanel.tsx`、`apps/web/src/pages/InspectorPanel.css`、`apps/web/src/pages/RiskDetailPage.tsx`、`apps/web/src/pages/RiskDetailPage.css`、`apps/web/src/pages/RiskRecordActivities.tsx`
  - F4：`apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/pages/GovernanceGroupNav.tsx`
  - F7：`apps/web/src/quality/QualityPage.tsx`、`apps/web/src/quality/operation.ts`
  - S8：`apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/pages/ReportExportPage.tsx`、`apps/web/src/pages/ReportExportPage.css`
  - S9：`apps/web/src/agent/AgentTaskProvider.tsx`、`apps/web/src/pages/AgentWorkbenchPage.tsx`、`apps/web/src/pages/AgentWorkbenchPage.css`、`apps/web/src/pages/AgentTaskDetailPage.tsx`、`apps/web/src/agent/AgentTaskContent.tsx`、`apps/web/src/agent/AssistantSession.tsx`、`apps/web/src/agent/agentShared.tsx`
  - 测试：`apps/web/test/trace-inspector.test.tsx`、`apps/web/test/quality.test.tsx`、`apps/web/test/assistant-session.test.tsx`
- **删除文件**：无。
- **受保护文件（本变更严禁修改）**：`packages/contracts/**`、`packages/core/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/pages/ops/**`（归属 `ui-02`）、`apps/web/src/theme/**` 与 `apps/web/src/shell/AppShell.*`（归属 `ui-01`）、`apps/web/src/shared/commandBatch.ts`（既有逐项隔离实现直接复用不改契约）、`apps/web/src/shared/confirmation.ts`、`apps/web/src/pages/governanceGroups.ts`。
- **升级条件**：施工中若发现需要新增服务端批量审批单接口、F5 冻结重放接口、F4 关键词检索/diff 字段、S8 Markdown 或质量报告导出策略、S9 空间/工序过滤或全工程 Token 汇总，或需要调整 `ui-01` 跨阶段公共契约 `D-01`～`D-12`、触碰 F8 系统管理规格/页面、引入新外部依赖，必须暂停实现并升级回规划修订，严禁在 apply 中私自补设计或塞入假交互。
