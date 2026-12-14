## 1. 资料清洗授权

- [x] 1.1 IP-01 调整清单继承和受权范围，执行 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/tsc -b packages/adapters --pretty false` 和 `node_modules/.bin/vitest run packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts apps/worker/test/engineering-data/cleaning/composition.test.ts`。
- [x] 1.2 IP-02 执行 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/vitest run scripts/deployment/entrypoints.test.mjs -t '空白安装经真实管理 HTTP'`，核对原库重试任务是否读到所选资料。
