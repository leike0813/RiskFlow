## ADDED Requirements

### Requirement: SD-H1 搜索与待办必须正式接入唯一 HTTP 目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search` 和 `POST /api/v1/projects/:projectId/queries/review-todo.read`，分别绑定搜索与待办专用只读端口、公共 strict 请求／结果以及既有 `projection.query`、`review-todo.read` 能力。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口能力代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

#### Scenario: SD-H-S01 正式 Cookie 查询与 OpenAPI
- **WHEN** 当前会话通过两个已装配的合法入口读取搜索或待办
- **THEN** 服务端组装原查询信封并只分派所属只读端口，结果保持来源状态、精确版本及游标；运行时和 OpenAPI 一致

#### Scenario: SD-H-S02 非法输入和缺失端口
- **WHEN** 输入伪造主体／授权、跨工程、未知类型、超界分页、契约外字段，或所需端口未接通
- **THEN** 沿原错误边界拒绝或不激活，不调用写端口、不泄露未授权存在性、不以假空成功补齐；技术异常保留可识别的失败语义
