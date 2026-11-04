# 接口与契约

> 返回：[文档总目录](../README.md)｜上一篇：[技术架构](architecture.md)｜下一篇：[测试与验证](testing.md)

本页说明浏览器/桌面客户端与 RiskFlow API 的 HTTP 边界，以及 Schema、OpenAPI 和 DTO 的唯一阅读入口。这里不维护第二份端点清单或 OpenAPI 文档。

## 访问边界

- 业务客户端只访问同源 HTTPS 入口；Web 静态资源、`/api/*` 和 SSE 同源，API 的 404 不会被 SPA 回落吞掉。
- 页面、服务端和数据库不在同一信任边界内：浏览器不直连 PostgreSQL、Qdrant、工件服务或模型服务。
- 所有 `POST` 请求要求同源 `Origin`、空查询串和 JSON 内容类型；出现 `Authorization` 请求头会被拒绝。会话身份只来自 Cookie。
- 客户端不得提交授权上下文、连接凭证或内部服务地址；这些都由服务端从当前会话和路径解析。
- 原件读取是 `GET /api/v1/projects/:projectId/sources/:sourceId/versions/:versionId/original`，返回 `application/octet-stream`，可带 `disposition=inline|attachment`；它不是 JSON 命令入口。

## 会话与授权

| 操作 | 路径 | 要点 |
| --- | --- | --- |
| 登录 | `POST /api/v1/session/login` | 请求含登录名、密码和 `loginAttemptId`；成功返回会话元数据并设置 Cookie |
| 修改密码 | `POST /api/v1/session/change-password` | 需要有效会话；成功后重新下发会话 Cookie |
| 注销 | `POST /api/v1/session/logout` | 需要有效会话；返回 `204` 并清除 Cookie |
| 会话自省 | `GET /api/v1/session` | 只读 Cookie，不接受请求体或 `Authorization` 头；缺 Cookie 或失效会话返回 `401`，响应 `no-store` 且不返回 token |
| 可访问工程 | `GET /api/v1/session/projects` | 返回当前成员可进入的工程分页，每页最多 50 项 |

会话 Cookie 名为 `__Host-riskflow_session`，属性为 `Path=/; Secure; HttpOnly; SameSite=Strict`；注销时以 `Max-Age=0` 清除。`__Host-` 前缀要求 HTTPS、无 `Domain` 且路径为根，开发或联调不能用 HTTP 代替。

每次命令或查询都由服务端重新构造授权上下文，并按当前工程、分支和资源逐次校验；客户端拿到的工程入口能力只用于界面呈现，不是授权凭据。系统管理员角色没有工程资料分支能力，不因管理员身份自动获得工程资料读取权。

## 路由目录与运行时 OpenAPI

接口事实源是 `apps/api` 中的两张冻结目录，而不是文档里的手抄表：

- [`HTTP_ROUTE_CATALOG_V1`](../../apps/api/src/http.ts)：领域分支路由，含 `branch`、`mode`（command/query）、模块请求 Schema、结果 Schema 和激活端口键。
- [`HTTP_SYSTEM_ROUTE_CATALOG_V1`](../../apps/api/src/http.ts)：会话、自省、OpenAPI、SSE、原件及工程访问等系统路由。
- 运行时文档：`GET /api/v1/openapi.json`，由 `buildOpenApiDocument(httpCatalogForOpenApi(ports))` 生成。

`httpCatalogForOpenApi` 只合并当前实例真正激活的路由：未注入端口的路由既不注册 HTTP 处理，也不出现在 OpenAPI。因此同一份源码在不同部署装配下可公布不同端点集合，这是预期行为，不是文档缺失。禁止把历史接口清单、base 路由元数据或前端常量当作第二份契约。

新增或修改接口应同时更新 OpenSpec 契约、路由目录、模块 Schema 和测试；不要只改文档或只改前端调用。文件接入使用 `POST /api/v1/projects/:projectId/source-files`，strict JSON 请求包含有界 base64 文件和业务元数据，单文件上限 10 MiB、该路由请求上限 14 MiB；其它 JSON 请求仍为 1 MiB。服务端组合原工件存储和资料登记，原件经精确来源版本读取，客户端不提交授权或内部工件位置。

## 命令、查询与结果

命令和查询使用同一 HTTP 媒体类型，但信封不同：

- 命令请求包含 `schemaVersion`、`commandId`、`idempotencyKey`、`issuedAt`、`requestedSpatialScopeRefs`、`requestedSourceVersionRefs` 和 `payload`。
- 查询请求包含 `queryId`、`requestedAt`、同样的范围/版本引用和 `payload`，没有幂等键。
- 模块结果是 `succeeded`、`failed` 或 `waiting` 的封闭联合。`waiting` 携带等待引用，可能附带精确 `workflowRunRef` 和 `waitStateVersion`；恢复或续办只能使用这些真实引用，不能自行派生运行身份。
- 命令进入等待态通常返回 `202`；`200` 且 `kind="failed"` 仍是失败，不能按 HTTP 状态码单独判断成功。

查询结果中的列表可能使用游标分页，见下文。读取运行详情、复核待办或报告时，应由结果中的引用继续查询，不要在前端重建业务事实。

## 幂等、版本与分页

- 幂等键按“工程 + 命令类型 + `idempotencyKey`”唯一。同键同载荷的已完成命令重放返回已登记回执；同键但载荷不同返回 `409 IDEMPOTENCY_CONFLICT`。`commandId`、审计和事件必须属于同一命令。
- 版本引用使用 `{ entityId, versionId }`，不接受“最新版本”之类的隐式选择。请求显式提交来源版本引用和空间范围；评分、规则、矩阵、权重与适用性快照都固定到精确版本。
- 预期版本不匹配返回 `409 STALE_VERSION`，并在错误引用中尽量带上当前引用；此时应刷新后由人决定是否重提，不能静默覆盖。
- 分页读取返回 `nextCursor`；没有该字段表示已到末页。`GET /api/v1/session/projects` 把游标放在查询参数 `cursor`，其它有界分页读按所属模块载荷提供游标。只消费服务端有界页，筛选或工程变化后重置游标，不从跨页累加推断全工程总量。

## 错误与恢复

错误响应是 `HttpErrorV1`，包含 `schemaVersion`、`requestId`、封闭的 `code`、`retryable`、`occurredAt`、`references`，必要时附带 `attempt` 与 `retryAt`。

| 情况 | HTTP 状态与错误码 | 客户端处理 |
| --- | --- | --- |
| 未认证或会话失效 | `401 AUTHENTICATION_REQUIRED` | 回到登录，不重试原命令 |
| 身份需先改密 | `403 PASSWORD_CHANGE_REQUIRED` | 进入改密流程 |
| 资源不存在或无权 | `404 NOT_FOUND` | 不区分“不存在/无权”，不探测 |
| 版本过期 | `409 STALE_VERSION` | 刷新引用，由人确认后重提 |
| 幂等冲突 | `409 IDEMPOTENCY_CONFLICT` | 核对原命令载荷与已登记结果；确需改变输入时重新确认并使用新身份 |
| 业务前置不满足 | `422 BUSINESS_BLOCKED` | 按引用补齐前置，不扩预算 |
| 暂态失败 | `503 TRANSIENT_FAILURE`（`retryable=true`） | 按 `attempt`/`retryAt` 有界重试 |
| 终止失败 | `500 TERMINAL_FAILURE` | 停止自动重试，保留诊断引用 |
| 契约或媒体类型不支持 | `400`、`413`、`415`、`426` | 修正请求或升级客户端，不降级契约 |

前端适配层会把未知错误码收敛为 `TERMINAL_FAILURE`，避免把任意字符串塞进契约。重试只能依据 `retryable` 和明确的恢复入口；不允许静默跳过失败、扩大预算、切换模型或降低校验来“跑通”。

SSE 只用于订阅运行事件引用，端点形态为 `GET /api/v1/projects/:projectId/runs/:runId/events`。事件名是 `domain-event-ref.v1`，数据只含运行引用和领域事件引用，不含完整业务载荷；默认按约 15 秒发送心跳，默认单连接最长约 300 秒，客户端需重连。断线恢复使用 `Last-Event-ID` 请求头或 `afterEventId` 查询参数，收到事件后重新走查询刷新，不假设事件流可以重放完整历史。错误以 `error.v1` 帧发送并结束连接。

## DTO 与客户端阅读入口

| 需要查什么 | 入口 |
| --- | --- |
| 模块命令/查询、授权上下文、结果联合、能力映射 | [contracts 端口与 DTO](../../packages/contracts/src/ports/index.ts) |
| 风险记录、评估记录、预警、建议等领域记录 | [contracts 记录 Schema](../../packages/contracts/src/records/index.ts) |
| 工序、构件、风险类型等枚举词汇 | [contracts 词汇表](../../packages/contracts/src/vocabulary/index.ts) |
| 标识符、版本引用、证据定位等公共基础 Schema | [contracts 公共 Schema](../../packages/contracts/src/common/index.ts) |
| 检索、工件、持久化、模型网关的领域 Schema | [检索 Schema](../../packages/core/src/retrieval/schema.ts)、[工件 Schema](../../packages/core/src/artifacts/schema.ts)、[持久化 Schema](../../packages/core/src/persistence/schema.ts)、[模型 Schema](../../packages/core/src/model/schema.ts) |
| Web 的唯一 HTTP 客户端与错误模型 | [client.ts](../../apps/web/src/api/client.ts)、[http.ts](../../apps/web/src/api/http.ts) |
| Web 的 SSE 订阅与重连状态 | [sse.ts](../../apps/web/src/api/sse.ts) |

OpenAPI 描述由这些 Zod Schema 与路由目录生成，DTO 的最终事实源仍是 `packages/contracts` 与 `packages/core` 的公开 Schema。阅读具体请求字段时应以上述入口和生成的 OpenAPI 为准。

---

上一篇：[技术架构](architecture.md)｜下一篇：[测试与验证](testing.md)｜返回：[文档总目录](../README.md)
