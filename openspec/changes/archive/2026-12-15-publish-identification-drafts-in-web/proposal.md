## Why

广白案例中，工程管理员能在浏览器核对工序模型草稿，却只能离开页面另行登录才能发布。后续风险源清单依赖正式工序模型版本，同样缺少确认入口。

## What Changes

- 在两个工程治理详情中提供草稿发布理由与人工确认，成功后定位本次发布版本。
- 区分治理草稿、正式版本和只读业务视图，保留证据及历史深链。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/engineering-and-knowledge-ui` 允许两类草稿经工程命令确认发布。

## Impact

仅修改 Web 页面、API 客户端与测试。复用现有授权、治理事务与审计，不改变服务端契约、依赖或数据。
