## MODIFIED Requirements

### Requirement: 正式资料信息修订保留精确历史
系统 MUST 在稳定资料项下追加名称、一级固定分类及来源信息修订，以预期修订收口并发。原件未变不得创建新原件版本或重新解析；原件、信息和解析分别展示，旧原件及段定位完整可读。

#### Scenario: DW-S04 修订与历史读取
- **WHEN** 用户确认修改资料信息
- **THEN** 只新增信息修订，原件及解析身份保持，陈旧预期修订拒绝

## ADDED Requirements

### Requirement: DW-MR01 同一原件内组织解析历史
工作区 MUST 在同一原件项内提供解析记录选择、失败重试及历史定位；新解析影响规则依据时显示修订事项，不将解析次数列作新版资料。拖放、多选、默认文件名、固定分类及自动技术解析保持。

#### Scenario: DW-MS01 旧证据返回
- **WHEN** 重解析后从旧规则引用返回资料
- **THEN** 打开实际原解析和段，列表仍同一资料项，阅读选择与批量勾选分别保留

### Requirement: DW-MR02 工程资料维护读取真实身份与引用范围
原工程详情 MUST 可选返回唯一 `material:{item,original,placement?}`，均复用资料唯一 Schema；历史无精确映射时保留旧读取并明确待核对。原查询 MUST 支持 `parses {sourceVersionRef,cursor?,limit?}` 及 `rule-usage {sourceVersionRef,parseResultRef,cursor?,limit?}`，默认50、最大50；结果分别为 `parses {originalRef,items,nextCursor?}` 与 `rule-usage {originalRef,parseResultRef,items:[{releaseRef,scopeId,ruleIds}],nextCursor?}`。解析属于同一精确原件，规则引用经当前实际空间资格复验并沿登记索引分页；单范围规则超过10000条明确未就绪，不截断为完整结果。

#### Scenario: DW-MS02 范围修订与显式纠错
- **WHEN** 用户维护工程资料范围、状态，或选择两份不同成功解析登记纠错
- **THEN** 原阅读器展示真实资料修订、placement、范围和理由；解析历史固定精确原件，旧正文不追随当前解析，纠错前展示已登记的规则引用页，确认器冻结实际修订及选择，取消零写，陈旧由原写服务拒绝
- **AND** 读取按当前工程与来源权限，规则使用另验治理读取与实际规则空间资格；错工程/错原件/撤权拒绝，游标不能跨对象或条件复用，普通重新解析不登记纠错
