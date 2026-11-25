# 运行核查补录与纠正方案（2026-11-11 已批准）

本文件补齐已批准运行上下文方案中的恢复持久化接缝，沿同一 change 的 IP-01/IP-07/IP-10～IP-12实施。用户已于2026-11-11采纳并授权更新施工图、继续实现；批准不代表待实现任务完成，正式 I1 仍须在真实等待、补录和恢复取证后才注册完整路径。

## 已核实的约束

1. `IdentificationGraphWorkPlanBodyV1` 内嵌完整输入快照。C24 的 `readExactInput` 同时读取原快照与工作计划，并要求两份正文相同；直接把补录核查写进原输入快照会破坏该约束。重新做 I1 又会重新选择规则和资料，与已批准的恢复语义冲突。
2. `IdentificationGraphWaitingV1` 只有知识准备、检索 Agent 和人工复核三类；`IdentificationGraphResumeCauseV1` 只有 Agent、人工复核和技术恢复。没有实际核查等待与补录恢复分支。缺项若只令 C21 的 `checkRules` 返回 false，C24 会记业务失败，不能成为可补录的业务等待。
3. V2 核查只有结果和证据，没有纠正关系。先登记 `unknown` 或 `unsatisfied` 后，再追加同对象/空间/时点的 `satisfied`，现有算法会永久报冲突；按最新覆盖又违反精确引用与保留冲突的要求。
4. 规则里的 `target` 目前仍是登记标识字符串。服务端可精确解析已有节点、装备及构件标识；缺失或有歧义时，尚无运行端口保存用户选定的真实对象。
5. `record-manual-check` 命令、JSON核查列和索引已经存在；正式 writer、HTTP接线与 file/manual/interface 的完整证据验证仍待实施。此项属于原计划，不另开审批或迁移。

事实来源：

- `packages/contracts/src/project-rules/index.ts`：`ManualRuleCheckV2Schema`、`ProjectRuleRuntimeContextV2Schema`、`RuleCompilationCommandV1Schema`。
- `packages/contracts/src/workflows/index.ts`：`IdentificationGraphStateV1Schema`。
- `packages/core/src/identification/graph/{schema,ports,service}.ts`：内嵌快照、等待与恢复原因。
- `packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts`：`readExactInput` 的快照一致性检查。
- `packages/adapters/src/project-rules/postgres-project-rule-store.ts`：`prepareRuntimeSnapshot`、`readRuntimeRules`；当前无核查 writer。
- `apps/worker/src/identification/graph/{graph,runtime}.ts`：`stageI3`、`waitFor` 和恢复资格检查。

## 已批准的契约

### 1. 以追加事实保存运行核查补充

在 contracts/project-rules 唯一声明 `ProjectRuleRuntimeSupplementV1`：工程、原输入快照引用、可选上一补充工件引用、补充成员，以及服务端形成的登记人/时点。每个成员明确固定原 scope/release/rule、实际 subject/空间、选定 targetRef 和新增 checkRefs。

补充正文写入既有 C04，引用保存在既有运行状态的可选 `projectRuleSupplementRef`；以 C03 原子提交补充工件登记、游标、审计和恢复回执。使用现有 JSON 状态正文和工件存储，不新增数据库表或迁移。

原输入快照、工作计划、规则/资料清单和适用性保持原样。C21/C22及后继消费者通过同一领域解析函数消费“原快照＋精确补充引用”，模型上下文和结果父工件包含实际补充工件，历史可逐次重放。读取不从当前目录或新核查记录自动扩张。

补充成员只能指向原清单中的真实规则/context。已绑定对象不能换成另一个对象；原缺失绑定可以明确选择一个经服务端窄读验证、且满足原规则目标声明的实际对象。不存在、越权或不符合声明的对象不能靠补充绕过。

### 2. 核查等待与显式恢复

在唯一 WaitingRef/ResumeCause及C24内部联合中加入规则核查分支。等待保存原输入快照及受影响工作项；恢复请求只提交精确待补充成员与真实核查引用，服务端形成上述补充工件，不接受客户端上传结果或判权快照。

I3在启动相关Agent前检查该工作项实际消费的context；有其它已就绪工作项时先推进它们，全部剩余工作项都缺核查时才等待。不把一个工序拆成额外Agent任务，不以失败重试代替业务等待。

恢复按当前用户/工程/空间权限、预期运行版本、原等待和原规则清单复验，只追加明确选中的真实引用。保留原运行、检查点、任务身份及已耗用预算。公开状态和返回类型沿现有HTTP、SSE与UI读取，不新增人工审批。

### 3. 核查纠正显式引用旧记录

V2核查增加可选且有界的 `supersedesCheckRefs`。这是人工登记的一次纠正：旧记录保留，新记录明确指向要纠正的精确旧版本，并记录操作者及理由。不得使用时间排序推断纠正关系。

服务端只允许纠正同工程、规则发布/规则版本、真实对象、空间和观测时点的既有记录；拒绝不存在、跨对象/范围、循环或重复的纠正关系。多条独立有效记录仍存在不同结果时继续报冲突，不能自动选一条。

运行就绪只在本次冻结或显式补充选中的引用集合内处理纠正关系。未被该运行接纳的新纠正记录不改变旧结果；新运行读取全部匹配记录后按同一关系确定有效记录。旧V1和无纠正关系的V2按原语义读取。

## 文件与验证

已同步 design D-07/D-08/D-12、相关delta specs及IP-01/IP-07/IP-10～IP-12。沿既有允许集修改，不引入依赖、模型、预算或审批：

- `packages/contracts/src/{project-rules,ports,workflows}/index.ts`：唯一补充事实、核查纠正、等待与恢复联合。
- `packages/core/src/project-rules/{ports,service,validation,index}.ts`：精确补充解析、纠正关系及冻结就绪；识别context/graph/candidate-finalization与既有RA消费者共用结果。
- `packages/adapters/src/project-rules/postgres-project-rule-store.ts`：真实核查writer、精确记录读取与纠正校验；既有C24、上下文和评估适配器传递补充引用。
- `apps/worker/src/identification/graph/{graph,runtime,composition}.ts`：工作项门禁、真实等待和原任务恢复；RA沿既有对应模块消费。
- `scripts/deployment/composition/{identification,project-rules,assessment,risk-flow,api-ports}.mjs`、`apps/api/src/{app,http,operations,index}.ts`：正式窄读、命令和恢复接线。
- 既有工程规则/监测UI与API客户端：显示缺项、提交真实核查和明确纠正、按当前运行版本恢复。

扩展现有规则核心/PG、C24/C21/C22、Worker、部署、HTTP和UI测试，取得以下可观察证据：

1. 缺项成为真实等待；其它无依赖工作项可以继续；原Agent任务和用量不变。
2. 补录不改变原输入快照、工作计划、规则/资料发布、适用性或检索成员；错误context/target/checkRef被拒绝。
3. `unknown`或`unsatisfied`可以通过明确纠正形成新的有效结果；并行矛盾纠正仍阻断，旧运行不被新记录自动改写。
4. 核查与补充登记、审计、回执任一步失败整体回滚；同键重投幂等，异载荷冲突，撤权拒绝。
5. file/manual/interface证据均能定位真实登记记录；不存在的recordKey、错误来源及跨工程记录拒绝。
6. 正式I1在真实PG/C04/C06组合中生成V2；正式等待→补录→原运行恢复取得宿主证据后，才注册完整路径并勾选对应任务。

本轮已实现并测试的I1生产者、逐context冻结核查读取作为本补充的基础；它们不等同于上述恢复流程已完成，也不替代逐步实机验收。
