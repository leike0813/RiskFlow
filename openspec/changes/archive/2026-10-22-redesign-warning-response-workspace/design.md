## Context

固定 base commit：`75c6a86fb806d213fa27ecf4e4d21bc6231dca19`；规划开始时工作区 clean。CH-1／CH-2 与 CH-3～CH-6 已归档，本 change 是票07的 CH-7，不操作原39-change编排状态。当前规划工件不是 Git 交接检查点。

权威输入为本 change proposal、四份 delta、票07与 UI 主文档及其页面映射／路由／设计系统／用语／后端／演示附件；继承 `reduce-defensive-design-overhead` 与 `simplify-trusted-business-flows` 的 design、implementation-plan 和前者 handoff。研究原件、原型 fixture 不进入产品。

代码已具备 `WarningResponseTaskVersionV1Schema`、open/closed 枚举、任务表／版本表、未关闭归集唯一索引、禁止重开的触发器及当前指针／状态窄 UPDATE。缺口是关闭写入口、关闭事实和精确跨种类定位；不是缺四套预测／执行／反馈／校准正文。LSP 当前返回无配置，实施前可用则先查导出符号 references，否则使用已核 CodeGraph 调用图。

## Goals / Non-Goals

**Goals:** 同一任务承载七类关系／八环事实；原建议、预测、两类执行、反馈、偏差及整体校准操作完整；永久旧地址保全双版本；显式关闭与并发归集闭合；真实权限、失败、键盘及原生缩放可验收。

**Non-Goals:** 最终六导航／搜索／停靠组合（CH-9）、治理重做（CH-8）、业务上传入口、新模型或预算、新评分／阈值、风险解除判据、原型六步或八环状态机、任务重开、专业流程新增审批、移动端、部署取证、安装依赖、Git 提交／切分支／归档。

## Decisions

### D-01 唯一承载和业务用语

保留 `/warnings`、`/warnings/:warningId`、`/warnings/tasks`、`/warnings/tasks/:taskId`。新增本域 `responseShared.tsx`，仿 `assessmentShared` 仅提供标题、两个二级入口和闭合 URL 解析／构造，不造页面引擎。标题由现有路由事实源提供；技术标识保留详情辅助复制，不作为业务首列或主标题。使用现有 Card、DataTable／AntD表单、PageStateView、ConfirmButton、EvidenceDrawer、RiskBadge、Timeline 与生产令牌，不加依赖或第二套确认。

任务正文、当前页关系、选定记录、可选证据／复核／知识分别管理当前上下文与错误。换工程、空间、对象、筛选清除不再匹配的正文、游标和确认，abort旧请求并忽略迟到结果；同一合法正文的附加区域失败不抹正文。七态与原生缩放沿 shell/design-system，不改七项导航当前发布状态。

### D-02 关闭的业务语义与当前分支授权

关闭是人工终止本任务后续预警归集，唯一状态转换为 open→closed；不代表风险解除，不以确认、采纳、执行、反馈、偏差或校准完成推断，不设“八环齐全／全部已确认／至少有反馈”门槛。关闭不取消已有运行，不增加原处置命令的状态门禁；它们仍服从原权限、精确来源及领域前置。后续同归集键新预警建立新任务实体，旧实体不重开。

新增 `warning-response.close-task` branch，复用 `warning-response.record` capability；角色沿原 branch 白名单：project-risk-manager 使用 allBranches 得到本分支，reviewer、business-viewer、field-responder 不获得关闭权（field-responder 的执行／反馈虽映射同一 capability，不能据此放行关闭）。`core/access/policy.ts` 当前 v3 升 v4，历史策略登记增加 v4，旧授权行不改写；不新增 capability／角色，不扩大其它分支。确认前及每次实际提交检查当前分支和目标范围，读动作可用性仅供呈现。

未采用“补一套多阶段状态机”或“按反馈自动关闭”：它们引入未批准专业规则，且混淆现场行动与风险解除。

### D-03 关闭公共契约、原子写入与重放

在唯一 `contracts/ports` 的 `WarningResponseRecordCommandV1Schema` 增加 `kind: close-task`，payload 严格为 `{ warningResponseTaskRef, reasonCode }`，reasonCode 使用既有 IdentifierSchema（非空原因码，不新增原因词典）。成功结果增加 `{ kind: task-closure, status: closed, previousTaskRef, warningResponseTaskRef }`。previousTaskRef 是提交目标，新 ref 是同实体下一不可变 closed 版本，不是随机另一任务。

`core/warning/service.ts` 的 WarningLifecycleServiceV1 增加 closeTask；C26 adapter 实现。入口解析目标登记与当前来源权限；C03原收据／payload摘要承担幂等。事务锁同一稳定任务行、核对 project／scope、status=open 与 current_version_id=目标版本，追加 closed 版本，原子更新当前指针／status／updated_at，并提交审计、回执及 `warning.task-closed.v1`。事件 payload 严格为 `{ previousTaskRef, warningResponseTaskRef, reasonCode }`，aggregateRef为新closed引用。已有事件消费者对无关新事件沿原过滤，不增加Worker、订阅或通知行为。

关闭沿原 serializable 与有限序列化重试预算，不加缓存或新重试框架。若归集先提交，原关闭 STALE_VERSION；若关闭先提交，新归集创建新实体。两关闭竞争只一个成功，其它类型化冲突。原命令响应丢失后从首次回执 resultRef 读取原closed结果，不以当前指针重构；先复验当前权限，再重放。错误使用已有 ModuleError类别／代码，陈旧、业务冲突与真实技术故障分开，不依赖文案或把未知故障改为无权。

### D-04 正式任务 Schema 与唯一迁移

复用并实际消费 `core/warning/schema.ts` 的 `WarningResponseTaskVersionV1Schema`，不另建同名TaskRecord。增加可选 closure 投影，其唯一共享 `WarningTaskClosureV1Schema` 放在 contracts/ports：`previousTaskRef, reasonCode, actorId, occurredAt, recordedAt, auditTrailRef`；任务版本Schema引用它，Web不重复声明字段。

唯一新增迁移为 `packages/adapters/src/postgres/migrations/warning-response/redesign-warning-response-workspace/000060_warning_task_closure.ts`（基线最大序号000059）。仅给 `business.warning_response_task_versions` 加可空 `predecessor_version_id text` 与 `closure_reason_code text`；两字段同时为空，或status=closed、原因非空且前驱为合法正整数版本。对 `(task_id, predecessor_version_id)` 增加到自表主键的外键。操作者／时间／审计仍用该版本现有列，任务实体、归集键和其它字段不复制到新表。不增加权限放宽、第二套回执或影子关系表。

新open版本两字段为空；新close版本两字段必填，由写入口／正式Schema保证。历史open和可能存在的旧closed行保持原样；旧closed缺关闭理由时明确缺席，不造原因或审计。版本预警集合按 `first_included_version_id` 的数值版本边界读取，不能用字符串比较（版本10不得排在2前）、只按task_id或当前指针取得未来成员。当前目录可读当前版本；精确旧版本只读其当时状态、空间和已纳入预警。正常读取不额外全文哈希或逐层签发。

基线 `#loadTaskExact` 与task的显式resolve把请求版本限制为current，须改为按任务实体／精确版本行读取；仍另外读取当前指针判断动作可用性，不把历史读取等同允许关闭或确认。`#taskDetailOf` 的最新风险输入与计数也必须受成员版本边界约束。C27 `readRecommendationRefsForTask` 从任务版本等值改为同task且原任务版本数值≤目标版本，原正式建议保存的taskRef不重写；避免任务归集或关闭后丢失前版建议及其下游关系。

### D-05 精确子记录与任务定位

原 `warning-response.read` 增加 `operation: locate-record`，payload为 `{ recordRef, warningResponseTaskRef? }`。recordRef为闭合七种：warning-record、response-recommendation、route-decision、effect-forecast、execution-record、feedback、calibration-suggestion，全部使用现有精确引用Schema。结果为 `kind: locate-record, actorId, recordRef, location, actions`；location是 `{ kind: task, taskRef }` 或 `{ kind: independent, executionRecordRef }`。只有正式来源证明独立行动才可返回independent，不以父读取absent／失败作为依据。

无版本旧入口先调用既有resolve定位自身完整ref（恰一可见结果才继续；缺失／多义安全失败），再locate，不把undefined／空version送精确reader。locate本身只接受完整版本。显式目标任务必须分别授权和验证关系；缺省任务版本取正式来源保存的taskRef，不任意换为current。关系允许同实体后续任务版本承接已属于其预警集合的处置，不允许把后来新归集预警的子记录放到更早版本。

| 对象 | 所属链与最小补口 |
|---|---|
| warning | C26自有精确预警→自有task-warning归集关系，直接核验版本成员 |
| recommendation | C27 `readRecommendationView` 已返回冻结taskRef，复用；C26再校验目标 |
| route-decision | C41所属行按精确决定读取，返回正式建议引用和原决定；补 `readRouteDecisionByRef`，不扫描建议页 |
| forecast | C28 `readForecastView`→recommendationRef→C27冻结taskRef |
| execution | C28 `readExecutionView` 的adopted-recommendation→C27；independent-action正面证明独立 |
| feedback | C28 `readFeedbackView`→executionRef→上述来源 |
| calibration | C29本精确suggestion行→已保存私有deviationFactRef；C28补精确偏差事实到feedback／execution来源的窄读→上述来源 |

C26仅组合公开接缝，各adapter只查自己拥有的登记表，不能C26直接join C28/C29，不能按ID拼接或相同风险猜任务。最长链固定有界，无通用递归／自定义路径。独立校准只在已有正式链真能证明时读取，不为“让页面齐全”创造不存在的独立校准。

### D-06 任务正文、关系和所选记录解耦

既有task-read把七关系绑在同一读取并通过有限锚点组合，不能让关系故障挡任务正文或页外详情。本包干净切换：`task-read`只返回任务正式元数据、closure与actions，移除 relatedCursor／内联relations；新增 `task-relations` 操作，payload为 `{ warningResponseTaskRef, relationKind, cursor? }`，relationKind固定七类，结果为该关系不超过50项精确refs、nextCursor、actorId及actions。不新增HTTP路由；原所有消费者同版迁移，不保留旧形状开关或shim。此为私有应用的同版读契约变更，不能先独立部署Web。

每个关系沿现有所属引用分页与C26关系游标组合；游标保存当前关系和中间锚点页／位置，绑定工程、精确任务版本与关系。跨多页建议／执行／反馈的后继关系必须可继续，不把最多50个锚点截断当完整结果；空中间页仍给继续位置，不自动扫描全链。各次请求至多消费当前一页锚点与一页所属关系，单页最多50；不累计全库或建立新关系事实。精确所选record先locate核验后直接所属read，不依赖此分页。历史任务的预警集合冻结，其后续处置事实按真实引用挂接并展示自身时刻，不标成历史任务版本时刻已存在。

七类页签只读当前请求关系，task和record独立加载。decision正文复用C41真实决定，新增 `decision-read` 精确操作（routeDecisionRef输入；输出原决定、recommendationRef及taskRef），而不是从有限建议页中找决定。所有新成功读沿原actor/actions与最多8动作约束，任务close只在当前open获权时allowed；历史／closed为business-unavailable，读权不是写权。

decision关系同样由C41终局事实拥有方分页提供，新增 `readRouteDecisionRefsForRecommendations`，覆盖adopted与declined；不能继续只从C28的adoption表列决定而漏掉拒绝。C28原decision关系方法在无剩余消费者后删除，定位与正文均使用同一C41终局身份，不能把route-decision标识当taskId。

为隔离原组合读的附加失败，`recommendation-read.decision` 改为闭合来源结果 `{ kind: succeeded, decision? } | { kind: failed, error: ModuleErrorV1 }`，只有C41正面返回absent才省略decision；不把C41故障拒权转成“未决定”。`feedback-read` 的C28正文／私有deviation保持，原C29公共偏差／校准字段移入 `governance: { kind: succeeded, deviationRecord?, deviationRecordRef?, calibrationRefs, nextCursor? } | { kind: failed, error: ModuleErrorV1 }`。原顶层重复字段删除，全部消费者同版迁移。两个子结果各自安全判权；无权不能披露引用，技术失败保持类别，可重试只重新读取所属精确对象，不改业务事实。

### D-07 B-4 正文逐字段复用与时间线

| 正文 | 现有事实映射 | 本包动作 |
|---|---|---|
| 建议 | 正式recommendation、三项validationResults、generation／validationPolicyRef、措施发布、C41 decision | 原样呈现及采纳／拒绝；不把失败候选当正式、不补排序理由 |
| 预测 | recommendation／routeDecision／run、冻结input／basis／监测／基线评估／policy、method、target、unit、horizon与availability | 用现有availability中的预测值／风险结果，不另算效果；无结果明确不可用 |
| 执行 | source、实际执行者／录入者、occurredAt、空间、evidence、feedbackRefs | 共享详情／登记与真实续页；独立source不补建议或任务 |
| 反馈／偏差 | execution、postActionMonitoring、feedbackArtifact、actualAssessment、occurredAt、forecastAvailability、deviation及公共记录／calibrationRefs | 偏差来自保存事实，不自算，不为未越限造校准 |
| 校准 | target／input／validationPolicy、operations逐项校验、status、reviewTask／Decision、deviation版本、candidateArtifact／knowledgeRevision | 复用现有类型化增量与完整决定，只整体收口／建未发布草案 |

八环使用上述已成立引用及已有真实发生时间；没有公开时间时只显示事实／引用及时间缺席，不伪造统一时间戳、进度、零值或原型理由。需要关联的私有deviationFactRef仅在所属窄读内部传递，不作为新增公共引用kind或展示正文。校准复核任务从原reviewTaskRef直接读task-detail取得真实决定；原队列／详情保持可用，不在CH7提前启用覆盖层或待办。

B-4另有实际展示缺口：`calibration-read`未公开候选已保存的理由／证据和冻结模型／提示／工具／预算策略。加 `rationale`、`evidenceReferences`（从同一 `CalibrationCandidateV1Schema` 投影）及 `agentPolicy` 来源结果：succeeded时仅含 `modelDeploymentRef, promptTemplateRef, toolPolicyRef, budgetPolicyRef`，failed时含安全ModuleError。C29沿自身已登记 `frozen_input_artifact_id/version_id`，复用现有受权、有界 `#readArtifact` 和 `CalibrationInputSnapshotV1Schema` 取得四ref；不读取C08私表、不要求agent-task.read、不返回Agent任务存在性或原始响应。工件／策略读取失败只影响agentPolicy区域，不抹候选正文，不把validationPolicyRef冒充四策略。候选理由是公开结果，不是模型思维链。

### D-08 共享详情、表单与永久地址

将原五页面的活内容提取为 `ResponseRecommendationSection.tsx`、`ResponseForecastSection.tsx`、`ResponseExecutionSection.tsx`、`ResponseFeedbackSection.tsx`、`ResponseCalibrationSection.tsx`；主体不持有AppShell／独立主标题。`WarningTaskPage`组合它们；新增 `ResponseRecordEntryPage`仅做五旧模板strict解析、resolve／locate、replace或独立形态容器，无第二份正文。

规范URL为路由附件的双版本形状，tab与recordKind严格对应。decision使用route-decision；warning使用warning-record，其余同原引用kind。`version`只属任务；`record*`三键成套、非空、不重复、与tab一致。只无record的导航型非法tab可回默认warning；带精确record非法tab／缺版本／矛盾一律不可定位，不自动选首条。旧纯执行task/taskVersion只恢复登记，不制造执行；显式旧task与execution并存须核验，来源矛盾不任选。

旧response建议／预测／执行／反馈／校准version搬到recordVersion，task版本取授权正式关联；preserve project/revision/assessmentSources、preActionSnapshot/preActionSnapshotVersion等原动作上下文，转换占用字段按语义重建，不能盲透传search覆盖task版本。replace避免后退循环，未知旧后缀保持未找到。

表单复用原prepare／send、command identity和ConfirmButton：用户选择真实上下文的建议／执行／监测／已发布措施、执行人来自actor、时间由人输入；目录沿原所属有界接口，换选清游标。无目录的已登记反馈工件／证据使用现有唯一Schema完整引用导入，保存所有合法定位字段，不以手填ID+version或编造选项代替。不新建通用引用目录、上传／评估／工件占位或自动提交。校准选择原精确review task-detail提供的决定，不新增复核业务。

### D-09 HTTP、组合根与所有调用方原子切换

关闭只进入 `apps/api/src/http.ts` 的原 `commandRoutes`／`route` 目录，route／OpenAPI／Web branch由原元数据生成；API服务端从Cookie和路径工程确定actor／权限。`scripts/deployment/composition/api-ports.mjs` 与 `assessment.mjs`、真实browser宿主及必要fixture绑定C26 closeTask／新读操作，C28/C29/C41所属窄读直连原实现，不加可选恒空fallback。C26 public warningResponse.record和生产／测试穷尽分派同步，不漏default吞新分支；`apps/api/src/operations.ts` 的系统健康读面不在修改范围。

所有生产旧response链接迁移至同一规范URL构造；已有完整taskRef的调用方直接构造，只有子ref时通过本域共享 `ResponseRecordLink` 在用户动作时执行一次有界locate，再导航到精确规范地址（独立来源仍为合法旧精确地址）。不为每个列表行预取、不保留新的内部关联旧路径、不维护缓存／全局解析队列。共享组件放responseShared，不另造框架。原正文／命令与新承载验收后，同版删除五个旧独立页面及其重复tabs／注册正文，永久模板映射到唯一entry。保留CH3历史运行／CH5追溯／CH6评估与矩阵、原复核及治理能力；不启用CH9。

### D-10 验证、交接与范围所有权

以 implementation-plan 的IP-ID、文件和证据矩阵为施工所有权。优先扩展现有行为测试，删除锁定旧内联relations／页面文案的断言，不重新pin。领域关闭必须证明真实PG原子性、重放、撤权、并发归集、旧版本和关闭后新实体；定位证明页外双版本、错误归属及独立正面证明；浏览器使用正式dist、HTTPS Cookie和真实PG／工件完整执行确认、采纳、两来源执行、反馈、偏差、整体校准与关闭。原生缩放覆盖1280×720／1440×900／1920×1080的100%／200%，检查真实局部滚动和键盘确认取消，不用模拟viewport／CSS zoom代替。

本轮只有规划CLI与工件验证，不运行产品构建／测试，不生成verification、不预勾tasks。实施后Finalizer核验—范围内修复—回归，并按CLI生成verification；权限／事务／并发与语义切换触发同轮最多一次限定审计。审计在自己活动Task内修复普通缺陷并补同一verification；未闭合不能PASS。

## Risks / Trade-offs

- 手工关闭不是专业风险消除判定，UI需明确其归集含义；继续允许原合法后续事实，避免新门槛破坏原业务。
- 两个任务版本与子记录版本天然不同，任何“沿用version”或页首选择都会导致历史错配；精确定位及参数拒绝必须先于正文。
- `task-read`关系拆分是同版切换，API／Web／部署组合根／fixture必须一并迁移，不能滚动混跑旧新响应形状。
- 跨多页后继关系需要保存所属分页位置；有限锚点截断不是完整关系。计划不以全库扫描弥补。
- 合成数据、工程测试及浏览器证明不替代甲方规则审核、模型效果或正式部署取证。

## Migration Plan

先完成公共契约／policy与000060，再C26关闭及所属窄读／精确定位和关系拆分，再Web共享承载、表单、全部链接与永久解析，最后真实回归／原生缩放及一次限定审计。共享contracts／API目录／组合根／迁移清单由同一owner串行整合。

迁移仅增加版本表两列和约束，无旧数据回写／删除。沿既有迁移发现机制与release manifest登记000060，同步基础库发现测试、授权fixture和浏览器／部署真实迁移列表。发布时使用原维护流程先备份并验证迁移，API与Web同版；本规划不执行现场迁移。存在新关闭事实后不能回退到忽略关闭语义的旧软件；通过原运维恢复／兼容版本处理，不加应用兼容层或自动回滚数据。

## Open Questions

无影响公共语义、实施拆分或验收口径的未决事项。正式甲方配置与现场／GPU部署证据仍按原交付范围独立取得。
