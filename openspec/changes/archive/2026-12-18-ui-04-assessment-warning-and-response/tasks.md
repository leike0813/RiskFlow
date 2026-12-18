# 执行任务

```mermaid
flowchart LR
  T11["1.1 域共享视觉与声明条 (IP-01)"] --> T21["2.1 S4 待评估与就地启动 (IP-02)"]
  T11 --> T22["2.2 S4 运行阶段轨与局部失败 (IP-03)"]
  T11 --> T23["2.3 F1 评分复核并排核对 (IP-04)"]
  T11 --> T24["2.4 S4 记录推导与动态矩阵 (IP-05)"]
  T11 --> T31["3.1 S5 预警中心与风险主线 (IP-06)"]
  T11 --> T32["3.2 S7 横向八环与校验卡片 (IP-07)"]
  T32 --> T33["3.3 S7 五类关系正文与护栏 (IP-08)"]
  T21 --> T41["4.1 回归验证与全仓检查 (IP-09)"]
  T22 --> T41
  T23 --> T41
  T24 --> T41
  T31 --> T41
  T33 --> T41
  T41 --> T42["4.2 完成 delivery.md"]
```

## 1. 域共享视觉原语与语义边界声明

- [x] 1.1 按 `IP-01` 在 `apps/web/src/pages/{assessment-response.css,AssessmentRecordPage.css,WarningCenterPage.css,WarningDetailPage.css}` 补齐原型第 6–7 站域级视觉原语类（复用 `ui-01` `D-01` 正序风险令牌与中性/警示/错误令牌），并在 `assessmentResponseShared.tsx` 新增 `SemanticNotice` 纯展示原语（共享原语由本任务定型，供后续并行组消费）；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx`。

## 2. S4 风险评估工作区与 F1 评分复核

- [x] 2.1 按 `IP-02` 重构 `PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、`ExternalEventImport.tsx`、`AssessmentSourceFields.tsx`（与 `2.2`、`2.3`、`2.4` 写入隔离，可并行；共享 `assessmentShared.tsx` 导出符号保持不变）：新增基于真实 `preparationMissingKinds` 的四格就绪度条、保持来源切换常驻、升级卡片式适用性/监测快照核对（禁自动预选默认快照），保持合法外部事件提交；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx`。
- [x] 2.2 按 `IP-03` 重构 `AssessmentRunPage.tsx` 与 `assessmentResponseShared.tsx` (`AssessmentRunResults`)（可与 `2.1`/`2.3`/`2.4` 并行）：升级为 `.rf-stage-grid` 真实 A0–A9 阶段交互轨（严格消费生产 `ASSESSMENT_STAGE_LABELS` 与 `value.stages`）及 A8 `.rf-partial-split` 局部失败双栏分层，保留精确单运行深链与待准备辅助输入例外；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx`。
- [x] 2.3 按 `IP-04` 重构 `AssessmentScoringReview.tsx`（挂载于 F1 `ReviewDetailPage.tsx:648`，可与 `2.1`/`2.2`/`2.4` 并行）：升级为 `.rf-review-split` 左冻结原候选表与右逐项改判表单并排对照视图，严禁前端自算 P/C 与风险等级或迁出 F1；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/confirmation.test.ts`。
- [x] 2.4 按 `IP-05` 重构 `AssessmentRecordsPage.tsx`、`AssessmentRecordPage.tsx`、`AssessmentMatrixPage.tsx`、`AssessmentMatrixSection.tsx` 与 `charts/RiskMatrixChart.tsx`（可与 `2.1`/`2.2`/`2.3` 并行）：升级顶部 `.rf-derive-hero` 推导卡、轴内相对比例贡献条、重评横向 `.rf-evo-rail` 演变对比条，并在配置驱动动态维度矩阵上实现同冻结版本当前已读页内纯视觉迁移连线；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx`。

## 3. S5 处置与预警及 S7 横向八环工作区

- [x] 3.1 按 `IP-06` 重构 `WarningCenterPage.tsx`、`WarningDetailPage.tsx`、`ResponseTasksPage.tsx`、`ResponseRiskMainlineSection.tsx`、`ResponseRecordEntryPage.tsx`（与 `2.x` 及 `3.2`/`3.3` 写入隔离，可并行；共享 `responseShared.tsx` 导出符号保持不变）：对齐真实 KPI 概览、`.rf-trigger-box` 实测/冻结阈值对照、无 `ackNote` 预警确认 + 语义声明条及风险主线双字段分列卡片；运行 `pnpm vitest run apps/web/test/response-mainline-paging.test.tsx apps/web/test/response-risk-mainline.test.ts`。
- [x] 3.2 按 `IP-07` 重构 `WarningTaskPage.tsx`：以顶部横向 `.rf-ring-rail` 八环交互导航轨替代纵向旧时间线，保留可缺席事实语义与 Ring ③ 真实 `route-decision`（不伪造 `changeRequests` 与关闭拦截），任务关闭附 `SemanticNotice`；升级 `EmptyTaskRelations` 为 `.rf-check3-grid` 三项校验卡片且 100% 兼容既有单测；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/response-risk-mainline.test.ts`。
- [x] 3.3 按 `IP-08` 重构 `ResponseRecommendationSection.tsx`、`ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx`：升级 Ring ② 建议卡与三项校验网格、Ring ④ 预测标量/不可用与因果声明（禁假曲线/重算）、Ring ⑤ 双来源执行与反馈表单、Ring ⑥/⑦ 反馈与偏差分离、Ring ⑧ 校准 `.rf-cal-card` 护栏 `.is-oob` 标红与 F1+草案两步闭环；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/response-risk-mainline.test.ts apps/web/test/confirmation.test.ts`。

## 4. 整合验证与交付记录

- [x] 4.1 按 `IP-09` 补充动态非 5×5 矩阵同版本迁移连线与三项校验卡片的稳定行为测试，核查剔除全部 17 项原型演示逻辑（`station6.js` 8 项 + `station7.js` 9 项）且无外部原型路径残留；运行 `pnpm vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/response-mainline-paging.test.tsx apps/web/test/response-risk-mainline.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts apps/web/test/view-mode.test.tsx apps/web/test/confirmation.test.ts && pnpm typecheck && pnpm lint && pnpm format:check && pnpm build && pnpm deps:check`（若宿主支持 Chromium/PostgreSQL 则补充运行 `pnpm test:browser`）。
- [x] 4.2 根据实际执行结果完成 `delivery.md`，核对本次完成判据、Requirement/Scenario/IP-ID 证据与桌面三窗口 100%/200% 缩放验证记录，再更新本项状态。

## 续做入口

- 下一步：待前置变更 `ui-01-design-shell-and-overview` 落地并获得本变更 apply 授权后，从任务 `1.1` 开始按 `openspec instructions apply --change ui-04-assessment-warning-and-response --json` 顺序实施。
- 关键入口：`openspec/changes/ui-04-assessment-warning-and-response/design.md`（`D-01`～`D-11`）、`openspec/changes/ui-04-assessment-warning-and-response/implementation-plan.md`（`IP-01`～`IP-09`）、`openspec/changes/ui-01-design-shell-and-overview/design.md`（跨阶段公共契约 `D-01`～`D-12`）。
