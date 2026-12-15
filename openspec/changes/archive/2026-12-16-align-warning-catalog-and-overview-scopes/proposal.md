## Why

广白实机两条预警已落位，父空间成员看见零条，切到全部范围后页面空白。当前概览也未排除其他单元。

## What Changes

统一预警目录、任务及统计的可读空间与单元过滤，消除未选择单元时的分页异常，统一两个目录的时间显示。

## Capabilities

### Modified Capabilities

- `web/assessment-warning-and-response-ui`（RA-S6～RA-S7）

## Impact

仅修改 PostgreSQL 读适配器、相关测试和 Web 目录。无数据迁移或新依赖。
