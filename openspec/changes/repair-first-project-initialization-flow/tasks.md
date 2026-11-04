## 1. 基础工程能力

- [ ] 1.1 IP-01：完成无运行绑定的基础工作区装配及未配置处理失败；运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/engineering-data/engineering-workspace.test.ts scripts/deployment/api-ports.test.mjs`。

## 2. 首次使用交互

- [ ] 2.1 IP-02：完成直接统一确认、成功关闭及工程 draft 跨账号刷新稳定；运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts` 及相关 confirmation 单测。
- [ ] 2.2 IP-03：完成角色适用引导、主动登出回跳及安全状态呈现；运行 SSR/业务路由测试和 `read-only.spec.ts`、`view-mode.spec.ts` 浏览器测试。

## 3. 验证与交付

- [ ] 3.1 IP-04：更新首次使用/运维文档，完成 `pnpm typecheck`、`pnpm build`、相关 lint/prettier 和 change strict 校验。
- [ ] 3.2 IP-04：固定实现检查点，完成 verify 与 verification、主规格同步、归档和最终提交；另建独立空白环境及新轮记录，可见登录页停在步骤 0 待用户核验。
