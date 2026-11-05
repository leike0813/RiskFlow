## 1. 处理接缝

- [x] 1.1 IP-01：增加text-plain契约、原文行解析和000062；运行 `pnpm exec vitest run packages/adapters/test/engineering-data/document-conversion.test.ts`。
- [x] 1.2 IP-02、IP-03：处理视图/命令、服务装配和独立事实读取；运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts`。

## 2. 可见操作与收口

- [x] 2.1 IP-04：统一确认解析、实际清洗准备及成功刷新；运行施工图指定的两项browser spec，独立输出目录。
- [ ] 2.2 IP-05：文档、类型/构建、相关lint/格式及change strict；固定产品提交后同实例迁移并从D01可见重验，记录真实结果后verify、同步归档提交。暂停于本子步骤，不代填用户核验。
