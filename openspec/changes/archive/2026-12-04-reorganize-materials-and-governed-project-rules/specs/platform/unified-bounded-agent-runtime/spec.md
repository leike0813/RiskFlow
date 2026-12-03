## ADDED Requirements

### Requirement: AG-MR03 运行事实提取复用统一有界任务

运行事实提取 MUST 使用 C08 `rule-fact-extraction` 与独立版本化模型/提示/工具/预算引用，主结果族为 content-artifact；一次识别运行或一次冻结评估汇集所需输入，不逐规则/输入拆任务。最大 turn、累计加权 token、loop 保险丝、重复工具保护与历史上下文续接 MUST 沿统一机制执行。未配置时明确未就绪，不假回退或重置用量。

#### Scenario: AG-MS03 提取修正与复核不重置预算

- **WHEN** 提取候选打回修正、Worker 重启或等待人工补充后恢复
- **THEN** 沿原任务与冻结来源继续并累计用量，超限终止而不换模型或扩预算；只读工具不能写观测、规则或人工决定

#### Scenario: AG-MS06 领域复核在原任务终结前等待

- **WHEN** 接纳前校验要求事实候选进行语义复核
- **THEN** 原 C08 任务以真实 C07 rule-facts 引用进入 waiting-user-confirmation，不伪装命令提案或提前完成；批准后不调用模型、不增加 turn/token，打回后把真实反馈追加到原上下文并在原累计预算进入下一 turn，未决定仍等待

#### Scenario: AG-MS07 等待登记审计失败整体回滚

- **WHEN** 领域复核等待登记的状态、执行引用、审计或回执写入失败
- **THEN** 原租约事务整体回滚，不留半等待或成功回执、不释放有效租约且用量不重置；错误候选、校验、输入或父运行绑定在登记前拒绝

#### Scenario: AG-MS08 部分事实补充沿原任务排队

- **WHEN** 候选已通过校验或必要人工复核，但仍报告原范围内输入缺项
- **THEN** 保留真实部分事实引用并进入 input-required 领域等待，任务不提前完成；显式恢复在同一命令事务登记真实补充凭据并排队，成功响应返回原 agentTaskRef，原结果响应分支保持；审计失败整体回滚，恢复不重置上下文、turn 或累计用量，后继事实集合引用上一部分集合

### Requirement: AG-MR01 编制会话续接保留原任务资源机制

工程编制任务 MUST 经类型化只读工具消费冻结公共/工程来源，以会话草稿引用续接反馈，入口检查当前权限与冻结上界。原turn、累计加权token、单loop保险丝及工具循环保护不变，不自动新建任务重置失败消耗。

#### Scenario: AG-MS01 续接时来源撤权

- **WHEN** 用户发起新修订且必需来源撤权
- **THEN** 携带可用历史和反馈，撤权后的读取/提交拒绝；旧消耗和终态保留，不以模型记忆补正文

### Requirement: AG-MR02 工程编制使用独立入口与任务类型

工程编制 MUST 使用独立 workflow entryMode `project-rule-compilation` 与 C08 taskType，复用原 WorkflowPort、C30、LangGraph 和 C08，阶段为 prepare、authoring、finalize，主结果族为 `project-rule-draft`。同一有界任务 MUST 能提交 `upsert-scoring-rule`，其评分正文、条款、来源和候选工件绑定按工程规则契约处理；该操作不得另建审批或任务。预算沿用知识编制档位但使用独立版本 Ref；原 turn、累计加权 token、单 loop 保险丝及循环保护不变。

部署目录 MUST 允许可选 `project-rule-compilation` 策略，正文由 `core/project-rules/service.ts` 的唯一 Schema 严格校验；预算只引用同工程已批准成员，图版本取自该策略并由真实 checkpoint 核对 run/thread/graphVersion。

#### Scenario: AG-MS02 真实编制任务按三阶段运行

- **WHEN** 完整 `project-rule-compilation` 策略经父入口启动一次工程规则编制；策略由 `ProjectRuleCompilationPolicyV1Schema`（`schemaVersion: "1"`）校验，字段仅为 `policyRef`、`graphVersion`、`definitionRef`、`incrementSchemaRef`、`validationPolicyRef`、`catalogToolRef`、`sourceToolRef`、`budgetPolicyRef`
- **THEN** 同一已登记 workflow run 经 prepare、authoring、finalize 完成，绑定真实 session、草稿、清单和 agentTask；入口、图状态与 PostgreSQL checkpoint 使用该策略的实际 graphVersion、run 和 thread，其他入口仍使用父级 graphVersions，不伪造 run、不另建图版本事实源，也不替换 knowledge-authoring

#### Scenario: AG-MS03 独立预算版本不重置旧台账

- **WHEN** 新工程编制任务与既有知识编制任务并存
- **THEN** 前者使用独立 definition/prompt/tool/budgetPolicy Ref，数值与模型等正文由目录中唯一已批准 budgetPolicyRef 解析且不复制，沿用原档位；后者终态、消耗和版本引用保持不变

#### Scenario: AG-MS04 同一任务产出评分候选不重置预算

- **WHEN** 一次工程编制任务同时形成条款、工程规则和评分候选
- **THEN** `upsert-scoring-rule` 在该任务原 turn/累计加权 token/单 loop 与循环保护内完成，候选工件由服务端登记；不因评分候选创建后续审批任务或重置失败消耗

#### Scenario: AG-MS05 编制配置缺失或无效不假回退

- **WHEN** 部署没有编制策略，或策略缺项、预算未批准、预算引用错版本、模型能力不足、共享 Agent 定义不一致
- **THEN** 编制保持明确未就绪并拒绝启动，不注册空实现、不借用 knowledge-authoring 或其它入口的版本冒充；原件维护能力不受影响

### Requirement: AG-MR04 事实任务等待投影与用户补充沿原任务

C08 事实任务 MUST 提供可选 `domainReview` 安全投影，只暴露真实复核引用或 `input-required` 的原候选、校验、manifest、部分结果引用与已登记恢复凭据，不包含模型响应或内部推理。恢复 MUST 保留原 `resumeEvidenceRef` 分支并增加用户补充分支，该分支输入 Schema MUST 声明在 `contracts/ports`，只适用于真实 rule-fact-extraction 的 input-required 等待，并携带预期任务版本与当前等待登记的精确部分集合。服务端 MUST 把补充文本与实际任务、部分集合、操作者和时点写为诊断工件，再沿原恢复实现提交，在原事务中核对预期任务版本、当前等待与部分集合后原子登记凭据、pending、审计与排队回执。补充 MUST NOT 自行成为实测或新资料来源，MUST NOT 新建任务、扩大冻结来源或重置预算；失败时允许残留未被消费的预写工件。

#### Scenario: AG-MS09 领域复核投影只暴露安全引用

- **WHEN** 用户读取处于领域复核等待或 input-required 等待的事实任务详情
- **THEN** 返回真实复核引用或原候选、校验、manifest、部分结果与已登记恢复凭据的安全引用，权限动作取当前服务端可用性；不返回模型响应或内部推理，越权或引用错配被拒绝

#### Scenario: AG-MS10 用户补充输入在原任务原预算恢复

- **WHEN** 用户对真实 input-required 等待提交补充文本
- **THEN** 服务端核对预期任务版本、当前等待与精确部分集合后在原事务登记凭据、pending、审计与排队回执，任务沿原 transcript 与预算进入下一 turn；版本陈旧、等待不符或部分集合不符被拒绝，审计或回执失败整体回滚，补充文本不被登记为实测或新资料来源，不新建任务也不重置预算

### Requirement: AG-MR05 事实复核决定可显式续办原任务

原恢复命令 MUST 接受 contracts/ports 唯一声明的 ruleFactReview 分支，固定 expectedTaskVersion 与精确 rule-facts reviewTaskRef，resumeReason 仅为 user-confirmed。服务端 MUST 从当前用户可读的 C07 实际已决定记录生成恢复凭据，核对任务、工程、父运行、原候选、manifest 与校验；在原 C03 恢复事务比较精确等待及预期版本，原子登记凭据、pending、审计和回执。同键重投 MUST 沿原登记事实返回，不恢复后继等待；失败残留预写不可消费。客户端 MUST NOT 自报决定、授权或恢复工件。原凭据与缺项补充分支保持。

#### Scenario: AG-MS11 批准或打回后按真实决定继续

- **WHEN** 用户显式续办已决定的事实复核
- **THEN** 同一任务进入原恢复路径；批准不调用模型、不增加 turn/token，打回追加真实反馈后沿原 transcript 及剩余预算下一 turn，部分事实仍进入原 input-required 等待

#### Scenario: AG-MS12 未决定与错等待拒绝且事务失败不半恢复

- **WHEN** 原复核未决定、无权、错引用或预期版本陈旧，或恢复审计/回执失败
- **THEN** 不产生 pending 或成功回执，不修改原用量与执行引用；同键重投不会将已成立命令用于后继复核等待
