## ADDED Requirements

### Requirement: 预警追溯与历史指标定位

预警检查器 MUST 读取本次评估关联的准确预警，历史指标 MUST 保留冻结事实。

#### Scenario: 同一评估出现多条预警

- **WHEN** 用户打开一条预警
- **THEN** 只显示与该预警版本匹配的已登记链边

#### Scenario: 历史指标未命名

- **WHEN** 评估项没有冻结名称
- **THEN** 按已登记的贡献维度和序号显示，不推断名称
