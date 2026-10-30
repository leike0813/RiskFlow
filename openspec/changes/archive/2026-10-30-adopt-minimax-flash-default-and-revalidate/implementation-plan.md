# Implementation Plan

基线：`b2f58afdff196558edff20b898a04eeb3dbc93b9`，保留本会话已有 UI/评估接线未提交改动。本 change 按用户接续授权扩展到本机 Ollama、受控检索恢复、清洗授权、识别语义与复核正文；公共接口字段增量见 D-08，无新依赖或迁移。

| IP-ID | 文件与动作                                                                 | 验证                                                                                                                                              |
| ----- | -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- |
| IP-01 | D-01 列出的项目规则、示例、手册和演示显示改为 Flash；三个 delta 同步主规格 | 配置 Schema、相关 Prettier、OpenSpec strict、模型名及历史边界人工核对                                                                             |
| IP-02 | 现有网络模型协议测试夹具使用 Flash，保持返回身份不符的拒绝边界             | `pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/deployment/config-operations.test.ts` |
| IP-03 | 新外部目录生成新模型/策略/部署版本，校验预算不变，原正式 API/Worker 切换   | 正式配置解析、版本映射断言、启动就绪与浏览器模型读取                                                                                              |
| IP-04 | 新真实三能力、受权风险候选对照、正式建议任务与新识别批次复验               | 实际响应模型、C04 引用、用量、终态、证据语义及可见截图；失败单独报告                                                                              |

接续授权：本机 Ollama 端点切换纳入 IP-02/IP-03。`packages/adapters/src/model/config.ts` 复用已有 origin 校验，`network-api-model-gateway.test.ts` 扩展既有探测用例覆盖配置端点和版本，并验证非法 origin 被拒绝。新外部部署保留同名模型、摘要、2560 维及预算，冻结实测服务版本；历史部署和任务不改写。

| IP-ID | 接续文件与动作                                                                                                                                                                                                                                                                         | 验证                                                                                                                     |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| IP-05 | `apps/worker/src/retrieval/projection-handler.ts` 增加显式策略重投影方法并复用原构建；新增 `scripts/deployment/reproject-retrieval.mjs`，读取原事件、核验当前授权、C03 事务与审计                                                                                                      | 扩展 projection-handler 和部署 CLI 测试：新策略、幂等、错工程/策略、质量失败保持原活动；真实本机 Embedding/Qdrant/质量门 |
| IP-06 | `packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts` 使用 C06 复验后按 payload 收窄的上下文写清单及启动任务；`scripts/deployment/start.mjs` 在显式 grant 已给出时不回填较宽历史资料；扩展清洗 store 与 `scripts/deployment/entrypoints.test.mjs` 既有测试 | 必需来源获权可读，额外来源不阻断，撤权或错工程失败；新任务真实复验                                                       |

主会话保留所有公共契约、安全、事务和最终验收决定。根据诊断结果选择 D-07 的单一来源传递接缝，实际文件和测试在修改前补齐；不以数据修补代替根因实现。

用户已批准的 r5 接续：新增共享上下文与阶段结果字段，复核读取扩展沿原接口，无新依赖或迁移。

IP-12 已获用户批准：先在 `apps/worker/test/risk-flow/runtime.test.ts` 复用真实 C03/C04/PostgreSQL checkpointer，最小复现识别重试后风险验收与父恢复交错；调查并在 `apps/worker/src/risk-flow/graph.ts`、`runtime.ts` 修复已定位的事务及恢复边界。按证据复用 `packages/adapters/src/workflow/postgres-workflow-adapter.ts`、`packages/adapters/src/postgres/checkpointer.ts` 现有接缝；若需改动，先补本施工图的精确动作。保留既有权限、版本、原预算和旧终态，无新依赖或迁移。验收为父子检查点与业务事实一致、风险与评估不重复、结构化错误分类保留，以及正式 API/Worker/可见 Chrome 的新批次评估终态。

IP-12 精确施工按 D-11：graph 的 advance 在事务闭包外保留冲突，仅转换版本冲突，节点对冲突直接退出；runtime 的 applyAcceptedRisk 在可重试失败时只登记原事件，runGraph 保留已知持久层错误分类；现有集成测试扩展交错事件和真实 C03 包装回归。不修改 adapter、checkpointer 或其公共契约。

IP-12 的 r7 实机定位补充：`assessmentStartCommandFor` 删除自制入口摘要，复用 `workflowEntryIdentityFor` 与评估运行时一致；扩展既有父恢复回归核对逐风险评估命令入口身份，不修改评估模块的校验。保留 r7 终态和一条正式风险，后续新批次验证。

IP-12 的 r8 交接补充：`scripts/deployment/composition/risk-flow.mjs` 在已解析父运行后复用 authorizationScope.run 进入父因果作用域，再调用 apply；扩展 `scripts/deployment/risk-flow-composition.test.mjs` 的真实调用边界替身以验证从识别子运行原因切换到父运行。`apps/worker/src/assessment/graph.ts` A0 冻结失败传递 frozen.error 而非包装对象，复用 assessment 现有测试验证上游分类。不新增公共契约或权限。

IP-12 的 r9 回环补充：`apps/worker/src/identification/graph/runtime.ts` 的 rebuildCommittedState 复用当前版本等待行证明 I9→I8 回环，精确匹配任务后重建等待；`apps/worker/test/identification/graph/runtime.test.ts` 复用 failCheckpointAfterCommit 注入真实业务等待领先，验证恢复零业务补写/零重复模型，以及等待证明缺失或错版拒绝。无新依赖、迁移或公共接口。

IP-12 的正文清单补充：`packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts` 复用已有 storageCommandId 的摘要作为物理 artifactId 后缀；`packages/adapters/src/workflow/postgres-workflow-adapter.ts` 采用同一写入身份规则；`apps/worker/src/risk-flow/graph.ts` 的 run-state 行 resultId 使用逻辑 ID。扩展两个适配器既有 PostgreSQL/C04 测试，先复现主键冲突，再验证并发独立清单、字节共享和精确重放，并运行 C24/C30/评估回归。无依赖、迁移或权限变化。

IP-12 的首次回执引用补充：`apps/worker/src/identification/graph/graph.ts` 的 commitStage 在 C03 replay 时有界读取本运行登记行，按原命令、结果类型与幂等键取实际 artifactRef，保持检查点只指向正式登记工件；内部 StageCommit 携带阶段用于错误分类。复用回滚、重放、I8 与检查点回环十一项回归，真实新批次核验最终引用。

IP-12 的 r10 历史复核补充：`apps/worker/src/risk-flow/graph.ts` 仅在识别子运行 waiting 时投影等待，完成后保留历史引用但进入评估聚合，动作身份绑定实际等待集合；在 `apps/worker/test/risk-flow/runtime.test.ts` 添加实际 completed 状态仍含历史复核的回归，核对父运行接续及唯一评估子运行。真实恢复原父运行并记录原预算失败的聚合终态，不复活子任务。

IP-04 的 r10 输入去重补充（D-12）：`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 在生成新评分摘要时，将字段来源定位去重为 fieldEvidence 表，逐字段用 evidenceIndices 保存原映射，其他事实完整保留。扩展既有 `prepare-scoring 上下文经真实候选成立评分并驱动正式评估` 测试验证逐字段还原与来源定位唯一性；用真实 r10 冻结输入隔离渲染复现 37110 字节超过 32768 token 保守上界，验证去重后在原预算内。无公共 Schema、权限、预算、迁移或依赖变化。保留旧失败，正式新评估运行验证模型身份、候选、裁决与终态。

IP-11 接续修复：`apps/worker/src/identification/graph/graph.ts` 对决定收集后出现的 review-decision-stale 按冻结重试策略有界重读；扩展既有 `runtime.test.ts` 与 `fixture.ts`，确定性复现读后新决定到达，验证合格记录及拒绝组独立收口，保持原预算、幂等及其它错误；新批次真实验证，保留 r5 原终态。

| IP-ID | 文件与动作                                                                                                                                                                                                                                                                                                                                         | 验证                                                             |
| ----- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| IP-07 | `packages/contracts/src/ports/index.ts` 导出机理语义字段供关系读与 `packages/core/src/identification/context/schema.ts` 复用；`service.ts` 投影语义并复用精确发布读与 retrievalMemberText；扩展 `packages/core/test/identification/context.test.ts`                                                                                                | 发布字段保真、选择成员正文、原权限和读取预算；旧正文仍可读       |
| IP-08 | `packages/contracts/src/workflows/index.ts` I5 增加 failure、成功引用可选；`apps/worker/src/identification/graph/graph.ts` 保存实际错误；`packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts` 与恢复调用方只收集成功；扩展现有图测试                                                                              | 两项失败原因耐久可读，成功引用真实，其他项继续，重放不增加副作用 |
| IP-09 | `packages/contracts/src/ports/index.ts` 扩展既有 run-read 的可选 reviewGroupRef/reviewCandidates；`packages/adapters/src/identification/read/postgres-risk-identification-read.ts` 校验运行分组、精确成员及当前权限；`apps/web/src/api/operations.ts` 和 `apps/web/src/pages/ReviewDetailPage.tsx` 展示六字段正文；扩展适配器、API 与 SSR 既有测试 | 精确版本、跨运行和撤权拒绝；正文解码及 SSR；可见浏览器核对       |
| IP-10 | 外部新部署/catalog 使用现有 V2 类型规则与新引用闭包；生产有界切换、新清洗和识别实跑                                                                                                                                                                                                                                                                | 数值预算不变、资料保真和正式终态，候选语义逐项核对及可见浏览器   |
