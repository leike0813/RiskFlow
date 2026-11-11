## ADDED Requirements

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

#### Scenario: MC-S04 清单、基线与文档引用精确一致
- **WHEN** 准备或校验规则文档并传入精确条款清单及可选基线
- **THEN** `RuleClauseInventoryV1` 固定 `reference`、`projectId`、`projectRevisionRef`、`applicabilitySnapshotRef`、`sources`、`clauses` 与 `changes[{clauseId,reason}]`；`RuleClauseV1` 固定 `clauseId`、`sourceId`、`chapter`、`requirement`、`evidence`、`scopeIds`、`mandatory` 与 `applicability`（applicable/pending-review/not-applicable）；文档、manifest、修订与确认命令的清单引用一致，清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本，缺失、版本不符或文件条款无真实非空定位被拒绝

#### Scenario: MC-S05 条款增量与确认引用
- **WHEN** 编制任务提交条款新增、修改或删除并最终确认发布
- **THEN** 清单内容发生修订时使用新版本，原版本不得原地覆盖，未改动时可精确复用同一版本；增量只使用带理由的逐条 upsert-clause/remove-clause，不接受整对象覆盖；确认同时固定精确草稿与精确 clauseInventoryRef，不新增审批步骤

#### Scenario: MC-S06 人工核查结果精确匹配
- **WHEN** 运行时读取人工核查结果
- **THEN** 只消费规则集发布、规则版本、目标和观测时点全部匹配的结果；只有 satisfied 放行，其余、冲突或缺失阻断依赖范围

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
`ProjectRuleRuntimeSnapshotV1` MUST 由contracts/project-rules唯一声明，固定工程修订、适用性、目标、观测时点及逐范围bindings；每项binding MUST 固定scopeId、精确release/document、完整必需成员清单和实际消费的人工核查引用。同一范围不得同时绑定多个发布，正式分支不得接受评分候选。RI上下文V2信封 MUST 引用原五项上下文、该快照及完整`requiredRules`；规则成员复用contracts唯一`ProjectRuleRuntimeMemberV1`的scopeId、精确releaseRef和正式规则正文，不按Top-K删减。旧V1按原形状精确读取。

#### Scenario: MC-S14 精确规则进入运行且旧上下文不被改写
- **WHEN** 新运行冻结规则或历史运行读取旧V1上下文
- **THEN** 前者按唯一快照逐范围固定已发布成员，后者按原工件解释；不得补成新规则已就绪或用latest替代所选发布
