## MODIFIED Requirements

### Requirement: 统一版本化 Agent 任务信封

系统 SHALL 以严格 Zod DTO 保存统一的 `AgentTaskEnvelopeV1`。该信封 SHALL 复用 C02 `StartAgentTaskCommandV1`、`AgentTaskRefV1` 和策略引用，固定任务标识、发起者、工程、父运行、冻结输入、触发模式、模型部署、提示模板、工具策略、预算策略、增量 Schema、校验策略、授权范围、幂等信息和创建时间；后续恢复 SHALL 不得替换这些引用。

系统 SHALL 仅接受 `embedded` 与 `interactive` 两种触发模式，以及 `data-cleaning`、`knowledge-authoring`、`retrieval-review`、`response-recommendation`、`calibration-suggestion`、`assessment-scoring` 六类任务。内嵌与交互任务 SHALL 使用同一状态机、预算、持久化和审计规则。

#### Scenario: 创建内嵌任务

- **WHEN** 已授权调用方以完整冻结输入和精确策略引用创建六类任务之一
- **THEN** 系统通过 C03 事务原子创建唯一任务引用、初始预算台账、可领取执行记录和命令审计
- **AND** 重复的相同幂等命令返回同一 `AgentTaskRefV1`

#### Scenario: 创建交互任务

- **WHEN** 已授权用户创建 `interactive` 任务
- **THEN** 系统保存与内嵌任务相同的信封和约束
- **AND** 仅在生成写命令提案时进入用户确认状态

#### Scenario: 拒绝未知任务或策略版本

- **WHEN** 请求包含未知任务类型、触发模式、契约版本或未注册策略引用
- **THEN** 系统在模型或工具调用前返回结构化输入、策略或版本错误
- **AND** 不创建可运行任务或隐式选择近似策略

### Requirement: 必经 Agent 失败不得静默降级

已登记的六类内嵌 Agent 任务一经按上游已发布准则启用，在预算耗尽、C05 不可用、工具失败、确定性拒绝或恢复失败时 SHALL 形成显式失败结果和可审计原因。系统 SHALL 不得跳过必经任务、把基线/缓存/未审核候选冒充正式结果、切换模型、扩大预算或自动解除人工确认。

甲方已审核配置包原样导入 SHALL 不强制 Agent 重新解释。RI-S57 风险候选生成 SHALL 继续由 RI-S56 上下文约束的专用 LLM 节点执行并直接进入确定性校验，不得包装为同一 Agent 的形式化复审。P/C 计算、矩阵映射、阈值判定、Schema 校验、业务入库、版本发布与回滚 SHALL 独立于 Agent 可用性。

#### Scenario: 必经任务预算耗尽

- **WHEN** 任一已启用必经任务耗尽硬预算且未产生合格结果
- **THEN** 任务进入 `terminal-failure` 并返回结构化失败引用
- **AND** 下游流程暂停、失败或转人工复核，不得使用替代正式结果继续

#### Scenario: 已审核配置包原样导入

- **WHEN** 下游导入甲方已审核且版本有效的配置包而不需要语义编制
- **THEN** 领域模块按自身确定性导入流程处理
- **AND** C08 不创建形式化 Agent 任务作为前置条件

#### Scenario: 确定性评分不依赖 Agent

- **WHEN** assessmentGraph 执行客观指标取值、已接受评分聚合、P/C、风险矩阵或预警阈值判定
- **THEN** 确定性领域模块可在没有 Agent 运行时的情况下执行
- **AND** C08 不提供覆盖最终分值、等级或阈值结果的接口

### Requirement: 下游只通过稳定公共引用接入

C15、C17、C19、C21、C25、C27、C29 SHALL 通过 C02 `AgentTaskPortV1`、`AgentTaskRefV1` 和 `AgentTaskResultRefV1` 创建、恢复、取消、确认和消费任务，并为各自任务注册严格领域定义。下游 SHALL 不自行实现第二套模型循环、预算、工具授权、持久化或恢复协议。

任务结果 SHALL 只使用 C02 为对应任务类型允许的主输出引用族及可选校验引用。需要人工审阅的候选 SHALL 由下游领域模块创建 C07 审阅任务；C08 只提供候选、校验和审计证据引用，不自行发布知识、采纳措施或应用校准。

#### Scenario: 下游消费对应结果族

- **WHEN** 六类任务完成
- **THEN** `data-cleaning` 返回内容工件引用，`knowledge-authoring` 返回内容工件或知识修订引用，`retrieval-review` 返回检索工件集引用，`response-recommendation` 返回建议候选或处置建议引用，`calibration-suggestion` 返回校准建议引用，`assessment-scoring` 返回评分候选内容工件引用
- **AND** 不返回其它任务类型的主输出族

#### Scenario: 候选需要人工审阅

- **WHEN** 知识、校准或评分候选满足 C07 人工审阅条件
- **THEN** 下游领域模块使用候选与校验引用创建 C07 审阅任务
- **AND** C08 任务完成不等于候选已发布、已接受或人工决定已作出

## ADDED Requirements

### Requirement: 统一运行时登记指标评分任务

系统 MUST 将 assessment-scoring 登记为统一任务类型，复用 embedded/interactive、冻结信封、只读工具白名单、硬预算、候选校验、取消、租约恢复及审计；允许的任务集合包含该类型，结果使用内容工件引用，不要求第二个 Agent 复审同一输出。

#### Scenario: 评分任务实际执行
- **WHEN** 已授权评估以精确上下文和策略创建 assessment-scoring
- **THEN** 生产 Worker 通过已登记模型步骤执行并保存可观察任务终态及原始响应引用
