# 施工范围

基线 307cc4cc。D-01 至 D-04 复用现有动作。

验证文件补充。IP-01 在 packages/adapters/test/review-audit/postgres-approval-adapter.test.ts 核对同一目标直接决定、复用操作员提交和重放。IP-02 在 apps/web/test/browser/page-migration.spec.ts 分别使用操作员和项目管理员会话。IP-03 同步本地验收交接说明，保留原批计分。

IP-02 退回校准后，原建议的偏差版本仍为待复核，后继预留记录才证明退回已办完。packages/adapters/src/calibration/postgres-calibration-adapter.ts 按原建议精确版本读取这条已有关系，使用已有 returned 状态，避免再次要求办理。在 packages/adapters/test/calibration/postgres-calibration-adapter.test.ts 原退回用例中核对。批量校准与单项共用 sendApproval。

- IP-01 直接采纳、已有提交、权限不足与重放。packages/contracts/src/ports/index.ts 的采纳载荷，packages/core/src 下 human-decision-feedback/service.ts 和 review-audit/approval.ts，packages/adapters/src 下 review-audit/postgres-approval-adapter.ts 和 warning/postgres-warning-lifecycle-adapter.ts。用现有 C41 PostgreSQL 测试及独立浏览器核对。
- IP-02 建议和关闭入口、校准后续。apps/web/src/api/operations.ts 及 pages 下 ResponseRecommendationSection、ReviewQueueSection、WarningTaskPage、ReviewDetailPage、ResponseCalibrationSection。复用现有动作、监测选择、关闭表单及草案提交。apps/web/test/browser/assessment-warning-response.spec.ts 覆盖两种角色、直接关闭、校准到草案。
- IP-03 统一四个审批点语义。更新 AGENTS.md、docs/development/guangbai-recovery-plan.md，另在进行中的 07 验收规格与工具包修正 B6。验收工具包跟随 07 交付，不归档 07。
