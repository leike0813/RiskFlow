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

输入声明固定业务量、数据类型、单位和值域、目标/时间/空间/聚合口径及允许来源。业务运行绑定真实对象与冻结观测，不临时选最新、最大或平均值。允许标量引用、有限字面量、all/any/not、lt/lte/eq/gte/gt、in、区间以及 add/subtract/multiply/divide/abs 的 JSON AST；没有循环、赋值、脚本、动态函数或联网。

校验 AST 输入类型、量纲和引用；加减量纲一致，乘除产生声明量纲，除零/非有限值返回输入问题。树深度32、节点1024仅是表达式入站资源边界，不是 Agent 调用预算。专业方法仅通过 versioned methodRef 引用已有受审领域函数；没有注册的方法返回 unsupported-method，不生成执行代码。

评分继续复用 C19 左闭右开归一和唯一求值，不用 AST 再实现阈值评分。评分来源定位及绑定联合只改变证据身份，不改变评分正文、归一、阈值判断或求值结果。定性准则继续复用 judgmentRubric；是否估计、档位及必要复核由已发布成员决定，不强制所有模型评分再人工确认。语义判断形成有证据候选，Schema/范围/引用校验不能冒充“已验证语义真伪”；不能确定的要求进入核对或人工核查。

### D-08 条款覆盖与部分可用

coverage 按条款清单逐条记录去向并以 `clauseId` 关联条款，状态为 rule/manual-check/not-applicable/needs-input/unsupported，分别引用真实规则、人工要求或依据。清单列出且判定适用的条款，在其每个所约束范围内须有唯一去向；缺失、待核对及不支持只阻止该条款涉及的范围，不阻断无关范围。判定适用且强制的条款不得以 not-applicable 排除。不要求每句话单独一条规则。

条款清单自身的完整性不由代码宣称证明：解析缺页、无法读取章节和语义疑点进入 issues 供用户核对，结构与引用校验通过不表示条款完整或语义正确。确定性结果分三类：结构与引用一致性、按范围发布就绪、运行人工核查就绪；两项 readiness 均按 `scopes[{scopeId,ready,findings}]` 输出。

文件条款证据沿既有持久化证据联合读取；用户补充条款以 `clauseInventoryRef + clauseId` 精确关联，冲突比较不得把它改造成 `sourceVersionRef` 或伪资料段。

首次编制由同一有界编制任务产出条款清单候选并与规则草稿关联；已有清单由输入 manifest 精确冻结为基线；清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本，修改或删除须保留差异与理由。清单与规则草稿在原有最终确认中一并确认，不新设前置审批步骤，也不自动新建任务。

availableScopes 为工序、空间与业务用途的明确集合；发布检查固定编制输入清单和用户选择范围，范围可缩小到就绪的工序、空间和用途，但不能遗漏该范围适用的要求。可以发布就绪 A 范围，B 保持待准备，但不能借选范围排除 A 必须遵守的要求。

人工核查定义可发布，实际运行需要的核查结果另以规则集发布、规则版本、目标和观测时点精确保存；运行时只读取全部匹配的结果，只有 satisfied 放行，unknown、unsatisfied、缺失或冲突阻断依赖范围。观测时点由业务请求明确，不默认取最新。

### D-09 编制会话与类型化增量

`RuleCompilationSessionV1` 保存工程、发起者、当前输入清单和草稿修订；`RuleCompilationRevisionV1` 保存 immutable draftArtifactRef、clauseInventoryArtifactRef、baseRevisionRef、反馈/补充依据 Ref、任务/校验 Ref 与三类时间。领域会话记录草稿和协作，不调度另一套 agent loop。

`RuleCompilationManifestV1.publicationBase` 随输入清单冻结；用户明确发起新的修订请求时重新解析并冻结，不沿用其它任务或确认时的 latest。

新增独立 `WorkflowEntryModeV1` 值 `project-rule-compilation`；`StartWorkflowPayloadV1` 固定 session、expectedRevision、inputManifestRef 及已有 feedback/draft 引用，不借用其他业务入口。每次尝试仍由现有 WorkflowPort/C30 登记真实 run，薄 LangGraph 按 `prepare → authoring → finalize` 调用输入准备、既有 C08 authoring 和草稿收口，主结果族为 `project-rule-draft`，并以登记 run 作为任务的真实 parentRunRef；不能把会话ID伪装成未登记的工作流。用户反馈的后续尝试保留前一次 run/task/draft 引用，模型/工具循环仍完全由C08负责。

命令为 create-session、submit-feedback、compile-revision、confirm-and-publish、record-manual-check、request-source-revision；查询为 list/read-session、read-draft、read-source、read-diff、read-coverage、read-impact。confirm-and-publish 固定精确草稿 Ref、精确条款清单 Ref 与选定评分候选，与草稿一并确认，不新增前置审批。修订命令要求 expectedRevision，重复命令同载荷回原结果，陈旧输入返回 STALE_VERSION。

Agent 只提交 upsert-clause、remove-clause（均携理由）、upsert-rule、upsert-scoring-rule、link-source、record-coverage、raise-issue、propose-resolution 等领域增量，确定性模块逐项接受/拒绝及原因；不能通用 JSON Patch、整对象覆盖条款清单、直接发布、取消强制要求或覆盖人工裁决。`upsert-scoring-rule` 与工程规则同一编制任务产出，复用 C19 评分正文与校验，并由服务端登记候选工件；它不另建任务、不重置预算，也不增加一次审批。一个批次可同时形成工程要点、评分候选和相关知识候选，分别保存目标类型与校验；用户在集中审阅中选择明确产物，不能将未确认项混入发布。

### D-10 有界任务与跨任务上下文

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

### D-12 工具、公共检索与必需规则

2026-11-11已批准的[公共检索正式宿主补充方案](public-retrieval-host-supplement.md)补齐正式接线：部署可选`publicRetrieval`只引用精确`policyRef`和`budgetPolicyRef`，公共策略沿`riskflow-system`技术命名空间登记，不选择首个工程策略；未配置时基本维护可用而公共检索明确未就绪。C06按精确引用读取实际材料授权决定并复验当前资格；模型唯一请求信封可带`materialAccessDecisions`，网关原始响应/诊断及C04父工件读取均传递真实决定，公共资格不授予工程权力。

V2部署质量以固定混合基准在实际共享collection测量双路、RRF、泄露与p95；每个新资料代际仍逐项完整对账，两者同时通过才可激活，不要求逐文件相关性标注。V2数据集使用唯一owner/source/member联合；部署报告信封固定数据集、策略、模型、兼容引用、collection、基准代际和服务版本，仅运行内复用匹配配置的报告。V1数据集/逐代际质量和历史保持，缺证据、错版本、质量或报告耐久失败均不就绪。实际代际完整性与基准语义质量分别记录，不混称为新资料召回率。

本节的具体接缝按2026-11-10已批准的[公共原文检索与正式规则消费补充方案](retrieval-runtime-design-supplement.md)实施：C20增加V2归属/来源联合，新查询按模型与投影兼容策略共用collection，公共发布代际只建一次；两路和融合使用同一可见成员过滤，V2回收只删除指定代际点。V1历史工件、集合与结果按原引用读取。公共发布事务另发`materials.material-index-requested.v1`，独立消费者记录真实双索引就绪，索引失败不延迟来源撤回生效。

正式业务以唯一`ProjectRuleRuntimeSnapshotV1`冻结工程/适用性、目标/时点及逐范围绑定；binding固定scopeId、精确release/document、完整必需清单与实际人工核查引用。同范围多定义不按latest选择；新RI上下文使用V2信封包住原五项、规则快照和`requiredRules`。后者复用contracts唯一`ProjectRuleRuntimeMemberV1`，只保存scopeId、精确releaseRef及正式规则成员；按当前工序读取完整必需清单，不按检索排名裁剪，也不复制C19评分正文。核查缺失形成等待，用户显式恢复可追加只补充核查引用的新快照修订，规则引用和原任务消耗保持。提交同时核对登记来源失效，不仅等待异步impact。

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

一次交付按精确序列收口；每个序列的分组、跨既有批次更正、样本、序列回执和审计在同一事务成立或回滚。`correctionOf` 必须定位同序列同观测时点的实际旧交付/记录，按旧批次分组后调用同一 C14 追加逻辑。任一序列失败不回滚其他已成功序列，重试不重复登记成功序列，失败序列返回稳定原因。

没有显式更正关系的多来源记录全部保留。同一时点存在不一致有效值时，只有已确认的版本化选用/质量策略可以决定取值；没有可适用决定时返回冲突及受影响范围，阻止依赖该值的新快照正式消费，不自动取最后一条。历史快照保持原值；新快照分别记录来源选择与数值特征计算。新读数不重编规则，基准/换算/评价变化才修订相关配置。

### D-15 HTTP、事件与宿主

复用 C09 当前会话、命令确认和有界 HTTP/OpenAPI，新增闭合端口如下；路径为实现契约，不修改当前规划阶段的正式路由。

| 范围 | 入口 | 输入/输出 |
| --- | --- | --- |
| 系统资料 | `/api/v1/material-library/materials` GET、`/api/v1/material-library/commands` POST | 分类/分页读取；类型化导入、信息、发布/撤回、共享命令；精确引用回执 |
| 公共原件/解析 | `/api/v1/material-library/materials/:id/originals/:versionId` GET | 信息、受权字节或指定解析分页读取；不接收自由路径 |
| 公共批量上传 | `/api/v1/material-library/source-imports` | 复用既有 create/stage/parse/status 协议，owner由路由解析 |
| 工程资料命令/影响 | `/api/v1/projects/:projectId/source-imports/commands` POST、`/api/v1/projects/:projectId/rule-compilation` GET | 既有资料目录命令联合增加 placement/解析纠错；影响按来源、成员和范围游标分页读取，命令只回精确引用 |
| 工程采用 | `/api/v1/projects/:projectId/material-adoptions` GET/POST | 精确公共发布、范围、预期修订；采用/替换/撤回回执 |
| 工程编制 | `/api/v1/projects/:projectId/rule-compilation` GET/POST | D-09闭合命令查询；返回会话、任务、草稿、校验或发布引用 |
| 标准监测 | `/api/v1/projects/:projectId/monitoring-deliveries` POST、`/:deliveryId` GET | D-14交付与逐项/逐序列回执；同id异载荷冲突 |

公共批次保留既有10MiB单文件、50文件/100MiB批次与后台恢复；公开目录每页最多50项。`revise-placement`、`record-parse-correction` 和来源影响读取沿用当前会话、命令身份与工程目标，不接受客户端自报归属、空间权限或维护资格。采用、原件读取、编制、工程资料修订和监测的身份、作用与错误都入统一审计。返回沿既有 AUTHORIZATION_DENIED、STALE_VERSION、IDEMPOTENCY_CONFLICT、BUSINESS_BLOCKED；缺项查询用类型化 reason（missing-input/source-changed/source-withdrawn/pending-review/unsupported-method），技术错误不伪装为空目录。

新事件在 contracts 唯一注册：material-catalog-changed、material-publication-changed、material-adoption-changed、material-parse-completed、专用解析纠错事件、project-rule-set-published/source-invalidated、monitoring-delivery-recorded；目录和纠错事件携带实际归属、资料项、精确前后来源/范围及修订，普通解析完成事件不得被 consumer 解释为来源失效，同一 Outbox/consumer receipt 去重。基本宿主接公共目录/原件/权限/工程维护，完整宿主再接解析、索引、编制和业务推理。解析、检索、模型分别显示就绪，不把公开原文发布与双索引完成混为一态，也不单路假回退。

### D-16 现有 UI 内实施

正式 UI 统一在 apps/web，新增 `/materials` 系统资料中心（contextRequirement=none），复用现有 StandardLibraryPage/DocumentWorkspace 的内容组件和 Ant Design；工程资料、监测和规则仍在现有工作区。先提取“列表/阅读器”和“作用域适配”两个真实接缝，不复制整份App或新增另一套导航。

资料中心新增现有导航项；工程入口提供已采用规范、工程资料、私有参考、监测和规则，原页面选中、搜索、勾选、阅读位置及深链保留。原件/解析历史同项组织，分类只保留既有一级选项。规则页以 RuleSetsPage 和 RightDock 助手工作为宿主，正文、大纲、覆盖、差异及来源可定位，聊天绑定真实会话/草稿。取消确认不写业务；确认显示精确范围与影响，不堆叠重复确认。

原型 DOM/CSS/图片、演示回复和状态机不进入生产依赖或数据；实现用现有 React/Router/Ant Design/确认控制器及HTTP客户端。公共页面不因无工程而挡住进入；同一用户退出/重登后按当前资格恢复位置。右侧任务内容沿共享 AgentTaskContent，不复制详情正文；工程规则会话在其上提供明确的编制交互。

### D-17 迁移与数据表

新迁移固定从当前最大000067之后追加，旧迁移不修改：

| 迁移 | 内容 |
| --- | --- |
| 000068_material_catalog_and_access.ts | materials/items/originals/metadata/adoptions、公共权限授予与C16归属/subjectKey；原件工件复用，不增加伪工程 |
| 000069_material_parse_identity.ts | 解析成果/段集合绑定、原件Hash及旧source/segment/conversion别名；移除仅sourceVersion唯一的限制，换为解析成果唯一；旧ID继续可读 |
| 000070_project_rule_compilation.ts | 编制会话/修订/来源依赖/覆盖与人工核查索引、C16新定义类型及批次确认关联 |
| 000071_monitoring_delivery_provenance.ts | 标准来源交付、回执与来源联合；文件必需字段改为联合分支约束，不以空字符串伪造文件 |
| 000072_project_rule_source_impacts.ts | 工程输入目录修订、资料placement修订、显式解析纠错、规则输入成员索引；为既有影响表补齐前后引用、规则ID和严重性投影 |

表位于既有 business/security 范围，正文存C04不可变工件，数据库保存有界查询键、关系和引用；不会把全文/模型响应复制到投影。原件、采用、会话和交付分别具有唯一约束/预期修订，分页索引绑定owner/project和精确对象。

000068～000071 保持既有内容，本 change 只新增唯一增量 000072，不修改历史迁移。000072 从登记的工程来源和采用事实回填旧输入目录；无精确归属时进入待核对报告，不猜测操作者权限范围。旧规则发布没有成员索引时报告并受控重建，不在请求时全库扫描补救。迁移版本调用方按实际集合更新，包括现有 `packages/adapters/test/deployment/config-operations.test.ts` 的最终版本断言；同模块 `index.ts` 导出和直接 fixture 接缝可同步，不新增未声明能力。

旧项目资料全部保持项目归属。通过已有artifact manifest取得真实Hash，建立明确别名映射，不重新读全文件哈希。相同资料项的旧原件可关联同一内容，但旧资料版本/元数据/段/批准/评估都保留原ID。旧段按既有 conversion→segmentSet 关系绑定；歧义进入升级报告，不能指向最新解析。新运行需要的新采用/覆盖信息不充分时显示待补齐；历史批准有效来源可复用，不强制全库重跑Agent。

### D-18 一致性与性能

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

## Migration Plan

1. 在隔离副本执行000068～000072并生成ID/Hash/解析/权限/批准及工程输入目录/成员索引映射报告，检查外键和歧义；无精确归属或旧成员索引进入待核对报告，失败时不启用新宿主。
2. 回填可证明关系，保留旧ID和V1读取；歧义留待核对。新写入走规范化契约，禁止同时维持两套新评分/监测执行器。
3. 启用公共资料、工程采用与规则会话；工程缺失关系在真实UI补齐。预置公共包可独立导入，不替工程确认。
4. 完成数据库、HTTP、浏览器与逐步实机证据后切换。回退使用升级前数据库/工件备份及对应应用版本；有新事实后不执行破坏性down或删历史来回退。

## Open Questions

无影响本change实施的待决权限问题。用户已确认D-02的库内共享资料默认可读、仅单独授予维护资格。甲方真实规则内容、厂商实时协议及C38本地型号/设备证据属于后续业务输入与交付范围；合成验收材料明确标注，不能冒充甲方批准。
