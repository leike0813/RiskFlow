# 识别上下文与候选校验的事实消费补案

2026-11-13 用户批准本补案，细化 IP-10/IP-15 的 C21/C22 接线范围。它不改变 RA 方案 A。

## 问题与目标

C24 已能在原事务接纳事实集合，但 C21 的候选集、审阅结果和模型上下文仍只保留核查补充引用；C22 也没有消费事实求值结果。仅凭 I3 放行不能证明生成与校验使用了实际事实。工程安全条件违反应进入风险识别，候选合法性约束违反应沿原确定性校验终止。

## 具体契约

1. 在 `contracts/project-rules` 唯一声明 `RuleRuntimeConstraintResultV1Schema`，与现有 `evaluateRuleRuntimeConstraints` 返回形状一致：`scopeId`、`releaseRef`、`context`、`ruleRef`、`requirementIds`、`status`（pending/not-applicable/satisfied/violated）、`reasonCodes`、`blocksCandidate`。求值函数引用该类型，不增加第二套求值器。
2. 同模块声明 `RuleRuntimeExecutionV1Schema`：可选 `manifestRef`/`factSetRef`，以及 `requirements`、`facts`、`constraints`。输入与事实成员复用已有唯一 Schema；正文只包含当前工作项 subject/空间需要的项。两项引用须同时存在；有输入/事实时必须有引用；零输入规则可只保存空输入、空事实和确定性结果。
3. C21 的 `RetrievalReviewCandidateSetV2`、`ReviewedRetrievalSetV2` 增加可选 `ruleFactSetRef`，从 C24 已提交游标读取并贯穿原候选版本与审阅结果。审阅进行中不追随任务的新结果或运行的新事实引用。
4. `ModelContextPayloadV2` 增加可选 `ruleRuntime: RuleRuntimeExecutionV1`。历史 V1/V2 仍按原正文读取；新宿主创建 V2 上下文时始终形成该字段，未接事实且有依赖项时明确等待。上下文工件继承实际事实集合父引用。
5. C21 原 `shared` 组合接缝增加可选 `readRuleExecution`，输入为原快照/输入引用、已冻结事实集合引用、当前工作项节点/空间及授权。生产宿主复用事实宿主的读取与唯一求值器；只承认 C24 传入的已接纳引用。历史无事实字段不补造输入，当前权限和来源资格继续沿原读取门禁检查。
6. 专用模型投影在原规则正文之外附带 `ruleRuntime`，事实保留来源性质和真实证据。C22 原 `candidate.rule-consistency` 检查同时消费 `blocksCandidate`：安全条件 violated 且不阻候选时继续，candidate-validity violated 时沿既有 ruleConflict 终止。pending 由 C21 等待/未就绪收口，不调用模型。

## 文件与验收

修改范围为 IP-15/IP-10 已列的 `contracts/project-rules`、core project-rules runtime-facts、identification context 的 schema/ports/service、candidate-finalization service、Worker candidate-finalization runtime、deployment composition 的 project-rules/identification，以及对应现有契约、核心、Worker、部署测试。design、implementation-plan 和相关 delta specs 同步上述字段。

复用现有测试验证事实引用贯穿、部分事实只阻依赖项、工作项投影有界、模型实际收到事实、工程风险条件违反仍可生成、候选合法性违反沿原校验拒绝、旧正文读取和撤销来源拒绝。无新依赖、数据库表、迁移、模型、预算或审批；组件证据不替代真实 LLM 与实机验收。
