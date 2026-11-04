## Why

第二轮真实 UI 验收在 CW-UI-0012 阻塞：工程负责人已登记工程和空间，但空资料页只能选择已有资料查看过程，Web 和 HTTP 均没有首份文件接入入口。现有 C04/C11 已有原件存储、版本登记与权限收口，需接成真实用户流程。

## What Changes

- 资料目录提供可发现的文件接入表单，填写名称、类别、来源元数据和覆盖区段，经唯一确认上传。
- 增加有界、同源 Cookie 的专用 JSON 文件上传 HTTP 接缝；主体和工程由服务端确定，复用 C04 原件/元数据存储及 C11 快照、交付、版本和默认指定可见权限。
- 无推理绑定也可登记和查看原件；不把登记成功冒充转换、清洗或业务可用，不自动运行模型。
- 同步 OpenAPI、部署装配和文档；提交后保留原账号、工程和空间，直接从当前步骤 4 重验。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/engineering-and-knowledge-ui`：首份资料的文件选择、确认、提交、目录与原件读回。
- `platform/http-command-query-sse-shell`：受限文件上传端点与 OpenAPI、错误和资源边界。
- `platform/offline-private-deployment-and-operations`：无推理绑定的资料登记及原件读取装配。

## Impact

固定 base `2e73a3ee8bb951eaf27dd5043c95a74ed0d39884`，保留已有未提交验收记录。本次仅修 CW-UI-0012；CW-UI-0007～0011 留待统一处理。主 Agent 负责公开契约、授权、后端和最终验收，辅助实现者可在规划固定后承担有界前端任务。追踪 RI-S11/S12/S14 与 RA-S1 的真实资料输入，不扩展评分、监测导入、知识发布、解析/清洗启动或推理部署。复用现有依赖，不新增迁移，不清库或重走前序 UI 步骤。
