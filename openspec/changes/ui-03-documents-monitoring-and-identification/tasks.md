# 执行任务

```mermaid
flowchart LR
  Pre["前置：ui-01-design-shell-and-overview 已落地"] --> G1["1. S2 资料与监测重构 (1.1-1.4)"]
  Pre --> G2["2. S3 风险识别重构 (2.1-2.3)"]
  Pre --> G3["3. S6 风险详情与追溯图谱重构 (3.1-3.2)"]
  G1 --> G4["4. 回归测试、整体验证与交付 (4.1-4.2)"]
  G2 --> G4
  G3 --> G4
```

*并行写入边界：任务组 1（仅写 S2 资料与监测页面及 `ScopeBindings.tsx`）、任务组 2（仅写 `StageBar.*` 与 S3 识别页面）、任务组 3（仅写 S6 风险详情/追溯/图谱页面与 `RiskDetailDrawer.tsx`/`EvidenceDrawer.tsx`）文件集合互不重叠，可并行实施；共享公共契约均由 `ui-01-design-shell-and-overview` 负责，任务组 4 承接跨模块整合与最终交付。*

## 1. S2 资料与监测一体化工作区重构

- [ ] 1.1 统一 `/projects/documents` 页内分区（资料/监测/接入/受权绑定）并复用 `ScopeBindings`（IP-01；写入范围：`DocumentListPage.tsx`、`projectNavigation.ts`、`ProjectNavigationGroups.tsx`、`ScopeBindings.tsx`）。验证命令：`pnpm vitest run apps/web/test/engineering-bindings.test.tsx apps/web/test/business-routes.test.ts`
- [ ] 1.2 重构工程资料双栏目录、顶部共同清洗多选条、只读 `missingMaterials` 工程缺项提示、原件/解析并排对照与接入任务视图（IP-02；写入范围：`DocumentWorkspace.*`、`DocumentLibraryPane.tsx`、`DocumentReaderPane.tsx`、`DocumentOriginalView.tsx`、`SourceDocumentContent.tsx`、`SourceProcessingActions.tsx`、`IngestionPage.tsx`）。验证命令：`pnpm vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx`
- [ ] 1.3 重构监测双口径切换栏、默认真实单序列趋势 + 批次/快照分区与可选用户手动并排对比两条真实序列（严禁 `dualPairId` 与 `S05` 初报切换）（IP-03；写入范围：`MonitoringDetailPage.*`）。验证命令：`pnpm vitest run apps/web/test/document-workspace.test.tsx`
- [ ] 1.4 升级 4 步资料整理与监测导入向导、工作表诊断卡片、同类测点顶部共享设置栏及右侧固定状态列宽表（严禁 `DBC-09` 必败演练）（IP-04；写入范围：`SourceIngestionReview.tsx`、`MonitoringImport.tsx`）。验证命令：`pnpm vitest run apps/web/test/source-ingestion.test.tsx`

## 2. S3 风险识别一体化工作区重构

- [ ] 2.1 重构 S3 唯一主标题页内分区、按单元预检卡片阵列（逐单元预检与独立/按序确认启动，剔除模拟受限勾选框）及范围化批次与风险清单（IP-05；写入范围：`IdentificationRunsPage.*`、`UnitIdentificationControls.tsx`、`ScopedIdentificationPage.tsx`、`identificationShared.tsx`）。验证命令：`pnpm vitest run apps/web/test/identification-scope.test.tsx apps/web/test/view-mode.test.tsx`
- [ ] 2.2 向后兼容升级 `StageBar.tsx` 为可点击 I0–I9 5×2 网格并在 `IdentificationRunPage.tsx` 接入真实字段检查器与真实 `waitingRef` 分支卡片（严禁假时间戳/备注与三原因演示切换器）（IP-06；写入范围：`StageBar.*`、`IdentificationRunPage.*`、`api/sse.ts`）。验证命令：`pnpm vitest run apps/web/test/identification-scope.test.tsx apps/web/test/sse.test.ts`
- [ ] 2.3 接入惰性 `readRetrievalResult` 融合排序三对比条（缺中文名如实回退）、升级核查与候选修正卡片并守住 `IdentificationCandidateRevisionFieldsV1Schema` 与 F1 审批交接边界（IP-07；写入范围：`IdentificationRunPage.tsx`、`RetrievalResultPage.*`、`ManualChecks.tsx`、`RuleFactsReview.tsx`、`IdentificationCandidateCorrection.tsx`）。验证命令：`pnpm vitest run apps/web/test/identification-scope.test.tsx`

## 3. S6 风险记录详情、八段追溯与关联图谱重构

- [ ] 3.1 重构 S6 识别结论头（严禁混入评估等级/P/C/处置正文与就地补证）、四格识别指标带、三段因果链与独立下游读区，并保持侧滑抽屉按关闭路径回焦（IP-08；写入范围：`RiskDetailPage.*`、`RiskRecordActivities.tsx`、`RiskDetailDrawer.tsx`）。验证命令：`pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/focus.test.ts`
- [ ] 3.2 重构固定八段追溯链为 4×2 卡片网格、升级可证明投影边关联图谱容器（不可证明时失败闭合，严禁 7 节点补图）并对齐 `EvidenceDrawer` 语义视觉（严禁段正文原文）（IP-09；写入范围：`RiskTraceSection.tsx`、`traceChain.tsx`、`AssociationGraphPage.tsx`、`GraphView.tsx`、`EvidenceDrawer.tsx`）。验证命令：`pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/ssr-shells.test.tsx`

## 4. 整合与交付

- [ ] 4.1 补充并执行 S2/S3/S6 稳定行为回归测试与全仓静态/构建/依赖边界检查，确认无原型目录引用及全部 10 项演示逻辑已剔除（IP-10）。验证命令：`pnpm vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx apps/web/test/source-ingestion.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/identification-scope.test.tsx apps/web/test/sse.test.ts apps/web/test/trace-inspector.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/focus.test.ts apps/web/test/business-routes.test.ts && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`
- [ ] 4.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

- **当前阶段**：全部 6 类规划工件已完成并通过 OpenSpec 严格校验，尚未进入代码施工（`delivery.md` 保持未创建）。
- **前置条件**：确认 `ui-01-design-shell-and-overview` 已实施落地，并获得用户 apply 授权后从任务 `1.1` / `2.1` / `3.1` 开始执行。
- **关键参考入口**：`openspec/changes/ui-03-documents-monitoring-and-identification/design.md`、`implementation-plan.md` 与 `tasks.md`。
