## Why

07 实机验收中，登录过期后已完成的清洗任务仍在，资料抽屉丢失确认入口。再次启动会重复使用模型。

## What Changes

资料处理视图随当前来源返回本人可接续的正式任务引用，资料页据此重建原确认框。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/http-command-query-sse-shell` 在受权资料处理查询中返回至多一项待确认任务。
- `web/engineering-and-knowledge-ui` 重新登录后按实际清洗结果接续确认。

## Impact

仅修改既有查询的可选返回字段、装配、资料处理界面和测试。无新依赖或迁移。
