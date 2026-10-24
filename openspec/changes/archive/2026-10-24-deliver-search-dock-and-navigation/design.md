## Context

固定施工基线：`366242a84c6b7d4731be7f384a4fa7c768c145ad`，创建前 clean。CH-1～CH-8 已归档；各 change 原 verification 的工作区／合成取证边界保留，归档不免除本包同版组合回归。`orchestration:doctor` 返回 ok；旧 39-change manifest 的 resumeQueue 仍为 C38 `deliver-mvp-acceptance-and-delivery-evidence`，并非用户指定的 UI CH-9，本包不修改执行图或调度状态。

事实缺口：生产无搜索、待办查询或复核覆盖层；`WEB_NAVIGATION_V1` 仍七项。`review-todo.read` 已授予四工程角色但未装配端口。复核详情已有精确身份窄读和五类型决定；队列全工程载入且 O(n²) 判断 stale。资料目录全量载入后裁剪，风险目录在 LIMIT 后过滤可见性，不能把这些目录循环拼成搜索。Agent 已有唯一 Provider、提案、行动、候选、校验与预算；停靠正文尚未完整消费后三类分页。正式建议只有单任务关系枚举，无工程级未决目录，决定读取为显式 succeeded/failed 联合。

## Goals / Non-Goals

**Goals:** 五类正式对象关键词定位、四来源真实待办、双页签、同一精确复核全屏视图、六导航组合切换及当前权限／历史版本／原命令回归。

**Non-Goals:** 语义／全文分词／模糊检索、知识检索重用、跨工程、原件内容搜索、自动业务命令、额外模型／预算、个人任务分派、逾期优先级、批量新 API、治理写 UI、业务状态变化、依赖／数据库迁移／索引设施、移动适配、部署与 Git 操作。

## Decisions

### D-01 所有权与切片

新增 `web/search-and-dock` 只拥有新搜索、待办组合和验收；shell 拥有六导航、模态／焦点和短生命周期背景；原 web capability 继续拥有复核／Agent／管理。contracts 的 `ports/index.ts` 为新增读 DTO 和分支唯一源，core 新 `search-dock` 子路径拥有两个窄应用用例，来源查询由现有 adapter 所有者实现，组合层不读表。沿 CH-3 的来源授权／错误分离模式，不修改仪表盘口径或 C31 物化投影。

B-3 以其明确列出的五类对象为范围：地图辅助入口四类是摘要，backend 附件“8类”无清单是文字漂移，不新增知识／监测／Agent 搜索类型。采用原知识目录已使用的 SQL `position(lower(keyword) in lower(field)) > 0` 字面子串，不选新索引：现有库没有分词索引，新增索引同步与回填不为本次定位必需；中文、编号及特殊字符按字面处理。搜索不是文档正文搜索，不宣传语义能力。

### D-02 公共请求、结果和边界

沿 `createModuleQuerySchemaV1`／`createModuleResultSchemaV1`，不复制信封。新增 `SearchReadQueryV1Schema`（kind=`search`，branch=`projection.search`）和 `ReviewTodoReadQueryV1Schema`（kind=`todo-read`，branch=`review-todo.read`），各自端口仅 `read(query)`。HTTP payload 是下表的业务字段，outer queryId/requestedAt、空间／来源声明沿原传输信封；actor/project/authorization 由服务端注入。

| 用例 | strict payload | 结果成功体 |
|---|---|---|
| search | `keyword` trim 后 1～100字符；可选 `objectType` 为五个精确 kind 之一；`cursor?`、`retryCursor?` 互斥；`pageSize?` 1～50默认20 | kind=`search`、固定 `asOf`、`items` ≤50、`sources`为本次查询种类对应的闭合键集合（无类型筛选五键齐全，指定类型仅一键）、`complete`、`nextCursor?`／`retryCursor?` |
| todo-read | `source?` 为 `reviews/warnings/commands/recommendations`；`cursor?`、`retryCursor?` 互斥；`pageSize?` 1～50默认20 | kind=`todo-read`、固定 `asOf`、`sources` 闭合键集合：无source时四键齐全，指定source时只返回该键并只读取该源；每键为独立状态／一页／继续位置 |

来源联合固定 `ready{items,pageCount,nextCursor?}`、`forbidden`、`unavailable{error:ModuleErrorV1,retryCursor?}`；搜索来源状态不重复存 items，合并 items 在顶层。`pageCount` 明确只是本页成功可见事项数量，不提供未经完整来源证明的工程总数；UI 显示“本页”并以继续按钮表达后续，不能把20项叫全部待办。跨来源数字不相加，CH-3 的三种总览摘要保持原口径。空项页带有效继续位置仍可续读，不是完整零待办。计数只在裁剪后产生，不包含受限对象。时间取 SQL 微秒 UTC（复用 dashboard timestamp 结构），不以读取时刻覆盖登记事实。

搜索项：`subjectRef` 为五个原精确引用联合、`summary`（≤512字符的安全显示摘要）、`recordedAt`；类型由引用判别，不另存近义 kind，无任意 href／HTML。待办项为按来源判别联合：复核包含原 `ReviewQueueItemV1`；预警包含原 `WarningCatalogItemV1`；命令包含 `agentTaskRef/commandProposalRef/status/proposedAt/actions`；建议包含精确 recommendationRef/taskRef/submittedAt/decisionState='undecided'/actions。公共显示 `availableReason?` 沿 ReadAction.reasonCode，不伪造triggerReason。完整业务正文仍由点击后的原精确读取得。

`agentAssociation` 可选，存在时为 `ready{agentTaskRef}` 或 `unavailable{error}`；无权及无真实关联均省略，不返回一个 denied 布尔来泄露关联存在性。原 Agent summary/budget/validation Schema 留 core 原模块，contracts 不反向 import core、不复制预算或候选字段；待办只复用公共ref/action。

### D-03 五来源搜索字段与规范目标

| kind／所属 adapter | 可搜字段（各字段分别literal substring OR；无任意JSON遍历） | 正式行／时间及目标 |
|---|---|---|
| standardized-risk-record／risk-identification-read | risk_record_id、version_id、record.riskEvent/riskSource/riskFactor/processNodeId | 原风险记录版本、recorded_at；`/identification/records/:id?version=V` |
| source-version／engineering-data catalog | source_id、version_id、source_items.name、source_metadata 的 documentType/sourceOrganization/externalVersion | 原source版本登记时间；`/projects/documents/:sourceId?version=V`，保留原资料详情实际版本参数 |
| warning-response-task／warning lifecycle | task_id、版本、risk_input_entity_id、risk_input_kind | task_versions 的精确版本/occurred_at；`/warnings/tasks/:id?version=V`，不只搜当前指针 |
| review-task／review queue | review_task_id、version_id、review_type、target_entity_id、target_version_id | review_tasks/requested_at；`/review-audit/tasks/:id?version=V`，含历史终态 |
| risk-assessment-record／assessment engine | record_id、version_id、risk_record_id、external_risk_event_id、record.indicatorItem | 原评估版本/recorded_at；`/assessment/records/:id?version=V` |

IdentifierSchema 允许中文不代表自然语言生成摘要；摘要只选这些真实字段和已有中文类型标签，不拼模型说明、不读取资料原文。资料需要沿实际document详情参数解码构造版本，不能仅从source实体伪造引用。搜索不包含个人账号、知识正文、风险原始证据、Agent或原模型响应。

每个所属 adapter 新增 `search(request)` 窄方法，strict 来源请求含 `projectId/actorId/queryId/requestedAt/authorization/keyword/objectType/asOf/after?/pageSize`。来源集合按键静态注入，禁止动态执行器。风险复用本文件 `readDashboard` 的批量来源可见性与空间谓词；资料复用 catalog 来源grant/空间语义并在 SQL 内关联 name 和实际可见source集合；评估复用 `#authorizedRecordBase/#authorizedRecordQuery`；预警任务只查自有任务版本；复核沿原工程级review-read，目标没有额外空间列，不能从URL猜或称个人分派。所有空间／多来源权限在排序及 LIMIT 前成立；不复用原目录的页后裁剪或全量JS分页。目录公开语义不顺带重设计。

### D-04 搜索排序、游标与失败

搜索按 `recordedAt DESC, subject.kind ASC, entityId ASC, versionId ASC`，文本序使用 PostgreSQL `COLLATE "C"` 与同义UTF-8字节序比较，不能JS localeCompare或毫秒Date截断。各源同一完整 after 键、单次SQL至多pageSize+1，最多5×51条进入组合；合并取pageSize，下一位置取实际最后输出而非每源过量尾部。keyset可跨类型续页，不累积所有历史。

游标为strict base64url JSON，字段 `{v:'1',mode,projectId,keyword?,objectType?,source?,asOf,after?}`；todo after 沿来源排序，search after 沿上述全序。无自制签名、hash、全授权摘要等值或512字符门槛，原HTTP请求大小限制保持。asOf为首请求真实服务端时刻；显式刷新开启新asOf。每页重新裁剪当前权限；状态在分页中发生变化按当前事实，授权新增和状态变化不承诺快照隔离，不重写历史。若被撤对象尚未披露则不再输出。

获权搜索源技术失败时保留其 ModuleError，成功源可显示有限结果但 `complete=false`，没有正常nextCursor，只给绑定原asOf和原after的retryCursor。重试回原位置，不越过失败源；拒权来源可从本次合并排除。输入非法／入口拒权返回原失败；内部授权技术失败不变forbidden，审计失败不返回成功。不创建业务receipt/Outbox/物化query，原访问／安全审计照常追加。

### D-05 四来源待办生产接线

两个语义组固定 reviews/warnings 为“待你复核”，commands/recommendations 为“待你执行”；显示范围说明为当前可见工程事项，不代表个人分派。每源独立游标与失败，不做跨源统一顺序，默认一页20，每次用户只续一源。

| 来源 | 原事实与新增所属窄读 | 收录／安全边界 |
|---|---|---|
| reviews | PostgresReviewQueueReadAdapter 新 `readTodo`，SQL工程/状态/时间/keyset，不走全量 `#queueRead` | pending，含真实stale但禁止陈旧写；复用完整taskRef。原历史筛选队列另外迁入主区，不被pending限制 |
| warnings | PostgresWarningLifecycleAdapter 新 `readTodoWarnings` | 自有warning_records且 NOT EXISTS 精确warning_acknowledgements；原空间授权及taskRef。确认不等于关闭 |
| commands | PostgresAgentTaskAdapter 新 `readTodoCommands` | 当前任务waiting-user-confirmation、interactive、current_proposal_ref/artifact存在、无该精确提案确认行、发起者等于当前actor；原task来源可见性及当前confirm动作可用。返回前沿原#proposalSummary有界读当前页提案，不从文本拼引用 |
| recommendations | PostgresRecommendationAdapter 新 `readTodoCandidates`，warning组合接缝逐条复用原 `readRecommendationView` 及C41 `readRouteDecision` | 候选枚举只读正式response_recommendations，原工程/空间/来源过滤。每请求至多51个候选，对最多50条精确读；只有 decision.kind=succeeded 且 decision缺省才输出，adopted/declined过滤；失败为来源unavailable，不当未决 |

建议没有工程级目录，新增C27窄读不循环全部task-catalog／relations，也不允许C26/应用层直查C27或C41私表。C27候选页按 `recorded_at ASC, recommendation_id ASC, version_id ASC` 稳定推进；C26对该有限页判未决后返回原候选扫描位置，页面即使空仍可继续，不宣称整个工程无建议。末页才无nextCursor。不存在跨模块精确总数，故按D-02只报本页可见数量，读面不伪造total。动作送到详情后再次按当前原命令执行，聚合不执行写。

待办来源排序时间明确为：review.requested_at、warning.recorded_at、command任务进入当前waiting-user-confirmation的updated_at、recommendation.recorded_at；命令proposedAt作为原提案时间另保留，不假定等于updated_at，不用打开全工程提案工件才能排序。四源SQL均先限定不晚于asOf；after的严格形状固定 `{submittedAt,subjectRef}`，warning原level不参与无可信次序的排序。指定source续页必须携该source的原游标，入口聚合不维护后台事实快照。

### D-06 风险等级及可选Agent关联

各来源按已证明可比较等级降序、submittedAt ASC、kind/entity/version字节序。无等级不补级；当前reviews、commands、recommendations未登记风险等级，因此不反查整条链给它们补等级。warnings保留原warningLevel；现有窄读没有冻结矩阵身份与等级序，不能拿level字符串或当前矩阵排序：返回 `risk={levelId, comparability:'unavailable'}`，按无可比等级位置的时间／精确ref排序并展示原标识及不可比较说明，不宣传跨矩阵严重度。若同一来源原正式结果实际携带可证明的冻结matrixRef/order，按该同配置组order降序，组间按配置精确引用稳定展示而不比较严重度；本包不新增矩阵反查／评级字段或持久状态。该取舍保留真实等级，避免把不存在的排序元数据当能力。游标包含本次实际等级分组／顺序字段，不能在续页改变比较规则。

真实Agent关联只能沿已登记明确引用：review.waitingRunRef→原运行公开详情中Agent引用；recommendation候选来源沿C27登记的AgentTaskRef（若原事实没有则省略）；warnings无直接关联不推测。每页至多50项，批量精确引用去重，仅授权后的有界窄读，不扫运行历史。先独立检查agent-task.read，再请求关联及任务对象权限；无权不执行关联探查、不输出标记或存在性。允许同一次业务动作复用当前上下文，不新增issuedInvocations／影子授权表。关联技术错误局部unavailable，合法待办不抹除。

### D-07 HTTP、角色策略与正式宿主

API新增 `ApiPortsV1.searchRead/reviewTodoRead`，http.ts唯一路由目录用共享Schema分派两个read。Web闭合query分支清单、共享DTO解码和OpenAPI同时更新。`projection.search`映射`projection.query`；`review-todo.read`原映射保持。访问策略升`access-policy/v5`，四工程角色追加search分支（经理原allBranches），其它分支不变；历史v1～v4保留注册解析，不改旧上下文/业务行、不新增capability、不扩Agent权。

`createDeploymentApiPortsV1`构建core两用例并注入所属adapter source方法；REQUIRED_API_PORT_METHODS/PROVIDERS同步，正式缺接缝装配失败，不提供空替身。`start.mjs`、browser业务host、仍消费相同组合根的demo真实host、部署测试fixture同步。访问决定从真实Cookie/当前actor取得，aggregate入口资格不作为source授权。每个源按原branch当前判权，内部消费已检查事实，不逐方法新签凭据；独立HTTP及正式写入口仍检查当前权限。

验收期经用户批准补充 C06 所属 `registeredResourceVisibility`：复用 `workspaceVisibility` 的当前成员／空间／资料策略，从已登记授权引用恢复冻结来源与空间并生成 SQL 谓词，供命令待办和正式建议在排序／LIMIT 前裁剪。快照只表达资源范围，不作为当前放行凭据；不新增表、授权票据或权限。Agent 关联由所属任务适配器沿精确任务标识窄读；复核运行关联由组合根沿已登记运行事实解析，先独立检查当前 Agent 资格，关联故障局部收口。

### D-08 搜索、待办与双页签界面

在现有shell加顶栏SearchPanel，点击或Ctrl/Meta+K打开；trim空输入只展示安全导航快捷入口且不发搜索，250ms防抖、单在途、AbortController/代次守卫、输入法组合不提交。类型筛选消费五个kind、loading/empty/error/forbidden/unavailable沿七态；结果只由精确ref构造路径。方向键选择结果、Enter打开、Escape恢复触发焦点；不提供“输入命令自动执行”。搜索关闭清除结果，工程/注销变化同步清理，非必要动画沿reduced-motion。

RightDock由context/agent改todo/agent；todo沿review-todo.read，agent沿agent-task.read。能力未知保留检查态，有故障可重试，不等于空。todo内容组件在停靠／总览主区复用，按来源各自续页且不并行复制后台轮询；停靠关闭不读待办，主区可见时只读主区，每次用户显式刷新，不新增高频聚合轮询。`/overview?tab=todo`呈现四来源及原复核队列筛选区域，原复核队列组件改名为 `ReviewQueueSection`，卸去第二层AppShell/h1而保留所有原单项／批量命令和结果；历史status查询仍经原queue-read。重写其拥有方#queueRead为SQL筛选／keyset、SQL EXISTS stale、最大51行，不全工程O(n²)；业务类型/状态与原排序不变，短期旧offset游标在发布重置，不保留双解码器。

旧context面板的contextSummary/versionAuditSummary/relatedObjects在所属页面内一处可操作details区域保留；证据通过原EvidenceDrawer及所属证据贡献，不再依赖context页签开合。旧证据错误不应关闭另一个已打开页签。152px/48px与22rem只消费生产令牌。

### D-09 助手四段与精确复核

AgentTaskProvider唯一持有任务、目录/详情刷新、行动/候选/校验页及游标；将现有AgentTaskDetailPage中的TaskContent/ActionSection/CandidateSection提取到一份AgentTaskContent供Dock/Workbench/Detail共享，删除原局部重复内容，不复制HTTP请求或轮询。四段：安全工具行动及tool引用；候选版本与逐项accepted/rejected/reason；原policy/ledger上限、已用、预留和墙钟；正式resultRef/安全失败/提案深链。每段显式续一页，切候选清校验游标，页失败局部展示不抹任务。五任务类型全部可看，未知工具正文不臆造，不公开原响应或思维链。命令待办导航到原Agent精确任务与当前proposal，仍用原确认面板，不在待办复制写入。

统一 `ReviewDetailPage` 窄读保留，拆出共享正文以同时包含识别候选／证据与六分支、其它四类型及校准逐项只读校验；候选来自原detail.revisedCandidateRefs，不增加候选编辑器。识别专页删除实现，只留精确URL解析。校准逐项用原readCalibrationSuggestion（沿精确targetRef），无权／失败局部显示；整体三决定不变。由详情获准完整taskRef构造命令，version始终为任务身份版本，目标版本来自详情。确认继续唯一controller，取消不退出整个复核，重试原身份；重复提交、陈旧、独立事务/审计保持。

### D-10 覆盖层、六导航与永久地址原子切换

App唯一持有 `{backgroundUrl,projectId,sessionIdentity,focusTarget}` 的短生命周期状态，不持久化、不存业务正文。页内打开精确复核URL时记录合法背景；复核以全屏ReviewOverlay容器包同一详情，背景只保留shell不可交互区域，不挂着旧业务正文／轮询。刷新或外部直达没有背景仍用同一正文全屏；失败保持打开和URL。关闭优先回合法同工程背景URL并重新读取，focusTarget仍存在才恢复否则主标题；无合法背景replace `/overview`。浏览器back/forward同样校验；切工程、注销、能力失效清理背景／选择／旧请求。沿现有原生dialog.showModal模式承载搜索和复核，唯一CommandConfirmationDialog继续原生dialog，不为本包替换AntD Modal；确认作为最上层模态优先拥有焦点和Escape，不能关闭下层复核，不叠加手工焦点trap或双h1。

六导航同批更新名称和原section，移除reviews一级项；精确复核section固定归overview。overview与knowledge等混合根不再以单一projection/knowledge能力屏蔽其它有权子区，入口可达后各源自己判权，不扩大能力。用户菜单通过原readSystemAdministrator资格提供五条ops入口，无工程也有效；不根据空capabilities猜管理员。

路由只按完整模板特判：`/review-audit`、`/review`→`/overview?tab=todo`；两旧identification模板→同taskId/version通用任务；`/review/tasks/:id`→原通用。旧根已有reviewType/status等筛选保留给主区复核section，冲突tab以todo规范化。工程/revision/assessmentSources保留，空／重复／缺身份version沿原拒绝，不补当前任务版本。不能增加`/review-audit`广义前缀替换吞审计/trace/runs；其已有转换保持。原reviewTabs、总览、识别运行、Agent、校准及AssociatedObjects内部调用同版改规范目标，只保留永久外部旧地址解析，不维护旧页面或别名导出。

### D-11 文件、状态、事务及发布

无新表、迁移、持久索引、依赖或锁文件；仅query/branch及策略v5、新来源窄读和界面状态。历史风险、资料、任务、提案、决定、C31查询及报告不改。查询按原安全／访问审计记录，命令按原C03/C07/C08/C41事务，不为查询建立receipt，不为UI关系写业务事件。

共享contracts、policy、http、deployment root、routes和Provider由一个实施owner按IP顺序串行整合；具体文件allowlist在implementation-plan。新公共字段/权限/迁移/依赖/计划外文件或源事实不足时升级，不允许实现者发明总数、等级、关联或新状态。API/Web/策略同版交付，完成同版组合验收后再发布；若回退则整版回退，永久地址策略不删除历史数据。

### D-12 验证与证据

扩现有contracts/access/source adapter/HTTP/部署/Web行为测试；新增core search-dock用例仅针对跨来源排序、失败原位重试、权限裁剪与游标边界，不测试文本/字段抄写/内部转发。真实PG枚举必须跨页并含已确认/已决定/已取消/无权来源，建议必须走真实C41决定结果，命令必须有真实耐久C04提案。来源读或审计失败非空成功不允许。性能固定五类各≥100条、四来源各≥60候选、同时刻Unicode/历史版本/不可见数据，测首屏/续页/失败重试各200次的p50/p95、返回字节和应用行上界；不预填生产SLA或加模型，保存原命令和规模。

浏览器使用现有HTTPS business-server＋正式dist与真实Cookie/PG，新增一份search-dock spec覆盖本包全部新路径，再跑四业务spec回归。原native-zoom脚本另存本包专用脚本，不覆盖归档证据路径，六组合须真实键盘搜索/续页/复核确认/取消/局部滚动。Implementation不预建verification；Finalizer按固定最终检查点核验并修复批准范围，最多一次限定审计覆盖搜索/聚合来源可见性、策略历史、提案确认与模态生命周期。新问题改变公共语义则升级，不把缺证据列为PASS后注意事项。

## Risks / Trade-offs

- 子串搜索不做分词／拼写纠错／原文命中；不用独立索引避免同步漂移，但仍需真实PG规模基准，不把LIMIT声称成数据库常数成本。
- 待办只报本页数量，建议候选过滤可能产生空但可续页的一页；这是有界读取，不冒称完整零结果或工程总数。风险顺序只消费可信正式元数据，当前预警只可保留原level标识与不可比较说明，不伪造严重度。
- Agent发起者收窄只用于“待你确认”查询，不修改原命令主体规则或扩大原确认资格；原写入口仍校验当前授权及冻结范围。
- 前序verification是各自工程／合成范围，不等同甲方签收；本包同版组合必须重跑指定回归。旧39-change队列与UI路线不同，不擅自改调度数据。

## Migration Plan

先IP-01契约/策略，IP-02所属查询，再IP-03组合/HTTP/正式宿主；随后IP-04搜索/待办、IP-05助手/复核正文、IP-06覆盖层与入口原子切换，IP-07真实PG/HTTPS/缩放/性能与文档。新旧公开业务记录不迁移，短生命周期游标和页面状态在同版切换时清空。Planning仅本change工件与UI路线/附件必要说明，不运行生产查询、不提交或部署。

## Open Questions

无必须由Implementation补设计的公共选择。甲方资料、现场硬件/模型、正式部署与合同验收不是本包交付；若实现发现现有公开接缝不能满足上述边界，升级到同一change修订，不新增假回退或默默缩小功能。
