## Context

基线 0ed4bc3c。20:23 首次读取拒绝源于缺少账号授权。20:31 补齐指定账号后，读取决定已包含本次工件和最新来源修订，仅包含子区段。工件清单还包含原件继承的根空间。部署入口按空间身份核对时拒绝读取。

## Goals / Non-Goals

恢复有权读取者的编制来源准备，保持 RI-S14、RI-S42、RA-S1 证据边界。不修改权限策略或任务编排。

## Decisions

- D-01 IP-01 在 packages/adapters/src/materials/postgres-material-store.ts 的 readAccessTargets 复用已加载的精确清单，仅对属于当前工程资料且实际请求的工件合并空间。现有放置或来源兜底仍生效，授权服务统一去重、解析当前空间并检查成员和来源。公共资料、目录读取、错误、事务、审计和持久化不变。无接口、Schema、依赖与迁移变化。
- D-02 IP-02 扩展 packages/adapters/test/materials/postgres-material-store.test.ts 的工程资料场景，验证所选工件范围与业务范围并存。复跑原有拒绝场景。沿用隔离批次，重载 API 与 Worker 后用原会话重试，按实记录下一步。

## Risks / Trade-offs

其他资料或未选择的工件不能污染本次范围。复用工件身份匹配和既有清单，不扫描历史版本，不跳过任何权限检查。
