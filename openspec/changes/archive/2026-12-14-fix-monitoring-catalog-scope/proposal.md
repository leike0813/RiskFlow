## Why

广白 32 个合成测点已登记。操作员拥有整工程权限，监测目录却为空，精确链接也拒绝访问。业务顶层区段没有业务父节点，无法重建授权树。

## What Changes

- 目录、看板、序列详情与实际观测统一复用当前工作区可见性。监测目录先裁剪再分页。
- 同一空库部署用例从已登记的子区段序列读回列表、详情和观测。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `engineering-data/monitoring-workspace` 明确整工程授权覆盖有效子区段，不取决于业务父节点。

## Impact

只改监测查询与测试，保留单元绑定、资料权限、公开协议和 RI/RA 计算。无依赖、数据迁移或写入。
