## ADDED Requirements

### Requirement: CAL-MR01 校准成员变更关联工程规则修订

校准形成的新评分或配置成员 MUST 保留原审核及发布，并触发其所依赖工程规则的影响记录；工程规则修订确认前不得自动替换正式运行中的成员引用。校准建议本身不能改变规则、权重、矩阵或人工决定。

#### Scenario: CAL-MS01 校准发布成员后规则待修订
- **WHEN** 获批校准发布一个被工程规则引用的评分成员新版本
- **THEN** 旧运行保持原引用，受影响新准备明确待修订；用户确认新的工程规则版本后才使用新成员

#### Scenario: CAL-MS02 精确发布事件及原依据冻结
- **WHEN** C19 经原治理事务发布或回滚一个 structured-scoring-rule 发布
- **THEN** 同事务登记 knowledge.structured-scoring-rule-published.v1，payload固定 releaseRef、可选previousReleaseRef及definitionRef；按精确旧 knowledge-release 依赖形成 new-preparation/source-changed 影响，重复或晚到幂等，已确认新成员的新工程规则解决相应事项
- **AND** 新准备直接核对已登记生效发布，不等待Outbox消费；校准输入通过C25窄读保留同一 ProjectRuleExecutionBasisV1，不能改写旧运行或绕过工程规则确认
