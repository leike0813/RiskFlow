## MODIFIED Requirements

### Requirement: 人工复核运行时不得越界承担 Agent 或交付界面职责

系统 MUST 将语义决定限制在 C02 已登记的闭合人工决定类型中，并核验复核任务类型、精确目标与决定联合类型一致。当前闭合类型包括 `identification-group`、`knowledge-revision`、`rule-conflict`、`response-candidate`、`calibration-suggestion` 和 `assessment-scoring`；Schema、状态、版本、权限、并发和持久化校验留在确定性模块。C07 MUST NOT 实现通用 Agent 任务状态、模型调用、工具执行、HTTP 路由或 UI。

#### Scenario: 复核任务来源于 Agent 候选

- **WHEN** 上游把 Agent 或 LLM 产生的候选送入复核
- **THEN** C07 只接收候选、验证、证据和运行的版本化引用
- **AND** 不读取模型思维链、不重跑模型，也不执行候选建议

#### Scenario: 确定性校验失败

- **WHEN** 字段、引用、状态、权限或版本校验失败
- **THEN** 系统拒绝或保持任务等待人工/上游修正
- **AND** 不以人工决定、默认值、基线结果或 Agent 可用性静默跳过失败

#### Scenario: 评分复核保持原候选与裁决

- **WHEN** 授权人员对 `assessment-scoring` 任务接受候选、批准经评分所有者校验的修订候选或退回补资料
- **THEN** C07 只保存精确候选、修订、依据、操作者与决定引用
- **AND** 不直接改写评分正文、模型结果或确定性 P/C、矩阵和预警

## ADDED Requirements

### Requirement: 评分复核绑定精确候选及修订

系统 MUST 支持 assessment-scoring 复核类型，提供接受候选、批准有依据的修订候选和退回补资料决定。评分所有者负责创建并校验修订，C07 只保存精确目标、修订及决定引用；决定 MUST 遵守既有权限、版本、并发、审计和 Outbox 事务边界。

#### Scenario: 有依据的逐项修订一次接受
- **WHEN** 复核者修订同一候选中的部分指标并提交批准
- **THEN** 原始候选不变，决定指向已验证的新版本；过期或跨工程候选不能生效
