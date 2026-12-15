## 1. 工程资料精确读取

- [x] 1.1 IP-01 合并所选工件空间，执行 `node_modules/.bin/tsc -b packages/adapters --pretty false`。
- [x] 1.2 IP-02 扩展工程资料范围测试，执行 `node_modules/.bin/vitest run packages/adapters/test/materials/postgres-material-store.test.ts` 并复查实机编制读取。
