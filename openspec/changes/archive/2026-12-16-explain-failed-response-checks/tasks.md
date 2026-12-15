## 1. 处置任务的建议页

- [x] 1.1 IP-01 查询可见校验摘要。运行 `node_modules/.bin/vitest run packages/contracts/test/c34-assessment-response-read.test.ts packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts -t '冻结映射缺失|单类关系'` 和 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b packages/adapters`。
- [x] 1.2 IP-02 展示失败项和核对方向。运行 `node_modules/.bin/vitest run apps/web/test/assessment-scope.test.tsx` 和 `node_modules/.bin/tsc -p apps/web --noEmit --tsBuildInfoFile /tmp/gb07-response-checks.tsbuildinfo`。
