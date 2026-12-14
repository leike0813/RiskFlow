## Why

基础部署只接入复核，待办面板却连续列出三条内部错误码和无效重试。看板也直出故障字段，未选工程时权限检查还挡住了已有指引。

## What Changes

- 按实际可用性整理待办和看板提示，保留正常待办与临时故障重试。
- 恢复未选择工程时的起步入口。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/search-and-dock`：待办不可用提示。
- `web/risk-overview-dashboard`：未选工程与部分未接入提示。

## Impact

仅 Web 和测试。沿用服务端授权、四来源返回和当前部署配置，涉及 RI-S6、RA-S6～RA-S7，无新依赖。
