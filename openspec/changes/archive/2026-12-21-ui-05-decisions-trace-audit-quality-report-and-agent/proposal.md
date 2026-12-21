# 变更提议

## Why

当前 RiskFlow 生产 Web 的治理决策与收口工作台（F1 决定队列、F5 风险详情与全链路追溯、F4 审计与追溯、F7 质量评估摘要、S8 报告导出、S9 助手工作台）在信息密度、主从核对效率与结构化预览上落后于新版设计基准：决定队列与审计页缺少同屏主从核对与结果码筛选入口，全链路追溯第 6–8 段已登记下游缺少精确跳转且未关联评估冻结配置，质量评估页缺少统一口径横幅与样式承载，报告导出预览仅解码含工程规则依据的单一子集而未能分节呈现三类条目，助手工作台缺少主从双栏与既有状态筛选入口。本变更以已评审通过的 UI 重构原型第 8 站为视觉与交互蓝本，在严格复用既有服务端只读/命令契约及 `ui-01` 公共设计系统基座的前提下，重构上述 6 个收口页面并剔除全部原型演示假逻辑。

## What Changes

1. **F1 决定队列与决定详情重构（`/decisions`、`/decisions/:submissionId`）**：
   - 升级 `ReviewQueueSection.tsx` & `.css`、`ReviewDetailPage.tsx` & `.css` 与 `shell/ReviewOverlay.tsx`，对齐原型第 8 站顶部统计卡、审批点分组芯片、同审批点批量工具条（`.rf-batch-bar`）与主从决策布局（`.rf-dec-layout`）。
   - 严格沿用 `shared/commandBatch.ts` 的 `submitCommandBatch` 顺序发送独立 `sendApproval` 命令并逐项隔离成败（严禁合并为服务端单批量接口；`response-adoption` 与 `warning-ack` 排除批量）；队列条目摘要由目标引用确定性渲染；预警确认单列沿 `readWarningCatalog` + `warning-response.acknowledge`，不关闭处置任务；保留开放处置任务关闭门禁与全部范围只读开关。
2. **F5 风险详情与全链路追溯重构（`/trace/:recordId`）**：
   - 升级 `RiskDetailPage.tsx` & `.css`、`RiskTraceSection.tsx` & `.css`、`traceChain.tsx`、`pages/InspectorPanel.tsx` & `.css`、`RiskRecordActivities.tsx`，对齐原型第 8 站 1–8 段链边视觉（实线已证明 vs 虚线未成立）与同屏核对层级。
   - 补齐 `traceChain.tsx` 第 6–8 段（预警信息、处置建议、偏差记录／校准建议）已登记下游精确详情链接；在检查器内通过第 5 段 `refs.assessment` 引导或按需窄读关联评估记录的冻结配置，绝不伪造独立重放核对按钮；保持 `trace-inspector.test.tsx` 核心导出与 DOM 钩子兼容。
3. **F4 审计与追溯重构（`/review-audit/audit`）**：
   - 升级 `AuditLogPage.tsx`（沿用 `ReviewDetailPage.css` 并按需补充审计主从布局样式）与 `GovernanceGroupNav.tsx`，对齐原型固定读时点条（`.rf-audit-clock-bar`）、来源筛选 + **新增后端既有支持的 `resultCode` 筛选 UI** 与主从双栏核对面板（`.rf-audit-layout`）。
   - 右侧选中条目核对面板完整呈现三类时间（`occurredAt`/`recordedAt`/`persistedAt`）、全部精确引用、安全原因码与风险主体跳 F5 入口；保留 `governance-groups.test.ts` 契约，不伪造关键词全文检索或前后文本 diff。
4. **F7 质量评估摘要重构（`/assessment/quality`）**：
   - 升级 `quality/QualityPage.tsx` 与 `quality/operation.ts` 并新增 `quality/QualityPage.css`，对齐原型样本口径横幅（`.rf-sample-banner`）、基于当前选中 `QualityEvaluationSummaryV1.metrics` 派生的统计卡与 7 项指标明细表（已计算进度条 vs `not-computable` 斜纹进度条 + 折叠 `reasonCode`）及批次切换台账。
   - 严格保留 `data-quality-page`、`data-quality-summary`、`data-quality-metric`、`data-quality-metric-value`、`data-quality-sample-kind` 等全部 DOM 契约，确保 `quality.test.tsx` 兼容；不提供假的质量批次直导 S8 按钮。
5. **S8 报告导出重构（`/report/export`）**：
   - 在 `api/agentAuditOperations.ts` 补齐 `readReportPreview` 对 `preview.items` 全量三类条目（`run-summary`、`report-fact`、`report-absence`）的解码（保留既有 `ruleFacts` 兼容）。
   - 升级 `ReportExportPage.tsx` & `.css`，对齐原型双栏布局（`.rf-export-layout`）：左栏为只读来源信息与策略卡（`.rf-option-card`）+ 统一确认生成；右栏为结构化分节分页预览（`.rf-preview-paper`，支持按本页条目类型筛选「全部章节 / 运行摘要 / 业务记录 / 未完成事项」并保留服务端游标续页）与历史工件下载表；严禁伪造 `.md` 下载或全工程来源目录。
6. **S9 助手工作台与任务详情重构（`/agent`、`/agent/tasks/:taskId`）**：
   - 升级 `AgentWorkbenchPage.tsx` & `.css`、`AgentTaskDetailPage.tsx`、`agent/AgentTaskProvider.tsx`、`agent/AgentTaskContent.tsx`、`agent/AssistantSession.tsx`、`agent/agentShared.tsx`，对齐原型主从双栏布局（`.rf-agent-layout`）、左侧列表状态筛选（露出既有 `AgentTaskProvider.setFilters({ status })`）与行动时间轴视觉（`.rf-step-timeline`）。
   - V2 双控预算（`startedTurns`/`maxTurns` + `usedWeightedTokens`/`maxWeightedTokens` + `usageQuality`）严格按原台账分列呈现，不折算假百分比、不汇总全工程 Token、不按空间/工序伪筛选、不承诺未登记队位；保留 `assistant-session.test.tsx` 全部稳定契约。
7. **显式剔除原型第 8 站全部 13 项演示/假逻辑**：不引入 `station8.js` 中的客户端假写入、假审计、硬编码风险项、模拟游标、假 KPI、假 `.md` 导出、假重放按钮、假模型与预算百分比、广白静态 fixture 等任何演示代码。

## 完成判据

- 生产构建、类型检查、lint、格式检查、依赖边界检查及全部关联单元测试（含 `trace-inspector.test.tsx`、`quality.test.tsx`、`assistant-session.test.tsx`、`governance-groups.test.ts`、`confirmation.test.ts`、`ssr-shells.test.tsx` 等）全部通过，且生产包不引用原型目录或外部 CDN。
- F1 决定队列支持四类审批点分组筛选、主从查看与精确详情深链/覆盖层、同审批点多选顺序批量提交（排除 `response-adoption` 与 `warning-ack`）与部分失败隔离、预警单列确认不关闭处置任务、全部范围只读保护。
- F5 风险详情与全链路追溯在完整视图同屏呈现 1–8 段固定顺序链边，实线/虚线区分已证明与缺席，第 6–8 段已登记下游具备精确跳转链接，第 5 段可引导或窄读关联评估冻结配置且不存在假重放按钮；简洁视图不呈现同屏检查器。
- F4 审计与追溯支持来源分类、`resultCode` 与记录时间上界真实筛选及固定读时点游标续页，右侧选中条目核对面板完整呈现三类时间、精确引用、安全原因码与风险主体跳 F5 入口，无假关键词检索或假前后 diff。
- F7 质量评估摘要如实呈现合成样本/待甲方复核口径、当前批次派生统计与 7 项指标（含斜纹 `not-computable` 进度条与折叠 `reasonCode`），所有既有 `data-quality-*` DOM 契约保持完整，无假直导 S8 入口。
- S8 报告导出完整解码 `preview.items` 三类条目并分节预览，仅经统一确认生成并下载服务端真实 JSON 工件，非法来源三键整页拒绝且不回落，无假 `.md` 下载。
- S9 助手工作台以主从双栏与停靠/详情共享同一 `AgentTaskProvider` 任务与单在途刷新，支持真实状态筛选、V2 原台账预算与四段独立续页，无假范围筛选、无假全工程 Token 汇总、无未登记队位。

## Capabilities

### Modified Capabilities

- `web/agent-audit-and-operations-ui`: 修订归属 F1/F5/F4/S8/S9 的 6 项 Requirement（决定队列主从与批审边界、全链路检查器 6–8 段链接与评估冻结配置引导、审计与追溯 `resultCode` 筛选与右侧核对面板、报告导出三类条目分节预览与纯 JSON 工件约束、助手工作台主从双栏与状态筛选/V2 原台账呈现、辅助页面可读与合成样本口径一致），并新增 F7 质量评估摘要 Requirement（`质量评估摘要页必须如实呈现七项指标与合成样本口径`）；**严格不触碰归属 `ui-02` 的 F8 系统管理相关 Requirement**。

## 依赖与范围外

- **直接依赖**：`ui-01-design-shell-and-overview`（复用其定死的跨阶段公共契约 `D-01`～`D-12`，包括 `tokens.css` 语义与风险正序令牌、单一左侧分组导航壳层、升级后的共享基础组件与 `CommandConfirmationDialog` 居中确认视觉）。
- **集成承接关系**：在端到端集成验收时承接 `ui-02-auth-ops-engineering-and-knowledge`（F2 机理/工序跳转）、`ui-03-documents-monitoring-and-identification`（S3/S6 风险与识别运行深链）、`ui-04-assessment-warning-and-response`（S4/S5/S7 评估/预警/处置深链），本变更施工本身不修改 `ui-02`～`ui-04` 所属业务页面。
- **新增外部依赖**：无（全部复用现有 React、React Router、原生 SVG/CSS 与既有契约包）。
- **服务端能力缺口与明确范围外清单**（严禁以占位或伪造交互掩盖）：
  1. **F1 服务端批量审批单接口与列表内联决定/证据正文**（证据：`packages/core/src/review-audit/ui-read.ts:146-148` 明确不加新 bulk API；`packages/contracts/src/ports/index.ts:6802-6812` 的 `DecisionQueueItemV1Schema` 不返回决定/理由/证据正文）：批量审批继续通过 `commandBatch.ts` 顺序发送独立 `sendApproval` 命令，条目摘要从目标引用确定性渲染，详细依据经精确单条窄读 `readApprovalSubmission` / `readApprovalDetail` 获取。
  2. **F5 独立「执行冻结重放核对」HTTP 端口**（证据：全仓 `packages/contracts`、`packages/core`、`apps/api` 无冻结重放核对接口）：仅经第 5 段 `refs.assessment` 引导进入 S4 评估详情或按需窄读已登记评估记录的冻结配置元数据，不伪造「重新执行冻结重放核对 → 零偏差」按钮。
  3. **F4 审计关键词全文检索、变更前后文本 diff 与操作人中文姓名**（证据：`packages/core/src/review-audit/ui-read.ts:54-71, 98-105` 的 `activitiesPayload` 为 `strictObject` 且无 `keyword` 字段，`ReviewActivityEntryV1Schema` 无 `beforeSummary`/`afterSummary`/`actorName`）：仅提供后端真实支持的 `sourceType`/`resultCode`/`asOfRecordedAt`/`subjectRef` 筛选与安全字段核对。
  4. **F7 质量评估批次直接导出至 S8 报告与硬编码基准/探针统计**（证据：`packages/core/src/workflow/report.ts:35` 限定 `REPORT_EXPORT_QUERY_TYPES_V1 = ["risk-overview"]`；`QualityEvaluationSummaryV1` 无 `108 例` / `8/8 版本` 独立字段）：不提供质量批次直导 S8 按钮，统计卡严格由当前选中 `QualityEvaluationSummaryV1.metrics` 派生。
  5. **S8 Markdown（`.md`）格式导出与全工程可选来源快照目录**（证据：`packages/core/src/workflow/report.ts:49, 104` 限定 `format: z.literal("json")`；`PROJECTION_REPORT_READ_BRANCH` 仅提供 `policies`/`history`/`preview`/`artifact` 而无全工程来源快照列表）：仅导出服务端真实 JSON 工件，来源继续经总览运行深链或历史报告来源引用锚定。
  6. **S9 按空间/工序范围筛选任务列表与全工程累计 Token 汇总**（证据：`packages/core/src/agent-runtime/ui-read.ts:239-245` 的 `listPayload` 为 `strictObject`，仅接受 `taskType`/`status`/`parentRunRef`/`cursor`/`pageSize`；无全工程 Token 汇总端点）：工作台只提供 `status` 筛选（与可选 `taskType`），不伪造范围过滤、不伪造全工程 Token 汇总或配额百分比。
  7. **F8 系统管理整组页面与规格修订**：归属 `ui-02-auth-ops-engineering-and-knowledge`，本变更严禁触碰。
  8. **原型 `station8.js` 全部 13 项演示/假逻辑**：详见 `investigation.md` 逐项剔除清单，本变更明确不交付。

## RI / RA 追踪

本变更仅重构 F1/F5/F4/F7/S8/S9 的 Web 界面展示、既有只读投影解码与交互组织，不修改识别步骤（RI-S1–RI-S6）与评估步骤（RA-S1–RA-S7）的领域计算、评分规则、矩阵定级、校验策略与持久化事务；继续严格遵循 RI-S6（标准化风险记录与追溯锚点）与 RA-S5–RA-S7（评估冻结配置追溯、审批决定审计与完整有界报告导出）。

## 决策与授权依据

- **用户已批准范围**：用户已授权以 `C:\Users\leike\AppData\Roaming\Open Design\namespaces\release-stable-win\data\projects\99a1626e-6b13-4974-8628-f88d94edd7d6` 的新版 UI 重构原型（第 8 站）为蓝本，为目标仓库 `D:\Workspace\Code\JavaScript\RiskFlow` 中的 `ui-05-decisions-trace-audit-quality-report-and-agent` 编写并校验全部 6 类 `riskflow-dev` 规划工件，在工件中显式注明原型文件路径、行号与关键代码摘录以防漂移。
- **操作边界**：本阶段仅创建与校验规划工件，不创建 `delivery.md`，不修改任何生产源码，不新增依赖，不执行任何 Git 写操作；代码施工需在规划确认后按 apply 流程开展。
