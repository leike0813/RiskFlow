## MODIFIED Requirements

### Requirement: 评估依据准备投影由所属域提供

系统 MUST 由 C11 通过生产 `AssessmentPreparationSnapshotReaderV1` 提供同工程精确评估准备快照的有界投影，C19 不得直接查询 C11 私表或以测试闭包提供正式依据。成功投影 MUST 严格只包含 `schemaVersion`、`preparationSnapshotRef`、`projectId`、`projectRevisionRef`、`applicabilitySnapshotRef`、`applicability`，引用和适用性值 MUST 来自相互绑定的已保存准备及适用性快照并复用已有字段 Schema。

不存在、错版本、跨工程、缺范围、会话失效或撤权 MUST 返回不可枚举 `AUTHORIZATION_DENIED`，基础设施故障保持技术失败；C19 组装及 resolve MUST 核对生产投影的准备引用、工程、工程修订及适用性绑定，错配 MUST 在候选／依据成功写入前结构化拒绝。

#### Scenario: 准备投影请求契约与 C06 核对

- **WHEN** 调用方向生产 `AssessmentPreparationSnapshotReaderV1` 提交读取请求
- **THEN** 请求 MUST 校验 strict 契约与精确 `assessment-preparation-snapshot` 引用 kind，不包含 `requiredAt` 或调用方自选分支；格式错误 MUST 返回 `UNSUPPORTED_CONTRACT`
- **AND** 生产 reader MUST 在查询前以原 `knowledge-modeling.assessment-basis` 分支、request invocation、授权引用和请求当前时刻通过 C06 verify，并核对工程及 actor
- **AND** 内部同工程精确行读取只用于定位保存的评估单元及其空间与来源范围，MUST 在同一调用身份下复验这些全部范围后才暴露投影，不得扩大原授权；读取 MUST NOT 新增准备、评估、领域回执或事件，C06 必需安全审计沿原契约记录

#### Scenario: 真实准备支持规则集组装

- **WHEN** C11 已冻结没有清洗字段的评估准备，C19 以当前具备保存空间和来源权限的原身份读取该精确准备
- **THEN** C11 返回 strict 六字段生产投影，工程修订与适用性取保存事实，C19 可据此继续组装已发布规则
- **AND** C15 清洗任务和结果工件 MUST 绑定规范编制 manifest 的合格输入，不作为本准备投影必填字段；配置集合、兼容身份及业务有效／记录时刻由 C19/C18 发布解析承担，不进入准备投影；公开 `AssessmentPreparationSnapshotV1` 除以单值评估单元引用取代单值空间引用外，字段集合保持不变
- **AND** C11 原 C25 准备上下文入口仍使用其固定 evidence-access 分支，两个入口 MUST 复用所属精确行解析和保存范围核验逻辑

#### Scenario: 准备读取拒绝不枚举目标

- **WHEN** 精确准备不存在、版本或工程不符、actor 或 invocation 不符、缺保存空间权限或来源授权已撤销
- **THEN** reader 返回相同公开结构的 AUTHORIZATION_DENIED，不暴露目标或部分投影，不新增成功业务事实；技术故障保持技术失败

#### Scenario: 投影身份或适用性错配不能用于组装

- **WHEN** reader 返回的准备引用、工程修订或适用性绑定与实际请求不符，或组装请求的适用性值与生产投影不同
- **THEN** C19 拒绝组装或解析，不产生候选／依据成功事实；规则编制仍要求真实 C15 收口来源
