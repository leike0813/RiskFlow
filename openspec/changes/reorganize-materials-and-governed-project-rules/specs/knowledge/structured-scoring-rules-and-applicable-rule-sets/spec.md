## MODIFIED Requirements

### Requirement: 合格且冻结的规范条文输入
规则编制 MUST 固定已采用规范、工程资料和已登记补充依据的版本、解析、证据、适用上下文和质量结果，区分规范、事实与参考。隔离、排除、无权、失配来源不得作合格输入；不从自由路径、联网或最新版补足。已审核预置内容不强制重复模型解释。

#### Scenario: 真实规范资料段进入知识编制
- **WHEN** 明确规范采用与工程上下文、解析段可读
- **THEN** 固定来源角色及成果供编制候选，Agent不能批准

#### Scenario: 排除或未授权资料段被拒绝
- **WHEN** 必需来源未采用、无权、隔离或定位失配
- **THEN** 列缺项或拒绝，不把普通参考提升为权威

## ADDED Requirements

### Requirement: SCORE-MR01 工程目录引用既有评分事实
工程规则 MUST 引用已有评分、判断准则、适用规则和配置精确版本，复用原完整性冲突校验、端点、估计权限和复核要求；不复制阈值或评分算法。

#### Scenario: SCORE-MS01 工程规则进入评估
- **WHEN** 已发布集合包含客观和定性成员
- **THEN** 确定性取得原获批成员并冻结配置，审阅与实际评分使用同一准则

### Requirement: SCORE-MR02 评分来源与证据定位
评分 MUST 继续使用唯一 `StructuredScoringRule` 与原求值算法。`evidenceLocator` MUST 为二选一联合：既有资料段定位，或 `project-rule-clause` 的精确 `inventoryRef` 与 `clauseId`。C19 MUST 区分文件与工程编制来源，禁止用户补充伪造文件、资料段或监测引用；旧历史 MUST 按原结构读取。

#### Scenario: SCORE-MS02 两类定位保持原评分
- **WHEN** 一条评分引用既有资料段，另一条引用工程编制条款清单中的精确条款
- **THEN** 两条均解析出各自真实证据，唯一评分正文和原求值算法保持不变，同一规则不得同时填写两套定位

#### Scenario: SCORE-MS03 已确认文本不伪造文件来源
- **WHEN** 用户补充评分依据只有真实文本和编制修订
- **THEN** C19 保存精确 session、draft、inventory、sourceIds、真实来源联合、agentTask 与工件；不生成 sourceVersionRef、资料段或监测交付

#### Scenario: SCORE-MS04 治理读取保留来源联合
- **WHEN** 治理 DTO 或评分消费者读取新旧评分规则
- **THEN** 按实际旧段或 project-rule-clause 返回精确来源，不猜 latest，历史结果原样读取；冲突比较使用真实版本化来源联合

### Requirement: SCORE-MR03 评分候选复用 C19 并区分正式引用
同一工程编制任务 MUST 能通过 `upsert-scoring-rule` 提交评分候选，候选正文 MUST 复用唯一 `StructuredScoringRule` 并固定真实 `sourceIds` 与 `clauseId`。草稿评分成员 MUST 为已有正式 release/member 引用或本批次候选键与精确候选版本的显式联合；服务端 MUST 依据实际任务登记的 C19 候选工件解析候选键，拒绝 Agent 自报的工件或发布引用。正式评分文档、发布和运行 MUST 只接受集中确认后解析出的正式引用，候选分支 MUST NOT 被业务运行消费。

C19 发布校验 MUST 对照冻结配置指标、精确条款清单、编制来源和原评分正文；阈值、判断准则、冲突比较、归一与求值 MUST 继续复用原 C19 实现，不为候选复制算法。

#### Scenario: SCORE-MS05 候选按冻结输入校验
- **WHEN** 编制候选引用不存在的指标、非适用或错版本条款、未冻结来源，或与冻结配置/原 C19 正文不一致
- **THEN** 候选被结构化拒绝，不进入可确认选择，也不退化为正式成员

#### Scenario: SCORE-MS06 选中后才形成正式评分引用
- **WHEN** 用户集中确认一个已有正式成员和一个本批次评分候选
- **THEN** 前者保持原精确引用，后者仅在确认事务内解析为新的正式 C19 release/member；正式文档不含候选键，运行只读取解析后的正式成员

#### Scenario: SCORE-MS07 整体版本显式保留且旧引用免重发
- **WHEN** 评分基线含多条规则，本次仅修改其中一条
- **THEN** C19 以冻结 `scoringRuleReleaseRef` 为 `baseReleaseRef` 读取完整版本；未改成员显式保留原正式引用，修改项形成可审阅差异并走候选路径，不因编辑一条规则丢失其余成员或重发旧引用
