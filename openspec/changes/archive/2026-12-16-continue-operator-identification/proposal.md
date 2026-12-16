## Why

隔离广白实测中，操作员的两组候选送审后，运行以管理员审计权限读取本组状态而终止。已有决定的入库也误用批准权限。

## What Changes

- 按工程业务读取权限核对本组决定，按启动识别动作执行已经成立的决定。批准、退回和完整审计权限保持不变。

## Capabilities

### Modified Capabilities

- `identification/graph` 操作员发起识别后的等待与收口。

## Impact

识别图、候选服务、审批读取和动作契约。HTTP 与内部 accept-groups 共同遵守同组同版决定校验，无新增接口、依赖或迁移。
