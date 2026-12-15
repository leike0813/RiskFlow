## Why

广白案例的首版工序模型必须通过本机部署脚本另行登录。风险源清单也缺少浏览器登记入口。

## What Changes

- 在两个工程治理空目录中选择首版 JSON 候选包，由当前会话确认导入。
- 服务端按原修订权限保存精确候选，继续原治理校验与登记。发布仍是单独操作。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/http-command-query-sse-shell` 在原工程修订分支接收严格的候选包。
- `web/engineering-and-knowledge-ui` 在工程治理空目录登记首版草稿。

## Impact

仅影响 Web、工程 HTTP 适配和部署接线，不变更领域命令、数据库、依赖和系统管理路由。
