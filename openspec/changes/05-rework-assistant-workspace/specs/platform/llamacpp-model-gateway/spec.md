## ADDED Requirements

### Requirement: 推理名额由版本化闸门统一发放

业务 LLM 的 `completeStructured` 与 `streamConversation` MUST 在发起网络请求前取得推理名额、在终态后释放；`embed` MUST NOT 占用该名额。名额由跨进程版本化闸门统一发放，槽位数、租约时长与优先级 MUST 由版本化部署配置冻结。后台 Agent 任务 MUST 优先，助手对话 MUST 让路；闸门 MUST 记录占用者供对话显示，MUST NOT 承诺排队位次。网关 MUST NOT 因等待名额而改用其它部署、扩大预算或静默重试。

#### Scenario: 后台优先对话让路

- **WHEN** 后台 Agent 任务与助手对话同时请求名额且槽位已满
- **THEN** 后台任务取得名额，对话等待并可读到占用者
- **AND** 不承诺排队位次，也不因等待而改用其它部署

#### Scenario: 等待名额不改变调用语义

- **WHEN** 一次调用因等待名额而延迟
- **THEN** 该调用仍按原冻结部署、预算与幂等键执行
- **AND** 网关不静默重试、不扩大预算、不切换模型

#### Scenario: Embedding 不占名额

- **WHEN** 调用方提交 `embed` 请求
- **THEN** 该请求不取得也不消耗业务 LLM 的推理名额
- **AND** 仍按原授权、幂等与预算契约执行
