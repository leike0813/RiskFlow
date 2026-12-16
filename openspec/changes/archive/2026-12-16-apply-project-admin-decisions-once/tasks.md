## 1. 管理员直接办理

- [x] 1.1 IP-01 直接采纳与审批事务。运行 `node_modules/.bin/tsc -b packages/adapters` 与 `node_modules/.bin/vitest run packages/contracts/test/approval-contracts.test.ts packages/adapters/test/human-decision-feedback/postgres-human-decision-feedback-adapter.test.ts`。
- [x] 1.2 IP-02 采纳、关闭与校准。运行 `node_modules/.bin/tsc -p apps/web --noEmit`，独立生产构建运行 `node_modules/.bin/playwright test --project=chromium assessment-warning-response.spec.ts page-migration.spec.ts -g '采纳、执行与反馈|任务关闭|操作员在处置域|建议经决定队列采纳'`。运行 `node_modules/.bin/vitest run packages/adapters/test/calibration/postgres-calibration-adapter.test.ts`。
- [x] 1.3 IP-03 统一文档。运行 `openspec validate apply-project-admin-decisions-once --strict --no-interactive`，复核 07 与工具包。
