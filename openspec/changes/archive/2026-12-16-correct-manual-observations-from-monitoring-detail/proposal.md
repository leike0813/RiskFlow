## Why

手工补录实测后只有新增入口，原交付更正无法从页面操作。预览与回执直接渲染 UTC 和内部编号，操作者很难核对时点。

## What Changes

从原手工观测明细发起更正，在本地时间核对时点。首屏使用测点和数值，原编号折叠。

## Capabilities

### Modified Capabilities

- `engineering-data/monitoring-workspace`：用已有交付协议精确更正手工读数。

## Impact

仅改 Web 及行为测试。沿用服务端权限、审计和记录关系。
