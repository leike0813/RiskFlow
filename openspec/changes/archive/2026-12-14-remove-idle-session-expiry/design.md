## Context

基线 d0e71173。会话签发和使用各生成 30 分钟空闲截止时间。既有数据库要求两个截止时间列非空。

## Goals / Non-Goals

取消空闲登出，保留 12 小时上限、显式注销、撤销、首次改密和审计。无管理员设置、客户端保活、草稿缓存、自动重发、依赖或迁移。

## Decisions

- IP-01 在 postgres-local-identity-access.ts 新会话的两列写同一到期值，使用会话只记录最后活动。自省、认证和幂等登录重放共用截止时间，既有较早截止时间继续有效。不修改旧行或历史迁移。
- IP-02 更新 local-identity-project-authorization.test.ts，验证空闲后可用、截止时间不推迟、按时拒绝和旧期限。engineering-workspace.spec.ts 用独立测试时钟验证空闲后能提交和绝对到期后不重发。沿用正式 Cookie 与现有服务端接口。

## Risks / Trade-offs

共用终端无人操作时登录保留更久。到期或撤销后需要再次认证，已打开的确认不得重放。
