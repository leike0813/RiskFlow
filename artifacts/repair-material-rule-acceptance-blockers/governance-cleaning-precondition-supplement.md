# 治理准备的资料清洗前置补充

状态：用户已明确批准“调整A，复用原清洗流程”。原治理准备补案A继续有效；本文闭合实现中发现的C15前置缺口。

## 已证事实

- 原补案的准备绑定已能在真实空库中，沿原HTTP提交 `indicator-system`、申请复核、由当前经理作C07决定并发布。没有模型、完整工程绑定或检索数据集，未登记Agent任务。证据：`/tmp/riskflow-governance-empty-http-media.log`。
- `process-model` 的提交同样是确定性操作，但它的候选包必须引用真实 `preparationSnapshotRef`。C17的 `checkEvidence` 先读取C15准备快照，再核对其中保留的来源段。缺快照不能提交，更不能发布。
- C15的生产写入口只有 `engineering-data.identification-preparation` 和 `engineering-data.complete-identification-preparation`。前者启动真实 `data-cleaning` 任务，后者在原任务成功后冻结快照；现有任务必须经过模型候选和确定性校验。
- 原补案只启用治理动作，未启用上述C15入口和对应Worker模型步。因此“没有模型运行即可首次发布process-model”的验收前提不成立。测试fixture直接完成任务的方式不是生产通路，不能用来补实机证据。

生产依据：`packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts` 的 `govern`、`checkEvidence`、`readExactPreparation`；`packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts` 的 `freezeIdentificationPreparation`、`completeIdentificationPreparation`、`#finalizePreparation`；`apps/worker/src/engineering-data/cleaning/runtime.ts` 的真实模型步。

## 方案A：准备阶段允许先完成原资料清洗（推荐）

复用原C15/C08流程，生成真实准备快照，再继续原C17/C07/C16提交、复核、发布。导入和发布本身仍不调用模型；只有资料清洗按原预算调用已批准的MiniMax服务。

部署输入：在已有每工程 `governancePreparationBindings` 条目增加 `enableSourcePreparation`，布尔值，默认 `false`。不新增业务HTTP、进程角色、数据库迁移或依赖。

- `false`：保持已批准的纯治理阶段；没有清洗入口或清洗任务，支持评估配置及已有合法准备依据的治理。
- `true`：启动前精确核对该工程cleaning策略引用的模型、能力、秘密及harness（策略有则必须匹配）。以找回策略实际引用的旧批准模型为准；当前候选解析为 `minimax-chat-acceptance@flash-20261029-r2`，不借另一个function-call部署替换精确引用。预算按原cleaning策略冻结，不挪用本次独立规则编制预算，具体运行候选仍按D-10审阅。
- 只增加已有 `engineering-data.identification-preparation` / `complete-identification-preparation` 的接线，以及相应任务读取和原C15模型步。准备绑定本身仍不能创建知识编制、工程规则编制、识别、评估或检索构建任务。直接Agent启动入口保持未启用。
- 基础API与Worker通过原延迟绑定接入同一真实C15存储；模型runner只领取该工程登记的 `data-cleaning` 任务，不能领取其它工程或任务类型。与既有来源理解配置并存时复用同一任务注册表与读面，避免覆盖。
- 清洗失败、预算耗尽或服务不可用保持真实失败；不能用保留全部段的假清洗结果继续。完成后按原人工完成命令取得真实快照和工件，再以原治理命令办理候选。
- 原完整宿主的模型、检索数据集和发布要求保持。原件、资料解析、采用、账号、权限、历史任务及发布事务保持。

顺序：当前工程真实解析 → 原C15冻结/清洗/完成 → 已审核合成基础包绑定该工程真实来源与快照 → 原治理提交/复核/发布 → 使用真实发布引用配置完整宿主 → 可见Chrome继续A08。

### 文件与最小验证

在IP-04既有补案允许集内扩展：

| 文件 | 变化 |
| --- | --- |
| `packages/adapters/src/deployment/schema.ts` | 准备绑定布尔字段及默认值 |
| `scripts/deployment/start.mjs` | 开启时校验/加载原模型与秘密；API和Worker接入同一C15存储及有界runner |
| `scripts/deployment/composition/governance-preparation.mjs` | 治理与C15准备的窄端口、任务读面和原模型步复用 |
| `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`及原同名测试 | 为内部执行存储增加可选领取范围，按任务类型和工程在分页前筛选，落实已批准的Worker范围；未指定时保持原行为 |
| `scripts/deployment/entrypoints.test.mjs`、`material-domain.test.mjs`、`packages/adapters/test/deployment/config-operations.test.ts`、`policies-readers.test.ts` | 原测试中验证默认不开启、缺模型拒绝、真实任务及治理发布和权限边界 |
| 当前design、implementation-plan、tasks、部署delta spec及部署文档 | 将“首次process-model无需模型运行”修正为“先完成原C15；治理导入与发布不依赖模型” |

先验证默认纯治理和评估配置原用例保持；开启却缺模型时启动失败，不能登记任务。再以真实PostgreSQL与原HTTP核对C15任务身份、冻结来源、失败不发布及完成后原治理。自动化模型替身仅验证接线，实机必须使用上述真实MiniMax服务并保存原响应、预算、校验、快照、C07决定与发布引用。最后在可见Chrome展示当前工程真实工序及A08会话。

## 方案B：新增已审核工序包的确定性直接导入契约

另行设计识别知识包来源类型，使人工审核来源可绕过C15清洗快照并接受不同的确定性资格校验。需要同步包Schema、证据读取、校验绑定、发布读取与历史消费端，范围明显大于方案A，不能仅删掉 `preparationSnapshotRef` 校验。此方案尚未设计或实施。

## 审批原因

当前已批准补案明确“准备阶段只启用”治理操作，并要求无模型运行的process-model首次发布。方案A增加一个公开部署字段和原C15阶段能力，改变这项阶段限制。依照当前change的D-10及施工图§7，需要先明确批准本调整；原补案批准不能代替此决定。服务切换和每项真实C07发布仍分别按原边界办理。
