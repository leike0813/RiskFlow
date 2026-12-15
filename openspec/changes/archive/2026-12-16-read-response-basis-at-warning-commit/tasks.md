## 1. 预警与处置依据

- [x] 1.1 IP-01 按已提交预警读取对应运行版本。运行 `node_modules/.bin/vitest run packages/adapters/test/workflow/postgres-workflow-adapter.test.ts`。
- [x] 1.2 IP-02 接通处置准备与校验。运行 `node_modules/.bin/vitest run packages/adapters/test/{risk-assessment/postgres-risk-assessment-engine,recommendation/postgres-recommendation-adapter}.test.ts` 和 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b packages/adapters`。
