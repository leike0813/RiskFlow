# 运行事实提取与规则输入绑定

2026-11-12 用户明确选择本期增加 Agent 辅助提取运行事实。本方案扩展同一 change 的 D-07/D-12、IP-01/IP-07/IP-10～12，新增 IP-15，不另建任务调度系统。

## 1. 事实与规则分开版本化

规则说明需要什么输入；运行绑定说明实际使用哪个对象、哪个版本的证据及哪个值。`contracts/project-rules` 唯一声明运行事实契约，沿现有 context 的 subject、空间、适用性及 required manifest 精确定位。绑定固定 `ruleRef`、`inputId`、`context`、实际 `targetRef`、观测时点或明确时间窗口，以及以下来源之一：

- 已登记监测快照/特征的精确引用与字段，由领域 reader 取得值、单位、对象和证据，Agent 不能自报实测值。
- 已冻结资料原件/解析及实际段、表格/格定位，Agent 产出带证据的原文陈述候选；它表示资料中报告的值，不自动升级为现场实测。
- 已登记的人工/接口观测引用，继续读取真实记录及其原证据，不把 Agent 输出登记成监测观测。
- 规则明确允许的模型估计，标明推断性质、方法和证据；规则未允许时拒绝，不能混入实测或客观取值。

运行事实结果保存标量类型、单位、值域、来源性质、精确证据、提取任务和校验/确认引用。多来源冲突、缺值、时空或聚合口径不明确均返回问题，不按最高置信度、最新或首个候选偷偷选值。用户纠正保存原候选、操作者、理由和后继引用，不改原文或伪造文件证据。

## 2. 独立有界 Agent 任务

新增 C08 `rule-fact-extraction`，结果为 C04 content artifact，使用原任务/turn/loop、工具白名单、当前权限、原始响应及用量审计。一次识别运行按冻结输入集合组织事实任务；一次评估按冻结风险输入与全部相关指标组织，不逐规则、逐输入创建任务。恢复沿原任务和上下文，重启、修正或人工补充不重置预算。

复用原资料结构/正文/表格/邻块、知识及监测精确读取端口；只提供冻结范围内的类型化工具，不给自由路径、SQL、Shell或联网。候选操作为提交/修订指定 input 的事实候选及报告缺失/冲突，禁止通用 Patch、创建实测记录、改规则发布或改人工决定。

需要语义复核的候选必须在 C08 任务终结前进入实际 C07 等待，不能先把任务标 completed 再另建 Agent 任务处理打回。复用 C08 `waiting-user-confirmation` 状态，增加独立的领域复核提案联合（实际 reviewTaskRef、候选/校验/冻结输入引用），不伪装成待执行业务命令。原 command-proposal 分支保持。Worker 恢复时通过任务定义的可选领域复核解析端口读取实际 C07 决定：批准后对原候选确定性收口，不额外调用模型或消耗新 turn；打回后把决定/反馈追加到原上下文，在原累计预算中进入下一 turn。候选仍有缺项时图按依赖范围等待，已批准部分可以冻结使用；新增原范围外资料必须新准备，不能扩张旧任务。

初始任务 profile 与数据清洗同量级：最大 4 turns、累计加权 token 2M、输出权重 4；独立版本化登记，不硬编码进业务流程。继续引用统一 harness 的单 loop 保险丝与重复工具调用保护，不加模型/工具次数限制。模型仍按当前部署精确引用，不因失败自动换模型或扩预算；未配置该任务策略时相关新能力明确未就绪。

## 3. 接纳与规则求值

确定性模块检查来源当前资格、冻结范围、对象/时空/单位和值域及完整输入覆盖。对于已确认的精确字段绑定，值由服务器 reader 解析，校验通过后可自动接纳。依赖语义解释的原文陈述、新绑定建议、冲突取舍及模型估计走既有 C07 人工复核机制，显示原文与候选并允许纠正；复核不等于原文被证明完整或真实。批量审阅共用本次原任务，取消或缺项不记成功。

以 C04 不可变事实集合及实际 C08/C07 引用登记结果；沿现有 C03 原子登记和图游标接纳，预写工件不构成事实已生效。业务运行只消费原已接纳集合，后续新提取或新观测不扩张旧任务。缺项等待只作用于依赖范围，其它就绪工作项可继续；显式恢复追加精确事实集合引用，不改原资料、规则、工作计划或已耗用预算。

复用唯一 `evaluateRuleExpression` 计算 condition/assertion，并记录各输入、规则版本和结果。区分工程安全条件与候选记录合法性：工程安全条件不满足应作为风险证据进入识别/评估，不能因存在风险而拒绝整个流程；候选记录与已发布约束不符才进入原确定性拒绝/有界修正。尚未明确执行语义或数据绑定的旧声明进入待核查，不按名称推断。

C19 评分、P/C、矩阵、阈值及人工决定保持原算法。RA 所需语义辅助评分仍是所有相关指标共用的原任务；事实提取只准备实际输入，不代替评分判断或复审风险候选。

## 4. 实施范围与验证

IP-15 先闭合唯一契约和确定性事实接纳/求值，再接入 C08、C24/RA 等待恢复、正式宿主及原业务 UI。复用原 C04/C03、任务库、C07 和图登记，先检查现有持久化形状；若实际 SQL 约束需要迁移，补齐明确迁移方案后再实施，不能私改旧迁移。

允许文件由 implementation-plan 的 IP-15 完整列出。契约/领域测试覆盖来源性质、冲突、单位和时空、估计限制、未知不等于不适用、风险条件不满足仍可识别，以及旧 V1。Worker/PG 测试覆盖真实任务、预算/恢复、确认取消、审计故障与事务回滚、残留预写不消费；部署/HTTP/UI 覆盖原文与事实联动、批量审阅和缺值定位。真实 LLM 与合成候选分别取证，不用 Schema 通过冒充语义真实性。

本补充是已批准范围的施工方案；各项实现与证据按 tasks 逐项登记，组件回归不替代正式业务或实机验收。

## 5. 首批唯一 DTO

`RuleRuntimeFactManifestV1` 固定 projectId、原 RI/RA inputSnapshotRef、原规则快照、requirements 和创建人/时点。每项 `RuleRuntimeInputRequirementV1` 以服务端 requirementId 标识，保存 requiredManifestRef、ruleSetReleaseRef、ruleRef、inputId、实际 context/targetRef 与 instant/window 时间范围；输入声明由原规则读取，不在 manifest 复制第二份。

`RuleRuntimeFactSourceV1` 为 monitoring-sample、monitoring-feature、registered-observation、document-statement、model-estimate 可辨联合，分别引用已有监测快照/样本、唯一监测特征类型、真实 manual/interface 证据或真实文件定位；估计固定依据及说明。监测特征枚举提升到 contracts/vocabulary，core 原路径重导出，样本引用复用 engineering-workspace。

`RuleRuntimeFactCandidateV1` 固定 manifestRef、candidateVersion 和有界操作：propose-fact(requirementId/source/value/unit/rationale) 或 report-input-issue(requirementId/code/evidence)。Agent 不提供确认标志或人工决定。`RuleRuntimeFactSetV1` 保存原 manifest、实际提取任务/候选工件、实际事实及缺项、可选上一事实集；每项事实接纳为确定性 validationRef 或实际 C07 reviewTaskRef/reviewDecisionRef。正文写入 C04 不等于已被运行接纳。

人工纠正的已接纳来源另为 human-statement，并引用实际 C07 决定；Agent 候选联合不包含该分支，不能伪造操作人员陈述。

## 6. C08/C07 与目录接缝

领域复核沿 C07 独立 `reviewType: rule-facts`，目标为实际候选 content artifact，绑定真实父运行。决定为接受原候选、接受精确修订候选、打回修订；修订候选沿 C04 精确引用读取。C07 读取复用评分与事实候选共用的有界 content-candidate 窄读，分别检查类型，不把事实任务伪装成评分复核；返回登记的决定、操作者与反馈原因。原命令确认不变。

C08 `AgentDomainReviewV1` 保存实际 reviewTaskRef、candidateArtifactRef/candidateVersion、validationArtifactRef 和原 frozenInputRef，位于现有 execution JSON 的可选 domainReview 字段，不新增表或迁移。任务定义的可选 requestDomainReview/resolveDomainReview 端口负责领域确认；事实提取定义要求提供对应端口。运行器在确定性校验后、任务完成前登记等待，原候选与用量先耐久。等待登记在原 C03 租约事务核对已登记的接受候选/校验及原输入/父运行，原子写状态、执行引用、审计、回执并释放租约，失败整体回滚。

原任务显式恢复后先查询真实 C07 决定。尚未决定仍回等待，不发出模型请求；批准后返回领域收口的同任务结果，不增加 turn 或 token；打回后将反馈持久追加到原 transcript，清除本次等待引用并在原预算进入下一 turn。取消、权限、租约和结果任务身份继续由原边界核验。实际 C04 接纳正文、修订候选语义及 C24/RA/HTTP/UI 消费仍需各自实现，不以通用运行器回归替代。

部署持久策略类型为 `rule-fact-extraction`，唯一 Schema 只保存 policyRef、definitionRef、incrementSchemaRef、validationPolicyRef、catalogToolRef、sourceToolRef 和 budgetPolicyRef；目录按同工程已批准的精确 V2 预算引用解析运行对象，不在策略正文复制预算。没有新独立工作流图，事实任务嵌入原 RI/RA。允许同步原审阅页的直接中文类型标签文件 `apps/web/src/pages/identificationShared.tsx` 及既有 SSR 回归；不改变权限、审批数量或数值预算。

原输入声明新增可选 `allowModelEstimate`，省略表示未授权估计；识别 assertion 新增可选 `assertionSemantics` 区分 engineering-condition 与 candidate-validity。旧正文仍可解码，但缺执行语义时不得猜测并宣称新规则已自动执行。Schema 边界限制 manifest/候选规模；完整性、重复/冲突、来源、值与确认资格由同一核心接纳模块判断，不能把字段形状当作业务已验证。

## 7. 事实正文与模型接线

C04 校验正文固定原 manifestRef、实际候选正文及逐项结果。C08 最终收口把当前实际候选元数据传给领域 finalizer；该可选第三参数只补齐已有的候选/校验工件引用，其他任务保持原调用，不从任务ID猜工件版本。事实适配器读取实际候选与校验，核对原输入和正文后重新检查来源资格，再写不可变 RuleRuntimeFactSetV1。原文陈述及允许的估计必须引用实际 C07 决定，其目标、父运行、校验、原输入和复核策略均须匹配；打回不写事实结果，批准不产生新模型请求。

人工修订沿原 RuleRuntimeFactCandidateV1，固定原 manifestRef 和本次 candidateVersion，由 C07 指定实际修订工件。服务端保留原 candidateRef，重新校验修订内容；登记观测不能被改值，改动后的原文陈述或估计以 human-statement 和实际决定保存，不改原文、原候选或监测记录。缺值/冲突保留为问题，不当作不适用或填零。

两个原工具引用继续分工：目录工具分页列出输入要求；来源工具增加 list-rule-fact-sources，按 requirementId/offset 从冻结范围列出最多50项来源，再精确读取选中来源。来源页由领域窄读提供，不能用当前目录或客户端引用扩张输入。fact-composition/fact-runtime 复用原 C08 runner；模型只返回类型化读取动作或完整候选，候选版本错误使用原修正预算，输入越界终止。未配置真实冻结来源读取和策略时，不注册正式能力。

语义来源读取同时返回真实定位对应的正文 `text`，与原 evidence 一并写入工具观察和后续模型上下文；不能仅返回证据引用而让模型猜测内容。打回反馈保存后清空内存待写游标，再从已耐久状态开启下一 turn，避免旧 turn 覆盖新预算台账。

核心按批次建立一次输入索引，复用唯一 evaluateRuleExpression；缺值、冲突、单位错误、未知方法及旧声明缺执行语义均返回 pending。工程安全断言不满足保存 violated 并进入风险证据，candidate-validity 不满足才拒绝候选。评分与人工核查继续沿原模块。

为核心、适配器和Worker复用合成输入，补入直接测试文件 packages/core/test/project-rules-runtime-facts.fixture.ts。真实 C04/C07/C08 持久化与合成授权、来源 reader、模型响应分别取证，不当作 C06、真实LLM、C30或浏览器证据；正式 RI/RA 接纳、宿主和 UI 仍按原任务验证。

## 8. 冻结来源读取组合

`scripts/deployment/composition/project-rules.mjs` 的 `createDeploymentRuleFactSourceReaderV1` 接收原运行准备窄读生成的内部投影：projectId、原 inputSnapshotRef、精确 V2 evidenceReferences 和 monitoringSnapshotRefs。它不是 HTTP 输入，也不允许模型或客户端自行扩大集合；父运行生产者负责把冻结监测证据及真实文件定位一并纳入。该 reader 不读取当前资料目录，资料来源先核对集合身份，再由 `MaterialArtifactReaderV1.readFileEvidence` 复验当前资格与实际原件/解析/段定位，返回真实正文。

监测只读所选冻结快照，通过原 readSnapshot 与 resolveSnapshotQuery 取得正文，再核对工程、序列及实际空间。样本仅接受带唯一原样本引用的 available 点，插值不标成实测；特征沿已登记 featureType、单位与 window 返回。实际时点/窗口由核心与输入要求比较，不取首个或最新值。旧文件证据沿 materials 的原件、解析 alias 与登记定位转换，无法唯一读取时返回缺项；不构造定位或假来源。观测证据自身已含 deliveryRef/recordKey，沿 readDeliveryRecordEvidence 与实际 batch 空间取得 canonicalValue/canonicalUnit，不需要新增反查接口。

上述监测读取签发当前 `engineering-data.monitoring-snapshot-query` 上下文，与原 store 的复验分支一致。已有人工规则核查的同一路读取同步使用该分支；不改权限能力或审批。估计仍返回语义性质，并携带逐项可读的冻结证据正文；规则是否允许及实际 C07 确认由原核心接纳负责。事实工件写入和读取共用16MiB界限，避免写出任务无法再读取的正文。

来源工具的合成域 reader 回归与真实资料/C04/C06读取分别记录。RI冻结生产者和独立任务注册见§9；RA冻结来源及RI/RA运行接纳仍须闭合，单独 reader 通过不代表整条业务能力就绪。

## 9. RI 正式来源生产与独立宿主注册

`createDeploymentIdentificationRuleFactSourcesV1` 从 C24 登记的原 inputSnapshotRef 回读 V2 正文，核对实际识别父运行和原工程规则快照，再经 C15/C17 精确准备窄读取得原清洗保留集合。只展开该准备的原件、精确解析及实际保留段；解析成果的 segmentSetRef 与冻结的 sourceSegmentSetRef.reference 比较。名称或目录、current/latest 成果均不参与选择。旧正文沿既有 alias/locator 读取，不重解析。

冻结监测仍使用原 snapshotRef；来源 reader 同时消费 C15 的 retainedSampleVersionRefs，被清洗排除的样本不能重新作为事实。含排除样本的原聚合特征返回不可用，不无声明地重新计算特征。快照自身证据只用于已选快照值的当前资格核对，不因其可读而自动扩成可选择的原文来源。规则输入声明通过精确发布、实际 context 和 ruleRef 读取；一次来源操作内按 context 缓存该读取，后续操作重新读取。

C04 任务端口允许 sources(task, manifest) 异步构造，传入刚读取的实际 manifest，不要求宿主再次猜测工件路径。正式宿主按独立 rule-fact-extraction 策略登记原 C08 定义及模型步骤，检查精确模型能力、共享定义与预算引用；无策略保持未就绪，缺来源生产者拒绝构造，不换模型、不加预算或新调度。该任务注册与编制策略独立，基础资料维护不依赖它。

RI 来源生产者及原 C08 模型接线不代表图已原子接纳事实。事实清单由服务端沿原输入生产，C04 父引用必须继承原输入及真实来源要求；模型不能自行登记 manifest。C24/C03 尚需按原任务结果登记精确 factSetRef、等待及恢复。RA 目前没有工程规则快照，必须先沿原准备阶段冻结后再接其来源与事实任务；不得将 RI 快照、核查补充或当前规则冒充 RA 已冻结依据。

## 10. 部分事实在原任务内等待补充

有缺项的事实集合只能作为部分结果，不能把C08任务标为completed。复用execution.domainReview及原waiting-user-confirmation状态，增加独立input-required联合：原候选/校验/冻结输入、实际partialResultRef；它没有C07复核任务，不伪造审批。已取得的语义事实仍先走真实C07；批准后若仍有缺项，保存部分事实并进入input-required，批准本身不调用模型。纯缺项或客观部分事实直接进入该等待。

显式resume-task沿原user-confirmed及实际resumeEvidenceRef，在同一C03命令事务中把补充凭据追加至等待。Worker只消费该已登记凭据，将部分事实与补充引用追加原transcript，清除本次等待后在原累计预算下一turn修订；无凭据重复领取仍等待，不自动反复调用模型。新候选沿同一manifest和递增candidateVersion，再做来源与必要人工确认；不扩张冻结来源。预算耗尽按原C08终止，不新建任务。

该联合仍保存原候选身份并由原租约事务核对最新接受候选和实际校验；部分事实通过C04精确引用核对当前资格。它只表示C08部分结果耐久，C24/RA仍须在各自C03事务中接纳精确引用后才能使用；新部分结果不自动改已完成工作项。旧domainReview及command-proposal联合保持，未完成组件不得冒充正式图验收。

## 11. 恢复排队的成功响应

原 `AgentTaskResumeSuccessV1` 仅接受最终结果引用，导致 C08 恢复命令已提交 pending 后仍向调用方报告模型失败。恢复是排队命令，不要求同步完成模型任务。该成功结果改为严格联合：已排队返回原 `agentTaskRef`；原已有结果的响应继续返回 `agentTaskResultRef`。不构造虚假 completed 结果，也不增加执行状态、迁移或预算。

修改 IP-15 已列 `contracts/ports`、core C08 runtime 和 PostgreSQL C08 adapter；HTTP 继续引用同一结果 Schema，调用方按命令成功刷新原任务。扩展既有 core C08、PG adapter 与事实 Worker 测试，验证真实恢复响应通过唯一结果 Schema、原任务及预算保持，审计失败不返回成功，幂等重放仍返回真实任务状态。

## 12. 规则输入的类型化运行绑定

在唯一 `ProjectRuleInputV1` 增加可选 `runtimeBinding`。它由编制 Agent 提议，经原规则草稿确认发布；旧声明保持可读，缺绑定返回 input-binding-required，不解析自由文字来猜对象、时间或聚合。对象选择为当前 context 的 subject，或明确的真实 targetRef；时间选择为规则运行快照 observedAt，或明确的 instant/window；取值方式为 evidence（冻结原文/登记证据/明确允许的估计）、monitoring-sample 或 monitoring-feature（唯一已登记特征枚举）。监测取值必须明确 monitoring-point 对象；原文语义仍走 C07，不因明确输入口径自动认作实测。

核心准备函数从冻结 V2 规则快照和实际必需成员生成唯一事实 manifest。它逐项核对精确 release/context/requiredManifest，保存解析后的 targetRef/timeScope/valueSource；未绑定的输入逐项返回问题，零需求时不造空任务。候选校验复验声明与 manifest 的绑定，并限制实际来源种类及特征；来源 reader 继续验证真实对象/时空和冻结上界，不能以类型通过代替真实读取。规则发布校验拒绝将监测字段绑定到非监测对象；同一输入的自由说明保留作审阅文字，不作为第二个执行事实源。

修改 IP-15 已列 contracts/project-rules、core/project-rules 的 runtime-facts/validation，以及原核心与契约测试；后续 C24/RA 只调用该唯一准备函数，不各自编写输入名映射。不新增文件、依赖、迁移、预算或审批。

## 13. C24 事实引用的原事务接纳与恢复

C24 公共图状态及唯一 run-state 正文增加可选 `ruleFactSetRef` 和 `ruleFactTaskRef`，引用沿通道、游标、工件父引用、提交后重建与检查点对账传递。I2按原输入准备一次任务并保存精确引用；I3沿该任务处理相关工作项。只有 C03 已提交游标能证明该运行接纳事实；C04 存在或检查点自报不能证明接纳。

在原图端口增加可选 facts 接缝：按原输入准备一次 manifest/任务，按工作项检查原已接纳集合；实际接纳在 `commitStage` 的原运行版本比较之后、登记行与审计之前调用，并携带同一 TransactionContext。等待联合增加 `rule-fact-extraction-agent`（原 inputSnapshotRef、agentTaskRef），公开仍投影既有 agent-task；完整任务沿原 completed/failed 恢复，部分结果使用精确 `rule-facts-available` 恢复（agentTaskRef/factSetRef），不伪造任务完成。

初次可用或显式恢复选择的集合先通过实际 C08/C04/C07 与来源校验，再在原事务提交引用；失败保留不可消费的预写工件，不提前更新正式游标。I3 对待处理工作项使用该集合，缺项只等待依赖范围，已完成工作项不重评，不另建事实任务或重置原预算。宿主未提供事实能力时不把本接缝记为已验收；正式宿主与 RA 接线仍按10.6/10.7独立完成。

修改 IP-15/IP-10 已列 contracts/workflows、core identification/graph 的 schema/ports/service、Worker graph/runtime、PostgreSQL identification adapter和既有图回归；不新增表、迁移、依赖或预算。

## 14. RI 正式宿主接线与读取边界

`createDeploymentIdentificationRuleFactsV1` 沿原 C24 输入组织唯一 manifest 和 C08 任务，输入的 C04 父引用取真实 input-snapshot 登记行。任务模型、工具和预算只来自独立部署策略；有需求而策略未配置时明确未就绪，零需求不创建空任务。

I3 按当前工作项 subject/空间读取原规则，只消费图已接纳的精确事实集合；集合固定的原任务、manifest 和规则快照必须与原输入匹配。缺项工作项等待，其余工作项可先推进，已完成项不重新评估。

事实适配器区分原事务接纳前的 `readAcceptedFactSet` 和提交后的 `loadFactSet`。前者读取原候选、实际校验、必要 C07 决定及修订，再复验当前来源与完整集合；后者按精确集合回读原 manifest 和任务，不在每个工作项重新执行人工决定解析。二者均复用原 C04 当前读取权限，预写工件不会自行成为已接纳事实。

无输入的约束直接沿唯一 `evaluateRuleRuntimeConstraints` 求值，无需空事实任务；有输入而没有完整已接纳值时仍为 pending。正式宿主接线及组件回归不表示 C21/C22、RA 事实消费或 HTTP/UI 验收已完成。
