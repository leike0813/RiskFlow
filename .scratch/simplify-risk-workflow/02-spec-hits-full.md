# change 02 完整命中（32 能力位标识 + 旧角色名 + 能力位措辞）

命中 Requirement 75 条。

## data/agent-cleaning-and-partial-availability/spec.md

### [29] data-cleaning 任务只使用版本化只读领域工具
- L35: - **WHEN** 清洗准备已形成冻结清单，且服务端授权来源可为同一发起者、工程、空间和资料范围签发 `agent-task.start-task` 的当前有效授权
- L36: - **THEN** 生产组合根通过 C06 取得仅含 `agent-task.start` 能力的授权上下文，并以该上下文调用既有 `AgentTaskPortV1.startTask` 创建 `embedded/data-cleaning` 任务
- L37: - **AND** 系统不复用、扩写或伪造原 `engineering-data.freeze` 上下文，不新增公共命令字段或第二套运行时；授权签发或 C08 启动失败时不创建可运行任务，并分别保留 C06 安全审计与 C08/C03 已可靠成立的失败证据

### [223] 已完成清洗任务支持当前授权下独立完成准备
- L225: C15 MUST 提供complete-identification-preparation冻结分支，仅接收精确完整agentTaskRef，并使用新命令当前engineering-data.freeze授权。系统 MUST 验证原发起人/工程一致、真实completed任务、冻结清单/策略及正式结果匹配，当前空间/资料权限、C04消费完成和原覆盖校验通过后复用原摘要形成唯一准备快照；不得重新发起清洗或以过期原授权执行。已有快照在当前复验后返回，新的完成命令单独审计；并发与重投 MUST 不重复快照或inputs-ready。事件继续保留真实完成命令及可验证原父运行因果，不新增任意父运行输入。

## domain/calibration-suggestion-and-governance-loop/spec.md

### [141] 校准草案继续受既有知识治理约束
- L143: C29 创建的修订 MUST 保持未发布状态，并继续接受 C16 的知识修订校验、独立复核、发布、停用和回滚规则。C29、校准 Agent 和校准建议复核人 MUST NOT 直接发布、覆盖或回滚 C18/C19 正式定义，也不得修改历史评估、P/C、矩阵结果、偏差事实或人工决定；任何后续生效必须由具备当前权限的人通过既有知识治理命令显式完成。（RA-S7）

### [208] 校准任务在当前获准范围内沿原偏差续办
- L227: - **AND** 运行可按精确引用读回已登记的建议和公共偏差记录，复核人能读取当前权限覆盖的建议

## domain/engineering-context-source-registry/spec.md

### [8] 工程与空间区段业务上下文只通过不可变修订演进
- L14: - **WHEN** 获授权的工程风险管理员为 C06 已开通且有效的工程提交完整业务上下文

### [139] 登记、修订与查询遵守授权幂等和原子审计边界
- L141: 系统 MUST 在任何目标存在性读取、业务写入或正文读取前调用 C06 `verify` 校验精确工程数据分支、工程、空间和资料授权。仅将 C25 当前来源授权引用定位为来源版本的委托窄读 MUST 复验其原 `risk-assessment.read` 分支和原调用身份，结果只限当前已验证授权范围。每个写能力 MUST 使用 C03 `(projectId, commandKind, idempotencyKey)` 和 strict 载荷摘要；同键同载荷返回原结果，同键异载荷失败。业务事实、当前指针、C07/C03 只追加审计、命令收据和适用 Outbox 事件 MUST 在一个本地事务提交；事件仅含精确引用，不含正文。（RI-S14）
- L170: - **THEN** C11 在定位前复验原 queryId 与 risk-assessment.read 分支，不以新的未配对身份或客户端授权声明代替 C06 验证

## domain/module-interfaces-events-workflows/spec.md

### [233] Agent 与人工复核使用不同引用和决定边界
- L243: - **WHEN** 复核人对仍可决定的目标精确版本提交已声明决定

### [358] 预警确认必须以独立的已读接管命令表达
- L360: 系统 MUST 在既有预警处置 `record` interface 中提供 `acknowledge` 写命令分支，strict payload MUST 且只能包含 `warningRecordRef` 与 `warningResponseTaskRef` 两个精确版本引用，并 MUST 沿用公共命令信封的命令标识、业务幂等键、工程、操作者、发起时间和版本化授权上下文；两引用 MUST 属于同一获授权工程和空间，任务精确版本 MUST 归集该预警精确版本。成功结果 MUST 是只含确认状态与两个精确引用的 strict 分支。预警确认只表示工程风险管理员已读并接管已入库生效的预警。系统 MUST NOT 因确认而解除风险、关闭处置任务或改写预警与评估事实，也 MUST NOT 视为建议采纳、现场执行、处置反馈、偏差结论或校准生效；这些 MUST 继续使用各自既有 `record` 分支，`open` 与通知投递语义不变。确认事实、审计与 `warning.warning-acknowledged.v1` 待发布事件 MUST 原子成立。（RA-S6、RA-S7）
- L369: - **WHEN** 工程风险管理员以具备 `warning-response.record` 能力的授权上下文、唯一命令标识和业务幂等键，提交同一工程内仍可确认且相互关联的预警与处置任务精确引用

### [399] 专用只读端口加法式暴露校准批准证明
- L401: 系统 MUST 以 strict Zod Schema 和独立的 `CalibrationSuggestionApprovalProofPortV1` 增加专用校准建议决定证明查询及闭合结果，输入只包含工程、精确 `CalibrationSuggestionRefV1`、精确 `ReviewDecisionRefV1` 和版本化授权上下文；匹配结果必须闭合区分 `approved-for-draft`、`rejected` 和 `returned-for-revision`，且只包含建议、复核任务、决定和决定时间的精确引用，缺失或目标错配结果只包含稳定原因。该加法式端口 MUST 保持现有 `ReviewAuditPortV1`、`requestReview`、`decideReview`、`trace`、知识修订批准证明查询、命令和事件签名不变，并复用既有 `review-audit.read` 能力，不得增加角色、能力或权限枚举。（RA-S7）

### [775] C33 复核队列只读必须携带可决定的精确任务引用
- L781: - **WHEN** 获授权复核人读取队列页

### [794] 评估候选来源授权必须通过所属事实有界继承
- L796: 系统 MUST 由 C11 提供有界窄读取，以 C25 当前读取的原调用身份和 risk-assessment.read 授权复验工程、主体与空间，将当前已验证的来源授权引用定位为精确来源版本，最多 256 项。C25 MUST 仅用这些版本重签每次目录授权并检查空间及来源授权保持或收窄原范围；定位不得读取跨域私表、产生业务写入或增加页面必填字段。（RA-S1；RI-S14）

### [951] C35 报告导出必须沿 C31 与 C04 形成可重放结果
- L953: 系统 MUST 实现已有 `projection.export` 的报告用途：只消费同工程精确登记的 C31 查询结果及已配置的不可变导出策略，按策略固定格式、章节、范围和资源上限，完整读取允许的投影事实并生成 JSON 内容工件。成功只返回真实 `ExportArtifactRefV1`；原内容工件映射、查询/策略/权限关联和生成审计必须耐久，重放复用同一身份。未登记查询、策略缺失、权限漂移、分页/字节超限或工件/审计失败不得成功；报告不更改领域事实、P/C 或现行配置。

### [1250] 原识别等待支持精确Agent失败通知
- L1252: workflow.resume-run MUST 支持strict原因agent-task-failed，仅携带retrieval-review且embedded的精确agentTaskRef。C30 MUST 按当前恢复权限、状态版本及原识别等待转交C24，不构造完成或失败结果引用；父可重试技术失败后仍 MUST 保留原通知并按冻结重试策略恢复原阶段。不得更换任务、重开批次或增加模型额度。

### [1287] 父运行通过显式命令绑定匹配识别准备
- L1289: 系统 MUST 在workflow.resume-run中支持strict原因identification-preparation-ready，仅接收精确identificationPreparationSnapshotRef。C30 MUST 复验当前恢复权限、原主体、预期状态版本及识别准备等待，经C15/C04核验正式准备和完成结果，匹配原工程修订、完整空间/来源集合及已有监测范围。绑定 MUST 是本次命令的新审计事实，原独立清洗因果、冻结图版本、预算和结果保持不可变；父运行只可绑定一个准备引用，沿既有事务、入口快照和LangGraph恢复。

### [1356] WR-I-R1 任务关闭使用闭合命令结果与引用事件
- L1358: 预警处置记录端口 MUST 提供 `close-task` 分支，输入只含公共命令信封、目标任务精确引用及非空原因码，授权沿既有 `warning-response.record`，操作者由服务端确定。成功 MUST 返回闭合的任务关闭结果和新 closed 精确引用；事件 MUST 为版本化任务关闭事实，只携带前驱／新任务引用和原因码，不复制业务正文或任意字段。任务正式 Schema 与状态枚举 MUST 单一来源，不建立第二套处置任务、工作流或确认记录。（RA-S7）

### [1434] UI-Q2 反馈资料必须可从获准目录选择
- L1436: `warning-response.read` MUST 提供 `feedback-artifact-catalog`，每页至多50条已登记反馈用途内容工件的精确引用、登记时间和媒体类型，当前工程与资源授权过滤在分页前完成，续页绑定当前授权。不得列出其它用途或拒权工件。反馈提交继续原命令重新校验，不要求用户编辑内部引用或JSON。

### [1512] GBV3-01 已验收风险独立续办且实机状态可读
- L1528: - **WHEN** 复核人查看一条候选事实，随后切换到该条事实的其他冻结来源

## domain/monitoring-batches-snapshots-features/spec.md

### [190] 精确监测序列修订可按当前授权狭窄读取
- L192: 系统 MUST 提供 C14 的狭窄只读能力，以精确 `MonitoringSeriesRefV1`、工程、调用身份、读取身份、请求时间和 C06 授权上下文读取一个监测序列修订，并在返回前重新校验当前 `engineering-data.read` 工程、空间及基准来源权限。成功结果 MUST 使用 strict Schema，字段集合恰好为场景给出的修订元数据字段，不得包含原始或规范监测值、批次、样本、快照对齐点、特征、来源正文、自由字段或列表查询能力。每次成功读取 MUST 通过既有原子幂等语义只追加命令收据和审计，不得复制或修改序列注册事实。（RI-S14、RI-S21、RI-S43；RA-S1、RA-S5、RA-S6）

## domain/warning-tasks-and-in-app-notification/spec.md

### [120] 确认只记录已读接管并保持精确配对
- L122: 系统 MUST 实现公共 `WarningResponsePortV1.record` 的 `acknowledge` 分支，并严格沿用已归档契约的 payload、成功结果、`warning-response.record` 能力和 `warning.warning-acknowledged.v1` 事件。确认前 MUST 先复验当前 C06 授权，再联合验证预警与处置任务属于同一获准工程和空间、任务精确版本归集该预警精确版本且仍可确认。一次任务归集多个预警时，每个预警与任务配对 MUST 分别确认。（RA-S6、RA-S7）
- L127: - **WHEN** 工程风险管理员以具备 `warning-response.record` 能力的当前授权提交相互关联且仍可确认的预警与任务精确引用

### [166] WR-D-R1 任务关闭必须形成可重放的独立人工事实
- L175: - **AND** 原 open 版本、预警确认、建议、预测、执行、反馈与校准保持原事实；复用warning-response.record能力，但同能力下其它分支不授予关闭权

## identification/graph/spec.md

### [422] 公共父恢复保留完成结果并恢复精确识别等待
- L424: 公共workflow.resume-run的Agent完成结果或复核决定 MUST 经C30传到既有C24.resume，以实际父控制身份、精确子运行引用与当前子运行版本恢复原等待。完整AgentTaskResultRefV1 MUST 与任务快照的completed状态、任务引用、工程/主体、创建任务时的精确子运行父引用和正式resultRef一致；不得以完成通知代替持久化完成事实，不新建任务或改变冻结输入、预算及权限。

## identification/human-review/spec.md

### [8] 识别复核只能作用于精确待处理任务和冻结目标
- L10: 系统 SHALL 只接受同一工程中状态为 `pending`、`reviewType=identification-group` 且任务、目标实体、目标版本和等待运行均精确匹配的复核操作。每次操作 SHALL 使用任务冻结的验证快照、证据快照和复核策略，并在读取目标正文前重新验证 `review-audit.decide-review` 授权；已决定、已替代、错工程、错目标或错版本任务不得被复用或自动改指向当前版本。（RI-S61～RI-S64）

## identification/process-model-mechanism-and-evidence-governance/spec.md

### [157] 编制失败必须进入人工复核而非静默通过
- L182: - **THEN** 组合根分别通过 C06 为 `knowledge-modeling.submit-revision`、`knowledge-modeling.request-review` 签发同工程、同 actor、精确调用身份的授权上下文，C16 再通过公开结构化授权 provider 请求 `review-audit.request-review`
- L189: - **AND** provider 返回的上下文必须绑定同一工程、actor、invocation 及唯一 `review-audit.read` 能力，否则在 C07 读取前关闭失败

## identification/risk-candidate-validation-merge-and-acceptance/spec.md

### [273] 合并嵌入使用正式收口能力
- L275: C22合并嵌入请求、向量工件保存及错误映射 MUST 固定使用risk-identification.finalize；候选生成仍使用risk-identification.run。不得从授权列表任意择取能力、扩权或绕过网关Schema及当前权限复验。

## knowledge/governed-definition-lifecycle/spec.md

### [151] 治理命令遵守授权、幂等、原子审计与最小披露
- L153: 每个治理命令 MUST 在读取目标存在性或产生副作用前通过 C06 校验精确工程和 `knowledge-modeling.govern` 能力；下游调用只能保持或收窄授权。修订、发布/停用事实、C03 命令回执、只追加审计和适用的 C02 领域事件 MUST 原子提交。相同幂等身份与载荷返回原结果，同键不同载荷返回不可重试冲突。日志、错误、审计、事件和查询结果不得复制配置正文、资料正文、模型响应、凭据或内部数据库错误。

## knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md

### [19] C15 清洗结果有界读取
- L21: 系统 MUST 通过精确工程、actor、请求身份、请求时刻、C06 授权上下文和 C08 任务引用读取 C15 已确定性收口的 `DataCleaningResultV1` 及其精确结果工件引用。读取 MUST 在查询目标和重放历史回执前复验当前 `engineering-data.read` 授权，并同时限定工程和任务引用；成功结果只返回 strict 清洗结果与 `resultArtifactRef`，不得返回原始资料正文、任意 C04 读取句柄、自由路径、列表、搜索或“最新结果”旁路。授权无效、actor/工程不符、跨工程、结果缺失、结果工件不可见或任务—结果绑定不一致 MUST 返回同一种不可重试类型化拒绝，且不泄露目标是否存在或差异化原因。读取审计 MUST 只追加；相同请求身份和规范载荷重放 MUST 返回同一结果且不重复追加审计，同一请求身份携带不同规范载荷 MUST 返回不可重试幂等冲突。

### [236] 评估依据发布集合成员的有界读取
- L238: 系统 MUST 由 C19 提供一个只接受精确 `AssessmentBasisReleaseSetRefV1`、C06 授权上下文和标准请求幂等身份的狭窄读取入口；请求不得另带调用方可伪造的 `projectId`、`actorId`、名称、列表或 latest 选择器，工程与 actor 只能来自当前 C06 验证结果。入口 MUST 在查询集合或历史回执前按当前事实复验授权上下文及 `knowledge-modeling.read` 能力，只允许读取同一工程已物化的不可变评估依据发布集合；成功结果 MUST 是顶层 strict 判别联合，形状、成员字段与排序固定为场景声明。

## platform/electron-https-client/spec.md

### [70] 桌面验收独立绑定同次运行与导出查询
- L72: 桌面验收 MUST 从同份functional配置观察的唯一正式workflow.start-run回执绑定运行，从共享URL精确绑定同次risk-overview查询，并核验下载export请求的sourceRef与该查询一致。run-view观察和risk-overview导出分别遵循既有DTO，不得要求risk-overview携带workflowRunRef或用其它查询导出回执替代。

## platform/http-command-query-sse-shell/spec.md

### [143] SSE 必须从耐久订阅游标恢复
- L155: - **WHEN** 已获 `projection.subscribe` 授权的调用方订阅一个运行且未提供游标

### [293] HTTP 壳层必须登记唯一的预警确认入口
- L311: - **THEN** `warning-response.acknowledge` 仅出现为既有 v1 command 路径，绑定 `acknowledge` domain kind、`warning-response.record` 能力和预警处置 `record` 方法

### [321] C32 只读查询分支必须登记在闭合路由清单
- L323: 系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记七条只读 query branch，每条 MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位，不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（横切 RI-S1～RI-S6；RA-S1～RA-S7）
- L328: - **THEN** 七条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口
- L329: - **AND** 七条 branch 精确为 `engineering-data.context-read`、`engineering-data.source-catalog`、`engineering-data.monitoring-catalog`、`engineering-data.read-result`、`knowledge-modeling.governance-read`、`knowledge-modeling.retrieval-result`、`projection.result-read`，能力位只取 `engineering-data.read`、`knowledge-modeling.read`、`knowledge-modeling.retrieve`、`projection.query`

### [350] C33 只读查询分支必须登记在闭合路由清单
- L352: 系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记五条只读 query branch：`risk-identification.run-list`、`risk-identification.run-read`、`risk-identification.record-catalog`、`risk-identification.record-read`、`review-audit.queue-read`。每条 branch MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位（`risk-identification.read`、`review-audit.read`），不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（RI-S5～RI-S6）
- L357: - **THEN** 五条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口

### [410] C34 只读分支必须进入唯一 HTTP 路由目录
- L412: 系统 MUST 登记 `POST /api/v1/projects/:projectId/queries/risk-assessment.read` 与 `POST /api/v1/projects/:projectId/queries/warning-response.read`，分别映射独立只读端口、strict 请求/结果与既有同名能力。运行路由与 OpenAPI MUST 从同一目录派生，未注入端口时不激活。客户端只提交既有查询传输信封及闭合 payload，工程/主体/授权由服务端组装；不增加能力枚举、错误码、通用执行入口或传输信封。（RA-S1～RA-S7）
- L414: 处置子记录定位 MUST 作为原 `warning-response.read` 内的闭合只读操作公开；请求只接受已声明种类的精确对象与可选任务引用，版本缺省仅沿已有对象自身版本解析。HTTP 不自行反查跨域数据、不接收任意 kind／路径／SQL，不把来源权限或任务存在性错误变成独立成功。正式部署与浏览器宿主 MUST 注入同一所属读实现。

### [430] C34 校准治理命令必须复用唯一命令路由目录
- L432: 系统 MUST 登记 `warning-response.calibration-review-outcome` 与 `warning-response.calibration-governance-draft` 两条命令分支，映射独立校准治理端口与既有 `warning-response.record` 能力。端口未注入时路由与 OpenAPI 不激活；客户端只提交既有命令信封和精确建议/决定载荷，服务端签发单分支授权，领域所属模块分别核对下游权限与真实决定。（RA-S7）

### [444] C35 业务窄读必须进入唯一闭合路由目录
- L446: 系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、复核活动窄读和报告窄读端口，复用既有 `agent-task.read`、`review-audit.read`、`projection.export` 能力。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

### [487] 恢复命令支持显式识别准备引用
- L489: HTTP MUST 在现有workflow.resume-run命令中按共享strict Schema接收identification-preparation-ready原因及精确identificationPreparationSnapshotRef，保留workflowRunRef、expectedStateVersion、当前会话、workflow.resume能力及原模块结果。不得接收客户端主体/授权、准备正文、替换来源或父因果字段。

### [501] 完成准备命令只接收精确任务引用
- L503: HTTP MUST 提供engineering-data.complete-identification-preparation命令，strict payload仅完整agentTaskRef，沿原commandId、幂等身份、当前真实会话及engineering-data.freeze能力校验，交给既有EngineeringDataPortV1.freeze。不得由客户端注入主体、授权、清单/结果、策略或父运行；成功继续使用identification-preparation结果形状。

### [524] 资料原件HTTP必须具有独立受权二进制通路
- L526: 系统 MUST 提供精确sourceVersionRef的JSON元数据查询及同源GET原件路径，复用当前会话和engineering-data.read能力。成功二进制响应 MUST 在当前业务入口检查后按C04受控字节流发送，使用正确媒体/长度、安全文件名、no-store及nosniff，受版本化并发/暂存/字节/时间预算控制。不得以通用工件、路径、外链或Range绕过校验。

### [538] HT-R1 工程入口能力呈现必须与会话及业务授权分离
- L540: 系统 MUST 通过同源、安全 Cookie 保护的独立只读入口提供 `platform/local-identity-project-authorization` 定义的当前工程能力呈现。请求只能指定工程，不接受 actor、角色、能力、授权上下文或来源集合；响应只含版本、工程、能力枚举与策略引用，不签发授权凭据。原会话自省形状、领域查询、SSE 与管理身份接口保持不变；目标能力呈现未注入时不得以空能力成功或静态角色镜像代替。浏览器只能把结果用于入口呈现，正式请求沿原分支当前授权。（RI-S14；RA-S1～RA-S7）

### [571] WR-H-R1 任务关闭必须进入唯一正式命令目录
- L573: 系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/commands/warning-response.close-task`，绑定公共 `close-task` 分支、既有 `warning-response.record` 能力、预警处置记录端口及 strict 请求／结果 Schema。运行时路由、Web 分支与 OpenAPI MUST 同源；端口未注入时不可伪装为可用。Cookie、同源、请求大小、当前工程／空间／来源授权、安全错误、命令身份及幂等语义沿既有边界。HTTP 只分派领域关闭，不自行改状态或创造解除事实。（RA-S7）

### [585] SD-H1 搜索与待办必须正式接入唯一 HTTP 目录
- L587: 系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search` 和 `POST /api/v1/projects/:projectId/queries/review-todo.read`，分别绑定搜索与待办专用只读端口、公共 strict 请求／结果以及既有 `projection.query`、`review-todo.read` 能力。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口能力代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

### [658] API-R06 事实复核决定后可调用原恢复命令
- L660: 事实复核续办 MUST 沿原 `agent-task.resume-task` 增加严格载荷 `{agentTaskRef,resumeReason:"user-confirmed",ruleFactReview:{expectedTaskVersion,reviewTaskRef}}`。当前主体、工程及授权仍由服务端固定，只有真实 C07 已决定及原 C08 精确等待匹配才在原事务排队，客户端不提交决定正文或恢复凭据；原 resumeEvidenceRef 与 ruleFactInput 分支保持。

## platform/local-identity-project-authorization/spec.md

### [86] 五个预设角色以闭合能力映射生效
- L88: 系统 MUST 只提供系统管理员、工程风险管理员、复核人、现场处置人员和业务查看者五个预设角色；同一账号可以在不同工程拥有不同角色，并可在同一工程叠加多个工程角色。角色到 C02 `ModuleCapabilityV1` 的映射 MUST 具有不可变策略版本。系统管理员是系统级授予，不得仅因该角色获得任何工程业务能力、空间范围或资料正文权限。（F-PJ-01～03）
- L91: - **WHEN** 一个活跃工程成员在同一工程同时具有复核人和业务查看者角色
- L96: - **WHEN** 一个账号在工程 A 是工程风险管理员、在工程 B 是业务查看者
- L105: #### Scenario: 业务查看者不能写入或借 Agent 越权
- L106: - **WHEN** 业务查看者直接提交写命令或要求 Agent 代其提交写命令

### [110] 工程成员和空间授权范围使用版本化边界
- L112: 系统 MUST 把工程作为业务授权顶层边界。系统管理员开通工程时 MUST 同时创建唯一根空间范围并指定至少一名工程风险管理员；开通动作不授予系统管理员本人业务访问。工程成员修订 MUST 固定角色集合和一个或多个空间范围，空间范围只属于一个工程并形成无环父子树；父范围授予覆盖其有效后代，子范围授予不得扩大到父范围或兄弟范围。移除成员和停用空间范围保留历史引用，新请求立即使用最新有效修订。（RA-S1；F-PJ-01～03）
- L115: - **WHEN** 系统管理员以唯一工程身份和有效初始工程风险管理员开通工程

### [332] AC-R1 聚合入口授权必须独立于来源对象
- L334: 系统 MUST 提供独立 `review-todo.read` 入口能力及闭合分支映射，沿新版本预设角色策略授予四个工程角色；仅系统管理员不新增该能力。入口授权不得隐式授予复核、预警、建议或 Agent 的读取／写入，不要求全部来源权交集，也不得为 reviewer 增授 Agent 能力。现有已交付读面的角色授予 MUST 按实际缺口修正：已有资料目录读取的 reviewer 与 business-viewer 可在原工程、空间、来源权限内读取原件，不扩大来源可见集合；不把原型全 denied 当作生产缺口。CH-2 不提供未实现聚合查询的成功响应或空结果；四来源聚合接口归 CH-9。（RI-S14；RA-S1～RA-S7）
- L338: - **WHEN** 复核人或现场处置人员取得待办入口权
- L339: - **THEN** 除明确补齐的原件读取分支外，原领域能力集合保持，复核人仍无 Agent 读取／启动权，现场处置人仍无经理的采纳／确认／配置写权；查看者仍无业务写权
- L358: - **WHEN** 复核人或业务查看者从资料目录打开已有共享或指定可见资料的原件

### [380] PJ-A-R1 工程访问维护必须复用原管理权限和版本
- L382: 系统 MUST 为工程工作区提供当前工程的有界成员、空间及资料访问读取和原类型化修改入口，保持既有系统管理与工程风险管理员权限边界。账号可选项、成员/角色/范围及来源授权只向当前有权管理者披露，不将全局账号目录开放给普通工程成员；目录每页至多 50 项，当前版本及预期版本来自服务端返回。系统管理员开通工程仍沿原管理端口，无当前工程也可执行，不因开通取得业务读取权。空间授权树、成员角色和资料共享规则不因页面迁移改变，不增加角色、能力或隐式授权。（RI-S14）
- L386: - **WHEN** 仅系统管理员开通工程，或仅工程风险管理员维护自身工程的获准访问范围

### [399] SD-AC1 搜索入口分支必须保持原角色和历史来源
- L401: 系统 MUST 将新搜索入口分支映射到既有投影读能力，并只作为新版本角色策略的工程入口授予工程风险管理员、复核人、现场处置人员和业务查看者；仅系统管理员不获得工程搜索资格。搜索不能授予任一来源、资料、Agent 或领域写权，当前角色与对象范围仍独立裁剪。既有策略身份和历史授权快照 MUST 保持可解析，只用于恢复登记范围，不能作为当前放行凭据；新增无关权限不得使合法历史对象失效，不修改旧行或既有会话元数据。
- L404: - **WHEN** 四个工程角色取得搜索入口，而现场处置人员无资料目录或复核人无 Agent 权

### [419] MA-R01 公共资料与工程业务独立授权
- L420: 系统 MUST 提供可授予业务人员的公共资料维护权限，安装管理员默认具备。已发布且标记库内共享的公共资料对有效登录账号默认可读，不额外授予读取资格、不要求工程；指定范围资料仍检查当前指定范围，工程私有资料仍检查工程及来源权限。公共发布、工程采用及共享分别判权；公共维护不授予工程私有访问。工程风险管理员保留本工程完整职责，不强制双人审批。

## platform/offline-private-deployment-and-operations/spec.md

### [308] 评估功能终态使用所属正式运行详情
- L310: 功能观察器 MUST 支持既有risk-assessment.read的run-read DTO，仅在原runRef与同次启动回执精确一致时读取顶层status，stateVersion作为独立状态版本。完成证明 MUST 包含resultRefs中的assessment-run-result或risk-flow-run-result；辅助阶段、审核和审计引用不得替代正式结果。错运行、错版本、未支持DTO、等待或缺正式结果不得PASS。

### [331] 受控预置登记监测前置配置
- L333: provision MUST 支持以既有strict命令登记监测序列修订与可用性策略，复用当前人类会话及engineering-data.write权限、C03事务/幂等和审计。步骤 MUST 仅接受领域payload，宿主注入命令/主体/工程/授权；报告 MUST 返回精确序列或策略版本引用供后续步骤绑定。领域拒绝、错形或权限失败 MUST 停止，不直写表或猜测策略默认值。

### [461] RGR-DP-01 生产评估入口使用当前工程的精确部署策略
- L467: - **THEN** 各工程评估入口返回自身精确绑定，并可交给该工程既有 workflow.start-run 校验

### [520] 首次工程维护不依赖推理运行配置
- L522: 无工程运行绑定的安装 API MUST 提供现有基础工程业务修订、空间业务修订与有界历史读取。系统管理员开通工程后，初始工程风险管理员 MUST 能按原授权维护自身工程，无需先提供模型、检索数据集或 Agent 策略。基础维护 MUST 保留原版本、幂等、事务和审计，不授予系统管理员工程业务权限。

## platform/review-and-audit-runtime/spec.md

### [9] 系统必须以冻结复核契约创建显式人工复核任务
- L15: - **WHEN** 已获 `review-audit.request-review` 授权的工程风险负责人提交结构有效的复核请求

### [95] 系统必须在每次操作前验证工程授权边界
- L101: - **WHEN** reviewer 持有当前工程且分别绑定 `review-audit.decide-review` 或 `review-audit.trace` 的有效授权上下文
- L107: - **WHEN** reviewer 尝试使用 `review-audit.request-review`

### [241] 批准证明查询必须遵守工程授权与只读边界
- L243: 批准证明查询 MUST 使用映射到 `review-audit.read` 的专用复核审计查询分支，并在读取任务、决定或目标存在性之前通过 C06 校验调用者、工程和版本化授权上下文。查询 MUST 先以工程和精确决定引用约束 C07 自有事实；其它工程中存在的同名引用与完全不存在 MUST 对调用方不可区分。查询 MUST NOT 创建或修改复核任务、决定、拒绝审计、业务审计、命令回执或 Outbox 事件；授权拒绝仍由 C06 安全审计负责。

### [298] 校准批准证明查询必须遵守既有只读授权
- L300: 校准批准证明查询 MUST 复用映射到 `review-audit.read` 的专用复核审计查询分支，并在读取任务、决定或目标存在性之前通过 C06 校验调用者、工程和版本化授权上下文。查询 MUST 先以工程和精确决定引用约束 C07 自有事实；其它工程中存在的同名引用与完全不存在 MUST 对调用方不可区分。查询 MUST NOT 创建或修改复核任务、决定、拒绝审计、业务审计、命令回执或 Outbox 事件，且不得改变既有知识修订批准证明和复核命令签名。

### [317] C35 复核详情与活动读取必须有界且不复制上游正文
- L322: - **WHEN** 获权复核人读取 pending 任务

## platform/unified-bounded-agent-runtime/spec.md

### [309] C35 Agent 任务只读投影必须有界并保留冻结契约
- L311: 系统 MUST 提供工程内有界任务目录与精确详情，复验当前 `agent-task.read` 权限并限制到原任务的获准空间/来源范围。详情 MUST 只返回任务、发起者、父运行、冻结输入/策略引用、公共状态、真实预算台账及上限、安全动作、候选/增量/校验引用与逐项决定、结果和当前提案摘要。系统 MUST NOT 暴露完整授权信封、Worker 租约、数据库行、任意工件正文、模型响应或思维链；不改变现有私有完成结果读与终态失败证据读语义。

## platform/web-shell-interaction-primitives/spec.md

### [8] Web shell 必须按承载就绪启用分组导航
- L10: 系统 MUST 以分组导航组织一级业务入口：简洁视图按固定顺序呈现工作台、工程准备、单元与工序、风险识别、风险评估、处置与反馈、资料库、助手对话八个条目位；完整视图在同一顺序之后追加机理与规则治理、成员与授权、审计与追溯三个条目位。条目位 MUST 仅在其规范承载已交付时渲染；未交付承载 MUST NOT 注册路径或渲染入口。入口资格沿既有呈现：被判定无权的条目渲染为不可进入的禁用条目并说明所需能力，资格未知时保持可进入，真正的无权由业务读面在服务端判定。助手对话沿 `agent-task.read` 独立判断资格，系统管理仍为辅助入口。导航 MUST NOT 引入权限交集；既有永久旧地址解析 MUST 全部保留。
- L28: - **AND** 助手对话按 `agent-task.read` 独立判断入口资格，系统管理仍不占一级业务导航
- L65: - **THEN** 助手对话条目按 `agent-task.read` 独立判定资格，系统管理仍只作为辅助入口按服务端身份呈现

### [151] 右侧停靠区必须按独立权限组合所属贡献
- L153: Web shell MUST 提供可收起的待办／助手工作双页签停靠区，分别沿 `review-todo.read` 和 `agent-task.read` 独立判断入口权；一方拒绝不隐藏另一方，两者均拒绝才收起。技术不可用须保留获权位置及安全原因，不解释为零事项。停靠只保存开合与活动位置，不缓存业务正文或建立第二套 Agent 会话；聚合入口不替代来源授权。原上下文、证据、版本审计和关联对象 MUST 移至所属页面的可访问贡献，不因移除旧上下文页签丢失；证据定位与脱敏两态不变，任何时候不得经停靠绕取原文。

### [175] 写命令必须经过统一确认原语
- L177: 任何会产生业务事实或外部副作用的 UI 操作 MUST 复用唯一确认控制器和对话框，在提交前显示作用域（工程或真实管理上下文）、目标、精确输入版本、预计事实、外部副作用及所需权限。高影响命令 MUST 额外显式确认；取消、Escape、关闭、路由离开、工程或认证上下文变化不得提交旧确认。控制器 MUST 冻结完整请求信封及载荷，提交中阻止重复提交；可重试失败只重发同一身份和载荷，编辑输入须重新确认并取得新身份。交互 Agent 只绑定 C08 提案并经 `agent-task.confirm-command`；普通命令和系统管理继续使用原所属端口和回执。确认层不得生成业务幂等规则、伪造工程或维护第二套领域状态。（RI-S6／RI-S14；RA-S1～RA-S7）

## platform/workflow-package-governance/spec.md

### [24] 管理员发布全局工作流版本
- L35: - **WHEN** 普通成员、工程风险管理员或已撤权账号访问管理内容

## quality/evaluation-and-browser-acceptance/spec.md

### [89] C36 页面查询投影必须有界且只追加
- L91: 系统 MUST 由 C36 自有投影在既有 `projection.query` 上仅增加 `quality-evaluation` 查询类型：输入为按项目修订、页大小不超过 50 的列表选择器，或精确 C04 报告引用选择器；输出保留 `queryResultRef`，可附加 `qualitySummaries` 与 `nextCursor`，每项摘要字段闭合为场景声明的字段集合，不得含领域正文或任意筛选字段，原查询类型的语义与形状不变。投影只能消费所属模块公开接口及正式事实引用，正文仍由拥有方保存；服务端 MUST 使用当前会话签发的最小工程授权，并在返回前复验工程、空间和资料可见性，无权、跨工程或不存在目标统一拒绝且不可枚举，正文无权时只返回获准定位摘要。相同事件/报告重放不得重复追加，更新报告必须产生新版本而不覆盖历史。（RI-S6；RA-S5～RA-S7）

## web/agent-audit-and-operations-ui/spec.md

### [108] 统一复核详情必须保持五类决定的原语义
- L113: - **WHEN** 复核人打开识别、知识、规则冲突、处置或校准任务
- L117: - **WHEN** 复核人选择获准的识别修正候选并确认

## web/engineering-and-knowledge-ui/spec.md

### [122] 工序模型页必须呈现已发布模型与证据定位
- L124: 工序模型页 MUST 经 `knowledge-modeling.governance-read` 读取当前发布的工序模型版本，呈现工序节点（含输入/输出描述与状态参数）、装备部件、构件与三类依赖关系（时间先后、资源依赖、受力依赖），节点提供证据定位入口；五个必含工序节点 MUST 有覆盖核对呈现。模型未发布时 MUST 显示治理空态而非样例模型。（RI-S3）

### [319] PJ-R2 工程开通及成员资料访问必须沿当前授权
- L321: 工程开通 MUST 与既有系统管理使用同一表单及六项管理命令，不新增系统管理员业务特权。成员、空间及资料访问维护 MUST 使用原预设角色、当前授权范围和精确预期版本；选择器只列可管理的真实对象，不要求用户手输既有账号、空间、资料或版本标识，不将全局账号目录开放给普通工程成员。资料访问仅有工程内共享/指定可见；移除成员或收窄资料授权在下一读取生效，历史身份不删除。无管理权但有工程数据读权时，资料和监测仍可独立使用。（RI-S14）

### [414] 工程维护页面应区分缺项和读取故障
- L426: - **THEN** 显示对应技术失败或中性不可访问提示，不声称工程风险管理员缺少角色；拒权仍不披露目标

### [428] 工程资料目录能够从空态接入第一份文件
- L430: 资料目录 MUST 为获准工程风险管理员提供可发现的批量文件接入入口，支持拖放、多选和键盘替代。名称默认文件名，资料类型只用一级固定选项，来源与形成时间等可后补；整批确认后保存耐久草稿并按服务就绪情况自动技术解析，不以展示元数据齐全为前置。正式确认后绑定同一原件及已有解析成果，刷新目录；未配置处理能力时保留真实未解析状态，不把登记回执当处理成功。

### [448] 已登记资料可连续发起解析和清洗
- L454: - **WHEN** 工程风险管理员选中已登记原件并确认重新解析

## web/identification-and-review-ui/spec.md

### [47] 识别运行列表与详情必须呈现真实运行事实
- L49: 识别任务列表 MUST 经 `risk-identification.run-list` 有界分页呈现运行引用、状态、中文阶段、启动者、启动时间、验收/待复核/拒收计数；触发原因仅在登记时存在才显示。用户 MUST 能实际读取后续页，而非只看到有更多数据的说明。详情 MUST 按指定精确运行状态引用直接读取，不依赖列表首页；带版本地址保持同一历史状态快照、不轮询，可显式进入同运行的最新进展。无版本地址 MUST 经所属域窄读同运行最新获权状态，非终态刷新有界且单在途，不写回版本使监控冻在首帧。详情保留头部辅助引用、I0～I9、工序工作项、合并组与验收路由、关联 Agent/复核及结果引用。终态、隐藏、离开或上下文失效停止实时刷新，迟到响应不得覆盖新目标。Agent 失败保留错误码与可重试性，不给跳过、换模型或扩预算入口；已成立事实计数不回退。（RI-S5～RI-S6）

### [96] 关联图页必须只呈现可证明的投影边
- L98: 关联图页 MUST 经原 `projection.query` 的 `association-graph` 与 `projection.result-read` 读取工序、机理、风险及已成立后续关系的精确链边，提供获权主体选择、节点聚焦、分类图例、精确深链与键盘可访问的节点/边浏览。读取和分页 MUST 保持原上限，不全库展开。图谱不再内嵌按工序分组的第二份风险记录列表；图失败时 MUST 显示真实原因及去同工程规范风险列表的入口，不把列表称作成功图谱。主体不可见、边集合越界或来源资格不能证明时失败闭合，不裁切成伪完整图、不编造边，也不为补图写事实。（RI-S6）

### [110] 证据追溯页必须呈现固定追溯链并可穿透
- L112: 证据追溯 MUST 在风险记录详情的 `tab=trace` 中由该记录精确引用发起原 `projection.query` 的 `trace-chain`，再经 `projection.result-read` 有界读取，保持资料段 → 工序节点 → 机理条目 → 风险记录 → 已成立的评估 → 预警 → 建议 → 偏差/校准链；链节点可按授权精确穿透，资料段入口复用证据抽屉与定位/脱敏两态，链尾缺席只按原结果说明。正文成功不等于追溯成功，追溯失败不得抹掉获权正文。旧 `/review-audit/trace` 与已知 `/review/trace` MUST 永久作为解析入口：`subject` 只表示风险记录 ID，有 `version` 时保持该版本，无版本时所属域按当前权限窄解析并替换为 `/identification/records/:recordId?version=:version&tab=trace`；无 subject 到同工程风险列表。有 subject 但无权、不存在、错版或不能定位时 MUST 同形拒绝，不扫描目录首页、不选任意当前对象。迁移保留工程、修订与评估来源选择器；追溯查询始终由当前风险精确引用登记，不接受 URL 注入其它查询结果来替换主体。旧页面正文实现 MUST 与规范详情同版移除。（RI-S6；RA-S5～RA-S7）

### [139] 复核队列必须呈现真实任务并支持原样通过与拒绝
- L141: 复核队列 MUST 作为 `/overview?tab=todo` 中的复核来源区保留原类型／状态筛选、有界续页、多选与合法逐项／批量决定，使用所属队列事实和精确详情；停靠待办仅收 pending，不以其缺项判断历史对象不存在。条目保留完整任务引用、复核类型、由目标确定的标签、提交时间、状态及真实 stale；触发原因仅在已登记时呈现。决定 MUST 使用原类型化 `review-audit.decide-review`，不能把五类任务批准全部等同识别的原样通过；识别六分支及上游精确修正候选沿统一详情。批量仅为原本支持的多个单项命令，各自授权、确认冻结、幂等、事务、审计和结果，部分失败可独立重试；不新建 bulk API。陈旧／已决定／已替代任务禁止覆盖决定，不直接编辑目标正文、正式风险字段或模型置信度。（RI-S6）
- L144: - **WHEN** 获权复核人在总览待办的复核来源区按类型及状态查看后续页

### [155] 运行记录页必须聚合两类有界只读运行事实
- L157: 运行记录页 MUST 聚合呈现两类运行：识别运行（经 `risk-identification.run-list`）与评估/riskflow 链运行（经既有 `projection.query` 的 `risk-overview` 与 `projection.result-read` 的 `run-summary` 条目），条目呈现运行标识、类型、状态、启动时间与操作者，识别运行可跳识别运行详情。页面只读：MUST NOT 提供恢复运行、重试或审计重放入口（属运行运维域）；任一来源失败时对应分组呈现结构化失败原因，不以另一来源结果冒充完整。（RI-S5～RI-S6；RA-S5～RA-S7）

## web/risk-overview-dashboard/spec.md

### [54] OV-R4 待办摘要必须区分对象和实际可执行权限
- L63: - **WHEN** 现场处置人员或查看者能读预警但不能确认预警或决定复核
