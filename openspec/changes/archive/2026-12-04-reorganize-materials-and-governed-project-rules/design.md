## Context

基线为 `7e63ec374f5de4859e6fa01ca7355845bd1befa5`。本轮是路线外的新领域规划，不推进执行图中尚待授权的 C38；使用本 change 的 `orchestrated-delivery` apply 前置闭包，不创建 verification。当前工作区已有 `CONTEXT.md`、讨论目录及研究记录，保留这些改动，不把未提交实现当作基线。

事实接缝：C11 的 sourceId 由工程/命令生成，段集合仅绑定 sourceVersion；文档 reader 默认选最新 conversion，不能独立证明历史解析。C19 已有结构化评分、判断准则、冲突检测及适用规则；RI 的 ruleConsistency 主要检查机理/关系类型，尚未消费工程规则正文。C08 只保存单任务对话，跨任务审阅须有领域会话。C04 和 C06 已使用 `riskflow-system` 技术命名空间及同一事务设施执行系统管理，可复用，不能新增伪工程。

领域决定来自讨论票；UI 基线为现有页面快照对照稿，独立旧演示不作为验收依据。研究原件不属于本次输入。已归档减负设计中的入口判权、内部可信消费、普通读取不反复哈希、不重复内容审批继续适用。

## Goals / Non-Goals

**Goals:** 一次完整变更交付公共目录及工程采用、原件/解析身份、规范化工程规则闭环、统一监测交付与现有 UI 接线；保留历史、当前权限和真实证据。先定义契约和迁移，再改消费者，最后做逐步实机验收。

**Non-Goals:** 厂商设备协议、持续采集调度、任意代码执行、规则引擎产品化、重新发明评分/矩阵/特征算法、重做视觉体系、桌面本机能力、改变模型或 token 预算、C38 本地硬件交付、新依赖。规划阶段不实现或操作原验收实例。

## Decisions

### D-01 领域所有权与深模块

新增数据接入层 `core/materials`：统一原件、解析登记、资料目录、工程采用和来源依赖读取；其 adapter 复用 C04、C06、C11/C12，不另造文件库或授权引擎。新增知识层 `core/project-rules`：规则文档、编制会话、校验、适用/覆盖及发布协调；调用 C16/C17/C19 公开端口。C14 继续唯一拥有观测、批次和快照。Worker 复用既有 LangGraph/C08，不新增通用流程状态机。

公共资料是系统范围，工程资料和采用关系是工程范围；原件归属、主分类、业务作用分别表达。公共参考不逐份采用，规范按明确整版采用。公共材料原文、工程事实、参考建议、用户补充依据在输入中可辨，不从“规范”标签直接得到运行规则。

### D-02 OwnerScope、公共权限与系统命名空间

在 contracts/common 单一导出 `OwnerScopeV2 = {kind:"system"} | {kind:"project", projectId}`。领域和 HTTP 使用该联合；仅持久化适配层把 system 映射为既有 `riskflow-system` 技术命名空间，不注册工程、根空间或伪成员，也不把该值作为 UI 工程。

新增能力 `material-library.read`、`material-library.maintain` 和资料级可见范围。已发布且标记`library-shared`的资料向有效登录账号默认开放读取资格，沿现有会话、改密与账号状态约束，不要求先选工程或另行授予读取资格。公共维护是系统级独立授予，初始管理员默认获得，可授予普通业务账号；授予/撤销仍由系统管理员管理。`specified`资料另检指定范围；草稿默认登记人与维护者可见，预置包显式给出可见范围。工程采用不扩大原件授权；工程风险管理员继续具有本工程编制、采用和确认职责，但不能绕过资料指定可见范围。

新增 `authorizeMaterialBusinessAction`，按当前会话和登记目标解析公共或工程范围；公共维护者不走 `currentAdminActor` 的“必须系统管理员”路径。C04/C16 的系统操作使用 C06 签发的公共业务决定，不借用管理员工程权。来源读取和正式提交各检查当前权限；同一次内部调用复用决定，不逐层重签、不要求全部授权摘要全等。多来源派生按全部来源交集，脱敏共享形成新的明确公共成果，不修改原授权。

资料维护资格不绕过已发布资料的指定账号范围。公共决定复用同一授权上下文身份，登记归属、能力、有界资料集合与精确工件引用；复验按已登记上界及当前权限检查，不为每一层内部调用追加授权快照。同项已发布旧原件与未发布新原件分别判定，资料项读取资格不能开放未发布文件。工件清单的资料访问要求保存所有来源归属、资料集合与精确工件引用，原件与多来源派生读取均检查这些要求；历史工程清单保持原编码。

授予/撤销沿现有系统账号管理端口增加`revise-material-library-grant`，以账号、canMaintain和既有expectedVersion提交。账号目录提供当前维护授予及精确修订，管理员默认资格与普通账号显式授予分别显示。变更复用原确认、当前管理员校验、幂等回执与安全审计，不新增账号或工程角色；对应现有administration/policy和AccessPage调用方同步接线。

### D-03 原件、信息和解析三种身份

新增 canonical `MaterialItemV1`、`MaterialOriginalV1`、`MaterialMetadataRevisionV1`、`MaterialParseResultV1`。原件记录内容 Hash、C04 字节引用和真实文件名；Hash 来自写入时登记事实，不在日常读取重复计算。上传/登记在当前归属及资料项内解析已有原件，同文件因新的处理命令不能重复创建原件版本；跨归属只允许物理字节去重，不合并资料或权限。

历史未记录的原文件名保持缺席，不推造文件名；历史自定义分类保持原文可读。新上传仍要求真实文件名，新信息写命令只接受已有固定分类；读取旧事实与新写入校验分别表达。

同一原件可有多个解析成果，分别固定原件 Ref/Hash、解析器和策略版本、请求身份、完成状态、JSON-LD/正文/段集合及诊断。名称、固定分类、来源单位和外部版次形成信息修订；只改这些信息不创建原件或解析。实际文件变化才追加原件版本；外部文件版次与系统原件身份分别显示。

目录“当前解析”是阅读投影，只选择成功结果；并发解析按请求顺序推进当前指针，旧请求晚完成不能覆盖更新请求的结果，失败不移除原成功成果。历史查询必须携带精确解析 Ref，不能通过最新指针恢复。

公共资料解析按真实资料绑定收口，不借用工程来源。在既有 C12 Schema 新增 `MaterialDocumentConversionInputV1`，固定 `ownerScope`、`materialId`、精确 `originalRef`、已登记 `parseResultRef`、真实原件工件引用及解析器/策略引用；公共调用不携带工程来源或空间，工程 V1 输入与历史引用保持原读取方式，只有适配层用系统命名空间记账，不创建工程、空间或伪成员。

公共正文使用独立于工程的 JSON-LD V2（`schemaVersion: "2"`）。根元数据保存资料绑定与精确段集合引用，正文块、关系和证据片段引用同一根绑定，保留真实 blockId、段 ID、坐标、顺序、邻接、表格及置信度，不重复伪 source-version；系统资料没有空间数组，工程归属使用该格式时保存真实工程空间，旧 JSON-LD V1 不改写、不补造字段。

解析与规范化复用原实现。MinerU 与原生 CSV/XLSX 仍先产既有 `DraftParsedDocumentBodyV1`，再按真实原件与解析绑定；布局、文本分块、实体关系和质量校验逻辑抽取共用，V1/V2 只分别装配身份与根元数据，禁止先造临时工程身份再转换成公共正文；TXT 继续原生读取，PDF、图片和 DOCX 继续 MinerU，解析算法与服务协议不变。

公共解析复用 materials 既有解析台账与原事务。请求先在 `material_parse_results` 按真实原件、归属和当前维护资格登记请求顺序与 queued 状态，成功保存实际 C04 V2 正文、段集合和质量结果，失败保留原成功成果；完成顺序与显式解析纠错沿既有契约，同 Hash 重解析不产生新版资料，也不自动改写规则依据。现有表可保存上述引用，无新增数据库迁移。

### D-04 段与证据契约

在 common 导出 `MaterialOriginalRefV1`、`MaterialParseResultRefV1` 和 `EvidenceReferenceV2`。文件分支包含原件、解析、段和真实 locator；手工分支包含监测录入/交付 Ref 与记录键；接口分支包含来源、交付 Ref 与原始记录键。公共/工程归属由服务端登记解析，不由模型或客户端声明授权。

新段保留 `资料ID-章节ID-资料段ID` 结构，段局部身份纳入解析成果的无分隔符命名空间，保证同原件多次分段不冲突；不得改变旧段字符串。段集合新写入固定 parseResultRef；原段/转换关系通过迁移别名精确解析。文件主证据与附加观测证据都引用 common 契约，records、工件、监测、检索和图状态不另定义近似结构。

历史 V1 reader 归一到唯一读取视图，但不重写历史正文。新事实用带真实来源的 V2；旧文件证据可无损归一，缺少历史解析绑定时明确 `needs-source-review`，不伪造 Ref。证据读取/导出保留定位与正文权限两态，不把结果可见当作原件可读。

V2 正文把段集合固定到实际解析。V2 正文保存段清单（真实段 ID、定位和所含块 ID），段集合引用由已登记解析成果确定并核对；公共段不写入需要工程归属的 C11 表，也不添加伪空间，公共精确段、表格和邻块通过该不可变正文读取；工程 V1 的 SQL 段集合与旧深链继续沿原 reader。

正式读取按版本联合。`MaterialArtifactReaderV1`、公共阅读器、编制工具和 C20 索引消费唯一的 V1/V2 正文联合，按原件及精确解析读取，不用 current/latest 替代历史；V2 表格保留真实格坐标和首行原文作为上下文，不机械解释成确定业务字段；无法定位或解析不合格时明确失败，不生成伪段或占位正文。

### D-05 规范采用、公共发布和预置

`ProjectMaterialAdoptionV1` 保存稳定采用身份、修订、工程/空间、原件版本、来源公共发布、适用范围、有效时点和人工决定。规范整版采用，条款适用按三维工程条件及已确认补充条件判断；不提供任意取消强制条款的复选框。采用新版本形成新修订和影响记录，公共 v2 上架不会替工程升级。

采用写命令复用统一命令身份，`adopt`固定发布、空间与生效时间，`withdraw`固定已有采用及原因；`expectedRevision=0`表示首次采用，后续引用实际修订。服务端按精确发布取得原件，分别验证当前工程治理资格和原件读取资格；撤回本工程采用不要求继续持有原件读取资格。采用回执使用`material-adoption`引用，修订、审计与事件同事务追加；读取可指定采用修订，不以当前记录代替历史。

公共发布复用 C16 的审核、不可变修订、发布/停用、审计与 Outbox。增加 `material-publication` 与 `project-rule-set` 定义类型；定义归组键为 ownerScope/type/subjectKey，公共资料的 subjectKey 为资料项，既有工程定义保持原默认键，避免“整个系统只能有一份规范”。既有 project_id 字段可在内部保存技术命名空间，不创建实际系统工程。

普通公共资料的人工确认不要求先有工程或工作流运行。仅 `knowledge-revision` 复核任务允许省略 `waitingRunRef`；其余复核类型仍固定真实运行。服务端只在系统归属的 `material-publication` 确认入口，依据已登记定义和目标创建该任务，不接受客户端自报归属、定义类型或维护资格。用户提交资料 `publish` 命令，固定资料项、原件、实际成功解析、可见范围和 `expectedRevision`；服务端以当前会话、公共维护决定及资料范围复验后生成真实复核任务和人工决定，保留实际确认账号、时间、精确修订、证据、校验及策略。同一维护者可完成确认，不增加双人审批。C16 发布保存真实 `reviewTaskRef`/`reviewDecisionRef`，`MaterialPublication` 的 `user-confirmed` 仅投影该决定。

已审核预置包固定内容、来源、版本、外部批准记录及可见范围，按类型化 `preapproved-package` 发布来源保存真实依据，不创建虚假在线复核人/任务。外部批准与普通人工确认分别读取，预置包不能冒充普通内容确认。工程来源及其已发布派生内容只有显式选择、必要脱敏及公共确认后才共享；公共正文不得暗含无权原文。工程采用和规则集确认不能被包导入代替。

发布候选为独立 C04 头部工件，引用精确原件、解析和可见范围；由既有父工件访问要求继承来源权限。服务端补齐候选归属解析，不将同一解析工件复用为不同发布修订身份。

公共发布在C16的同一发布行保存有界原件/解析/可见范围头部投影，批准来源仍复用`publication_origin`和真实人工决定引用，不另存第二套批准事实。指定原件的发布读取不被当前新版替代，明确撤回返回撤回状态，不回退成旧发布。已发布原件的重解析可供当前阅读，正式业务仍冻结其实际使用的解析引用；重解析本身不触发新原件发布审批。

`share-derived` 沿唯一 `MaterialCommandV1.action.share-derived` 分支增加 `sourceProjectId` 与 `sharedText`，其余已声明字段保持；`sourceProjectId` 只选择待核验工程，`sharedText` 是用户明确提交的非空 UTF-8 正文，按字节上限 256 KiB，服务端不从 `artifactRef` 自动摘录或脱敏。`artifactRef` 固定该工程登记的派生工件而非文件原件；服务端同时复验提交者当前来源工程治理/读取资格与系统公共资料维护资格，按工程核对工件登记归属、C04 可读正文及已发布且未撤回领域来源，并逐项验证证据，不把用户自报引用当作读取资格。

共享只登记新的系统 `reference` 资料草稿，复用既有目录、原件、纯文本解析、幂等、审计与 Outbox，回原 `AtomicCommitReceiptV1`；来源工程、派生工件和原证据清单存于来源权限约束下的独立 C04 共享依据工件，公共文本原件不以私有原件为父工件、不继承开放私有原文的权限，登记或解析成功不自动发布。维护者沿原 `publish` 确认精确文本、原件、实际解析与可见范围，复用真实 C07/C16 决定及事务；发布前复验共享依据仍有效，发布后来源撤回或撤权不改写已发布摘要，新共享和来源读取继续检查当前资格。同键同载荷返回原结果，异载荷冲突，撤权后的重投仍拒绝；写入、解析或审计失败不得返回成功业务回执，未登记或未发布内容不得从公共目录读取。

### D-06 统一工程规则文档

在 contracts/project-rules 导出 `ProjectRuleSetDocumentV1`：规则集身份/版本、projectRevisionRef、适用性快照、sources、members、coverage、issues、availableScopes 及配置引用。来源项区分 adopted-standard/project-fact/reference/user-supplement，固定原件、解析、采用修订和可定位证据；用户补充依据保存提出人、内容和确认，不冒充规范。

`StructuredScoringRule` 继续是评分正文的唯一结构；阈值、判断准则、指标权重矩阵和原求值算法不变。`evidenceLocator` 使用评分专用二选一联合：既有规则保持 `{sourceSegmentId}`；工程编制规则使用 `{kind:"project-rule-clause",inventoryRef,clauseId}`，清单版本与条款均精确，同一条规则不得同时填两套定位。旧文件、预置包及历史评分按原结构读取。

`ProjectRuleMemberV1` 的正式评分成员只保存 C19 已发布 release/member 精确引用；工程规则草稿成员使用显式二选一联合：已有正式成员引用，或本批次评分候选键及精确候选版本。`RuleCompilationIncrementV1` 增加 `upsert-scoring-rule`，候选正文继续使用唯一 `StructuredScoringRule`，并固定真实 `sourceIds`、`clauseId` 与评分正文；服务端在同一编制任务收口时登记不可变 C19 候选工件并把候选键绑定到实际任务产出的精确工件版本，Agent 不能自报工件、发布或成员引用。草稿可保存候选分支；正式 `ProjectRuleSetDocumentV1` 只保留解析后的正式引用，业务运行不能消费候选分支。

`RuleCompilationManifestV1` 增加可选 `publicationBase`，仅含可选 `projectRuleReleaseRef` 与 `scoringRuleReleaseRef`，两者均使用既有 `KnowledgeReleaseRefV1`。服务端在受理编制请求时按当前工程、定义与发布状态解析并冻结；首次编制可缺席，已有工程规则或评分定义的续编必须固定对应基线。工程规则基线精确解析正式文档及条款清单，草稿 `baseRevisionRef` 仍独立；评分基线由 C19 读取完整精确版本。客户端自报引用不得扩大范围，确认时也不得用 latest 替换冻结基线。

评分发布继续使用 C19 的版本整体语义。工程规则与评分草稿均须显式保留或修改基线中仍需生效的成员，不能因只编辑一条规则静默丢失其余成员；来源和范围变化须保留可审阅差异。已有正式评分引用可直接保留而不重发，本批次新增或修改的评分正文继续走 `upsert-scoring-rule` 候选路径。

C19 发布前 MUST 使用冻结的 `configurationSetRef` 指标集合、精确条款清单、编制来源 manifest 与原评分内容校验候选：指标、条款、来源和评分正文必须可解析且一致，阈值、判断准则和求值继续走原 C19 模块。选择后的候选在集中确认中确定性解析为正式 C19 release/member 引用；未选、拒绝或仅存在于草稿的候选不得进入正式文档。

`StructuredScoringRuleDocumentV1` 增加 `project-rule-compilation` 文档分支，C19 评分来源绑定采用文件/工程编制可辨联合。文件分支保持 `sourceVersionRef` 与持久化证据引用；编制分支固定 `compilationSessionRef`、`draftArtifactRef`、`clauseInventoryRef`、`sourceIds`、真实来源联合、`agentTaskRef` 及规则文档/清单工件。`sourceIds` 必须解析到同一编制输入中的真实文件或已确认用户补充文本，用户文本不生成 `sourceVersionRef`、资料段或监测交付。

发布校验和冲突比较使用上述真实版本化来源联合；冲突排序与证据沿既有持久化证据联合或精确 `clauseInventoryRef + clauseId` 传递，不强制改造成文件来源。治理读 DTO、评分适配器和消费页面同步同一联合，只展示真实来源，不猜 latest；旧结果不改写。

同模块以 `RuleClauseInventoryV1` 唯一声明独立版本化条款清单：固定 `reference`、`projectId`、`projectRevisionRef`、`applicabilitySnapshotRef`、`sources`、`clauses` 及带理由的 `changes[{clauseId,reason}]`；`RuleClauseV1` 固定 `clauseId`、`sourceId`、`chapter`、`requirement`、`evidence`、`scopeIds`、`mandatory` 与 `applicability`（applicable/pending-review/not-applicable）。文件条款必须引用真实且非空的定位证据；用户补充条款的 `sourceId` 对应真实用户文本，允许无文件证据，但 `mandatory` 必须为 false。`ProjectRuleSetDocumentV1` 以 `clauseInventoryRef` 精确引用清单，覆盖项以 `clauseId` 关联条款；`RuleCompilationManifestV1` 可选 `clauseInventoryBaselineRef` 冻结既有清单；清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本；`RuleCompilationRevisionV1` 保存 `clauseInventoryArtifactRef`。

成员公共头包含 ruleId/version、名称、用途、适用条件、输入声明、来源及例外引用。用途联合为 identification-constraint、objective-scoring、judgment-scoring、manual-check；评分成员 payload 只引用 C19 精确评分成员/版本，正文由 reader 解析，不再抄阈值、判断准则、指标权重矩阵。识别约束表达必核查对象、证据及有限判断；人工核查表达对象、要求、证据与所约束业务范围。

配置成员沿 C18/C19 唯一事实源，项目规则目录是发布/消费入口，不是第二个评分库。新规则类型进入唯一 vocabulary；中文正文、大纲、差异和表格从同一结构生成。原型 JSON 不是最终 DTO，不直接作为导入契约。

### D-07 受限表达语法与求值

2026-11-12 用户明确要求本期同时增加 Agent 辅助提取运行事实，按[运行事实提取与输入绑定](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-fact-extraction-supplement.md)实施：规则声明与运行事实分开，实际绑定冻结对象、时空、观测/原文版本和来源性质；提取候选经确定性校验及必要的原 C07 复核后接纳，再交唯一表达式求值器。原文陈述、实测与模型估计不混标；安全条件不满足形成风险证据，不能当作候选记录不合法而阻止风险识别。

输入声明固定业务量、数据类型、单位和值域、目标/时间/空间/聚合口径及允许来源。业务运行绑定真实对象与冻结观测，不临时选最新、最大或平均值。允许标量引用、有限字面量、all/any/not、lt/lte/eq/gte/gt、in、区间以及 add/subtract/multiply/divide/abs 的 JSON AST；没有循环、赋值、脚本、动态函数或联网。

运行对象以唯一`RuleRuntimeTargetV1`表达：精确工序模型发布中的节点/装备/构件、既有监测序列所登记的测点身份，或既有风险事件二选一身份。规则目标声明由服务端类型化读取解析，唯一匹配自动绑定；无匹配或歧义返回`target-binding-required`及具体范围/规则，由原审阅或上下文选择补齐，不按近似字符串、首项、运行ID推断真实对象。完整契约见已批准的`../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-context-binding-supplement.md`。

规则目标初绑后的补充只通过`ProjectRuleRuntimeSupplementV1`追加表达：固定工程、原输入快照引用、可选上一补充工件、成员及服务端形成的登记人/时点；成员只能引用原清单中的规则/context，已有对象不能更换，原缺失绑定只可选择经窄读验证且符合原目标声明的真实对象。原快照、工作计划、规则/资料发布及适用性保持逐字不变；C21/C22及后继消费者使用同一领域解析函数读取“原快照＋精确补充引用”，不能从当前目录或新核查记录自动扩张。

校验 AST 输入类型、量纲和引用；加减量纲一致，乘除产生声明量纲，除零/非有限值返回输入问题。树深度32、节点1024仅是表达式入站资源边界，不是 Agent 调用预算。专业方法仅通过 versioned methodRef 引用已有受审领域函数；没有注册的方法返回 unsupported-method，不生成执行代码。

评分继续复用 C19 左闭右开归一和唯一求值，不用 AST 再实现阈值评分。评分来源定位及绑定联合只改变证据身份，不改变评分正文、归一、阈值判断或求值结果。定性准则继续复用 judgmentRubric；是否估计、档位及必要复核由已发布成员决定，不强制所有模型评分再人工确认。语义判断形成有证据候选，Schema/范围/引用校验不能冒充“已验证语义真伪”；不能确定的要求进入核对或人工核查。

C21/C22 事实消费按用户于2026-11-13批准的[字段补案](../../../../artifacts/reorganize-materials-and-governed-project-rules/identification-fact-consumption-supplement.md)实施：唯一 `RuleRuntimeConstraintResultV1` 和 `RuleRuntimeExecutionV1` 由 contracts/project-rules 声明；C21 V2候选/审阅固定已接纳 `ruleFactSetRef`，V2模型上下文增加可选 `ruleRuntime`。新宿主按工作项有界投影真实输入、事实及唯一求值结果，缺项不调用模型；历史正文不补造事实。C22原rule-consistency消费blocksCandidate，工程安全条件违反继续作为风险依据，候选合法性违反沿原ruleConflict拒绝。不增加依赖、迁移、预算或审批。

事实复核读取与人工修订按用户于2026-11-13批准的[运行事实 HTTP 与复核界面接线补案](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-fact-http-ui-supplement.md)实施：读取只经精确复核任务或精确事实任务目标，沿唯一 requirement、候选操作、事实条目、issue 与来源 Schema 分页返回，来源正文按当前阅读者权限复验，不把任务发起者的授权交给当前阅读者。同一候选的批量人工修订只替换请求明确列出的操作，其余保留原候选，manifest 引用与候选版本不变，沿同一校验器与同一真实来源 reader 重新校验；类型化修订记录保存原候选、原 manifest、原校验与新校验引用。该动作只保存修订，不写 C07 决定，也不改变 RI/RA 接纳事实的原事务；人工修改的原文陈述或估计在 C07 实际批准后仍按原接纳模块标为 human-statement。

### D-08 条款覆盖与部分可用

coverage 按条款清单逐条记录去向并以 `clauseId` 关联条款，状态为 rule/manual-check/not-applicable/needs-input/unsupported，分别引用真实规则、人工要求或依据。清单列出且判定适用的条款，在其每个所约束范围内须有唯一去向；缺失、待核对及不支持只阻止该条款涉及的范围，不阻断无关范围。判定适用且强制的条款不得以 not-applicable 排除。不要求每句话单独一条规则。

条款清单自身的完整性不由代码宣称证明：解析缺页、无法读取章节和语义疑点进入 issues 供用户核对，结构与引用校验通过不表示条款完整或语义正确。确定性结果分三类：结构与引用一致性、按范围发布就绪、运行人工核查就绪。发布就绪及V1运行沿`scopes[{scopeId,ready,findings}]`；V2运行按`contexts[{scopeId,context,ready,findings}]`分别表达实际对象和空间，不以范围汇总覆盖细项。

文件条款证据沿既有持久化证据联合读取；用户补充条款以 `clauseInventoryRef + clauseId` 精确关联，冲突比较不得把它改造成 `sourceVersionRef` 或伪资料段。

首次编制由同一有界编制任务产出条款清单候选并与规则草稿关联；已有清单由输入 manifest 精确冻结为基线；清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本，修改或删除须保留差异与理由。清单与规则草稿在原有最终确认中一并确认，不新设前置审批步骤，也不自动新建任务。

availableScopes 为工序、空间与业务用途的明确集合；发布检查固定编制输入清单和用户选择范围，范围可缩小到就绪的工序、空间和用途，但不能遗漏该范围适用的要求。可以发布就绪 A 范围，B 保持待准备，但不能借选范围排除 A 必须遵守的要求。

人工核查定义可发布，实际运行需要的核查结果另以规则集发布、规则版本、目标和观测时点精确保存；运行时只读取全部匹配的结果，只有 satisfied 放行，unknown、unsatisfied、缺失或冲突阻断依赖范围。观测时点由业务请求明确，不默认取最新。

新核查记录使用V2，逐规则固定真实`targetRef`及精确空间；不同规则可分别核查工作面和支护，不与同一根target全等比较。运行就绪按实际subject/空间context分别表达；错对象、错空间、错时点不可借用。V1核查保留原读取形状，不改写为V2事实。

V2核查可带可选且有界的`supersedesCheckRefs`，以人工登记的一次纠正明确指向被纠正的精确旧版本，并保存操作者及理由；旧记录保留。服务端只接受同工程、规则发布/规则版本、真实对象、空间和观测时点的既有记录，拒绝不存在、跨范围、循环或重复关系；没有纠正关系的多条独立有效结果仍冲突，不按时间或最新记录自动选值。运行就绪只处理本次冻结或显式补充选中的引用集合，未被接纳的新纠正不改变旧运行；新运行读取全部匹配记录后按同一关系确定有效结果，旧V1及无纠正关系的V2保持原语义。

核查缺项是业务等待，不按失败重试。等待固定原输入快照及受影响工作项；恢复只提交待补充成员和真实核查引用，由服务端按当前用户/工程/空间权限、预期运行版本、原等待及原规则清单复验后形成补充。I3先推进其它已就绪工作项，只有全部剩余工作项都缺核查时才等待；不拆分额外Agent任务，恢复保留原运行、检查点、任务身份及已耗用预算。补充的事务边界按已批准的[运行核查补充事务边界](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-supplement-transaction-boundary.md)执行：C04预写正文与清单独立提交，同一C03事务原子接纳补充、更新游标、登记业务审计与恢复成功回执；接纳失败时业务事实整体回滚，并允许保留未被业务接纳的预写工件。

### D-09 编制会话与类型化增量

`RuleCompilationSessionV1` 保存工程、发起者、当前输入清单和草稿修订；`RuleCompilationRevisionV1` 保存 immutable draftArtifactRef、clauseInventoryArtifactRef、baseRevisionRef、反馈/补充依据 Ref、任务/校验 Ref 与三类时间。领域会话记录草稿和协作，不调度另一套 agent loop。

`RuleCompilationManifestV1.publicationBase` 随输入清单冻结；用户明确发起新的修订请求时重新解析并冻结，不沿用其它任务或确认时的 latest。

新增独立 `WorkflowEntryModeV1` 值 `project-rule-compilation`；`StartWorkflowPayloadV1` 固定 session、expectedRevision、inputManifestRef 及已有 feedback/draft 引用，不借用其他业务入口。每次尝试仍由现有 WorkflowPort/C30 登记真实 run，薄 LangGraph 按 `prepare → authoring → finalize` 调用输入准备、既有 C08 authoring 和草稿收口，主结果族为 `project-rule-draft`，并以登记 run 作为任务的真实 parentRunRef；不能把会话ID伪装成未登记的工作流。用户反馈的后续尝试保留前一次 run/task/draft 引用，模型/工具循环仍完全由C08负责。

命令为 create-session、submit-feedback、compile-revision、confirm-and-publish、record-manual-check、request-source-revision；查询为 list/read-session、read-draft、read-source、read-diff、read-coverage、read-impact。confirm-and-publish 固定精确草稿 Ref、精确条款清单 Ref 与选定评分候选，与草稿一并确认，不新增前置审批。修订命令要求 expectedRevision，重复命令同载荷回原结果，陈旧输入返回 STALE_VERSION。

普通界面不能提交完整 `RuleCompilationManifestV1`，因为其中的目录修订、精确资料/采用/发布关系与当前工程配置只由服务端解析。按用户于2026-11-13批准的[编制选择输入补案](../../../../artifacts/reorganize-materials-and-governed-project-rules/rule-compilation-selection-input-supplement.md)方案 A，同一 `RuleCompilationCommandV1.action` 增加两个严格分支：`prepare-session {selection}` 以命令 ID 为新会话 ID，`prepare-source-revision {sessionId,expectedRevision,reason,selection}` 为原会话准备新的精确来源输入并继续原来源修订语义。唯一选择 Schema 只含 `scopes:ProjectRuleScopeV1[]`、`selectedReferenceMaterialIds:string[]` 与可选 `userSupplements:{sourceId,content}[]`；空间及工序节点沿现有工程/工序读取选择，必需工程事实与已采用规范由服务端按实际选中空间完整收集，参考资料只取用户明确选择的资料，补充正文只作 `user-supplement` 来源。客户端不提交目录修订、授权、工件引用或部署策略，服务端按当前会话/工程/实际空间、工序与资料资格，以及当前适用性、部署和已发布配置、C16 发布基线、真实采用/placement/原件/成功解析/元数据冻结唯一 manifest。必需事实或规范缺失、来源失效、歧义或超出既有限额时返回业务未就绪，不截断后假称准备完整；来源遍历沿原分页与数量上限，不在页面全库扫描。准备后仍沿原 C04 保存清单并调用原 store 的 create-session/request-source-revision 事务，不新增会话表或第二套编制器。来源目录在准备中变化按既有目录修订检查拒绝陈旧提交；同键重投返回首次登记的会话和冻结清单，不重新采集覆盖。回执仍为既有 `RuleCompilationCommandResultV1` 的 commit 分支，页面随后用原 compile-revision 启动真实 run/task。

编制命令与查询按用户于2026-11-13批准的[公共上传与工程编制 HTTP 契约补充](../../../../artifacts/reorganize-materials-and-governed-project-rules/remaining-material-rule-http-supplement.md)方案 A 实施：`RuleCompilationCommandV1` 保留原 action 的原字段，并以上述两个准备分支补齐普通界面入口，不接收额外工程、主体或授权字段；当前主体来自 Cookie，工程来自路径，服务端按原 action 所需资格、实际 manifest 空间和来源逐项授权。create-session、submit-feedback、request-source-revision 先保存实际 manifest/反馈 C04 工件再调用原 store.mutate，不接受客户端代写 artifactRef；两个准备分支先由服务端从选择形成清单并保存，再调用同一原事务。compile-revision 按 sessionId/expectedRevision 调用原 readPreparation，冻结实际 session/manifest/baseDraft/feedback/previousTask，并以命令稳定身份经同一个 WorkflowPort 启动 `project-rule-compilation`，真实 C30 run 作为 C08 parent；confirm-and-publish 调用原 confirmAndPublish 并固定用户选中的精确草稿/条款/评分候选和范围，继续原 C07/C19/C16 原子发布，不新增审批；record-manual-check 复用已接通的真实核查 writer 与证据验证。唯一 `RuleCompilationCommandResultV1` 为严格联合 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)`：补案中的 `WorkflowResultV1` 是语义名，实际唯一 Schema 为 `contracts/ports` 的 `StartWorkflowRunResultV1Schema`，新编制 HTTP 直接复用它；`AtomicCommitReceiptV1` 的唯一 Schema 提升到 `contracts/ports`，由 core 原路径重导出，避免 contracts 反向依赖 core 或复制 Schema，且不增字段。workflow 分支原样保留运行的成功、等待及失败结果，不把排队投影为草稿完成。

唯一 `RuleCompilationQueryV1` 放在 `contracts/project-rules`，经单个 JSON query 参数传递，OpenAPI 声明同一 Schema；单页默认50、最大50，cursor 绑定完整选择条件。`list` 返回当前获权会话页并按 sessionId 排序；`read-session` 返回唯一 `RuleCompilationSessionV1` 及已登记时才出现的最新 `RuleCompilationRevisionV1`、实际 workflowRunRef/agentTaskRef，失败尝试与有效 currentDraft 分别呈现；`read-draft` 的 section 取 header/members/clauses/sources/issues/scopes/configuration/findings/changes，header 只含文档身份及各数组计数；`read-source` 从该精确修订 manifest/正文定位来源并以当前读者资格读精确原件/解析，文件返回既有 `SourceDocumentBlockV1` 页，user-supplement 返回原有确认文本；`read-diff` 对比该修订精确 baseRevision 或冻结 publicationBase，均缺席才以空基线比较，不读取 current/latest；`read-coverage` 返回既有 `RuleCoverageV1` 页并保留 unsupported/needs-input/not-applicable 等真实状态；`read-impact` 复用实际 readImpacts 和 `ProjectRuleSourceImpactV1`，保留三级严重性、未解决与历史解决引用。结果各分支复用会话、修订、规则成员、条款、来源、问题、范围、发布引用、校验和覆盖的唯一 Schema；正文页固定 draftRef、section 和过滤，不跨修订续页；diff 条目按 kind 为成员/条款/来源/覆盖/范围变更，键用原对象稳定标识，每条携 change=added/removed/changed、对应唯一 Schema 的 before?/after? 及原已记录理由，不使用任意 JSON Patch 或自由 object。列表与单项都按真实 manifest 范围检查当前资格并在分页前过滤，来源正文另复验当前资料资格；无权与不存在统一隐藏，不返回授权上下文、模型内部思考或整个数据库投影。

独立编制策略未配置时，编制 action 明确未就绪，基础资料维护、会话/已发布规则读取和既有人工核查继续可用；不得注册空任务或以合成草稿回退。

Agent 只提交 upsert-clause、remove-clause（均携理由）、upsert-rule、upsert-scoring-rule、link-source、record-coverage、raise-issue、propose-resolution 等领域增量，确定性模块逐项接受/拒绝及原因；不能通用 JSON Patch、整对象覆盖条款清单、直接发布、取消强制要求或覆盖人工裁决。`upsert-scoring-rule` 与工程规则同一编制任务产出，复用 C19 评分正文与校验，并由服务端登记候选工件；它不另建任务、不重置预算，也不增加一次审批。一个批次可同时形成工程要点、评分候选和相关知识候选，分别保存目标类型与校验；用户在集中审阅中选择明确产物，不能将未确认项混入发布。

### D-10 有界任务与跨任务上下文

编制任务的输入资格包含读取冻结基线所需的实际登记资源。正式HTTP组合在创建run前按清单、已有草稿/条款、上一任务的冻结输入与投影、精确C19基线及C18指标工件取得C04访问快照，经当前主体复验后保存输入工件的父引用并冻结C08授权；不同业务分支沿同一父授权传递实际空间和来源资格。工具可见对象仍受当前manifest和白名单限制。缺必需输入保留业务阻断原因，事务失败不登记部分运行；重投消费已保存输入，不重新取得其它基线。此项不增加公开Schema、工具权限、预算或审批。

新增 C08 taskType `project-rule-compilation`，复用原 C08 transcript/context、registry 及持久任务集合；不替换或重复注册 `knowledge-authoring`。新增任务输入携带 compilationSessionRef、baseDraftRef、inputManifestRef、feedbackRefs。固定提示/工具定义前缀保持稳定，按真实端点规格做上下文组织或投影，保留可回查原始消息、工具配对与来源，不保存内部思维链。

一次会话可对应多个由用户新请求触发的有界任务；继续原失败任务不重置预算，创建新修订任务必须记录用户请求与前任务引用，不能自动无限换任务。失败保留有效草稿和诊断，重新校验后才能提交新候选；失败修订本身不可批准。

工程编制预算沿用知识编制档位，并使用独立的 definition、prompt、tool 与 budgetPolicy 版本 Ref；旧任务台账不因新类型重置。既有 turn 主控、累计 input+4×output 兜底、辅助评分2 turns/512K、风险候选3 turns/512K、单loop生成128K及重复工具保护保持。每次评估需要 Agent 判断的指标仍一起评分，不按单指标拆任务刷预算。新增工具分页或正常多loop不受额外次数限制。

上述 entryMode/taskType 仅进入契约与任务注册，不新增依赖或数据库枚举迁移。

部署目录以可选 `project-rule-compilation` 策略承载独立运行身份；策略正文的唯一 Schema 位于 `core/project-rules/service.ts`（`schemaVersion: "1"`）并由同模块 index 导出，`DeploymentPolicyTypeV1Schema` 与目录复用该 Schema。正文只含 `policyRef`、`graphVersion`、`definitionRef`、`incrementSchemaRef`、`validationPolicyRef`、`catalogToolRef`、`sourceToolRef`、`budgetPolicyRef`，均使用精确版本引用。`budgetPolicyRef` 必须唯一解析目录中同工程已批准的预算成员，模型、prompt、tool、harness 引用及数值沿用该成员，不在编制策略中复制；编制沿用知识编制预算档位，但保留独立的 definition、prompt、tool 和 budgetPolicy 版本身份。

编制 `graphVersion` 只从该精确策略读取，既有父 WorkflowPort 对编制 start 按此版本核对，其他入口继续使用父级 `graphVersions`，不扩展第二套图版本事实源。未配置策略的安装仍可维护原件，但编制能力明确未就绪；策略缺项、预算未批准或错版本、模型能力不足、共享 Agent 定义不一致时拒绝启动，不注册空实现，也不回退到 `knowledge-authoring`。真实 checkpoint 图状态携带实际 run、thread 与 `graphVersion`，现有 PostgreSQL checkpoint 验证器按对应策略核对；MemorySaver 通过不能作为宿主证据。

公共原件解析/索引是受控技术处理，语义规则编制以工程会话为根；公共参考可在这些任务中按需提炼，之后显式共享。首次公共入库不依赖工程、LLM或全书语义提炼。

### D-11 集中确认和事务收口

候选形成 → 内容/引用/表达校验 → 冲突及缺项 → 用户反馈修订 → 精确候选确认或公共资料维护者确认 → C07/C16 决定与发布；工程规则确认在同一动作中完成 C07/C19/C16 决定与根工程规则发布。复用既有 review/knowledge 生命周期，增加批次选择关联；不强制复核人与编制者不同，不为每个段创建审批任务。

确认命令固定 expectedRevision、selectedArtifactRefs、availableScopes 和来源清单；公共资料确认另固定资料项、原件、实际成功解析和可见范围。提交时检查当前权限、输入有效性、人工决定及每个选定产物版本。

确认将清单内冻结的工程与评分发布引用分别传给 C16/C19 作为各自 `baseReleaseRef`。基准与当前登记发布不一致时返回陈旧/待修订，保持原任务输入、草稿、任务与预算；不自动换基、自动新建任务或重设预算。连续两次正式修订仍各由一次用户确认在同一 C03 事务完成 C07/C19/C16，失败合并回滚。

在 C07/C19/C16 adapter 内提供接收现有 `TransactionContextV1` 的领域操作，由一次工程规则发布命令持有 C03 事务：C07 写任务/决定，C19 将选定候选解析并发布为精确评分成员，C16 在同一 PostgreSQL context 读取批准证明并发布根工程规则，修订、依赖、回执、审计和 Outbox 也使用该事务。任务、决定、C19 发布、工程规则发布分别保留实体记录，Outbox 事件关联本次审计；批次记录固定全部选定对象。未选或拒绝候选不参与解析，任一步失败全部回滚，不形成评分或工程规则的半发布。不增加嵌套事务或通用多审计事务框架，也不额外审批或新建任务。正式提交复验当前权限、expectedRevision、候选所属任务、条款清单、冻结指标/来源和可见范围；同命令重投返回既有结果，异载荷冲突，撤权后的重投不能绕过当前权限。候选工件可在事务前耐久，不能因此成为正式结果。确定性组合已批准成员仍自动派生；新增含义才需用户确认。

运行核查补充沿同一 C04 预写与 C03 接纳模式：物理预写不属于业务回滚范围，接纳、游标、业务审计与成功回执原子成立，详见[运行核查补充事务边界](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-supplement-transaction-boundary.md)。

### D-12 工具、公共检索与必需规则

评估侧按用户批准的[评估规则冻结补案](../../../../artifacts/reorganize-materials-and-governed-project-rules/assessment-rule-freezing-supplement.md)方案 A 实施：C25 在原登记事务开始前通过服务端窄端口冻结规则及 C04 必需清单，新 `AssessmentInputSnapshotV3` 保留 V2 字段并必含 `ProjectRuleRuntimeSnapshotV2`；V1/V2 历史按原形状读取。公开准备命令不增加客户端规则正文。V2 规则读取按真实 subject/空间选择，risk-event 不伪造 nodeId。评估运行分别保存核查补充、事实集合和事实任务引用，沿原 C03 事务接纳与恢复，不改变 C19、P/C、矩阵或任务预算。

C22 正式提交按[候选收口规则检查补充](../../../../artifacts/reorganize-materials-and-governed-project-rules/candidate-closing-rule-gate-supplement.md)复用 C21 精确上下文读取：只检查实际接纳 V2 组的原成员上下文，按完整引用去重，在最终记录事务前重新检查冻结规则及登记来源；不替换补充、调用模型或扩大到无关组。

双路融合按[融合一致性补充](../../../../artifacts/reorganize-materials-and-governed-project-rules/retrieval-fusion-consistency-supplement.md)执行：保留唯一 `weight/(k+rank)` 公式，两路在同一可见过滤及原候选上限下独立召回，应用按实际名次确定性融合；同分按 pointId 排序，不使用语义不同的服务器 weighted RRF。p95 计量双路并行召回至融合完成的实际耗时，原阈值保持。

2026-11-11已批准的[公共检索正式宿主补充方案](../../../../artifacts/reorganize-materials-and-governed-project-rules/public-retrieval-host-supplement.md)补齐正式接线：部署可选`publicRetrieval`只引用精确`policyRef`和`budgetPolicyRef`，公共策略沿`riskflow-system`技术命名空间登记，不选择首个工程策略；未配置时基本维护可用而公共检索明确未就绪。C06按精确引用读取实际材料授权决定并复验当前资格；模型唯一请求信封可带`materialAccessDecisions`，网关原始响应/诊断及C04父工件读取均传递真实决定，公共资格不授予工程权力。

V2部署质量以固定混合基准在实际共享collection测量双路、RRF、泄露与p95；每个新资料代际仍逐项完整对账，两者同时通过才可激活，不要求逐文件相关性标注。V2数据集使用唯一owner/source/member联合；部署报告信封固定数据集、策略、模型、兼容引用、collection、基准代际和服务版本，仅运行内复用匹配配置的报告。V1数据集/逐代际质量和历史保持，缺证据、错版本、质量或报告耐久失败均不就绪。实际代际完整性与基准语义质量分别记录，不混称为新资料召回率。

本节的具体接缝按2026-11-10已批准的[公共原文检索与正式规则消费补充方案](../../../../artifacts/reorganize-materials-and-governed-project-rules/retrieval-runtime-design-supplement.md)实施：C20增加V2归属/来源联合，新查询按模型与投影兼容策略共用collection，公共发布代际只建一次；两路和融合使用同一可见成员过滤，V2回收只删除指定代际点。V1历史工件、集合与结果按原引用读取。公共发布事务另发`materials.material-index-requested.v1`，独立消费者记录真实双索引就绪，索引失败不延迟来源撤回生效。

新正式业务使用`ProjectRuleRuntimeSnapshotV2`，唯一读取联合保留V1历史。根固定工程/修订/观测时点，每个binding固定scopeId及唯一release/document，内部contexts按实际工序节点或既有风险事件和精确空间分别固定applicabilitySnapshotRef、完整requiredManifestRef及逐规则targetRef/checkRefs。同范围多定义不按latest选择；新RI上下文V2信封保留原五项，规则成员带对应context，完整必需清单不按Top-K裁剪，也不复制C19评分正文。核查缺失只等待依赖context；显式恢复只追加实际核查引用，保留原规则、来源、适用性与任务用量。提交同时核对登记来源失效，不仅等待异步impact。

已批准的[运行核查补录与纠正方案](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-manual-check-recovery-supplement.md)沿现有C04/C03持久化该恢复接缝：补充正文写入C04，运行状态只保存可选`projectRuleSupplementRef`；补充接纳、游标、业务审计和恢复成功回执在同一C03事务原子成立，不新增表或迁移。[已批准的事务边界](../../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-supplement-transaction-boundary.md)进一步确定：C04预写正文与清单独立提交，接纳失败时业务事实整体回滚并允许保留未被业务接纳的预写工件；提前接收的恢复请求回执不等于恢复成功，失败不写业务成功。WaitingRef/ResumeCause及C24内部联合增加规则核查分支，恢复请求不接受客户端上传结果或判权快照。正式writer按登记记录核验file/manual/interface证据，HTTP、SSE与既有规则/监测UI只消费同一运行版本和返回的精确核查引用，不新增人工审批。

C11内部适用性冻结端口在当前工程读取资格下消费精确工程/空间修订，复用`buildApplicabilityMetadataSnapshot`及来源provenance、既有适用性表和C03审计/回执。已有精确快照可复用但须匹配工程/空间；缺席时登记本次运行真实读取，不猜目录首项。冻结不修改工程/空间业务修订，不授工程写资格，不增加公开写入口或迁移。I1传实际工序模型引用；C21/C22、RA和处置/校准/报告消费同一版本联合并按实际工作项/空间选择原context，不重选或扩大来源。具体按已批准`../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-context-binding-supplement.md`实施。

只读领域工具为 list-materials、read-material-structure、read-material-text、read-material-table、read-material-neighbors、read-published-rule-members、read-compilation-draft、read-validation-feedback；均解析服务端登记身份、当前权限及冻结范围，不能自由路径/Shell/数据库/网络。

公共发布集与工程私有发布集组成任务的精确检索 manifest。已发布解析原文可生成索引成员，不要求先编制完整机理包；C20 的 BM25/向量使用同一受权成员集合，在召回前过滤。保留实际引用、版本、来源作用，支持精确原文和相邻块。公共索引按公共发布复用，不按工程重复原件或向量；私有部分按工程隔离。

必需规则由 ProjectRuleSet resolver 按范围/条件确定完整 manifest，独立于 Top-K。较大集合分页读取并按既有工序工作项组织；同一任务的分批读取不重置预算，不能静默摘要删规则。RI-S56五项上下文保持，新增规则约束放在版本化上下文信封内，不把五项定义改成六项。RI-S57直接进入原确定性校验，不再由同一Agent自审。

### D-13 来源影响、输入成员与切换

来源影响的业务消费共用D-12正式规则读取与门禁；分范围修订只解决实际覆盖事项，同一规则定义更早发布的剩余待办也按覆盖处理。已冻结任务不自动切换发布或扩张公共检索集。

每个工程维护单调递增的编制输入目录修订 `catalogRevision`。工程资料登记、原件替换、placement 范围调整或移除、规范采用修订 MUST 在原事务内推进该修订；纯名称等展示信息、普通重解析和未被工程采用的公共新版本不推进。清单中的 `catalogRevision` 由服务端读取并冻结为工程事实，同时固定精确资料项、原件、解析、信息和采用修订；整数不能替代这些版本引用。受理和发布只检查冻结输入的相关变化，不以无关范围变化阻断全部范围。

`selectedMaterialIds` 明确表示人工选定项；空数组表示按清单中的已登记空间和资料作用选择。非空选择保存成员索引，用于定位某项之后被移出范围或移除。输入范围索引持续纳入该范围内新增的相关工程资料和采用关系，即使尚无规则依赖边；新增未选资料的相关性待核对时必须形成事项，不能视为无影响。

发布事务同事务保存该发布的实际输入成员索引，按规则范围记录资料项、原件、解析、信息和采用修订，并包含尚未形成具体规则依赖的成员。影响查询从来源、成员和范围索引按键与游标分页，不读取全库清单工件。

在现有工程资料目录命令联合补入 `revise-placement`：固定资料项、`expectedRevision`、调整后的实际空间范围、`active/removed` 状态及理由。placement 只追加不可变修订；初次登记保存实际空间范围，后续事件以登记的前后范围为准，不使用操作者拥有的全部空间。移动须同时具有旧范围与新区间的当前维护资格；移除是业务停用并保留原件、解析和历史证据，公共资料停用仍走公共发布撤回。

补入 `record-parse-correction`：维护者固定资料项、`expectedRevision`、精确旧解析、精确更正解析及理由；两份引用必须不同，且都是同一原件的成功解析成果。服务端核对实际归属和当前维护资格后，在原事务追加纠错事实、审计和专用事件；不修改旧解析、不重发原件、不增加规则发布审批。普通 `material-parse-completed` 只更新技术处理状态与阅读提示，重复解析、相同输出和失败重试都不自动视为纠错；纠错只能由用户从资料阅读器显式登记。

来源影响 DTO 固定事件、工程、精确规则发布、范围、受影响规则 ID、原因、前后来源引用、严重性和解决发布引用。严重性为提示、仅阻止受影响新准备、阻止受影响在途：未被采用的公共新版只提示；相关工程资料新增/替换/移出/移除及工程采用变化使对应新准备待核对；明确公共撤回、解析纠错和规则自身明确失效阻止受影响在途的下一行动及正式提交。旧解析仍可按精确引用阅读；更正解析须经后续规则修订和原集中确认才能成为正式依据。

Outbox consumer 在既有消费回执事务中幂等登记影响和后继事件，不创建 Agent 任务、不自动发布规则。重复事件不重复登记；迟到事件按事件携带的精确修订和输入成员与已登记事实比较，不把已解决事项倒退，也不覆盖更新发布。用户通过原 `request-source-revision` 冻结新来源，在同一编制会话内修订、审阅和集中确认；新发布只解决其实际覆盖且已核对的影响，不批量清除其它范围待办。未解决事项只在对应业务准备/提交入口阻断，历史和无关范围继续。

普通新发布后，在途使用原冻结版本，UI 显示旧依据；明确撤回或失效在下一行动及正式提交入口阻止受影响在途结果，已形成事实不重写。账号/资料撤权同样在后续读取和提交生效，已发出的模型请求不承诺瞬时追回，实际消耗仍留存。旧规则重新启用必须形成新决定，不移动历史指针。校准建议即使产生新评分成员，也要经其人工治理，再将涉及的工程规则成员纳入修订确认，不能从校准入口绕过本目录生效。

### D-14 监测标准交付与证据

在 contracts/engineering-workspace/monitoring-workspace 定义统一 `NormalizedMonitoringDeliveryV1`：contractVersion、deliveryId、sourceRef、observations；单条固定 recordKey、monitoringSeriesRef、observedAt、value、unit、quality、`EvidenceReferenceV2[]` 和可选 correctionOf，不再使用没有登记实体的 pointRef/indicatorRef。服务端从精确序列修订取得工程、空间、监测对象、指标、参数码、单位及换算/基准定义，不按名称、导入行键或最新版本猜测目标；本次不新增独立测点实体。

交付头使用 file/manual/interface 来源联合并保存真实交付身份。文件经已确认理解方案生成 DTO，每条观测固定实际原件、解析及行列/文本定位；跨文件基准和更正证据也逐条保留。手工和标准接口的逐条证据由服务端以本次交付引用及记录键形成，不生成文件资料段。客户端不能同时提交一张替代服务端文件读取的完整表。

新增标准监测 V4 样本工件与来源联合，批次、样本及快照通过唯一共享证据联合读取。V4 文件分支固定 sourceVersionRef/sourceSegmentSetRef，manual/interface 分支不伪造这两个引用；V4 继续调用既有 C14 单位/基准计算、批次追加、样本关系、事务和快照算法。V1～V3 工件与冻结快照按原版本读取，不改写、不用宽松解析或伪文件迁移。

手工录入主体由服务端取当前认证账号，登记时间取首次受理事实。接口沿用当前认证主体及工程/序列写资格，`interface` 分支的 `sourceRef` 只表达提交者声明的上游来源版本，实际提交账号另记审计，不冒充设备认证。原始接口交付键与声明来源一并保存，不能用本地命令 ID 掩盖上游重投。同一工程 deliveryId 固定首次输入及摘要：同载荷重投返回原回执，异载荷返回 IDEMPOTENCY_CONFLICT。

标准交付 HTTP 载荷由同一 contracts 模块的 `MonitoringDeliveryCommandV1Schema` 声明：既有 `schemaVersion/commandId/idempotencyKey/issuedAt` 身份加 `delivery`。delivery 复用规范交付字段，公开来源限 `{kind:"manual"}` 或原 `interface` 分支；不接收手工录入主体、录入时间或客户端自报工程、授权。HTTP 用当前认证主体补齐手工来源并经唯一规范交付 Schema 校验，调用原 `registerDelivery`；该方法按首次受理事实确定最终登记主体、时间及逐条证据。文件交付仍由已确认文件方案沿同一入口提交。查询由路径固定工程和 deliveryId，使用当前读资格返回原 `MonitoringDeliveryReceiptV1`，不把序列部分失败改写为整批成功。

一次交付按精确序列收口；每个序列的分组、跨既有批次更正、样本、序列回执和审计在同一事务成立或回滚。`correctionOf` 必须定位同序列同观测时点的实际旧交付/记录，按旧批次分组后调用同一 C14 追加逻辑。任一序列失败不回滚其他已成功序列，重试不重复登记成功序列，失败序列返回稳定原因。

没有显式更正关系的多来源记录全部保留。同一时点存在不一致有效值时，只有已确认的版本化选用/质量策略可以决定取值；没有可适用决定时返回冲突及受影响范围，阻止依赖该值的新快照正式消费，不自动取最后一条。历史快照保持原值；新快照分别记录来源选择与数值特征计算。新读数不重编规则，基准/换算/评价变化才修订相关配置。

### D-15 HTTP、事件与宿主

复用 C09 当前会话、命令确认和有界 HTTP/OpenAPI，新增闭合端口如下；路径为实现契约，不修改当前规划阶段的正式路由。

| 范围              | 入口                                                                                                           | 输入/输出                                                                                             |
| ----------------- | -------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 系统资料          | `/api/v1/material-library/materials` GET、`/api/v1/material-library/commands` POST                             | 分类/分页读取；类型化导入、信息、发布/撤回、共享命令；精确引用回执                                    |
| 公共原件/解析     | `/api/v1/material-library/materials/:id/originals/:versionId` GET                                              | `MaterialDocumentQueryV1` 的 metadata/original/parses/content；仅精确原件与成功解析，不接收自由路径   |
| 公共批量上传      | `/api/v1/material-library/source-imports`                                                                      | 复用既有 create/stage/parse/status 协议，owner由路由解析                                              |
| 工程资料命令/影响 | `/api/v1/projects/:projectId/source-imports/commands` POST、`/api/v1/projects/:projectId/rule-compilation` GET | source-import 复用既有 placement/解析纠错并回 `material-revision`；影响按来源、成员和范围游标分页读取 |
| 工程采用          | `/api/v1/projects/:projectId/material-adoptions` GET/POST                                                      | GET 按 list/adoption 读取当前或精确历史；POST 采用/替换/撤回回执，不返回公共正文                      |
| 工程编制          | `/api/v1/projects/:projectId/rule-compilation` GET/POST                                                        | D-09闭合命令查询；POST 含两个选择准备分支；返回会话、任务、草稿、校验或发布引用                       |
| 标准监测          | `/api/v1/projects/:projectId/monitoring-deliveries` POST、`/:deliveryId` GET                                   | D-14交付与逐项/逐序列回执；同id异载荷冲突                                                             |
| 运行事实读取      | `POST /api/v1/projects/:projectId/rule-facts/queries`                                                          | 精确复核任务或事实任务的 facts/sources/source 读取；分页上限50、结构化原因码                          |
| 运行事实修订      | `POST /api/v1/projects/:projectId/rule-facts/revisions`                                                        | 同一候选批量人工修订；沿既有命令身份字段、幂等键与 C03 事务登记                                       |

公共上传按用户于2026-11-13批准的[公共上传与工程编制 HTTP 契约补充](../../../../artifacts/reorganize-materials-and-governed-project-rules/remaining-material-rule-http-supplement.md)方案 A 实施：`/api/v1/material-library/source-imports` 的 GET 读取、POST 命令固定服务端 `ownerScope={kind:"system"}`，请求不接受 projectId、工程修订、空间、actorId、授权上下文或客户端工件正文引用。唯一 DTO 放在 `contracts/engineering-workspace/document-workspace.ts`，共享文件名、媒体类型、大小、状态与命令身份的原 Schema；工程 SourceImport 原协议保持，公共批次不产生 sourceVersion、ingestionRef 或虚构工程对象。POST `MaterialImportCommandV1` 使用既有 `schemaVersion/commandId/idempotencyKey/issuedAt`，payload 为严格联合：`create-batch {batchId,files}` 为1～50项，每项为现有 `{itemId,fileName,mediaType,byteLength}` 加 `category:"standard"|"reference"`（默认 reference）及可选 `MaterialMetadataInputV1`，名称缺省取原文件名、documentType 缺省 other，大小、类型、批次总量与上传并发沿现有 SOURCE_IMPORT_LIMITS，分类随创建确定、后续沿原资料信息修订且不新增分类转换动作；`stage-file {batchId,itemId,contentBase64}` 沿既有编码、真实字节数与文件类型验证，成功登记未发布公共资料草稿和真实原件并自动安排技术解析，无需先提供业务来源信息或模型配置，返回已登记批次状态而不把排队回执说成解析完成；`retry-items {batchId,expectedRevision,itemIds}` 只重试该批次失败项，已登记原件、成功解析和同键事实保持，不因重试新建资料版次；`parse-original {originalRef}` 对当前有维护资格的精确公共原件显式重解析，解析器及策略从当前部署解析并在作业中冻结，请求不自选模型、解析器或预算，返回实际登记的精确 parseResultRef 及真实状态。公共上传得到未发布草稿，正式公共发布仍沿既有 C07/C16 确认，不设第二个上传提交/审批步骤；工程 create/stage/commit 草稿协议不变。

GET `MaterialImportQueryV1` 为 `kind=list`（cursor、limit 默认50最大50）或 `kind=batch`（batchId），结果 `{kind:"batches",items,nextCursor?}`/`{kind:"batch",batch}`；POST 复用批次结果，parse-original 返回 `{kind:"parse",parseResult}`，parseResult 使用唯一 `MaterialParseResultV1`。`MaterialImportBatchV1` 复用 batchId/revision/createdAt/updatedAt，items 复用原文件与状态字段并携 category、信息输入、uploaded、error 及实际成立后才出现的 materialId/originalRef/parseResultRef；公共 item 不含工程来源、空间或整理任务字段，解析历史/正文复用已批准的原件 GET，不增加并行状态真相。批次只对创建者的当前公共维护资格开放，资料草稿继续按既有 MaterialReader 规则读取；已撤权账号不能借旧批次或旧回执上传、解析或读草稿，原件授权及公共指定范围不因批次所有权扩大。

批次持久化复用 source_import_batches/source_import_jobs 的现有 namespace、owner、state/payload 和作业租约，不创建工程行；两表的 project_id 是存储命名空间且无工程外键，系统归属由服务端选用现有系统命名空间，不接受客户端填入该值。在现有 SourceImportService 与 Worker 中提取可共用的批次/作业流程，系统分支调用 MaterialCatalog 和 MaterialDocumentConversionAdapter，工程分支继续原登记、草稿解析与正式来源绑定；共用解析、规范化和 V1/V2 正文算法，不复制第二套转换器。现有 `source-import-processing` 事件仍只负责唤醒耐久作业，作业归属与输入以服务端登记行为准。批次、原件、解析请求和最终结果分别沿既有事务阶段登记，C04 可留下尚未接纳的预写工件；原件/批次完成/审计/Outbox 任一步失败都不能登记对应成功状态或返回该阶段成功回执。同键同载荷读回原事实，异载荷冲突，重启/租约重领不重复上传或解析；失败解析保留旧成功成果，普通重解析不自动登记解析纠错或改动工程采用。

`share-derived` 复用系统资料命令路由，不在工程路由重复增加入口；`sourceProjectId` 只用于选择待核验工程，服务端必须在同一命令内同时验证来源工程治理/读取资格和公共资料维护资格。正式宿主仅在材料存储、真实来源解析、已发布领域来源核验、C04/C03 事务及审计端口完整时激活该命令，缺端口时不暴露可用能力或返回伪成功；公共读取只返回获确认文本及公共原件/解析，不返回受限来源正文。

公共原件与精确解析读取按用户于2026-11-13批准的[资料读取与工程资料命令 HTTP 契约补充](../../../../artifacts/reorganize-materials-and-governed-project-rules/material-http-read-contract-supplement.md)方案 A 实施：`GET /api/v1/material-library/materials/:id/originals/:versionId` 的 `:id` 为登记的 materialId/原件 entityId，`:versionId` 为精确原件版本；服务端核对系统归属，工程原件不得经该路径读取。唯一 `MaterialDocumentQueryV1`/`MaterialDocumentResultV1` 在 `contracts/engineering-workspace/document-workspace.ts` 声明，严格区分四种模式：`metadata` 无其它参数，返回精确原件、资料项、当前信息修订、可选当前成功解析与该原件公共发布；`original` 无其它参数，返回获权原始字节，复用原文件流响应、超时及安全文件名逻辑；`parses` 可选 cursor，limit 默认50、最大50，返回该精确原件的真实 queued/running/succeeded/failed 解析历史页，不返回内部诊断正文；`content` 必含 `parseResultId`、`parseResultVersionId`，可选 cursor、limit（默认50、最大50）、`sourceSegmentId`、`tableId` 及非负 `rowOffset`，返回精确 `originalRef`/`parseResultRef`、复用既有 `SourceDocumentBlockV1[]` 的最多50块、`totalBlocks` 与可选 `nextCursor`，表格沿既有行窗口上限。解析必须成功且属于该精确原件，页游标固定原件、精确解析与过滤参数，历史不追随 current。所有模式沿同一 MaterialReader/C04/C06 当前资格；公共维护权不开放指定范围或工程原文，普通读者只能读当前获权已发布原件及其真实解析。

工程采用读取按同一补案实施：`GET /api/v1/projects/:projectId/material-adoptions` 由路径固定工程、Cookie 固定当前主体；唯一 `ProjectMaterialAdoptionQueryV1`/`ProjectMaterialAdoptionResultV1` 在 `contracts/materials` 声明。`list` 可选 cursor，limit 默认50、最大50，按 adoptionId 稳定排序，仅列各采用关系的当前修订并含 active/withdrawn；`adoption` 必含 adoptionId，可选正整数 revision，有 revision 时精确读取历史，缺席时读取该关系当前修订。结果为 `{kind:"adoptions",items,nextCursor?}` 或 `{kind:"adoption",adoption}`，采用关系不含公共正文。读取沿 `knowledge-modeling.governance-read`，按采用关系实际空间做当前资格过滤；单项无权或不存在统一拒绝，列表排序和页大小有界，游标绑定工程与查询分支；撤回记录和历史继续可追溯，不要求重新拥有已撤销原件的读取资格才能查看本工程采用事实。原 POST 不变。

工程资料命令按同一补案继续使用 `POST /api/v1/projects/:projectId/source-imports/commands`：在唯一 `SourceImportCommandV1.payload` 的 `revise-placement`/`record-parse-correction` 分支复用 `MaterialCatalogMutationCommandV1.action`，不复制字段；原 create/stage/update/commit/retry/revise-source 分支保持。`SourceImportResultV1` 的 `material-revision` 分支只返回既有 `material-placement` 或 `material-parse-correction` 的精确已登记引用；身份沿原 schemaVersion/commandId/idempotencyKey/issuedAt，服务端固定工程 owner 后调用同一 `MaterialCatalogService`。领域服务复验旧/新实际空间、expectedRevision、同原件不同成功解析及理由，沿原 C03 事务返回结果；HTTP 不预先发成功回执，也不以原件重解析冒充纠错。本补案不新增公共批量上传或工程编制查询载荷，既有上传与编制任务仍按原规划推进，不因本次读取接线记为完成。

公共批次保留既有10MiB单文件、50文件/100MiB批次与后台恢复；公开目录每页最多50项。`revise-placement`、`record-parse-correction` 和来源影响读取沿用当前会话、命令身份与工程目标，不接受客户端自报归属、空间权限或维护资格。采用、原件读取、编制、工程资料修订和监测的身份、作用与错误都入统一审计。返回沿既有 AUTHORIZATION_DENIED、STALE_VERSION、IDEMPOTENCY_CONFLICT、BUSINESS_BLOCKED；缺项查询用类型化 reason（missing-input/source-changed/source-withdrawn/pending-review/unsupported-method），技术错误不伪装为空目录。

新事件在 contracts 唯一注册：material-catalog-changed、material-publication-changed、material-adoption-changed、material-parse-completed、专用解析纠错事件、project-rule-set-published/source-invalidated、monitoring-delivery-recorded；目录和纠错事件携带实际归属、资料项、精确前后来源/范围及修订，普通解析完成事件不得被 consumer 解释为来源失效，同一 Outbox/consumer receipt 去重。基本宿主接公共目录/原件/权限/工程维护，完整宿主再接解析、索引、编制和业务推理。解析、检索、模型分别显示就绪，不把公开原文发布与双索引完成混为一态，也不单路假回退。

运行事实读取与修订沿同一补案在 D-15 既有会话、命令与有界契约内闭合：查询主体只含领域载荷，当前用户、工程、时间与授权由服务端注入，`target` 为精确复核任务或精确事实任务的严格联合，查询分 facts、sources、source 三种，事实按同一不可变 manifest 的 requirements 顺序分页、单页最多50行，未报告要求仍以 missing 行呈现，来源只沿原冻结来源目录与正文 reader 读取并复验当前阅读者权限。修订命令沿既有 `schemaVersion/commandId/idempotencyKey/issuedAt` 身份，先核对真实任务仍待决定、类型为 rule-facts 且原候选、校验与 manifest 精确匹配；C04 保存原候选的后继候选与类型化修订记录，C03 在同一事务登记修订记录引用、审计与回执，预写工件不等于复核或运行接纳成功。C08 任务详情新增可选 `domainReview` 安全投影，`agent-task.resume-task` 在保留原 `resumeEvidenceRef` 分支的同时增加用户补充分支，两者都在既有契约内闭合，不新增审批、能力、依赖或迁移。

### D-16 现有 UI 内实施

事实复核后的显式同任务续办按2026-11-14用户批准的[续办补案A](../../../../artifacts/reorganize-materials-and-governed-project-rules/rule-fact-review-resume-supplement.md)实施：contracts/ports唯一声明`ruleFactReview:{expectedTaskVersion,reviewTaskRef}`，加入原`agent-task.resume-task`的`user-confirmed`严格分支。服务端通过注入C07窄读取得当前用户可读的真实已决定记录，核对工程、任务、原候选、manifest、校验与父运行，C04预写真实恢复凭据；同一C03恢复事务比较任务版本及精确domainReview，登记凭据、pending、审计和排队回执，失败回滚且预写不生效，同键重投不再次恢复另一等待。原resumeEvidenceRef与ruleFactInput分支保持。Worker仍沿原resolveDomainReview：批准不调模型，打回沿原上下文及累计预算下一turn；RI/RA接纳仍显式进行。共享任务正文只在C07实际已决定后呈现“按复核决定继续”，复用原确认，取消零写、成功提示关闭后刷新。不新增端点、能力、依赖、迁移、模型、预算或审批。

正式 UI 统一在 apps/web，新增 `/materials` 系统资料中心（contextRequirement=none），复用现有 StandardLibraryPage/DocumentWorkspace 的内容组件和 Ant Design；工程资料、监测和规则仍在现有工作区。先提取“列表/阅读器”和“作用域适配”两个真实接缝，不复制整份App或新增另一套导航。

资料中心新增现有导航项；工程入口提供已采用规范、工程资料、私有参考、监测和规则，原页面选中、搜索、勾选、阅读位置及深链保留。原件/解析历史同项组织，分类只保留既有一级选项。规则页以 RuleSetsPage 和 RightDock 助手工作为宿主，正文、大纲、覆盖、差异及来源可定位，聊天绑定真实会话/草稿。新会话与来源修订由同一选择表单驱动：用户选择实际空间、工序、明确参考和可选补充正文，提交上述准备分支，取得冻结清单后再启动原编译；页面不填目录修订、授权或内部工件引用。取消确认不写业务；确认显示精确范围与影响，不堆叠重复确认。

原型 DOM/CSS/图片、演示回复和状态机不进入生产依赖或数据；实现用现有 React/Router/Ant Design/确认控制器及HTTP客户端。公共页面不因无工程而挡住进入；同一用户退出/重登后按当前资格恢复位置。右侧任务内容沿共享 AgentTaskContent，不复制详情正文；工程规则会话在其上提供明确的编制交互。`ProjectRuleCompilationPage` 是 IP-11 已明确允许的新页面，其路由接线直接复用既有 `apps/web/src/api/client.ts` 原件字节读取、`apps/web/src/app/routes.ts` 路由注册和 `apps/web/src/shell/AppShell.tsx` 外壳导航，不另写网络实现或导航。

工程资料维护读取沿2026-11-13已批准的[读取补案 A](../../../../artifacts/reorganize-materials-and-governed-project-rules/project-material-maintenance-read-supplement.md)：原 metadata 结果可选返回唯一资料项/原件/placement，原查询新增精确来源解析历史及提交前规则引用分页。当前工程/来源读取与实际规则空间权限分别复验；缺历史映射不猜绑定，普通重解析不作为纠错。详情与确认器固定真实修订、范围、状态、理由和精确成果，规则使用查询不预写影响或承诺后续不变。

### D-17 迁移与数据表

新迁移固定从当前最大000067之后追加，旧迁移不修改：

| 迁移                                     | 内容                                                                                                                          |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 000068_material_catalog_and_access.ts    | materials/items/originals/metadata/adoptions、公共权限授予与C16归属/subjectKey；原件工件复用，不增加伪工程                    |
| 000069_material_parse_identity.ts        | 解析成果/段集合绑定、原件Hash及旧source/segment/conversion别名；移除仅sourceVersion唯一的限制，换为解析成果唯一；旧ID继续可读 |
| 000070_project_rule_compilation.ts       | 编制会话/修订/来源依赖/覆盖与人工核查索引、C16新定义类型及批次确认关联                                                        |
| 000071_monitoring_delivery_provenance.ts | 标准来源交付、回执与来源联合；文件必需字段改为联合分支约束，不以空字符串伪造文件                                              |
| 000072_project_rule_source_impacts.ts    | 工程输入目录修订、资料placement修订、显式解析纠错、规则输入成员索引；为既有影响表补齐前后引用、规则ID和严重性投影             |
| 000073_shared_material_retrieval.ts      | C20 V2 公共/工程归属和分型来源投影、成员分页及精确发布索引；V1 约束按版本保留                                                 |
| 000074_material_query_bounds.ts          | 影响页按工程、范围、精确发布、解决状态与影响ID建立四种有序索引                                                                |

表位于既有 business/security 范围，正文存C04不可变工件，数据库保存有界查询键、关系和引用；不会把全文/模型响应复制到投影。原件、采用、会话和交付分别具有唯一约束/预期修订，分页索引绑定owner/project和精确对象。

000068～000073 保持既有内容，查询有界补案追加 000074。000072 从登记的工程来源和采用事实回填旧输入目录；无精确归属时进入待核对报告，不猜测操作者权限范围。旧规则发布没有成员索引时报告并受控重建，不在请求时全库扫描补救。迁移版本调用方按实际集合更新至 000074，包括现有 `packages/adapters/test/deployment/config-operations.test.ts` 的最终版本断言；同模块 `index.ts` 导出和直接 fixture 接缝可同步，不新增未声明能力。

旧项目资料全部保持项目归属。通过已有artifact manifest取得真实Hash，建立明确别名映射，不重新读全文件哈希。相同资料项的旧原件可关联同一内容，但旧资料版本/元数据/段/批准/评估都保留原ID。旧段按既有 conversion→segmentSet 关系绑定；歧义进入升级报告，不能指向最新解析。新运行需要的新采用/覆盖信息不充分时显示待补齐；历史批准有效来源可复用，不强制全库重跑Agent。

### D-18 一致性与性能

资料查询按2026-11-13用户批准的[有界补案A](../../../../artifacts/reorganize-materials-and-governed-project-rules/material-query-bounds-supplement.md)实施。追加仅索引迁移000074_material_query_bounds，000068～000073不变；project_rule_impacts按实际工程/范围/精确发布过滤组合建立四种B-tree前缀，随后固定`(resolution_release_ref IS NULL)`与impact_id。待办查询固定true，全部历史分别从true/false的有界keyset子查询各读最多51行，再按impact_id合并，授权仍按实际登记空间复验。名称包含匹配保留PG lower/strpos语义，先固定最多limit+1个分类合并候选ID，再匹配本窗口最新信息；未命中或权限过滤后的空页仍以实际检查ID推进原查询绑定的nextCursor，不表示全库搜索结束。UI在有后续游标时明确本页无匹配并保留翻页。内部编制来源同样按候选窗口读取最新placement后筛选，返回items/nextCursor，唯一调用方按游标而非非空或满页判断收集结束，保留原总来源上限及未就绪语义。不同来源、历史正文、授权、事务与确认保持原职责，不增加数据库扩展、名称副本、依赖或公开DTO字段；迁移发现、发布清单及直接最终版本断言同步000074，真实升级仍按原明确目标及备份前置。

后继规则依据按2026-11-13用户已批准的[补案A](../../../../artifacts/reorganize-materials-and-governed-project-rules/downstream-rule-basis-supplement.md)闭合：contracts/ports唯一声明ProjectRuleExecutionBasisV1，冻结run/input及范围发布/正文引用，核查补充与事实只取业务事实对应的已提交终态游标。旧输入显式legacy-unrecorded，不伪造工程规则。处置冻结预警、校准原输入和报告共用该依据；处置沿原三项校验调用唯一规则读取/求值器，原P/C、人工决定和预算保持。报告report-fact的projectRuleBases最多256项，状态current/superseded/invalidated/unrecorded由本次登记读取确定，保留原引用且不披露受限正文。C19 structured-scoring-rule发布与回滚沿原C16事务新增knowledge.structured-scoring-rule-published.v1，精确旧发布依赖产生new-preparation/source-changed影响；新准备直接复验登记发布，不以Outbox及时消费为前置，不自动更新旧规则或在途输入。无新表、迁移、依赖或审批。

领域正文只在边界解析，内部使用登记事实和同一权限决定；没有读取全文重验Hash、无关授权摘要全等、全历史游标扫描和逐层证明。当前公开页和读取页有界；影响查询通过source→rule→run索引，双索引先按成员资格过滤。

复用现有授权/检索/评分/JSON-LD基准，增加公共+工程混合资料及多解析历史数据集。记录p50/p95、查询次数和扫描行数，授权保留现有预热200次p95≤100ms标准；检索/规则准备证明工作量随请求范围和页大小有界，不新增猜测的统一端到端时延门槛。模拟边界预算测试不消耗真实128K生成来“验熔断”。

### D-19 验收、模型与依赖

优先扩展现有contracts、C04/C06/C11/C12/C14/C16/C19、RI/RA及UI行为测试；新增测试仅覆盖独立的新领域行为，禁止精确提示词/文案/CSS快照断言。数据库测试使用真实迁移与FK，检查并发幂等、事务回滚、权限撤销、原件身份和历史解析；接口测试真实调用标准交付及回执。

实机使用隔离空库，管理员先维护公共规范/参考，用户依次建工程、采用、录多格式资料、核对原件/解析、编制/反馈/确认，再进入识别评估和监测。每个实际步骤操作后暂停，说明界面/动作/结果，由用户核验后继续，不在后台预填工程或规则结果。另用旧库副本验证迁移和历史重放；原验收库留存。

MinerU继续处理PDF/扫描/图片/DOCX，XLSX/CSV确定性原生解析；真实多格式证据分别记录。业务LLM沿当前MiniMax部署与独立embedding配置，无新包或锁文件变更；已有任务冻结模型/提示/预算不重写。本change不宣称完成离线4090交付。

### D-20 文件所有权与实施门

implementation-plan 列出稳定IP-ID、基线符号、精确文件集合和证据命令，作为本设计施工图。公共Schema/权限/事务/迁移由本设计决定；超出文件集合或影响这些公共决定时先修正规划，不能在apply临时补设计。普通范围内实现与测试失败由活动责任角色自修。

实施只在用户批准后开始；先完成契约/数据迁移，后迁移资料和规则消费者，再接 UI 与部署，最后实机核验。规划不提前勾任务、写verification、提交或切分支。未来实现若需交接，先由用户授权形成Git检查点，不能把当前未提交规划直接作为跨writer的实现状态。

## Risks / Trade-offs

- 原件与解析分离会牵动证据、检索和历史读取，因此选择显式别名与版本化reader，不用重新编号或只迁移最新数据；歧义必须可见。
- 全局规范与工程约束分开增加采用与发布关系，但避免重复原件、自动升级及公共维护越权。内部复用系统命名空间，领域API保持真实归属。
- 统一规则目录增加一种组合事实，但评分正文、阈值和矩阵仍唯一；不采用“将任何文字都变成脚本”或“把原文检索当正式校核”。
- 影响传播采用来源依赖索引和明确范围；不会保证仅凭模型自动证明规范完全覆盖，需把未知和人工核查呈现给用户。
- 对照稿只确定嵌入现有UI的方向，真实交互和模型结果仍需逐步验收；不以静态截图替代业务端到端证据。

## B01 识别前置等待与索引续办（2026-12-01）

在 I1 尚未冻结正式识别输入时，用户可以用当前等待版本和精确知识准备引用提交既有 `knowledge-ready` 命令。父流程把原因传给原识别子流程。子流程重新检查准备条件，等待原因不变时保留等待版本，原因变化时追加新等待。规则清单正文固定工程空间修订，工件访问范围取同一区段的有效权限修订，并复用 C04 的来源和父工件权限复验。

验收实例切换 V2 检索后，工程知识索引以原发布事件经审计重建，公共索引按原事件和资料授权重投。保持固定基准、质量阈值与双索引对账。质量未通过的代际保持未就绪。

公共原文的单元格、表头及邻格按资料段已登记的表格身份定位，同页表格之间不共享行列坐标。持有公共资料维护资格的操作者可通过既有索引重建入口，对原发布的索引请求执行独立运维命令。重建复验原发布、原事件授权、当前操作者资格和现行公共策略，沿质量门激活代际，保留原 Outbox 回执。

## Migration Plan

1. 在隔离副本执行000068～000074并生成ID/Hash/解析/权限/批准及工程输入目录/成员索引映射报告，检查外键和歧义；无精确归属或旧成员索引进入待核对报告，失败时不启用新宿主。
2. 回填可证明关系，保留旧ID和V1读取；歧义留待核对。新写入走规范化契约，禁止同时维持两套新评分/监测执行器。
3. 启用公共资料、工程采用与规则会话；工程缺失关系在真实UI补齐。预置公共包可独立导入，不替工程确认。
4. 完成数据库、HTTP、浏览器与逐步实机证据后切换。回退使用升级前数据库/工件备份及对应应用版本；有新事实后不执行破坏性down或删历史来回退。

## Open Questions

无影响本change实施的待决权限问题。用户已确认D-02的库内共享资料默认可读、仅单独授予维护资格。甲方真实规则内容、厂商实时协议及C38本地型号/设备证据属于后续业务输入与交付范围；合成验收材料明确标注，不能冒充甲方批准。
