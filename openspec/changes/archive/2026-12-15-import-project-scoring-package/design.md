## Context

已存在严格 ScoringRuleConfigurationPackageV1Schema 和独立治理校验，首版输入只有评分配置包，不接受客户端拼装的工件引用。

## Goals / Non-Goals

保持原工件引用路径、比较基线和冲突确认契约。网页只接通无基线导入，不替用户确认冲突。

## Decisions

### IP-01 服务端

apps/api/src/http.ts 与 app.ts 复用 KnowledgeDraftPayloadSchema，按包结构区分评分，校验工程、无基线、待审核及声明来源与成员证据一致。scripts/deployment/start.mjs 提取现有内联写入，先登记评分配置包，后按真实引用组装并校验结构化候选。两件使用独立且可重试的命令身份，沿用 C19 校验及发布事务。扩展 apps/api/test/http-shell.test.ts。

### IP-02 网页

apps/web/src/api/operations.ts 按包中工程及成员检查文件，沿用 prepareKnowledgeDraft 与发布命令。pages/knowledgeShared.tsx 和 pages/RuleSetsPage.tsx 复用 DraftAction 与精确详情，去除过时只读声明。复用 apps/web/test/api-client-openapi.test.ts，更新 docs/operations/deployment.md。

## Risks / Trade-offs

领域拒绝可能留下有审计的原件，不表示已登记修订。需要生效的配置集。存在冲突时原发布校验照常阻断。
