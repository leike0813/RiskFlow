## MODIFIED Requirements

### Requirement: 工程资料操作必须按动作边界呈现

资料与监测页 MUST 按服务端动作单独呈现工程资料操作，不得从简洁或完整视图推断权限。持有 `register-source-and-monitoring` 的用户 MUST 可新增或上传工程资料。正式资料元数据修订、移动、移除与解析纠错 MUST 只在当前用户持有 `manage-project` 时呈现。公共资料维护 MUST 只向服务端确认的系统管理员呈现。无对应资格时 MUST NOT 渲染该操作或其占位入口。

#### Scenario: 操作员上传工程资料

- **WHEN** 操作员具备本工程 `register-source-and-monitoring` 且无 `manage-project`
- **THEN** 可在资料与监测页新增或上传工程资料
- **AND** 正式资料信息只读，不显示保存修订、移动、移除或解析纠错入口，也不因简洁视图被剥夺上传能力

#### Scenario: 项目管理员纠正工程资料

- **WHEN** 当前用户持有 `manage-project`
- **THEN** 可按真实命令呈现并使用工程资料元数据修订、移动、移除与解析纠错入口
- **AND** 这些入口不授予公共资料维护，也不因完整视图自动出现

#### Scenario: 公共资料维护仅限系统管理员

- **WHEN** 当前用户不是服务端确认的系统管理员
- **THEN** 系统管理页的公共资料维护入口不渲染
- **AND** 项目管理员身份与任何视图模式都不能替代系统管理员身份
