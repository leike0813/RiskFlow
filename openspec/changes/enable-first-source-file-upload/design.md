## Context

Base `2e73a3ee8bb951eaf27dd5043c95a74ed0d39884`。CW-UI-0012 已在可见实例复现；前端只读且 HTTP 无上传端点。复用 C04/C06/C11 和原件 reader，无依赖和迁移。原 UI 验收记录为待提交增量，保留。

## Goals / Non-Goals

走通首份文件登记与原件读回。此次不扩展监测导入、转换/清洗启动、规则发布或推理部署；登记成功仍为未解析、未清洗，不用假处理填补后续流程。

## Decisions

### D-01 专用 JSON 上传契约

在 contracts engineering-workspace 导出唯一 `SourceFileUploadRequestV1Schema`、结果 Schema、格式及资源常量。请求 `{schemaVersion:"1",commandId,idempotencyKey,issuedAt,payload}`；payload 固定 `{projectRevisionRef,spatialScopeRef,sourceItemName,sourceCategory,documentType,formedAt?,sourceOrganization?,externalVersion?,occurredAt,fileName,mediaType,contentBase64}`。限单文件 10 MiB、非空、标准 base64；HTTP 特定路由允许 14 MiB JSON，其余 1 MiB 不变。允许 PDF/PNG/JPEG/DOCX/XLSX/CSV/TXT/MD，扩展名对应受控媒体类型；文本不执行 HTML/脚本，二进制容器解析仍属转换所有者。MD 以 text/plain 保存原字节便于安全原件查看。客户端不提交存储路径、来源授权、actor 或任意工件引用。

选择 JSON/base64 复用现有 POST、同源及唯一错误模型，避免新增 multipart 依赖；明确内存受限，不引入通用工件上传 API。公开 endpoint `POST /api/v1/projects/:projectId/source-files`，只在 `sourceFileUpload` port 存在时激活，与系统路由目录/OpenAPI 同源。返回既有 EngineeringDataApplyResultV1 的 register-source-delivery 结果。

### D-02 服务端组合领域能力

core context-source 定义 session/project 注入后的窄上传 port；adapters 新 `SourceFileUploadServiceV1` 组合已有 access/contextSource/artifactStore。先以 Cookie、路径工程、原 register-source-delivery 分支和真实空间授权，再读取当前工程及空间业务修订，比较用户确认的精确工程/空间版本，结束/缺项/陈旧沿原安全错误。

按固定命令 ID 创建既有适用性快照（形成时点为 occurredAt）；资料项 ID、deliveryKey、各子命令和工件 ID 从本次冻结命令确定，不另建表。原件按真实字节写 C04，指纹取计算出的 SHA-256；元数据消费原 SourceDeliveryMetadataEnvelope Schema，登记人为当前服务端 actor、单覆盖区段、file-upload descriptor 和快照引用，使用默认指定可见。以原 registry.apply 注册交付并完成 C06 权限绑定；同键相同输入复用已有业务结果，不扫描全工程来源。原事务/审计/事件保持，每个子操作独立耐久；失败可留下受限 C04 工件或快照，不返回假资料成功，原同键可续接。禁止另建接入任务状态机或任意 DB 后门。

### D-03 两种宿主同一装配

start.mjs 的基础/完整分支均注入同一上传服务和现有 SourceOriginalReaderV1（有原件配置时）。不为了上传启动 graphs、模型、Worker 或加载其它工程策略。完整 api-ports 接受可选上传服务并原样转交；其它既有 provider 检查保持。运行状态仍 administration-api，文档明确包括基础资料登记。

### D-04 Web 表单与确认

资料目录在 PageStateView 外提供“接入资料”表单，按真实 engineering-data.write 能力呈现。复用 workspace context、listWorkspaceSpatialScopes 取得一页最多50个获准范围及精确业务修订，未有业务修订时引导工程维护，不默认选全工程。UI：文件、名称、类别、类型、来源单位、形成时间、外部版本、交付时间、覆盖区段；文件名可作初始名称，但字段可改。统一 ConfirmButton 冻结文件及元数据后才上传，取消零请求、文件/上下文变化使确认失效，失败保留表单；成功刷新目录，明确“已登记；未解析/未清洗”，提供精确详情入口。

base64 在提交中从冻结 File 有界读取；同键重试同 File，传输复用 api/client 的 postRaw/统一错误模型。不为每次读取预存文件，不把资料字节放 URL/localStorage。

### D-05 验证、所有权及重验

主 Agent 负责契约、服务、HTTP、部署、文档及最终核验。辅助 implementer 仅 Web 表单、客户端及相关既有浏览器测试，须完整读 apply context。真实 PostgreSQL/HTTP 测试验证上传→目录→原件，幂等、同键冲突、无权、陈旧与资源拒绝；浏览器工程测试与本轮业务库隔离。完成固定实现提交和工程验证后，更新本轮 API/静态构建保留数据库、会话和输入，直接可见 UI 上传 T01 首份资料并暂停，不重做步骤0～3。取得 FU-S08 实际证据后再完成 verification、同步归档与记录提交；不把待执行重验提前记成 PASS。

## Risks / Trade-offs

JSON 文件路径内存最多14 MiB请求及10 MiB解码，超限413，不支持大文件分片。未配置转换/清洗时只证明登记和原件。既有C04/C11多步提交不做跨模块大事务，失败不伪造回滚；复用原幂等收口。无模型不是关闭业务权限，读取正文仍由C06逐次授权。

## Migration Plan

无迁移。同版构建 API/Web，显式重启本轮API并保留现有数据和Chrome profile；发布清单绑定新代码快照，旧证据不覆盖。后续步骤发现新阻塞另记，不扩大本change。

## Open Questions

无阻塞决策。
