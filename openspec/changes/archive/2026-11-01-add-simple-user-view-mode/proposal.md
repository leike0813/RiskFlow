## Why

当前生产界面的字号和信息密度偏向专业管理工作，普通业务人员难以快速找到结果与下一步。增加可随时切换的简洁视图，保持完整业务能力及现有视觉语言。

## What Changes

- 保留六导航、业务路由和完整视图；增加16px正文、44px控件的简洁视图及显式顶栏切换。
- 系统管理员默认完整，其余用户默认简洁；手动选择按同源账号在本地记忆。
- 简洁页通过主要列、次要筛选和证据/运行明细折叠减少信息；总览优先待处理事项。
- 保留输入、历史引用、分页、确认、独立权限和失败状态；主题覆盖弹窗及图表。

## Capabilities

### New Capabilities

无；使用已有 Web 能力。

### Modified Capabilities

- `platform/web-shell-interaction-primitives`: 模式切换、默认值、账号偏好及状态保留。
- `web/design-system`: 两种密度及渐进展开的共享呈现。
- `web/risk-overview-dashboard`: 简洁总览优先事项和按需图表。
- `web/search-and-dock`: 简洁模式默认收起停靠区。
- `web/engineering-and-knowledge-ui`: 工程、资料和治理页面的信息分层。
- `web/identification-and-review-ui`: 识别、风险和复核页面信息分层。
- `web/assessment-warning-and-response-ui`: 评估表单、结果与处置的信息分层。
- `web/agent-audit-and-operations-ui`: 助手和辅助页面的信息分层。

## Impact

仅 apps/web 生产呈现、测试和对应 OpenSpec；Electron 复用同一网页。不改变 HTTP/领域 DTO、业务存储、权限、事务、审计及 RI-S1–RI-S6、RA-S1–RA-S7 计算与追溯。无新增依赖、数据库迁移、Git 提交或开发服务器。用户已批准设计并明确要求实施；本次在当前工作区完成，不接管39-change编排路线。
