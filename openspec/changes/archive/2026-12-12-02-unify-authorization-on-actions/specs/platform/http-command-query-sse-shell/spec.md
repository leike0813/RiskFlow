## ADDED Requirements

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

## MODIFIED Requirements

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

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记七条只读 query branch，每条 MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有动作，不得新增动作枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（横切 RI-S1～RI-S6；RA-S1～RA-S7）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 七条 branch 的路径、请求/结果 Schema、动作与激活状态三者一致，不存在清单外查询入口
- **AND** 七条 branch 精确为 `engineering-data.context-read`、`engineering-data.source-catalog`、`engineering-data.monitoring-catalog`、`engineering-data.read-result`、`knowledge-modeling.governance-read`、`knowledge-modeling.retrieval-result`、`projection.result-read`，动作只取「读工程业务事实」

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C33 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记五条只读 query branch：`risk-identification.run-list`、`risk-identification.run-read`、`risk-identification.record-catalog`、`risk-identification.record-read`、`review-audit.queue-read`。每条 branch MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有动作（「读工程业务事实」、「读审计与追溯」），不得新增动作枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（RI-S5～RI-S6）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 五条 branch 的路径、请求/结果 Schema、动作与激活状态三者一致，不存在清单外查询入口

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中

### Requirement: C33 只读分支必须复用既有传输信封与失败形态

C33 五条只读 branch MUST 使用既有 v1 查询信封（schemaVersion、requestedSpatialScopeRefs、requestedSourceVersionRefs、queryId、requestedAt、strict payload）和原路由/动作映射。运行与风险详情允许精确对象引用或无版本实体身份的互斥选择，其身份解析仅限识别所属对象，不开放任意 kind/路径/SQL/工件读取；成功继续使用所属公共结果并保全精确版本与已登记头部。操作者、工程和授权由安全 Cookie、路径工程及闭合 branch 在服务端组装，客户端不得提供主体、动作或授权。所有者从登记恢复完整目标空间与来源，客户端选择器不是授权或补齐历史范围的前置。失败继续沿 `HttpErrorV1`，无权与不存在保持同形，不新增错误码或第二套信封。运行时与 OpenAPI MUST 消费同一严格输入/结果 Schema，正式部署和浏览器组合使用真实所属读实例；原五条 branch 激活规则不变，不增分支、角色或动作。（RI-S14、RI-S5～RI-S6）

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

系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、复核活动窄读和报告窄读端口，复用既有「读工程业务事实」、「读审计与追溯」、「导出报告」动作。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

#### Scenario: 注入与路由文档同源
- **WHEN** API 注入或不注入某个 C35 只读端口
- **THEN** 对应路由和 OpenAPI 同时存在或缺席，成功只调用该公共端口，未知操作及多余字段早期拒绝

#### Scenario: 无权或不存在同形
- **WHEN** 无权调用方读取存在或不存在的任务、复核/审计主题或报告
- **THEN** 返回同形安全失败，不泄露引用或敏感参数

### Requirement: C35 管理与健康路由必须保持系统授权和业务授权分离

系统 MUST 在同一系统路由目录登记 Cookie 管理身份读取、strict 管理目录/命令和有界健康快照入口。管理请求不能接受 actor、角色、管理授权引用或自造动作；服务端以当前会话调用 C06 系统管理证明，再分派原管理端口。健康和部署元数据仅允许当前管理员且使用显式注入的安全提供者，不启动探测循环、任意远程请求或 shell。所有响应禁止缓存，未注入能力不出现在 OpenAPI。

#### Scenario: 原管理命令真实执行
- **WHEN** 当前管理员提交合法命令、预期版本和幂等身份
- **THEN** HTTP 层补入服务端管理授权并只调用对应 C06 端口，错误沿既有安全信封返回

#### Scenario: 越权与缺少提供者
- **WHEN** 普通用户调用系统入口，或服务端没有健康提供者
- **THEN** 前者在查询任何状态前拒绝，后者不激活路由且不返回伪健康结果

### Requirement: 恢复命令支持显式识别准备引用

HTTP MUST 在现有workflow.resume-run命令中按共享strict Schema接收identification-preparation-ready原因及精确identificationPreparationSnapshotRef，保留workflowRunRef、expectedStateVersion、当前会话、「发起、继续与取消助手任务」动作及原模块结果。不得接收客户端主体/授权、准备正文、替换来源或父因果字段。

#### Scenario: 恢复原因进入原工作流端口

- **WHEN** 当前会话提交合法显式准备恢复命令
- **THEN** 沿原路由和可信信封调用WorkflowPort，由服务端核验后决定推进或失败，不据HTTP受理宣布业务成功

#### Scenario: 非法恢复字段或无当前权限

- **WHEN** 缺少准备引用、类型错误、存在额外字段，或当前会话无效/缺少恢复能力
- **THEN** 沿既有HTTP错误契约拒绝，不调用领域推进逻辑

### Requirement: 完成准备命令只接收精确任务引用

HTTP MUST 提供engineering-data.complete-identification-preparation命令，strict payload仅完整agentTaskRef，沿原commandId、幂等身份、当前真实会话及「冻结识别与评估输入」动作校验，交给既有EngineeringDataPortV1.freeze。不得由客户端注入主体、授权、清单/结果、策略或父运行；成功继续使用identification-preparation结果形状。

#### Scenario: 合法完成命令路由

- **WHEN** 当前会话具备能力且提交合法精确任务引用
- **THEN** 新命令身份和受权主体进入完成准备分支，返回领域正式结果

#### Scenario: 非法字段或无当前会话

- **WHEN** payload含额外字段、缺少完整任务引用，或当前会话无效
- **THEN** 原HTTP契约拒绝请求，不调用准备完成逻辑

### Requirement: 资料原件HTTP必须具有独立受权二进制通路

系统 MUST 提供精确sourceVersionRef的JSON元数据查询及同源GET原件路径，复用当前会话和「读资料正文与原件」动作。成功二进制响应 MUST 在当前业务入口检查后按C04受控字节流发送，使用正确媒体/长度、安全文件名、no-store及nosniff，受版本化并发/暂存/字节/时间预算控制。不得以通用工件、路径、外链或Range绕过校验。

#### Scenario: 原件预览与保存

- **WHEN** 当前有权用户查询原件并请求inline或attachment
- **THEN** 返回同一登记版本的实际字节，下载名来自受权元数据并安全处理，不产生转换或业务写入

#### Scenario: 内容读取中断

- **WHEN** 读取开始前撤权、I/O失败、超限或客户端断连
- **THEN** 不提供伪成功正文，清理该请求暂存，保留正确错误与原预算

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

### Requirement: SD-H1 搜索与待办必须正式接入唯一 HTTP 目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search` 和 `POST /api/v1/projects/:projectId/queries/review-todo.read`，分别绑定搜索与待办专用只读端口、公共 strict 请求／结果以及既有「读工程业务事实」动作。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口动作代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

#### Scenario: SD-H-S01 正式 Cookie 查询与 OpenAPI
- **WHEN** 当前会话通过两个已装配的合法入口读取搜索或待办
- **THEN** 服务端组装原查询信封并只分派所属只读端口，结果保持来源状态、精确版本及游标；运行时和 OpenAPI 一致

#### Scenario: SD-H-S02 非法输入和缺失端口
- **WHEN** 输入伪造主体／授权、跨工程、未知类型、超界分页、契约外字段，或所需端口未接通
- **THEN** 沿原错误边界拒绝或不激活，不调用写端口、不泄露未授权存在性、不以假空成功补齐；技术异常保留可识别的失败语义

## REMOVED Requirements

### Requirement: HT-R1 工程入口能力呈现必须与会话及业务授权分离

**Reason**: 入口呈现改返动作清单，原能力呈现 Requirement 不再成立。

**Migration**: 由新 Requirement「HT-R1 工程入口动作呈现必须与会话及业务授权分离」承接，响应字段由能力枚举改为动作清单。
