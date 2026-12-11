## ADDED Requirements

### Requirement: Agent 任务类型封闭枚举扩到十三类

已登记任务类型 MUST 为封闭枚举，且恰为以下十三类：`data-cleaning`、`knowledge-authoring`、`retrieval-review`、`response-recommendation`、`calibration-suggestion`、`assessment-scoring`、`source-ingestion`、`project-rule-compilation`、`rule-fact-extraction`、`unit-establishment-assist`、`process-binding-candidate`、`segment-binding-candidate`、`series-binding-candidate`。新增四类 MUST 与既有任务类型使用同一状态机、硬预算、持久化和审计，MUST NOT 另建第二套运行时或放宽既有预算口径。

#### Scenario: 十三类被接受且枚举外类型被拒绝

- **WHEN** 调用方创建上述十三类之一的任务或提交枚举外类型
- **THEN** 十三类被接受，枚举外类型在模型与工具调用前被拒绝

#### Scenario: 新增任务类型复用同一运行时

- **WHEN** 新增四类任务在硬预算与持久化下运行
- **THEN** 它们与既有任务类型共享同一状态机、预算台账与审计，不另建并行运行时

### Requirement: 新增四类任务必须各自登记工具白名单、增量契约与结果族

`unit-establishment-assist`、`process-binding-candidate`、`segment-binding-candidate`、`series-binding-candidate` MUST 各自登记独立的领域工具白名单、类型化增量 Schema 与结果引用族，MUST NOT 复用 `data-cleaning` 的增量契约或结果族。这四类任务的完成 MUST 只产生候选，MUST NOT 直接成立工程侧工序、三类绑定或范围归属事实；工序绑定候选的自动采纳 MUST 只在系统级授予者显式配置的置信度门槛之上发生，该门槛 MUST 默认关闭。绑定候选 MUST NOT 以名称相似度作为关联依据，置信度 MUST 来自 Agent 语义判断并附依据。`segment-binding-candidate` MUST 支持资料解析收口后顺手补绑与存量资料补绑两种触发时机，两者 MUST 共用同一套候选、草稿与采纳机制。

#### Scenario: 四类任务各自登记白名单与结果族

- **WHEN** 四类任务被登记
- **THEN** 每类各有自己的领域工具白名单、类型化增量 Schema 与结果引用族

#### Scenario: 任务完成只产生候选

- **WHEN** 绑定候选任务完成
- **THEN** 结果只含候选，不直接成立绑定或范围归属事实

#### Scenario: 段落绑定候选两种触发时机共用机制

- **WHEN** 资料解析收口或存量补绑工作流触发段落绑定候选
- **THEN** 两者产出同形态候选并走同一套草稿与采纳机制

## MODIFIED Requirements

### Requirement: 统一版本化 Agent 任务信封
系统 SHALL 以严格Zod DTO保存统一AgentTaskEnvelopeV1，固定任务、发起者、工程、父运行、输入、触发模式、模型、提示、工具、预算、增量Schema、校验策略、授权、幂等信息与创建时间，恢复不得替换引用。

系统 SHALL 接受embedded与interactive两类触发模式，以及按封闭枚举登记的任务类型。它们使用同一状态机、硬预算、持久化和审计；source-ingestion的完成结果为受权content-artifact引用，不自动成立资料或监测业务事实。

#### Scenario: 创建内嵌任务
- **WHEN** 已授权调用方以完整冻结输入和精确策略引用创建已登记任务之一
- **THEN** 系统通过C03事务原子创建唯一任务引用、初始预算台账、可领取记录及审计，相同幂等命令返回同一任务

#### Scenario: 创建交互任务
- **WHEN** 已授权用户创建interactive任务
- **THEN** 保存相同信封和约束，仅在生成写命令提案时进入用户确认状态

#### Scenario: 拒绝未知任务或策略版本
- **WHEN** 请求包含未知任务、模式、契约或策略引用
- **THEN** 在模型和工具调用前拒绝，不创建可运行任务或隐式选择替代策略

### Requirement: 必经 Agent 失败不得静默降级

已登记的内嵌 Agent 任务（含本 change 新增的单元建立辅助与三类绑定候选任务）一经按上游已发布准则启用，在预算耗尽、C05 不可用、工具失败、确定性拒绝或恢复失败时 SHALL 形成显式失败结果和可审计原因。系统 SHALL 不得跳过必经任务、把基线/缓存/未审核候选冒充正式结果、切换模型、扩大预算或自动解除人工确认。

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
