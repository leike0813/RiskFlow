# 后续修订发布基线补充（2026-11-10 已批准）

## 已核实的接线缺口

首次集中发布已经通过真实 PostgreSQL 回归。后续发布仍需要补齐一项公开输入契约：

- C16 `validateRevisionBase` 对已有定义要求精确 `baseReleaseRef`，并校验其所属定义及当前发布状态。
- 当前 `RuleCompilationManifestV1` 只有条款清单基线与冻结评分配置，没有工程规则及评分发布基线。`RuleCompilationRevisionV1.baseRevisionRef` 指向领域草稿，不能充当 C16 的正式发布引用。
- 当前集中发布调用尚未给 C16 传递正式发布基线，因此首次发布后的再次确认会被原有生命周期校验拒绝。临时选择确认时的最新发布或跳过基线校验，都会失去编制输入的稳定性。

## 已批准执行契约

1. 在唯一 `RuleCompilationManifestV1` 中增加可选 `publicationBase`，含可选 `projectRuleReleaseRef` 和 `scoringRuleReleaseRef`，均使用现有 `KnowledgeReleaseRefV1`。服务端在接受编制请求时解析、核对并冻结；客户端不能靠自报引用扩大范围。首次编制允许缺席，已有定义的修订必须固定对应基线。
2. 工程规则基线同时定位其精确正式文档及条款清单；草稿基线仍独立保存，用户后续意见不会丢失。评分基线由 C19 读取完整精确版本，用于既有正文、阈值与冲突校验。
3. 评分发布继续使用 C19 原本的版本整体语义。编制候选必须显式保留或修改基线中仍需生效的成员，不能因只编辑一条规则就静默丢掉其余成员。来源和范围变化必须保留可审阅差异；不能把其它任务的候选工件冒充本任务产物。已有正式评分引用可以直接保留；本批次新增评分正文继续走已批准候选路径。
4. 集中确认把冻结的 `projectRuleReleaseRef` 和 `scoringRuleReleaseRef` 分别作为 C16/C19 各自的 `baseReleaseRef`；与当前已登记发布不一致时返回陈旧/待修订结果。用户需明确发起新的修订请求重新冻结，不自动改写旧任务输入、不自动新建任务或重置预算。
5. 后续发布及连续两次正式修订仍分别由一次用户确认完成 C07/C19/C16 事务，不增加审批或改变评分算法。

## 文件与验证

仍在现有 IP-01/IP-07～IP-09/IP-12 范围内修改 `contracts/project-rules`、`core/project-rules`、C19/C16/工程规则 store、Worker 编制组合与现有测试；`apps/worker/src/risk-flow/composition.ts` 明确属于 IP-08/IP-12 允许集，负责把同一个 `projectRuleCompilation` `WorkflowPort` 传入父运行 runtime。不新增迁移或依赖；design、implementation-plan 与相应 delta specs 已同步，再实现公开字段。

验证重点：首次无基线发布；只改工程规则时不重发评分；修改一条评分后其余应保留成员不丢失；连续两次正式修订均沿各自一次确认；编制后另一发布先成立时拒绝陈旧确认；原任务输入与预算不变；C16/C19 任一步失败保留可审阅的回滚证据且无半发布。
