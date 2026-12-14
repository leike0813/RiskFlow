## 1. 修复资料段选择

- [x] 1.1 IP-01 复现并修正空间与来源复验，运行 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/vitest run scripts/deployment/entrypoints.test.mjs -t '空白安装经真实管理 HTTP'` 和 `node_modules/.bin/vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts`。
- [x] 1.2 IP-02 处理资料段状态，运行 `node_modules/.bin/tsc -b apps/web` 并用 Chrome 对照两类资料。
