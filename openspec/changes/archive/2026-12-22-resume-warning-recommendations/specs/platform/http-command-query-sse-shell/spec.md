## ADDED Requirements

### Requirement: 处置任务生成建议命令

系统 MUST warning-response.generate-recommendation 在当前工程和单元授权内接收精确任务版本与可选现场引用，复用处置 Agent 和三项校验。

#### Scenario: 已有预警补齐依据

- **WHEN** 经办人选定已登记现场并发起生成
- **THEN** 同一请求继续原任务，不重评，不自动采纳，越权或错配不生成

#### Scenario: 独立续办后读取预警

- **WHEN** 用户读取一条预警
- **THEN** warning-read 仅在有权且存在与该预警版本匹配的正式建议时返回最新一条的 responseRecommendationRef
