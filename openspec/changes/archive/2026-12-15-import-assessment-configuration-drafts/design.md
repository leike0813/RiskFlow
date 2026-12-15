## Context

原内联入口只接收四类识别候选。评估配置已有严格单件文档、发布校验和完整集合消费校验。

## Goals / Non-Goals

从首版工程配置文件登记，用户可在网页对逐项列明的草稿确认发布。保留各项事务、失败和审计。评分规则另走评分包流程。

## Decisions

### D-01 IP-01 服务端

apps/api/src/http.ts、app.ts 与 scripts/deployment/start.mjs 将识别候选存储接缝共享给评估配置。复用 AssessmentConfigurationDocumentV1Schema 与证据契约，按真实来源解析空间权限，登记前校验工程归属。服务端固定配置用途和媒体，沿原知识提交与发布，禁止额外工件指令。扩展 apps/api/test/http-shell.test.ts。

### D-02 IP-02 网页批次

apps/web/src/api/operations.ts 负责有限 JSON 与工程、修订、配置组及类型核对和命令准备。pages/IndicatorConfigurationPage.tsx、pages/AssessmentConfigurationImport.tsx 与 pages/knowledgeShared.tsx 复用项目权限、统一确认和领域标题，按需查本工程未发布草稿。复用现有草稿详情和准确引用。apps/web/test/api-client-openapi.test.ts 与 docs/operations/deployment.md 覆盖边界及操作。

### D-03 IP-03 复用批量重试

从 apps/web/src/pages/ReviewQueueSection.tsx 提取本地批量提交到 apps/web/src/shared/commandBatch.ts，复用原 batch-result 和脱敏错误，按 commandId 保留已成功项，仅重发可重试项。沿 apps/web/test/confirmation.test.ts 复验，审批行为不变。

## Risks / Trade-offs

部分成功不回滚已登记事实。确认框明示逐件生效，草稿可读回，部分集合不作为完整配置。先更新 API 后更新 Web，回退保留历史。
