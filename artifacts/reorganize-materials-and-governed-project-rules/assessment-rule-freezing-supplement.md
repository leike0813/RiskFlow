# 评估工程规则冻结与事实接线补案

2026-11-12 用户选择方案 A。本补案补齐 RA-MR01、IP-10/IP-15 的具体契约决定；批准不表示已实现。

## 现有接缝

- `packages/contracts/src/workflows/index.ts` 的 `AssessmentInputSnapshotV2` 只含原准备引用、九项 C19 评分引用及授权/审计头，没有工程规则快照。
- `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `prepare` 先读取准备与 C19 依据、构造输入，再调用原 C03 事务登记；可以在该事务开始前完成规则清单的 C04 预写，无需把 C04 写入嵌入 C03。
- `packages/adapters/src/project-rules/postgres-project-rule-store.ts` 的 V2 快照准备已接受 risk-event subject；`readRuntimeRules`/`readRuntimeReadiness` 的调用仍带识别用 nodeId，需要按真实 subject 收窄。
- C24 已使用独立的核查补充、事实集合和事实任务引用；RA 尚未接入，不能复用 RI 的输入冒充评估依据。

## 已批准方案 A

### 1. 新输入采用 V3

在唯一 workflows 模块声明 `AssessmentInputSnapshotV3Schema`：保留 V2 的全部字段，仅将 `schemaVersion` 设为 `"3"`，新增必需的 `projectRuleSnapshot: ProjectRuleRuntimeSnapshotV2`。输入读取联合纳入 V3；V1/V2 历史继续按各自形状解释，不补造规则依据。

新正式宿主准备使用 V3。缺规则配置、适用范围或精确发布时明确未就绪，不将新准备回退成没有规则的 V2。既有 C19 成员、指标、权重、矩阵、阈值、评分任务及算法继续引用原事实。

### 2. 服务端在原准备阶段冻结

通过 C25 的组合选项注入一个领域窄端口，输入取已读取的真实评估准备、风险事件、当前权限、业务时点与 C19 basis；返回精确规则快照或类型化未就绪原因。它在原 C03 登记事务之前运行，规则清单的 C04 预写独立提交；随后原事务登记包含规则快照的输入、审计和回执。

不向 HTTP/公开准备命令添加客户端规则正文或快照。工程、空间、适用性和风险事件均由已有服务端准备解析。重投消费首次已登记输入，不重选发布；正式消费与提交继续复验当前权限及来源失效。

### 3. 复用同一规则读取端口

V2 读取以已有 `subject + spatialScopeRefs` 为准：process-node 沿其真实节点筛选；risk-event 按已冻结的 context 和完整 required manifest 读取，不要求调用方虚构 nodeId。V1 保留原节点读取要求。复用 `readRuntimeRules`、`readRuntimeReadiness` 和唯一规则解析/求值器，不新增平行 RA evaluator。

### 4. 独立运行引用及事务恢复

评估图状态及其已登记游标增加可选 `projectRuleSupplementRef`、`ruleFactSetRef`、`ruleFactTaskRef`。核查补充和事实集合分别引用，不合并进输入快照，也不改写已冻结评分。

一次冻结评估只准备一个事实任务；沿同一 C08/C07、原上下文和原预算处理全部相关输入。等待/恢复复用现有公开原因；接纳、游标、业务审计和成功回执使用同一 C03 事务，C04 残留预写不可消费，检查点失败从已提交游标恢复。评分仍将所有需模型判断的指标交同一原评分任务处理。

RA 来源从自身已冻结准备、监测快照及真实补充证据生成；不借用 RI 快照或当前目录扩张旧任务。

## 文件与验证

直接实现范围仍为 IP-01/IP-07/IP-10/IP-12/IP-15 已列文件：contracts/workflows，core risk-assessment/engine 与 project-rules，PG assessment engine 与 project-rules store，Worker assessment 的 graph/runtime/composition，以及 deployment composition 的 assessment/project-rules/start 和现有直接调用方。

复用现有 contracts、project-rules、production-assessment-basis、assessment engine/Worker 与 deployment assessment 测试，验证 V1/V2 历史、V3 精确冻结、risk-event 对象/空间、缺项只阻依赖范围、事务/检查点失败、未接纳预写不消费、同任务预算及原 P/C/矩阵。无新增依赖、迁移、数据库表、模型、数值预算或审批。

## 实现接缝与阶段证据

C25内部 `prepareRuleFacts`/`acceptRuleFacts` 复用已授权的精确输入和准备读取；`readRuleInput` 向正式来源组合提供同一窄读，不开放HTTP新字段。独立C08 manifest继承实际规则必需清单的C04父引用，原评估输入引用留在唯一manifest正文；不把非C04引用伪造成工件父节点。一个冻结评估/运行沿相同身份重投，来源从其C11证据与监测快照读取，旧非文件证据缺真实登记身份时明确待来源核对。

C30先在原游标登记任务，之后按实际C08部分/完成结果接纳集合；核查补充与事实仍分别引用。恢复请求回执不代表业务成功；实际接纳位于原运行版本比较之后、游标/审计/成功回执登记之前。完整结果恢复消费公开agentTaskResultRef中的任务引用并核对真实结果，部分恢复必须选择实际partialResultRef。来源当前资格检查与RI共用原来源reader，不重复人工决定解析。

上述组件与部署组合证据记录于tasks；真实LLM、UI及全链实机验收仍未执行。

## 另一选项

将规则快照放入新版本 C11 评估准备，再由 C25 固定引用。该方案需要同时改变 C11 准备契约及其生产者，扩大本次接线范围；已有准备的规则事实缺失仍需明确版本分支。推荐方案 A 将规则冻结留在直接消费 C19 依据的原 C25 准备阶段。
