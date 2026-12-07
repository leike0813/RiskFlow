## 1. 修复与验证

- [x] IP-01。建议上下文返回业务区段与当前授权修订。
- [x] IP-02。采纳、等待绑定及决定读回按相应引用校验。运行 `pnpm exec vitest run packages/adapters/test/human-decision-feedback/postgres-human-decision-feedback-adapter.test.ts packages/adapters/test/response-lifecycle/postgres-response-lifecycle-adapter.test.ts`。
- [x] IP-03。运行 `pnpm exec tsc -b packages/adapters --pretty false` 与 OpenSpec 严格校验，重放广白 v3 局域网采纳。
