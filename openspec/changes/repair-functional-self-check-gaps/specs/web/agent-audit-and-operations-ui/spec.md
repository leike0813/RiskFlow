## ADDED Requirements

### Requirement: 组件身份和状态一同行呈现

健康表 MUST 以实际组件标识对应业务名称，使管理员能识别各组件及观察状态。

#### Scenario: 读取多组件

- **WHEN** 返回 API、数据库、工件存储和模型网关
- **THEN** 每个状态及原因关联该组件名称
