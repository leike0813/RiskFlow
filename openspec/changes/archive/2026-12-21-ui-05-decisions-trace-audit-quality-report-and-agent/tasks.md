# 执行任务

```mermaid
flowchart LR
  UI01["前置依赖: ui-01-design-shell-and-overview"] --> T11["1.1 F1 决定队列与详情 (IP-01)"]
  UI01 --> T12["1.2 F5 全链路追溯检查器 (IP-02)"]
  UI01 --> T13["1.3 F4 审计与追溯 (IP-03)"]
  UI01 --> T14["1.4 F7 质量评估摘要 (IP-04)"]
  UI01 --> T21["2.1 S8 预览三类条目解码 (IP-05)"]
  UI01 --> T23["2.3 S9 助手工作台主从重构 (IP-07)"]
  T21 --> T22["2.2 S8 报告导出页双栏重构 (IP-06)"]
  T11 --> T31["3.1 增量单测与全仓校验 (IP-08, IP-09)"]
  T12 --> T31
  T13 --> T31
  T14 --> T31
  T22 --> T31
  T23 --> T31
  T31 --> T32["3.2 完成 delivery.md"]
```

## 1. 决策、追溯、审计与质量收口页面（`F1` / `F5` / `F4` / `F7`）

> 并行说明：`1.1`、`1.2`、`1.3`、`1.4` 除 `1.1` 与 `1.3` 共用 `ReviewDetailPage.css`（由 `1.1` 负责公共 `.rv-*` 样式、`1.3` 仅追加 `.rf-audit-*` 审计布局类）外，写入范围互不重叠，可在 `ui-01` 完成后并行推进。

- [x] 1.1 按 `IP-01` 重构 F1 决定队列与详情（`ReviewQueueSection.*`、`ReviewDetailPage.*`、`shell/ReviewOverlay.tsx`）：对齐原型主从双栏、审批点分组芯片、同审批点批量条（复用 `commandBatch.ts` 顺序独立提交，排除 `response-adoption` 与 `warning-ack`）、单列预警确认（不关闭处置任务）及开放处置任务卡片，保留全部范围只读保护与既有导出；运行 `pnpm vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts`。
- [x] 1.2 按 `IP-02` 重构 F5 风险详情与全链路追溯（`traceChain.tsx`、`RiskTraceSection.*`、`pages/InspectorPanel.*`、`RiskDetailPage.*`、`RiskRecordActivities.tsx`）：补齐第 6–8 段已登记下游精确详情链接、实线/虚线节点视觉与第 5 段评估冻结配置按需只读引导（严禁假重放按钮），保持 `trace-inspector.test.tsx` 导出与 `data-region-kind="inspector"` 契约；运行 `pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/view-mode.test.tsx`。
- [x] 1.3 按 `IP-03` 重构 F4 审计与追溯（`AuditLogPage.tsx`、`ReviewDetailPage.css` 审计样式、`GovernanceGroupNav.tsx`）：新增固定读时点条、后端原生 `resultCode` 筛选芯片与右侧选中条目核对面板（三类时间、精确引用、安全原因码、风险主体跳 F5），严禁假关键词搜索或假前后 diff，保留 `governance-groups.test.ts` 契约；运行 `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/ssr-shells.test.tsx`。
- [x] 1.4 按 `IP-04` 重构 F7 质量评估摘要（`quality/QualityPage.tsx`、`quality/operation.ts`、新增 `quality/QualityPage.css`）：实现样本口径横幅、当前选中批次派生统计卡、7 项指标进度条（含斜纹 `not-computable` 与折叠 `reasonCode`）及多批次切换，严格保留全部 `data-quality-*` DOM 钩子与 `safeHttpErrorOf` 导出，无假直导 S8；运行 `pnpm vitest run apps/web/test/quality.test.tsx`。

## 2. 报告导出与助手工作台（`S8` / `S9`）

> 并行说明：`2.1` → `2.2`（S8 写入 `api/agentAuditOperations.ts` 与 `ReportExportPage.*`）与 `2.3`（S9 写入 `agent/*` 与 `AgentWorkbenchPage.*`/`AgentTaskDetailPage.tsx`）写入范围完全独立，可并行推进。

- [x] 2.1 按 `IP-05` 扩展 `apps/web/src/api/agentAuditOperations.ts` 的 `ReportPreviewView` 与 `readReportPreview`，经 `ProjectionResultItemV1Schema` 完整解码 `preview.items` 全部三类条目（`run-summary`/`report-fact`/`report-absence`）并保持 `itemCount` 与 `ruleFacts` 兼容；运行 `pnpm typecheck`。
- [x] 2.2 按 `IP-06` 重构 S8 报告导出页（`ReportExportPage.tsx` & `.css`）：落地双栏配置与结构化分节分页预览（支持本页三类条目分节切换与服务端游标续页），保留非法来源三键整页拒绝、统一确认与纯 JSON 真实下载（双侧 `URL.revokeObjectURL`），严禁假 `.md` 下载与伪造来源快照目录；运行 `pnpm vitest run apps/web/test/governance-groups.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx`。
- [x] 2.3 按 `IP-07` 重构 S9 助手工作台与任务详情（`AgentTaskProvider.tsx`、`AgentWorkbenchPage.*`、`AgentTaskDetailPage.tsx`、`AssistantSession.tsx`、`AgentTaskContent.tsx`、`agentShared.tsx`）：暴露只读 `filters`、落地主从双栏与真实 `status` 筛选芯片、行动时间轴视觉与 V2 原台账预算卡片，严禁假空间/工序过滤、假全工程 Token 汇总/百分比与未登记队位；运行 `pnpm vitest run apps/web/test/assistant-session.test.tsx apps/web/test/view-mode.test.tsx`。

## 3. 整合验证与交付记录

- [x] 3.1 按 `IP-08` 与 `IP-09` 补充增量稳定单测（F5 6–8 段链接、F7 口径与多批次、S8 三类预览条目解码、S9 状态筛选）并执行全套回归、静态检查、构建、依赖边界与无原型/假逻辑残留核验；运行 `pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/quality.test.tsx apps/web/test/assistant-session.test.tsx apps/web/test/governance-groups.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/business-routes.test.ts && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`（若宿主支持 Chromium/PostgreSQL 则同步运行真实浏览器验收）。
- [x] 3.2 根据实际执行结果完成 `delivery.md`，逐项核对 `proposal.md` 完成判据、Requirement/Scenario/IP-ID 证据与桌面三窗口 100%/200% 缩放验证记录，再更新本项状态。

## 续做入口

- 下一步：确认 `ui-01-design-shell-and-overview` 已落地且本规划获批后，按 `openspec instructions apply --change ui-05-decisions-trace-audit-quality-report-and-agent --json` 从任务 `1.1` 开始执行。
- 关键入口：`openspec/changes/ui-05-decisions-trace-audit-quality-report-and-agent/design.md`（`D-01`～`D-08`）、`openspec/changes/ui-05-decisions-trace-audit-quality-report-and-agent/implementation-plan.md`（`IP-01`～`IP-09`）、`openspec/changes/ui-01-design-shell-and-overview/design.md`（跨阶段公共契约 `D-01`～`D-12`）。
