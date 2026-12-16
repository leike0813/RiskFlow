# 操作员识别与审批接续验证

合成样本，待甲方复核。隔离库，助手代办。以下用例有重叠，不累加计数。

- IP-01、IP-02 执行 `node_modules/.bin/vitest run packages/contracts/test/approval-contracts.test.ts packages/core/test/identification/candidate-finalization.test.ts apps/worker/test/identification/graph/ packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts`，7 文件 216 项通过。运行 30f6f95b 送审后等待，操作员自批返回 404，管理员可作决定。
- IP-03 执行 `node_modules/.bin/vitest run packages/core/test/identification/{context,candidate-finalization}.test.ts packages/contracts/test/approval-contracts.test.ts`，3 文件 130 项通过。运行 d047e2c4 按同一决定由两名获权人员读取同一入库结果，486cd903 首组由管理员审批后自动入库。
- IP-04 运行 486cd903 第二组修订后旧键冲突。执行 `node_modules/.bin/vitest run apps/worker/test/identification/graph/runtime.test.ts -t '修正后新旧路线|保持分立后|待定组后续有决定'`，新旧路线均无决定的回归由失败转为等待，含分立、后续取得决定共 3 项通过。保留原失败运行。
- `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b apps/worker`、涉及文件的 Prettier 和 git diff --check 通过。该修复不对 07 整批作通过判定。
