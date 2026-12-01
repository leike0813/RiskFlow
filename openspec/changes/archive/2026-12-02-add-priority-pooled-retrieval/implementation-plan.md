# Implementation Plan

## 1. 实施基线与权威来源

`72375f293bee54a059a2139cc71aa4d300ca01b9`，本 change 检索 delta、D-01～D-04、资料治理 D-05/D-12、工作流治理的检索 topK 契约。沿用现有依赖。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 唯一事实源 |
| --- | --- | --- | --- |
| IP-01 | `packages/core/src/retrieval/{schema,service}.ts`，`QdrantRetrievalProjection.queryHybrid` | 复用策略、双路过滤及 RRF 复验 | 原代际、快照与成员事实 |
| IP-02 | `scripts/deployment/composition/identification.mjs`，`RetrievalFrozenFactReaderV2`，`IdentificationContextService.queryInputReader` | 复用登记的工作项、采用、发布、可见成员及工件 | 作用域及来源审批 |
| IP-03 | `scripts/deployment/composition/quality-gate.mjs`，`measureV2` | 复用正式分池执行器与既有质量指标 | 固定基准与阈值 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 保持 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 分池、优先级与轨迹 | 适用版本与参考独立召回、总量同时覆盖规范和机理、解释缺项 | `packages/core/src/retrieval/{schema,service,ports}.ts` 与 `packages/contracts/src/ports/index.ts` | 扩展可选池别，复用每路原查询和 RRF，输出核心交替与池状态 | 历史全局查询及得分语义 |
| IP-02 | 正式接线与权限 | 解释缺项、当前授权与原范围共同约束、用新策略复测并保留历史 | `scripts/deployment/composition/identification.mjs`、`packages/adapters/src/materials/postgres-material-store.ts`、`packages/adapters/src/retrieval/postgres-retrieval-adapter.ts`、`packages/core/src/identification/context/service.ts`、`packages/adapters/src/identification/context/postgres-knowledge-retrieval-read.ts` | 采用时点读、精确发布、可见成员冻结、工作项输入和读回轨迹 | 事实与规则清单加载、事务和审核 |
| IP-03 | 同策略复测 | 用新策略复测并保留历史 | `scripts/deployment/composition/quality-gate.mjs`、相关部署与隔离验收证据 | 调用共享执行器，保持现有基准与门禁 | 模型、隔离、阈值 |

## 4. 调用与副作用顺序

I1 权限与精确知识 → 适用性与规则 → 采用和资料资格 → 冻结成员及分池依据。查询读取原工件和当前权限 → 单次向量 → 独立池查询与复验 → 核心优先 → 再验来源 → 原结果登记与审计。重试与并发沿现有身份和幂等写入。

## 5. Schema、状态与持久化落实

见 D-01～D-03。查询和结果仍为 V2 扩展，历史字段可选且保持原意。冻结的是精确引用及事实角色，投影不授予权限。启用仅发生在明确选用新策略的运行。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 适用版本与参考独立召回、总量同时覆盖规范和机理、解释缺项、当前授权与原范围共同约束 | IP-01/02 | `packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts`、`scripts/deployment/material-domain.test.mjs` | 旧版采用、新版与相似参考、正式机理、正式和历史路径 | 池隔离、角色、零命中、候选边界和授权 | `pnpm exec vitest run packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts scripts/deployment/material-domain.test.mjs` |
| 用新策略复测并保留历史 | IP-03 | `scripts/deployment/quality-gate.test.mjs`、隔离 B01 运维结果 | 原六题及相同模型 | 正式执行与测量共享，保留三路指标和门槛 | `pnpm exec vitest run scripts/deployment/quality-gate.test.mjs`，现有 `reproject-retrieval.mjs` 运维入口 |

## 7. 文件清单与升级条件

文件限于上表的生产接缝、测试、OpenSpec 工件及该 change 的验收记录。任何新增索引语料类、部署依赖、公开写接口或迁移先回到设计。

IP-02 的历史冻结接线涉及 `packages/core/src/identification/{graph,context}/ports.ts`、`apps/worker/src/identification/graph/graph.ts` 和 `scripts/deployment/composition/workflows.mjs`，传递原图策略引用并维持历史 topK 编码。C21 `packages/core/src/identification/context/schema.ts` 复用池别 schema，把来源角色随证据传递至候选和模型上下文。

## 8. 验收 Agent 授权与限定审计

核对上述行为、类型检查、隔离实测及当前运行冻结版本。仅对应版本质量门通过后，实验配置才具备部署资格。

## 9. 消费版交付

- IP-04 对应 D-05。在 C20 检索 Schema/执行器、C21 审阅 Schema/服务和已有默认提示中传递并消费池别、额度与证据用途。扩展现有检索及 C21 测试，覆盖满额核心、按需参考和审阅后生成输入。
- IP-05 对应 D-06。在部署数据集 Schema 与质量门复用正式查询和现有基础指标，扩展部署质量门回归与隔离取证。

## 10. 规范池基准修订

- IP-06 对应 D-07 与「规范专题与机理题按条款可回答性标注」。新增 `evidence/b01-answerability-dataset.json`。保留原 B01 分池数据集的机理、案例题，按 B01 已发布条款摘要调整 D-50 的四道规范专题题。复用 `DeploymentRetrievalDatasetV2Schema`、`reproject-retrieval.mjs`、`retrievalMemberText` 与 Qdrant BM25。证据记录原质量门、修订基准实测及获批条文对照。沿用原模型、阈值与池额度，无新增依赖或迁移。
