## Context

规划观察基线为 `7dadf884aba5acbf63352bc75b745864f6b6eb27` 加当前未提交工作树。工作树已有资料接入、解析与 UI 改动；本 change 不拥有这些既有改动。`add-agent-assisted-source-ingestion` 尚待最终核验与归档，实施前重新固定整合后的 base commit。

当前 runner 已有模型/领域工具交替执行的骨架，但没有独立 turn 身份；每次模型步重渲染 prompt，只恢复部分工具和最新拒绝反馈。预算以模型/工具调用次数和累计输入/输出/上下文逐项限制。RI-S57 另有总 token 直接用作单次输出的路径。不能仅调整 JSON 数字来实现用户定义。

术语与优先级采用用户 2026-11-08 的最终澄清：**turn 数主控，宽松累计 token 兜底；harness 逐 loop 防生成失控，重复工具另行防护**。以下数值是待批准的初始配置，不是已生效的生产设置。

## Goals / Non-Goals

目标：统一预算语义、保留跨 turn 对话、在恢复后继续同一执行位置，并使三类失败可分别解释、记账和验证。

范围外：调整正在运行的验收实例、改变业务模型、增加通用工具或工作流引擎、读取思维链、为每种任务复制一套 harness。MinerU、Embedding 和确定性 P/C 等不纳入 Agent 生成预算。

## Decisions

### D-01 层次、身份与调度

| 概念        | 边界                                          | 结束/推进条件                                              |
| ----------- | --------------------------------------------- | ---------------------------------------------------------- |
| task        | 一份冻结业务输入的完整语义任务                | 正式结果、明确失败或取消                                   |
| turn        | 调度器把任务及已有对话交给 harness 的一次执行 | 最终 assistant 输出不再请求工具；输出格式错误也结束本 turn |
| loop        | 一次真实模型请求及其 assistant 响应           | 响应完整结束，随后可执行工具                               |
| tool action | 宿主执行一个已登记领域工具                    | 返回观察或确定性错误                                       |

工具观察触发同一 turn 的下一 loop；最终候选的可修复校验拒绝触发下一 turn。普通工具参数错误作为观察反馈留在当前 turn；权限、来源资格、规则冲突仍终止。无业务工具的任务一个 turn 通常只有一个 loop。

`turnNumber` 独立于 Worker claim/attempt、候选版本和 action sequence。初次启动计第 1 turn；恢复活动 turn 不增加；最大 turn=3 意味着初次加至多两次打回修正。不能用 claim 计数替代，否则重启或短租约会误耗预算。模型/工具 action 继续沿现有全任务递增 sequence，增加 turn/loop 归属。

### D-02 任务双控与统一策略

新策略使用严格 `AgentTaskBudgetPolicyV2`（`schemaVersion: "2"`），保留精确模型/提示/工具引用，新增 `harnessPolicyRef`、`maxTurns`、`maxWeightedTokens`、`outputTokenWeight`。任务引用、启动/恢复命令继续使用既有公共引用，不增加客户端可自报预算。

三个双控字段共用 `AgentTaskLimitsV1Schema`，C08策略以其字段组成V2，RI-S57生成策略V2的budget以同一schema承载taskLimits并引用harness策略，避免为专用节点伪造工具策略。C08 V2保留原maxCandidates/maxObjects作为领域规模，以及maxConcurrentActions/maxWallClockMs/maxTransientRetries作为执行边界；不把旧累计字节或调用次数字段放进V2。旧V1类型及解析保持，新增无版本后缀的统一union供领域调用方消费。

累计公式：`chargedTokens = Σ(inputTokens + outputTokenWeight × generatedTokens)`。建议统一 `outputTokenWeight=4`，输入权重=1；它代表生成成本与循环风险的相对权重，不绑定供应商价格。数字来自冻结策略，初始 profiles 共用同一权重事实源。

- turn 数为日常主控，累计 token 是宽松的异常兜底，不是逐次请求的优化目标或常规配额。
- 每次真实模型请求都计数，完整重发的历史和缓存输入照计；缓存命中另外记录，不能让无限循环变得免费。
- 工具响应本身不虚构 token，用作后续模型输入时才计入；失败、打回、已实际发出的安全技术重试也计入。
- 新策略取消模型次数、工具次数、累计输入/输出/上下文分别封顶、累计字节数、纠错次数和补搜次数这些重叠预算；对应次数与原始输入/输出计数保留遥测。
- 候选/对象规模属于原领域定义；工具单次返回边界属于工具策略；端点载荷限制、已有并发/租约/取消和墙钟时限属于执行安全。保留这些独立边界，不用它们新增隐藏的模型/工具次数上限。
- 到达累计限额而尚无合格结果即终止任务；即使还在第 1 turn、每个 loop 都正常且工具各不相同，也不能继续。完整最终候选若在限额内（含恰好等于）返回，仍可完成确定性校验；若需新工具、模型或修正则终止。达到 maxTurns 的最后一次输出同样可以完成校验。

### D-03 初始预算矩阵

单位 K=1,024，M=1,048,576；均为**累计加权 token**，不代表上下文窗口或预先一次性预留量。

| 任务/profile                                | 最大 turns | 兜底 token | 难度依据/计量单位                                               |
| ------------------------------------------- | ---------: | ---------: | --------------------------------------------------------------- |
| 资料接入 `source-ingestion`                 |          3 |         1M | 一次冻结的资料整理任务，多文件/表格探索                         |
| 数据清洗 `data-cleaning`                    |          4 |         2M | 一个冻结清洗任务，分页、多对象和异常修正                        |
| 工序/机理知识编制 `knowledge-authoring`     |          4 |         2M | 一次编制任务，多证据组织与交叉校验                              |
| 评分规则编制（knowledge-authoring profile） |          3 |         1M | 一次规则编制；不新造任务类型                                    |
| 检索审阅 `retrieval-review`                 |          3 |       512K | 一个识别工作项，审阅已有上下文和有权限的补搜                    |
| 风险候选生成 RI-S57                         |          3 |       512K | 一个冻结工作项，专用生成，不新增工具探索                        |
| 辅助评分 `assessment-scoring`               |          2 |       512K | 同一风险输入的一次评估，全部需Agent判断的指标共用一个任务和预算 |
| 处置建议 `response-recommendation`          |          3 |       512K | 一个已登记建议任务，措施约束组合与解释                          |
| 校准建议 `calibration-suggestion`           |          3 |       512K | 一个偏差分析任务，多历史证据比较                                |

以上限额故意留有余量。已有小型资料接入记录约 `10,208 input + 2,738 output`，按权重4为21,160；既有清洗记录约 `59,445 + 3,126`，加权为71,949。它们仅说明不能把几千输出当作完整任务预算，不能证明大型任务需求。1M/2M允许较多正常循环和上下文重发，同时给“每次都正常、始终不收敛”设置有限终点。

不按模型大小自动改矩阵，不按实时消耗自动扩额。用真实验收分布复核；调整只发布新 profile 版本，旧任务不变。先观察是否存在正常成功任务经常触及兜底，再定下一版，不以本轮少量样本声称数值已校准。

辅助评分的任务粒度沿现有 `risk-assessment/agent-assisted-scoring` AS-R1/AS-R2：同一次冻结评估中，所有已配置判断准则的指标一起交给一个Agent任务，完整候选覆盖该集合；客观指标按确定性规则评分。512K是整个任务跨全部turn/loop的累计额度，不是每个指标各有512K，也不覆盖整个工程内其它风险输入的评估。`PostgresRiskAssessmentEngine.#scoringContext` 一次构造完整判断指标集合，`materializeAssessmentScoringCandidate`/`validateAssessmentScoringCandidate` 校验全量覆盖；本change保留该行为。

### D-04 单 loop 生成保险丝

新增统一 `AgentHarnessPolicyV1`，固定于任务预算策略引用；所有任务/profile 使用同一版本，初始 `maxGeneratedTokensPerLoop=131,072`（128K）。每个 loop 从0开始，不累计一个 turn 内所有输出，也不加本次输入 token。新 turn 的首 loop同样从0开始；恢复同一个未完成请求不能借重置来重发。

保险丝限制一次响应的**全部生成**：思考、最终回答和工具参数。完整响应结束前一直有效，不能收到第一个正文 token 就解除。只有端点确实暴露 reasoning 数量时才记录该数字，不保存思考文本。

执行上限 `O = min(端点单次生成上限, 131,072, floor((任务剩余额度-I)/4), 端点剩余上下文)`，其中 I 是完整请求输入的精确计数或登记的保守上界。当前 MiniMax 部署如只允许16,384，本次仍最多16,384；端点上限只能根据后端实际能力另行登记，不随harness的128K自动扩大，也不能把任务1M直接填入最大输出。端点自有上限不等于 harness 数值。

128K为统一harness层的独立保护上限，不预先占用或承诺提供该生成量。例如512K任务在首个loop携带16K输入，按输出权重4最多剩124K生成空间；实际请求还须取端点窗口/生成上限的较小值。后续loop和turn继续扣除任务已用累计额度，harness自身计数仍每loop重置。

达到生成限额且未正常结束时不接受截断内容，终止任务；命中任务余额、harness保险丝或端点长度限制分别标记原因。正好在上限正常结束的完整响应可以校验，但无合格结果且任务累计限额已耗尽时按 D-06 终止。没有额外 loop 数、模型调用数或工具调用数限制。

### D-05 端点规格、usage 与可观测性

在模型部署 DTO 中登记 token 计数方式、生成参数及覆盖范围、输出 usage 是否已包含 reasoning、取消能力；模型窗口、单次生成/载荷上限、deadline/idle timeout 仍属于部署。网关使用真实协议封装（含Schema与工具输出函数）计数，不能以 messages正文当完整输入。llama.cpp 复用现有 tokenize 能力；网络端点使用明确登记的计数/保守估算，不假造精确 tokenizer。

统一 usage 增加 `reasoningTokens?` 数字与计量质量。若 completion 已包含 reasoning，就对 completion加权一次；若后端分列且不包含，则生成量为可见输出加reasoning；无独立数据时记录未知，禁止猜测为0。剔除 reasoning 正文的现有规则继续有效。

非流式请求无法在每个隐藏生成 token 上做本地实时中断。通过端点可执行的生成参数限制，配合现有 AbortSignal、总超时和流空闲超时；端点参数仅覆盖可见输出时明确注明保险丝对隐藏思考的覆盖不足。关闭HTTP连接不代表服务端已确认停止，不新增“必须完全可观测才准启动”的门禁。

### D-06 原子预留、结算与失败

在现有 `reserveAgentBudget`/`settleAgentBudget` 收敛一份双控算法，C08和RI-S57都调用它；不在每个领域步骤复制公式。

1. C04先耐久保存请求/意图；C03锁原任务及有效租约，按稳定 turn 身份原子启动 turn，按精确 loop/action身份预留 `I+4×O`。
2. 只有预留成功才能请求模型。任务内生成串行，工具沿既有白名单/并发执行规则；并发租约不得竞争消费同一余额。
3. 先耐久保存剔除思维链的响应、assistant业务内容与工具观察，再在同一事务提交 action、实际用量、执行游标和审计。释放未用预留；重复回执不重复扣账。
4. 没有可靠 usage 时，保守结算该请求已预留上界并标记 `reserved-upper-bound`；已有可靠输入或输出部分可以分别使用，其余保留上界。不能把未提供用量的成功/失败记为0。迟到的可靠收据可幂等补全同一记录，不复活已终止任务。
5. 超过累计 token 上限即失败；恰好达到上限时，仅允许已完整返回的最终候选完成确定性校验，合格则成功，否则终止。不能再执行新的Agent工具、模型或修正；失败候选保留供人工查看。预留上界不等于实际消耗，不能仅因一次预留暂占余额就宣布已经耗尽。
6. 任务余额不足发下一次完整合法请求时，调用前预算失败；若上游超出预留，如实记录已发生超额后失败。保险丝中断不自动重开turn。效果不确定保留 `AGENT_ACTION_UNCERTAIN`，不盲目重发。

技术重试保持原逻辑loop；只读取已有回执时复用原action，不产生新用量。确实允许重新发出请求时创建带原action关联的新attempt行动和sequence，单独预留/结算，原失败行动及消耗不覆盖；遵守既有“证明未执行或稳定幂等回执才可重放”的规则。租约恢复不算新模型请求；只有发生真实请求才有新消耗。

### D-07 对话耐久化与协议选择

复用现有结构化 `tool-request`/最终候选 outcome承载 assistant行动；不新增原生tool-calling port，不扩成开放式agent，也不把 `emit_result` 输出函数当业务工具。逻辑对话保存 assistant结构化JSON及user/environment工具观察，继续用既有system/user/assistant消息协议，完整表达“模型→工具→模型”。

新增严格 transcript entry：`sequence、turnNumber、loopNumber、kind、contentArtifactRef、actionId?、relatedSequence?`；kind限定task-input/assistant/tool-observation/validation-feedback/context-projection。每个条目一份有界C04工件，task行只保存执行游标和当前投影引用，数据库追加式索引保存条目引用。不把无限历史塞进1MiB单工件或每次重写整份transcript。

工具请求与结果通过action/relatedSequence关联，模型返回必须保存实际可公开assistant业务内容，不能只留下rawResponseRef。下一次请求在原对话追加观察，候选打回追加完整结构化校验。未变化的system/schema/工具定义保持稳定前缀；动态预算和进度放后缀。缓存只是可观测收益，不承诺后端命中。

### D-08 上下文投影与恢复

按部署可用输入窗口（扣除本次最大生成与协议开销）、载荷和消息数约束生成投影。达到其中任一容量的80%时整理，目标压到60%以内；这些是上下文组织参数，不是任务token预算。

第一版采用确定性整理：保留冻结目标/业务约束、最新候选和未解决反馈、最近4个完整loop交互、实际工具进度与证据定位；更早已完成工具正文按结构化摘要及原资料/页/段/工件引用表示，旧候选保留精确引用。被省略正文经已有获权领域工具重新读取；不开放通用工件读取给模型。无法由现有领域工具重新定位的必要证据必须保留，不能只给模型不可用的工件ID。

不增加模型摘要调用，不保存思维链，不删除原始历史。投影规则及输入条目范围耐久保存后才被请求引用；恢复读取当前投影和后续有界分页，不能每loop扫描全任务历史。若必要内容仍无法容纳，返回上下文组织失败，不悄悄扩大窗口或丢证据。压缩不减去已用任务token。

### D-09 重复工具保护

参考固定SHA的OpenHands机制，具体证据见 `references/research/agent-loop-budget-and-tool-guards.md`。OpenHands把重复动作/观察、重复失败与交替循环单独检测；其步数并不等于本项目turn，金额预算也不能直接换算token。本方案只借鉴短窗口、内容比较、一次纠偏和明确停止。

统一harness策略初值：最近20条**工具交互**；相同调用+相同观察连续4次为无进展；同工具同规范参数同错误连续3次发一次纠偏，第4次仍失败即终止；周期2或3的完整交互重复3轮为短周期循环。对成功但无进展/短周期首次命中也给一次纠偏，下次工具请求若继续同一模式则拦截并终止。检测结果与已发纠偏标记耐久保存，窗口有界；这些是行为模式阈值，不是总工具次数上限。

调用身份为工具精确版本+服务端解析的规范化业务输入，JSON键排序，数组顺序按领域语义保留。排除框架请求ID、追踪ID和非业务生成时间；**保留实际测量时间、游标、来源版本等业务字段**。观察比较领域结果/错误码/分页进度，忽略传输日志时间，不比较自由解释或思考文本。复用现有规范序列化，直接比较有界投影即可，不为此引入新hash门禁或依赖。

不同页、不同对象/输入版本、真实状态推进不算重复。同名工具不等于相同调用。自动反馈、context投影、换turn和Worker恢复不清空计数；有证据的进展才结束对应无进展模式。人工改变业务任务目标应创建新任务而非给旧输入偷偷换范围。实际工具读权限、写入幂等与人工确认保持。

### D-10 版本、持久化与迁移

- 保留V1 policy/ledger解析及执行语义，新版本走V2；不能给旧JSON加默认值后悄悄改变约束。统一入口使用按schemaVersion判别的union。V2 ledger增加startedTurns/weightedTokens/计量质量，原始计数保留。
- task表增nullable执行游标JSONB：turnNumber/loopNumber/phase/lastTranscriptSequence/currentProjectionRef/guardState；新任务有严格V2解析，旧任务保持null。phase限定awaiting-model/awaiting-tool/awaiting-validation/turn-finished。
- action表增nullable turn_number/loop_number；新增transcript索引表，外键任务，唯一(task_id,sequence)，只保存类型、关联和工件引用。沿现有TransactionUnit与命令审计，不建立第二套事实审计或队列。
- 创建向前增量迁移，不重写已有migration或历史预算。先部署可读双版本的程序，再发布V2策略；V1活动任务仍按原策略完成，不中途升级，不复活终态。
- RI-S57在原生成状态/工件中增加同版本预算状态、turn和对话引用，通过共享计量函数推进；不为它再创建一份C08业务任务或重复台账。

RI-S57现有结果登记只有完成后的追加式结果，不足以保证调用前原子预留。因此在同一C22 adapter内新增 `RiskCandidateGenerationExecutionStoreV1` 窄端口，包含read/reserveLoop/settleLoop三个类型化操作，统一使用原TransactionUnit上下文。新增 `business.risk_candidate_generation_executions`：主键(project_id,execution_id)，保存原commandId、工作项/冻结上下文与策略引用、V2 ledger、turn/loop/phase、C04对话/输入/响应引用及CAS version。execution_id沿原生成命令身份稳定派生，修正继承原身份；有进行中请求但不能证明其结果时按不确定行动停止。RI-S57无工具，一个turn一个loop，条目引用按turn有界；正文仍在C04。该表只承担原专用节点运行预算，不增加候选复审、结果类型或工作流状态机。

C08 V2 ledger的原始used/reserved继续沿现有usage形状记录输入/输出和调用统计，新增startedTurns/usedWeightedTokens/reservedWeightedTokens/计量质量；所有字段由同一结算函数推进，客户端不能分别写入。调用方通过统一预算上下文获得可请求输出额度，不再读取旧maxContextTokens推导V2额度。

### D-11 接入点与职责

Core拥有策略/usage/预算算法、transcript DTO与状态转换；Worker拥有统一harness、上下文组织与工具保护；adapter拥有数据库原子状态、模型协议计数和取消；领域步骤只渲染初始业务输入并消费类型化结果。

接入范围：资料整理、清洗、知识编制、评分规则编制、检索审阅、评分、处置、校准和RI-S57。评分规则的生产注册仍按原实际可用性，不为新预算功能捏造已接通能力。删除领域prompt中的剩余模型/工具次数，以及资料整理恢复SQL将maxToolInvocations当LIMIT的耦合，改用现有稳定游标分页。

任务只读详情在原权限内展示已用/最大turn、累计加权token/兜底限额、输入/输出原始用量和计量质量；技术详情展示loop/工具次数和失败类别。普通用户主视图先看turn进度与结果；token标为保护上限，不新增配置表单、完整transcript或thinking面板。旧任务如实标旧策略。

### D-12 错误、权限、审计与验收

任务预算沿 `AGENT_BUDGET_EXHAUSTED` 加稳定reasonCode：turn-limit/task-token-limit；harness新增闭合错误 `AGENT_LOOP_GENERATION_LIMIT`、`AGENT_TOOL_LOOP_DETECTED`；端点上下文、长度与超时沿ModelGateway错误并保留来源，不靠字符串文案判定。最终状态仍使用现有terminal-failure/cancelled，不扩成第二状态机。

每次turn开始、预留/结算、候选打回、投影提交、纠偏/熔断与终态沿既有C03审计。权限在新资料读取与结果提交入口检查，任务历史/投影继承原工程和来源范围；不返回正文、密钥、内部租约或思维链。

行为验证必须覆盖：多loop一turn、打回新turn、恢复不增turn、成功最后turn、不同工具一直正常但累计耗尽、跨loop不误触单loop上限、单生成超限、重复与交替循环、分页不误报、未知usage保守结算、reasoning不双计、迟到回执幂等、历史V1读取与V2新任务，以及RI-S57大任务预算/小端点上限。复用已有测试，只有新边界补少量参数化用例，不断言提示词或完整错误文案。

## Risks / Trade-offs

宽松token限额意味着不收敛但不重复的弱模型可能消耗较多资源，这是用户明确接受的兜底职责；turn上限不能独自限制第1turn中的这种流程。默认数值仍需真实验收校准。缓存输入照计会增加长对话的逻辑用量，但口径稳定、后端无关。

无可靠usage或服务端取消确认时只能保守记账并本地停止后续动作；不能保证远端立即释放GPU。确定性投影比模型摘要简单可靠，但不能保证保留所有措辞，必要业务约束与证据必须受保护。旧/新策略并存增加短期解析成本，避免改写历史后才能考虑清理旧执行分支。

## Migration Plan

先确认本方案参数与语义；随后完成前置资料接入change收口并固定实际base；实施共享契约及迁移→网关和统一harness→各调用方→配置与只读显示→最小回归及真实模型取证。策略激活单独沿获授权部署流程，不能用修改示例文件冒充实例已启用。

用户已批准方案，进入实施与回归阶段。真实模型验证、性能取证和可见UI验收分别记录证据；verification在实现检查点固定后生成。从验收记录里的当前步骤恢复，不重复导入既有资料。

## Open Questions

无阻塞性设计缺口。用户已批准预算矩阵、输出权重4及D-09阈值；辅助评分与RI-S57累计额度均为512K，统一单loop保险丝为128K。端点隐藏思考覆盖能力须以部署实测记录，示例配置不代表当前实例已激活。
