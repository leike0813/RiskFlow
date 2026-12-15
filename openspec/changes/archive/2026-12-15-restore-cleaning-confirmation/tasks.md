## 1. 恢复清洗准备确认

- [x] 1.1 IP-01 单份任务查询与接线。执行 `node_modules/.bin/vitest run packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts apps/web/test/document-workspace.test.tsx` 和 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/vitest run scripts/deployment/entrypoints.test.mjs -t '空白安装经真实管理 HTTP'`。
- [x] 1.2 IP-02 恢复原确认器。执行 `NODE_OPTIONS=--max-old-space-size=24576 node_modules/.bin/tsc -b apps/web --pretty false` 和 `node_modules/.bin/vite build apps/web`，原库 Chrome 打开确认框并核对无新增任务。
