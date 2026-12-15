## Why

项目管理员确认一条预警后，仍有一条待确认，刷新待办却显示零条。搜索使用了相同的直接空间集合。

## What Changes

统一两个来源的授权空间，安全摘要用触发类型和任务状态；停靠区按模式显示技术信息。

## Capabilities

### Modified Capabilities

- `web/search-and-dock`（RA-S6～RA-S7）

## Impact

预警来源适配器、对应 PostgreSQL 用例、TodoPanel。无新依赖或迁移。
