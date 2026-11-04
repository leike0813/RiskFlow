## 1. 基础工程能力

- [x] 1.1 IP-01：完成无运行绑定的基础工作区装配及未配置处理失败；运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/engineering-data/engineering-workspace.test.ts scripts/deployment/api-ports.test.mjs`。

## 2. 首次使用交互

- [x] 2.1 IP-02：完成直接统一确认、成功关闭及工程 draft 跨账号刷新稳定；运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts` 及相关 confirmation 单测。
- [x] 2.2 IP-03：完成角色适用引导、主动登出回跳及安全状态呈现；运行 SSR/业务路由测试和 `read-only.spec.ts`、`view-mode.spec.ts` 浏览器测试。

## 3. 验证与交付

- [x] 3.1 IP-04：更新首次使用/运维文档，完成 `pnpm typecheck`、`pnpm build`、相关 lint/prettier 和 change strict 校验。
- [x] 3.2 IP-04：准备新轮独立数据库和工件根，正式初始化仅创建管理员，以只读基线确认 122 张相关表无工程或业务成果。

## 收尾次序

实现及检查完成后固定实现检查点，再完成 verify 与 verification、同步主规格、归档和最终提交。之后启动本任务已准备的独立新实例，建立新轮记录，在可见登录页停在步骤 0 待用户核验；不提前登录或创建业务对象。
