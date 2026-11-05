# HTTP Command Query SSE Shell Specification

## Purpose

为 RiskFlow 提供版本化、服务端授权且可恢复的 HTTP 命令、查询与 SSE 交付边界，使浏览器和受控客户端只能通过既有模块契约访问工程事实、运行、复核、审计与有界 Agent 任务。

## Requirements

### Requirement: 会话 HTTP 边界必须使用安全 Cookie

系统 MUST 提供登录、修改密码和注销的版本化 HTTP 入口，并只通过 C06 本地身份接口创建、轮换和撤销会话。成功登录或修改密码 MUST 把 opaque session token 写入名为 `__Host-riskflow_session` 的 Cookie，属性固定为 `Secure`、`HttpOnly`、`SameSite=Strict`、`Path=/` 且无 `Domain`；响应正文、普通日志、错误、指标和链路不得包含 token。所有使用 Cookie 的状态变更入口 MUST 拒绝跨站来源，请求不得通过 Authorization header、查询参数或请求正文替代会话 Cookie。

#### Scenario: 登录建立安全会话

- **WHEN** 调用方以合法登录尝试标识和凭据提交登录请求
- **THEN** HTTP 响应设置符合固定属性的会话 Cookie，并只返回不含 token 的会话元数据
- **AND** 相同登录尝试标识与相同载荷重试时观察到同一逻辑会话，不重复创建成功登录审计

#### Scenario: 修改密码轮换会话

- **WHEN** 已登录用户以当前 Cookie 成功修改密码
- **THEN** 旧会话立即失效，响应设置由 C06 返回的新会话 Cookie
- **AND** 旧 token 不能继续访问任一业务入口

#### Scenario: 注销清除会话

- **WHEN** 已登录用户提交同源注销请求
- **THEN** 系统通过 C06 撤销服务端会话并清除客户端 Cookie
- **AND** 后续使用原 Cookie 的请求返回不泄露账号状态的认证失败

#### Scenario: 跨站或伪造 token 被拒绝

- **WHEN** 状态变更请求来源不满足同源策略，或只在 header、查询参数、正文中提供 token
- **THEN** 系统在调用任一领域、复核、工作流或 Agent port 前拒绝请求
- **AND** 不创建授权上下文、业务事实、审计成功项或外部意图

### Requirement: HTTP 命令与查询必须映射闭合公共契约

系统 MUST 提供带主版本号的命令和查询入口，并使用闭合路由清单把每个入口映射到一个 C02 module branch、精确请求 Schema、结果 Schema 和对应公共 port 方法。HTTP 层 MUST 复用 C02/C06 strict DTO，未知 route、未知 `kind`、契约外字段、开放对象袋、任意补丁、SQL、文件路径或 URL MUST 在调用下游前失败；不得建立 `execute(any)`、通用仓储或第二套领域字段。

#### Scenario: 类型化命令往返

- **WHEN** 调用方提交一个已登记命令分支、合法命令身份、精确 payload 和服务端可验证的工程路径
- **THEN** 系统组装对应 C02 命令并调用唯一所属 port 方法
- **AND** 响应保持该方法 `succeeded | waiting | failed` 的闭合结果语义和精确结果引用

#### Scenario: 类型化查询往返

- **WHEN** 调用方提交一个已登记查询分支、合法查询身份和精确 payload
- **THEN** 系统调用唯一所属只读 port，并返回通过对应结果 Schema 校验的引用
- **AND** 查询不产生业务事实、命令收据或投影反写

#### Scenario: 契约外输入在边界失败

- **WHEN** 请求包含未知分支、额外授权字段、开放 patch、未声明字段或不匹配路径分支的 `kind`
- **THEN** 系统返回稳定的契约校验错误且不调用下游 port
- **AND** 不把未知字段删除后继续执行，也不记录完整非法正文

#### Scenario: 下游返回非法结果

- **WHEN** 下游实现返回不匹配登记结果 Schema 的对象
- **THEN** 系统以安全的终止性传输错误失败
- **AND** 不把非法对象或内部校验详情返回客户端

### Requirement: 授权上下文必须由服务端逐请求签发

每个受保护命令、查询和 SSE 连接 MUST 从会话 Cookie、路径中的目标工程、闭合 branch 以及已声明的空间/资料引用构造 C06 人类授权请求。系统 MUST 以 strict HTTP Schema 拒绝客户端提供的 actor、capability、`AuthorizationContextV1`、授权引用或工程外 scope/source grant，由 C06 `authorize` 返回当前最小上下文后再组装 C02 请求；所属 port 仍 MUST 在副作用或正文读取前按 C06 `verify` 语义复验。授权失败与目标不存在对无权调用方 MUST 不可区分。（横切 RI-S14、RI-S61～RI-S65；RA-S4～RA-S7）

#### Scenario: 当前工程成员取得最小授权

- **WHEN** 活跃会话在目标工程、空间和资料范围内具备该 route 对应 branch 能力
- **THEN** 系统使用 C06 返回的 actor、工程、单一所需 capability、空间、资料 grant 和策略版本组装请求
- **AND** 版本、证据与审计引用原样传给所属 port

#### Scenario: 客户端伪造授权字段

- **WHEN** 客户端提交额外 capability、其它 actor、其它工程空间、资料 grant 或完整授权上下文
- **THEN** strict HTTP Schema 拒绝整个伪造字段集合，且这些值不参与访问决定
- **AND** 系统只使用 C06 从当前事实签发的最小上下文

#### Scenario: 跨工程目标整体拒绝

- **WHEN** 路径工程、payload 引用、空间、资料或会话成员关系不能证明属于同一获准工程
- **THEN** 系统在读取目标存在性或调用下游前返回统一授权拒绝
- **AND** 不产生部分响应、业务事实、领域事件、Agent 行动或 SSE 事件

#### Scenario: 长连接期间撤权

- **WHEN** SSE 连接建立后账号、成员、空间、资料授权或策略版本被撤销
- **THEN** 下一次耐久事件读取前重新授权失败并终止连接
- **AND** 已撤权后产生的事件引用不会发送给该客户端

### Requirement: HTTP 写命令必须保持 C02 与 C03 幂等语义

每个 HTTP 写命令 MUST 携带非空命令标识和业务幂等键，并把路径工程、闭合命令种类与 strict payload 交给既有 C02/C03 幂等边界。相同工程、命令种类、幂等键与相同有效载荷的串行或并发重试 MUST 返回首次提交的同一逻辑结果；同键不同载荷 MUST 返回不可重试的幂等冲突。HTTP 层不得增加进程内幂等缓存、替换命令身份或在网络重试时重复提交副作用。

#### Scenario: 网络重试返回原结果

- **WHEN** 客户端在响应丢失后以原命令标识、幂等键和相同载荷重试
- **THEN** 系统返回首次提交的结果或等待引用
- **AND** 业务事实、审计、Outbox、复核任务、Agent 任务和工作流运行均不重复

#### Scenario: 并发重复命令只形成一个结果

- **WHEN** 两个 HTTP 请求并发提交相同幂等身份与载荷
- **THEN** 两个调用方观察到同一逻辑结果或一个可安全重试的进行中结果
- **AND** 下游只形成一次业务副作用

#### Scenario: 同键不同载荷冲突

- **WHEN** 调用方复用同一工程、命令种类和幂等键但改变 strict payload
- **THEN** 系统返回稳定、不可重试的幂等冲突及允许披露的原命令引用
- **AND** 不覆盖或重新执行首次命令

#### Scenario: 陈旧版本命令不自动改写

- **WHEN** 命令引用的目标精确版本已被替代或不再可决定
- **THEN** 系统返回稳定的陈旧版本/并发冲突
- **AND** 不把请求静默迁移到当前版本，客户端必须刷新后使用新命令与幂等键

### Requirement: HTTP 错误必须稳定且最小披露

系统 MUST 将 C02 `ModuleErrorV1`、C06 `AccessErrorV1`、请求校验失败和未知传输故障确定性映射到有限 HTTP 状态与版本化安全错误信封。响应 MUST 至少包含稳定错误代码、是否可重试、请求关联标识和允许披露的版本/诊断引用；客户端不得依赖完整文案决定路由。系统 MUST NOT 返回堆栈、SQL、连接串、驱动或模型错误正文、密码、Cookie/token、资料/证据正文、原始 Agent/LLM 响应、内部 SSE、思维链或未授权目标存在性。

#### Scenario: 已知模块错误确定性映射

- **WHEN** 下游返回授权、未找到、陈旧版本、幂等、业务阻断、瞬态、终止或契约不支持错误
- **THEN** HTTP 状态、稳定代码和 `retryable` 值按同一映射返回
- **AND** 相同错误种类不会因 route 或内部异常文案变化而改变客户端路由语义

#### Scenario: 瞬态错误保留重试身份

- **WHEN** 下游返回可重试瞬态失败
- **THEN** 响应仅返回允许披露的尝试、重试时点/策略和诊断引用
- **AND** 客户端重试仍使用原命令身份、幂等键、版本和工程作用域

#### Scenario: 未知异常安全收口

- **WHEN** route、序列化或下游调用抛出未分类异常
- **THEN** 系统返回终止性或暂时性通用传输错误及请求关联标识
- **AND** 内部异常对象、正文和敏感参数只进入受控诊断路径，不进入响应或普通日志

### Requirement: SSE 必须从耐久订阅游标恢复

系统 MUST 为获授权运行提供只读 SSE 入口，并只通过 C02 `ProjectionPortV1.subscribe` 取得与该运行关联的耐久 `DomainEventRefV1` 序列。路径 `runId` MUST 使用精确 `WorkflowRunRefV1.reference` 的无填充 canonical `base64url(JSON.stringify({entityId,versionId}))` 编码；服务端 MUST 解码、strict 校验并重新编码对比，禁止从裸实体 ID合成版本或按 Identifier 允许的分隔字符拆分。每个业务事件帧 MUST 使用领域 `eventId` 作为 SSE `id`，携带事件契约版本、运行引用和领域事件引用；连接 MUST 接受标准 `Last-Event-ID`，并可接受与其一致的显式起始游标。重连后 MUST 只发送游标之后的获准事件，重复读取由 `eventId` 幂等收口，不得使用仅存在于 API 进程内的序号。（横切 RI-S62～RI-S65；RA-S5～RA-S7）

#### Scenario: 精确运行引用无损往返

- **WHEN** 客户端把包含分隔符或非 ASCII 字符的运行实体标识与精确版本按 canonical 规则编码后订阅
- **THEN** 系统无损还原同一 `WorkflowRunRefV1` 并传给 `ProjectionPortV1.subscribe`
- **AND** 非 canonical、带 padding、缺失/额外字段或无法解码的路径值在授权与订阅前返回契约错误

#### Scenario: 从头订阅运行事件

- **WHEN** 已获 `projection.subscribe` 授权的调用方订阅一个运行且未提供游标
- **THEN** 系统按耐久顺序发送当前可见事件引用并继续等待后续事件
- **AND** 每个业务帧的 SSE `id` 等于其领域 `eventId`

#### Scenario: 断线后恢复

- **WHEN** 客户端以最后已处理的 `Last-Event-ID` 重连
- **THEN** 系统将该值传为 C02 `afterEventId` 并从下一条获准耐久事件继续
- **AND** API 重启或进程内状态丢失不会使已提交事件无法重放

#### Scenario: 两个游标冲突

- **WHEN** `Last-Event-ID` 与显式起始游标同时存在但值不同
- **THEN** 系统在打开事件流前返回不可重试的契约错误
- **AND** 不猜测较新游标、不跳过事件

#### Scenario: 未知或不属于运行的游标

- **WHEN** 投影端无法证明游标属于目标运行或可按当前权限继续
- **THEN** 系统返回安全的陈旧/未找到/授权错误并要求客户端重新查询运行状态
- **AND** 不从其它运行或工程拼接事件

### Requirement: SSE 必须有界并避免敏感信息泄露

SSE 连接 MUST 发送标准 `text/event-stream`、禁止不适合流式响应的缓冲，并使用不含业务数据的注释心跳维持连接。订阅轮询、单次批量、帧大小、心跳间隔和连接空闲时间 MUST 有固定上限；写入背压、客户端断开、服务关闭或授权失败 MUST 停止后续读取并清理资源。流中只能出现闭合事件引用与安全错误事件，不得出现命令入口、原始 Outbox 行、内部日志、证据正文、模型响应、Agent 思维链或未授权对象。

#### Scenario: 空闲连接发送安全心跳

- **WHEN** 已授权连接在一个心跳周期内没有新事件
- **THEN** 系统发送不带业务 payload 的 SSE 注释心跳
- **AND** 心跳不推进 `Last-Event-ID` 游标

#### Scenario: 慢客户端触发有界收口

- **WHEN** 客户端持续无法消费数据并达到冻结背压或连接上限
- **THEN** 系统停止读取更多事件并关闭连接
- **AND** 已提交事件仍保留在耐久投影中供客户端从最后确认游标恢复

#### Scenario: 客户端断开释放资源

- **WHEN** 客户端关闭连接或请求被中止
- **THEN** 系统停止订阅循环、心跳计时器和待处理写入
- **AND** 不取消工作流、Agent 任务或回滚已入库业务事实

#### Scenario: 流中发生错误

- **WHEN** 已打开流在后续订阅中遇到可安全披露的错误
- **THEN** 系统发送一个不带业务游标的闭合错误事件后终止连接
- **AND** 内部错误正文和无权事件引用不会写入流

### Requirement: 复核、审计与有界 Agent 不得通过 HTTP 旁路

C07 复核请求、类型化决定和追溯查询 MUST 只调用 `ReviewAuditPortV1`；C08 Agent 启动、恢复、取消和交互写命令确认 MUST 只调用 `AgentTaskPortV1`。HTTP 层 MUST NOT 提供直接修改复核状态、审计、Agent 预算/策略/候选、工作流检查点或领域事实的通用入口。交互 Agent 写命令在 C08 确认前不得执行，人工决定不得越过目标版本和确定性校验；预警与处置入口不得绕过已入库风险评估记录。（RA-S5～RA-S7）

#### Scenario: 类型化人工决定经 C07 提交

- **WHEN** 获授权复核者提交与当前复核任务类型和目标版本匹配的决定
- **THEN** HTTP 层调用 C07 `decideReview` 并返回其幂等结果引用
- **AND** 不直接改工作流状态、候选或审计表

#### Scenario: 陈旧复核决定被拒绝

- **WHEN** 调用方提交已替代任务或目标版本的复核决定
- **THEN** C07 的陈旧版本结果原样映射为不可重试 HTTP 冲突
- **AND** HTTP 层不把决定转移到新版本或生成替代决定

#### Scenario: 交互 Agent 命令等待用户确认

- **WHEN** C08 交互任务产生写命令提案但用户尚未确认
- **THEN** HTTP 查询/SSE 只能显示等待确认及提案引用
- **AND** 不提供跳过确认、扩大授权或直接执行提案的 route

#### Scenario: Agent 策略或预算越界

- **WHEN** 请求试图通过 HTTP 改模型、提示、工具白名单、预算、冻结输入或任务类型化增量
- **THEN** strict route 和 C08 共同拒绝请求
- **AND** 不创建替代任务、基线正式结果或未审计副作用

### Requirement: 版本、证据与审计引用必须跨传输保持可追溯

HTTP 和 SSE MUST 原样保留既有请求/结果中的工程、实体身份、精确版本、命令/查询/运行/任务/复核、证据定位、授权策略和审计引用，不得用展示字符串、当前版本或数据库行替换。无资料正文权限的调用方只能取得 C06/C07/投影明确允许的定位、脱敏摘要和引用；传输层不得自行扩充、反查或缓存正文。API 请求日志 MUST 只记录低基数 route、request/command/query/run 标识、工程、结果类别、HTTP 状态、耗时和允许披露的错误码，不记录 payload dump 或敏感正文。

#### Scenario: 查询结果保留历史版本

- **WHEN** 客户端查询历史风险、评估、预警、处置、复核、Agent 或运行结果
- **THEN** 响应保留下游返回的精确版本和因果引用
- **AND** 不自动替换为当前版本或复制另一模块拥有的事实

#### Scenario: 无正文权限时仍可安全追溯

- **WHEN** 调用方可查看结论和证据定位但无来源资料正文权限
- **THEN** 响应只含授权投影给出的定位、脱敏摘要和引用
- **AND** SSE、错误、日志、OpenAPI 示例和审计活动均不泄露正文或其存在性细节

#### Scenario: 请求关联不代替业务审计

- **WHEN** 一个命令成功产生事实、审计和 Outbox，或 C07/C08 形成任务事实
- **THEN** HTTP request id 只作为诊断关联信息返回和记录
- **AND** route 日志或 SSE 发送记录不得冒充 C03/C06/C07/C08 的耐久审计事实

### Requirement: OpenAPI 与上传边界必须来自当前 HTTP 契约

系统 MUST 提供可机器读取的 OpenAPI 文档，且命令、查询、会话、SSE 路径、请求/响应媒体类型、认证要求、幂等 header、稳定错误和 route 版本 MUST 从与运行时相同的闭合路由元数据派生。文档不得包含凭据、真实业务正文、未经授权的示例或第三方内部结构。本 change MUST NOT 提供业务文件上传、multipart 暂存或通用二进制入口；未登记上传请求必须在读取或缓冲正文前拒绝。

#### Scenario: 运行时与 OpenAPI 路由一致

- **WHEN** 验证者对比派生 OpenAPI 与实际注册 route
- **THEN** 每个已登记 route 的方法、路径、媒体类型、认证和结果族一致
- **AND** 不存在只在文档或只在运行时开放的业务 route

#### Scenario: OpenAPI 不复制领域 Schema

- **WHEN** C02/C06 请求或结果 Schema 被用于 HTTP route
- **THEN** 文档引用同一契约来源的派生描述或明确的传输投影
- **AND** 不维护另一套风险、评估、复核或 Agent 字段清单

#### Scenario: 未实现上传入口被早期拒绝

- **WHEN** 客户端向 C09 route 提交 multipart、二进制或未登记上传路径
- **THEN** 系统在落盘、缓冲或领域调用前返回不支持的媒体类型或不存在
- **AND** 不创建临时文件、工件引用、资料事实或处理任务

### Requirement: C09 必须保持 C10 消费边界

系统 MUST 将 C09 限定为 API platform：提供可由后续 C10 消费的 HTTP/SSE 契约与无网络监听副作用的应用工厂，但不得实现 React 组件、页面路由、导航、客户端缓存、EventSource 生命周期、权限置灰或任何 Web UI。命令、查询和 SSE 契约 MUST 可由真实 HTTP 注入测试独立验收，不要求启动开发服务器、Worker 或浏览器。

#### Scenario: C10 可独立消费 API 契约

- **WHEN** 后续 Web shell 使用发布的 route/OpenAPI 元数据调用 C09
- **THEN** 它只需提交会话、工程、声明的空间/资料引用、命令/查询身份、业务 payload 与 SSE 游标
- **AND** 不需要了解数据库、Outbox、C06/C07/C08 内部表、模型协议或领域实现

#### Scenario: API 工厂不启动监听或后台任务

- **WHEN** 测试或部署组合根创建 API 实例
- **THEN** 工厂只注册显式注入的依赖和 route
- **AND** 不自动监听端口、运行迁移、启动 Worker、轮询 Outbox 或创建 Web UI

### Requirement: HTTP 壳层必须登记唯一的预警确认入口

系统 MUST 在既有闭合业务路由清单中登记 `POST /api/v1/projects/:projectId/commands/warning-response.acknowledge`，使用预警处置 `acknowledge` 分支的精确请求 Schema、既有记录结果 Schema 与 `WarningResponsePortV1.record` 唯一分派。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；能力映射与禁止的并行入口见场景。

HTTP 请求 MUST 只接受既有 v1 命令传输信封字段及 `{ warningRecordRef, warningResponseTaskRef }` strict payload；操作者、工程和版本化授权上下文 MUST 在服务端由会话 Cookie、路径工程、闭合 branch 与已声明空间/资料范围组装，客户端不得提交或覆盖。HTTP 层原样传递与返回公共信封和结果联合，不得自行读取或改变预警、任务、评估或处置事实；授权失败与目标不存在对无权调用方 MUST 不可区分。

#### Scenario: C26 或 C34 通过公共 HTTP 入口确认预警
- **WHEN** 获授权客户端向 `warning-response.acknowledge` 路由提交合法 v1 命令信封及预警/任务精确引用 payload
- **THEN** HTTP 壳层组装服务端拥有的工程、操作者与最小授权上下文，并只调用 `WarningResponsePortV1.record` 一次
- **AND** 成功响应只包含公共结果联合声明的确认状态与精确引用

#### Scenario: strict HTTP 边界先于授权和领域调用拒绝伪造输入
- **WHEN** 请求包含客户端提供的操作者、授权上下文、能力、工程覆盖、风险解除/任务关闭字段、未知 kind 或其它契约外字段
- **THEN** HTTP 壳层在授权和预警处置 port 调用前拒绝请求
- **AND** 不产生确认、审计、事件、通知或其它副作用

#### Scenario: 路由登记、授权能力和 OpenAPI 保持同源
- **WHEN** 验证者检查运行时路由清单、活动 port 路由、branch-capability 映射与生成的 OpenAPI
- **THEN** `warning-response.acknowledge` 仅出现为既有 v1 command 路径，绑定 `acknowledge` domain kind、`warning-response.record` 能力和预警处置 `record` 方法
- **AND** 不存在只在文档、只在运行时或绕过闭合路由清单的确认入口
- **AND** 路由所需能力 MUST 从 `warning-response.acknowledge` 的公共 branch-capability 映射取得，不得增加专用 handler、第二套路由表或平行确认入口

#### Scenario: HTTP 重试不建立第二套幂等状态
- **WHEN** 客户端以相同命令标识、业务幂等键和 payload 重试确认，或复用同一业务幂等键提交不同引用
- **THEN** HTTP 壳层把请求交给既有公共幂等边界并原样映射其重放结果或不可重试冲突
- **AND** HTTP 层不缓存、合并、改写或重复执行确认命令
- **AND** HTTP 层 MUST 原样传递命令标识、业务幂等键、发起时间和 payload，并原样校验/返回公共结果联合

### Requirement: C32 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记七条只读 query branch，每条 MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位，不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（横切 RI-S1～RI-S6；RA-S1～RA-S7）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 七条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口
- **AND** 七条 branch 精确为 `engineering-data.context-read`、`engineering-data.source-catalog`、`engineering-data.monitoring-catalog`、`engineering-data.read-result`、`knowledge-modeling.governance-read`、`knowledge-modeling.retrieval-result`、`projection.result-read`，能力位只取 `engineering-data.read`、`knowledge-modeling.read`、`knowledge-modeling.retrieve`、`projection.query`

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C32 只读分支必须复用既有传输信封与失败形态

七条只读 branch 的 HTTP 请求 MUST 只接受既有 v1 查询传输信封字段（schemaVersion、requestedSpatialScopeRefs、requestedSourceVersionRefs、queryId、requestedAt 与 strict payload）；操作者、工程与授权上下文 MUST 由会话 Cookie、路径工程与闭合 branch 在服务端组装，客户端不得提交 actor、capability 或授权字段。成功响应原样返回公共结果联合；失败 MUST 使用既有 `HttpErrorV1` 形态，授权失败与目标不存在对无权调用方保持不可区分，不得因新分支引入新的错误码、第二套信封或正文旁路（如文件下载、任意 URL 取数）。（横切 RI-S14、RI-S61～RI-S65）

#### Scenario: 客户端提交越权字段被拒

- **WHEN** 请求包含 actorId、authorization、capability 或契约外字段
- **THEN** HTTP 层在调用下游前以契约无效失败，不触达端口

#### Scenario: 无权与不存在不可区分

- **WHEN** 无权调用方与目标不存在两种情形分别请求同一 branch
- **THEN** 两者得到相同状态码与同形错误体，响应差异不可用于枚举工程内对象

### Requirement: C33 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记五条只读 query branch：`risk-identification.run-list`、`risk-identification.run-read`、`risk-identification.record-catalog`、`risk-identification.record-read`、`review-audit.queue-read`。每条 branch MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位（`risk-identification.read`、`review-audit.read`），不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（RI-S5～RI-S6）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 五条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C33 只读分支必须复用既有传输信封与失败形态

C33 五条只读 branch MUST 使用既有 v1 查询信封（schemaVersion、requestedSpatialScopeRefs、requestedSourceVersionRefs、queryId、requestedAt、strict payload）和原路由/能力映射。运行与风险详情允许精确对象引用或无版本实体身份的互斥选择，其身份解析仅限识别所属对象，不开放任意 kind/路径/SQL/工件读取；成功继续使用所属公共结果并保全精确版本与已登记头部。操作者、工程和授权由安全 Cookie、路径工程及闭合 branch 在服务端组装，客户端不得提供主体、能力或授权。所有者从登记恢复完整目标空间与来源，客户端选择器不是授权或补齐历史范围的前置。失败继续沿 `HttpErrorV1`，无权与不存在保持同形，不新增错误码或第二套信封。运行时与 OpenAPI MUST 消费同一严格输入/结果 Schema，正式部署和浏览器组合使用真实所属读实例；原五条 branch 激活规则不变，不增分支、角色或能力。（RI-S14、RI-S5～RI-S6）

记录详情的 `riskMechanismContext` MUST 与风险正文一同通过共享 strict 结果 Schema 传输，ready 携精确知识发布引用，unavailable 携原安全 ModuleError；局部上下文失败不把已成功的正文 HTTP 响应改成整页失败。精确机理正文仍由原知识读面授权，不新增 HTTP 路由或客户端授权字段。

#### Scenario: 客户端提交越权字段被拒

- **WHEN** 请求含 actorId、authorization、capability、任意对象类型、选择冲突或其它契约外字段
- **THEN** HTTP 在调用下游前以既有契约失败拒绝，不触达端口

#### Scenario: 无权与不存在不可区分

- **WHEN** 无权调用方与目标不存在两种情形分别请求同一 branch
- **THEN** 得到同形安全错误，不可据响应枚举工程内目标；真实技术故障保留其错误语义

#### Scenario: ID-H-S01 两种合法选择贯通正式接缝

- **WHEN** 真实会话分别按精确引用与单实体身份请求运行/风险详情，未提供历史来源选择器
- **THEN** 原 branch、所属读面与 OpenAPI 允许对应互斥输入，服务端按登记范围执行当前权限，成功响应携精确引用；浏览器和正式部署不使用临时 resolver 或空实现

#### Scenario: ID-H-S02 身份与工程只能由边界确定

- **WHEN** 请求试图同时提交两种目标、替换路径工程、伪造主体/授权或给未知 HTTP branch
- **THEN** 输入无效或所属当前授权失败，不改读另一个对象、不激活清单外路径，不增加业务事实

### Requirement: HTTP 提供安全 Cookie 当前会话查询

系统 MUST 在系统路由目录和 OpenAPI 中提供 `GET /api/v1/session`，通过既有安全 Cookie 查询当前会话并返回既有会话元数据 Schema。该路由无请求体，不接受客户端会话身份或 Authorization header；所有响应必须禁止缓存，不能返回 token 或下发新 Cookie。无有效会话 MUST 返回既有认证失败类别，畸形或重复 Cookie MUST 返回既有契约失败类别，服务端故障保留原技术错误语义。（F-AG-01/02）

#### Scenario: 有效 Cookie 返回正式元数据
- **WHEN** GET 携带有效会话 Cookie
- **THEN** 返回 200 和正式会话元数据，响应禁止缓存且不含 token 或 Set-Cookie

#### Scenario: 无有效会话或 Cookie 形状非法
- **WHEN** Cookie 缺失、对应会话失效，或 Cookie 畸形/重复
- **THEN** 缺失及失效会话返回 401 认证失败，非法 Cookie 返回 400 契约失败

#### Scenario: 自省服务故障保持技术错误
- **WHEN** 服务端会话读取出现暂时存储故障或未知技术错误
- **THEN** 返回既有 503 或 500 错误信封，不冒充匿名或认证成功

#### Scenario: OpenAPI 与实际会话路由一致
- **WHEN** 调用方读取 OpenAPI 并调用会话自省
- **THEN** 描述包含相同 GET 路径、Cookie 安全要求和正式响应 Schema，且不声明请求体

### Requirement: C34 只读分支必须进入唯一 HTTP 路由目录

系统 MUST 登记 `POST /api/v1/projects/:projectId/queries/risk-assessment.read` 与 `POST /api/v1/projects/:projectId/queries/warning-response.read`，分别映射独立只读端口、strict 请求/结果与既有同名能力。运行路由与 OpenAPI MUST 从同一目录派生，未注入端口时不激活。客户端只提交既有查询传输信封及闭合 payload，工程/主体/授权由服务端组装；不增加能力枚举、错误码、通用执行入口或传输信封。（RA-S1～RA-S7）

处置子记录定位 MUST 作为原 `warning-response.read` 内的闭合只读操作公开；请求只接受已声明种类的精确对象与可选任务引用，版本缺省仅沿已有对象自身版本解析。HTTP 不自行反查跨域数据、不接收任意 kind／路径／SQL，不把来源权限或任务存在性错误变成独立成功。正式部署与浏览器宿主 MUST 注入同一所属读实现。

#### Scenario: 注入与未注入保持一致
- **WHEN** API 分别注入或未注入两个只读端口
- **THEN** 运行路由及 OpenAPI 同步出现或缺席，对应操作只调用声明端口

#### Scenario: 契约越界或无权
- **WHEN** 请求包含客户端授权/主体字段、未知操作、超界分页或跨工程引用
- **THEN** 返回既有 400 或不可枚举授权/不存在失败
- **AND** 不读取正文或调用写端口

#### Scenario: WR-H-S01 精确定位保持原查询边界
- **WHEN** 有效会话提交合法子记录定位，或当前来源权限已失效
- **THEN** 前者按原只读端口返回精确配对／已证明独立形态，后者沿原同形拒绝
- **AND** 不新增 HTTP 旁路、业务回执或客户端授权字段，技术故障不伪装为未关联

### Requirement: C34 校准治理命令必须复用唯一命令路由目录

系统 MUST 登记 `warning-response.calibration-review-outcome` 与 `warning-response.calibration-governance-draft` 两条命令分支，映射独立校准治理端口与既有 `warning-response.record` 能力。端口未注入时路由与 OpenAPI 不激活；客户端只提交既有命令信封和精确建议/决定载荷，服务端签发单分支授权，领域所属模块分别核对下游权限与真实决定。（RA-S7）

#### Scenario: 目录与单分支签发一致
- **WHEN** 两条命令经真实会话请求
- **THEN** 请求只调用对应校准用例，入口授权精确绑定本次命令和分支
- **AND** 不使用建议创建分支代签、不改变会话签发模型

#### Scenario: 两条治理分支分别校验成功结果
- **WHEN** 所属端口返回与本次治理分支不匹配的成功结果
- **THEN** HTTP 结果边界按该分支的闭合结果 Schema 安全失败
- **AND** 不以包含两类结果的宽联合放行错误分支结果

### Requirement: C35 业务窄读必须进入唯一闭合路由目录

系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、复核活动窄读和报告窄读端口，复用既有 `agent-task.read`、`review-audit.read`、`projection.export` 能力。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

#### Scenario: 注入与路由文档同源
- **WHEN** API 注入或不注入某个 C35 只读端口
- **THEN** 对应路由和 OpenAPI 同时存在或缺席，成功只调用该公共端口，未知操作及多余字段早期拒绝

#### Scenario: 无权或不存在同形
- **WHEN** 无权调用方读取存在或不存在的任务、复核/审计主题或报告
- **THEN** 返回同形安全失败，不泄露引用或敏感参数

### Requirement: C35 管理与健康路由必须保持系统授权和业务授权分离

系统 MUST 在同一系统路由目录登记 Cookie 管理身份读取、strict 管理目录/命令和有界健康快照入口。管理请求不能接受 actor、角色、管理授权引用或自造能力；服务端以当前会话调用 C06 系统管理证明，再分派原管理端口。健康和部署元数据仅允许当前管理员且使用显式注入的安全提供者，不启动探测循环、任意远程请求或 shell。所有响应禁止缓存，未注入能力不出现在 OpenAPI。

#### Scenario: 原管理命令真实执行
- **WHEN** 当前管理员提交合法命令、预期版本和幂等身份
- **THEN** HTTP 层补入服务端管理授权并只调用对应 C06 端口，错误沿既有安全信封返回

#### Scenario: 越权与缺少提供者
- **WHEN** 普通用户调用系统入口，或服务端没有健康提供者
- **THEN** 前者在查询任何状态前拒绝，后者不激活路由且不返回伪健康结果

### Requirement: 精确对象读取与分页使用业务必要输入

HTTP MUST 沿用当前会话、闭合路由和原请求信封。精确查询及报告读取的来源范围由所属服务端解析，客户端只提供对象引用、分页及业务参数；目录和新业务输入仍按明确筛选处理。合法游标 MUST 不受额外 512 字符门槛阻断，请求大小、页大小、结构和所属查询检查保持。

#### Scenario: 已有报告直接读取

- **WHEN** 当前合法会话按精确引用读取报告，未重建历史来源选择
- **THEN** 服务端按实际来源检查当前权限并正常返回，客户端不能提交授权决定

#### Scenario: 合法长游标续页

- **WHEN** 服务端生成的合法游标超过 512 字符但请求在既有大小上限内
- **THEN** 结果序列化及下一页请求均正常完成

#### Scenario: 非法输入仍在边界拒绝

- **WHEN** 请求超限、游标结构不符或属于另一查询
- **THEN** 明确失败，不返回跨范围内容

### Requirement: 恢复命令支持显式识别准备引用

HTTP MUST 在现有workflow.resume-run命令中按共享strict Schema接收identification-preparation-ready原因及精确identificationPreparationSnapshotRef，保留workflowRunRef、expectedStateVersion、当前会话、workflow.resume能力及原模块结果。不得接收客户端主体/授权、准备正文、替换来源或父因果字段。

#### Scenario: 恢复原因进入原工作流端口

- **WHEN** 当前会话提交合法显式准备恢复命令
- **THEN** 沿原路由和可信信封调用WorkflowPort，由服务端核验后决定推进或失败，不据HTTP受理宣布业务成功

#### Scenario: 非法恢复字段或无当前权限

- **WHEN** 缺少准备引用、类型错误、存在额外字段，或当前会话无效/缺少恢复能力
- **THEN** 沿既有HTTP错误契约拒绝，不调用领域推进逻辑

### Requirement: 完成准备命令只接收精确任务引用

HTTP MUST 提供engineering-data.complete-identification-preparation命令，strict payload仅完整agentTaskRef，沿原commandId、幂等身份、当前真实会话及engineering-data.freeze能力校验，交给既有EngineeringDataPortV1.freeze。不得由客户端注入主体、授权、清单/结果、策略或父运行；成功继续使用identification-preparation结果形状。

#### Scenario: 合法完成命令路由

- **WHEN** 当前会话具备能力且提交合法精确任务引用
- **THEN** 新命令身份和受权主体进入完成准备分支，返回领域正式结果

#### Scenario: 非法字段或无当前会话

- **WHEN** payload含额外字段、缺少完整任务引用，或当前会话无效
- **THEN** 原HTTP契约拒绝请求，不调用准备完成逻辑

### Requirement: 适用规则集正式HTTP组装

系统 MUST 将knowledge-modeling.assemble-applicable-rule-set暴露为同源POST命令，复用strict信封、会话和治理权限，payload与公共窄命令一致。不得接受actor、授权、规则成员或人工决定自述；成功、等待和失败使用标准模块结果。

#### Scenario: HTTP请求分派与当前权限

- **WHEN** 当前会话提交合法精确组装请求或无权请求
- **THEN** 前者进入正式组装端口，后者在端口副作用前拒绝，确定性组装成功直接返回正式派生发布，内容审核仍沿原人工入口

### Requirement: 资料原件HTTP必须具有独立受权二进制通路

系统 MUST 提供精确sourceVersionRef的JSON元数据查询及同源GET原件路径，复用当前会话和engineering-data.read能力。成功二进制响应 MUST 在当前业务入口检查后按C04受控字节流发送，使用正确媒体/长度、安全文件名、no-store及nosniff，受版本化并发/暂存/字节/时间预算控制。不得以通用工件、路径、外链或Range绕过校验。

#### Scenario: 原件预览与保存

- **WHEN** 当前有权用户查询原件并请求inline或attachment
- **THEN** 返回同一登记版本的实际字节，下载名来自受权元数据并安全处理，不产生转换或业务写入

#### Scenario: 内容读取中断

- **WHEN** 读取开始前撤权、I/O失败、超限或客户端断连
- **THEN** 不提供伪成功正文，清理该请求暂存，保留正确错误与原预算

### Requirement: HT-R1 工程入口能力呈现必须与会话及业务授权分离

系统 MUST 通过同源、安全 Cookie 保护的独立只读入口提供 `platform/local-identity-project-authorization` 定义的当前工程能力呈现。请求只能指定工程，不接受 actor、角色、能力、授权上下文或来源集合；响应只含版本、工程、能力枚举与策略引用，不签发授权凭据。原会话自省形状、领域查询、SSE 与管理身份接口保持不变；目标能力呈现未注入时不得以空能力成功或静态角色镜像代替。浏览器只能把结果用于入口呈现，正式请求沿原分支当前授权。（RI-S14；RA-S1～RA-S7）

#### Scenario: HT-S01 Cookie 工程能力请求

- **WHEN** 当前有效工程成员通过合法工程路径读取自身入口能力
- **THEN** 响应按共享严格 Schema 校验，不含 token、授权上下文或来源权限，原会话自省仍为原形状

#### Scenario: HT-S02 伪造输入及不可用接缝

- **WHEN** 请求试图提供 actor／角色／能力字段、跨工程身份，或能力接缝不可用
- **THEN** 分别按原边界返回契约错误、授权拒绝或技术不可用，不执行领域查询、不返回假空集合

### Requirement: PJ-H-R1 工程工作区接缝必须闭合且正式装配

系统 MUST 为工程上下文修订/精确读取、工程访问维护和接入记录读取登记有限的版本化 HTTP 接缝，复用所属公共 Schema、Cookie 认证、当前授权、安全错误和既有确认/幂等语义。当前 actor、会话和授权只由服务端注入，路径工程必须匹配业务目标；不得公开部署脚本、任意工件读取、文件系统或自由命令入口。工程开通沿原系统管理入口，不要求伪造当前工程；工程访问维护不能借管理端口扩大系统管理员的业务权。新端口必须在正式部署和真实浏览器组合根接通，端口缺席不返回成功空结果；OpenAPI 必须与已激活路由一致。（RI-S14；RA-S1）

#### Scenario: PJ-H-S01 生产接缝与OpenAPI一致

- **WHEN** 同版 API、Web 和正式工程所有者已经装配
- **THEN** 有效 Cookie 可按严格公开载荷完成工程维护与读取，返回所属精确回执，OpenAPI 包含同一已激活操作；管理开通无需当前工程

#### Scenario: PJ-H-S02 非法输入与拒权不产生副作用

- **WHEN** 请求伪造主体/授权、提供任意路径/工件、未知分支/额外字段、跨工程引用或无当前权限
- **THEN** 按原契约或授权边界拒绝，不执行领域操作、不披露目标、不产生业务写入或成功回执

#### Scenario: PJ-H-S03 缺端口与技术异常

- **WHEN** 所需生产端口未接通或所属读取失败
- **THEN** 装配或请求明确失败，Web 显示安全不可用/故障并保留合法重试，不以空数组、静态结果或跳过关键验收计作通过

### Requirement: WR-H-R1 任务关闭必须进入唯一正式命令目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/commands/warning-response.close-task`，绑定公共 `close-task` 分支、既有 `warning-response.record` 能力、预警处置记录端口及 strict 请求／结果 Schema。运行时路由、Web 分支与 OpenAPI MUST 同源；端口未注入时不可伪装为可用。Cookie、同源、请求大小、当前工程／空间／来源授权、安全错误、命令身份及幂等语义沿既有边界。HTTP 只分派领域关闭，不自行改状态或创造解除事实。（RA-S7）

#### Scenario: WR-H-S02 正式关闭与安全重试
- **WHEN** 当前有权会话向关闭路由提交原命令信封和合法精确任务／原因，或响应丢失后原样重试
- **THEN** 所属领域用例返回同一新 closed 引用，运行时与 OpenAPI 描述一致
- **AND** 不重复关闭、不覆盖当前版本、不引入第二套幂等缓存

#### Scenario: WR-H-S03 伪造输入或缺失端口
- **WHEN** 请求附带 actor、授权、自由字段、客户端状态，或者记录端口未注入
- **THEN** 非法请求在领域调用前拒绝，未注入入口不激活且不出现在 OpenAPI
- **AND** 无权和不可见目标保持原同形拒绝，不泄露数据库或私有闭环正文

### Requirement: SD-H1 搜索与待办必须正式接入唯一 HTTP 目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search` 和 `POST /api/v1/projects/:projectId/queries/review-todo.read`，分别绑定搜索与待办专用只读端口、公共 strict 请求／结果以及既有 `projection.query`、`review-todo.read` 能力。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口能力代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

#### Scenario: SD-H-S01 正式 Cookie 查询与 OpenAPI
- **WHEN** 当前会话通过两个已装配的合法入口读取搜索或待办
- **THEN** 服务端组装原查询信封并只分派所属只读端口，结果保持来源状态、精确版本及游标；运行时和 OpenAPI 一致

#### Scenario: SD-H-S02 非法输入和缺失端口
- **WHEN** 输入伪造主体／授权、跨工程、未知类型、超界分页、契约外字段，或所需端口未接通
- **THEN** 沿原错误边界拒绝或不激活，不调用写端口、不泄露未授权存在性、不以假空成功补齐；技术异常保留可识别的失败语义

### Requirement: 文件接入具有专用有界传输接缝

系统 MUST 为资料文件接入提供同源 Cookie 保护的专用端点，使用共享 strict Schema、明确字节与格式限制，并由唯一系统路由目录生成实际路由和 OpenAPI。客户端只提交文件、业务元数据、精确工程/空间修订与命令标识，不得提供主体、授权、存储位置或内部服务地址。服务端 MUST 复用原工程数据写授权、工件存储、资料版本登记及指定可见权限，保留幂等、审计和安全错误。

#### Scenario: FU-S04 同源确认上传保持幂等

- **WHEN** 有效会话从同源提交合法文件并以相同冻结命令重试
- **THEN** 返回同一资料版本，不重复创建交付或扩大权限；同键异载荷拒绝

#### Scenario: FU-S05 非法和越权请求被拒绝

- **WHEN** 请求跨源、匿名、未改密、超限、伪造主体或授权，或引用未获准工程/空间
- **THEN** 按现有安全错误拒绝，不登记可读资料；不存在与无权目标不产生外部差异

#### Scenario: FU-S06 端口激活与运行文档一致

- **WHEN** 上传端口已装配或未装配
- **THEN** 实际端点和 OpenAPI 同时出现或缺席，其请求和结果使用同一 Schema；普通 JSON 命令上限保持

### Requirement: 资料处理命令只消费获准资料及部署配置

系统 MUST 提供受同源Cookie保护且与OpenAPI同源激活的处理视图和命令接缝。请求只含精确资料版本、确认的策略/转换版本和命令身份；主体、原件、媒体类型及运行配置由服务端解析。处理 MUST 使用原写授权、转换和清洗模块，保持同键重放、冲突、审计和安全失败；不得扩大来源范围或在未装配时冒充成功。

#### Scenario: SP-S05 处理边界与重放

- **WHEN** 合法命令重复、同键异载荷、陈旧确认、跨工程/来源、匿名或伪造内部字段进入处理接缝
- **THEN** 分别返回同一结果、冲突、版本错误或原安全拒绝；无效输入不读取正文、不新增可用资料

#### Scenario: SP-S06 缺配置如实拒绝且契约一致

- **WHEN** 查询处理就绪或提交未装配的解析/清洗动作
- **THEN** 视图按真实装配说明原因，命令拒绝；端点和OpenAPI同时出现或缺席，格式使用同一strict Schema
