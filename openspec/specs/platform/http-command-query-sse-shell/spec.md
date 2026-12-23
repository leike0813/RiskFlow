# HTTP Command Query SSE Shell Specification

## Purpose

为 RiskFlow 提供版本化、服务端授权且可恢复的 HTTP 命令、查询与 SSE 交付边界，使浏览器和受控客户端只能通过既有模块契约访问工程事实、运行、复核、审计与有界 Agent 任务。

## Requirements

### Requirement: 处置任务生成建议命令

系统 MUST warning-response.generate-recommendation 在当前工程和单元授权内接收精确任务版本与可选现场引用，复用处置 Agent 和三项校验。

#### Scenario: 已有预警补齐依据

- **WHEN** 经办人选定已登记现场并发起生成
- **THEN** 同一请求继续原任务，不重评，不自动采纳，越权或错配不生成

#### Scenario: 独立续办后读取预警

- **WHEN** 用户读取一条预警
- **THEN** warning-read 仅在有权且存在与该预警版本匹配的正式建议时返回最新一条的 responseRecommendationRef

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

每个受保护命令、查询和 SSE 连接 MUST 从会话 Cookie、路径中的目标工程、闭合 branch 以及已声明的空间/资料引用构造 C06 人类授权请求。系统 MUST 以 strict HTTP Schema 拒绝客户端提供的 actor、动作、`AuthorizationContextV1` 或 `AuthorizationContextV2`、授权引用或工程外 scope/source grant，由 C06 `authorize` 返回当前最小上下文后再组装 C02 请求；所属 port 仍 MUST 在副作用或正文读取前按 C06 `verify` 语义复验。授权失败与目标不存在对无权调用方 MUST 不可区分。（横切 RI-S14、RI-S61～RI-S65；RA-S4～RA-S7）

#### Scenario: 当前工程成员取得最小授权

- **WHEN** 活跃会话在目标工程、空间和资料范围内具备该 route 对应 branch 所属动作
- **THEN** 系统使用 C06 返回的 actor、工程、单一所需动作、空间、资料 grant 和策略版本组装请求
- **AND** 版本、证据与审计引用原样传给所属 port

#### Scenario: 客户端伪造授权字段

- **WHEN** 客户端提交额外动作、其它 actor、其它工程空间、资料 grant 或完整授权上下文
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
- **AND** 业务事实、审计、Outbox、审批提交与审批决定、Agent 任务和工作流运行均不重复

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

- **WHEN** 已获该分支所属「读工程业务事实」动作授权的调用方订阅一个运行且未提供游标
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

复核任务请求与类型化复核决定不再是对外机制；审计、追溯查询与批准证明 MUST 只调用 `ReviewAuditPortV1`；C08 Agent 启动、恢复、取消和交互写命令确认 MUST 只调用 `AgentTaskPortV1`。HTTP 层 MUST NOT 提供直接修改审批状态、审计、Agent 预算/策略/候选、工作流检查点或领域事实的通用入口，也 MUST NOT 提供复核任务请求、类型化复核决定或复核队列的通用入口。C08 交互 Agent 写命令在 C08 确认前不得执行，人工决定不得越过目标版本和确定性校验；预警与处置入口不得绕过已入库风险评估记录。（RA-S5～RA-S7）

#### Scenario: 类型化人工决定经 C07 提交

- **WHEN** 获授权审批人提交与当前审批点、审批对象类型和对象版本匹配的决定
- **THEN** HTTP 层调用该审批点的决定命令端口、把决定记录交由 C07 承接并返回其幂等结果引用
- **AND** 不直接改工作流状态、候选或审计表

#### Scenario: 陈旧复核决定被拒绝

- **WHEN** 调用方提交已替代审批提交或对象版本的审批决定
- **THEN** 所属审批点决定端口的陈旧版本结果原样映射为不可重试 HTTP 冲突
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
- **THEN** 它只需提交会话、工程、声明的空间/资料引用、可选单元参数、命令/查询身份、业务 payload 与 SSE 游标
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
- **THEN** `warning-response.acknowledge` 仅出现为既有 v1 command 路径，绑定 `acknowledge` domain kind、「确认预警」动作和预警处置 `record` 方法
- **AND** 不存在只在文档、只在运行时或绕过闭合路由清单的确认入口
- **AND** 路由所需能力 MUST 从 `warning-response.acknowledge` 的公共 branch-capability 映射取得，不得增加专用 handler、第二套路由表或平行确认入口

#### Scenario: HTTP 重试不建立第二套幂等状态
- **WHEN** 客户端以相同命令标识、业务幂等键和 payload 重试确认，或复用同一业务幂等键提交不同引用
- **THEN** HTTP 壳层把请求交给既有公共幂等边界并原样映射其重放结果或不可重试冲突
- **AND** HTTP 层不缓存、合并、改写或重复执行确认命令
- **AND** HTTP 层 MUST 原样传递命令标识、业务幂等键、发起时间和 payload，并原样校验/返回公共结果联合

### Requirement: C32 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记五条只读 query branch，每条 MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有动作，不得新增动作枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（横切 RI-S1～RI-S6；RA-S1～RA-S7）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 五条 branch 的路径、请求/结果 Schema、动作与激活状态三者一致，不存在清单外查询入口
- **AND** 五条 branch 精确为 `engineering-data.source-catalog`、`engineering-data.monitoring-catalog`、`knowledge-modeling.governance-read`、`knowledge-modeling.retrieval-result`、`projection.result-read`，动作只取「读工程业务事实」

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C32 只读分支必须复用既有传输信封与失败形态

五条只读 branch 的 HTTP 请求 MUST 只接受既有 v1 查询传输信封字段（schemaVersion、requestedSpatialScopeRefs、requestedSourceVersionRefs、unit、queryId、requestedAt 与 strict payload）；操作者、工程与授权上下文 MUST 由会话 Cookie、路径工程与闭合 branch 在服务端组装，客户端不得提交 actor、capability 或授权字段。成功响应原样返回公共结果联合；失败 MUST 使用既有 `HttpErrorV1` 形态，授权失败与目标不存在对无权调用方保持不可区分，不得因新分支引入新的错误码、第二套信封或正文旁路（如文件下载、任意 URL 取数）。（横切 RI-S14、RI-S61～RI-S65）

#### Scenario: 客户端提交越权字段被拒

- **WHEN** 请求包含 actorId、authorization、capability 或契约外字段
- **THEN** HTTP 层在调用下游前以契约无效失败，不触达端口

#### Scenario: 无权与不存在不可区分

- **WHEN** 无权调用方与目标不存在两种情形分别请求同一 branch
- **THEN** 两者得到相同状态码与同形错误体，响应差异不可用于枚举工程内对象

### Requirement: C33 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记四条只读 query branch：`risk-identification.run-list`、`risk-identification.run-read`、`risk-identification.record-catalog`、`risk-identification.record-read`。每条 branch MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有动作（「读工程业务事实」），不得新增动作枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（RI-S5～RI-S6）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 四条 branch 的路径、请求/结果 Schema、动作与激活状态三者一致，不存在清单外查询入口

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C33 只读分支必须复用既有传输信封与失败形态

C33 四条只读 branch MUST 使用既有 v1 查询信封（schemaVersion、requestedSpatialScopeRefs、requestedSourceVersionRefs、unit、queryId、requestedAt、strict payload）和原路由/动作映射。运行与风险详情允许精确对象引用与无版本实体身份二选一，身份解析仅限识别所属对象，不开放任意 kind/路径/SQL/工件读取；成功使用所属公共结果并保全精确版本与已登记头部。操作者、工程和授权由安全 Cookie、路径工程及闭合 branch 在服务端组装，客户端不得提供主体、动作或授权。所有者从登记恢复完整目标空间与来源，客户端选择器不是授权或补齐历史范围的前置。失败沿 `HttpErrorV1`，无权与不存在保持同形，不新增错误码或第二套信封。运行时与 OpenAPI MUST 消费同一严格输入/结果 Schema，正式部署和浏览器组合使用真实所属读实例；原四条 branch 激活规则不变，不增分支、角色或动作。（RI-S14、RI-S5～RI-S6）

#### Scenario: 风险正文和机理上下文分别呈现

- **WHEN** 服务端传输已获权的风险记录详情
- **THEN** `riskMechanismContext` MUST 与风险正文一同通过共享 strict 结果 Schema 传输，ready 携精确知识发布引用，unavailable 携原安全 ModuleError；局部上下文失败不把已成功的正文 HTTP 响应改成整页失败。精确机理正文仍由原知识读面授权，不新增 HTTP 路由或客户端授权字段。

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

系统 MUST 登记 `POST /api/v1/projects/:projectId/queries/risk-assessment.read` 与 `POST /api/v1/projects/:projectId/queries/warning-response.read`，分别映射独立只读端口、strict 请求/结果与既有同名分支所属动作。运行路由与 OpenAPI MUST 从同一目录派生，未注入端口时不激活。客户端只提交既有查询传输信封及闭合 payload，工程/主体/授权由服务端组装；不增加动作枚举、错误码、通用执行入口或传输信封。（RA-S1～RA-S7）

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

系统 MUST 登记 `warning-response.calibration-review-outcome` 与 `warning-response.calibration-governance-draft` 两条命令分支，映射独立校准治理端口与既有「批准校准」动作。端口未注入时路由与 OpenAPI 不激活；客户端只提交既有命令信封和精确建议/决定载荷，服务端签发单分支授权，领域所属模块分别核对下游权限与真实决定。（RA-S7）

#### Scenario: 目录与单分支签发一致
- **WHEN** 两条命令经真实会话请求
- **THEN** 请求只调用对应校准用例，入口授权精确绑定本次命令和分支
- **AND** 不使用建议创建分支代签、不改变会话签发模型

#### Scenario: 两条治理分支分别校验成功结果
- **WHEN** 所属端口返回与本次治理分支不匹配的成功结果
- **THEN** HTTP 结果边界按该分支的闭合结果 Schema 安全失败
- **AND** 不以包含两类结果的宽联合放行错误分支结果

### Requirement: C35 业务窄读必须进入唯一闭合路由目录

系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、审计与决定队列窄读和报告窄读端口，复用既有「读工程业务事实」、「读审计与追溯」、「导出报告」动作。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

#### Scenario: 注入与路由文档同源
- **WHEN** API 注入或不注入某个 C35 只读端口
- **THEN** 对应路由和 OpenAPI 同时存在或缺席，成功只调用该公共端口，未知操作及多余字段早期拒绝

#### Scenario: 无权或不存在同形
- **WHEN** 无权调用方读取存在或不存在的任务、决定队列/审计主题或报告
- **THEN** 返回同形安全失败，不泄露引用或敏感参数

### Requirement: C35 管理与健康路由必须保持系统授权和业务授权分离

系统 MUST 在同一系统路由目录登记 Cookie 管理身份读取、strict 管理目录/命令和有界健康快照入口。管理请求不能接受 actor、角色、管理授权引用或自造动作；服务端以当前会话调用 C06 系统管理证明，再分派原管理端口。健康和部署元数据仅允许当前管理员且使用显式注入的安全提供者，不启动探测循环、任意远程请求或 shell。所有响应禁止缓存，未注入能力不出现在 OpenAPI。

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

### Requirement: 完成准备命令只接收精确任务引用

HTTP MUST 提供engineering-data.complete-identification-preparation命令，strict payload仅完整agentTaskRef，沿原commandId、幂等身份、当前真实会话及「冻结识别与评估输入」动作校验，交给既有EngineeringDataPortV1.freeze。不得由客户端注入主体、授权、清单/结果、策略或父运行；成功继续使用identification-preparation结果形状。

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

系统 MUST 提供精确sourceVersionRef的JSON元数据查询及同源GET原件路径，复用当前会话和「读资料正文与原件」动作。成功二进制响应 MUST 在当前业务入口检查后按C04受控字节流发送，使用正确媒体/长度、安全文件名、no-store及nosniff，受版本化并发/暂存/字节/时间预算控制。不得以通用工件、路径、外链或Range绕过校验。

#### Scenario: 原件预览与保存

- **WHEN** 当前有权用户查询原件并请求inline或attachment
- **THEN** 返回同一登记版本的实际字节，下载名来自受权元数据并安全处理，不产生转换或业务写入

#### Scenario: 内容读取中断

- **WHEN** 读取开始前撤权、I/O失败、超限或客户端断连
- **THEN** 不提供伪成功正文，清理该请求暂存，保留正确错误与原预算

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

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/commands/warning-response.close-task`，绑定公共 `close-task` 分支、既有「采纳与关闭处置」动作、预警处置记录端口及 strict 请求／结果 Schema。运行时路由、Web 分支与 OpenAPI MUST 同源；端口未注入时不可伪装为可用。Cookie、同源、请求大小、当前工程／空间／来源授权、安全错误、命令身份及幂等语义沿既有边界。HTTP 只分派领域关闭，不自行改状态或创造解除事实。（RA-S7）

#### Scenario: WR-H-S02 正式关闭与安全重试
- **WHEN** 当前有权会话向关闭路由提交原命令信封和合法精确任务／原因，或响应丢失后原样重试
- **THEN** 所属领域用例返回同一新 closed 引用，运行时与 OpenAPI 描述一致
- **AND** 不重复关闭、不覆盖当前版本、不引入第二套幂等缓存

#### Scenario: WR-H-S03 伪造输入或缺失端口
- **WHEN** 请求附带 actor、授权、自由字段、客户端状态，或者记录端口未注入
- **THEN** 非法请求在领域调用前拒绝，未注入入口不激活且不出现在 OpenAPI
- **AND** 无权和不可见目标保持原同形拒绝，不泄露数据库或私有闭环正文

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

#### Scenario: SP-S09 读取本人单份资料待确认任务

- **WHEN** 用户重新打开可读的资料版本，最近匹配该版本、解析和策略的本人单份清洗已经完成且尚无准备快照
- **THEN** 查询 MUST 返回该任务精确引用；其它主体、跨工程、其他输入、无匹配、未完成或已有快照均不得提供该接续入口，提交仍由当前权限与原清洗任务复验

### Requirement: 资料处理按整批来源接续联合清洗

资料处理查询和清洗命令 MUST 支持同工程修订和同业务空间范围的 2～50 份不同资料版本，按当前主体对全部来源授权，沿用单份入口的策略、幂等、审计和安全拒绝。解析命令仍限单份。

#### Scenario: 整批启动或拒绝

- **WHEN** 用户确认一组精确来源、成功解析和清洗策略
- **THEN** 一次冻结全部来源并创建一个正式任务。范围不一致、重复来源、无权、解析不匹配或配置不可用时不得拆分提交或忽略失败项

#### Scenario: 仅接续整批匹配的任务

- **WHEN** 本人查询同工程、同策略、同一组来源及解析的清洗任务
- **THEN** 仅最近匹配的已完成任务尚无快照时可返回待确认引用，不回退或混入监测任务。完成命令复验原任务和全部来源，单份或子集不得完成整批

### Requirement: API-R01 公共资料和工程规则具有类型化入口

系统 MUST 从当前会话取得主体，提供公共资料、工程采用、规则编制及标准监测交付的有界命令查询与OpenAPI。公共读取不要求工程；工程命令仍绑定工程，不接收客户端授权决定、自由路径或通用补丁。

#### Scenario: API-S01 目录与采用分开

- **WHEN** 用户查询公共目录后对工程采用规范
- **THEN** 目录按公共资格分页，采用另检工程权限；无权不披露正文，正式客户端可调用全部入口

### Requirement: API-R02 工程运行事实查询与人工修订具有类型化入口

工程运行事实 MUST 提供有界查询与修订入口，当前用户、工程、时间和授权由服务端注入，请求主体只含领域载荷。查询 MUST 只接受精确事实任务引用，历史复核任务仅沿既有追溯入口只读。候选、校验、manifest、等待、部分结果与完成结果只取该目标登记的真实引用；事实 MUST 按同一不可变 manifest 的 requirements 顺序分页，单页最多50项，未报告的要求仍以 missing 行呈现；来源 MUST 沿该要求冻结来源的目录读取并复验当前阅读者权限，正文或登记值按真实对象返回，失败返回结构化原因码。修订 MUST 使用既有命令身份字段并携带必填理由，只替换同一原候选内请求明确列出的操作，其余保留原候选，manifest 引用与候选版本不变；合并后 MUST 沿同一校验器与同一真实来源重新校验，并在同一事务登记修订记录、审计与回执。修订提交即确认生效，查询与修订 MUST NOT 改变历史审核决定、RI/RA 接纳事务、冻结来源、任务预算或已有工件。

#### Scenario: API-S02 事实与来源按精确目标分页读取

- **WHEN** 用户读取某精确事实任务的运行事实、其要求的冻结来源目录或单个来源
- **THEN** 按该目标登记的 manifest 顺序分页返回事实行与 `totalCount/nextOffset`，每行含原要求、候选操作、已接纳事实与 issue 及校验状态和代码，未报告要求以 missing 行呈现；来源按要求分页返回至多50项，单来源返回真实证据与正文或登记值，不可用时返回结构化原因码；跨工程、撤权或错候选/错manifest/错任务的请求被拒绝，读取不按任务发起者的授权放行

#### Scenario: API-S03 同候选批量修订只替换列出的操作

- **WHEN** 用户对同一事实任务内原候选提交多项事实替换
- **THEN** 服务端确认当前用户有权修订该事实任务且原候选、校验与 manifest 精确匹配，只替换请求列出的操作并保留其余，重复要求项被拒绝；合并后沿同一校验器与真实来源重新校验，越界、错来源、登记观测改值与单位时空错误被拒绝并明确报告的缺项保留；成功后返回修订、修订后候选与校验的精确引用，回执失败不返回成功，同键重投返回原结果而异载荷冲突

#### Scenario: API-S04 修订读取不改变决定与接纳事务

- **WHEN** 用户读取某已登记历史复核任务的决定状态，或某识别/评估运行消费已接纳事实集合
- **THEN** 历史决定按原记录读取，生效修订不等同运行已接纳；RI/RA 仍按各自事务接纳事实，修订与读取都不改变冻结来源、任务预算或已有工件

### Requirement: API-R06 事实复核决定后可调用原恢复命令

事实复核续办 MUST 沿原 `agent-task.resume-task` 增加严格载荷 `{agentTaskRef,resumeReason:"user-confirmed",ruleFactReview:{expectedTaskVersion,revisionRef}}`。当前主体、工程及授权仍由服务端固定，只有真实修订已生效及原 C08 精确等待匹配才在原事务排队，客户端不提交决定正文或恢复凭据；原 resumeEvidenceRef 与 ruleFactInput 分支保持。

#### Scenario: API-S15 续办只接收精确复核和任务版本

- **WHEN** 用户通过原恢复入口提交 ruleFactReview 分支
- **THEN** 服务端按真实修订与原等待返回同任务排队或已登记结果；修订未生效、无权、错引用及陈旧版本拒绝，历史决定和父运行接纳状态不被改写，旧等待仍按其原精确引用恢复

### Requirement: API-R03 资料读取与工程资料命令具有类型化契约

工程采用读取 MUST 由路径固定工程并只使用唯一 `ProjectMaterialAdoptionQueryV1`；公共原件读取 MUST 由路径固定精确原件并只使用唯一 `MaterialDocumentQueryV1`，两者分页上限均为50项，游标绑定查询分支与固定对象。工程资料命令 MUST 复用唯一 `MaterialCatalogMutationCommandV1.action` 的 placement 与解析纠错动作，不复制字段，并只在同一 C03 事务返回精确已登记修订引用。相关 DTO MUST 只有唯一声明位置，core、adapter、HTTP 与 Web 不得复制近似 Schema。本 Requirement 的读取与命令与上传、编制入口分开登记，不因读取接线记为上传或编制任务完成。

#### Scenario: API-S05 工程采用按当前修订与精确历史读取

- **WHEN** 用户分页查询某工程的采用关系，或按 adoptionId 读取指定采用关系
- **THEN** 列表按 adoptionId 稳定排序、每页最多50项，只列各采用关系的当前修订并含 active/withdrawn 状态；单项读取带 revision 时精确返回该历史修订，缺席时返回当前修订；无权与不存在统一拒绝，撤回记录与历史继续可追溯，采用关系不含公共正文

#### Scenario: API-S06 公共原件按精确解析分页读取

- **WHEN** 用户读取某公共原件的 metadata、原始字节、解析历史或指定解析正文
- **THEN** metadata 返回精确原件、资料项、当前信息修订、可选当前成功解析与该原件公共发布；original 返回获权原始字节；parses 返回该精确原件的真实状态历史且不含内部诊断正文；content 必含 parseResultId 与 parseResultVersionId，按块分页每页最多50块并可按 sourceSegmentId、tableId、rowOffset 过滤，游标固定原件、精确解析与过滤参数；解析未成功或不属于该精确原件时拒绝，历史不追随当前解析

#### Scenario: API-S07 工程资料命令复用目录动作并回精确修订引用

- **WHEN** 维护者通过工程资料命令提交 placement 调整或解析纠错
- **THEN** 请求复用唯一目录动作分支而不复制字段；服务端固定工程 owner 后复验旧/新实际空间、expectedRevision、同原件不同成功解析及理由，在同一事务返回 material-placement 或 material-parse-correction 的精确已登记引用，原件重解析不冒充纠错

### Requirement: API-R04 公共批量上传具有闭合契约

公共批量上传 MUST 使用 `/api/v1/material-library/source-imports` 的 GET/POST，由 Cookie 固定当前主体并固定服务端 `ownerScope={kind:"system"}`；请求 MUST NOT 接受 projectId、工程修订、空间、actorId、授权上下文或客户端工件正文引用。唯一 DTO MUST 放在 `contracts/engineering-workspace/document-workspace.ts`，工程 SourceImport 原协议保持，公共批次 MUST NOT 产生 sourceVersion、ingestionRef 或虚构工程对象。批次 MUST 只对创建者的当前公共维护资格开放，资料草稿继续按既有 MaterialReader 规则读取；已撤权账号 MUST NOT 借旧批次或旧回执继续上传、解析或读草稿，原件授权及公共指定范围 MUST NOT 因批次所有权扩大。

#### Scenario: API-S08 公共批次登记草稿并自动解析

- **WHEN** 当前公共维护者创建含 1～50 个文件的公共批次，并为其中一项提交真实原件字节
- **THEN** POST 使用既有 `schemaVersion/commandId/idempotencyKey/issuedAt` 的 `MaterialImportCommandV1`，payload 为严格联合：`create-batch {batchId,files}` 为1～50项，每项为现有 `{itemId,fileName,mediaType,byteLength}` 加 `category:"standard"|"reference"`（默认 reference）及可选 `MaterialMetadataInputV1`，名称缺省取原文件名、documentType 缺省 other，文件大小、类型、批次总量和上传并发沿现有 SOURCE_IMPORT_LIMITS，分类随创建确定、后续沿原资料信息修订且不新增分类转换动作；`stage-file {batchId,itemId,contentBase64}` 沿既有编码、真实字节数和文件类型验证，成功登记未发布公共资料草稿及真实原件并自动安排技术解析，无需先提供业务来源信息或模型配置，返回已登记批次状态而不把排队回执说成解析完成
- **AND** 请求不接受工程、空间或主体自报字段，服务端固定系统归属并沿既有大小、类型和批次限制校验；返回已登记批次状态及实际 materialId/originalRef，排队回执不表示解析完成，公共批次不产生 sourceVersion、ingestionRef 或工程对象，正式公共发布仍由用户沿既有 C07/C16 确认，不增加第二个上传提交或审批步骤

#### Scenario: API-S09 批次查询、失败重试与显式重解析

- **WHEN** 用户分页读取公共批次，重试该批次失败项，或对当前有维护资格的精确公共原件显式发起重解析
- **THEN** GET 使用 `MaterialImportQueryV1` 的 `kind=list`（cursor、limit 默认50最大50）或 `kind=batch`（batchId），结果为 `{kind:"batches",items,nextCursor?}` 或 `{kind:"batch",batch}`；POST 复用上述批次结果，parse-original 返回 `{kind:"parse",parseResult}`，parseResult 使用唯一 `MaterialParseResultV1`；`MaterialImportBatchV1` 复用 batchId/revision/createdAt/updatedAt，items 复用原文件与状态字段并携 category、信息输入、uploaded、error 及实际成立后才出现的 materialId/originalRef/parseResultRef，公共 item 不包含工程来源、空间或整理任务字段，解析历史/正文复用已批准的原件 GET，不增加并行状态真相
- **AND** `retry-items {batchId,expectedRevision,itemIds}` 只重试该批次失败项，已登记原件、成功解析和同键事实保持，不因重试新建资料版次；`parse-original {originalRef}` 从当前部署解析并冻结解析器与策略，返回实际登记的精确 parseResultRef 及真实状态，客户端不能自选模型、解析器或预算

#### Scenario: API-S10 批次失败、重启与撤权不产生伪成功

- **WHEN** 批次登记、原件写入、解析完成、审计或 Outbox 任一步失败，作业重启或租约重领，或创建者公共维护资格被撤销
- **THEN** 批次、原件、解析请求和最终结果分别沿既有事务阶段登记，C04 可留下尚未接纳的预写工件；失败阶段不登记成功状态也不返回该阶段成功回执；同键同载荷读回原事实、异载荷冲突，重启或重领不重复上传或解析
- **AND** 失败解析保留旧成功成果，普通重解析不自动登记纠错或改动工程采用；撤权后不得借旧批次或旧回执继续上传、解析或读草稿，批次所有权不扩大原件授权或公共指定范围

### Requirement: API-R05 工程编制命令与查询具有闭合契约

工程编制 MUST 使用 `POST/GET /api/v1/projects/:projectId/rule-compilation`：POST 复用既有 `RuleCompilationCommandV1` 的原 action 与命令身份字段，并增加两个来源准备分支；GET 以单一 JSON query 传递唯一 `RuleCompilationQueryV1`。当前主体来自 Cookie，工程来自路径，服务端 MUST 按原 action 所需资格、实际 manifest 空间和来源逐项授权。唯一 `RuleCompilationCommandResultV1` MUST 为严格联合 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)`，两者直接复用 contracts/ports 唯一 Schema。列表与单项 MUST 在分页前按真实 manifest 范围检查当前资格，来源正文另复验资料资格；无权与不存在统一隐藏，MUST NOT 返回授权上下文、模型内部思考或整个数据库投影。

#### Scenario: API-S11 编制命令复用原动作并登记真实运行

- **WHEN** 用户提交编制会话、反馈、来源修订、编译、确认发布或人工核查命令，或以选择输入发起准备
- **THEN** create-session、submit-feedback、request-source-revision 先保存实际 manifest/反馈 C04 工件再调用原 store.mutate，不接受客户端代写 artifactRef；prepare-session 以命令 ID 为新会话 ID，prepare-source-revision 要求真实会话、预期修订与理由，两者均由服务端按选择完整形成清单后再走同一原事务；compile-revision 按 sessionId/expectedRevision 调用原 readPreparation，冻结实际 session/manifest/baseDraft/feedback/previousTask，并以命令稳定身份经同一个 WorkflowPort 启动 `project-rule-compilation`，真实 C30 run 作为 C08 parent；confirm-and-publish 调用原 confirmAndPublish 并固定用户选中的精确草稿/条款/评分候选和范围，继续原 C07/C19/C16 原子发布，不新增审批；record-manual-check 复用已接通的真实核查 writer 与证据验证
- **AND** 结果为 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)` 严格联合，成功提交引用会话、发布或核查的真实事实，排队不投影为草稿完成；独立编制策略未配置时编制 action 明确未就绪，基础资料维护、会话/已发布规则读取和既有人工核查继续可用，不注册空任务或合成草稿

#### Scenario: API-S12 编制会话与草稿按精确修订分页

- **WHEN** 用户列出当前获权编制会话，读取精确会话，或按 sessionId/draftRef/section 分页读取草稿
- **THEN** `list` 返回当前获权会话页并按 sessionId 排序；`read-session` 返回唯一 `RuleCompilationSessionV1` 及已登记时才出现的最新 `RuleCompilationRevisionV1`、实际 workflowRunRef/agentTaskRef，失败尝试与有效 currentDraft 分别呈现；`read-draft` 的 section 只取 header/members/clauses/sources/issues/scopes/configuration/findings/changes，header 只含文档身份及各数组计数、不批量返回正文，各页固定 draftRef/section/过滤且不跨修订续页
- **AND** 单页默认50、最大50，cursor 绑定完整选择条件；无权与不存在统一隐藏

#### Scenario: API-S13 来源、差异、覆盖与影响沿精确版本读取

- **WHEN** 用户读取某精确编制修订的来源正文、与冻结基线的差异、条款覆盖或来源影响
- **THEN** `read-source` 从该精确修订 manifest/正文定位来源并以当前读者资格读精确原件/解析，文件返回既有 `SourceDocumentBlockV1` 页，user-supplement 返回原有确认文本；`read-diff` 只对比该修订的精确 baseRevision 或冻结 publicationBase，均缺席才以空基线比较且不读取 current/latest，每条按 kind 区分为成员/条款/来源/覆盖/范围变更，键使用原对象稳定标识并携 change=added/removed/changed、对应唯一 Schema 的 before?/after? 及原已记录理由，不使用任意 JSON Patch 或自由 object
- **AND** `read-coverage` 返回既有 `RuleCoverageV1` 页并保留 unsupported/needs-input/not-applicable 等真实状态；`read-impact` 复用实际 readImpacts 和 `ProjectRuleSourceImpactV1`，保留三级严重性、未解决与历史解决引用；各分支复用会话、修订、规则成员、条款、来源、问题、范围、发布引用、校验和覆盖的唯一 Schema，工程维护权不开放全部公共指定来源，分页前过滤，不返回授权上下文、模型内部思考或全库投影

#### Scenario: API-S14 准备请求不接受内部事实并保持幂等

- **WHEN** 用户提交新会话或来源修订的选择，或同一命令因响应丢失被重投
- **THEN** 唯一选择 Schema MUST 只含 `scopes:ProjectRuleScopeV1[]`、`selectedReferenceMaterialIds:string[]` 与可选 `userSupplements:{sourceId,content}[]`；服务端按实际工程、工序、资料、当前适用性/发布/部署事实形成冻结清单；请求中的目录修订、授权、工件引用或部署策略被拒绝；必需事实或采用规范不完整、来源失效、跨工程/撤权/错空间或目录变化返回稳定业务错误
- **AND** 同键重投返回首次会话与冻结清单，不重新采集覆盖；成功只在 commit 回执后成立，随后由原 compile-revision 启动真实 run

### Requirement: HT-R1 工程入口动作呈现必须与会话及业务授权分离

系统 MUST 通过同源、安全 Cookie 保护的独立只读入口提供 `platform/local-identity-project-authorization` 定义的当前工程动作呈现。请求只能指定工程，不接受 actor、角色、动作、授权上下文或来源集合；响应只含版本、工程、动作清单与策略引用，不签发授权凭据。原会话自省形状、领域查询、SSE 与管理身份接口保持不变；目标动作呈现未注入时不得以空动作清单成功或静态角色镜像代替。浏览器只能把结果用于入口呈现，正式请求沿原分支所属动作的当前授权。（RI-S14；RA-S1～RA-S7）

#### Scenario: 动作呈现只含入口资格

- **WHEN** 有效会话请求指定工程的动作呈现
- **THEN** 响应按共享严格 Schema 校验，只含动作清单与策略引用，不含 token、授权上下文或来源权限
- **AND** 原会话自省仍为原形状

#### Scenario: 未注入时不得伪造

- **WHEN** 动作呈现端口未注入
- **THEN** 该入口不激活且不出现在 OpenAPI
- **AND** 客户端不得以空动作清单或静态角色镜像代替

### Requirement: 对外端点必须只承载动作命令族与读面族

系统 MUST 把对外 HTTP 端点限定为动作命令族与四类读面族。识别三段、评估取值与评分准备、处置三段、合并收口与验收路由、偏差计算、运行启动／恢复／取消与三条运行内部检索 MUST NOT 保留对外 operationId 或 HTTP 路由；其分支标识 MUST 继续作为内部步骤标识、跨模块凭据与落库标识使用，历史行 MUST NOT 改写。`knowledge-modeling.request-review`、`review-audit.request-review`、`review-audit.decide-review`、`review-audit.queue-read`、`review-todo.read` 与 `projection.subscribe` MUST NOT 出现在路由目录与 OpenAPI。每个对外端点 MUST 可由路由元数据唯一判定其所属动作与唯一 port 方法；路由条目 MUST 声明所属动作、请求 Schema 与结果 Schema。

#### Scenario: 内部步骤与系统自动不再是对外端点

- **WHEN** 验证者比对闭合路由目录、OpenAPI 与 122 个 operationId 的归位结果
- **THEN** 识别三段、评估取值与评分准备、处置三段、合并收口与验收路由、偏差计算、运行启动／恢复／取消与三条运行内部检索 MUST NOT 出现在路由目录与 OpenAPI
- **AND** 其分支标识 MUST 仍出现在内部凭据与落库标识中，历史行 MUST NOT 被改写

#### Scenario: 六条端点删除后不再对外

- **WHEN** 验证者检查路由目录、OpenAPI 与客户端调用点
- **THEN** `knowledge-modeling.request-review`、`review-audit.request-review`、`review-audit.decide-review`、`review-audit.queue-read`、`review-todo.read` 与 `projection.subscribe` MUST NOT 出现
- **AND** 复核任务不再是对外机制，人工决定 MUST 只经审批点动作命令提交

#### Scenario: 路由条目声明所属动作与唯一 port 方法

- **WHEN** 验证者检查任一已登记路由条目
- **THEN** 条目 MUST 声明所属动作、请求 Schema、结果 Schema 与唯一 port 方法
- **AND** MUST NOT 存在第二套路由目录

#### Scenario: 发起评估只保留三条动作命令

- **WHEN** 调用方发起一次评估
- **THEN** 只允许 `risk-assessment.initial`、`risk-assessment.reassessment` 与 `risk-assessment.historical-backfill`
- **AND** 运行启动 MUST 由命令处理内部完成，MUST NOT 经通用启动端点暴露

### Requirement: 单元参数必须与授权范围分开表达

分支路由信封 MUST 接受可选单元参数 `unit`，其形状为业务侧空间引用与工程侧工序引用；工程侧工序引用 MUST 使用版本化引用 `EngineeringProcessRefV1`（kind `engineering-process`），其实体与版本语义由评估单元与绑定能力承接。单元参数表达业务范围，`requestedSpatialScopeRefs` 表达授权范围，两者 MUST NOT 互相替代，单元参数 MUST NOT 扩大可见范围。按单元落位的写命令（启动识别、冻结识别与评估输入、发起评估、执行评分、提出处置建议、登记执行与反馈、提交校准建议、补充现场事实与修正及四个审批动作）MUST 携带单元参数；业务读面（识别运行与记录目录、评估读面、预警与处置读面、监测目录、决定队列、投影查询与看板）MUST 按单元过滤且缺省视为全部；资料与治理读面 MUST 不按单元过滤；助手只可在授权内跨范围读取，自由对话直接写须经当前授权与单元校验，不得代办审批。已有 C08 交互写命令 MUST 经用户确认并绑定实际业务范围，原任务回应、取消和续办沿冻结范围。

#### Scenario: 单元接口按真实端口启用

- **WHEN** 按单元启动识别、预检、工序维护或三类绑定的处理端口尚未注入
- **THEN** 相应路由和 OpenAPI 均不暴露。接入后，预检和启动逐单元使用启动识别动作，工序与三类绑定维护要求工程管理动作
- **AND** 预检与启动携带顶层单元与工程修订，资料段和监测序列绑定携带顶层单元与精确来源。工序可先于单元创建，工序与模型节点按精确工序及发布引用绑定。调整与撤销必须指明原绑定修订

#### Scenario: 单元参数与授权范围语义独立

- **WHEN** 调用方同时提交单元参数与授权范围
- **THEN** 服务端 MUST 分别使用两者，授权范围只裁剪可见对象，单元参数只表达业务范围
- **AND** 单元参数 MUST NOT 扩大授权范围，也 MUST NOT 替代授权范围

#### Scenario: 结果落位与跨单元重投

- **WHEN** 同一精确结果已有登记，调用方在不同单元提交或重投
- **THEN** 系统 MUST 拒绝冲突，保持原归属，不得返回异单元成功回执或重复产生业务副作用；历史无登记对象保留可见，首次实际落位与业务提交同事务完成

#### Scenario: 投影先过滤后分页

- **WHEN** 已授权用户读取带单元的运行视图、追溯链、关联图或风险总览
- **THEN** 在游标校验后、分页前按条目必需的版本化引用排除已登记至其它单元的结果；链边核对两端，可选补充引用不改变归属；工程数据委派的资料段、证据和已冻结的监测快照仍按原登记与当前授权读取，不重新按当前单元裁剪

#### Scenario: 写命令按单元落位

- **WHEN** 调用方提交按单元落位的写命令
- **THEN** 请求 MUST 携带单元参数，缺失时 MUST 以契约失败拒绝
- **AND** 落位 MUST 记录在业务事实上，MUST NOT 由授权范围推导

#### Scenario: 业务读面按单元过滤

- **WHEN** 调用方读取业务读面并给出单元参数或省略单元参数
- **THEN** 给出时结果 MUST 按该单元过滤，省略时 MUST 返回全部可见业务范围
- **AND** 资料与治理读面 MUST 不按单元过滤

#### Scenario: 助手读跨范围写绑单元

- **WHEN** 助手任务读取跨范围事实或写入当前范围
- **THEN** 读取 MUST 受当前授权限制，新业务写入 MUST 经用户确认并绑定实际工程、业务空间和工序；切换范围后回应、取消或续办原任务 MUST 复验授权并沿用原任务范围
- **AND** 两者 MUST NOT 通过单元参数扩大授权范围

### Requirement: 审批提交与决定必须经动作命令承载并冻结对象版本

识别验收、评分接受、处置采纳与关闭、校准批准四个审批点 MUST 各自提供批准与退回命令，退回 MUST 携带必填理由；评分接受审批点 MUST 另提供改判命令；提交侧 MUST 提供撤回与重提命令。提交 MUST 冻结目标对象的不可变对象版本，撤回 MUST 只在已提交状态可用，公开重提 MUST 引用已撤回的冻结目标和不同的非空理由，生成新提交版本并保留原撤回记录，决定 MUST 与提交引用及对象版本一致方可成立，不一致时 MUST 返回稳定的陈旧版本冲突。审计 MUST 记录提交人、决定人、对象版本、决定结果、理由与时间。

#### Scenario: 批准与退回命令

- **WHEN** 管理员对四个审批点的待决提交作出批准或退回
- **THEN** 系统 MUST 按所属审批点分派命令并登记决定
- **AND** 退回 MUST 携带理由，缺失时 MUST 以契约失败拒绝

#### Scenario: 提交即冻结对象版本

- **WHEN** 操作员提交待审对象
- **THEN** 目标对象版本 MUST 在提交期间不可变，后续决定 MUST 针对该版本
- **AND** 目标版本已被替代时 MUST 返回陈旧版本冲突

#### Scenario: 撤回后重提产生新提交版本

- **WHEN** 操作员撤回已提交对象并修改理由重提
- **THEN** 撤回 MUST 只在已提交状态可用，公开重提 MUST 引用已撤回的冻结目标和不同的非空理由，生成新提交版本并保留原撤回记录
- **AND** 已撤回的提交 MUST NOT 再接受决定

#### Scenario: 决定与提交不匹配被拒绝

- **WHEN** 决定引用的提交引用或对象版本与已登记提交不一致
- **THEN** 系统 MUST 返回稳定的陈旧版本冲突
- **AND** MUST NOT 转移决定或生成替代决定

#### Scenario: 审计记录五项

- **WHEN** 任一审批决定成立
- **THEN** 审计 MUST 记录提交人、决定人、对象版本、决定结果、理由与时间
- **AND** 审计记录 MUST NOT 被后续决定覆盖

### Requirement: 同一业务事实的读面必须归并为唯一两段式协议

同一业务事实 MUST 只保留一套对外读面。登记与取结果 MUST 统一为两段式：登记返回 `queryResultRef`，取结果 MUST 使用游标且页大小不超过 100。原件读取 MUST 分为元数据与字节两路，工程资料原件元数据 MUST 归入资料正文读面、原始字节 MUST 保留受权二进制通路。工程上下文 MUST 归并为单一读面，监测序列 MUST 归并为单一读面并按单元过滤，检索结果 MUST 只保留 `knowledge-modeling.retrieval-result`，资料导入与材料导入 MUST 按公共库与工程资料的对象层级分开，正文读取 MUST 归入读资料正文与原件一族。风险记录与评估记录对象不同 MUST NOT 合并，命名 MUST 统一到后端口径。被归并端点的历史数据与已登记事实 MUST NOT 被改写。

#### Scenario: 登记与取结果统一为两段式

- **WHEN** 调用方登记一次查询后取回结果
- **THEN** 取结果 MUST 只经统一的结果读取端点，游标与页大小沿既有有界契约
- **AND** 归并前的独立工程数据结果读取端点 MUST NOT 再出现

#### Scenario: 原件元数据与字节分路

- **WHEN** 调用方读取资料原件的元数据与字节
- **THEN** 元数据 MUST 经资料正文读面返回，字节 MUST 经受权二进制通路返回
- **AND** MUST NOT 存在第二套原件字节读取端点

#### Scenario: 工程上下文与监测序列各归一面

- **WHEN** 调用方读取工程上下文或监测序列
- **THEN** 两者 MUST 各经单一读面返回，监测序列 MUST 支持按单元过滤
- **AND** 三条运行内部检索 MUST 不再作为对外读面

#### Scenario: 风险记录与评估记录不合并

- **WHEN** 调用方分别读取风险记录与评估记录
- **THEN** 两者 MUST 保持为不同对象并各自保留精确版本与追溯引用
- **AND** 命名 MUST 统一到后端口径

### Requirement: 新增动作命令必须登记在闭合命令目录

新增的对外写命令 MUST 登记在既有闭合命令目录并复用既有命令信封、幂等边界与授权接缝：`risk-assessment.submit-scoring` 承载提交评分，`warning-response.submit-recommendation` 承载提出处置建议，`risk-identification.supplement` 承载补充现场事实与修正四类（回答业务问题、附记录、表示暂不清楚、提交识别结果修正），系统路由 `riskflow_knowledge-governance-command` 承载系统级知识治理（公共风险机理发布、系统统一指标体系与评估方法的编制发布），`workflow-management-command` MUST 新增 `deactivate` 与 `rollback` kind 承载工作流包停用与回滚。按单元启动识别、启动前只读预检、单元与工序录入及绑定采纳类命令 MUST 作为动作命令族登记并按单元落位。

#### Scenario: 新增命令复用既有命令信封与幂等边界

- **WHEN** 调用方提交新增命令
- **THEN** 命令 MUST 走既有命令信封、幂等键与授权接缝，返回既有模块结果联合
- **AND** MUST NOT 建立平行命令目录或第二套幂等缓存

#### Scenario: 补充现场事实与修正四类共用一个命令

- **WHEN** 调用方提交回答业务问题、附记录、表示暂不清楚或提交识别结果修正
- **THEN** 四类 MUST 由 `risk-identification.supplement` 的 kind 判别承载
- **AND** 每类 MUST 只提交所属种类的必填字段。识别结果修正以 `groupRef`、候选集、校验集及候选引用限定原组，复验后生成新候选及校验结果，不改写原候选，不自动批准

#### Scenario: 工作流包停用与回滚成为独立 kind

- **WHEN** 管理员停用工作流包或回滚到既有发布
- **THEN** `workflow-management-command` MUST 以 `deactivate` 或 `rollback` kind 承载并返回真实登记引用
- **AND** MUST NOT 以发布 kind 或追加默认配置冒充停用或回滚

#### Scenario: 发起评估三条命令不接受部署配置

- **WHEN** 调用方提交 `risk-assessment.initial`、`risk-assessment.reassessment` 或 `risk-assessment.historical-backfill`
- **THEN** 载荷 MUST 含变更输入引用与评估侧理由枚举，`graphVersion` 与 `retryPolicyRef` MUST 由服务端按部署配置解析
- **AND** 运行 MUST 在命令处理内启动并保留既有进入门禁

### Requirement: SD-H1 搜索必须正式接入唯一 HTTP 目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search`，绑定搜索专用只读端口、公共 strict 请求／结果以及既有「读工程业务事实」动作。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口动作代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

#### Scenario: SD-H-S01 正式 Cookie 查询与 OpenAPI
- **WHEN** 当前会话通过已装配的合法搜索入口读取搜索结果
- **THEN** 服务端组装原查询信封并只分派所属只读端口，结果保持来源状态、精确版本及游标；运行时和 OpenAPI 一致

#### Scenario: SD-H-S02 非法输入和缺失端口
- **WHEN** 输入伪造主体／授权、跨工程、未知类型、超界分页、契约外字段，或所需端口未接通
- **THEN** 沿原错误边界拒绝或不激活，不调用写端口、不泄露未授权存在性、不以假空成功补齐；技术异常保留可识别的失败语义

### Requirement: 工程知识修订允许内联首版识别候选包

工程 `knowledge-modeling.submit-revision` MUST 在原工件引用载荷外允许严格的 `{candidatePackage}` 传输载荷，仅接收当前工程工序模型、风险源清单、规范标准库或类比工程案例库领域包，不允许内联派生的检索依据包。服务端从正文提取证据及来源版本，执行同一修订授权，经受控存储登记候选，将精确工件引用及证据交给原治理命令。不得接受客户端指定工件用途、身份、授权或发布决定。系统治理、原引用提交与 HTTP 大小上限不变。

#### Scenario: 按正式候选登记草稿

- **WHEN** 用户在当前工程确认提交合法包
- **THEN** 按命令身份冻结候选工件，按原校验、审计和幂等规则生成修订，返回精确草稿引用，不发布

#### Scenario: 候选类型或来源不合法

- **WHEN** 提交派生检索依据包、请求夹带额外字段、工程不匹配、无修订权限或来源不可用
- **THEN** 不生成修订或发布，结构与权限检查失败时不写候选工件。未通过业务校验的正式候选保留原拒绝证据

### Requirement: 工程知识修订支持评估配置文档及来源

工程修订命令 MUST 接收由严格的单件评估配置文档 candidatePackage 及非空来源 evidenceReferences 组成的传输载荷。服务端按工程修订、来源和权限处理，固定工件用途和媒体，复用正式工件提交契约和领域校验，不改变原工件引用或识别包提交方式。

#### Scenario: 有权登记评估配置

- **WHEN** 用户提交本工程有效候选及来源
- **THEN** 按配置类型登记候选，成功只返回精确修订引用，不发布

#### Scenario: 输入越界

- **WHEN** 类型未知、工程不符、证据为空或用户越权
- **THEN** 不生成修订或发布，不接受客户端指定工件用途、身份或批准信息

### Requirement: 首版评分配置包按原件和结构化候选分别登记

工程知识修订入口 MUST 接收以 candidatePackage 携带的严格首版评分包。服务端从成员绑定取得证据，核对工程、声明来源和当前授权，按原包及结构化规则两个用途保存，正文及每个成员引用本次真实包工件。沿既有治理校验配置、策略和来源，不创建编制任务或自动发布。

#### Scenario: 首版评分包登记

- **WHEN** 用户在当前工程提交无比较基线、来源有效且与已发布配置相符的评分包
- **THEN** 仅生成对应规则修订，保留真实评分包与证据引用

#### Scenario: 非法包不生成规则修订

- **WHEN** 包跨工程、带基线、冒用批准状态、来源未授权或配置未发布
- **THEN** 不生成修订或发布，不接受客户端替换工件身份

### Requirement: 工程配置修订引用原发布
提交评估配置修订 MUST 能携带同工程同类型的原发布引用并交给既有治理流程，保持首版路径和人工发布决定。

#### Scenario: 修订已发布配置
- **WHEN** 管理员选择已发布配置提交新候选
- **THEN** 保留原发布和版本冲突检查，非法引用或撤权不得产生新版本，同一提交重投不重复修订

### Requirement: 工程文件证据定位
工程资料读面 MUST 支持从原件及其冻结解析取得当前账号可读的工程来源版本。

#### Scenario: 打开评估或监测的文件证据
- **WHEN** 用户在工程内请求定位原件
- **THEN** 按当前工程映射、解析所属和正文读取权限返回唯一来源版本，映射不明或无权时不返回来源身份

### Requirement: 核查与续办使用授权运行事实
服务 MUST 从原运行解析人工核查对象、版本和当前等待，仅向获准账号返回可读要求和依据。续办沿用原运行身份和授权检查。

#### Scenario: 提交核查或恢复流程
- **WHEN** 原任务等待核查或依赖的流程版本与部署不一致
- **THEN** 按原任务的冻结引用登记并继续，版本不可用时说明恢复条件，保留已经成立的业务结果，不绕过版本检查或重复执行

### Requirement: 单元续办使用当次已复验的资料授权

部署工作流入口 MUST 在带单元的续办命令授权及原运行引用下执行下游操作，保持冻结资料和当前权限边界。

#### Scenario: 等待条件满足后续办

- **WHEN** 知识准备、现场核查或检索审阅完成，服务端复验冻结来源并签发单元续办命令
- **THEN** 后续读取沿用该命令授权及原运行引用，即使外层请求未携带资料也不丢失已授权来源

### Requirement: 工程助手按当前会话提供有界读写
HTTP MUST 分别登记会话查询、创建、发送、结束和待回应查询。服务端从登录会话解析主体，逐项按原动作重新授权。客户端不得提交模型、执行方式或通用命令载荷。

#### Scenario: 会话权不等于业务权
- **WHEN** 有会话权限的成员请求未授权的工程动作
- **THEN** 不执行，且不披露无权目标是否存在

### Requirement: 发送时逐步显示正文
助手发送 MUST 支持按请求协商的文本增量与受权终态，非流请求保留原结果信封。GET 事件流只传变更引用。禁止传输模型思维链和未授权内容。

#### Scenario: 中途断开与重连
- **WHEN** 用户收到部分正文后停止或断线
- **THEN** 不将片段标记为成功，按原轮次回读实际结果。已提交命令不自动重发，不确定时提示核对

#### Scenario: 生成失败后恢复
- **WHEN** 只读追问失败且用户选择重试
- **THEN** 保留失败记录和原问题，说明能否重试及有无写入，仅重试只读回答

### Requirement: H1 按获权业务身份读取工作

系统 MUST 提供不依赖先选子任务的目录与连续记录，读目录、详情、来源和追问各自复验权限。

#### Scenario: H1.1 有界续页

- **WHEN** 多根同一时间发起或单根超过一页并有新记录插入
- **THEN** 同一边界向前翻页不重不漏，新记录可刷新取得，不扫描全库后在客户端过滤

#### Scenario: H1.2 历史兼容

- **WHEN** 旧任务链接与新根入口指向同一工作，或旧记录缺少可靠关联
- **THEN** 前者归一且旧追问可读，后者保留可授权的原详情，不误归、不开放未知状态追问

#### Scenario: H1.3 隔离

- **WHEN** 换账号、切工程、凭复制的游标或引用访问无权对象
- **THEN** 不泄露标题、正文、数量、引用或工具事实，独立已授权项不受影响

### Requirement: H2 消息与执行凭据可核对

系统 MUST 区分本人输入、模型正文、领域事实、工具活动与命令回执，每轮增量及结束信号绑定原身份。

#### Scenario: H2.1 断线

- **WHEN** 已收到部分增量或命令已提交但客户端未获最终消息
- **THEN** 重连按原身份读取持久结果，禁止把半段文字视为成功或重新执行

#### Scenario: H2.2 证据与失败

- **WHEN** 模型不可用、工具参数错误、来源撤权或模型生成了任意链接
- **THEN** 分别呈现可办理原因，链接只来自获权服务端对象，错误不泄露原始输出，也不以固定文案冒充模型

#### Scenario: H2.3 审计方式

- **WHEN** 有审计读取权的成员检查助手提交和本人直接办理的业务命令
- **THEN** 助手命令保留本人身份并标记助手执行，可核对会话和轮次。未关联的命令不推断执行方式，不公开私有对话或工具参数
