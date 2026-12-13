## ADDED Requirements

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

## MODIFIED Requirements

### Requirement: PR-R06 按范围发布并复用治理

发布 MUST 绑定精确草稿、精确条款清单、发布命令的人工确认、来源、工序及业务范围，经既有校验和冲突收口后原子记审计。缺项只限制受影响范围，不得任意排除适用强制要求；发布不代表全部业务就绪。

确认 MUST 把冻结的 `publicationBase.projectRuleReleaseRef` 与 `publicationBase.scoringRuleReleaseRef` 分别作为 C16 与 C19 各自的 `baseReleaseRef`。连续两次正式修订仍各由一次用户确认完成 C19/C16 事务并留下人工确认记录，不追加审批。

#### Scenario: PR-S08 部分范围就绪

- **WHEN** 工序A完备、B仍缺输入或方法
- **THEN** 用户可确认A，B明确待准备，不标成不适用或静默通过

#### Scenario: PR-S17 清单与草稿一并确认

- **WHEN** 用户确认发布工程规则
- **THEN** 精确草稿与精确条款清单在同一确认中提交并原子记审计；不新增前置审批步骤，也不自动新建任务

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

## REMOVED Requirements

### Requirement: PR-R14 事实复核读取与同候选人工修订

**Reason**: 规则事实修订不再要求先存在的复核任务：rule-facts.revise 去掉必填的 reviewTaskRef，改为提交即生效并必填理由。事实复核任务与「待决定」状态不再存在，标题与正文中的复核任务引用须整体替换。

**Migration**: 由新增 Requirement「PR-R14 事实任务读取与同候选人工修订」承接：Schema 复用、读取只接受精确事实任务引用并复验当前阅读者权限、同候选批量修订只替换列出操作、越界与错来源被拒绝、不提前登记为实测等口径全部保持；只把「复核任务/复核决定」改为「事实任务/提交即生效的人工修订」，并去掉「任务仍待决定」前置。
