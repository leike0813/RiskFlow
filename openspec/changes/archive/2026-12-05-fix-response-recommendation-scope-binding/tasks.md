## 1. 区段绑定读取

- [x] 1.1 实现 D-01 和回归验证，执行 `pnpm exec vitest run scripts/deployment/response-model-step.test.mjs packages/adapters/test/deployment/policies-readers.test.ts`。
- [x] 1.2 编译部署读取适配器并严格校验 OpenSpec。
- [x] 1.3 实现 D-02 并执行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs -t '处置任务工件'`。

## 2. 广白 v3 实机复验

- [x] 2.1 通过实际宿主从原 N06 处置任务产生组合候选并记录预算与正式引用。
- [x] 2.2 提交三套精确现场工件校验，留存真实结果、拒绝与配置缺口。
