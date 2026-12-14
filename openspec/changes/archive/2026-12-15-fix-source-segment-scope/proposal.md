## Why

广白 07 实机中，项目管理员获得测点台账授权后仍无法选择下穿铁路段的资料段。查询要求用户直接持有子区段授权，漏掉了已覆盖该区段的整工程成员。

## What Changes

- 资料段查询与结果读取复用现有授权范围解析，保留对资料版本的当前访问检查。
- 工程准备页区分读取失败与无可用资料段，给出恢复入口。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/engineering-context-source-registry` 细化 RI-S13、RI-S14 的子区段资料定位场景。

## Impact

仅涉及 C11 资料读取、工程准备页和现有部署测试。无新依赖、公开接口、迁移或角色变更。
