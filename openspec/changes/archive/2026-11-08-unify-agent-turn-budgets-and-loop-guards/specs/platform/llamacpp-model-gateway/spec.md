## MODIFIED Requirements

### Requirement: 结构化模型请求受本行动token额度约束

StructuredCompletionRequestV1 MUST 支持由可信宿主提供的单 loop 输入与生成额度。宿主依据任务累计加权余额、独立 harness 单 loop 生成保险丝和冻结部署的实际窗口/生成上限组织请求；三者分别记录，不把任务累计量当成端点上下文。网关 MUST 使用请求额度与部署上限的较小值，在推理前按已有保守上界或tokenize拒绝不足，并按同一额度校验真实usage。输出继续使用maxOutputTokens，涵盖端点协议能限制的全部生成 token；不允许调用方扩大部署或任务预算。

#### Scenario: 行动额度小于部署窗口

- **WHEN** 请求给出的输入或上下文额度小于部署上限
- **THEN** 本次请求按较小额度核验，超限不发起推理，不能借大部署窗口突破任务预算

#### Scenario: 服务返回超额usage

- **WHEN** 服务实际usage超过行动额度
- **THEN** 网关保留原响应、真实计数及结构化预算错误，不返回成功结果，供宿主失败记账

## ADDED Requirements

### Requirement: 模型端点计数与生成能力如实登记

部署 MUST 明确上下文窗口、单请求生成上限、计数方法、输出是否包含 reasoning token、生成限制的真实覆盖范围及取消/超时语义。usage MUST 区分实际报告与保守估计；已含在输出中的 reasoning 不得重复相加，隐藏思考文本不得保存。输入预检 MUST 包含实际协议封装与 Schema；任务层与端点层超限 MUST 具有可区分的错误原因。

#### Scenario: reasoning 为输出子集

- **WHEN** 端点报告输出 token 和其中的 reasoning 数量
- **THEN** 累计预算只对总输出加权一次，仅保留数字元数据

#### Scenario: usage 不可得

- **WHEN** 响应失败、取消或协议不提供可靠 usage
- **THEN** 记录可得计数和明确的保守结算依据，不把未知量记作零，也不把本地中断当成服务器确认停止
