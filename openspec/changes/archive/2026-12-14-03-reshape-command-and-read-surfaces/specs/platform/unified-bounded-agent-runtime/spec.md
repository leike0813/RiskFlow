## MODIFIED Requirements

### Requirement: AG-MR04 事实任务等待投影与用户补充沿原任务

C08 事实任务 MUST 提供可选 `domainReview` 安全投影，只暴露已生效修订或历史决定引用或 `input-required` 的原候选、校验、manifest、部分结果引用与已登记恢复凭据，不包含模型响应或内部推理。恢复 MUST 保留原 `resumeEvidenceRef` 分支并增加用户补充分支，该分支输入 Schema MUST 声明在 `contracts/ports`，只适用于真实 rule-fact-extraction 的 input-required 等待，并携带预期任务版本与当前等待登记的精确部分集合。服务端 MUST 把补充文本与实际任务、部分集合、操作者和时点写为诊断工件，再沿原恢复实现提交，在原事务中核对预期任务版本、当前等待与部分集合后原子登记凭据、pending、审计与排队回执。补充 MUST NOT 自行成为实测或新资料来源，MUST NOT 新建任务、扩大冻结来源或重置预算；失败时允许残留未被消费的预写工件。

#### Scenario: AG-MS09 领域复核投影只暴露安全引用

- **WHEN** 用户读取处于领域复核等待或 input-required 等待的事实任务详情
- **THEN** 返回已生效修订或历史决定引用或原候选、校验、manifest、部分结果与已登记恢复凭据的安全引用，权限动作取当前服务端可用性；不返回模型响应或内部推理，越权或引用错配被拒绝

#### Scenario: AG-MS10 用户补充输入在原任务原预算恢复

- **WHEN** 用户对真实 input-required 等待提交补充文本
- **THEN** 服务端核对预期任务版本、当前等待与精确部分集合后在原事务登记凭据、pending、审计与排队回执，任务沿原 transcript 与预算进入下一 turn；版本陈旧、等待不符或部分集合不符被拒绝，审计或回执失败整体回滚，补充文本不被登记为实测或新资料来源，不新建任务也不重置预算

#### Scenario: 识别待答项沿原事实任务提交结构化补充

- **WHEN** 识别运行中的事实抽取任务处于 input-required，操作员回答问题、附记录或表示暂不清楚
- **THEN** 服务端 MUST 复用原恢复事务和诊断工件路径，校验任务、工程、单元、预期版本及精确部分集合，附记录另验登记工件及证据的当前权限；暂不清楚不能冒充已取得事实，原文本补充仍可用，任一错配不得推进等待

### Requirement: AG-MR05 事实复核决定可显式续办原任务

原恢复命令 MUST 以 ruleFactReview 分支中的 expectedTaskVersion 和 revisionRef 核对已生效修订及原任务等待。服务端根据实际登记记录生成恢复凭据，核对工程、父运行、原候选、manifest 与校验，在原事务登记凭据、pending、审计和回执。既有历史决定只可沿其原等待恢复，不创建新复核任务。

```mermaid
stateDiagram-v2
  waiting --> waiting: 修订生效
  waiting --> pending: 以精确修订显式续办
  pending --> waiting: 仍缺项
  pending --> completed: 校验并接纳
```

#### Scenario: AG-MS11 批准或打回后按真实决定继续

- **WHEN** 有权用户显式续办已生效修订对应的事实任务或有历史批准、打回决定的原等待
- **THEN** 只推进原等待，采用修订不增加模型用量；仍然缺项时保留真实等待，历史打回沿原反馈与剩余额度继续，父运行另行接纳

#### Scenario: AG-MS12 未决定与错等待拒绝且事务失败不半恢复

- **WHEN** 修订未生效、无权、错引用、版本陈旧或审计与回执失败
- **THEN** 不登记 pending 或成功回执，不修改用量与执行引用；同键重投不恢复后继等待

### Requirement: 下游只通过稳定公共引用接入

C15、C17、C19、C21、C25、C27、C29 SHALL 通过 C02 `AgentTaskPortV1`、`AgentTaskRefV1` 和 `AgentTaskResultRefV1` 创建、恢复、取消、确认和消费任务，并为各自任务注册严格领域定义。下游 SHALL 不自行实现第二套模型循环、预算、工具授权、持久化或恢复协议。

任务结果 SHALL 只使用 C02 为对应任务类型允许的主输出引用族及可选校验引用。需要人工审阅的候选 SHALL 由下游领域模块按对应审批点创建 C07 审批提交，知识发布和规则事实修订由命令自带人工确认；C08 只提供候选、校验和审计证据引用，不自行发布知识、采纳措施或应用校准。

#### Scenario: 下游消费对应结果族

- **WHEN** 任一已登记任务类型完成
- **THEN** `data-cleaning` 返回内容工件引用，`knowledge-authoring` 返回内容工件或知识修订引用，`retrieval-review` 返回检索工件集引用，`response-recommendation` 返回建议候选或处置建议引用，`calibration-suggestion` 返回校准建议引用，`assessment-scoring` 返回评分候选内容工件引用
- **AND** 不返回其它任务类型的主输出族

#### Scenario: 候选需要人工审阅

- **WHEN** 知识、校准或评分候选满足 C07 人工审阅条件
- **THEN** 下游领域模块使用候选与校验引用创建 C07 审批提交；知识发布候选改由发布命令自带人工确认
- **AND** C08 任务完成不等于候选已发布、已接受或人工决定已作出
