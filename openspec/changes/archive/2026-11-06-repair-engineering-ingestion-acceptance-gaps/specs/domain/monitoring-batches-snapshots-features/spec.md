## MODIFIED Requirements

### Requirement: 监测序列使用稳定身份和不可变修订
系统 MUST 以同一工程、空间区段、监测对象和监测参数的稳定身份归集监测序列，并以不可变修订固定工程修订、空间区段修订、监测指标、参数码、规范单位、允许的单位换算和有效时间。监测指标 MUST 引用领域唯一枚举，保留原六项并支持管线沉降、建构筑物沉降；新修订不得覆盖旧修订或改变既有批次和快照引用。（RI-S21、RI-S43；RA-S1）

#### Scenario: 登记地表沉降序列修订
- **WHEN** 获授权调用方提交同一工程和空间区段内的监测对象、`地表沉降` 指标、参数码、规范单位、单位换算和有效时间
- **THEN** 系统创建监测序列的不可变修订并返回精确 `MonitoringSeriesRefV1`
- **AND** 后续批次只能引用该精确修订声明的指标、范围和单位规则

#### Scenario: 序列配置变化创建新修订
- **WHEN** 规范单位、单位换算、监测参数或所属工程上下文发生变化
- **THEN** 系统创建同一稳定序列的新修订
- **AND** 既有批次和快照继续引用原精确修订

#### Scenario: 拒绝散落监测指标名称
- **WHEN** 调用方提交领域枚举之外的近义词、英文别名或空值
- **THEN** strict Schema 拒绝该序列修订

### Requirement: 精确监测序列修订可按当前授权狭窄读取

系统 MUST 提供 C14 的狭窄只读能力，以精确 `MonitoringSeriesRefV1`、工程、调用身份、读取身份、请求时间和 C06 授权上下文读取一个监测序列修订，并在返回前重新校验当前 `engineering-data.read` 工程、空间及基准来源权限。成功结果 MUST 使用 strict Schema，字段集合恰好为场景给出的修订元数据字段，不得包含原始或规范监测值、批次、样本、快照对齐点、特征、来源正文、自由字段或列表查询能力。每次成功读取 MUST 通过既有原子幂等语义只追加命令收据和审计，不得复制或修改序列注册事实。（RI-S14、RI-S21、RI-S43；RA-S1、RA-S5、RA-S6）

#### Scenario: 获授权读取精确序列修订元数据
- **WHEN** 调用方提交属于目标工程的精确序列修订引用，并持有覆盖该序列空间区段的当前 C06 读取授权
- **THEN** 系统返回该精确修订的身份、指标、参数码、规范单位、显式换算、版本引用、有效期和 `current | superseded` 状态
- **AND** 调用方可用 `monitoringIndicator + parameterCode` 和单位字段核对 C18 的监测字段映射
- **AND** 结果字段恰好为 `monitoringSeriesRef`、`seriesId`、`projectId`、`projectRevisionRef`、`spatialScopeRef`、`monitoringObject`、`monitoringIndicator`、`parameterCode`、`canonicalUnit`、显式 `unitConversions`、可选 `measurementTransform` 基准计算定义及证据、`effectivePeriod`、`recordedAt`、可选 `previousRevisionRef` 和 `current | superseded` 修订状态

#### Scenario: 序列元数据读取不泄露监测数据
- **WHEN** 获授权调用方读取一个精确序列修订
- **THEN** strict 结果不含原始或规范监测值、批次、样本、对齐点、快照特征、来源正文或未声明字段
- **AND** 监测值通过获授权的精确批次样本窄读或快照查询读取，特征通过获授权快照查询读取

#### Scenario: 目标或授权异常不可枚举
- **WHEN** 精确序列修订在请求工程中缺失、不存在、版本不匹配或属于其它工程，或者调用方的工程或空间授权已撤销
- **THEN** 系统统一返回 `AUTHORIZATION_DENIED`
- **AND** 错误不泄露序列是否存在、所属工程、当前版本、指标、单位或其它修订信息

#### Scenario: 重复读取只记录一次审计
- **WHEN** 调用方以相同读取身份重试完全相同的精确序列修订读取
- **THEN** 系统返回同一精确修订的有界结果并复用既有成功收据
- **AND** 不重复追加审计或任何序列事实

#### Scenario: 相同读取身份不能改换目标
- **WHEN** 调用方复用已完成的读取身份但改变工程、序列修订引用、调用身份、请求时间或授权上下文
- **THEN** 系统返回 `IDEMPOTENCY_CONFLICT`
- **AND** 原收据、审计和序列事实保持不变

## ADDED Requirements

### Requirement: 累计量保留原始观测及有依据的基准计算
系统 MUST 在不可变序列修订中固定可选基准计算定义，先统一单位，再按明确方向计算基准与观测之差。基准 MUST 关联获授权的精确资料位置；缺依据不得输出累计量。新样本工件保留来源录入、可用时间和质量标签；系统记录时间保持独立。旧样本和快照不重算。

#### Scenario: MON-R01 原始量转换
- **WHEN** 读取有来源的测点基准并由用户确认方向、单位后登记观测
- **THEN** 原值保留且累计量确定性得到，负值不截断

#### Scenario: MON-R02 来源可用时间
- **WHEN** 观测时间早于截止点而来源可用时间晚于截止点
- **THEN** 新快照不使用该样本，旧快照不因后来补录变化

#### Scenario: MON-R03 历史和权限
- **WHEN** 读取旧V1样本或基准资料被撤权
- **THEN** 旧样本保持原语义，派生结果在当前全部来源权限下读取，撤权拒绝
