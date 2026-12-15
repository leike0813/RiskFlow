## Context

基线 b1e91a92。页面 prepareRecommendationSubmission 传单元及候选，未另传访问范围。默认授权只列成员父区段，候选通过精确区段读取，结果误报不存在。

## Goals / Non-Goals

让已有子区段请求到达当前授权和三项校验。保留显式范围、业务版本、失败不可送审及越界隐藏。

## Decisions

在 apps/api/src/app.ts 的现有解析分支加入 warning-response.submit-recommendation。复用 readCurrentSpatialScopeRef 及 authorize，避免在 Web 或适配器各自转换。apps/api/test/http-shell.test.ts 复用已有当前修订场景。无需新增依赖、权限或迁移。

## Risks / Trade-offs

仅解析无显式范围的单元请求。范围失效沿原入口拒绝。通过原失败候选验证业务拒绝和零提交，合格候选沿既有 PostgreSQL 测试核对。
