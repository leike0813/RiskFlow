## Purpose

为 RiskFlow 全部生产模块提供唯一、可运行时校验且可派生静态类型的领域契约内核，保证识别、评估、预警与处置沿同一词汇、版本、证据和审计语义交换数据。

## Requirements

### Requirement: 固定领域词汇只有一个导出来源

系统 MUST 从共享契约包导出 RI/RA 固定领域枚举的只读值、运行时 Schema 和由该 Schema 派生的 TypeScript 类型。固定枚举 MUST 完整包含项目专利追踪中规定的中文值，调用方不得通过另一组 DTO 或散落字符串重定义这些值。（RI-S31～S34、RI-S41、RI-S43；RA-S1、RA-S2、RA-S6）

固定枚举包括：五项工序节点、八项装备部件、三项构件、八项状态参数描述、六项监测指标、六项风险机理类型、四项工序依赖关系类型、三项适用性元数据维度、两项风险评估指标类型、五项地下工程细分量化指标组、四项预警触发类型。

工程侧工序种类词表不属于固定枚举：它 MUST 由受治理定义类型承载并可由系统级授予者扩充，工程侧工序 MUST 保留自由名称，MAY 不分类；指定种类时 MUST 存版本化种类引用，MUST NOT 复用泛化工序节点的封闭五值 `processKind`，也不得以其充当工序显示名。

#### Scenario: 解析全部专利固定值
- **WHEN** 调用方逐项提交上述固定中文枚举值
- **THEN** 对应共享 Schema 全部接受
- **AND** 导出的只读值与 Schema 接受集合一致

#### Scenario: 拒绝契约外枚举值
- **WHEN** 调用方提交未列入固定枚举的近义词、英文别名或空值
- **THEN** 对应共享 Schema 拒绝该值
- **AND** 不自动改写为某个已知值

### Requirement: 通用契约保留身份、版本、双时间、证据与审计语义

共享契约 MUST 提供非空实体标识与项目标识、不可变版本引用、业务有效时间区间、系统记录时间、资料段证据定位信息和审计上下文。业务有效时间与系统记录时间 MUST 使用不同字段表达；版本引用 MUST 同时标识实体与精确版本，不能只引用可变的“当前版本”。资料段证据 MUST 通过 `sourceSegmentId` 指向 RI-S13 的资料段标识。（RI-S13、RI-S14、RI-S42、RI-S44、RI-S62、RI-S65；RA-S3～S7）

#### Scenario: 接受可重放的版本化事实
- **WHEN** 调用方提供非空实体/项目标识、精确版本标识、有效时间、记录时间、资料段标识和操作者
- **THEN** 共享契约接受该事实
- **AND** 下游能够区分事实何时有效与系统何时记录该事实

#### Scenario: 拒绝倒置的有效时间
- **WHEN** 业务有效时间同时提供起止时刻且结束时刻早于或等于开始时刻
- **THEN** 共享契约拒绝该时间区间

#### Scenario: 拒绝不可追溯的证据
- **WHEN** 证据定位缺少非空 `sourceSegmentId`
- **THEN** 共享契约拒绝该证据定位

### Requirement: 命令与错误使用稳定信封

共享契约 MUST 提供可参数化的命令信封和结构化错误信封。命令信封 MUST 携带命令标识、幂等键、项目标识、操作者、发起时间及类型化载荷；错误信封 MUST 携带稳定错误码、是否可重试和可选的结构化详情。错误的人类可读说明可以变化，不得作为调用方分支判断的唯一依据。

#### Scenario: 重放同一命令身份
- **WHEN** 调用方使用相同命令标识和幂等键重试同一类型化载荷
- **THEN** 命令信封保持相同的调用身份信息
- **AND** 下游无需从载荷内容推断幂等键

#### Scenario: 拒绝无调用身份的命令
- **WHEN** 命令缺少命令标识、幂等键、项目标识、操作者或发起时间中的任一项
- **THEN** 命令信封校验失败

#### Scenario: 调用方按错误码处理失败
- **WHEN** 下游收到结构化错误信封
- **THEN** 它能够从错误码和可重试标志决定终止、重试或转人工复核
- **AND** 不需要匹配完整错误说明文本

### Requirement: 识别输出与标准化风险记录保持唯一字段契约

模型输出结果 MUST 恰好包含 `riskSource`、`riskFactor`、`riskEvent`、`riskElementRelations`、`evidenceLocator`、`modelConfidence` 六项内容字段。标准化风险记录 MUST 在此基础上增加 `processNodeId`，并且恰好保留 §2.6 规定的七项内容字段；身份、版本、来源、机理条目、综合置信度和审计信息 MUST 位于独立记录信封中，不得扩张记录内容。（RI-S57、RI-S58、RI-S61～S65）

模型置信度和综合置信度 MUST 位于闭区间 `[0, 1]`。风险要素关系 MUST 明确给出来源要素、关系和目标要素。所有对象 MUST 拒绝未声明字段，使契约外模型字段能够进入后续人工复核路线，而不是静默丢弃。

#### Scenario: 接受符合 RI-S57 的模型结果
- **WHEN** 模型结果提供六项内容字段、可追溯证据、至少一条风险要素关系且置信度位于 `[0, 1]`
- **THEN** 模型输出结果 Schema 接受该对象

#### Scenario: 接受恰好七项内容的标准化风险记录
- **WHEN** 候选记录提供非空工序节点标识、六项模型结果内容且没有其它字段
- **THEN** 标准化风险记录 Schema 接受该对象

#### Scenario: 拒绝缺少入库必填项的记录
- **WHEN** 标准化风险记录缺少工序节点标识、风险事件、证据定位信息或模型置信度中的任一项
- **THEN** Schema 拒绝该记录
- **AND** 调用方可将失败结果路由至人工复核而不产生部分记录

#### Scenario: 拒绝扩张七字段内容
- **WHEN** 标准化风险记录在七项内容字段之外夹带版本、审计、综合置信度或任意模型自创字段
- **THEN** 标准化风险记录 Schema 拒绝该对象
- **AND** 对应信息只有放入独立记录信封才可通过校验

### Requirement: 适用性元数据与结构化评分规则可被确定性消费

适用性元数据 MUST 同时包含 `constructionMethod`、`stratumCondition`、`engineeringStage` 三个非空维度。结构化评分规则 MUST 包含 `ruleId`、`applicabilityConditions`、`indicatorItem`、`scoringThresholds`、`gradeIntervals`、`exceptionClauses`、`evidenceLocator`、`ruleVersion` 和 `reviewStatus`；评分阈值、分级区间及例外条款 MUST 是结构化集合，规则必须引用精确版本和条文证据。（RA-S1～S4）

#### Scenario: 接受完整适用性元数据
- **WHEN** 调用方同时提供施工工法数据、地层条件数据与工程阶段数据
- **THEN** 适用性元数据 Schema 接受该对象

#### Scenario: 拒绝缺少最小维度的元数据
- **WHEN** 适用性元数据缺少三个必含维度中的任一项
- **THEN** Schema 拒绝该对象
- **AND** 其它扩展元数据不能替代缺失维度

#### Scenario: 接受可追溯的结构化评分规则
- **WHEN** 评分规则含完整适用条件、至少一个阈值和分级区间、条文证据、精确版本与审核状态
- **THEN** 结构化评分规则 Schema 接受该对象

#### Scenario: 拒绝不可发布的规则形状
- **WHEN** 规则缺少适用性条件、指标项、评分结构、条文证据、精确版本或审核状态
- **THEN** Schema 拒绝该规则

### Requirement: 风险评估记录只引用一个风险事件来源

共享风险输入引用与风险评估记录 MUST 通过同一个 `kind` 可辨识联合表达风险来源：识别结果分支必须为 `{ kind: "standardized-risk-record", riskRecordId }`，甲方外部风险事件分支必须为 `{ kind: "external-risk-event", externalRiskEventId }`。运行时 Schema 与由其推导的 TypeScript 类型 MUST 同时保证两种分支二选一且仅一个，并拒绝缺少判别、判别与标识不匹配、同时携带两个标识或包含未声明字段的对象。记录 MUST 保存适用性元数据快照、P/C 分值、风险等级、指标评分明细、触发指标、证据、适用规则集版本、权重版本、风险矩阵版本和审计信息；所有版本引用均为精确版本。（RA-S1、RA-S5）

#### Scenario: 接受识别结果作为评估输入

- **WHEN** 共享风险输入引用或风险评估记录提供 `kind: "standardized-risk-record"`、仅提供 `riskRecordId`，且评估记录包含完整快照、计算结果、证据和版本引用
- **THEN** 对应共享 Schema 接受该对象
- **AND** 推导类型将该对象收窄为识别结果分支

#### Scenario: 接受外部风险事件作为评估输入

- **WHEN** 共享风险输入引用或风险评估记录提供 `kind: "external-risk-event"`、仅提供 `externalRiskEventId`，且评估记录包含完整快照、计算结果、证据和版本引用
- **THEN** 对应共享 Schema 接受该对象
- **AND** 推导类型将该对象收窄为外部风险事件分支

#### Scenario: 拒绝含糊的风险输入

- **WHEN** 风险输入缺少 `kind`、使用未知 `kind`、判别与标识不匹配、同时提供两个风险事件标识、两个标识都未提供或夹带未声明字段
- **THEN** `RiskInputReferenceSchema` 与 `RiskAssessmentRecordSchema` 拒绝对应对象
- **AND** 不通过空字符串、字段存在性或兼容别名选择输入来源

#### Scenario: 类型层拒绝同时携带两个标识

- **WHEN** TypeScript 调用方尝试把同时含 `riskRecordId` 与 `externalRiskEventId` 的对象赋给共享风险输入引用类型
- **THEN** 类型检查失败
- **AND** 调用方不能绕过 `kind` 形成含糊的合法静态类型

#### Scenario: 历史评估保持可重放

- **WHEN** 适用规则集、权重或风险矩阵后来发布新版本
- **THEN** 已校验的历史风险评估记录仍保留原风险输入分支、精确版本引用和适用性元数据快照
- **AND** 共享契约不把引用改写为新版本

### Requirement: 预警、处置和偏差记录贯通同一证据链

预警信息 MUST 引用风险评估记录，并包含自身标识、预警等级、固定触发类型、触发指标、证据、建议处置方向、通知状态与审计信息。处置建议 MUST 引用预警信息，并包含自身标识、措施项、实施顺序、资源需求、目标指标、三项确定性校验结果、审核状态、版本和审计信息。偏差记录与校准建议 MUST 引用处置建议，并包含自身标识、预测/实际风险变化、偏差值、偏差阈值版本、证据、校准建议、审核状态、版本和审计信息。（RA-S6、RA-S7）

#### Scenario: 接受完整闭环记录
- **WHEN** 预警引用评估、处置引用预警、偏差记录引用处置，且每一环都提供其必含字段、证据、版本与审计信息
- **THEN** 三类记录 Schema 分别接受对应对象
- **AND** 调用方可沿标识重建评估到偏差/校准建议的追溯链

#### Scenario: 拒绝未知预警触发类型
- **WHEN** 预警信息使用四项固定触发类型之外的值
- **THEN** 预警信息 Schema 拒绝该对象

#### Scenario: 拒绝缺少处置约束结果的建议
- **WHEN** 处置建议缺少触发指标一致性、规范合规性或现场资源与工序约束可执行性校验结果中的任一项
- **THEN** 处置建议 Schema 拒绝该对象
- **AND** 不把未经三项校验的候选表示为正式建议

#### Scenario: 校准建议不伪装为已发布版本
- **WHEN** 偏差记录携带校准建议
- **THEN** 契约将它保持为带审核状态的建议内容
- **AND** 不提供直接覆盖规则、权重、阈值或分级区间当前生效版本的字段

### Requirement: 公共 Schema 与静态类型保持单一事实源

每个公共 DTO MUST 由对应 Zod Schema 使用类型推导产生 TypeScript 类型，且必须通过 `@riskflow/contracts` 的公开入口消费。共享契约包 MUST 不依赖 `core`、`adapters` 或任一应用，也不得导出评分、持久化、通知、Agent 或工作流实现。

#### Scenario: 调用方从公开入口复用契约
- **WHEN** 生产应用或其它共享包导入领域词汇、通用契约或记录契约
- **THEN** TypeScript 与 Node.js 均能从声明的公开入口解析同一实现
- **AND** 调用方无需复制字段定义

#### Scenario: 实现层不能反向进入契约包
- **WHEN** 依赖边界检查分析共享契约包
- **THEN** 契约包不存在对 `core`、`adapters` 或应用的反向依赖

### Requirement: MC-R09 后继业务事实保留精确工程规则依据

contracts/ports MUST 唯一声明 ProjectRuleExecutionBasisV1。governed分支固定实际runRef、识别或评估inputSnapshotRef和1～512个不重复范围的releaseRef/documentRef绑定，可选projectRuleSupplementRef、ruleFactSetRef只取对应事实已提交终态；旧输入以legacy-unrecorded保留原run/input身份。报告report-fact可含最多256项去重projectRuleBases，每项包含basis与current/superseded/invalidated/unrecorded状态；身份或权限不能证明时明确拒绝，超限未就绪，不输出正文。

#### Scenario: MC-S21 报告旧依据与预写隔离

- **WHEN** 历史事实已有新发布、明确失效或尚未接纳的C04补充预写
- **THEN** 报告保留原引用，本次读取依登记状态显示superseded或invalidated，预写不进入basis；旧未登记依据显示unrecorded，不能猜latest，新事实不能回落legacy-unrecorded

### Requirement: MC-R01 原件解析及非文件证据具有唯一契约

共享契约 MUST 区分原件、信息修订、解析成果和文件／手工／接口证据；文件固定实际解析及段，非文件引用真实录入或交付。旧引用可解析，消费者不得自定义字段或伪造资料段。

#### Scenario: MC-S01 多来源证据追溯

- **WHEN** 评估使用文件和接口观测
- **THEN** 分别定位到实际解析段或交付记录键，统一读取入口按当前权限披露

### Requirement: MC-R02 监测交付固定精确序列与逐条来源

监测标准交付 MUST 以 `monitoringSeriesRef` 指向精确序列，并逐条携带 `EvidenceReferenceV2[]`；手工和接口证据不能伪造文件原件、解析或资料段。标准批次、样本及快照 MUST 使用 V4 来源联合，V1～V3 继续按原版本读取，不因新写入改写历史。

#### Scenario: MC-S02 三类来源交付同一序列

- **WHEN** 文件、手工和接口分别提交同一精确监测序列
- **THEN** 每条观测均绑定真实来源证据；手工和接口分支不出现伪造的 sourceVersionRef 或 sourceSegmentSetRef

#### Scenario: MC-S03 V4 与旧版本并存

- **WHEN** 在既有 V1～V3 批次和快照之后读取或登记 V4 事实
- **THEN** 各工件按声明版本解码，旧值、引用和冻结证据保持不变

### Requirement: MC-R03 条款清单、覆盖与人工核查具有唯一精确契约

规则编制契约 MUST 以 `RuleClauseInventoryV1` 和 `RuleClauseV1` 唯一声明版本化条款清单：清单固定来源、修订及带理由的 `changes`，条款固定身份、章节、定位、范围、强制性及适用性。文件条款 MUST 有真实非空定位，用户补充条款 MUST 对应真实用户文本且不得设为强制。文档、manifest、修订与确认命令 MUST 引用精确清单及可选基线；清单内容发生修订时 MUST 使用新版本，原版本不得原地覆盖。

运行核查补充 MUST 由contracts/project-rules唯一声明`ProjectRuleRuntimeSupplementV1`，固定工程、原输入快照引用、可选上一补充工件、成员及服务端登记人/时点；成员只引用原清单中的规则/context、实际subject与空间、选定targetRef及新增checkRefs。V2核查MAY带可选且有界的`supersedesCheckRefs`；纠正MUST指向同工程、规则发布/版本、真实对象、空间和观测时点的既有记录，并保存操作者及理由，旧记录保持。

#### Scenario: MC-S04 清单、基线与文档引用精确一致

- **WHEN** 准备或校验规则文档并传入精确条款清单及可选基线
- **THEN** `RuleClauseInventoryV1` 固定 `reference`、`projectId`、`projectRevisionRef`、`applicabilitySnapshotRef`、`sources`、`clauses` 与 `changes[{clauseId,reason}]`；`RuleClauseV1` 固定 `clauseId`、`sourceId`、`chapter`、`requirement`、`evidence`、`scopeIds`、`mandatory` 与 `applicability`（applicable/pending-review/not-applicable）；文档、manifest、修订与确认命令的清单引用一致，清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本，缺失、版本不符或文件条款无真实非空定位被拒绝

#### Scenario: MC-S05 条款增量与确认引用

- **WHEN** 编制任务提交条款新增、修改或删除并最终确认发布
- **THEN** 清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本；增量只使用带理由的逐条 upsert-clause/remove-clause，不接受整对象覆盖；确认同时固定精确草稿与精确 clauseInventoryRef，不新增审批步骤

#### Scenario: MC-S06 人工核查结果精确匹配

- **WHEN** 运行时读取人工核查结果
- **THEN** 只消费规则集发布、规则版本、目标和观测时点全部匹配的结果；只有 satisfied 放行，其余、冲突或缺失阻断依赖范围

#### Scenario: MC-S15 运行补充追加且原输入不变

- **WHEN** 等待中的运行按显式恢复提交精确待补充成员和真实核查引用
- **THEN** 原输入快照与工作计划保持逐字不变，C04预写并登记精确补充正文，运行状态只追加`projectRuleSupplementRef`；后继按同一解析函数消费原快照和引用，不从当前目录或新记录自动扩张

#### Scenario: MC-S16 V2核查显式纠正旧记录

- **WHEN** 人工将unknown或unsatisfied结果纠正为satisfied，并以`supersedesCheckRefs`指向精确旧记录、附带理由
- **THEN** 旧记录保留，新记录显式形成纠正关系；只有同工程、规则发布/版本、真实对象、空间和观测时点被接受，跨范围、不存在、循环或重复关系被拒绝，独立有效冲突仍不放行

#### Scenario: MC-S17 核查证据必须定位真实登记记录

- **WHEN** file、manual或interface入口登记核查
- **THEN** 正式writer核验实际登记记录；不存在的recordKey、错误来源或跨工程记录被拒绝，成功响应、HTTP读取和UI使用同一精确checkRef

#### Scenario: MC-S18 补充接纳失败只回滚业务事实

- **WHEN** C04预写正文与清单成功后，补充接纳、游标、业务审计或恢复成功回执任一步写入失败
- **THEN** 上述业务事实整体回滚且不出现业务成功；未被业务接纳的预写工件可以保留，但不构成正式依据，也不被历史运行、模型上下文或后续读取消费，不改变原快照、规则发布与已耗用预算

### Requirement: MC-R04 评分来源与编制定位具有唯一契约

评分 MUST 保留唯一 `StructuredScoringRule`，其 `evidenceLocator` 为旧资料段或 `project-rule-clause` 的二选一联合；后者 MUST 固定精确 `inventoryRef` 与 `clauseId`。C19 MUST 以文件/工程编制来源可辨联合保存真实证据，用户文本不伪造文件、资料段或监测引用。

#### Scenario: MC-S07 评分来源联合可辨且互斥

- **WHEN** 解码既有文件评分或新工程编制评分
- **THEN** 分别得到 sourceSegmentId 或 project-rule-clause 的 inventoryRef、clauseId；同一规则不同时出现两套定位，旧评分正文与求值接口保持不变

#### Scenario: MC-S08 工程编制绑定固定真实工件

- **WHEN** C19 写入或发布工程编制评分成员
- **THEN** 绑定精确 compilationSessionRef、draftArtifactRef、clauseInventoryRef、sourceIds、真实来源联合、agentTaskRef 及文档/清单工件；已确认文本不生成 sourceVersionRef、资料段或监测交付

### Requirement: MC-R05 评分候选与正式成员具有互斥契约分支

项目规则草稿评分成员 MUST 为已有正式 release/member 引用或本批次评分候选键与精确候选版本的显式联合。候选操作 `upsert-scoring-rule` MUST 复用 `StructuredScoringRule`，并携带真实 `sourceIds` 与 `clauseId`；候选键 MUST 由服务端绑定实际任务产出的 C19 候选工件，Agent 不得自行声明工件或发布引用。正式 `ProjectRuleSetDocumentV1` MUST 只包含解析后的正式引用，运行契约 MUST NOT 暴露候选分支。

#### Scenario: MC-S09 正式与候选评分成员可辨

- **WHEN** 解码包含既有正式评分和本批次候选的工程规则草稿
- **THEN** 两者分别进入正式引用分支和候选键/精确版本分支；同一成员不能同时声明两种引用，旧正式成员结构保持

#### Scenario: MC-S10 候选工件由服务端绑定

- **WHEN** Agent 提交 `upsert-scoring-rule` 并引用任务实际产出、冻结来源与适用条款
- **THEN** 服务端登记并固定精确 C19 候选工件版本；错任务、错工件、错条款或自报发布引用被拒绝，且该候选还不能被运行侧当作正式评分

#### Scenario: MC-S11 发布基线分别精确冻结

- **WHEN** 首次编制没有 `publicationBase`，随后已有工程规则或评分定义的修订提交对应发布引用
- **THEN** `publicationBase` MAY 分别包含 `projectRuleReleaseRef` 与 `scoringRuleReleaseRef`，两个引用均使用精确 `KnowledgeReleaseRefV1`；服务端按当前工程、定义和发布状态解析并冻结，首次缺省不伪造基线，已有定义缺少对应引用、跨归属或错类型被拒绝，客户端引用不能扩大范围，确认时的 latest 不能替换冻结引用

### Requirement: MC-R06 工程输入目录、纠错与来源影响具有唯一契约

工程 `catalogRevision`、实际输入成员、`revise-placement`、`record-parse-correction` 及来源影响 MUST 只在已批准的 `contracts/src/{materials,project-rules,events}/index.ts` 中声明一次；core、adapter、HTTP 和 Web MUST 引用同一 Schema/DTO，不得复制近似结构或由客户端声明归属、空间权限及维护资格。字段定义以上述 contracts 模块为唯一事实源，本规格只约束跨层语义。

`catalogRevision` MUST 是服务端维护的工程事实；编制清单可携带选择及预期修订，服务端 MUST 按当前资料、原件、解析、信息、采用和实际成员事实冻结，绝不把该整数当作版本引用。影响 DTO MUST 同时保留精确前后来源引用、规则与范围、三级严重性及解决发布，事件、查询和UI投影不得重组出另一套身份。

#### Scenario: MC-S12 服务端解析目录与工程资料命令

- **WHEN** 清单提交 `catalogRevision`/`selectedMaterialIds`，或命令提交placement/纠错的精确引用与 `expectedRevision`
- **THEN** 服务端按登记事实校验并冻结实际修订、范围和同原件成功解析；跨归属、自报权限或陈旧修订被拒绝，客户端不能扩大输入或替代服务端目录事实

#### Scenario: MC-S13 来源影响跨层保持同一身份

- **WHEN** Outbox事件、HTTP查询和阅读器消费同一影响
- **THEN** 均解码同一contracts DTO并保留精确事件、发布、范围、规则、前后引用、严重性与解决发布；普通 `material-parse-completed` 不得被投影成来源失效

### Requirement: MC-R07 正式规则运行快照由唯一契约声明

正式规则运行快照 MUST 由contracts/project-rules唯一V1/V2联合声明。新`ProjectRuleRuntimeSnapshotV2`根固定工程修订和观测时点，逐范围binding固定唯一release/document，内部contexts按真实subject及精确空间固定适用性、完整必需清单和逐规则targetRef/checkRefs。实际对象沿唯一类型联合引用精确工序模型节点/装备/构件、既有监测序列或风险事件，不制造独立测点实体。该对象联合 MUST NOT 承载工程侧工序或三类绑定；工程侧工序与三类绑定是工程侧业务对象，不得进入知识侧运行快照的对象联合，也不得被建模为独立测点实体。同范围不得绑定多个发布，正式分支不得接受评分候选。RI上下文V2信封 MUST 保留原五项、版本化规则快照及完整requiredRules，成员按同一联合带所约束context，不按Top-K删减。旧运行及核查V1按原形状精确读取。

#### Scenario: MC-S14 精确规则进入运行且旧上下文不被改写

- **WHEN** 新运行冻结规则或历史运行读取旧V1上下文
- **THEN** 前者按唯一快照逐范围固定已发布成员，后者按原工件解释；不得补成新规则已就绪或用latest替代所选发布

#### Scenario: MC-S19 评估 V3 独立固定规则依据

- **WHEN** C25 准备新的正式评估输入
- **THEN** 唯一 `AssessmentInputSnapshotV3` 保留 V2 全部字段并固定必需 `ProjectRuleRuntimeSnapshotV2`，评估图分别引用核查补充、事实集合与事实任务；V1/V2 历史保持原结构，未接纳 C04 预写不成为评估输入

### Requirement: MC-R08 运行事实投影具有唯一契约

运行事实求值及工作项投影 MUST 复用 `contracts/project-rules` 的 `RuleRuntimeConstraintResultV1`、`RuleRuntimeExecutionV1`，输入/事实成员引用既有唯一Schema。C21 V2候选/审阅增加可选ruleFactSetRef，V2模型上下文增加可选ruleRuntime，历史正文不补造字段。

#### Scenario: MC-S20 事实投影固定完整成对引用

- **WHEN** 工作项上下文保存运行输入或事实
- **THEN** manifestRef和factSetRef同时存在；零输入规则可保存无上述引用的空输入/空事实及确定性求值结果

### Requirement: 标准化风险记录信封携带工程侧工序引用与待归类状态

标准化风险记录的七项内容字段契约保持不变。记录信封 MUST 额外携带工程侧工序引用（业务侧空间引用与工程侧工序引用）与泛化工序节点引用，两者并存且不互相替代。越界产出 MUST 以记录上的待归类状态表达，MUST NOT 建立独立待归类实体；待归类记录只有管理员可见，不进简洁视图的单元结果区；归位 MUST 追加新版本行并保留原运行来源。工序名 MUST 按运行冻结的工序模型发布版本显示；冻结版本中查不到该节点时 MUST 显示节点标识并标注未登记，MUST NOT 静默留空。

#### Scenario: 记录同时带工程侧工序与泛化工序节点

- **WHEN** 系统登记一条识别产出的标准化风险记录
- **THEN** 记录信封同时带工程侧工序引用与泛化工序节点引用
- **AND** 任一缺失都不得入库

#### Scenario: 越界产出以待归类状态表达

- **WHEN** 识别产出落在本单元范围之外
- **THEN** 系统把该记录登记为待归类状态，不建立独立待归类实体
- **AND** 待归类记录只有管理员可见，不进简洁视图的单元结果区

#### Scenario: 工序名按冻结版本显示

- **WHEN** 读侧展示工序名而运行冻结的工序模型发布版本中没有该节点
- **THEN** 显示节点标识并标注未登记，不静默留空

### Requirement: 三类绑定契约独立于规则范围结构且规则可用范围维持现状

工程侧工序与泛化工序节点、资料段落与评估单元、监测序列与评估单元三类绑定 MUST 各自以独立契约声明并携带稳定关系身份、只追加修订、状态、操作者、理由与审计，MUST NOT 复用 `ProjectRuleScopeV1`。三类绑定只由项目管理员手工建立、调整和撤销，契约 MUST NOT 包含候选、草稿、置信度、自动采纳或模型辅助字段。工序侧绑定 MUST 保存泛化工序节点的精确标识与所依据的精确工序模型发布引用。读取 MUST 取每个关系的最新修订，最新为撤销时该关系未绑定且不回退旧修订。

规则可用范围 MUST 维持现状：规则编制继续按泛化工序节点选择范围；识别侧按泛化工序节点生效，缺覆盖时停在 `project-rules-not-ready`；评估侧按适用性元数据与规则集版本判定。绑定到工程侧工序的泛化工序节点只决定识别取哪些机理，MUST NOT 作为评估门禁。

#### Scenario: 绑定不复用规则范围结构

- **WHEN** 实现方声明三类绑定的契约
- **THEN** 三类绑定各自独立声明并携带关系身份、修订、状态、操作者、理由与审计
- **AND** 不复用 `ProjectRuleScopeV1`

#### Scenario: 规则可用范围维持现状

- **WHEN** 某泛化工序节点缺规则覆盖，或某工序绑定到缺评估规则的节点
- **THEN** 识别侧按既有条件停在 `project-rules-not-ready`，评估侧仍按适用性元数据与规则集版本判定
- **AND** 绑定不作为评估门禁
