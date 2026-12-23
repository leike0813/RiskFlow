# knowledge/project-rule-compilation Specification

## Purpose

将工程采用规范、工程资料及明确补充要求转化为规范化、经用户确认并供识别评估和处置稳定消费的规则集合，保留来源覆盖、输入口径、会话修订、发布范围及变更影响，避免临时解释成为正式规则。

## Requirements

### Requirement: PR-R01 统一目录按用途分型

工程规则集 MUST 固定身份版本、范围、来源及确认信息，按识别约束、客观评分、定性准则和人工核查分型；评分、指标、权重和矩阵引用既有精确版本。中文审阅由同一结构生成，不维护第二套正文。

#### Scenario: PR-S01 同一发布供识别和评分使用

- **WHEN** 发布范围包含识别要求和评分成员
- **THEN** 消费者取得各自必需成员与同一规则集版本，原评分模块继续求值

### Requirement: PR-R02 受限语法与明确输入口径

规则 MUST 明确输入含义、单位及必要的时间空间和聚合口径，支持有限条件组合、比较、枚举、区间与量纲明确公式；专业计算引用已登记版本化方法。缺值、单位错误、除零、冲突、不适用及暂不支持分别表达，不执行任意代码或补造算法。

#### Scenario: PR-S02 区间端点和缺值

- **WHEN** 合成非负X单位mm，[0,10)得1分、[10,+∞)得2分
- **THEN** X=10唯一得2分；缺值、负值和单位未知不按0评分，不临时改取日最大值

#### Scenario: PR-S03 超出表达能力

- **WHEN** 所需专业方法未登记或公式量纲错误
- **THEN** 形成待扩展或校验问题，不产生占位执行规则

#### Scenario: PR-S37 运行输入绑定经原规则确认

- **WHEN** 编制 Agent 为规则输入提议 runtimeBinding
- **THEN** 对象采用 context subject 或明确 targetRef，时间采用冻结 observedAt 或明确 instant/window，取值采用证据、单次监测或已登记监测特征；监测值只能绑定监测对象，绑定与原规则一并审阅发布，服务端从冻结必需成员生成事实需求；旧声明缺绑定时待核查，不按名称或自由文字猜测对象、时点或聚合

### Requirement: PR-R03 集中编制审阅与明确确认

Agent MUST 只形成工程要点、知识和规则候选、条款清单候选、覆盖及问题清单。用户可集中确认明确产物与范围；技术解析不逐段审批，正式知识与规则仍由人确认。补充要求须标记用户来源，不冒充规范或覆盖强制要求。

#### Scenario: PR-S04 对话补充取值口径

- **WHEN** 用户要求X使用单次有效观测而原文未明确
- **THEN** 草稿保留用户依据、来源条款与差异，确认前不成为运行规则

#### Scenario: PR-S13 首次编制产出条款清单候选

- **WHEN** 首次编制且输入清单没有既有条款清单
- **THEN** 同一有界编制任务产出独立版本化条款清单候选并与规则草稿关联；清单固定来源原件与解析，逐条记录 clauseId、sourceId、chapter、requirement、evidence、scopeIds、mandatory 及 applicable／pending-review／not-applicable 结论

### Requirement: PR-R04 会话草稿跨有界任务保持

编制会话 MUST 保存输入版本、草稿、条款清单、用户意见、补充依据、差异、任务和校验引用，并发采用预期修订。新修订请求可启动后续有界任务并续接上下文；失败保留有效草稿但不可批准失败载荷，不自动新建任务绕预算。

输入 manifest 的可选 `publicationBase` MUST 分别固定可选 `projectRuleReleaseRef` 与 `scoringRuleReleaseRef`；服务端在受理时解析并冻结精确发布，客户端不能扩大范围。首次编制可缺席，已有对应工程规则或评分定义的续编 MUST 固定对应基线；用户明确发起新修订时才重新冻结，不沿用其它任务或确认时的 latest。

#### Scenario: PR-S05 失败后继续修订

- **WHEN** 任务预算耗尽后用户明确请求处理剩余意见
- **THEN** 后续任务引用原草稿和反馈，重新校验待发布内容，旧终态及消耗不变

#### Scenario: PR-S06 陈旧草稿确认

- **WHEN** 用户确认的草稿已被修订
- **THEN** 拒绝陈旧确认，提供当前修订定位，不覆盖意见或发布另一版本

#### Scenario: PR-S24 陈旧发布基线与任务分别保持

- **WHEN** 编制冻结工程或评分发布基线后，另一正式发布先成立且用户尝试确认
- **THEN** 返回陈旧或待修订结果，保留原manifest、草稿、任务和预算；不自动换用latest、不自动新建任务或重置预算，用户须明确发起新修订

#### Scenario: PR-S14 已有清单基线保留差异理由

- **WHEN** 已有条款清单被固定为输入 manifest 基线，后续修改或删除条款
- **THEN** 清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本；修订通过 changes 逐条保留 clauseId 与理由，无理由的差异被拒绝

### Requirement: PR-R05 条款覆盖及人工核查有去向

相关规范条款 MUST 由独立版本化条款清单按章节登记，并在相应范围查看规则、人工核查、不适用依据、待补充及待扩展去向。人工核查保存对象、要求、结果和证据，未完成时依赖业务等待；整份文件引用不能证明全部要求满足。

V2核查MUST可用可选且有界的`supersedesCheckRefs`显式纠正既有结果，并保存操作者及理由；旧记录不得删除或改写。纠正只能指向同工程、规则发布/规则版本、真实对象、空间和观测时点的记录，跨范围、不存在、循环或重复关系被拒绝；没有纠正关系的独立有效结果仍按冲突处理。运行只处理冻结或显式补充选中的引用，新纠正不会自动改写旧运行。未被业务接纳的预写补充工件不构成正式依据，不改变运行就绪。

#### Scenario: PR-S07 自动与人工要求并存

- **WHEN** §A已形成评分，§C需现场核查
- **THEN** 分别记录覆盖；规则定义可按范围发布，实际依赖§C的运行须取得核查结果

#### Scenario: PR-S15 按范围核对适用条款去向

- **WHEN** 清单中判定适用的条款在其所约束范围内没有唯一去向，或去向为待补充、不支持
- **THEN** 只阻止该条款涉及的范围；判定适用且强制的条款不能用不适用去向排除

#### Scenario: PR-S16 解析疑点进入问题清单

- **WHEN** 解析缺页、章节无法读取或条款语义存疑
- **THEN** 记录为待核对问题供用户核对；结构校验通过不表示条款完整或语义正确，文件条款仍须有真实非空定位，用户补充条款不得设为强制

#### Scenario: PR-S18 人工核查结果按精确版本放行

- **WHEN** 运行时按精确规则集发布、规则版本、目标和观测时点读取核查结果
- **THEN** 只有 satisfied 放行；unknown、unsatisfied、缺失或冲突结果阻断依赖范围，观测时点不默认取最新

#### Scenario: PR-S28 同范围多对象核查分别匹配

- **WHEN** 同一范围内工作面与支护规则分别核查真实对象
- **THEN** V2核查按规则发布/版本、真实targetRef、精确空间和观测时点匹配，各自satisfied才放行依赖context；错对象、空间或时点不能借用，历史V1不改写

#### Scenario: PR-S29 目标声明无法唯一解析

- **WHEN** 规则目标在真实工序模型、监测对象或风险事件中缺失或歧义
- **THEN** 返回target-binding-required及规则和范围，用户经原审阅或上下文选择补齐，不造对象或按近似、首项、运行ID代替

#### Scenario: PR-S31 V2核查通过显式纠正更新有效关系

- **WHEN** 既有unknown或unsatisfied结果后登记同工程、规则发布/版本、真实对象、空间和观测时点的satisfied纠正，并带精确旧引用及理由
- **THEN** 旧记录保留，新记录形成显式纠正关系；运行接纳该引用后才改变依赖context就绪，未接纳的新记录不改变旧结果，并行独立有效冲突仍阻断

#### Scenario: PR-S32 核查入口校验真实证据来源

- **WHEN** file、manual或interface入口提交核查或纠正
- **THEN** 服务端按已登记真实记录、当前工程/空间权限和来源资格核验；不存在、错来源或跨工程引用被拒绝，HTTP与既有规则/监测UI只展示实际登记checkRef

### Requirement: PR-R06 按范围发布并复用治理

发布 MUST 绑定精确草稿、精确条款清单、发布命令的人工确认、来源、工序及业务范围，经既有校验和冲突收口后原子记审计。缺项只限制受影响范围，不得任意排除适用强制要求；发布不代表全部业务就绪。

确认 MUST 把冻结的 `publicationBase.projectRuleReleaseRef` 与 `publicationBase.scoringRuleReleaseRef` 分别作为 C16 与 C19 各自的 `baseReleaseRef`。连续两次正式修订仍各由一次用户确认完成 C19/C16 事务并留下人工确认记录，不追加审批。

#### Scenario: PR-S08 部分范围就绪

- **WHEN** 工序A完备、B仍缺输入或方法
- **THEN** 用户可确认A，B明确待准备，不标成不适用或静默通过

#### Scenario: PR-S17 清单与草稿一并确认

- **WHEN** 用户确认发布工程规则
- **THEN** 精确草稿与精确条款清单在同一确认中提交并原子记审计；不新增前置审批步骤，也不自动新建任务

### Requirement: PR-R07 来源变化显式修订

规则 MUST 固定到原件、解析、采用关系及工程事实的依赖，并登记服务端 `catalogRevision`、编制资料选择范围与成员修订。`selectedMaterialIds` 为空时 MUST 按已登记空间和资料作用选择，非空时 MUST 保存成员索引以定位移出范围或移除；发布 MUST 同事务保存各范围实际输入成员，包括尚无具体规则依赖的成员。增删、替换、移入/移出、移除或解析纠错影响依据时 MUST 分页列出受影响规则和范围并进入修订，不静默改变审阅输入。新增来源 MUST 按输入范围索引检查影响，不能因没有旧依赖边而遗漏；无关参考或纯展示信息变化 MUST NOT 一刀切暂停工程。

#### Scenario: PR-S09 解析修正阈值依据

- **WHEN** 用户显式登记同一原件、同一Hash下两份不同成功解析的精确纠错，且旧解析已被规则采用
- **THEN** 原件版本不变，只有精确旧解析依赖的规则与范围待修订并阻断相应在途下一行动/提交；旧结果继续引用旧解析，更正解析不自动成为正式依据

#### Scenario: PR-S12 新增工程资料改变编制输入

- **WHEN** 规则发布后，原编制选择范围内新增相关工程设计资料而尚无该文件的规则依赖边
- **THEN** 按范围及成员变化形成影响事项，受影响新运行待核对修订，不把无旧依赖边视为无影响

### Requirement: PR-R08 在途与历史依据分别处理

普通升级后新运行 MUST 使用当前生效依据，在途继续原快照并标版本。影响事项 MUST 使用提示、仅阻止受影响新准备、阻止受影响在途三级严重性：未被采用的公共新版只提示；相关工程资料新增/替换/移出/移除及工程采用变化使对应新准备待核对；明确公共撤回、解析纠错及规则自身明确失效 MUST 暂停受影响在途的下一行动及正式提交。历史事实不变，读取和提交仍检查当前权限。

#### Scenario: PR-S10 普通升级与明确撤回

- **WHEN** v2普通发布或v1因错误被明确撤回
- **THEN** 普通升级不改v1在途引用；明确撤回阻止其后续正式结果，保留既有成果与原因

#### Scenario: PR-S25 三级影响只在对应入口阻断

- **WHEN** 未采用公共新版、相关工程资料范围变化或明确撤回/解析纠错分别成立
- **THEN** 依次形成提示、仅阻止受影响新准备、阻止受影响在途；无关参考和纯展示变化不暂停业务，历史和无关范围继续

### Requirement: PR-R09 必需规则完整消费

系统 MUST 按范围和适用条件确定完整必需集合，较大任务分批并核对覆盖，不按Top-K或摘要截断取舍；确定性规则由领域模块执行。参考只作证据，权威冲突或遗漏形成待核对及修订建议，不在运行中改写规则。

#### Scenario: PR-S11 低排名必需要求

- **WHEN** 一条适用强制要求未被参考检索命中
- **THEN** 它仍被纳入并校验；缺证据时等待，排名不决定执行资格

#### Scenario: PR-S30 多空间分别冻结完整必需规则

- **WHEN** 同一业务准备包含适用性不同的A/B空间和实际工序或风险事件
- **THEN** V2运行快照逐subject和精确空间保存适用性、完整必需清单与逐规则核查绑定，同scope只选一个release/document；A就绪不冒充B，B缺项不阻止无依赖A，后继与恢复不重选发布或扩大来源

### Requirement: PR-R10 工程编制来源与评分引用一致

工程规则和评分来源 MUST 使用真实版本化来源联合，逐项保留文件定位或已确认用户文本。发布验证与冲突比较 MUST 使用同一联合；治理读取和消费者 MUST 原样保留精确条款、任务与工件引用，不猜 latest，旧历史 MUST 保持。

#### Scenario: PR-S19 冲突优先级沿真实来源比较

- **WHEN** 文件条款与已确认用户补充条款参与同一冲突比较
- **THEN** 使用各自真实版本化来源与已持久化证据或 `clauseInventoryRef + clauseId`，不把用户文本改造成 sourceVersionRef 或伪资料段

#### Scenario: PR-S20 工程编制评分固定完整工件

- **WHEN** 规则草稿引用工程编制形成的评分成员
- **THEN** 精确固定 compilationSessionRef、draftArtifactRef、clauseInventoryRef、sourceIds、真实来源联合、agentTaskRef 及文档/清单工件，并在原发布事务中校验一致

### Requirement: PR-R11 评分候选同任务产出并集中转正

工程编制 Agent MAY 在同一有界编制任务中提交 `upsert-scoring-rule`，候选正文 MUST 复用唯一 `StructuredScoringRule` 并固定真实 `sourceIds` 与 `clauseId`。草稿评分成员 MUST 使用显式二选一联合：已有正式 release/member 精确引用，或本批次评分候选键及精确候选版本。服务端 MUST 把候选键绑定到该任务实际产出的 C19 不可变候选工件；Agent 自报工件、发布或成员引用 MUST 被拒绝。正式工程规则文档 MUST 只保存解析后的正式引用，业务运行 MUST NOT 消费候选分支。

C19 校验 MUST 使用冻结配置的指标集合、精确条款清单、编制来源 manifest 和原评分内容；指标、条款、来源、任务或候选版本不一致时不得进入集中确认。

#### Scenario: PR-S21 首次编制产出评分候选

- **WHEN** 空工程首次编制需要一条新的客观评分规则，且草稿尚无可引用的正式评分发布
- **THEN** 同一有界编制任务以 `upsert-scoring-rule` 产出唯一评分正文、真实来源、精确条款和候选版本，草稿引用服务端登记的候选而无需先自动发布

#### Scenario: PR-S22 只把选中的候选转入正式规则

- **WHEN** 用户一次集中确认精确草稿、条款清单和其中一个评分候选
- **THEN** 仅该候选在同一事务中解析为正式 C19 release/member 引用并进入工程规则；未选或拒绝候选不进入正式文档

#### Scenario: PR-S23 运行侧拒绝候选或错任务引用

- **WHEN** 草稿仍引用候选、候选来自另一任务或条款、来源、指标、版本不一致
- **THEN** 确认或运行准备返回结构化阻断且不发布；候选工件本身不构成可运行评分规则

### Requirement: PR-R12 来源影响事务化、幂等并按覆盖解决

来源影响 consumer MUST 在既有 Outbox 消费回执事务中幂等登记影响及后继事件，不创建 Agent 任务、不自动发布规则。重复事件 MUST 返回原结果；迟到事件 MUST 按事件携带的精确修订和输入成员与已登记事实比较，不得把已解决事项倒退或覆盖更新发布。用户 MUST 通过原 `request-source-revision` 冻结新来源，并在同一编制会话修订、审阅和集中确认；新发布只解决其实际覆盖且已核对的待办，不批量清除其它范围。未解决事项只由对应业务准备/提交入口消费，查询按来源、成员和范围分页。

#### Scenario: PR-S26 重复与晚到来源事件

- **WHEN** 同一影响事件重投，或较早来源事件晚于已解决结果到达
- **THEN** 重投不新增影响，晚到事件按精确修订/成员比较且不把已解决状态倒退；consumer 不启动 Agent 或自动发布

#### Scenario: PR-S27 新发布只解决实际覆盖范围

- **WHEN** 一次新规则发布只修订部分范围并核对其中部分影响
- **THEN** 仅这些实际覆盖事项关联解决发布；其它范围继续待办并只阻断对应入口，历史影响和解决结果保持

### Requirement: PR-R13 运行事实按精确绑定与来源性质接纳

规则输入 MUST 绑定真实对象、精确版本证据及观测时点/窗口，区分已登记实测、原文陈述、人工/接口记录及明确允许的模型估计。Agent MAY 辅助提取候选，不得自报实测值、改原文或规则。确定性字段读取可按已确认绑定自动接纳；语义绑定、冲突取舍及估计 MUST 按现行事实修订提交与必填理由的确认机制明确确认，缺值或未知不能被当作不适用。

#### Scenario: PR-S31 原文提取不冒充实测

- **WHEN** Agent 从冻结报告中提取某测点累计沉降候选
- **THEN** 候选标为原文陈述并固定真实证据、对象、时空和提取任务；实际监测值由登记 reader 返回，语义解释或冲突须确认后才被任务消费

#### Scenario: PR-S32 安全条件违反仍能进入风险识别

- **WHEN** 已接纳输入经唯一求值器判定工程安全条件不满足
- **THEN** 保存规则版本、输入与违反结果作为风险证据，继续依原流程识别/评估；候选记录合法性约束另行判断，不能把存在风险当作流程失败

#### Scenario: PR-S33 提取缺项与恢复保持原依据

- **WHEN** 一部分 context 的事实缺失、冲突或未确认，用户随后显式恢复
- **THEN** 仅依赖范围等待，其它就绪工作项可继续；恢复追加精确已接纳事实集合，原资料、规则、工作计划、任务身份和已耗用预算保持

### Requirement: PR-R15 编制命令复用原动作并登记真实运行
工程编制命令 MUST 使用 `POST /api/v1/projects/:projectId/rule-compilation` 的既有 `RuleCompilationCommandV1`，保留原 action 字段并增加 `prepare-session` 与 `prepare-source-revision` 两个准备分支，不接收额外工程、主体或授权字段；当前主体来自 Cookie，工程来自路径，服务端 MUST 按原 action 所需资格、实际 manifest 空间和来源逐项授权。唯一 `RuleCompilationCommandResultV1` MUST 为严格联合 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)`，两者直接复用 contracts/ports 唯一 Schema。独立编制策略未配置时，编制 action MUST 明确未就绪，基础资料维护、会话/已发布规则读取和既有人工核查继续可用，MUST NOT 注册空任务或以合成草稿回退。

#### Scenario: PR-S38 编制命令固定真实会话与运行

- **WHEN** 用户提交编制会话、反馈、来源修订、编译、确认发布或人工核查命令
- **THEN** create-session、submit-feedback、request-source-revision MUST 先保存实际 manifest/反馈 C04 工件再调用原 store.mutate，不接受客户端代写 artifactRef；compile-revision MUST 按 sessionId/expectedRevision 调用原 readPreparation，冻结实际 session/manifest/baseDraft/feedback/previousTask，并以命令稳定身份经同一个 WorkflowPort 启动 `project-rule-compilation`，真实 C30 run 作为 C08 parent；confirm-and-publish MUST 调用原 confirmAndPublish 并固定用户选中的精确草稿/条款/评分候选和范围，携带人填写的非空理由，沿 C19/C16 同一事务写入发布和确认记录。需要额外确认的评分冲突不得由集中发布代为确认，不新增审批；record-manual-check MUST 复用已接通的真实核查 writer 与证据验证
- **AND** 结果为 commit 或 workflow 严格联合，成功提交 MUST 引用会话、发布或核查的真实事实，workflow 分支 MUST 原样保留运行的成功、等待及失败结果，排队不投影为草稿完成

#### Scenario: PR-S41 选择输入由服务端准备完整清单

- **WHEN** 用户以实际空间、工序、明确参考资料及可选补充正文发起新会话或来源修订
- **THEN** `prepare-session {selection}` MUST 以命令 ID 为新会话 ID，`prepare-source-revision {sessionId,expectedRevision,reason,selection}` MUST 要求真实会话、预期修订与理由；唯一选择 Schema MUST 只含 `scopes:ProjectRuleScopeV1[]`、`selectedReferenceMaterialIds:string[]` 与可选 `userSupplements:{sourceId,content}[]`，不接受目录修订、授权、工件引用或部署策略；服务端 MUST 按选择收集必需工程事实与已采用规范、仅取明确选择的参考，并复验当前工程/工序/资料资格、当前适用性、部署和已发布配置、C16 发布基线及真实采用/placement/原件/成功解析/元数据，冻结唯一 `RuleCompilationManifestV1`
- **AND** 必需事实或规范缺失、来源失效、歧义或超限时 MUST 返回业务未就绪，不截断后假称完整；准备沿原 C04 清单保存和原 create-session/request-source-revision 事务，不新增会话表、第二套编制器、预算或审批

#### Scenario: PR-S42 陈旧准备与同键重投保留原清单

- **WHEN** 准备过程中来源目录修订变化，用户重投同一命令，或准备后启动原 compile-revision
- **THEN** 目录变化 MUST 沿既有目录修订检查拒绝陈旧提交；同键重投 MUST 返回首次登记的会话与冻结清单，不重新采集覆盖；回执 MUST 为既有 `RuleCompilationCommandResultV1` 的 commit 分支，随后由原 compile-revision 启动真实 run/task

#### Scenario: PR-S43 任务冻结基线读取所需的实际资格

- **WHEN** 编制任务读取已冻结C19基线、C18指标或上次任务上下文
- **THEN** 服务端 MUST 从实际登记工件取得输入依赖的空间与来源资格，经当前主体复验后冻结于原输入和C08授权；跨分支传递同一父授权，MUST NOT 依赖空来源授权、扩大当前人员资格或开放manifest外的领域工具对象
- **AND** 必需指标等输入未就绪时 MUST 保留业务阻断及原会话，不登记部分运行或改写为通用事务失败；同键重投仍读取原输入，不换用新基线

### Requirement: PR-R16 编制读取按精确修订与真实范围分页
工程编制查询 MUST 使用 `GET /api/v1/projects/:projectId/rule-compilation` 的单一 JSON query 参数 `RuleCompilationQueryV1`，该 Schema 与结果 MUST 只在 `contracts/project-rules` 声明并由 OpenAPI 复用同一 Schema；Cookie 与路径固定主体和工程。单页 MUST 默认50、最大50，cursor MUST 绑定完整选择条件。列表与单项 MUST 按真实 manifest 范围检查当前资格并在分页前过滤，来源正文另复验资料资格；无权与不存在统一隐藏，MUST NOT 返回授权上下文、模型内部思考或整个数据库投影。

#### Scenario: PR-S39 编制会话与草稿按精确修订分页

- **WHEN** 用户列出当前获权编制会话，读取精确会话，或按 sessionId/draftRef/section 分页读取草稿
- **THEN** `list` MUST 返回当前获权会话页并按 sessionId 排序；`read-session` MUST 返回唯一 `RuleCompilationSessionV1` 及已登记时才出现的最新 `RuleCompilationRevisionV1`、实际 workflowRunRef/agentTaskRef，失败尝试与有效 currentDraft 分别呈现；`read-draft` 的 section MUST 取 header/members/clauses/sources/issues/scopes/configuration/findings/changes，header 只含文档身份及各数组计数、不批量返回正文，各页固定 draftRef、section 和过滤且不跨修订续页
- **AND** 单页默认50、最大50，cursor 绑定完整选择条件；无权与不存在统一隐藏

#### Scenario: PR-S40 来源、差异、覆盖与影响沿精确版本读取

- **WHEN** 用户读取某精确编制修订的来源正文、与冻结基线的差异、条款覆盖或来源影响
- **THEN** `read-source` MUST 从该精确修订 manifest/正文定位来源并以当前读者资格读精确原件/解析，文件返回既有 `SourceDocumentBlockV1` 页，user-supplement 返回原有确认文本；`read-diff` MUST 对比该修订的精确 baseRevision 或冻结 publicationBase，均缺席才以空基线比较且不读取 current/latest，每条按 kind 区分为成员/条款/来源/覆盖/范围变更，键使用原对象稳定标识，每条携 change=added/removed/changed、对应唯一 Schema 的 before?/after? 及原已记录理由，MUST NOT 使用任意 JSON Patch 或自由 object
- **AND** `read-coverage` MUST 返回既有 `RuleCoverageV1` 页并保留 unsupported/needs-input/not-applicable 等真实状态；`read-impact` MUST 复用实际 readImpacts 和 `ProjectRuleSourceImpactV1`，保留三级严重性、未解决与历史解决引用；各分支 MUST 复用会话、修订、规则成员、条款、来源、问题、范围、发布引用、校验和覆盖的唯一 Schema，工程维护权不开放全部公共指定来源，来源正文另复验当前资料资格，不返回授权上下文、模型内部思考或全库投影

### Requirement: RAB-PR01 编制候选以精确来源和可执行要求收口

新版编制任务 MUST 按冻结提示版本使用已采用规范与授权项目依据，记录适用条款、适用范围、对应规则或人工核查及待补证事项。来源定位须使用冻结解析成果的真实证据段。

#### Scenario: RAB-PR-S01 真实段定位与来源性质

- **WHEN** Agent 分页读取冻结原件的解析正文并引用段
- **THEN** 工具 MUST 返回相应真实段引用，候选中的文件条款及覆盖引用按冻结原件、解析、段及定位复验；已采用规范和项目适用要求保留各自来源。

#### Scenario: RAB-PR-S02 可执行候选和覆盖修正

- **WHEN** 新版任务提交未分配条款、冲突覆盖、不存在的证据，或自动识别约束没有有效断言及对应运行输入绑定
- **THEN** 确定性校验 MUST 在原任务预算内反馈可修复问题；适用触发直接保证同一断言的规则不得被接受。

#### Scenario: RAB-PR-S03 受阻草稿仍可审阅

- **WHEN** 候选记录真实缺项、待判断或能力不支持的条款去向
- **THEN** 草稿 MUST 保留明确原因及发布就绪范围，可在原会话审阅修订。发布仍校验所选范围。

### Requirement: 人工核查按工程治理资格登记

登记人工核查的 HTTP 入口 MUST 使用登记服务要求的知识治理资格，按会话、工程与核查区段授权。

#### Scenario: 提交指定区段的核查

- **WHEN** 操作者提交带有冻结目标、业务区段和证据的核查
- **THEN** 具有该区段治理资格的操作者可在证据核验后登记，缺少该资格时拒绝登记

### Requirement: 新编制冻结精确工序模型发布

新编制会话 MUST 随选择提交精确的已发布工序模型引用。服务端 MUST 在创建时复验该引用仍符合当前已发布模型，按该引用读取节点并将引用冻结在输入 manifest；节点不存在或引用已变化时拒绝创建。历史 manifest 可缺少该字段，读取不得使用当前模型替代或推断其节点名称。

#### Scenario: 创建时精确冻结用户所选模型

- **WHEN** 用户选择一个有效已发布工序模型及其节点并创建新编制
- **THEN** 输入 manifest 保存该精确发布引用，后续读取节点信息使用该引用对应的模型

#### Scenario: 发布切换或错版本节点

- **WHEN** 提交引用已不再是当前已发布工序模型，或节点不属于所选模型
- **THEN** 服务端拒绝创建，不生成以其它发布替代的草稿

#### Scenario: 读取历史草稿

- **WHEN** 历史 manifest 没有工序模型发布引用
- **THEN** 保持历史草稿可读，并显示已有冻结节点标识；不得查询当前模型填充历史节点名称

### Requirement: GBV3-07 已发布工程规则可以刷新来源

系统 MUST 支持在已有发布的原编制会话重新冻结当前来源，并复用现有会话版本校验。

#### Scenario: GBV3-07-A 发布后需要更新来源

- **WHEN** 用户在当前编制会话提交合法的来源更新
- **THEN** 新的来源清单引用当前有效发布作为修订基线，原发布及历史清单仍可读取

### Requirement: 规则事实修订提交即生效并必填理由

规则事实修订命令 MUST 去掉必填的复核任务引用前置，改由命令自身携带必填理由作为提交即生效的人工确认，并 MUST 记录提交人、理由与时间。修订在原候选、校验与 manifest 精确匹配且理由齐备时立即生效，不需要先存在的复核任务或批准证明；理由缺失、候选或 manifest 不匹配、越权或来源不合格时 MUST 拒绝且不改变既有事实。生效后的修订只沿原事实接纳模块被识别与评估消费，不改写原候选、任务身份与已耗用预算。

#### Scenario: 修订提交即生效
- **WHEN** 用户对精确事实候选提交带必填理由的修订
- **THEN** 修订立即生效并登记提交人、理由与时间，既有候选与校验记录保持不可变
- **AND** 不产生复核任务或批准证明

#### Scenario: 缺理由或不匹配时拒绝
- **WHEN** 修订命令缺少必填理由，或原候选、校验与 manifest 不精确匹配
- **THEN** 系统拒绝修订并保留原候选与既有事实
- **AND** 不以部分生效或默认值补足

### Requirement: PR-R14 事实任务读取与同候选人工修订

系统 MUST 复用既有事实要求、候选操作、条目、issue 与来源 Schema。业务读只接受精确事实任务引用，按登记候选、校验、manifest 和冻结来源复验当前阅读者资格。历史复核记录仅供授权追溯。修订 MUST 从精确候选反查该任务，在原事务保存不可变修订、校验、理由、操作者、时间、审计和回执，不再等待第二次审批。

#### Scenario: PR-S34 事实与来源读取沿冻结来源复验

- **WHEN** 用户读取事实任务、要求来源目录或单个来源
- **THEN** 按 manifest 要求顺序分页并保留缺项，每页至多 50 项；返回真实证据及正文或登记值，不可用时给出结构化原因，跨工程、撤权或引用错配拒绝

#### Scenario: PR-S35 同候选批量修订保留未列项

- **WHEN** 用户确认同一原候选的多项替换并填写理由
- **THEN** 只替换指定操作，保留其余操作和未解决的缺项、冲突；不覆盖原候选、不接受整份 manifest，同一要求不可重复，沿原校验器和来源读取重验，拒绝越界、错来源、登记观测改值及单位时空错误

#### Scenario: PR-S36 修订生效与运行接纳分开

- **WHEN** 用户提交修订后续办事实任务
- **THEN** 修订即时生效，人工修订的陈述或估计在接纳时标为 human-statement，不冒充实测；显式任务恢复与 RI/RA 接纳独立执行，原冻结事实不被改写

### Requirement: 编制范围区分业务修订与授权修订

服务端 MUST 按稳定区段身份取得当前授权修订，按选择的精确业务修订核对编制依据。

#### Scenario: 登记工序后准备会话

- **WHEN** 成员选择当前区段业务修订，业务版本与授权版本不同
- **THEN** 服务端按当前权限检查所选区段，保留精确业务引用，缺权限、旧业务版本或必需正文未就绪时不得生成清单

### Requirement: IP-01 补证结案与规则发布同事务

项目管理员 MUST 在原发布确认中明确选定已核实的缺少输入问题并填写理由。服务端 MUST 在所选范围内核对当前稿完整问题集合，保留原稿、决定人、依据、理由与时间。助手 MUST NOT 代办。

#### Scenario: 补证后确认
- **WHEN** 管理员选择已核实的全部适用缺项且其余校验通过
- **THEN** 正式规则中的对应问题记录已解决及理由，选择工件保留问题引用，原稿不变

#### Scenario: 非适用决定
- **WHEN** 决定过期、遗漏、重复、跨范围或仍有其他阻断
- **THEN** 不发布，不写入生效决定

### Requirement: IP-01 单元事实来源只读冻结范围
识别事实提取 MUST 只读取该单元准备快照中已选择的资料段及监测样本。当前权限和原任务限制继续有效。
#### Scenario: 整批清洗跨区段
- **WHEN** 原批次有多个区段而单元只选一个
- **THEN** 只从已登记的单元选择取用证据，未选资料不进入工具，越权读取仍拒绝
