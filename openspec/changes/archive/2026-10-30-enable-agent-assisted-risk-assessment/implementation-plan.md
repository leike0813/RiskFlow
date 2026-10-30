# Implementation Plan

## 1. 实施基线与权威来源

Base commit: b2f58afdff196558edff20b898a04eeb3dbc93b9。以本 change specs/design 与当前磁盘代码为输入；保留开始时的全部未提交差异，不切分支、不提交、不接管已有 Orca 工作项。无新依赖。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | contracts records/ports/workflows，StructuredScoringRule、AgentTaskTypeV1、ReviewDecisionV1 | 扩展唯一 schema 与封闭联合 | 不另造指标、事件、矩阵或授权 Schema |
| IP-02 | scoring-rules/validation evaluateScoringRule、assessment-config 验证 | 保留客观边界与发布过程，添加 rubric | 不为同一阈值另写解释器 |
| IP-03 | C04、C08 AgentTaskDefinitionV1、C07 | 评分上下文/候选/接受集及窄业务端口 | 正文只留工件，不复制模型运行时 |
| IP-04 | 工程数据 context-source、cleaning store | 按评估准备读取正文及冻结补充证据 | 不跨层读取识别私有准备 |
| IP-05 | C25 evaluateDeterministicAssessment、PostgresRiskAssessmentEngine | 已接受单项分数、确定性聚合与原子提交 | 不改权重、矩阵、预警阈值 |
| IP-06 | assessment stageA3、composition、runtime、部署 ensureAgentTask | 启动/观察评分、复核等待、事件恢复 | 不维护第二套流程状态机 |
| IP-07 | 既有评估与复核/Agent UI、HTTP、导出 | 扩展精确引用读取与动作 | 不建第二工作台 |
| IP-08 | 现有 Vitest、Playwright、真实 C05 | 定向回归、模型验收、追溯与基准 | 不以 mock 冒充真实模型 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 1.1 | AS-R1/R3/R4，AS-S1/S2/S5/S7/S8 | packages/contracts/src/{records,ports,workflows}/index.ts；对应 contracts tests | rubric、评分来源、任务与复核类型、评分分支/结果、补充证据及可恢复引用 | 历史 XOR、既有枚举值 |
| IP-02 | 1.2 | AS-R1，AS-S1/S2 | packages/core/src/{scoring-rules,assessment-config}/*.ts；对应 tests | rubric 校验/保留、冲突与兼容处理、客观求值器复用 | 客观端点与聚合规则 |
| IP-03 | 2.1 | AS-R2/R3，AS-S3～S7 | 新增 packages/core/src/risk-assessment/scoring/{schema,service,index}.ts；engine/index.ts 导出；agent-runtime/schema.ts；review-audit/service.ts；adapters 的 agent-runtime、review-audit 与 risk-assessment/engine 模块 | 严格候选与校验、C08 任务定义、C04 读写、修订/接受、C07 证明 | C04/C07/C08 原子性、授权、预算 |
| IP-04 | 2.2 | AS-R2，AS-S3/S4/S6 | packages/adapters/src/engineering-data/{context-source,cleaning}；core 工程数据 schema/service；对应 tests | 精确来源、段与获权正文读取；补充资料冻结 | 当前权限与原始来源 |
| IP-05 | 3.1 | AS-R4，AS-S8/S9；engine delta | packages/core/src/risk-assessment/engine/{engine,schema,service}.ts；packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts；对应 tests | 客观值与已接受判断合并、来源输出、缺评分阻断、预测保留/不可计算 | 已发布版本及正式事务 |
| IP-06 | 3.2 | workflow/runtime deltas；AS-S4/S7/S8 | apps/worker/src/assessment/{graph,composition,runtime}.ts；scripts/deployment/{runtime,start}.mjs、composition/assessment.mjs；部署 policies/schema/composition 与相关 tests | 注册真实任务和模型步骤、冻结策略、A3 等待/恢复、取消和因果通知 | 唯一任务身份与硬预算 |
| IP-07 | 4.1 | UI/review delta；AS-S5/S6/S8/S10 | apps/api/src/{http,operations}.ts；apps/web/src/api；pages/{AssessmentStartSection,AssessmentRunPage,AssessmentRecordPage,ReviewDetailPage,ReviewQueueSection,identificationShared}.tsx；agent/agentShared.tsx；adapters 评估/复核/投影读取与导出；对应 tests | 依据选择、评分/估计/复核及修订、候选来源和报告 | 当前用户能力、分页 |
| IP-08 | 5.1 | AS-R5，AS-S1～S10 及所有 delta 场景 | 相关 core/adapters/worker/contracts/web tests；新增真实验收脚本/合成样本及 evidence；AGENTS.md、deployment/ACCEPTANCE.md、当前规划说明 | 合成样本、真实 MiniMax、浏览器、预算耗时及说明同步 | 不改历史证据，不伪称模型已调用 |

## 4. 调用与副作用顺序

当前授权 → 冻结输入/准则 → 获权正文与客观事实 → C04 上下文 → 幂等 C08 → C04 原始响应/候选/校验 → 自动接受或 C07 精确复核 → C04 已接受集 → 确定性聚合/矩阵/触发 → 原子 C25 正式记录/审计/Outbox。任何工件或事务失败不留下正式评估；重试复用精确引用和既有台账。

## 5. Schema、状态与持久化落实

按 D-01～D-08；新正文与接受集使用现有工件，评估/任务 JSON 引用和现有正式登记原子提交，无新增数据库列或破坏性迁移。仅语义判断的指标可无客观映射。人审修订的身份必须绑定原候选与上下文；C07 决定不能用于其它评分。候选缺项可保留缺证据但不得进入完整接受集。旧 checkpoint/工件按其版本消费，不重新开启终态。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| AS-R1，S1/S2 | IP-01/02/05 | contracts、scoring-rules、risk-assessment tests | 混合及非法 rubric | 唯一规则、边界、无伪造值 | pnpm exec vitest run packages/contracts/test packages/core/test/scoring-rules packages/core/test/risk-assessment |
| AS-R2/R3，S3～S7 | IP-03/04/06 | agent-runtime、review-audit、risk-assessment、worker assessment tests | 权限/失败/疑义/重启 | 原预算、正确等待与唯一结果 | pnpm exec vitest run packages/core/test/agent-runtime packages/core/test/review-audit packages/adapters/test/risk-assessment packages/adapters/test/review-audit apps/worker/test/assessment |
| AS-R4，S8/S9 | IP-05 | risk-assessment、response-lifecycle tests | 冻结判断及预测值替换 | P/C/矩阵可重放，无未决正式记录 | pnpm exec vitest run packages/core/test/risk-assessment packages/adapters/test/risk-assessment packages/adapters/test/response-lifecycle |
| AS-R5，S10，UI 场景 | IP-07/08 | assessment-warning-response、identification-review browser specs | 合成资料+真实 MiniMax | 真实调用、裁决、追溯、预算/耗时 | pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/identification-review.spec.ts |
| 所有公共契约 | IP-01～08 | TypeScript、build、OpenSpec | 当前工作树 | 无类型破坏及 strict change 通过 | pnpm typecheck；pnpm build；openspec validate enable-agent-assisted-risk-assessment --strict --no-interactive |

## 7. 文件清单与升级条件

新增/修改范围仅表中模块、其现有 exports/注册清单、直接调用方、夹具和相关测试，以及本 change 工件与当前有效说明。无删除文件。开始时既有 dirty paths 受保护，不覆盖其它功能改动。新增依赖、破坏历史记录、改变模型选择/预算原则或无法满足证据授权需升级；普通实现与回归缺陷在同一任务内修复，不通过缩减场景收口。

## 8. 验收 Agent 授权与限定审计

核验全部 IP-ID 与场景，允许范围内修复及必要回归；重点核对评分接受证明、跨工程引用、C07 并发、A3 恢复与正式入库门禁。实施未完成不提前写 verification；真实模型或可见业务证据缺失必须记为未完成，不归档为 PASS。
