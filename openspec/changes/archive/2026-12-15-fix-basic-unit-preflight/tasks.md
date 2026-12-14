## 1. 基础实例预检

- [x] 1.1 IP-01 用 `NODE_OPTIONS=--max-old-space-size=16384 node_modules/.bin/vitest run scripts/deployment/entrypoints.test.mjs -t '空白安装经真实管理 HTTP'` 复现并验证权限、缺项与启动边界。
- [x] 1.2 IP-02 执行 `node_modules/.bin/vitest run apps/web/test/identification-scope.test.tsx` 和 `node_modules/.bin/tsc -b apps/web`，生产构建后在 Chrome 确认两个工序的只读结果。
