## MODIFIED Requirements

### Requirement: 统一版本化 Agent 任务信封
系统 SHALL 以严格Zod DTO保存统一AgentTaskEnvelopeV1，固定任务、发起者、工程、父运行、输入、触发模式、模型、提示、工具、预算、增量Schema、校验策略、授权、幂等信息与创建时间，恢复不得替换引用。

系统 SHALL 接受embedded与interactive，以及data-cleaning、knowledge-authoring、retrieval-review、response-recommendation、calibration-suggestion、assessment-scoring、source-ingestion七类任务。它们使用同一状态机、硬预算、持久化和审计；source-ingestion的完成结果为受权content-artifact引用，不自动成立资料或监测业务事实。

#### Scenario: 创建内嵌任务
- **WHEN** 已授权调用方以完整冻结输入和精确策略引用创建已登记任务之一
- **THEN** 系统通过C03事务原子创建唯一任务引用、初始预算台账、可领取记录及审计，相同幂等命令返回同一任务

#### Scenario: 创建交互任务
- **WHEN** 已授权用户创建interactive任务
- **THEN** 保存相同信封和约束，仅在生成写命令提案时进入用户确认状态

#### Scenario: 拒绝未知任务或策略版本
- **WHEN** 请求包含未知任务、模式、契约或策略引用
- **THEN** 在模型和工具调用前拒绝，不创建可运行任务或隐式选择替代策略
