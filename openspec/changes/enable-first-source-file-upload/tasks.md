## 1. 文件登记接缝

- [x] 1.1 IP-01、IP-02：实现共享契约及真实上传组合，完成同键、坏输入、陈旧与权限的真实 HTTP 行为覆盖；运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`。
- [x] 1.2 IP-03：接通 HTTP/OpenAPI 和两种部署宿主，原件可读；运行 `pnpm exec vitest run scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts`。

## 2. 用户入口与交付

- [ ] 2.1 IP-04：资料页可从空目录选择文件、统一确认、提交及刷新，取消零请求；运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts`。
- [x] 2.2 IP-05：同步文档，完成 `pnpm typecheck`、`pnpm build`、相关eslint/格式及change strict校验，保留当前验收环境与阻塞证据。

实现检查完成后固定实现提交，更新同一实例后通过可见UI直接从步骤4重验并记录，再完成verify、同步归档提交。前序账号、工程与空间不重建，当前资料仍须由用户流程实际上传，重验结果不提前填为通过。
