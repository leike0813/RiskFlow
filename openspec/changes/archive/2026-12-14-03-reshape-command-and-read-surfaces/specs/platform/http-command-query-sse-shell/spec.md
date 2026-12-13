## ADDED Requirements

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

分支路由信封 MUST 接受可选单元参数 `unit`，其形状为业务侧空间引用与工程侧工序引用；工程侧工序引用 MUST 使用版本化引用 `EngineeringProcessRefV1`（kind `engineering-process`），其实体与版本语义由评估单元与绑定能力承接。单元参数表达业务范围，`requestedSpatialScopeRefs` 表达授权范围，两者 MUST NOT 互相替代，单元参数 MUST NOT 扩大可见范围。按单元落位的写命令（启动识别、冻结识别与评估输入、发起评估、执行评分、提出处置建议、登记执行与反馈、提交校准建议、补充现场事实与修正及四个审批动作）MUST 携带单元参数；业务读面（识别运行与记录目录、评估读面、预警与处置读面、监测目录、决定队列、投影查询与看板）MUST 按单元过滤且缺省视为全部；资料与治理读面 MUST 不按单元过滤；助手只可在授权内跨范围读取，已有交互写命令 MUST 经用户确认并绑定实际业务范围，原任务回应、取消和续办沿冻结范围。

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

## MODIFIED Requirements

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

### Requirement: C35 业务窄读必须进入唯一闭合路由目录

系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、审计与决定队列窄读和报告窄读端口，复用既有「读工程业务事实」、「读审计与追溯」、「导出报告」动作。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

#### Scenario: 注入与路由文档同源
- **WHEN** API 注入或不注入某个 C35 只读端口
- **THEN** 对应路由和 OpenAPI 同时存在或缺席，成功只调用该公共端口，未知操作及多余字段早期拒绝

#### Scenario: 无权或不存在同形
- **WHEN** 无权调用方读取存在或不存在的任务、决定队列/审计主题或报告
- **THEN** 返回同形安全失败，不泄露引用或敏感参数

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

### Requirement: 复核、审计与有界 Agent 不得通过 HTTP 旁路

复核任务请求与类型化复核决定不再是对外机制；审计、追溯查询与批准证明 MUST 只调用 `ReviewAuditPortV1`；C08 Agent 启动、恢复、取消和交互写命令确认 MUST 只调用 `AgentTaskPortV1`。HTTP 层 MUST NOT 提供直接修改审批状态、审计、Agent 预算/策略/候选、工作流检查点或领域事实的通用入口，也 MUST NOT 提供复核任务请求、类型化复核决定或复核队列的通用入口。交互 Agent 写命令在 C08 确认前不得执行，人工决定不得越过目标版本和确定性校验；预警与处置入口不得绕过已入库风险评估记录。（RA-S5～RA-S7）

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

## REMOVED Requirements

### Requirement: 恢复命令支持显式识别准备引用

**Reason**: `workflow.resume-run` 随内嵌工作流转为系统自动，不再是对外 operationId，本 Requirement 所约束的 HTTP 命令面已不存在。

**Migration**: 显式识别准备引用改由工作流内部步骤与所属领域能力承接；对外恢复只经 `agent-task.resume-task` 等动作命令，`workflow.resume-run` 分支标识保留为内部凭据与落库标识，历史行不改写。

### Requirement: SD-H1 搜索与待办必须正式接入唯一 HTTP 目录

**Reason**: `review-todo.read` 端点删除、待办入口改由读动作判据推导，本 Requirement 的双入口登记与标题不再成立。

**Migration**: 由新 Requirement「SD-H1 搜索必须正式接入唯一 HTTP 目录」承接搜索入口；待办入口的呈现判据归待办与入口判据能力承接。
