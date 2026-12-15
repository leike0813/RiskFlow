## Why

广白 27 个任务时工作台与侧栏首屏只显示最早 25 项。失败会话直接显示内部账号、输入编号与错误码，创建时间与浏览器时区相差八小时。

## What Changes

任务列表按新到旧翻页。统一助手时间、诊断和版本信息展示。保持领取顺序不变。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/agent-audit-and-operations-ui` 近期记录与失败说明。

## Impact

仅任务列表查询及助手组件。不涉及迁移、依赖或模型配置。
