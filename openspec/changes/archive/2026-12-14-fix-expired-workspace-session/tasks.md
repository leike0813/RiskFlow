## 1. 工程登记失败恢复

- [x] 1.1 IP-01 区分登录失效及拒权，运行 vitest run packages/adapters/test/engineering-data/engineering-workspace.test.ts apps/api/test/http-shell.test.ts。
- [x] 1.2 IP-02 登录失效提示及共享失败态去除诊断字段，运行 vitest run apps/web/test。
- [x] 1.3 IP-03 运行 tsc -b、vite build apps/web 及 playwright test --project=chromium engineering-workspace.spec.ts 的工程上下文和空间业务修订场景。
