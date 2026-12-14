## Why

已登记到子区段的监测表能在浏览器打开，启动整理后任务却因缺少子区段授权而无法读取同一份冻结输入。广白实机首个任务在模型调用前失败。

## What Changes

- 按服务端已核实的输入范围申请整理任务授权，保留来源版本与当前权限核验。
- 用真实模型测试配置复验这条路径，保留原任务终态。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `engineering-data/source-ingestion` 补充 SI-R02 的正式来源范围与拒绝条件。

## Impact

部署层的资料整理接线、测试配置与验收说明。无新接口、迁移或依赖。识别和评估只消费已确认的资料，RI、RA 算法与生产默认模型不变。
