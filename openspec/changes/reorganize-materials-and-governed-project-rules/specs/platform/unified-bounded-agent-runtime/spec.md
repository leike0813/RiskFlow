## ADDED Requirements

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
