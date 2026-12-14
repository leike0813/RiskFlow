## Why

广白 07 验收时，两个已登记工序在基础实例预检均失败。页面重复显示接口代号，项目管理员无法区分工程缺件和识别尚未启用。

## What Changes

- 接通基础部署的只读单元预检，沿用当前工程授权和实际清洗准备，不提供识别启动。
- 识别页区分未启用、预检失败和真实缺项，范围使用业务名称。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/offline-private-deployment-and-operations` 明确无工程运行绑定时 RI-S1 输入检查与启动的边界。

## Impact

仅改基础 API 装配、Web 识别页和现有测试。无新契约、依赖、迁移或权限变更，不涉及 RA。
