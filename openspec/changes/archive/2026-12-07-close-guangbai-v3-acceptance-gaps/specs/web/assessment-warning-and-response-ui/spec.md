## ADDED Requirements

### Requirement: GBV3-08 局域网验收下可打开处置详情

局域网 HTTP 验收环境中，Web MUST 能在浏览器未提供 `crypto.randomUUID` 时为查询与命令生成有效的 UUID。

#### Scenario: GBV3-08-A 普通 Chrome 直接打开处置详情

- **WHEN** 已登录的工程负责人用局域网 HTTP 地址打开预测、反馈或校准详情
- **THEN** 页面发起授权查询，并展示对应的已登记正文

#### Scenario: GBV3-08-B 工程入口打开子区段处置记录

- **WHEN** 负责人从工程默认入口打开授权子区段的精确执行、反馈或校准记录
- **THEN** 定位和读取使用同一当前授权覆盖，可读到记录与所属偏差及校准链；未获授权的区段仍无法读取
