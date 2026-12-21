## Why

登记工序后用户在有效区段新建编制会话收到 404。桌面演示还暴露了中文观测表误分类和识别等待回执缺少任务入口。

## What Changes

分开处理区段业务版本与当前授权版本，修正浏览器验收接线和中文监测表分类。按识别回执显示等待原因，引导用户从任务列表查看详情并续办原运行。

## Capabilities

### Modified Capabilities

- `knowledge/project-rule-compilation` 以当前授权核对业务区段。
- `web/identification-and-review-ui` 通过等待回执核对原任务。

## Impact

部署组合、Web 单元预检及隔离浏览器验收。沿用现有接口和数据表。
