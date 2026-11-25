# 后继规则依据与评分成员发布影响补案

状态：2026-11-13 用户已批准方案 A。对应任务10.4、IP-10/IP-12/IP-15、RESP-MR01、CAL-MR01和 D-13 的历史依据展示；批准不代表实现完成。

## 已核实的缺口

评估输入 V3 已冻结工程规则，C24/评估图也分别登记核查补充和事实集合。但处置的 `RecommendationFrozenWarningV1`、校准的 `AssessmentInputSnapshotReaderV1` 仍只传旧评分依据；报告 `report-fact` 没有规则依据字段。输入快照本身不能证明后来哪一份补充或事实已被该运行接纳，必须读取对应已提交游标与结果。

评分发布的 `appendRelease` 对 `structured-scoring-rule` 返回空事件；工程规则已有精确 `knowledge-release` / `scoring-rule-member` 依赖索引，影响消费却只处理四类 materials 事件。CAL-MS01 因此尚未闭合。

## 方案 A

### 1. 唯一的精确依据引用

在 `contracts/ports` 声明 `ProjectRuleExecutionBasisV1Schema`，仅含可追溯引用，避免 ports 反向导入 project-rules：

- `kind: "governed"`：`runRef: WorkflowRunRefV1`，`inputSnapshotRef: IdentificationInputSnapshotRefV1 | AssessmentInputSnapshotRefV1`；`bindings` 为1～512个 `{scopeId, releaseRef:KnowledgeReleaseRefV1, documentRef:ContentArtifactRefV1}`，范围不得重复；可选 `projectRuleSupplementRef`、`ruleFactSetRef` 均为已有 ContentArtifactRefV1。
- `kind: "legacy-unrecorded"`：只含同样的 `runRef`、`inputSnapshotRef`，用于旧输入确实未登记工程规则的历史事实。不能用它接纳缺依据的新 V2 识别或 V3 评估。

bindings 从原输入快照提取；补充与事实只从对应事实的真实终态已提交运行读取。必须核对 run、输入、目标业务事实及精确引用关联，不能取另一运行、当前快照、最后一个任务或仅存在于 C04 的预写工件。每个业务事实只追溯自己的上游链，不扫描整个运行历史。

### 2. 处置与校准消费原依据

`RecommendationFrozenWarningV1` 增加可选 `projectRuleBasis`，类型为上述唯一依据。旧已冻结候选可保持缺席；新准备按关联评估的实际版本生成依据。C25 的输入窄读向 C29 返回同一依据；C29 在原校准冻结输入保留它，不复制第二套规则正文。

处置在原三项校验中复用工程规则的唯一读取/求值端口，按实际 subject、范围、核查与事实验证候选；明确违反正式规则时拒绝对应措施并记录规则引用。无法证明所需约束时明确未就绪，不能把“无证据”视作通过。模型只辅助候选组合与排序，原三项校验、人工决定、P/C、措施事实及预算保持原职责。

普通新版不替换已冻结依据；明确撤回、解析纠错或撤权仍在下一行动及正式提交复验。校准只能产生原治理候选，不能修改工程规则或自动更新旧运行引用。

### 3. 评分发布事件与精确影响

在唯一 events 联合新增 `knowledge.structured-scoring-rule-published.v1`，沿现有事件头；payload 为 `releaseRef:KnowledgeReleaseRefV1`、可选 `previousReleaseRef`、`definitionRef:VersionReference`。aggregateRef 等于新 releaseRef。普通发布及回滚决定都在 C16/C19 原发布事务内登记该事件与 Outbox，失败全回滚。

工程规则影响消费者通过已有 source_kind=knowledge-release 的精确旧发布依赖定位受影响范围，不按指标名称或全工程猜测。复用现有影响表、`reason:"source-changed"`、前后来源引用和 `severity:"new-preparation"`，不新增迁移。初次发布无旧发布时不虚构受影响规则；重复/晚到事件幂等，实际确认了新成员的新规则发布可解决对应事项。

正式新准备在原就绪检查中直接比较已冻结评分发布与登记的当前生效发布，避免依赖 Outbox 已及时消费；不自动选择新成员。在途继续原引用并显示旧依据，明确撤回或失效仍按原阻断规则处理。

### 4. 报告公开投影

`ProjectionResultItemV1` 的 `report-fact` 增加可选 `projectRuleBases`，最多256项去重后的 `{basis:ProjectRuleExecutionBasisV1, status:"current"|"superseded"|"invalidated"|"unrecorded"}`。沿事实的真实上游链提取，超界明确未就绪，不截断或猜测。旧未登记依据使用 legacy-unrecorded/unrecorded；已有原依据但当前普通新版为 superseded，明确撤回/失效为 invalidated。

此状态是本次读取时的登记状态，不改写历史结果和冻结引用，不把 superseded 当作历史事实无效。保留原六类事实、审计与证据定位，不输出规则、原件或核查正文。各绑定状态不一致时取 invalidated 优先、其次 superseded；不能核实身份或权限时按既有权限契约拒绝，不编造状态。

## 文件与验收范围

- contracts：`ports/index.ts`、`events/index.ts`；project-rules/workflows 仅引用唯一依据类型，不复制字段。
- core：既有 recommendation、calibration、risk-assessment/engine、project-rules、workflow 模块及导出；adapter：对应 recommendation、calibration、risk-assessment/engine、scoring-rules、project-rules、workflow 的既有文件。
- Worker：原 risk-flow/assessment/recommendation/calibration 接缝；deployment：原 composition 与 start；Web：既有结果/报告/处置页面与唯一客户端类型，按引用展示旧依据和追溯入口。
- 复用现有 recommendation、calibration、scoring-rules、project-rules、workflow 投影、risk-flow 和部署测试。证明多预警分别绑定原评估、终态接纳与预写隔离、撤权/失效拒绝、普通新版不重选、校准发布后待修订、事件/审计/Outbox失败回滚、晚到重投、旧正文与报告不泄露受限内容。

批准后同步 design、implementation-plan、相关 delta specs 与 tasks，再实施新增公开载荷。不新增依赖、表、迁移、审批或通用工具；真实模型与 D-19 人工验收另记。

## 实施与验证记录（2026-11-13）

- 唯一依据已贯穿处置冻结预警、C25校准窄读及报告六类事实。RI/RA仅返回对应事实的已提交终态依据；报告由正式宿主注入有界上游reader，经当前权限复验后投影引用及状态，Web预览展示原依据和运行入口。
- C19普通发布与回滚在原事务登记事件；工程规则沿精确旧发布依赖形成影响，新准备同步检查生效成员，已冻结运行不重选。发布事件、审计或Outbox失败均回滚，重投及晚到处理沿原回执。
- 最终数据库组合：`packages/adapters/test/recommendation`、`packages/adapters/test/calibration`、`apps/worker/test/risk-flow/runtime.test.ts`，加原workflow投影、RI图adapter、scoring-rules及project-rules PG测试，共7文件196项通过；C25完整53项另通过。
- 部署assessment/composition/lifecycle、处置核心、契约及Web客户端/SSR共7文件241项通过。全仓16GiB构建/类型检查、lint、依赖边界、OpenSpec严格校验及diff检查通过。
- 业务/模型输入及部分规则窄读使用显式合成夹具，真实事务与持久化路径按各测试记录；未调用真实业务LLM、执行D-19人工实机、提交或归档。自动化组合存在覆盖重叠，不累计成总测试数。
