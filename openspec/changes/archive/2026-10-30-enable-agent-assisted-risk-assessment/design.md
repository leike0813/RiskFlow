## Context

基线 HEAD 为 b2f58afdff196558edff20b898a04eeb3dbc93b9，实施同时保留本轮开始前的工作树差异。现有 C25 evaluate 在 A3 已完成全部计算与入库；单项值仅支持工程字段、监测值和监测特征，C07/C08 均为封闭类型。本 change 属于当前工作树内独立交付，不接管 39-change 路线或已有 Orca 工作项。

## Goals / Non-Goals

闭合 RA-S1～RA-S6 的实例语义评分、复核、确定性终态和追溯。复用既有配置治理、C04、C07、C08、LangGraph、API 和页面；不新增依赖、不训练模型、不改变聚合公式、权重、矩阵或监测阈值，不改历史归档。

## Decisions

### D-01 单项准则 SSOT

在 contracts/records 的 StructuredScoringRule 增加可选 judgmentRubric；不存在表示现有客观规则。rubric 固定 instruction、allowNumericEstimation、requireReview、evidenceRequirements 和 levels。每档有 levelId、description、minScore/maxScore（有限且 min<=max，相等表示固定分数）；levelId 唯一。估计数值须带单位且符合指标准义；若规则配置实际数值映射，仍复用 evaluateScoringRule 核对其分数，不能任意改分。规则原有适用性、版本、证据及发布过程不变。判断规则没有客观字段映射也可组成兼容集合。冲突检测必须比较 rubric 内容，不以相同客观阈值掩盖不同准则。

### D-02 判断与观测分开

新增核心 risk-assessment/scoring 模块，唯一导出严格上下文、候选、接受集和类型化修订契约。上下文绑定 projectId、输入快照、规则版本、模型/提示/工具/预算策略及正文证据；每项候选为 scored 或 insufficient-evidence，包含指标、levelId、baseScore、judgedValue?、证据引用、简短理由与疑义。不得要求内部思维链或使用 confidence 放行。正式 IndicatorResult 可带 judgment（模型任务、候选、接受集及人工决定引用），actualValue 仅在存在实际/估计值时呈现；仅评分不伪造观测值。

### D-03 C04 不可变工件与现有事务

上下文、模型候选、人工修订、校验和接受集均用现有 C04 content-artifact 保存，正文不增设第二份数据库 SSOT。工件先耐久，任务/工作流引用后在既有事务登记。评估记录及决策/实际值 JSON 增加评分来源引用，既有记录表无需改列；新事实使用新版本且不回写历史。直接提交伪造接受状态不能放行：消费端核对上下文、正式 C08 结果及必要 C07 决定，并执行相同准则校验。

### D-04 评估所有者的窄接口

RiskAssessmentPort 增加评分分支：prepare-scoring 从精确输入构建并冻结上下文，返回正文工件与必需判断指标；revise-scoring 按候选版本及逐项修订创建新工件；accept-scoring 校验正式模型候选、自动接受条件和人工决定并返回已接受工件或复核等待。evaluate payload 可携带 acceptedScoringRef；只在规则含 rubric 时强制要求，客观旧调用保持可用。新分支复用 risk-assessment.evaluate 权限；复核修订使用 review-audit.decide-review 权限并核验原任务范围。HTTP/OpenAPI 路由同步上述类型，无通用数据库写入口。

### D-05 正文读取与补充资料

工程数据层增加 readAssessmentEvidenceSlice 窄读，输入为评估准备及精确 evidenceReferences，只能读取已冻结准备来源。复用已登记资料版本、清洗结果与 C04 结构化正文解析；校验当前来源权限、空间、段身份及字节上限，不复用绑定识别准备的私有方法。准备载荷可带 supplementaryEvidenceReferences，冻结前通过现有 evidence-access 校验来源资格。新增资料必须进入新准备，不改旧输入。

### D-06 一个有界评分任务

新增 assessment-scoring 类型，结果族复用 content-artifact。每次评估一个任务；输入、资料、指标以短选项提供，宿主映射到正式引用。工具仅允许有界读取本次评分上下文。输出仅含每项 scored/insufficient-evidence、档位、单项分数、可选估计值、证据短选项、简短理由及疑义标记。复用 C08 task definition/runner/registry 及 C05 生产网关，默认 MiniMax-M3.1-Flash。策略单独版本化，复用现有硬预算字段；超限停止，不能拆任务绕过总预算、换模型或补默认分。

### D-07 复核候选及有依据修订

C07 新增 assessment-scoring，target 为精确评分候选工件。决定为 approve-candidate、approve-revised-candidate（携修订后工件引用）、return-for-revision。修订先经评分所有者校验，保留 baseCandidateRef、操作者及依据，C07 继续只保存决定和引用。一个任务包含本次全部疑义指标，界面可逐项编辑后一次决定。需要补资料则退回并新建评估；无工程依据不能凭空填分。使用 C07 当前权限、锁、幂等、过期与事务规则，消费 review.review-resolved.v1 恢复原运行。

### D-08 A3 等待与确定性终态

生产评估图在 A3 先准备评分上下文、幂等启动/观察 C08、需要时请求 C07，待齐后登记 acceptedScoringRef，再调用 evaluate。状态增加可选评分引用，旧 checkpoint 原样读取，终态不重开。所有必需指标接受前不调用旧全量 evaluate。C25 合并客观取值和已接受判断，使用既有 Decimal 聚合、矩阵、触发及原子入库；直接 evaluate 缺少接受集返回 BUSINESS_BLOCKED。取消和失败通知沿原任务绑定消费，重启不重置预算。预测替换客观指标时沿用未变化判断；替换判断目标且没有新准则求值时返回 risk-state-unavailable。

### D-09 界面与导出

精确 `record-read` 的逐指标解释提供 `originalScoringCandidate`（原候选引用、状态、档位/分数如有、简短依据），从保存的评分候选及其 `baseCandidateRef` 有界读取；同一候选只读一次，不复制到正式记录或维护第二份评分事实。界面将原始候选与最终基础分并列，缺证据候选不显示模型附带的占位档位/分数。

复用 AssessmentStartSection、AssessmentRunPage、AssessmentRecordPage、ReviewDetailPage 与现有队列/Agent 标签。显示判断、估计、待复核及原始/最终分数；补充资料使用获准目录精确资料段，不显示开发说明。读取与导出沿正式评分引用保留证据、模型和裁决；高频轮询只读取当前运行或任务。

### D-10 验证与交付边界

复用现有 contracts、scoring-rules、risk-assessment、review-audit、worker assessment、部署 composition 和浏览器测试，新增测试只覆盖稳定行为。真实验收预先固定合成自然语言证据、档位/分数范围及证据点，覆盖定性、数值估计、疑义与缺证据，并记录模型耗时/预算；不得以 Stub 代替真实模型证据。API 密钥不入仓库或日志。当前 Flash change 的既有阻断单独保留。

## Risks / Trade-offs

结构、分数边界及证据引用校验不能证明语义正确，真实模型结果仍需按预定场景检查并由甲方复核；正文缺失与外部模型不可达都必须保留明确失败证据。工件正文读取不需要依赖 Embedding 服务恢复。

## Migration Plan

新增字段与枚举按现有不可变版本发布，旧工件和客观评估仍能读/重放。无新增依赖，无破坏性迁移，无 Git 提交。完整实现和证据通过后再 verify/sync/archive；缺少真实验收时不得归档为完成。

## Open Questions

无阻塞问题。
