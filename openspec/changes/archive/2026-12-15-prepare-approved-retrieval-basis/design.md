## Context

广白 07 的三库与工序均已发布，未产生检索依据事件。准备宿主没有识别图策略，完整宿主的工程知识检索质量样本要绑定依据版本。

## Goals / Non-Goals

先确定性生成检索依据，再由完整宿主消费事件。不生成新语义、不启动索引或识别、不提交客户端自制证据库。

## Decisions

### D-01 IP-01 复用原识别依据分支

packages/contracts/src/ports/index.ts 给 identification-basis 增加互斥的 prepareRetrievalFor 工程知识发布引用，使用命令签发时刻；原快照加业务时刻形式不变。packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts 经 readExact 取得该风险源清单的准备快照，核对当时生效版本，复用同一派生校验、发布、审计和事件，策略解析前仅返回 retrieval-evidence-base 的专属引用。避免伪造识别策略或将运行失败作为成功。对应 postgres-identification-knowledge-adapter.test.ts 验证错误选择、复用和事件唯一。

### D-02 IP-02 接通准备入口

scripts/deployment/composition/governance-preparation.mjs 只放行提前组合，普通识别和检索仍不可用。apps/api/src/app.ts 沿已有来源版本与空间授权入口处理准备载荷，不扩大调用人权限。apps/web/src/api/operations.ts 使用所选机理证据的去重来源，pages/knowledgeShared.tsx 在有效发布页沿统一确认入口执行，MechanismLibraryPage.tsx 以机理类型区分条目并保留后果。更新 docs/operations/deployment.md。既有 API、部署、Web 测试及 07 Chrome 验证真实接线。

## Risks / Trade-offs

准备成功仅表示组合已持久化。待完整 Worker 消费已有事件后，才能依据质量报告判定就绪。回退先撤 Web 再回退服务端，保留登记事实。
