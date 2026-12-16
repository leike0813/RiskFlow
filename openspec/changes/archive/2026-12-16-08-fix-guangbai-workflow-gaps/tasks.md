## 1. 网页办理

- [x] 1.1 IP-01 工程导航、空间与绑定摘要，运行 pnpm exec vitest run apps/web/test/{engineering-bindings,scope-units}.test.tsx
- [x] 1.2 IP-02 区分解析、登记及清洗，运行 pnpm exec vitest run apps/web/test/{document-workspace,source-ingestion}.test.tsx
- [x] 1.3 IP-03 监测复用和混合整理，运行 pnpm exec vitest run apps/web/test/source-ingestion.test.tsx
- [x] 1.4 IP-04 核对编制与发布，运行 pnpm exec vitest run apps/web/test/{project-rule-compilation.test.tsx,governance-groups.test.ts}

## 2. 沿原业务命令完成办理

- [x] 2.1 IP-05 工程配置修订，运行 pnpm exec vitest run apps/api/test/http-shell.test.ts apps/web/test/governance-groups.test.ts
- [x] 2.2 IP-06 核查和续办，运行 pnpm exec vitest run apps/web/test/identification-scope.test.tsx apps/worker/test/risk-flow/runtime.test.ts packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts
- [x] 2.3 IP-07 外部事件和评估，运行 pnpm exec vitest run apps/web/test/assessment-scope.test.tsx apps/api/test/http-shell.test.ts
- [x] 2.4 IP-08 区分后续失败和既有回执，运行 pnpm exec vitest run apps/web/test/response* apps/api/test/http-shell.test.ts

## 3. 复验

- [x] 3.1 IP-09 对照完整台账与六项网页抽查，运行 pnpm typecheck、pnpm build、相关浏览器回归，记录实际覆盖及限制。
