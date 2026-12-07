## 1. 校准补办接线

- [x] IP-01 在 C41、公开续办契约、C30 A4 游标和部署校准任务组合落实 D-01 至 D-04，并运行 `pnpm exec vitest run scripts/deployment/assessment-composition.test.mjs scripts/deployment/response-model-step.test.mjs apps/worker/test/assessment/runtime.test.ts`。

## 2. 广白 v3 实机复验

- [x] IP-02 构建并部署，沿原超限偏差和等待版本补办，通过 Chrome 查询待审建议及偏差，保留授权、任务、审计和审批前状态。
- [x] IP-03 验证 C26/C29 精确读和复核页正文，运行相关 PostgreSQL 测试与 `pnpm exec vitest run apps/web/test/ssr-shells.test.tsx`。
