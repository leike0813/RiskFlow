# change 02 规格残留提取

总 Requirement 数 924，命中 65 条。

openspec/specs/data/agent-cleaning-and-partial-availability/spec.md :: 1 条
openspec/specs/domain/calibration-suggestion-and-governance-loop/spec.md :: 2 条
openspec/specs/domain/engineering-context-source-registry/spec.md :: 2 条
openspec/specs/domain/module-interfaces-events-workflows/spec.md :: 9 条
openspec/specs/domain/monitoring-batches-snapshots-features/spec.md :: 1 条
openspec/specs/domain/warning-tasks-and-in-app-notification/spec.md :: 2 条
openspec/specs/identification/human-review/spec.md :: 1 条
openspec/specs/identification/process-model-mechanism-and-evidence-governance/spec.md :: 1 条
openspec/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md :: 2 条
openspec/specs/platform/http-command-query-sse-shell/spec.md :: 12 条
openspec/specs/platform/local-identity-project-authorization/spec.md :: 6 条
openspec/specs/platform/offline-private-deployment-and-operations/spec.md :: 3 条
openspec/specs/platform/review-and-audit-runtime/spec.md :: 5 条
openspec/specs/platform/unified-bounded-agent-runtime/spec.md :: 1 条
openspec/specs/platform/web-shell-interaction-primitives/spec.md :: 3 条
openspec/specs/platform/workflow-package-governance/spec.md :: 1 条
openspec/specs/quality/evaluation-and-browser-acceptance/spec.md :: 1 条
openspec/specs/web/agent-audit-and-operations-ui/spec.md :: 2 条
openspec/specs/web/engineering-and-knowledge-ui/spec.md :: 4 条
openspec/specs/web/identification-and-review-ui/spec.md :: 5 条
openspec/specs/web/risk-overview-dashboard/spec.md :: 1 条


===== FILE openspec/specs/data/agent-cleaning-and-partial-availability/spec.md =====

----- REQ [29] data-cleaning 任务只使用版本化只读领域工具
----- HIT cap=["agent-task.start"] role=[]
### Requirement: data-cleaning 任务只使用版本化只读领域工具

清洗工具 MUST 限于任务冻结的资料与监测输入，宿主提供短选项映射真实资料版本和资料段，记录读过的位置并管理分页。每次新资料读取在统一入口检查当前权限，内部工件读取复用决定。工具只观察事实，清洗增量仅能排除已有引用并说明原因。

#### Scenario: 清洗任务经生产组合根以受权能力启动

- **WHEN** 清洗准备已形成冻结清单，且服务端授权来源可为同一发起者、工程、空间和资料范围签发 `agent-task.start-task` 的当前有效授权
- **THEN** 生产组合根通过 C06 取得仅含 `agent-task.start` 能力的授权上下文，并以该上下文调用既有 `AgentTaskPortV1.startTask` 创建 `embedded/data-cleaning` 任务
- **AND** 系统不复用、扩写或伪造原 `engineering-data.freeze` 上下文，不新增公共命令字段或第二套运行时；授权签发或 C08 启动失败时不创建可运行任务，并分别保留 C06 安全审计与 C08/C03 已可靠成立的失败证据

#### Scenario: 读取获准的文档资料段切片

- **WHEN** Agent 请求冻结 JSON-LD 中存在、属于获准资料版本且数量不超过工具策略上限的资料段
- **THEN** 工具返回受保护的不可变观察工件引用，其中仅含所请求的结构、正文片段、定位、置信度和数值保护标记
- **AND** 读取及观察工件继承原资料权限并计入 C08 工具、对象、上下文和墙钟预算

#### Scenario: 读取获准的监测快照切片

- **WHEN** Agent 请求冻结监测快照中存在且数量不超过上限的成员、对齐点或特征
- **THEN** 工具返回受保护观察工件引用，并保持原样本值、规范值、特征值、单位、状态和证据不变
- **AND** 工具不重新对齐、插值、外推或计算新特征

#### Scenario: 越权或越界工具请求被拒绝

- **WHEN** 动作请求冻结集合外对象、其它工程/资料、未列入白名单的工具、超过对象预算，或当前资料授权已撤销
- **THEN** C08 返回稳定的工具、预算或授权错误并记录失败证据
- **AND** 不打开目标正文、不调用其它处理器、不扩大任务输入或工具集合

#### Scenario: 多资料按短选项读取

- **WHEN** 模型依次读取不同资料或同资料多页
- **THEN** 返回正确来源与连续进度，不因同用途读取编号冲突失败

#### Scenario: 模型误选来源

- **WHEN** 模型选项不在任务来源集合
- **THEN** 反馈选项错误供原预算内修正，不读取其它资料
----- END REQ


===== FILE openspec/specs/domain/calibration-suggestion-and-governance-loop/spec.md =====

----- REQ [141] 校准草案继续受既有知识治理约束
----- HIT cap=[] role=["复核人"]
### Requirement: 校准草案继续受既有知识治理约束

C29 创建的修订 MUST 保持未发布状态，并继续接受 C16 的知识修订校验、独立复核、发布、停用和回滚规则。C29、校准 Agent 和校准建议复核人 MUST NOT 直接发布、覆盖或回滚 C18/C19 正式定义，也不得修改历史评估、P/C、矩阵结果、偏差事实或人工决定；任何后续生效必须由具备当前权限的人通过既有知识治理命令显式完成。（RA-S7）

#### Scenario: 批准校准不等于发布配置
- **WHEN** 校准建议获得 `approve-draft-creation` 且草案创建成功
- **THEN** 新修订保持未发布，现行配置和历史评估结果不变
- **AND** 发布仍需既有知识修订人工批准证明和显式发布命令

#### Scenario: 后续发布不改写校准历史
- **WHEN** 草案随后被发布、拒绝、停用或回滚
- **THEN** 原偏差事实、建议、逐项校验、校准复核决定和公开偏差记录版本保持不可变
- **AND** 追溯链保留后续知识治理结果的精确引用
----- END REQ

----- REQ [208] 校准任务在当前获准范围内沿原偏差续办
----- HIT cap=[] role=["复核人"]
### Requirement: 校准任务在当前获准范围内沿原偏差续办

系统 MUST 在反馈分段传递原动作已获准的空间范围，并按区段身份核对经 C28 授权读取的精确偏差。冻结工件空间不足或旧的区段修订校验拒绝可在条件齐备并经显式续办后修复。系统 MUST 核对当前权限、原等待版本、确切失败和冻结工件，每类接线故障至多补办一项后继任务，保留原任务终态及审计。

#### Scenario: 补齐冻结工件范围后续办

- **WHEN** 原校准任务以授权失败终止，当前续办者仍是原发起者且其明确提交的授权覆盖原业务空间和冻结工件空间
- **THEN** 系统使用原偏差、校准输入及策略创建一项后继任务
- **AND** 该任务通过校验后可登记待人工复核的建议，同次续办重放沿用同一后继任务

#### Scenario: 当前权限或等待证明不符

- **WHEN** 当前范围仍不足，或者目标任务未失败、版本错配或相同故障已补办
- **THEN** 系统不得创建另一个校准任务，不得改写历史反馈或偏差，也不得发布配置

#### Scenario: 授权修订与精确偏差使用同一区段的业务版本

- **WHEN** C28 经当前授权返回精确超限偏差，且其中的历史区段版本与同一区段的当前授权修订不同
- **THEN** 系统以原偏差和冻结评估输入编制校准候选，拒绝身份不同的区段
- **AND** 运行可按精确引用读回已登记的建议和公共偏差记录，复核人能读取当前权限覆盖的建议
----- END REQ


===== FILE openspec/specs/domain/engineering-context-source-registry/spec.md =====

----- REQ [8] 工程与空间区段业务上下文只通过不可变修订演进
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 工程与空间区段业务上下文只通过不可变修订演进

系统 MUST 以稳定工程身份和稳定空间区段身份归集不可变业务修订。工程修订 MUST 记录工程名称、业务生命周期状态和适用性元数据；空间区段修订 MUST 绑定同一工程中 C06 已存在的稳定 scope identity，并记录父区段、工点位置和可选里程边界，不得复制或改变 C06 的授权树。修订生效 MUST 使用预期当前版本收口并发，历史事实始终引用原精确修订。（RA-S1）

#### Scenario: 创建首个工程业务修订

- **WHEN** 获授权的工程风险管理员为 C06 已开通且有效的工程提交完整业务上下文
- **THEN** 系统创建稳定工程身份的首个不可变修订并返回精确 `ProjectRevisionRefV1`
- **AND** 修订同时含施工工法数据、地层条件数据和工程阶段数据

#### Scenario: 修订工程上下文不覆盖历史

- **WHEN** 管理员基于当前工程修订改变工程阶段或其它业务上下文
- **THEN** 系统追加新修订并原子推进当前指针
- **AND** 原修订以及引用它的资料、快照和运行保持不变

#### Scenario: 拒绝陈旧或越界空间修订

- **WHEN** 命令引用陈旧工程/区段版本、另一工程的 scope identity、失效父区段或不合法里程边界
- **THEN** 系统返回结构化陈旧版本、授权或校验失败
- **AND** 不产生新修订、当前指针变更、事件或部分审计成功

#### Scenario: 已结束或归档工程限制新增业务事实

- **WHEN** 工程业务修订处于结束或归档状态后提交普通资料登记或上下文修订
- **THEN** 系统拒绝新增普通业务事实
- **AND** 已授权的历史查询、审计与导出仍可引用既有精确版本
----- END REQ

----- REQ [139] 登记、修订与查询遵守授权幂等和原子审计边界
----- HIT cap=["risk-assessment.read"] role=[]
### Requirement: 登记、修订与查询遵守授权幂等和原子审计边界

系统 MUST 在任何目标存在性读取、业务写入或正文读取前调用 C06 `verify` 校验精确工程数据分支、工程、空间和资料授权。仅将 C25 当前来源授权引用定位为来源版本的委托窄读 MUST 复验其原 `risk-assessment.read` 分支和原调用身份，结果只限当前已验证授权范围。每个写能力 MUST 使用 C03 `(projectId, commandKind, idempotencyKey)` 和 strict 载荷摘要；同键同载荷返回原结果，同键异载荷失败。业务事实、当前指针、C07/C03 只追加审计、命令收据和适用 Outbox 事件 MUST 在一个本地事务提交；事件仅含精确引用，不含正文。（RI-S14）

#### Scenario: 重放相同来源交付

- **WHEN** 调用方以相同工程、命令类型、幂等键和相同冻结载荷重试来源交付
- **THEN** 系统返回首次创建的来源交付与资料版本引用
- **AND** 不重复创建资料项、资料 ID、授权绑定、审计或事件

#### Scenario: 同键不同载荷冲突

- **WHEN** 调用方复用已完成幂等键但改变工件、元数据、资料项、工程或空间引用
- **THEN** 系统返回不可重试的幂等冲突
- **AND** 原登记事实和引用保持不变

#### Scenario: 未授权与不存在不可区分

- **WHEN** 无当前工程/空间/资料授权的调用方请求存在或不存在的上下文、资料版本或资料段
- **THEN** 两种情况返回同一外部授权拒绝类别
- **AND** 不产生业务事实或泄露存在性和正文

#### Scenario: 审计或 Outbox 失败整体回滚

- **WHEN** 业务事实、命令收据、审计或必要 Outbox 任一步无法写入
- **THEN** 整个命令事务回滚且不返回业务成功
- **AND** 原命令身份可以安全重试

#### Scenario: 来源授权定位只复用原当前读取身份

- **WHEN** C25 将当前已验证来源授权委托给 C11 定位来源版本
- **THEN** C11 在定位前复验原 queryId 与 risk-assessment.read 分支，不以新的未配对身份或客户端授权声明代替 C06 验证
- **AND** 定位只返回该当前范围的就绪来源引用，不披露正文或产生业务写入
----- END REQ


===== FILE openspec/specs/domain/module-interfaces-events-workflows/spec.md =====

----- REQ [233] Agent 与人工复核使用不同引用和决定边界
----- HIT cap=[] role=["复核人"]
### Requirement: Agent 与人工复核使用不同引用和决定边界

系统 MUST 使用不同的版本化引用表示 Agent 任务与人工复核任务。Agent 任务引用 MUST 固定任务类型、触发方式、冻结策略和任务版本；复核任务引用 MUST 固定复核类型、目标对象与目标精确版本。Agent 结果只能是任务专属增量、候选、校验、命令提案或正式结果引用，不能成为人工决定；复核决定 MUST 是闭合、类型化联合，不能使用通用补丁或整对象覆盖。

#### Scenario: Agent 候选进入确定性收口
- **WHEN** 必经 Agent 任务完成并返回任务专属增量引用
- **THEN** 所属领域模块校验并逐项记录接受或拒绝
- **AND** Agent 无权直接发布、批准、采纳、作废或回滚事实

#### Scenario: 复核决定针对精确版本
- **WHEN** 复核人对仍可决定的目标精确版本提交已声明决定
- **THEN** 复核模块保存决定、审计和应恢复运行引用
- **AND** 不直接修改工作流状态或上游业务记录正文

#### Scenario: 陈旧复核决定被拒绝
- **WHEN** 复核任务目标已经被新候选、决定或作废决定取代
- **THEN** 模块返回陈旧目标冲突
- **AND** 不把决定转移到新版本
----- END REQ

----- REQ [358] 预警确认必须以独立的已读接管命令表达
----- HIT cap=["warning-response.record"] role=["工程风险管理员"]
### Requirement: 预警确认必须以独立的已读接管命令表达

系统 MUST 在既有预警处置 `record` interface 中提供 `acknowledge` 写命令分支，strict payload MUST 且只能包含 `warningRecordRef` 与 `warningResponseTaskRef` 两个精确版本引用，并 MUST 沿用公共命令信封的命令标识、业务幂等键、工程、操作者、发起时间和版本化授权上下文；两引用 MUST 属于同一获授权工程和空间，任务精确版本 MUST 归集该预警精确版本。成功结果 MUST 是只含确认状态与两个精确引用的 strict 分支。预警确认只表示工程风险管理员已读并接管已入库生效的预警。系统 MUST NOT 因确认而解除风险、关闭处置任务或改写预警与评估事实，也 MUST NOT 视为建议采纳、现场执行、处置反馈、偏差结论或校准生效；这些 MUST 继续使用各自既有 `record` 分支，`open` 与通知投递语义不变。确认事实、审计与 `warning.warning-acknowledged.v1` 待发布事件 MUST 原子成立。（RA-S6、RA-S7）

#### Scenario: 预警确认事件信封与 payload 只携带精确引用

- **WHEN** 确认事实、审计和待发布事件原子成立
- **THEN** 系统产生 `warning.warning-acknowledged.v1`，事件信封 MUST 沿用既有版本、工程、时间、因果、生产命令、幂等、授权和审计字段，`aggregateRef` MUST 是结果中的精确 `warningResponseTaskRef`
- **AND** 事件 payload MUST 且只能包含结果中的 `warningRecordRef` 与 `warningResponseTaskRef`，不得复制预警、评估、任务、通知或处置正文

#### Scenario: 获授权管理员确认精确预警任务配对
- **WHEN** 工程风险管理员以具备 `warning-response.record` 能力的授权上下文、唯一命令标识和业务幂等键，提交同一工程内仍可确认且相互关联的预警与处置任务精确引用
- **THEN** `record` interface 返回 `kind=acknowledgement`、`status=acknowledged` 及该预警和任务的精确引用
- **AND** 系统原子保存确认事实、只追加审计和 `warning.warning-acknowledged.v1` 待发布事件
- **AND** 成功结果严格为 `{ kind: "acknowledgement", status: "acknowledged", warningRecordRef, warningResponseTaskRef }`，只返回已确认配对的精确引用与确认状态

#### Scenario: 确认不改变风险与处置结论
- **WHEN** 一个已入库生效的预警被成功确认
- **THEN** 预警事实、其风险评估记录、风险等级和触发依据保持原精确版本与内容
- **AND** 任务不因确认而关闭，也不产生建议采纳、执行、反馈、偏差、校准或风险解除结果

#### Scenario: 不可枚举地拒绝无权或不匹配目标
- **WHEN** 调用方无确认能力、引用跨工程或越出获准空间，或者预警/任务任一不存在、精确版本不再可确认或任务未归集该预警
- **THEN** 系统在任何确认事实、审计成功记录或事件副作用前拒绝命令
- **AND** 对无权调用方使用与目标不存在不可区分的安全失败，不泄露预警、任务或关联关系是否存在

#### Scenario: 相同确认命令幂等重放
- **WHEN** 调用方以相同工程、`acknowledge` kind、业务幂等键和完全相同的精确引用 payload 重试已成功命令
- **THEN** 系统返回首次提交的同一逻辑确认结果
- **AND** 不重复保存确认事实、审计或事件

#### Scenario: 冲突重放与并发接管不覆盖原决定
- **WHEN** 调用方复用同一业务幂等键但改变任一精确引用，或多个不同命令竞争确认同一尚未确认的任务精确版本
- **THEN** 同键异载荷返回不可重试的幂等冲突，并发竞争只有一个命令可建立确认事实，其余命令返回类型化陈旧版本或业务冲突
- **AND** 系统不覆盖首次确认及其操作者、审计或事件

#### Scenario: strict 契约拒绝确认越权字段和伪处置状态
- **WHEN** 确认命令、结果或事件携带风险解除、任务关闭、处置结论、客户端操作者/授权覆盖、业务正文或其它契约外字段
- **THEN** 对应 strict 公共 Schema 拒绝该对象
- **AND** 既有建议采纳、执行、反馈、偏差、不可用和校准结果分支仍按原字段与语义通过校验
----- END REQ

----- REQ [399] 专用只读端口加法式暴露校准批准证明
----- HIT cap=["review-audit.read"] role=[]
### Requirement: 专用只读端口加法式暴露校准批准证明

系统 MUST 以 strict Zod Schema 和独立的 `CalibrationSuggestionApprovalProofPortV1` 增加专用校准建议决定证明查询及闭合结果，输入只包含工程、精确 `CalibrationSuggestionRefV1`、精确 `ReviewDecisionRefV1` 和版本化授权上下文；匹配结果必须闭合区分 `approved-for-draft`、`rejected` 和 `returned-for-revision`，且只包含建议、复核任务、决定和决定时间的精确引用，缺失或目标错配结果只包含稳定原因。该加法式端口 MUST 保持现有 `ReviewAuditPortV1`、`requestReview`、`decideReview`、`trace`、知识修订批准证明查询、命令和事件签名不变，并复用既有 `review-audit.read` 能力，不得增加角色、能力或权限枚举。（RA-S7）

#### Scenario: 下游只通过公共端口取得精确决定证明
- **WHEN** 校准领域需要判断一个精确建议被批准、拒绝或退回
- **THEN** 下游通过新增只读查询取得带精确决定类型的闭合证明结果
- **AND** 不直接读取 C07 数据表、复制决定事实或解析审计活动文案

#### Scenario: strict 查询拒绝多余或不精确输入
- **WHEN** 查询缺少建议或决定的精确版本，或携带决定正文、证据正文、数据库定位及任意未声明字段
- **THEN** strict 公共契约拒绝输入
- **AND** 不以 latest、空字符串或自由文本补足

#### Scenario: 既有复核端口保持兼容
- **WHEN** 既有调用方继续使用复核请求、决定、追溯或知识修订批准证明查询
- **THEN** `ReviewAuditPortV1` 及其原输入、结果、状态、决定和事件语义保持不变
- **AND** 新增校准证明查询不扩大任何调用方权限
----- END REQ

----- REQ [775] C33 复核队列只读必须携带可决定的精确任务引用
----- HIT cap=[] role=["复核人"]
### Requirement: C33 复核队列只读必须携带可决定的精确任务引用

系统 MUST 为复核域提供队列只读：按工程返回有界分页的复核任务条目，每条 MUST 携带完整 `ReviewTaskRefV1`（含复核类型、目标引用与等待运行引用）、复核类型、提交时间与状态；复核对象标签由调用方从目标引用确定性渲染；触发原因仅在有登记事实时输出，不得伪造；目标版本已被取代的任务 MUST 由拥有方计算并标记过期。队列 MUST 支持按复核类型与状态筛选，页大小有上界（不超过 50）并使用稳定游标；条目在返回前按当前授权复验；无权、跨工程或不存在 MUST 同形失败且不可枚举。该读面 MUST 由复核审计拥有方实现，只组合既有复核任务与决定登记事实，不反写、不代为决定。（RI-S6）

#### Scenario: 队列条目足以构造既有决定命令

- **WHEN** 获授权复核人读取队列页
- **THEN** 条目携带的完整任务引用可直接作为既有 `decide-review` 命令的 `reviewTaskRef`，无需第二次取数

#### Scenario: 过期任务显式标记

- **WHEN** 任务目标版本已被更新版本取代
- **THEN** 条目携带过期标记，调用方无需自行比对版本

#### Scenario: 越权或不存在同形失败

- **WHEN** 调用方无复核读能力、请求其它工程队列或游标指向不可见区段
- **THEN** 返回同形安全失败，不披露任务数量或类型分布
----- END REQ

----- REQ [794] 评估候选来源授权必须通过所属事实有界继承
----- HIT cap=["risk-assessment.read"] role=[]
### Requirement: 评估候选来源授权必须通过所属事实有界继承

系统 MUST 由 C11 提供有界窄读取，以 C25 当前读取的原调用身份和 risk-assessment.read 授权复验工程、主体与空间，将当前已验证的来源授权引用定位为精确来源版本，最多 256 项。C25 MUST 仅用这些版本重签每次目录授权并检查空间及来源授权保持或收窄原范围；定位不得读取跨域私表、产生业务写入或增加页面必填字段。（RA-S1；RI-S14）

#### Scenario: 真实来源范围继承
- **WHEN** C25 当前授权包含外部事件证据所需的来源授权，且对应 C11 就绪来源登记存在
- **THEN** C11 返回匹配来源版本，C25 以这些版本为每个目录签发配对授权，外部事件目录可以复验实际来源
- **AND** 页面无需提交额外来源版本字段

#### Scenario: 缺失错配或越界来源不得继承
- **WHEN** 来源授权已撤销、登记不存在或引用错配，或者下游签发包含原范围外的来源授权或空间
- **THEN** 读取返回安全类型化失败，不补成全工程资料权限或成功空目录

#### Scenario: 无来源授权保持空范围
- **WHEN** 当前获权上下文没有来源授权引用
- **THEN** 定位返回空来源集合，不扫描工程资料以自动扩大授权
----- END REQ

----- REQ [951] C35 报告导出必须沿 C31 与 C04 形成可重放结果
----- HIT cap=["projection.export"] role=[]
### Requirement: C35 报告导出必须沿 C31 与 C04 形成可重放结果

系统 MUST 实现已有 `projection.export` 的报告用途：只消费同工程精确登记的 C31 查询结果及已配置的不可变导出策略，按策略固定格式、章节、范围和资源上限，完整读取允许的投影事实并生成 JSON 内容工件。成功只返回真实 `ExportArtifactRefV1`；原内容工件映射、查询/策略/权限关联和生成审计必须耐久，重放复用同一身份。未登记查询、策略缺失、权限漂移、分页/字节超限或工件/审计失败不得成功；报告不更改领域事实、P/C 或现行配置。

#### Scenario: 同源同策略形成同一逻辑报告
- **WHEN** 导出请求在相同身份、查询结果和策略下重放
- **THEN** 返回原工件引用并可按原来源版本重建安全报告，不重复审计或创建第二份逻辑报告

#### Scenario: 工件或审计失败
- **WHEN** 内容尚未耐久、尾登记事务失败或审计写入失败
- **THEN** 不发布成功导出引用；原请求可安全重试，未登记工件沿现有工件维护规则处理

#### Scenario: 报告再读取权限收窄
- **WHEN** 工件生成后调用方失去原工程、空间、来源或导出权限
- **THEN** 正文读取安全失败，不用已保存的旧授权快照或下载链接绕过当前权限
----- END REQ

----- REQ [1356] WR-I-R1 任务关闭使用闭合命令结果与引用事件
----- HIT cap=["warning-response.record"] role=[]
### Requirement: WR-I-R1 任务关闭使用闭合命令结果与引用事件

预警处置记录端口 MUST 提供 `close-task` 分支，输入只含公共命令信封、目标任务精确引用及非空原因码，授权沿既有 `warning-response.record`，操作者由服务端确定。成功 MUST 返回闭合的任务关闭结果和新 closed 精确引用；事件 MUST 为版本化任务关闭事实，只携带前驱／新任务引用和原因码，不复制业务正文或任意字段。任务正式 Schema 与状态枚举 MUST 单一来源，不建立第二套处置任务、工作流或确认记录。（RA-S7）

#### Scenario: WR-I-S02 关闭契约拒绝开放输入
- **WHEN** 调用方提交合法关闭，或者增加 actor、权限、closed 状态自述、任意补丁、风险解除结论或未知字段
- **THEN** 合法请求只交所属生命周期用例；非法输入在边界拒绝
- **AND** 成功与事件使用相同精确前驱和新任务版本，旧命令结果分支仍合法
----- END REQ

----- REQ [1434] UI-Q2 反馈资料必须可从获准目录选择
----- HIT cap=["warning-response.read"] role=[]
### Requirement: UI-Q2 反馈资料必须可从获准目录选择

`warning-response.read` MUST 提供 `feedback-artifact-catalog`，每页至多50条已登记反馈用途内容工件的精确引用、登记时间和媒体类型，当前工程与资源授权过滤在分页前完成，续页绑定当前授权。不得列出其它用途或拒权工件。反馈提交继续原命令重新校验，不要求用户编辑内部引用或JSON。

#### Scenario: UI-Q-S02 选择反馈资料
- **WHEN** 有处置权限的用户登记反馈
- **THEN** 可选择获准反馈资料；无资料时显示空目录，切工程取消旧选择，取消确认不提交反馈
----- END REQ

----- REQ [1512] GBV3-01 已验收风险独立续办且实机状态可读
----- HIT cap=[] role=["复核人"]
### Requirement: GBV3-01 已验收风险独立续办且实机状态可读

当前权限仍有效时，原识别运行的已验收风险 MUST 以其精确版本推进原评估主线。界面 MUST 显示同一对象的正文、处理状态和操作依据。

#### Scenario: GBV3-01-A 同批尚有候选待审

- **WHEN** 一个合格风险已入库并投递验收事件
- **THEN** 原父运行创建且只创建其精确版本的评估子运行，其它组继续待审

#### Scenario: GBV3-01-B 知识复核及识别实时详情

- **WHEN** 用户打开知识复核、配置或识别运行详情
- **THEN** 页面呈现业务名称、精确正文和可办事项，后台更新保留展开状态和阅读位置

#### Scenario: GBV3-01-C 一条事实有多个原文依据

- **WHEN** 复核人查看一条候选事实，随后切换到该条事实的其他冻结来源
- **THEN** 候选事实、候选采用的依据和来源目录保持可见；按资料名称及原文位置区分已获授权的来源，仅按所选来源读取摘录，可展开长原文；正文读取失败时仍能在原目录中选择其他来源
----- END REQ


===== FILE openspec/specs/domain/monitoring-batches-snapshots-features/spec.md =====

----- REQ [190] 精确监测序列修订可按当前授权狭窄读取
----- HIT cap=["engineering-data.read"] role=[]
### Requirement: 精确监测序列修订可按当前授权狭窄读取

系统 MUST 提供 C14 的狭窄只读能力，以精确 `MonitoringSeriesRefV1`、工程、调用身份、读取身份、请求时间和 C06 授权上下文读取一个监测序列修订，并在返回前重新校验当前 `engineering-data.read` 工程、空间及基准来源权限。成功结果 MUST 使用 strict Schema，字段集合恰好为场景给出的修订元数据字段，不得包含原始或规范监测值、批次、样本、快照对齐点、特征、来源正文、自由字段或列表查询能力。每次成功读取 MUST 通过既有原子幂等语义只追加命令收据和审计，不得复制或修改序列注册事实。（RI-S14、RI-S21、RI-S43；RA-S1、RA-S5、RA-S6）

#### Scenario: 获授权读取精确序列修订元数据
- **WHEN** 调用方提交属于目标工程的精确序列修订引用，并持有覆盖该序列空间区段的当前 C06 读取授权
- **THEN** 系统返回该精确修订的身份、指标、参数码、规范单位、显式换算、版本引用、有效期和 `current | superseded` 状态
- **AND** 调用方可用 `monitoringIndicator + parameterCode` 和单位字段核对 C18 的监测字段映射
- **AND** 结果字段恰好为 `monitoringSeriesRef`、`seriesId`、`projectId`、`projectRevisionRef`、`spatialScopeRef`、`monitoringObject`、`monitoringIndicator`、`parameterCode`、`canonicalUnit`、显式 `unitConversions`、可选 `measurementTransform` 基准计算定义及证据、`effectivePeriod`、`recordedAt`、可选 `previousRevisionRef` 和 `current | superseded` 修订状态

#### Scenario: 序列元数据读取不泄露监测数据
- **WHEN** 获授权调用方读取一个精确序列修订
- **THEN** strict 结果不含原始或规范监测值、批次、样本、对齐点、快照特征、来源正文或未声明字段
- **AND** 监测值通过获授权的精确批次样本窄读或快照查询读取，特征通过获授权快照查询读取

#### Scenario: 目标或授权异常不可枚举
- **WHEN** 精确序列修订在请求工程中缺失、不存在、版本不匹配或属于其它工程，或者调用方的工程或空间授权已撤销
- **THEN** 系统统一返回 `AUTHORIZATION_DENIED`
- **AND** 错误不泄露序列是否存在、所属工程、当前版本、指标、单位或其它修订信息

#### Scenario: 重复读取只记录一次审计
- **WHEN** 调用方以相同读取身份重试完全相同的精确序列修订读取
- **THEN** 系统返回同一精确修订的有界结果并复用既有成功收据
- **AND** 不重复追加审计或任何序列事实

#### Scenario: 相同读取身份不能改换目标
- **WHEN** 调用方复用已完成的读取身份但改变工程、序列修订引用、调用身份、请求时间或授权上下文
- **THEN** 系统返回 `IDEMPOTENCY_CONFLICT`
- **AND** 原收据、审计和序列事实保持不变
----- END REQ


===== FILE openspec/specs/domain/warning-tasks-and-in-app-notification/spec.md =====

----- REQ [120] 确认只记录已读接管并保持精确配对
----- HIT cap=["warning-response.record"] role=["工程风险管理员"]
### Requirement: 确认只记录已读接管并保持精确配对

系统 MUST 实现公共 `WarningResponsePortV1.record` 的 `acknowledge` 分支，并严格沿用已归档契约的 payload、成功结果、`warning-response.record` 能力和 `warning.warning-acknowledged.v1` 事件。确认前 MUST 先复验当前 C06 授权，再联合验证预警与处置任务属于同一获准工程和空间、任务精确版本归集该预警精确版本且仍可确认。一次任务归集多个预警时，每个预警与任务配对 MUST 分别确认。（RA-S6、RA-S7）

确认 MUST 只追加首次确认操作者、时间、预警与任务精确引用及审计；它不修改预警、评估或通知事实，不改变风险等级和触发状态，不关闭任务，也不产生建议采纳、执行、反馈、偏差、校准或风险解除结果。确认事实、C07 审计、命令回执和 `warning.warning-acknowledged.v1` Outbox 事件 MUST 在同一事务成立。

#### Scenario: 获授权管理员确认一条预警
- **WHEN** 工程风险管理员以具备 `warning-response.record` 能力的当前授权提交相互关联且仍可确认的预警与任务精确引用
- **THEN** 系统返回 `kind=acknowledgement`、`status=acknowledged` 及同一引用配对
- **AND** 原子保存确认事实、审计、命令回执和确认事件

#### Scenario: 确认不表示风险解除
- **WHEN** 一条预警被成功确认
- **THEN** 预警、评估、风险等级、触发依据、任务打开状态和通知投递状态均保持原有事实
- **AND** 后续解除、关闭、采纳、执行和反馈仍须经过各自正式流程

#### Scenario: 不匹配或陈旧任务版本被拒绝
- **WHEN** 任务未归集目标预警，或者命令引用的任务精确版本已被后续预警归集推进
- **THEN** 已获权且目标可见的调用方收到类型化业务阻塞或 `STALE_VERSION`
- **AND** 无权、跨工程、跨空间或不可见目标使用不可枚举拒绝且不产生副作用

#### Scenario: 确认重试和并发接管保持唯一
- **WHEN** 相同确认命令重试，或者多个不同命令竞争确认同一尚未确认的精确配对
- **THEN** 同键同载荷返回首次结果，同键异载荷返回 `IDEMPOTENCY_CONFLICT`，不同命令仅一个建立确认，其余返回类型化业务冲突或陈旧版本
- **AND** 不覆盖首次确认操作者，不重复审计或事件
----- END REQ

----- REQ [166] WR-D-R1 任务关闭必须形成可重放的独立人工事实
----- HIT cap=["warning-response.record"] role=[]
### Requirement: WR-D-R1 任务关闭必须形成可重放的独立人工事实

系统 MUST 用唯一正式任务版本契约保存工程、精确任务、归集键、空间、open/closed、预警成员及操作者和时间，版本只追加。当前有关闭分支授权且能访问目标的用户 MUST 能对当前open精确版本提交非空原因，经人工确认追加closed版本，保存前驱、原因、操作者、发生／登记时间和审计。不增加必经Agent、专业审批或八环齐全门槛，不创造解除结论。（RA-S6～RA-S7）

关闭版本、指针／状态、回执、审计和事件 MUST 同事务成立；重试保持原结果，异载荷／并发／陈旧安全冲突。无权目标同形拒绝，技术故障不得冒充无权或成功；旧关闭原因缺席不补造。

#### Scenario: WR-D-S02 显式关闭保留前驱
- **WHEN** 有权用户确认关闭当前 open 任务并提供非空原因
- **THEN** 系统追加唯一 closed 版本及其前驱、操作者、时间、原因、审计和事件，列表与精确详情可读取真实关闭状态
- **AND** 原 open 版本、预警确认、建议、预测、执行、反馈与校准保持原事实；复用warning-response.record能力，但同能力下其它分支不授予关闭权

#### Scenario: WR-D-S03 关闭重放与陈旧版本
- **WHEN** 关闭响应丢失后原命令重放，或另一命令对旧 open／已 closed 版本提交关闭
- **THEN** 原命令返回原关闭版本；其它命令不能追加第二个关闭版本或自动改用当前版本
- **AND** 同键修改原因或目标返回幂等冲突，撤权后不能凭历史成功取得受保护结果

#### Scenario: WR-D-S04 关闭事务失败与拒权
- **WHEN** 当前权限不足，或任务版本、指针、审计、回执、关闭事件中任一步写入失败
- **THEN** 前者不披露目标，后者整体回滚并保留真实安全技术错误和可重试性
- **AND** 不留下 closed 指针配 open 版本、孤立事件或部分成功；旧closed无关闭原因只标真实缺席，不补造审计或原因

#### Scenario: WR-D-S05 关闭不是风险解除或运行取消
- **WHEN** 任务已经人工关闭，原链仍有合法执行后反馈、预测或校准工作
- **THEN** 这些操作继续服从各自原权限与领域前置，关闭不自动取消或改写它们
- **AND** 页面和领域结果不宣称风险解除，不自动重开旧任务
----- END REQ


===== FILE openspec/specs/identification/human-review/spec.md =====

----- REQ [8] 识别复核只能作用于精确待处理任务和冻结目标
----- HIT cap=["review-audit.decide-review"] role=[]
### Requirement: 识别复核只能作用于精确待处理任务和冻结目标

系统 SHALL 只接受同一工程中状态为 `pending`、`reviewType=identification-group` 且任务、目标实体、目标版本和等待运行均精确匹配的复核操作。每次操作 SHALL 使用任务冻结的验证快照、证据快照和复核策略，并在读取目标正文前重新验证 `review-audit.decide-review` 授权；已决定、已替代、错工程、错目标或错版本任务不得被复用或自动改指向当前版本。（RI-S61～RI-S64）

#### Scenario: 精确待处理分组进入复核

- **WHEN** 获授权复核者提交与待处理任务完整引用、识别分组精确版本和等待运行一致的复核操作
- **THEN** 系统使用该任务冻结的验证、证据和策略快照执行决定
- **AND** 不读取或选择其它版本的分组、候选或复核任务

#### Scenario: 陈旧任务拒绝且不泄露目标

- **WHEN** 任务已决定或已替代，或者任务、分组、工程、版本、复核类型任一不匹配
- **THEN** 系统返回稳定的陈旧版本或安全拒绝结果并保持既有任务、候选和风险记录不变
- **AND** 对无权调用方不区分目标存在、版本陈旧或属于其它工程
----- END REQ


===== FILE openspec/specs/identification/process-model-mechanism-and-evidence-governance/spec.md =====

----- REQ [157] 编制失败必须进入人工复核而非静默通过
----- HIT cap=["review-audit.read","review-audit.request-review"] role=[]
### Requirement: 编制失败必须进入人工复核而非静默通过

模型不可用、工具失败、预算耗尽、租约恢复失败、确定性终止拒绝或任务取消而未形成合格修订时，系统 MUST 保存失败诊断和已成立的动作/候选/校验证据，并幂等创建一个指向该次失败知识修订的 C07 `knowledge-revision` 复核任务。失败修订 MUST 明确标记为不可发布；人工复核可决定补充资料或重新编制，但不得把失败载荷直接批准为正式发布。（RI-S4）

#### Scenario: 预算耗尽创建一次失败复核

- **WHEN** 编制任务耗尽任一硬预算且没有合格候选
- **THEN** 系统进入显式失败终态，保存诊断引用并创建一个知识修订复核任务
- **AND** 重放失败收口不创建第二个修订或复核任务

#### Scenario: 失败收口只读取精确任务证据

- **WHEN** C17 对其编制尝试绑定的精确 C08 任务执行失败收口
- **THEN** 系统经 C08 公共失败证据窄读返回该任务的终态、结构化错误或取消原因、累计预算及动作、候选和校验引用
- **AND** 读取先验证当前工程、actor、精确任务和读取授权，成功读取留下幂等命令回执与事实审计
- **AND** 任务不存在、跨工程、错类型、未终态或未授权均返回不可枚举的同形失败，不暴露完整任务快照、其它任务或 C08 私有表

#### Scenario: 失败不触发替代结果

- **WHEN** 模型、工具或恢复失败且缓存中存在旧候选或基线发布
- **THEN** 系统不切换模型、不扩容、不把缓存/基线冒充本次结果，也不自动发布

#### Scenario: 失败复核使用独立工程授权

- **WHEN** 终态失败需要创建不可发布修订并请求 `knowledge-revision` 人工复核
- **THEN** 组合根分别通过 C06 为 `knowledge-modeling.submit-revision`、`knowledge-modeling.request-review` 签发同工程、同 actor、精确调用身份的授权上下文，C16 再通过公开结构化授权 provider 请求 `review-audit.request-review`
- **AND** 任一授权缺失、过期、撤销、工程或 actor 不一致时停在最后已成立阶段，后续重放只补未完成阶段且不重复修订或复核

#### Scenario: 发布与回滚使用精确批准证明授权

- **WHEN** C16 为 `publish-approved-release` 或 `rollback-by-new-release` 校验 C07 知识修订批准证明
- **THEN** C16 通过同一公开结构化授权 provider 传入 `verify-knowledge-revision-approval` 任务、精确 invocation、`review-audit.verify-knowledge-revision-approval` 分支、修订和决定引用
- **AND** provider 返回的上下文必须绑定同一工程、actor、invocation 及唯一 `review-audit.read` 能力，否则在 C07 读取前关闭失败
----- END REQ


===== FILE openspec/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md =====

----- REQ [19] C15 清洗结果有界读取
----- HIT cap=["engineering-data.read"] role=[]
### Requirement: C15 清洗结果有界读取

系统 MUST 通过精确工程、actor、请求身份、请求时刻、C06 授权上下文和 C08 任务引用读取 C15 已确定性收口的 `DataCleaningResultV1` 及其精确结果工件引用。读取 MUST 在查询目标和重放历史回执前复验当前 `engineering-data.read` 授权，并同时限定工程和任务引用；成功结果只返回 strict 清洗结果与 `resultArtifactRef`，不得返回原始资料正文、任意 C04 读取句柄、自由路径、列表、搜索或“最新结果”旁路。授权无效、actor/工程不符、跨工程、结果缺失、结果工件不可见或任务—结果绑定不一致 MUST 返回同一种不可重试类型化拒绝，且不泄露目标是否存在或差异化原因。读取审计 MUST 只追加；相同请求身份和规范载荷重放 MUST 返回同一结果且不重复追加审计，同一请求身份携带不同规范载荷 MUST 返回不可重试幂等冲突。

#### Scenario: 当前授权读取清洗结果与工件引用

- **WHEN** 当前获授权调用方以同一工程、actor 和精确已完成 C08 任务引用读取清洗结果
- **THEN** 系统返回 strict `DataCleaningResultV1` 与对应 `resultArtifactRef`，并记录只追加读取审计

#### Scenario: 不可用清洗结果不可枚举

- **WHEN** 授权已撤销、actor 或工程不匹配、任务属于其它工程、结果缺失、结果工件不可见或任务—结果绑定不一致
- **THEN** 系统返回相同 code 与相同公开结构的不可重试拒绝，不返回结果、工件引用、存在性或差异化原因

#### Scenario: 清洗结果读取不提供正文旁路

- **WHEN** C19 取得清洗结果与结果工件引用
- **THEN** 返回值不含原始规范正文、C04 读取句柄、自由路径、列表或搜索能力，后续资料段正文仍须通过既有有界且受权的资料段读取路径取得

#### Scenario: 清洗结果重复读取不重复审计

- **WHEN** 当前授权仍有效的调用方以相同请求身份和规范载荷重复读取同一任务结果
- **THEN** 系统返回同一清洗结果与 `resultArtifactRef`，且不重复追加读取审计；授权撤销后不得重放历史成功，同一请求身份改传其它任务引用时返回幂等冲突
----- END REQ

----- REQ [236] 评估依据发布集合成员的有界读取
----- HIT cap=["knowledge-modeling.read"] role=[]
### Requirement: 评估依据发布集合成员的有界读取

系统 MUST 由 C19 提供一个只接受精确 `AssessmentBasisReleaseSetRefV1`、C06 授权上下文和标准请求幂等身份的狭窄读取入口；请求不得另带调用方可伪造的 `projectId`、`actorId`、名称、列表或 latest 选择器，工程与 actor 只能来自当前 C06 验证结果。入口 MUST 在查询集合或历史回执前按当前事实复验授权上下文及 `knowledge-modeling.read` 能力，只允许读取同一工程已物化的不可变评估依据发布集合；成功结果 MUST 是顶层 strict 判别联合，形状、成员字段与排序固定为场景声明。

依据集合成员是规则释放（release）而非规则本身，同一释放下的入选规则按 `releaseRef` 合并为一项。每个 `contentDigest` MUST 等于对应 strict 正文的规范 JSON SHA-256 摘要，使 C25 经 C04 当前授权读取正文后可以复算核对；`memberDigest` MUST 覆盖三个成员集合的完整规范投影。入口返回范围、分支映射与审计回执原子性见场景。

#### Scenario: 成功结果的顶层判别联合与成员字段

- **WHEN** 当前授权通过且精确集合可读
- **THEN** 成功结果精确为 `{kind: "succeeded", schemaVersion: "1", assessmentBasisReleaseSetRef, memberDigest, applicableRuleSetMember, scoringRuleMembers, configurationMembers}`，不得包装或返回内部 `releaseSet`
- **AND** `applicableRuleSetMember` MUST 包含精确 `releaseRef`、`revisionRef`、C04 `artifactRef` 与 `contentDigest`；`scoringRuleMembers` 的每项 MUST 包含同样四个字段，按发布引用规范排序
- **AND** `configurationMembers` MUST 按定义类型规范排序且恰好覆盖 C18 的 11 类，每项包含 `definitionType`、精确 `releaseRef`、`revisionRef`、C04 `artifactRef` 与 `contentDigest`

#### Scenario: 运行时分支映射固定且不互相伪装

- **WHEN** 成员读取入口分别遇到请求 strict Schema 失败、C06 当前事实拒绝、C06 验证自身可重试技术故障，或授权通过后集合不可用
- **THEN** 请求 strict Schema 失败返回 `failed/UNSUPPORTED_CONTRACT`，不调用 C06 或 C19 存储；C06 当前事实明确拒绝、过期、撤权、能力或工程不符返回同一 strict `{kind: "unavailable", error: {code: "AUTHORIZATION_DENIED", ...}}`，只保留 C06 安全审计，不查询 C19 目标/历史回执，也不写 C19 领域审计或完成回执；C06 验证自身发生可重试技术故障返回 `failed/TRANSIENT_FAILURE`，同样不查询目标或写 C19 回执
- **AND** 当前授权通过后，集合零行、跨工程、成员快照 strict 失败、规则成员与 `included refs` 投影不一致或摘要不一致 MUST 返回同一个不可枚举 unavailable；首次该结果与成功结果一样原子写一条 C19 只追加领域审计和 C03 完成回执

授权复验 MUST 先于历史回执。授权通过后，相同幂等身份与规范载荷重放 MUST 根据既有回执的 audit action 返回原成功或 unavailable 且不重复审计；同键异载荷 MUST 返回 `failed/IDEMPOTENCY_CONFLICT`。历史 success 回执只能在同一不可变成员快照仍存在且 strict 校验通过时重放；success 回执对应行缺失、损坏、摘要漂移或 audit action 缺失/未知属于不可变事实完整性破坏，MUST 返回 `failed/TERMINAL_FAILURE`，不得改写为 unavailable 或创建第二回执。数据库连接、超时、死锁/序列化、C03 或审计提交等可重试故障 MUST 返回 `failed/TRANSIENT_FAILURE`，事务回滚且不完成回执，原幂等身份可重试；其它不可重试技术完整性故障返回 `failed/TERMINAL_FAILURE` 且同样不完成新回执。

reader 只重放已冻结成员，不重新解析“当前发布”：集合形成后成员被停用或出现新发布不得改写该集合；新运行必须通过公共 resolve 形成新集合。reader 也不打开 C04 工件或判断消费方当前是否仍可读取正文；消费方必须使用返回的精确工件引用另行通过 C04 当前授权读取，失败不得由 reader 回退到其它成员。首次在当前授权下得到 completed unavailable 后，即使外部状态后来变化，同一幂等身份仍重放原 unavailable；调用方必须使用新请求身份重新读取。

#### Scenario: 当前授权读取精确集合

- **WHEN** 调用方提交当前仍有效且具备读取能力的 C06 授权上下文和同工程精确评估依据发布集合引用
- **THEN** 系统在授权复验后返回该不可变集合的 strict 成员清单并记录只追加读取审计

#### Scenario: 不可用目标不可枚举

- **WHEN** 集合或必需成员缺失、授权已撤、引用属于其它工程、引用不存在或调用方不可见
- **THEN** 系统返回相同 code 与相同公开结构的不可重试类型化拒绝，不返回成员、存在性或差异化原因

#### Scenario: 成员清单固定精确引用

- **WHEN** 一个有效集合被成功读取
- **THEN** 结果固定集合引用与版本、成员摘要，适用规则集的发布/修订/工件/内容摘要，与其 `included refs` 按释放合并后一致且规范排序的评分规则成员，以及 11 类配置各自的定义类型、发布/修订/工件/内容摘要

#### Scenario: 规则成员与内容摘要可复验

- **WHEN** C25 使用成功结果中的工件引用经 C04 当前授权读取适用规则集、评分规则和 11 类配置正文
- **THEN** C25 对 strict 正文复算的每个 `contentDigest` 与结果相等，适用规则集 `included refs` 的规则发布成员按释放合并后的规范投影与 `scoringRuleMembers` 完全一致；任一缺失、额外成员或摘要不符均不得作为有效评估依据

#### Scenario: 成员读取不返回正文

- **WHEN** 消费方取得评估依据发布集合成员清单
- **THEN** 结果不包含适用规则集、配置或评分规则正文、显示名称、自由字段或未发布成员，正文只能由消费方使用返回的 C04 工件引用另行受权读取并留痕
- **AND** 入口 MUST NOT 返回内部集合记录中的工程、准备/适用性快照、配置集合、业务/记录时刻，亦不得返回任意元数据或任意字段袋；消费方读取正文时 MUST 另行通过 C04 当前授权与留痕

#### Scenario: 读取重放保持幂等且不绕过撤权

- **WHEN** 当前授权仍有效的调用方以相同幂等身份和规范载荷重放读取
- **THEN** 系统只在历史 success 回执和不可变成员快照仍一致时返回原成员清单且不重复追加领域审计；若授权已经撤销，则先返回统一拒绝而不查询或重放历史成功结果

#### Scenario: 不可用结果也可幂等重放

- **WHEN** 当前授权有效但精确集合缺失或成员快照不可用，且调用方以相同幂等身份和规范载荷重复读取
- **THEN** 系统两次均返回同一 strict unavailable 结果，只存在一条 `.unavailable` 领域审计和一个完成回执；同键改传其它集合引用时返回幂等冲突

#### Scenario: 瞬时失败不伪装成不可用

- **WHEN** 数据库、审计或 C03 回执提交发生瞬时失败
- **THEN** 系统返回 strict failed 技术结果且不完成读取回执，后续可使用原幂等身份重试

#### Scenario: 历史成功与不可变快照矛盾时失败关闭

- **WHEN** 当前授权有效且历史 success 回执存在，但其集合行、成员快照、成员摘要或对应 audit action 缺失或损坏
- **THEN** 系统返回 `failed/TERMINAL_FAILURE`，不返回成员、不改写原回执、不新增 unavailable 审计或第二回执

#### Scenario: 冻结集合不受后续发布变化追溯改写

- **WHEN** 评估依据集合形成后其成员被停用或同类型发布了新版本，且调用方仍持有当前有效读取授权
- **THEN** reader 仍只返回冻结集合中的精确成员；新评估必须重新 resolve，reader 不选择新成员、旧成员替代或“当前版本”

#### Scenario: 同一释放下的成员冲突整体失败

- **WHEN** 适用规则集的 `included refs` 中多条规则共享同一 `releaseRef`，但它们的修订引用、工件引用或内容摘要互相矛盾
- **THEN** 系统返回同一不可枚举 unavailable，不返回合并后的依据成员，也不保留其中任一条
- **AND** 适用规则集正文的 `included refs` MUST 按 `releaseRef` 投影为依据成员，同一释放下的多条入选规则合并为一个依据成员；合并时各项的 `revisionRef`、`artifactRef` 与 `contentDigest` MUST 逐字一致，任一不一致说明发布事实自相矛盾，MUST 整体失败，系统 MUST NOT 保留第一项、取值多数或按其它字段补齐
----- END REQ


===== FILE openspec/specs/platform/http-command-query-sse-shell/spec.md =====

----- REQ [143] SSE 必须从耐久订阅游标恢复
----- HIT cap=["projection.subscribe"] role=[]
### Requirement: SSE 必须从耐久订阅游标恢复

系统 MUST 为获授权运行提供只读 SSE 入口，并只通过 C02 `ProjectionPortV1.subscribe` 取得与该运行关联的耐久 `DomainEventRefV1` 序列。路径 `runId` MUST 使用精确 `WorkflowRunRefV1.reference` 的无填充 canonical `base64url(JSON.stringify({entityId,versionId}))` 编码；服务端 MUST 解码、strict 校验并重新编码对比，禁止从裸实体 ID合成版本或按 Identifier 允许的分隔字符拆分。每个业务事件帧 MUST 使用领域 `eventId` 作为 SSE `id`，携带事件契约版本、运行引用和领域事件引用；连接 MUST 接受标准 `Last-Event-ID`，并可接受与其一致的显式起始游标。重连后 MUST 只发送游标之后的获准事件，重复读取由 `eventId` 幂等收口，不得使用仅存在于 API 进程内的序号。（横切 RI-S62～RI-S65；RA-S5～RA-S7）

#### Scenario: 精确运行引用无损往返

- **WHEN** 客户端把包含分隔符或非 ASCII 字符的运行实体标识与精确版本按 canonical 规则编码后订阅
- **THEN** 系统无损还原同一 `WorkflowRunRefV1` 并传给 `ProjectionPortV1.subscribe`
- **AND** 非 canonical、带 padding、缺失/额外字段或无法解码的路径值在授权与订阅前返回契约错误

#### Scenario: 从头订阅运行事件

- **WHEN** 已获 `projection.subscribe` 授权的调用方订阅一个运行且未提供游标
- **THEN** 系统按耐久顺序发送当前可见事件引用并继续等待后续事件
- **AND** 每个业务帧的 SSE `id` 等于其领域 `eventId`

#### Scenario: 断线后恢复

- **WHEN** 客户端以最后已处理的 `Last-Event-ID` 重连
- **THEN** 系统将该值传为 C02 `afterEventId` 并从下一条获准耐久事件继续
- **AND** API 重启或进程内状态丢失不会使已提交事件无法重放

#### Scenario: 两个游标冲突

- **WHEN** `Last-Event-ID` 与显式起始游标同时存在但值不同
- **THEN** 系统在打开事件流前返回不可重试的契约错误
- **AND** 不猜测较新游标、不跳过事件

#### Scenario: 未知或不属于运行的游标

- **WHEN** 投影端无法证明游标属于目标运行或可按当前权限继续
- **THEN** 系统返回安全的陈旧/未找到/授权错误并要求客户端重新查询运行状态
- **AND** 不从其它运行或工程拼接事件
----- END REQ

----- REQ [293] HTTP 壳层必须登记唯一的预警确认入口
----- HIT cap=["warning-response.record"] role=[]
### Requirement: HTTP 壳层必须登记唯一的预警确认入口

系统 MUST 在既有闭合业务路由清单中登记 `POST /api/v1/projects/:projectId/commands/warning-response.acknowledge`，使用预警处置 `acknowledge` 分支的精确请求 Schema、既有记录结果 Schema 与 `WarningResponsePortV1.record` 唯一分派。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；能力映射与禁止的并行入口见场景。

HTTP 请求 MUST 只接受既有 v1 命令传输信封字段及 `{ warningRecordRef, warningResponseTaskRef }` strict payload；操作者、工程和版本化授权上下文 MUST 在服务端由会话 Cookie、路径工程、闭合 branch 与已声明空间/资料范围组装，客户端不得提交或覆盖。HTTP 层原样传递与返回公共信封和结果联合，不得自行读取或改变预警、任务、评估或处置事实；授权失败与目标不存在对无权调用方 MUST 不可区分。

#### Scenario: C26 或 C34 通过公共 HTTP 入口确认预警
- **WHEN** 获授权客户端向 `warning-response.acknowledge` 路由提交合法 v1 命令信封及预警/任务精确引用 payload
- **THEN** HTTP 壳层组装服务端拥有的工程、操作者与最小授权上下文，并只调用 `WarningResponsePortV1.record` 一次
- **AND** 成功响应只包含公共结果联合声明的确认状态与精确引用

#### Scenario: strict HTTP 边界先于授权和领域调用拒绝伪造输入
- **WHEN** 请求包含客户端提供的操作者、授权上下文、能力、工程覆盖、风险解除/任务关闭字段、未知 kind 或其它契约外字段
- **THEN** HTTP 壳层在授权和预警处置 port 调用前拒绝请求
- **AND** 不产生确认、审计、事件、通知或其它副作用

#### Scenario: 路由登记、授权能力和 OpenAPI 保持同源
- **WHEN** 验证者检查运行时路由清单、活动 port 路由、branch-capability 映射与生成的 OpenAPI
- **THEN** `warning-response.acknowledge` 仅出现为既有 v1 command 路径，绑定 `acknowledge` domain kind、`warning-response.record` 能力和预警处置 `record` 方法
- **AND** 不存在只在文档、只在运行时或绕过闭合路由清单的确认入口
- **AND** 路由所需能力 MUST 从 `warning-response.acknowledge` 的公共 branch-capability 映射取得，不得增加专用 handler、第二套路由表或平行确认入口

#### Scenario: HTTP 重试不建立第二套幂等状态
- **WHEN** 客户端以相同命令标识、业务幂等键和 payload 重试确认，或复用同一业务幂等键提交不同引用
- **THEN** HTTP 壳层把请求交给既有公共幂等边界并原样映射其重放结果或不可重试冲突
- **AND** HTTP 层不缓存、合并、改写或重复执行确认命令
- **AND** HTTP 层 MUST 原样传递命令标识、业务幂等键、发起时间和 payload，并原样校验/返回公共结果联合
----- END REQ

----- REQ [321] C32 只读查询分支必须登记在闭合路由清单
----- HIT cap=["engineering-data.read","knowledge-modeling.read","knowledge-modeling.retrieve","projection.query","能力位","能力枚举"] role=[]
### Requirement: C32 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记七条只读 query branch，每条 MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位，不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（横切 RI-S1～RI-S6；RA-S1～RA-S7）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 七条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口
- **AND** 七条 branch 精确为 `engineering-data.context-read`、`engineering-data.source-catalog`、`engineering-data.monitoring-catalog`、`engineering-data.read-result`、`knowledge-modeling.governance-read`、`knowledge-modeling.retrieval-result`、`projection.result-read`，能力位只取 `engineering-data.read`、`knowledge-modeling.read`、`knowledge-modeling.retrieve`、`projection.query`

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中
----- END REQ

----- REQ [350] C33 只读查询分支必须登记在闭合路由清单
----- HIT cap=["risk-identification.read","review-audit.read","能力位","能力枚举"] role=[]
### Requirement: C33 只读查询分支必须登记在闭合路由清单

系统 MUST 在既有闭合业务路由清单中以 `POST /api/v1/projects/:projectId/queries/<branch>` 形态登记五条只读 query branch：`risk-identification.run-list`、`risk-identification.run-read`、`risk-identification.record-catalog`、`risk-identification.record-read`、`review-audit.queue-read`。每条 branch MUST 映射到精确请求 Schema、结果 Schema、唯一 port 方法和既有能力位（`risk-identification.read`、`review-audit.read`），不得新增能力枚举值。运行时注册与 OpenAPI MUST 继续由同一活动路由元数据派生；对应端口未注入时该 branch MUST 不激活且不出现于 OpenAPI。（RI-S5～RI-S6）

#### Scenario: 路由目录、能力映射与 OpenAPI 一致

- **WHEN** 验证者检查活动路由清单、branch-capability 映射与生成的 OpenAPI
- **THEN** 五条 branch 的路径、请求/结果 Schema、能力位与激活状态三者一致，不存在清单外查询入口

#### Scenario: 端口未注入时 branch 不激活

- **WHEN** 某只读端口未注入 API 装配
- **THEN** 对应 branch 返回与未知路由相同的失败，且不出现在 OpenAPI 中
----- END REQ

----- REQ [410] C34 只读分支必须进入唯一 HTTP 路由目录
----- HIT cap=["risk-assessment.read","warning-response.read","能力枚举"] role=[]
### Requirement: C34 只读分支必须进入唯一 HTTP 路由目录

系统 MUST 登记 `POST /api/v1/projects/:projectId/queries/risk-assessment.read` 与 `POST /api/v1/projects/:projectId/queries/warning-response.read`，分别映射独立只读端口、strict 请求/结果与既有同名能力。运行路由与 OpenAPI MUST 从同一目录派生，未注入端口时不激活。客户端只提交既有查询传输信封及闭合 payload，工程/主体/授权由服务端组装；不增加能力枚举、错误码、通用执行入口或传输信封。（RA-S1～RA-S7）

处置子记录定位 MUST 作为原 `warning-response.read` 内的闭合只读操作公开；请求只接受已声明种类的精确对象与可选任务引用，版本缺省仅沿已有对象自身版本解析。HTTP 不自行反查跨域数据、不接收任意 kind／路径／SQL，不把来源权限或任务存在性错误变成独立成功。正式部署与浏览器宿主 MUST 注入同一所属读实现。

#### Scenario: 注入与未注入保持一致
- **WHEN** API 分别注入或未注入两个只读端口
- **THEN** 运行路由及 OpenAPI 同步出现或缺席，对应操作只调用声明端口

#### Scenario: 契约越界或无权
- **WHEN** 请求包含客户端授权/主体字段、未知操作、超界分页或跨工程引用
- **THEN** 返回既有 400 或不可枚举授权/不存在失败
- **AND** 不读取正文或调用写端口

#### Scenario: WR-H-S01 精确定位保持原查询边界
- **WHEN** 有效会话提交合法子记录定位，或当前来源权限已失效
- **THEN** 前者按原只读端口返回精确配对／已证明独立形态，后者沿原同形拒绝
- **AND** 不新增 HTTP 旁路、业务回执或客户端授权字段，技术故障不伪装为未关联
----- END REQ

----- REQ [430] C34 校准治理命令必须复用唯一命令路由目录
----- HIT cap=["warning-response.record"] role=[]
### Requirement: C34 校准治理命令必须复用唯一命令路由目录

系统 MUST 登记 `warning-response.calibration-review-outcome` 与 `warning-response.calibration-governance-draft` 两条命令分支，映射独立校准治理端口与既有 `warning-response.record` 能力。端口未注入时路由与 OpenAPI 不激活；客户端只提交既有命令信封和精确建议/决定载荷，服务端签发单分支授权，领域所属模块分别核对下游权限与真实决定。（RA-S7）

#### Scenario: 目录与单分支签发一致
- **WHEN** 两条命令经真实会话请求
- **THEN** 请求只调用对应校准用例，入口授权精确绑定本次命令和分支
- **AND** 不使用建议创建分支代签、不改变会话签发模型

#### Scenario: 两条治理分支分别校验成功结果
- **WHEN** 所属端口返回与本次治理分支不匹配的成功结果
- **THEN** HTTP 结果边界按该分支的闭合结果 Schema 安全失败
- **AND** 不以包含两类结果的宽联合放行错误分支结果
----- END REQ

----- REQ [444] C35 业务窄读必须进入唯一闭合路由目录
----- HIT cap=["projection.export","agent-task.read","review-audit.read"] role=[]
### Requirement: C35 业务窄读必须进入唯一闭合路由目录

系统 MUST 登记 `agent-task.read`、`review-audit.read`、`projection.report-read` 三条版本化查询分支，分别绑定任务窄读、复核活动窄读和报告窄读端口，复用既有 `agent-task.read`、`review-audit.read`、`projection.export` 能力。运行时和 OpenAPI MUST 同源，端口未注入时均不激活。请求使用既有 strict 查询信封，由服务端拥有主体、工程与授权；不得提供 SQL、patch、任意文件/工件/URL 或通用调用入口。

#### Scenario: 注入与路由文档同源
- **WHEN** API 注入或不注入某个 C35 只读端口
- **THEN** 对应路由和 OpenAPI 同时存在或缺席，成功只调用该公共端口，未知操作及多余字段早期拒绝

#### Scenario: 无权或不存在同形
- **WHEN** 无权调用方读取存在或不存在的任务、复核/审计主题或报告
- **THEN** 返回同形安全失败，不泄露引用或敏感参数
----- END REQ

----- REQ [524] 资料原件HTTP必须具有独立受权二进制通路
----- HIT cap=["engineering-data.read"] role=[]
### Requirement: 资料原件HTTP必须具有独立受权二进制通路

系统 MUST 提供精确sourceVersionRef的JSON元数据查询及同源GET原件路径，复用当前会话和engineering-data.read能力。成功二进制响应 MUST 在当前业务入口检查后按C04受控字节流发送，使用正确媒体/长度、安全文件名、no-store及nosniff，受版本化并发/暂存/字节/时间预算控制。不得以通用工件、路径、外链或Range绕过校验。

#### Scenario: 原件预览与保存

- **WHEN** 当前有权用户查询原件并请求inline或attachment
- **THEN** 返回同一登记版本的实际字节，下载名来自受权元数据并安全处理，不产生转换或业务写入

#### Scenario: 内容读取中断

- **WHEN** 读取开始前撤权、I/O失败、超限或客户端断连
- **THEN** 不提供伪成功正文，清理该请求暂存，保留正确错误与原预算
----- END REQ

----- REQ [538] HT-R1 工程入口能力呈现必须与会话及业务授权分离
----- HIT cap=["能力枚举"] role=[]
### Requirement: HT-R1 工程入口能力呈现必须与会话及业务授权分离

系统 MUST 通过同源、安全 Cookie 保护的独立只读入口提供 `platform/local-identity-project-authorization` 定义的当前工程能力呈现。请求只能指定工程，不接受 actor、角色、能力、授权上下文或来源集合；响应只含版本、工程、能力枚举与策略引用，不签发授权凭据。原会话自省形状、领域查询、SSE 与管理身份接口保持不变；目标能力呈现未注入时不得以空能力成功或静态角色镜像代替。浏览器只能把结果用于入口呈现，正式请求沿原分支当前授权。（RI-S14；RA-S1～RA-S7）

#### Scenario: HT-S01 Cookie 工程能力请求

- **WHEN** 当前有效工程成员通过合法工程路径读取自身入口能力
- **THEN** 响应按共享严格 Schema 校验，不含 token、授权上下文或来源权限，原会话自省仍为原形状

#### Scenario: HT-S02 伪造输入及不可用接缝

- **WHEN** 请求试图提供 actor／角色／能力字段、跨工程身份，或能力接缝不可用
- **THEN** 分别按原边界返回契约错误、授权拒绝或技术不可用，不执行领域查询、不返回假空集合
----- END REQ

----- REQ [571] WR-H-R1 任务关闭必须进入唯一正式命令目录
----- HIT cap=["warning-response.record"] role=[]
### Requirement: WR-H-R1 任务关闭必须进入唯一正式命令目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/commands/warning-response.close-task`，绑定公共 `close-task` 分支、既有 `warning-response.record` 能力、预警处置记录端口及 strict 请求／结果 Schema。运行时路由、Web 分支与 OpenAPI MUST 同源；端口未注入时不可伪装为可用。Cookie、同源、请求大小、当前工程／空间／来源授权、安全错误、命令身份及幂等语义沿既有边界。HTTP 只分派领域关闭，不自行改状态或创造解除事实。（RA-S7）

#### Scenario: WR-H-S02 正式关闭与安全重试
- **WHEN** 当前有权会话向关闭路由提交原命令信封和合法精确任务／原因，或响应丢失后原样重试
- **THEN** 所属领域用例返回同一新 closed 引用，运行时与 OpenAPI 描述一致
- **AND** 不重复关闭、不覆盖当前版本、不引入第二套幂等缓存

#### Scenario: WR-H-S03 伪造输入或缺失端口
- **WHEN** 请求附带 actor、授权、自由字段、客户端状态，或者记录端口未注入
- **THEN** 非法请求在领域调用前拒绝，未注入入口不激活且不出现在 OpenAPI
- **AND** 无权和不可见目标保持原同形拒绝，不泄露数据库或私有闭环正文
----- END REQ

----- REQ [585] SD-H1 搜索与待办必须正式接入唯一 HTTP 目录
----- HIT cap=["projection.query","review-todo.read"] role=[]
### Requirement: SD-H1 搜索与待办必须正式接入唯一 HTTP 目录

系统 MUST 在唯一闭合目录登记 `POST /api/v1/projects/:projectId/queries/projection.search` 和 `POST /api/v1/projects/:projectId/queries/review-todo.read`，分别绑定搜索与待办专用只读端口、公共 strict 请求／结果以及既有 `projection.query`、`review-todo.read` 能力。运行路由与 OpenAPI MUST 同源，端口未注入时不激活；正式部署、浏览器宿主与客户端须同版接通，缺实现不返回成功空数组。原查询信封、Cookie、同源、服务端主体／工程／授权、安全错误和请求资源边界保持；来源授权不能用入口能力代替。不得接收 actor、授权、SQL、开放字段袋、任意路径／工件／URL 或通过搜索执行写命令。（RI-S14；RI-S6；RA-S1～RA-S7）

#### Scenario: SD-H-S01 正式 Cookie 查询与 OpenAPI
- **WHEN** 当前会话通过两个已装配的合法入口读取搜索或待办
- **THEN** 服务端组装原查询信封并只分派所属只读端口，结果保持来源状态、精确版本及游标；运行时和 OpenAPI 一致

#### Scenario: SD-H-S02 非法输入和缺失端口
- **WHEN** 输入伪造主体／授权、跨工程、未知类型、超界分页、契约外字段，或所需端口未接通
- **THEN** 沿原错误边界拒绝或不激活，不调用写端口、不泄露未授权存在性、不以假空成功补齐；技术异常保留可识别的失败语义
----- END REQ

----- REQ [658] API-R06 事实复核决定后可调用原恢复命令
----- HIT cap=["agent-task.resume"] role=[]
### Requirement: API-R06 事实复核决定后可调用原恢复命令

事实复核续办 MUST 沿原 `agent-task.resume-task` 增加严格载荷 `{agentTaskRef,resumeReason:"user-confirmed",ruleFactReview:{expectedTaskVersion,reviewTaskRef}}`。当前主体、工程及授权仍由服务端固定，只有真实 C07 已决定及原 C08 精确等待匹配才在原事务排队，客户端不提交决定正文或恢复凭据；原 resumeEvidenceRef 与 ruleFactInput 分支保持。

#### Scenario: API-S15 续办只接收精确复核和任务版本

- **WHEN** 用户通过原恢复入口提交 ruleFactReview 分支
- **THEN** 服务端按真实决定与原等待返回同任务排队或已登记结果；未决定、无权、错引用及陈旧版本拒绝，原C07决定和父运行接纳状态不被该动作改写
----- END REQ


===== FILE openspec/specs/platform/local-identity-project-authorization/spec.md =====

----- REQ [86] 五个预设角色以闭合能力映射生效
----- HIT cap=["ModuleCapabilityV1"] role=["复核人","现场处置人员","业务查看者","工程风险管理员","五个预设角色","预设角色","叠加"]
### Requirement: 五个预设角色以闭合能力映射生效

系统 MUST 只提供系统管理员、工程风险管理员、复核人、现场处置人员和业务查看者五个预设角色；同一账号可以在不同工程拥有不同角色，并可在同一工程叠加多个工程角色。角色到 C02 `ModuleCapabilityV1` 的映射 MUST 具有不可变策略版本。系统管理员是系统级授予，不得仅因该角色获得任何工程业务能力、空间范围或资料正文权限。（F-PJ-01～03）

#### Scenario: 叠加工程角色取得能力并集
- **WHEN** 一个活跃工程成员在同一工程同时具有复核人和业务查看者角色
- **THEN** 服务端按冻结角色策略返回两个角色允许的业务能力并集
- **AND** 空间与资料权限仍分别收窄该能力集合

#### Scenario: 同一账号在不同工程权限不同
- **WHEN** 一个账号在工程 A 是工程风险管理员、在工程 B 是业务查看者
- **THEN** 对工程 A 和工程 B 的授权决定分别使用各自成员修订
- **AND** 工程 A 的写能力不能带入工程 B

#### Scenario: 系统管理员无业务特权
- **WHEN** 只有系统管理员授予、但不是目标工程成员的账号请求风险、资料、规则、复核、Agent 或投影业务能力
- **THEN** 系统返回不可重试的授权拒绝
- **AND** 不披露目标工程或资料是否存在

#### Scenario: 业务查看者不能写入或借 Agent 越权
- **WHEN** 业务查看者直接提交写命令或要求 Agent 代其提交写命令
- **THEN** 服务端在领域命令执行前拒绝
- **AND** 不创建业务事实、Agent 工具行动、领域事件或外部意图
----- END REQ

----- REQ [110] 工程成员和空间授权范围使用版本化边界
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 工程成员和空间授权范围使用版本化边界

系统 MUST 把工程作为业务授权顶层边界。系统管理员开通工程时 MUST 同时创建唯一根空间范围并指定至少一名工程风险管理员；开通动作不授予系统管理员本人业务访问。工程成员修订 MUST 固定角色集合和一个或多个空间范围，空间范围只属于一个工程并形成无环父子树；父范围授予覆盖其有效后代，子范围授予不得扩大到父范围或兄弟范围。移除成员和停用空间范围保留历史引用，新请求立即使用最新有效修订。（RA-S1；F-PJ-01～03）

#### Scenario: 开通工程建立最小访问边界
- **WHEN** 系统管理员以唯一工程身份和有效初始工程风险管理员开通工程
- **THEN** 系统原子建立工程访问壳、根空间范围和初始成员修订
- **AND** 系统管理员若未另行成为成员仍不能读取或修改工程业务

#### Scenario: 子范围授权不越界
- **WHEN** 成员只获授一个子空间范围并请求父范围、兄弟范围或另一工程的对象
- **THEN** 服务端拒绝该对象访问
- **AND** 返回信息不泄露越界对象的内容或存在性

#### Scenario: 拒绝非法空间层级
- **WHEN** 空间范围的父项属于另一工程、已停用、形成环或不存在
- **THEN** 系统在写入前返回结构化终止错误
- **AND** 原工程、空间和成员修订保持不变

#### Scenario: 移除成员即时阻断新请求
- **WHEN** 工程成员被移除后使用仍未超时的旧会话或旧授权上下文请求业务能力
- **THEN** 服务端重新读取当前成员修订并拒绝请求
- **AND** 旧业务记录继续引用原成员与授权版本
----- END REQ

----- REQ [332] AC-R1 聚合入口授权必须独立于来源对象
----- HIT cap=["review-todo.read"] role=["复核人","现场处置人员","业务查看者","预设角色"]
### Requirement: AC-R1 聚合入口授权必须独立于来源对象

系统 MUST 提供独立 `review-todo.read` 入口能力及闭合分支映射，沿新版本预设角色策略授予四个工程角色；仅系统管理员不新增该能力。入口授权不得隐式授予复核、预警、建议或 Agent 的读取／写入，不要求全部来源权交集，也不得为 reviewer 增授 Agent 能力。现有已交付读面的角色授予 MUST 按实际缺口修正：已有资料目录读取的 reviewer 与 business-viewer 可在原工程、空间、来源权限内读取原件，不扩大来源可见集合；不把原型全 denied 当作生产缺口。CH-2 不提供未实现聚合查询的成功响应或空结果；四来源聚合接口归 CH-9。（RI-S14；RA-S1～RA-S7）

#### Scenario: AC-S01 角色授予不扩大领域权限

- **WHEN** 复核人或现场处置人员取得待办入口权
- **THEN** 除明确补齐的原件读取分支外，原领域能力集合保持，复核人仍无 Agent 读取／启动权，现场处置人仍无经理的采纳／确认／配置写权；查看者仍无业务写权

#### Scenario: AC-S02 单工程角色与来源隔离

- **WHEN** 同账号在工程 A 有待办入口权而在工程 B 无该权，或有入口权但无某来源对象权
- **THEN** 两工程分别计算，入口权不使另一工程或无权来源可读、可枚举或可提交；多角色仍取既有能力并集

#### Scenario: AC-S03 未交付聚合不伪装可用

- **WHEN** CH-2 已登记入口能力但 CH-9 查询尚未交付
- **THEN** HTTP 不发布伪聚合操作，旧复核入口和真实命令保持；后续聚合必须重新执行来源授权

#### Scenario: AC-S07 新策略不使历史来源失效

- **WHEN** 新角色策略生效后有权用户读取引用旧策略快照的历史结果，或执行原允许的管理动作
- **THEN** 已登记历史快照和来源引用保持可解析，当前动作按当前权限检查；不改写旧授权、审计或业务行，也不因策略版本更新把合法历史误判为不存在

#### Scenario: AC-S08 原件读面保留来源限制

- **WHEN** 复核人或业务查看者从资料目录打开已有共享或指定可见资料的原件
- **THEN** 仅原工程、空间与来源授权交集内的精确版本可读；无来源权仍拒绝原件及下载，不借新分支绕过证据脱敏
----- END REQ

----- REQ [380] PJ-A-R1 工程访问维护必须复用原管理权限和版本
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: PJ-A-R1 工程访问维护必须复用原管理权限和版本

系统 MUST 为工程工作区提供当前工程的有界成员、空间及资料访问读取和原类型化修改入口，保持既有系统管理与工程风险管理员权限边界。账号可选项、成员/角色/范围及来源授权只向当前有权管理者披露，不将全局账号目录开放给普通工程成员；目录每页至多 50 项，当前版本及预期版本来自服务端返回。系统管理员开通工程仍沿原管理端口，无当前工程也可执行，不因开通取得业务读取权。空间授权树、成员角色和资料共享规则不因页面迁移改变，不增加角色、能力或隐式授权。（RI-S14）

#### Scenario: PJ-A-S01 管理与业务资格分离

- **WHEN** 仅系统管理员开通工程，或仅工程风险管理员维护自身工程的获准访问范围
- **THEN** 各自只通过原权限允许的动作及目录取得回执，不借另一身份或全局目录扩大权限；普通成员无管理读取时不披露成员或来源授权

#### Scenario: PJ-A-S02 同键重放并发及撤权

- **WHEN** 访问修改被重放、两个修改竞争同一预期版本，或操作者在确认后失去管理资格
- **THEN** 相同载荷返回原引用，并发最多一个胜出；当前无权拒绝后续操作，历史身份不删除，不自动覆盖获胜修订

#### Scenario: PJ-A-S03 审计失败不返回成功

- **WHEN** 成员、空间或资料访问事实和安全审计不能同事务完成
- **THEN** 原命令全部回滚，返回原安全错误并允许沿原身份重试，不产生无审计权限变更
----- END REQ

----- REQ [399] SD-AC1 搜索入口分支必须保持原角色和历史来源
----- HIT cap=[] role=["复核人","现场处置人员","业务查看者","工程风险管理员"]
### Requirement: SD-AC1 搜索入口分支必须保持原角色和历史来源

系统 MUST 将新搜索入口分支映射到既有投影读能力，并只作为新版本角色策略的工程入口授予工程风险管理员、复核人、现场处置人员和业务查看者；仅系统管理员不获得工程搜索资格。搜索不能授予任一来源、资料、Agent 或领域写权，当前角色与对象范围仍独立裁剪。既有策略身份和历史授权快照 MUST 保持可解析，只用于恢复登记范围，不能作为当前放行凭据；新增无关权限不得使合法历史对象失效，不修改旧行或既有会话元数据。

#### Scenario: SD-AC-S01 搜索资格不扩大领域权
- **WHEN** 四个工程角色取得搜索入口，而现场处置人员无资料目录或复核人无 Agent 权
- **THEN** 仍只返回其原有来源可见对象，无权来源无计数／存在性披露；系统管理员无工程成员资格时不能搜索

#### Scenario: SD-AC-S02 历史策略及当前撤权
- **WHEN** 新策略启用后读取旧策略登记对象、获得无关授权，或失去实际目标范围
- **THEN** 旧精确对象仍可按当前实际来源权限读取，真实撤权立即拒绝；不改写历史策略／审计或要求完整授权摘要相等
----- END REQ

----- REQ [419] MA-R01 公共资料与工程业务独立授权
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: MA-R01 公共资料与工程业务独立授权
系统 MUST 提供可授予业务人员的公共资料维护权限，安装管理员默认具备。已发布且标记库内共享的公共资料对有效登录账号默认可读，不额外授予读取资格、不要求工程；指定范围资料仍检查当前指定范围，工程私有资料仍检查工程及来源权限。公共发布、工程采用及共享分别判权；公共维护不授予工程私有访问。工程风险管理员保留本工程完整职责，不强制双人审批。

#### Scenario: MA-S01 公共维护者不是工程成员
- **WHEN** 公共维护者发布规范并尝试读取私有原件
- **THEN** 无工程选择可执行公共动作，私有读取拒绝；工程管理员可独立确认本工程规则

#### Scenario: MA-S02 普通账号默认读取库内共享资料
- **WHEN** 有效登录账号没有公共维护授予也没有工程成员身份，读取已发布的库内共享资料
- **THEN** 可读取该资料；不能维护公共库，也不能因此读取指定范围外或工程私有资料

#### Scenario: MA-S03 维护授予不绕过指定范围
- **WHEN** 公共维护者不在已发布资料的指定可见账号范围内
- **THEN** 读取或针对该资料的维护动作仍拒绝，不以库级维护资格扩大资料授权

#### Scenario: MA-S04 内部复验保持权限上界
- **WHEN** 使用已登记公共资料决定继续读取，或尝试向该决定添加工程写能力
- **THEN** 继续动作按当前资格和原资料集合检查，复验不追加授权快照；伪造扩权拒绝
----- END REQ


===== FILE openspec/specs/platform/offline-private-deployment-and-operations/spec.md =====

----- REQ [308] 评估功能终态使用所属正式运行详情
----- HIT cap=["risk-assessment.read"] role=[]
### Requirement: 评估功能终态使用所属正式运行详情

功能观察器 MUST 支持既有risk-assessment.read的run-read DTO，仅在原runRef与同次启动回执精确一致时读取顶层status，stateVersion作为独立状态版本。完成证明 MUST 包含resultRefs中的assessment-run-result或risk-flow-run-result；辅助阶段、审核和审计引用不得替代正式结果。错运行、错版本、未支持DTO、等待或缺正式结果不得PASS。

#### Scenario: 状态推进后观察同次评估

- **WHEN** 同次启动的评估完成，C34详情保留原runRef并返回独立stateVersion及正式run-result
- **THEN** 观察器以原精确runRef确认终态及正式结果，不用当前状态版本替换启动身份

#### Scenario: 辅助引用不能证明完成

- **WHEN** 详情不属于同次精确运行，或resultRefs只有阶段/复核/审计引用
- **THEN** 观察不通过，不借其它运行或辅助结果判PASS
----- END REQ

----- REQ [331] 受控预置登记监测前置配置
----- HIT cap=["engineering-data.write"] role=[]
### Requirement: 受控预置登记监测前置配置

provision MUST 支持以既有strict命令登记监测序列修订与可用性策略，复用当前人类会话及engineering-data.write权限、C03事务/幂等和审计。步骤 MUST 仅接受领域payload，宿主注入命令/主体/工程/授权；报告 MUST 返回精确序列或策略版本引用供后续步骤绑定。领域拒绝、错形或权限失败 MUST 停止，不直写表或猜测策略默认值。

#### Scenario: 从正式上下文初始化合成监测

- **WHEN** 有权操作者通过受控步骤提交绑定当前工程与空间修订的序列配置及显式策略版本
- **THEN** 通过既有监测registry正式登记并保存精确引用，后续批次与快照可引用该版本，恢复报告不重复已完成写入

#### Scenario: 监测前置步骤拒绝

- **WHEN** 配置覆盖宿主字段、strict命令无效或领域登记返回失败
- **THEN** 保留失败并停止，不执行后续批次或快照步骤
----- END REQ

----- REQ [520] 首次工程维护不依赖推理运行配置
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 首次工程维护不依赖推理运行配置

无工程运行绑定的安装 API MUST 提供现有基础工程业务修订、空间业务修订与有界历史读取。系统管理员开通工程后，初始工程风险管理员 MUST 能按原授权维护自身工程，无需先提供模型、检索数据集或 Agent 策略。基础维护 MUST 保留原版本、幂等、事务和审计，不授予系统管理员工程业务权限。

#### Scenario: IF-S01 无模型完成首个工程修订

- **WHEN** 空绑定实例只完成正式初始化，管理员经 UI 建立负责人并开通工程
- **THEN** 负责人首次改密后可登记工程及获准空间业务修订，并读回精确版本和当前值
- **AND** 未创建推理结果或调用模型，不后台预置工程资料

#### Scenario: IF-S02 基础维护拒绝无权与陈旧修改

- **WHEN** 仅系统管理员、非成员或范围外成员尝试工程维护，或提交陈旧版本
- **THEN** 原授权或版本校验拒绝，已有工程、历史版本与审计保持
----- END REQ


===== FILE openspec/specs/platform/review-and-audit-runtime/spec.md =====

----- REQ [9] 系统必须以冻结复核契约创建显式人工复核任务
----- HIT cap=["review-audit.request-review"] role=[]
### Requirement: 系统必须以冻结复核契约创建显式人工复核任务

系统 MUST 通过 C02 `ReviewAuditPortV1.requestReview` 创建复核任务，并保存复核类型、不可变目标版本、验证快照、证据快照、等待运行、复核策略、工程、发起主体、授权上下文和三类时间的引用。系统 MUST 只保存跨模块引用，不得复制上游候选、规则、证据或模型正文。

#### Scenario: 创建等待人工复核的任务

- **WHEN** 已获 `review-audit.request-review` 授权的工程风险负责人提交结构有效的复核请求
- **THEN** 系统创建状态为 `pending` 的 `ReviewTaskRefV1`
- **AND** 任务完整关联目标及版本、验证/证据快照、等待运行和复核策略
- **AND** 业务事实、C03 审计、命令回执和 `review.review-requested.v1` 在同一事务提交

#### Scenario: 同一请求重放

- **WHEN** 调用者以相同工程、命令类型、幂等键和相同载荷重放请求
- **THEN** 系统返回原 `ReviewTaskRefV1`
- **AND** 不重复创建任务、审计记录或 Outbox 事件

#### Scenario: 同一幂等键载荷变化

- **WHEN** 调用者复用已完成请求的幂等键但改变任一受保护载荷
- **THEN** 系统返回 `IDEMPOTENCY_CONFLICT`
- **AND** 不创建或修改复核事实
----- END REQ

----- REQ [95] 系统必须在每次操作前验证工程授权边界
----- HIT cap=["review-audit.request-review","review-audit.decide-review","review-audit.trace"] role=[]
### Requirement: 系统必须在每次操作前验证工程授权边界

系统 MUST 在查询资源存在性或写入业务事实之前，通过 C06 `LocalIdentityAccessV1.verify` 校验调用者、工程、精确分支和授权上下文当前有效性。C07 核心和适配器 MUST NOT 直接读取 C06 身份、会话、成员、角色或策略内部表。

#### Scenario: reviewer 提交决定并查询追溯

- **WHEN** reviewer 持有当前工程且分别绑定 `review-audit.decide-review` 或 `review-audit.trace` 的有效授权上下文
- **THEN** 系统允许其执行对应分支
- **AND** 不因一个分支获准而放宽另一个分支

#### Scenario: reviewer 尝试发起复核

- **WHEN** reviewer 尝试使用 `review-audit.request-review`
- **THEN** 系统按 C06 能力矩阵拒绝
- **AND** 不创建任务、命令回执或复核事件

#### Scenario: 授权无效且目标存在

- **WHEN** 授权上下文已过期、被撤销、工程不匹配、分支不匹配或角色无权
- **THEN** 系统返回与目标不存在不可区分的安全拒绝类别
- **AND** 在授权前不读取或泄露目标、任务或决定存在性
- **AND** C06 安全审计记录结构化拒绝
----- END REQ

----- REQ [241] 批准证明查询必须遵守工程授权与只读边界
----- HIT cap=["review-audit.read"] role=[]
### Requirement: 批准证明查询必须遵守工程授权与只读边界

批准证明查询 MUST 使用映射到 `review-audit.read` 的专用复核审计查询分支，并在读取任务、决定或目标存在性之前通过 C06 校验调用者、工程和版本化授权上下文。查询 MUST 先以工程和精确决定引用约束 C07 自有事实；其它工程中存在的同名引用与完全不存在 MUST 对调用方不可区分。查询 MUST NOT 创建或修改复核任务、决定、拒绝审计、业务审计、命令回执或 Outbox 事件；授权拒绝仍由 C06 安全审计负责。

#### Scenario: 获授权下游读取批准证明

- **WHEN** 调用方持有当前工程和专用批准证明查询分支的有效 C06 授权上下文
- **THEN** C07 可以只读验证决定与修订关系并返回闭合证明结果
- **AND** 查询不产生 C07 业务写入或领域事件

#### Scenario: 无权查询不读取决定事实

- **WHEN** 授权上下文过期、被撤销、能力不足、分支不匹配或工程不匹配
- **THEN** 系统在读取任何复核任务或决定前返回 `AUTHORIZATION_DENIED`
- **AND** 响应不泄露决定、任务或修订是否存在

#### Scenario: 跨工程决定不可枚举

- **WHEN** 获授权调用方在当前工程查询只存在于其它工程的精确决定引用
- **THEN** 系统返回与当前工程内决定不存在相同的 `decision-not-found` 结果
- **AND** 查询不通过无工程约束的回退读取辨认该决定的真实归属

#### Scenario: 批准证明查询保持现有复核语义

- **WHEN** 调用方读取批准证明
- **THEN** `requestReview`、`decideReview`、`trace`、复核状态、五类决定和既有事件的行为保持不变
- **AND** 查询不能发布、停用、回滚或修改任何知识治理事实
----- END REQ

----- REQ [298] 校准批准证明查询必须遵守既有只读授权
----- HIT cap=["review-audit.read"] role=[]
### Requirement: 校准批准证明查询必须遵守既有只读授权

校准批准证明查询 MUST 复用映射到 `review-audit.read` 的专用复核审计查询分支，并在读取任务、决定或目标存在性之前通过 C06 校验调用者、工程和版本化授权上下文。查询 MUST 先以工程和精确决定引用约束 C07 自有事实；其它工程中存在的同名引用与完全不存在 MUST 对调用方不可区分。查询 MUST NOT 创建或修改复核任务、决定、拒绝审计、业务审计、命令回执或 Outbox 事件，且不得改变既有知识修订批准证明和复核命令签名。

#### Scenario: 获授权下游读取校准批准证明
- **WHEN** 调用方持有当前工程和专用证明查询分支的有效 C06 授权上下文
- **THEN** C07 可以只读验证决定与建议关系并返回闭合证明结果
- **AND** 查询不产生 C07 业务写入、领域事件或配置草案

#### Scenario: 无权查询不读取决定事实
- **WHEN** 授权上下文过期、被撤销、能力不足、分支不匹配或工程不匹配
- **THEN** 系统在读取任何复核任务或决定前返回 `AUTHORIZATION_DENIED`
- **AND** 响应不泄露决定、任务或建议是否存在

#### Scenario: 跨工程决定不可枚举
- **WHEN** 获授权调用方在当前工程查询只存在于其它工程的精确决定引用
- **THEN** 系统返回与当前工程内决定不存在相同的 `decision-not-found` 结果
- **AND** 查询不通过无工程约束的回退读取辨认该决定的真实归属
----- END REQ

----- REQ [317] C35 复核详情与活动读取必须有界且不复制上游正文
----- HIT cap=[] role=["复核人"]
### Requirement: C35 复核详情与活动读取必须有界且不复制上游正文

系统 MUST 提供精确任务详情和按工程、可选主题、类型/结果及固定记录时点分页的活动读取。详情保留原任务/目标/快照/策略/等待运行/决定引用与状态，活动组合 C03 业务、C06 安全和 C07 拒绝事实并使用类型化安全参数。读取 MUST 在定位对象前复验当前授权，来源资格不能证明时失败关闭；不得复制候选、规则、证据正文或扩大现有五类决定与事务语义。

#### Scenario: 任务详情足以提交精确决定
- **WHEN** 获权复核人读取 pending 任务
- **THEN** 返回原完整任务引用及状态、决定所需引用和当前动作可用性，不以队列索引或 latest 重建目标

#### Scenario: 业务安全和拒绝活动续页
- **WHEN** 同一时间边界内活动超过单页上限
- **THEN** 游标沿固定排序且绑定筛选、工程、主体及授权，后续新增活动不污染本次历史分页

#### Scenario: 脱敏与独立失败
- **WHEN** 某活动参数不可安全披露、来源资格不足或调用方已失去权限
- **THEN** 不返回任意 payload/错误正文，不用只包含审计引用的 trace 结果冒充活动明细
----- END REQ


===== FILE openspec/specs/platform/unified-bounded-agent-runtime/spec.md =====

----- REQ [309] C35 Agent 任务只读投影必须有界并保留冻结契约
----- HIT cap=["agent-task.read"] role=[]
### Requirement: C35 Agent 任务只读投影必须有界并保留冻结契约

系统 MUST 提供工程内有界任务目录与精确详情，复验当前 `agent-task.read` 权限并限制到原任务的获准空间/来源范围。详情 MUST 只返回任务、发起者、父运行、冻结输入/策略引用、公共状态、真实预算台账及上限、安全动作、候选/增量/校验引用与逐项决定、结果和当前提案摘要。系统 MUST NOT 暴露完整授权信封、Worker 租约、数据库行、任意工件正文、模型响应或思维链；不改变现有私有完成结果读与终态失败证据读语义。

#### Scenario: 当前任务有界读取
- **WHEN** 获权用户按类型/状态翻页或读取一个精确任务
- **THEN** 返回当前工程内实际可披露的任务及原冻结策略，动作/候选使用独立分页，不因页切换重置预算

#### Scenario: 无权或引用错配
- **WHEN** 查询跨工程、越界来源、伪造游标、错任务版本或已撤权
- **THEN** 在披露对象前安全失败，不返回名称、计数、提案或正文
----- END REQ


===== FILE openspec/specs/platform/web-shell-interaction-primitives/spec.md =====

----- REQ [8] Web shell 必须按承载就绪启用分组导航
----- HIT cap=["agent-task.read"] role=[]
### Requirement: Web shell 必须按承载就绪启用分组导航

系统 MUST 以分组导航组织一级业务入口：简洁视图按固定顺序呈现工作台、工程准备、单元与工序、风险识别、风险评估、处置与反馈、资料库、助手对话八个条目位；完整视图在同一顺序之后追加机理与规则治理、成员与授权、审计与追溯三个条目位。条目位 MUST 仅在其规范承载已交付时渲染；未交付承载 MUST NOT 注册路径或渲染入口。入口资格沿既有呈现：被判定无权的条目渲染为不可进入的禁用条目并说明所需能力，资格未知时保持可进入，真正的无权由业务读面在服务端判定。助手对话沿 `agent-task.read` 独立判断资格，系统管理仍为辅助入口。导航 MUST NOT 引入权限交集；既有永久旧地址解析 MUST 全部保留。

#### Scenario: SH-S01 公共接缝先行保全已有入口

- **WHEN** 分组导航已启用而部分条目位的规范承载尚未交付
- **THEN** 已交付条目、全部既有业务承载、复核队列、历史矩阵及处置子记录入口继续可达，不发生指向未交付承载的重定向
- **AND** 未交付条目位不渲染入口，其路径不注册，不生成样例事实或假操作

#### Scenario: SH-S02 最终组合不得早于目标就绪

- **WHEN** 后续 change 请求启用某个条目位
- **THEN** 只有该规范承载、来源授权、精确历史链接及原命令已完成验收时才渲染该条目并注册其路径；不保留重复旧页面实现
- **AND** 未登记路径保持统一未找到，不泄露对象存在性

#### Scenario: 七项导航与路由一一对应

- **WHEN** 公共接缝已经交付且分组导航已启用
- **THEN** 每个已渲染导航条目一一指向其规范承载根路由，条目位的顺序与分组按本要求固定
- **AND** 助手对话按 `agent-task.read` 独立判断入口资格，系统管理仍不占一级业务导航

#### Scenario: SH9-S01 六导航及辅助入口真实可达

- **WHEN** 所有目标承载已具备运行证据并执行分组导航发布
- **THEN** 已交付条目位的根入口均指向已交付承载，搜索与命令面板、待办、助手和当前管理员系统菜单可用；复核移位不丢失历史详情或原命令

#### Scenario: SH9-S02 单域授权不被导航交集阻断

- **WHEN** 用户有某子域或待办读权但没有混合根其它来源权
- **THEN** 能到达获准来源及精确深链，不借导航授予其它域权，也不以一个受限来源封锁整页

#### Scenario: 未交付根页面不伪装业务能力

- **WHEN** 合法路由没有已接通的 feature contribution
- **THEN** 显示安全不可用态，不生成任务、计数、示例事实或假操作，也不将该目标计作组合已交付

#### Scenario: 未登记路径安全失败

- **WHEN** 用户打开白名单外路径或未知旧模板
- **THEN** 显示不披露目标存在性的统一未找到，保留合法导航，不猜近似路径、动态加载任意模块或调用通用入口

#### Scenario: 分组导航条目与已交付承载一致

- **WHEN** 用户在任一视图打开导航
- **THEN** 简洁视图按八个条目位的固定顺序呈现其中承载已交付的条目，完整视图在同一顺序之后追加三个治理条目位中承载已交付的条目
- **AND** 每个条目指向其规范承载根地址，被判定无权的条目以禁用形态保留并说明所需能力，当前路由以文字和程序状态同时标识

#### Scenario: 未交付承载不渲染入口

- **WHEN** 某条目位的规范承载尚未交付
- **THEN** 导航不渲染该条目，其路径不注册，直接打开该地址得到统一未找到
- **AND** 不显示禁用态、占位态、示例计数或任何预告性说明

#### Scenario: 助手对话与系统管理的入口资格

- **WHEN** 用户有助手读权但无系统管理资格，或反之
- **THEN** 助手对话条目按 `agent-task.read` 独立判定资格，系统管理仍只作为辅助入口按服务端身份呈现
- **AND** 两者都不因对方资格缺失而被隐藏或被授予权限，被判定无权的一方按既有禁用形态呈现

#### Scenario: 会话门禁与根地址语义不变

- **WHEN** 用户访问 `/login`、`/change-password` 或 `/`
- **THEN** 会话门禁路径与 `/` 到 `/overview` 的解析保持原语义，不因分组导航改变
- **AND** 匿名、受限会话的恢复与改密路径及未知路径的统一未找到行为不变

#### Scenario: 既有旧地址继续解析

- **WHEN** 用户打开任一已登记的永久旧地址或已知别名，并携带精确版本与工程选择器
- **THEN** 解析到当前规范承载并保留查询串与各对象独立精确版本
- **AND** 分组导航启用不删除任何既有别名登记，也不扩大旧模板集合
----- END REQ

----- REQ [151] 右侧停靠区必须按独立权限组合所属贡献
----- HIT cap=["agent-task.read","review-todo.read"] role=[]
### Requirement: 右侧停靠区必须按独立权限组合所属贡献

Web shell MUST 提供可收起的待办／助手工作双页签停靠区，分别沿 `review-todo.read` 和 `agent-task.read` 独立判断入口权；一方拒绝不隐藏另一方，两者均拒绝才收起。技术不可用须保留获权位置及安全原因，不解释为零事项。停靠只保存开合与活动位置，不缓存业务正文或建立第二套 Agent 会话；聚合入口不替代来源授权。原上下文、证据、版本审计和关联对象 MUST 移至所属页面的可访问贡献，不因移除旧上下文页签丢失；证据定位与脱敏两态不变，任何时候不得经停靠绕取原文。

#### Scenario: SH-S04 两类入口权相互独立
- **WHEN** 当前用户仅有待办或仅有助手入口权
- **THEN** 对应获权页签可用，另一受限页签不渲染；能力读取故障保持可重试故障，不假造空能力

#### Scenario: 跨页面保持停靠状态
- **WHEN** 用户打开停靠页签并切换同工程合法业务页
- **THEN** 继续同一页签及所属共享精确选择，页面上下文按新位置重读；切工程或注销清空旧正文与待处理请求

#### Scenario: 无资料正文权限的证据脱敏
- **WHEN** 用户只能查看证据定位而不能读取来源正文
- **THEN** 所属证据入口只显示获准名称、章节、资料段及固定脱敏说明，不展示原文、监测正文、相邻片段或误报加载失败

#### Scenario: 未接入 Agent 功能
- **WHEN** 用户无助手读权或获权贡献技术不可用
- **THEN** 分别隐藏受限位置或显示不可用原因；不提供假对话、任务启动／写命令，不调用模型或维护伪会话

#### Scenario: Agent 只展示获准的可审计内容
- **WHEN** 助手贡献已接通真实任务
- **THEN** 仅呈现冻结上下文、策略／版本、工具、预算、类型化增量、校验、证据及领域结果；原模型响应、思维链及第二套结果字段不披露
----- END REQ

----- REQ [175] 写命令必须经过统一确认原语
----- HIT cap=["agent-task.confirm"] role=[]
### Requirement: 写命令必须经过统一确认原语

任何会产生业务事实或外部副作用的 UI 操作 MUST 复用唯一确认控制器和对话框，在提交前显示作用域（工程或真实管理上下文）、目标、精确输入版本、预计事实、外部副作用及所需权限。高影响命令 MUST 额外显式确认；取消、Escape、关闭、路由离开、工程或认证上下文变化不得提交旧确认。控制器 MUST 冻结完整请求信封及载荷，提交中阻止重复提交；可重试失败只重发同一身份和载荷，编辑输入须重新确认并取得新身份。交互 Agent 只绑定 C08 提案并经 `agent-task.confirm-command`；普通命令和系统管理继续使用原所属端口和回执。确认层不得生成业务幂等规则、伪造工程或维护第二套领域状态。（RI-S6／RI-S14；RA-S1～RA-S7）

#### Scenario: 普通命令确认后提交一次

- **WHEN** 有权用户检查确认摘要并确认普通命令
- **THEN** 原语调用 owning feature 提供的单一提交处理器并在进行中阻止重复点击
- **AND** 网络重试继续使用调用方提供的原命令标识、幂等键、工程和精确版本

#### Scenario: 高影响命令要求显式二次确认

- **WHEN** 发布、回滚、作废或批量复核等高影响命令进入确认
- **THEN** 默认焦点位于取消操作，完成额外确认前提交按钮保持禁用
- **AND** Escape、取消、路由离开或关闭对话框均不产生业务事实

#### Scenario: 无权限确认卡不可提交

- **WHEN** 确认摘要可见但当前权限态不允许命令
- **THEN** 确认按钮置灰并以可访问方式说明所需权限
- **AND** 不能通过 Enter、快捷键或 Agent 面板绕过服务端常规权限校验

#### Scenario: 陈旧版本确认失败

- **WHEN** 用户确认期间目标精确版本已被替代
- **THEN** C09 的陈旧版本错误按结构化异常呈现并要求刷新摘要
- **AND** shell 不自动改写目标版本、不复用确认结果提交新版本

#### Scenario: 无工程的系统管理确认

- **WHEN** 当前真实系统管理员在未选择工程时确认既有账号或工程管理命令
- **THEN** 原语以真实管理上下文呈现作用域并提交原冻结请求，复用既有管理回执；不伪造工程、不获得资料权限，注销或管理上下文变化令确认失效

#### Scenario: SH-S05 编辑或上下文变化使旧确认失效

- **WHEN** 弹窗打开或提交失败后用户改变输入、工程、路由或认证上下文
- **THEN** 旧确认不能再次发请求；已送达的事实不被伪装取消，迟到结果不能覆盖新页面
- **AND** 新载荷须重新检查、生成命令身份并再次确认
----- END REQ


===== FILE openspec/specs/platform/workflow-package-governance/spec.md =====

----- REQ [24] 管理员发布全局工作流版本
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 管理员发布全局工作流版本

系统 MUST 通过当前有效的系统管理员资格限制全部工作流管理读写。管理员可查看流程、默认值、当前版本及历史，可确认发布提示词与包已声明的参数，也可恢复默认。发布和恢复 MUST 写入不可变版本并原子更新生效版本和审计。

#### Scenario: 并发或重复的管理请求

- **WHEN** 两个管理员基于同一生效版本更新，或同一命令重试
- **THEN** 同一基线只接受一次并发更新，重试返回原回执，异内容重用幂等键被拒绝

#### Scenario: 非系统管理员访问管理深链或接口

- **WHEN** 普通成员、工程风险管理员或已撤权账号访问管理内容
- **THEN** 服务端拒绝返回目录、正文、历史或更改结果
----- END REQ


===== FILE openspec/specs/quality/evaluation-and-browser-acceptance/spec.md =====

----- REQ [89] C36 页面查询投影必须有界且只追加
----- HIT cap=["projection.query"] role=[]
### Requirement: C36 页面查询投影必须有界且只追加

系统 MUST 由 C36 自有投影在既有 `projection.query` 上仅增加 `quality-evaluation` 查询类型：输入为按项目修订、页大小不超过 50 的列表选择器，或精确 C04 报告引用选择器；输出保留 `queryResultRef`，可附加 `qualitySummaries` 与 `nextCursor`，每项摘要字段闭合为场景声明的字段集合，不得含领域正文或任意筛选字段，原查询类型的语义与形状不变。投影只能消费所属模块公开接口及正式事实引用，正文仍由拥有方保存；服务端 MUST 使用当前会话签发的最小工程授权，并在返回前复验工程、空间和资料可见性，无权、跨工程或不存在目标统一拒绝且不可枚举，正文无权时只返回获准定位摘要。相同事件/报告重放不得重复追加，更新报告必须产生新版本而不覆盖历史。（RI-S6；RA-S5～RA-S7）

#### Scenario: 获授权页面读取精确质量报告

- **WHEN** 用户在当前工程查询已正式成立的精确质量报告
- **THEN** 返回有界摘要与 C04 精确证据引用，页面刷新和跨页面返回后按服务端当前投影重建
- **AND** 每项摘要字段闭合为 `schemaVersion`、`projectId`、`reportArtifactRef`、`datasetArtifactRef`、`sampleKind`、`label`、`metrics`（指标码、分子、分母、值/不可计算原因）、`evidenceRefs` 和 `createdAt`

#### Scenario: 工程切换或撤权

- **WHEN** 页面切换工程、授权被撤销或请求指向其它工程报告
- **THEN** 旧内容立即清除，服务端拒绝越权查询且不披露目标是否存在、数量或正文

#### Scenario: 不可枚举拒绝与旧类型兼容

- **WHEN** 调用方分别查询无权报告、跨工程报告、不存在报告，或使用既有其它查询类型
- **THEN** 前三者得到相同安全拒绝且不能由响应区分目标存在性，既有类型仍按原请求和结果形状处理

#### Scenario: 追加与重放

- **WHEN** 同一正式报告通知被重复消费，或新的报告版本成立
- **THEN** 重复通知只返回原索引；新版本追加独立索引，历史报告仍指向原证据

#### Scenario: 来源版本与资料 grant 精确映射

- **WHEN** 获授权用户读取已索引报告，服务端针对候选摘要的精确 `sourceVersionRefs` 逐项取得 C06 当前签发上下文，并能证明该来源版本对应的 grant 与当前上下文同形
- **THEN** 仅返回这些来源版本对应的有界 `evidenceRefs`；列表与精确查询均保持原分页、结果形状和工程/空间授权，重复读取不追加业务事实

#### Scenario: 来源映射缺失或授权变化

- **WHEN** 某来源版本未获授权、grant 不匹配、签发失败、撤权或并发追加使待返回摘要与预授权集合不一致
- **THEN** 不披露该引用；工程/空间拒权与目标不存在保持同形，不能用其他来源版本的 grant 或过期上下文代替
----- END REQ


===== FILE openspec/specs/web/agent-audit-and-operations-ui/spec.md =====

----- REQ [108] 统一复核详情必须保持五类决定的原语义
----- HIT cap=[] role=["复核人"]
### Requirement: 统一复核详情必须保持五类决定的原语义

系统 MUST 在 `/review-audit/tasks/:taskId?version=:reviewTaskVersion` 使用同一全屏详情承载，页内打开为覆盖层，刷新／直达为同视图全屏；身份版本不得当作业务目标版本。详情 MUST 直接窄读精确任务，不依赖队列，保留目标、验证／证据快照、等待运行、策略、状态和历史决定。操作按原五类决定联合及详情当前动作提供，识别六分支和上游生成的精确修正候选不丢；不编辑正式风险或模型置信度。知识批准不直接发布，处置不绕过三项约束；校准展示逐项确定性校验，但人工只对整个建议批准生成草案、拒绝或退回，无部分接受。批量沿原多个独立命令。失败保留 URL、视图及安全原因，返回／取消与背景清理沿 shell 契约。（RI-S6；RA-S6～RA-S7）

#### Scenario: 五类任务按类型决定
- **WHEN** 复核人打开识别、知识、规则冲突、处置或校准任务
- **THEN** 只呈现该类型允许的决定及必需精确引用，不压平批准语义，逐项校验不成为校准部分批准

#### Scenario: 修正并通过使用候选
- **WHEN** 复核人选择获准的识别修正候选并确认
- **THEN** 命令携上游精确候选，正式记录由原用例验收；原模型置信度与旧版本仍可追溯

#### Scenario: 陈旧任务与部分批量失败
- **WHEN** 任务已决定／被替代，或批量某项版本冲突
- **THEN** 不覆盖历史决定，各项独立结果保留，失败项原样重试不重复成功项

#### Scenario: SD-A-S01 精确复核全屏七态与校准整体决定
- **WHEN** 队列外历史 URL 被刷新、读取发生故障，或用户查看校准校验和合法整体决定
- **THEN** 同一精确任务可重建、失败不关闭且可合法重试；校准原三类整体决定不因页面迁移增加部分接受或直接改配置
----- END REQ

----- REQ [202] C35 验收必须覆盖真实接缝和可访问性
----- HIT cap=[] role=["叠加"]
### Requirement: C35 验收必须覆盖真实接缝和可访问性

系统 MUST 在真实 Chromium、`apps/web` 生产构建、PostgreSQL、正式迁移与真实 Cookie 会话上验收上述页面、类型化操作、审计、JSON 下载、撤权和工程切换竞态。合成资料与模型结构化候选 MUST 标明待甲方复核，不把随机模型回答作为期望。键盘可完成停靠切换与确认、取消恢复焦点；关键环境不可用 MUST 非零失败。

#### Scenario: 真实浏览器完成 C35 链路
- **WHEN** 固定环境中登记了合法任务、五类复核、历史活动、报告输入及管理员
- **THEN** 可从登录贯通任务详情/确认、复核、审计、报告工件下载与六项管理动作，证据对应实际入库结果

#### Scenario: 慢读和环境缺失
- **WHEN** 任务查询慢于刷新间隔、页面隐藏/卸载，或数据库/浏览器不可用
- **THEN** 慢读不叠加请求，隐藏/卸载清理刷新；环境缺失不以 skip 或 Mock 计作通过
----- END REQ


===== FILE openspec/specs/web/engineering-and-knowledge-ui/spec.md =====

----- REQ [319] PJ-R2 工程开通及成员资料访问必须沿当前授权
----- HIT cap=[] role=["预设角色"]
### Requirement: PJ-R2 工程开通及成员资料访问必须沿当前授权

工程开通 MUST 与既有系统管理使用同一表单及六项管理命令，不新增系统管理员业务特权。成员、空间及资料访问维护 MUST 使用原预设角色、当前授权范围和精确预期版本；选择器只列可管理的真实对象，不要求用户手输既有账号、空间、资料或版本标识，不将全局账号目录开放给普通工程成员。资料访问仅有工程内共享/指定可见；移除成员或收窄资料授权在下一读取生效，历史身份不删除。无管理权但有工程数据读权时，资料和监测仍可独立使用。（RI-S14）

#### Scenario: PJ-S07 无工程开通与业务身份分离

- **WHEN** 当前有效系统管理员尚无工程成员身份
- **THEN** 可从工程开通入口使用既有开通表单并取得管理回执，不能因此读取工程上下文、资料或监测；普通用户不会因能力列表为空而看到可执行开通动作

#### Scenario: PJ-S08 成员及来源权限立即生效

- **WHEN** 当前有权管理者确认成员、空间或某资料版本的访问修订
- **THEN** 使用当前精确版本提交原领域命令，新请求立即按新范围决定；同键重放不重复修订，冲突不覆盖，旧操作者与审计保留

#### Scenario: PJ-S09 工程读权不依赖其它域

- **WHEN** 用户拥有工程资料/监测读权但无知识治理、Agent 或访问管理权
- **THEN** 可查看其获准资料原件、监测与接入领域事实，不请求无权 Agent 正文或全局账号目录，管理区域不披露无权成员/来源
----- END REQ

----- REQ [414] 工程维护页面应区分缺项和读取故障
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 工程维护页面应区分缺项和读取故障

工程负责人首次进入无业务修订的工程 MUST 能从可发现入口填写原完整工程与空间字段，保存后显示服务端正式修订。服务未提供、技术失败或安全隐匿响应 MUST 不被断言为角色缺权；不可区分的目标仍保持安全中性提示，不披露无权对象存在性。

#### Scenario: IF-S07 首次维护沿工程导航完成

- **WHEN** 初始负责人登录后从工程上下文选择自己的工程，并打开工程上下文页
- **THEN** 可分别确认和登记工程及空间业务修订，保留原范围与版本校验，保存后真实读回

#### Scenario: IF-S08 不可用不误报缺少角色

- **WHEN** 当前工程读取出现技术失败或统一未找到响应
- **THEN** 显示对应技术失败或中性不可访问提示，不声称工程风险管理员缺少角色；拒权仍不披露目标
----- END REQ

----- REQ [428] 工程资料目录能够从空态接入第一份文件
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 工程资料目录能够从空态接入第一份文件

资料目录 MUST 为获准工程风险管理员提供可发现的批量文件接入入口，支持拖放、多选和键盘替代。名称默认文件名，资料类型只用一级固定选项，来源与形成时间等可后补；整批确认后保存耐久草稿并按服务就绪情况自动技术解析，不以展示元数据齐全为前置。正式确认后绑定同一原件及已有解析成果，刷新目录；未配置处理能力时保留真实未解析状态，不把登记回执当处理成功。

#### Scenario: FU-S01 从空目录上传并查看原件

- **WHEN** 工程负责人在已登记工程和空间中选择有效文件并确认接入
- **THEN** 保存真实原件，正式登记后目录出现该资料并可读取同一原件和来源信息
- **AND** 不后台预置资料，真实解析状态独立于上传/登记回执

#### Scenario: FU-S02 取消和输入更改不提交

- **WHEN** 用户取消确认，或确认期间改变文件、工程或受保护元数据
- **THEN** 不提交旧确认对应命令，保留输入供重新确认

#### Scenario: FU-S03 错误可见且原事实保留

- **WHEN** 文件超限、格式不支持、工程/区段修订陈旧或上传失败
- **THEN** 对应项显示失败并保留已成功原件；修改受保护输入后重新确认，不自动换版重提
----- END REQ

----- REQ [448] 已登记资料可连续发起解析和清洗
----- HIT cap=[] role=["工程风险管理员"]
### Requirement: 已登记资料可连续发起解析和清洗

资料目录及精确详情 MUST 提供当前处理状态、显式重解析/重试及清洗入口。整批导入确认可授权冻结原件的后台技术解析，无需逐文件再次确认；对已登记资料另行发起的处理命令仍需当前权限和精确目标确认。重解析只生成同原件的新成果，不形成新版资料；清洗保持正式任务与完成准备契约。缺配置、失败和不支持格式如实呈现，取消显式确认零写。

#### Scenario: SP-S03 从已登记资料确认解析

- **WHEN** 工程风险管理员选中已登记原件并确认重新解析
- **THEN** 提交冻结目标命令，成功新增解析成果并刷新状态，资料身份不变；取消不提交，失败保留原件及旧成果

#### Scenario: SP-S04 清洗按实际配置和任务接续

- **WHEN** 资料解析成功且清洗配置齐备，或配置尚未具备
- **THEN** 前者可确认正式清洗并按真实任务完成准备，后者显示缺失依赖，不创建假任务或借旧模型结果充数
----- END REQ


===== FILE openspec/specs/web/identification-and-review-ui/spec.md =====

----- REQ [47] 识别运行列表与详情必须呈现真实运行事实
----- HIT cap=[] role=["叠加"]
### Requirement: 识别运行列表与详情必须呈现真实运行事实

识别任务列表 MUST 经 `risk-identification.run-list` 有界分页呈现运行引用、状态、中文阶段、启动者、启动时间、验收/待复核/拒收计数；触发原因仅在登记时存在才显示。用户 MUST 能实际读取后续页，而非只看到有更多数据的说明。详情 MUST 按指定精确运行状态引用直接读取，不依赖列表首页；带版本地址保持同一历史状态快照、不轮询，可显式进入同运行的最新进展。无版本地址 MUST 经所属域窄读同运行最新获权状态，非终态刷新有界且单在途，不写回版本使监控冻在首帧。详情保留头部辅助引用、I0～I9、工序工作项、合并组与验收路由、关联 Agent/复核及结果引用。终态、隐藏、离开或上下文失效停止实时刷新，迟到响应不得覆盖新目标。Agent 失败保留错误码与可重试性，不给跳过、换模型或扩预算入口；已成立事实计数不回退。（RI-S5～RI-S6）

#### Scenario: 列表分页与详情联动

- **WHEN** 用户翻阅运行列表的后续页并打开某条任务
- **THEN** 列表使用服务端游标且单页不超过 50，链接携精确运行版本，详情与刷新均读取同一对象，不在首页查找

#### Scenario: 等待复核如实呈现

- **WHEN** 运行因候选待人工复核而暂停
- **THEN** 详情呈现等待复核与原任务引用，不把暂停伪装为完成或失败；已成立结果仍可读

#### Scenario: Agent 失败无跳过入口

- **WHEN** 运行内必经 Agent 任务以可重试失败终止
- **THEN** 页面呈现失败阶段、错误码与可重试性，不存在跳过、换模型或扩预算按钮

#### Scenario: ID-S02 历史运行直达与单在途刷新

- **WHEN** 用户直达页外历史状态版本，或在无版本地址实时跟踪慢于刷新间隔的非终态任务后切工程、隐藏页面或进入终态
- **THEN** 历史状态保持不变且不轮询；实时跟踪按同一runId重新读取新状态版本而非重复旧快照，不叠加在途请求，旧响应被清理，终态停止
----- END REQ

----- REQ [96] 关联图页必须只呈现可证明的投影边
----- HIT cap=["projection.query"] role=[]
### Requirement: 关联图页必须只呈现可证明的投影边

关联图页 MUST 经原 `projection.query` 的 `association-graph` 与 `projection.result-read` 读取工序、机理、风险及已成立后续关系的精确链边，提供获权主体选择、节点聚焦、分类图例、精确深链与键盘可访问的节点/边浏览。读取和分页 MUST 保持原上限，不全库展开。图谱不再内嵌按工序分组的第二份风险记录列表；图失败时 MUST 显示真实原因及去同工程规范风险列表的入口，不把列表称作成功图谱。主体不可见、边集合越界或来源资格不能证明时失败闭合，不裁切成伪完整图、不编造边，也不为补图写事实。（RI-S6）

#### Scenario: 可证明关联正常呈现

- **WHEN** 获权用户选定具有可证明链边的精确主体
- **THEN** 图及可访问节点/边浏览只呈现所属查询的正式结果，可下钻同一精确风险记录和机理引用

#### Scenario: 不可证明时失败闭合

- **WHEN** 主体无可证明链边、查询越界、技术故障或授权不足
- **THEN** 分别呈现原结构化失败/空/权限状态和合法风险列表入口，不呈现伪完整图或重复记录列表
----- END REQ

----- REQ [110] 证据追溯页必须呈现固定追溯链并可穿透
----- HIT cap=["projection.query"] role=[]
### Requirement: 证据追溯页必须呈现固定追溯链并可穿透

证据追溯 MUST 在风险记录详情的 `tab=trace` 中由该记录精确引用发起原 `projection.query` 的 `trace-chain`，再经 `projection.result-read` 有界读取，保持资料段 → 工序节点 → 机理条目 → 风险记录 → 已成立的评估 → 预警 → 建议 → 偏差/校准链；链节点可按授权精确穿透，资料段入口复用证据抽屉与定位/脱敏两态，链尾缺席只按原结果说明。正文成功不等于追溯成功，追溯失败不得抹掉获权正文。旧 `/review-audit/trace` 与已知 `/review/trace` MUST 永久作为解析入口：`subject` 只表示风险记录 ID，有 `version` 时保持该版本，无版本时所属域按当前权限窄解析并替换为 `/identification/records/:recordId?version=:version&tab=trace`；无 subject 到同工程风险列表。有 subject 但无权、不存在、错版或不能定位时 MUST 同形拒绝，不扫描目录首页、不选任意当前对象。迁移保留工程、修订与评估来源选择器；追溯查询始终由当前风险精确引用登记，不接受 URL 注入其它查询结果来替换主体。旧页面正文实现 MUST 与规范详情同版移除。（RI-S6；RA-S5～RA-S7）

#### Scenario: 沿链穿透到详情

- **WHEN** 用户在风险详情追溯位置读取多页链边并点击机理条目
- **THEN** 全部页属于同一精确风险与原查询，机理条目跳其精确治理引用；结果不在首页仍可读取

#### Scenario: 无权限节点只显定位摘要

- **WHEN** 链中资料段没有正文访问授权但可披露定位摘要
- **THEN** 只显示获准资料段及目录定位和脱敏说明，不取正文或从其它路径补齐

#### Scenario: ID-S04 旧追溯永久精确解析

- **WHEN** 用户打开两种已知旧追溯地址，风险对象不在目录首页，且 URL 带工程/修订及可选版本
- **THEN** 所属授权窄解析到同一风险精确版本，在同一详情追溯承载重建；地址 replace 无循环，已有精确版本不改成最新，不消费未约定的 URL 查询结果引用

#### Scenario: ID-S05 无主体与不可披露目标分开处理

- **WHEN** 旧入口没有 subject，或给定主体无权、不存在、错版、引用矛盾
- **THEN** 仅前者进入同工程风险列表；后者同形拒绝且不透露对象或其它工程存在性，不降为列表首条

#### Scenario: ID-S06 追溯独立状态与上下文清理

- **WHEN** 风险正文成功而追溯无权/失败，或者读取时用户切工程、版本或注销
- **THEN** 正文保持其独立合法状态，追溯显示真实拒绝/可重试失败；上下文变化清除旧内容，迟到结果不能复活
----- END REQ

----- REQ [139] 复核队列必须呈现真实任务并支持原样通过与拒绝
----- HIT cap=["review-audit.decide-review"] role=["复核人"]
### Requirement: 复核队列必须呈现真实任务并支持原样通过与拒绝

复核队列 MUST 作为 `/overview?tab=todo` 中的复核来源区保留原类型／状态筛选、有界续页、多选与合法逐项／批量决定，使用所属队列事实和精确详情；停靠待办仅收 pending，不以其缺项判断历史对象不存在。条目保留完整任务引用、复核类型、由目标确定的标签、提交时间、状态及真实 stale；触发原因仅在已登记时呈现。决定 MUST 使用原类型化 `review-audit.decide-review`，不能把五类任务批准全部等同识别的原样通过；识别六分支及上游精确修正候选沿统一详情。批量仅为原本支持的多个单项命令，各自授权、确认冻结、幂等、事务、审计和结果，部分失败可独立重试；不新建 bulk API。陈旧／已决定／已替代任务禁止覆盖决定，不直接编辑目标正文、正式风险字段或模型置信度。（RI-S6）

#### Scenario: 队列呈现真实任务
- **WHEN** 获权复核人在总览待办的复核来源区按类型及状态查看后续页
- **THEN** 显示真实完整任务及过期标记，历史筛选不被停靠 pending 限制，过期任务决定不可用

#### Scenario: 决定提交带确认与幂等
- **WHEN** 用户对原允许的任务确认单项或多项决定并重试
- **THEN** 每项确认包含工程、精确目标／版本、效果／副作用，沿原命令身份独立提交；同键同载荷不重复决定，取消无写入，失败项不覆盖成功项

#### Scenario: 陈旧版本决定被拒
- **WHEN** 任务状态或目标版本在提交前已失效
- **THEN** 原服务端拒绝，界面呈现结构化原因并要求重新读取，不转移决定到新版本或将其视为成功
----- END REQ

----- REQ [155] 运行记录页必须聚合两类有界只读运行事实
----- HIT cap=["projection.query"] role=[]
### Requirement: 运行记录页必须聚合两类有界只读运行事实

运行记录页 MUST 聚合呈现两类运行：识别运行（经 `risk-identification.run-list`）与评估/riskflow 链运行（经既有 `projection.query` 的 `risk-overview` 与 `projection.result-read` 的 `run-summary` 条目），条目呈现运行标识、类型、状态、启动时间与操作者，识别运行可跳识别运行详情。页面只读：MUST NOT 提供恢复运行、重试或审计重放入口（属运行运维域）；任一来源失败时对应分组呈现结构化失败原因，不以另一来源结果冒充完整。（RI-S5～RI-S6；RA-S5～RA-S7）

#### Scenario: 两类运行分源聚合

- **WHEN** 获授权用户打开运行记录页
- **THEN** 识别运行与链运行分别来自其有界只读查询，类型列区分来源，识别运行行可跳详情

#### Scenario: 单一来源失败不冒充完整

- **WHEN** 投影读取失败而识别运行读取成功
- **THEN** 链运行分组呈现结构化失败原因与重试，识别运行分组不受影响，页面不声称展示全部运行
----- END REQ


===== FILE openspec/specs/web/risk-overview-dashboard/spec.md =====

----- REQ [54] OV-R4 待办摘要必须区分对象和实际可执行权限
----- HIT cap=[] role=["现场处置人员"]
### Requirement: OV-R4 待办摘要必须区分对象和实际可执行权限

总览 MUST 服务端统计当前可见的 pending 复核任务、尚未确认的正式预警、open 处置任务及有正式等级依据的分组计数，并明确这些是当前可见事项而非个人分派。三类数量可能重叠，MUST NOT 相加为统一待办或风险事件总数；无等级的知识／治理复核不得伪造等级。读取资格不表示可复核、可确认或可处置；来源入口沿既有目录及原命令，不能由摘要创建决定、确认、采纳、执行、关闭或 Agent 任务。四来源待办明细与 `/overview?tab=todo` 的正式承载归后续搜索／停靠 change，本 change MUST 保留原复核队列。（RI-S6；RA-S6～RA-S7）

#### Scenario: OV-S09 重叠事项与无等级复核
- **WHEN** 同一风险具有未确认预警和开放任务，另有知识类待审复核
- **THEN** 分别呈现两类预警／任务数量及无等级复核，不去重猜测统一事项、不补风险等级、不写成已分派给当前人

#### Scenario: OV-S10 有域读权无域写权仍可查看
- **WHEN** 现场处置人员或查看者能读预警但不能确认预警或决定复核
- **THEN** 可读摘要与来源链接可用，写操作不因入口或读权被开启；无 Agent 权不阻断可读来源
----- END REQ
