## ADDED Requirements

### Requirement: 已批准知识可在配置识别运行前组合

系统 MUST 允许受权用户沿 `knowledge-modeling.identification-basis` 单独传入 `prepareRetrievalFor` 指定本工程风险源清单发布，按签发时刻核对生效版本，从发布正文取准备快照。该载荷与正式识别快照载荷互斥。系统 MUST 复用同一成员校验、组合发布及投影事件事务，仅返回 `retrieval-evidence-base` 及检索证据库发布引用。正式识别仍须取得策略及完整四项引用。

#### Scenario: 首次组合与再次准备

- **WHEN** 当前工程机理、规范与案例已批准且工序及快照可读
- **THEN** 确定性组合，后续相同成员复用已有发布，不重复请求审批或生成事件

#### Scenario: 选择错误或成员不足

- **WHEN** 指定的清单非当前生效版本、类型不符、无权或成员缺失
- **THEN** 不生成组合，不把准备结果作为正式识别输入
