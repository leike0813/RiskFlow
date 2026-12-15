## 1. 运行使用依据

- [x] 1.1 IP-01 复测角色和部署动作。运行 node_modules/.bin/vitest run packages/core/test/access.test.ts apps/worker/test/identification-knowledge/composition.test.ts
- [x] 1.2 IP-02 验证已有组合和两类拒绝。运行 node_modules/.bin/vitest run packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts
- [x] 1.3 IP-03 运行 node_modules/.bin/vitest run scripts/deployment/risk-flow-composition.test.mjs，验证单元识别继承启动授权。
- [x] 1.4 IP-01/IP-02/IP-03 运行 node_modules/.bin/tsc -b --pretty false、openspec validate authorize-identification-basis-for-runs --strict，按首次失败的 Chrome 操作复查授权。
