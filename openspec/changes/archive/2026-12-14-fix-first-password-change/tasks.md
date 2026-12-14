## 1. 首次改密

- [x] 1.1 IP-01 实现并核对8～128 字符边界、确认输入和账号管理提示。运行 `node_modules/.bin/tsc -b` 和 `node_modules/.bin/vitest run packages/core/test/access.test.ts apps/web/test`。
- [x] 1.2 IP-02 验证错误反馈、提交和成功回跳。运行 `node_modules/.bin/vite build apps/web --emptyOutDir=false` 和 `node_modules/.bin/playwright test --project=chromium -g "受限会话恢复后先改密"`，在独立空库复测。
