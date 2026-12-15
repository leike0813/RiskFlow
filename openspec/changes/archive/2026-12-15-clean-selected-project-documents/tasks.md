## 1. 联合清洗

- [x] 1.1 IP-01 整批授权、冻结和接续。运行 node_modules/.bin/vitest run packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts
- [x] 1.2 IP-02 已选资料确认与恢复。运行 node_modules/.bin/tsc -b --pretty false、node_modules/.bin/vite build apps/web 并检查真实浏览器。
- [x] 1.3 IP-01/IP-02 核验 openspec validate clean-selected-project-documents --strict 与 git diff --check。
