## Context

检索依据由服务端组合机理、规范与案例发布。现有首版导入只接收工序和机理。

## Goals / Non-Goals

复用原受权修订和发布。公共资料采用、派生依据及评分配置保持独立。

## Decisions

### D-01 IP-01 服务端

apps/api/src/http.ts 在内联传输联合中增加两个严格领域包，保留显式范围，避免开放含派生库的全部联合。apps/api/src/app.ts 从 entries 取证据，其余授权范围、工件存储、拒绝及审计复用原路径。apps/api/test/http-shell.test.ts 扩展受权转交及派生拒绝用例。

### D-02 IP-02 网页

apps/web/src/api/operations.ts 和 pages/knowledgeShared.tsx 复用目录类型判断、文件预览、统一确认和精确回执，避免复制上传组件。StandardLibraryPage.tsx 与 CaseLibraryPage.tsx 移除只读提示，检索文本按登记内容呈现。扩展 apps/web/test/api-client-openapi.test.ts，更新 docs/operations/deployment.md。

## Risks / Trade-offs

摘编可能被误读为正式条文。页面展示条款定位、工程检索文本与证据，工程发布不代表公共标准采用。

## Migration Plan

先部署 API 再更新 Web，回退按相反顺序，保留已登记修订。广白实际发布由本人在 07 验收。
