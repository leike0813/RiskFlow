# Flash 默认模型切换与第二轮真实验收

2026-10-30 r10/r11 验收完成，**12/12 tasks 完成**。当前核验结论为 **PASS_WITH_QUALITY_LIMITATIONS**，可按已批准流程归档。真实失败、缺资料路径与补资料成功分别保留，不把原 identify-and-assess 父运行称为成功。

最新[机器证据](evidence/scoring-and-parent-recovery-20261030-r10-r11.json)及外部目录 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r11-scoring-evidence-dedup/`。当前正式进程见 `activation-v3.json`；模型、策略和数值预算保持原冻结值。下文 r9 及更早批次是历史诊断。

## 最终核验

| 维度 | 结果 |
| --- | --- |
| 完整性 | 12/12 tasks；九个 delta 的十二项 Requirement 与主规格逐项一致；本机三能力、处置建议、清洗、检索、识别、评分、正式评估和预警分别有真实证据 |
| 正确性 | r10 五工序完成，17 组复核通过 1、拒绝 16，正式风险 1；r11 显式补资料后完成真实 Flash 评分、确定性 P/C、矩阵和四条预警；同命令重放不重复调用或记录 |
| 一致性 | 复用原 LangGraph、C03/C04/C06/C08/C11/C19/C25；无新依赖、迁移、预算扩张、旧终态重置或人工决定覆盖；默认模型保持 Flash |

没有本 change 范围内的 CRITICAL 项。质量 WARNING：原现场证据不足时，Flash 仍可能把适用性分类和静态机理当作现场充分依据；当前自动接受策略仅校验结构、引用及已声明的覆盖，不能证明语义充分。正式工程启用前，需甲方复核样本及准则，并单独批准是否对该类评分强制人工复核。合成样本不证明真实工程准确率。全量主规格 strict 的五个既存长正文失败仍保留，未声称全仓 strict 通过。

### 真实识别与父恢复

r10 五个检索审阅任务完成，五工序 I5 全通过；可见 Chrome 逐组读正文并决定通过 1、拒绝 16，I9 completed，待复核零，形成 1 条正式风险。模型仍存在风险源为记录/机理编号、压力与自稳能力量纲不清、因果关系不当等问题，通过比例不作为准确率。

连续决定触及原有界重试上限，原决定保留，沿公开 transient-recovered 恢复。父图自动建立唯一评估子运行，首次评分请求因重复字段证据膨胀在 input quota 前失败；旧任务未调用成功、没有评分响应。随后修复父图将 completed 子运行的历史 reviewTaskRefs 误投影为等待的问题，并将实际等待集合纳入推进身份。原父运行最终 result-summary/terminal-failure，正确聚合 A3:AGENT_BUDGET_EXHAUSTED；未伪造其成功。

### 评分输入、负例和补资料成功

六个字段重复的 72 份来源定位去重为 12 份共享定位，逐字段可完整还原，其他事实不删减。真实模型步隔离渲染从 37110 降至 23892 字节，原 32768 token 上界、65536 字节、1 次模型调用预算保持。

r11 第一次新评估真实调用 Flash（输入 6586、输出 609 token），模型提出 stable/2 分，但引用为静态机理及适用性分类；不足以证明现场状态。之后因发布映射所需 construction-log/support.facePressureKpa 缺失终止，没有正式评估记录。该负例完整保存。

通过现有公开准备接口，显式补充此前已登记的完整岩体合成施工日志 `s_59e61bbf2381cd0c4ea66432f019339f@1`：同工程修订、同空间，包含 126 kPa 开挖面控制压力、完整坚硬岩体及自稳良好等描述。原风险事实保持，新准备、新命令、新运行，不将较宽授权里的其它资料自动当作证据。

新评分任务原响应 model=`MiniMax-M3.1-Flash`、finish_reason=`tool_calls`，输入 6756、输出 277 token，1 次调用、零工具/修正/重试。模型按真实提供的合成现场段给地层自稳指标 stable/2 分，并引用该段。准则 requireReview=false，按原策略自动接受；本次没有人工评分裁决，人工识别决定与评分接受分别记录。

正式记录 `risk-assessment-record-b5f0468b02f4255d7e7a90eaf72cfffe7d16965d98d14f9fd3dcacf355f41193@1` 仍引用 r10 的标准化风险。开挖面压力 126 kPa 依规则得 4 分，地层 LLM 评分 2 分，P=4×0.6+2×0.4=3.2；沉降 6.8 mm 依规则得 C=2；矩阵映射为 level-3。记录含单项候选、接受集、模型任务、原证据、适用性、规则/权重/矩阵和审计引用，形成四条预警。新 assess 父运行 completed，重放仍为一条正式评估、一模型调用。没有本次新处置建议，不声称执行反馈已验收。

### 工程检查与可见页面

- 六文件整批 200/200；最新评分引擎 50/50、父图全套 59/59，最后等待身份变更后的相关 8/8；批次重叠，不累加为全仓覆盖。
- 最终 `NODE_OPTIONS=--max-old-space-size=12288 pnpm build`、相关四文件 ESLint/Prettier、git diff --check 和本 change strict 通过。保留既有 chunk 提示；全量主规格此前 42 通过、5 失败，本轮未机械重跑。
- `visible-identification-final-v2.png`、`visible-formal-assessment.png`、`visible-supplemented-scoring-task.png` 展示真实识别、P/C/矩阵、原始候选、自动接受与模型用量。生产切换期间的会话读取失败和早期加载截图保留，成功截图来自就绪后重新加载。
- 未提交 Git、安装依赖、启动开发服务器或做禁网/GPU验收。浏览器保持可见。

### r8 原因与 r9 验证入口

[r8 机器证据](evidence/parent-recovery-revalidation-20261030-r8.json)：五工序中一项完成、四项失败，两个复核决定通过一组、拒绝一组，一条正式风险已成立。父图建立评估子运行，A0 首次失败；精确授权回读 `first-assessment-authorization-cause.json` 证实 context.causalRunRef 是识别子运行，与准备载荷的父运行不一致。相同原命令及旧 issuedAt 在父作用域重放成功，子原因对照返回 AUTHORIZATION_DENIED。未复活旧评估终态。

事件消费者在原来源权限复验后，用已经解析的父运行进入既有 authorizationScope.run，再执行父运行入口；不扩大空间、来源、能力或预算。A0 透传冻结结果的原 ModuleError。新交接回归先重现授权拒绝；修复后评估 runtime、部署父图组合和生产入口三文件共 136 项通过。补充 C03 冲突后同运行恢复的四项回归通过。最终构建、相关 lint 与格式通过。

r9 十三组候选已在可见浏览器决定两组通过、十一组拒绝；清单冲突发生后仅前四个拒绝成功登记，九组仍待验收。原终态保留，不继续该批次评估。

## 2026-10-30 父流程恢复与 r7/r8

已修复：风险事件在父运行可重试失败时只登记事实，技术恢复负责重启节点；事务内业务冲突跨 C03 包装保留分类，节点遇到冲突直接退出而不写失败覆盖胜出状态；连接故障不再误分类为业务冲突；图调用保留已知持久层错误。真实 C03/C04/PostgreSQL checkpointer 集成套件最终 58/58 通过，包含两条交错风险及重复事件、版本/登记/回执冲突与连接失败。检查点写失败后的对账恢复仍通过。

[r7 机器证据](evidence/parent-recovery-revalidation-20261030-r7.json)：五个工序生成阶段完成，16 组可见浏览器复核通过一组、拒绝十五组，识别 I9 completed，正式一条风险与事件。该合成小样本的复核通过比例不是准确率；候选有风险源字段、因果关系和现场证据问题。父运行终止原因为 entry-identity-mismatch，未创建评估子运行。此前错误分类修复不能冒称该批次整链通过。

实机定位发现逐风险评估命令另行计算 entryIdentity，未复用评估入口使用的 workflowEntryIdentityFor。先增加跨模块身份回归，两场景均失败，修复后八项相关回归通过。当前 r8 目录为 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r8-assessment-entry/`，正式进程见 activation.json，模型/策略/预算与已完成清洗快照保持。

生产构建使用 `NODE_OPTIONS=--max-old-space-size=12288 pnpm build` 通过；默认 4 GiB 堆构建曾内存耗尽。相关 lint、格式和 change strict 通过。九个 delta 中原八个保持匹配，父恢复 requirement 已合并主规格；全量主规格 strict 仍为 42 通过、五个既存长正文失败，不能声称全量 strict 成功。

## 2026-10-30 r5/r6 语义、清洗与复核接续（历史批次）

当前机器证据为 [r6 结果](evidence/i8-recovery-revalidation-20261030.json)；[r5 结果](evidence/semantic-v2-revalidation-20261030.json) 保留最初竞态和全部失败。外部目录分别为 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r5-semantic-v2/` 和 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r6-i8-recovery/`。下文 r4/r3/r2 为历史结果。

| 维度 | 当前核验 |
| --- | --- |
| 完整性 | IP-01–03、05–11 完成；IP-04 仍缺父流程恢复和本批次评估终态 |
| 正确性 | 五份清洗资料可用并形成正式准备；五项新上下文语义保真；I5 错误可读；复核正文可用，错版本/跨运行/撤权拒绝；I8 恢复后正式入库两条风险 |
| 一致性 | 继续使用 C03/C04/C06/C07/C08、LangGraph 和原模型网关；原任务、数值预算、工具、决定和失败终态保留；主规格增量已同步 |

### 清洗 V2 与真实调用

清洗策略 `physical-cleaning-policy@semantic-20261030-r5b` 按输入类型要求正文 chapter、表格 table，保护字段、来源覆盖、工具与 Agent 数值预算保持。新任务 `data-cleaning-task-919307861e7ca931c72ab92f9ab33cb3d165822b@1` 实际完成 11 次 MiniMax 模型调用及 10 次工具调用，输入 58817、输出 2103 token。五份输入全部 available，原 8/15/4/5/3 段全部保留，无排除项，覆盖率 1。正式完成准备命令返回 200，生成 `identification-preparation-919307861e7ca931c72ab92f9ab33cb3d165822b@1`。r6 显式复用此已完成快照，不把复用记成新清洗调用。

### 识别语义与人工复核

共享 Schema 从发布机理复用前置条件、触发因素、演化路径和后果；新上下文从精确发布成员复用 retrievalMemberText。r6 五项上下文均保存四项语义与非空检索正文，生成和修正使用原模型及预算。历史正文不改写。实际候选原始响应只提取 model/usage/finish reason 进行身份核对，均为 `MiniMax-M3.1-Flash`，不读取或展示内部思维链。

I5 新失败正文保存原 ModuleError 与失败候选引用，成功校验引用不再伪造。r5 两项实际原因为 generation-budget-exhausted；盾体扩径的检索审阅另因输出达到 4096 token、finish_reason=length 终止。r6 五项检索审阅均真实调用并完成，三个工作项在 I5 失败，盾体扩径和缩径转换通过并各保留四条候选。失败与其它项继续均有耐久证据，不扩预算刷过。

复核通过原 run-read 的 reviewGroupRef 按精确组和候选版本读取，沿当前权限检查。可见 Chrome 展示六字段正文、关系、定位和置信度，随后逐组执行原确认流程。r6 八组通过两组、拒绝六组：通过缩径转换的装备故障和支护结构失效，按合成潜在风险解释；缺少现场状态证据、风险源表达不清或关系无法解释的组拒绝。模型输出仍有语义与证据不足，不能从引用合法或确定性校验通过推导内容正确，也不能将本小样本解释为真实工程准确率。

### I8 决定收集竞态

r5 第一组拒绝触发自动恢复时，第二组批准在 C24 收集决定后、C22 再读之前成立，造成 review-decision-stale。只读对照中整套决定可到事务边界，缺少新到达决定则重现该错误；原父子运行终止且无风险记录，证据保留。

修复仅对此类型化竞态按冻结 retryPolicy.maxAttempts 重读整套决定并以新决定集身份提交。权限、版本及其它错误保持原路线。确定性回归先复现 terminal-failure；修复后相关六项与持续变化超限一项通过。r6 实际触及持续变化上限，保留可重试失败；决定稳定后通过原 transient-recovered 接口恢复，识别最终 I9 completed、待复核零、拒绝六组、正式风险两条。C03 正式回执记录两个验收事件，未重复入库。

正式父运行为 `risk-flow-run:synthetic-station-tunnel-project:identify-and-assess:fe5937961a825276870a58ec4644b434`，识别子运行沿同一尾标识。`06-identification-final.png`、`07-formal-risk.png` 保存已完成识别及真实风险详情；记录保留原模型置信度、机理、资料定位、复核决定及审计。

### 未闭合的父流程恢复

C30 的原生检查点历史在 2026-10-30T01:10:39.687Z 的 identification/running 上保存 `PostgresPersistenceError: TRANSACTION_FAILED`；随后出现 risk-record-accepted 事件与手工技术恢复交错。01:10:53.420Z 的检查点及登记父游标为 result-summary/terminal-failure，原因为 identification:checkpoint-inconsistent。该时间窗口 PostgreSQL 服务日志未记录对应 SQL ERROR；检查点序列化未保留 PersistenceError.stage，不能据现有证据断言具体事务来源或认定互斥就是最终方案。

父运行尚无 assessmentRunRefs、assessmentRecordRefs、warningRecordRefs 或 responseRecommendationRefs。两条风险已正式成立且仍可读，但本批次未进入评估；此前评分 change 的真实 MiniMax 评分成果不能替代本次终态。后续需先构造 C30 的最小复现并保留事务失败分类，再闭合恢复/并发边界，禁止修改旧检查点、回滚决定或复活终态运行。具体接续范围见 handoff.md。

### 工程检查与边界

- 上下文与模型运行时定向测试 34 项；读适配器原 32 项通过，新增精确组/错版/跨运行/撤权用例修正测试辅助函数后单项通过。
- Web API/SSR 50 项、契约 61 项、清洗 44 项；I8 相关六项与超限一项通过。批次存在重叠，不合计为全仓覆盖。
- `NODE_OPTIONS=--max-old-space-size=12288 pnpm build`、相关 ESLint、16 个本次代码/测试文件 Prettier 和 `git diff --check` 通过。构建保留既有大 chunk 提示；未运行本轮全仓测试或完整浏览器尺寸矩阵。
- 本 change strict 通过，八个 delta 与主规格语义匹配；全量主规格 strict 仍为 42 通过、五个既存长正文失败。
- 正式进程见 r6 的 activation.json；Worker 和三个 API 均已就绪。未安装依赖、修改 Git 历史、提交代码、启动开发服务器或进行 GPU/禁网验收；可见浏览器保留在真实风险详情。

## 2026-10-30 r4 恢复与复验

机器可读证据见 [r4 结果](evidence/recovery-revalidation-20261030.json)，外部原始证据位于 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261030-r4-recovery/`。本节为 r4 当时结论；当前结果见前文 r5/r6。

| 维度 | 当前核验 |
| --- | --- |
| 完整性 | IP-01–03、05–06 完成，IP-04 尚有识别效果和正式终态缺口 |
| 正确性 | 原发布事件、新策略、真实 Embedding、七项质量门和事务激活通过；清洗授权范围一致且真实读取完成；完整识别和准备质量未通过 |
| 一致性 | 沿用现有模型网关、C03/C04/C06、投影、质量门、LangGraph 和 C08；未扩预算、改标签或重置旧事件/任务 |

### 检索恢复

新增 `scripts/deployment/reproject-retrieval.mjs`，精确读取原发布事件并核对摘要、工程、预期策略及当前操作者权限，通过 C03 事务复用原投影和质量门。成功操作 `retrieval-reproject-20261030-r4-approved` 使用 `physical-hybrid-retrieval-policy@recovery-20261030-r4`，绑定原派生发布 `5535c81dfe170d386c2816f0d25fff59533737b94dd38fc632384ecbfd85ba8f@1`，独立审计为 `retrieval-reprojection:retrieval-reproject-20261030-r4-approved`。`reprojection-replay.json` 的回执 `replayed=true`，不会再次执行模型和激活。

首次质量门正确拒绝与旧发布绑定的数据集。r4 新数据集只重绑定当前派生证据库及其当前案例发布：六个案例按 entryId 比较正文完全相同，仅数组顺序不同；查询、相关性标签、阈值和预算不变，详见 `dataset-rebinding-proof.json`。最终稠密 Recall@5=0.9667、BM25 Recall@5=1、RRF Recall@5=0.9667、nDCG@5=0.9515，双索引对账=1、泄露=0、Qdrant p95=51.87ms，七项全部通过。p95 只计查询向量就绪后的双路融合请求；样本为合成数据，不能推广为真实工程准确率。

实库 `original-event-after-reprojection.json` 核对原事件仍为 exhausted、attempt_count=10，原 `versioned-hybrid-retrieval-projection.v1` consumer 仍为 pending，摘要保持原值；未重置或复活旧状态。质量失败与新事件/策略错配的测试保留原活动代际。

### 清洗授权修复与真实结果

根因有两处：store 忽略 C06 按实际输入复验后收窄的上下文；部署作用域在工件无逐段证据时又回填较宽的历史来源。分别修复为使用复验上下文，以及已有显式 source grant 时按其解析实际来源。五份原转换工件逐件检查均只含自身资料；无需扩大 Agent 来源范围或放宽 C04。

单修第一处的 r4 任务仍在模型前授权失败，证据保留。两处修复后，新任务 `data-cleaning-task-a0604a6119d35004dc1e9a253795062315a74801@1` 的清单与任务均为五份来源，11 次真实 MiniMax 调用、10 次工具调用完成，无排除项，全部原始段保留。输入 57501、输出 2583 token，正式清洗结果 `sha256:8d94e384e6c1a8c1758c35121ceb0f67c5140ebc5461a3c4b16bc2e031ce998c`。

该清洗结果为 unavailable：当前仍绑定 V1 策略，统一要求每份资料含 table；四份 PDF/图片虽全部保留，也因缺表结构判不可用，只有 DOCX 可用，整体覆盖率 0.2。正式完成准备命令返回 422/BUSINESS_BLOCKED，引用原校验工件，未生成新准备。此为已暴露的配置与输入质量问题，不能通过降低原阈值或伪造表格绕过。

### 五工序识别与语义效果

新父运行 `185a75c299132ee4806059afc4a3e313` 越过原 I3 阻塞。五个检索审阅任务各真实调用 MiniMax 一次并 completed；五个 RI-S57 初始生成批次各输出四条候选，原 C04 响应逐件读取的 model 均为 `MiniMax-M3.1-Flash`。扩径准备、变径空间扩挖、盾体扩径通过 I5；前两项各在原预算内修正一次。刀盘扩径与缩径转换在 I5 失败，初始候选的确定性只读重放均发现 `candidate-mechanism-not-applicable`，不能把初始失败码冒称后续修正终止的完整原因。

当前在 I8 等待九个候选组人工复核，三项完成、两项失败，尚未形成标准化风险记录，也未进入本批次后续正式评估。可见浏览器已打开最新运行和实际复核详情，见 `03-identification-review-latest.png`、`04-review-detail.png`。复核页当前仅显示修正候选引用，没有足够正文支持人工判断；未盲目通过。

识别上下文中的机理仍仅有 `mechanismId/mechanismType/stateParameters/evidence`，未包含触发、演化和后果正文。引用可达的确定性检查不足以证明模型生成的因果与现场条件成立，原语义风险尚未收口。原评分 change 已有真实 LLM 评分证据，本轮不以该历史成果替代新识别的正式终态。

### 工程验证

- `pnpm exec vitest run packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts`：38 项通过，包含较宽输入上下文的清单可读回归，及原撤权/错工程等边界。
- `pnpm exec vitest run apps/worker/test/retrieval/projection-handler.test.ts scripts/deployment/reproject-retrieval.test.mjs scripts/deployment/entrypoints.test.mjs`：119 项通过；授权回填修复后重新运行 entrypoints，95 项通过（含新增两项）。
- `pnpm exec vitest run scripts/deployment/composition.test.mjs apps/worker/test/engineering-data/cleaning/composition.test.ts`：24 项通过。上述批次有重叠，不求和为全仓覆盖。
- `NODE_OPTIONS=--max-old-space-size=12288 pnpm build`、本次源文件 ESLint/Prettier 与 `git diff --check` 通过；构建保留既有 chunk 大小提示。
- 本 change strict 通过；五个受影响主规格已同步，全量主规格 strict 为 42 通过、5 个既存长正文失败，不声明全仓通过。

最终正式进程见 `activation-scope-final.json`；Worker 和三个 API 均加载本轮代码及 r4 配置，浏览器保留。没有新依赖、迁移、Git 提交、本地 GPU 或禁网验收。下一步待决范围见 [接续方案](handoff.md)。

## 2026-10-30 接续证据

用户明确授权“先用本机 ollama 端点”。实际服务为 `http://127.0.0.1:11434`、Ollama 0.34.1，`qwen3-embedding:4b` 的摘要与原配置相同，40960 上下文、2560 维。新目录为 `/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261029-r3-local-embedding/`，机器可读摘要见 [接续证据](evidence/local-embedding-revalidation-20261030.json)。原 r2 verification 副本与全部原始证据保留在该目录，不覆盖旧运行。

| 检查 | 当前结果 |
| --- | --- |
| 本机 Embedding 直接协议探测 | 两条向量均为 2560 维、有限数值，名称与权重摘要匹配 |
| 真实结构化生成、Embedding、会话流 smoke | 三能力全部通过；使用隔离 PostgreSQL/C04 测试存储，不冒充生产业务授权证明 |
| 版本化切换 | 两项 Embedding 新部署；3 项受影响策略、10 项引用映射；LLM/MinerU、数值预算不变，历史部署保留 |
| 正式 API/Worker | 19181/19182/19183 API 与一个 Worker 均用新配置有界重启并就绪；`activation.json` 记录具体进程 |
| 新处置任务 | `visible-flash-response-20261030-r3-local` 已完成，MiniMax 真实调用 1 次，输入 2036、输出 26 token |
| 三项约束与正式建议 | 三项均 true；形成 `response-recommendation-2a33101de594343f5eec2269b256aee5@1`，待人工采纳，未执行现场动作 |
| 新完整识别 | 新批次 `visible-flash-identification-20261030-r3-local` 在 I3 失败，`GENERATION_NOT_READY`；尚未进入候选模型阶段 |
| 新清洗准备 | `engineering-data.identification-preparation` 返回业务阻断；相应任务在模型调用前终态失败，`AGENT_AUTHORIZATION_DENIED`，诊断 `artifact-artifact_access_denied` |
| 工程检查 | 模型协议与部署定向测试 68 项、生产构建、相关 ESLint/Prettier、本 change strict 与网关主规格 strict 通过 |
| 全量主规格 strict | 42 个能力通过、5 个既存失败，不声明全仓通过 |

Ollama 端点原被 `config.ts` 固定为旧 IP literal，已复用既有 HTTP(S) origin 校验，保留无凭据/路径/查询/片段限制以及服务版本、模型摘要、上下文、维度和预算校验。测试扩展既有探测用例覆盖本机 0.34.1 和请求目标，并检查非法 origin；新增端点要求已同步主规格。未新增依赖或迁移。

真实三能力命令：

```sh
RISKFLOW_NETWORK_API_SMOKE=1 \
RISKFLOW_MODEL_GATEWAY_CONFIG=/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261029-r3-local-embedding/smoke-models.json \
RISKFLOW_MODEL_GATEWAY_SECRETS=/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261029-r3-local-embedding/smoke-secrets.json \
pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.smoke.test.ts
```

识别的派生检索证据库仍绑定旧发布事件；该事件此前 outbox 状态为 exhausted、10 次尝试，consumer 为 pending。新部署改变了检索策略引用，当前没有对应可用代际；既有 `rebuildGeneration` 只允许恢复已经 active 且身份相符的原代际。没有重置事件次数、直接写激活表、伪造发布事件或放宽匹配条件。当前设计排除检索/工作流及权限变更，后续根因修复范围需明确后再实施；本 change 不据此归档为 PASS。

基线及当前 HEAD 仍为 `b2f58afdff196558edff20b898a04eeb3dbc93b9`，保留原有工作区改动，未提交 Git。以下为前一轮 2026-10-29 证据及当时结论，接续状态以上述结果为准。

| 维度 | 结论 |
| --- | --- |
| 完整性 | IP-01–IP-03 完成；IP-04 的真实模型及建议部分完成，Embedding、完整识别与风险证据质量未收口 |
| 正确性 | Flash 请求/返回身份一致；新建议通过三项约束形成正式记录；新完整识别仍失败 |
| 一致性 | 复用现有网关/HTTP/C08/Worker；新增部署及受影响策略版本，保留旧引用、预算、权限和证据；无依赖、迁移、生产逻辑或 Git 提交 |

证据根：`/home/joshua/.local/state/riskflow/acceptance/llm-flash-20261029-r2-active/`。完整机器可读结果为该目录 `verification-results.json`，与上一轮 `llm-visible-20261029` 分开保存。基线 HEAD 为 `b2f58afdff196558edff20b898a04eeb3dbc93b9`，本轮基于会话既有未提交修复继续，未声称形成新的已提交检查点。

## 默认与版本

`AGENTS.md`、`openspec/config.yaml`、部署配置示例、当前验收和运维说明、规划地图及演示显示均指向 `MiniMax-M3.1-Flash`。三份主规格已同步 delta。Embedding 仍为 `qwen3-embedding:4b`，MinerU 仍使用专用解析模型；开发编排角色配置单独管理。历史归档、旧失败回执和研究日期事实保留。

新实例配置 `deployment.json` 与兼容入口 `deployment-19443.json` 使用 `flash-20261029-r2` 部署/策略版本。为当前工程绑定的 9 项受影响策略建立新版本，29 个引用映射逐项保留数值预算。策略目录置于正式受控 dataRoot，旧 catalog 文件不改。原 5 项部署继续保留，新建 3 项 Flash LLM 部署，当前业务策略均使用新 LLM 引用。版本标识 `observed-2026-10-29` 表示本次本地配置观察日期，不冒充供应商未披露的权重 revision。

原 API/Worker 有界关闭后，通过原正式 `scripts/deployment/start.mjs` 启动新配置；API 19444/19443 PID 分别为 2271071/2272077，Worker 为 2273472。数据库、Caddy、工件与旧终态任务保留。OpenAPI 读取成功及进程运行只证明宿主可访问，不证明远端 Embedding 或整体业务就绪。`activation.json`、`version-mapping.json`、`04-active-model-versions.png` 记录实际状态；浏览器模型版本页显示新 Flash 引用。

配置准备过程两次失败均在停旧服务之前：首次迁移全部历史策略造成新版本碰撞；改为只迁移当前工程绑定的策略及引用闭包后解析通过。新 catalog 初次位于受控 dataRoot 之外被正式加载器拒绝，复制为 dataRoot 下的新文件后加载通过。没有放宽两项校验。浏览器旧会话首次返回 401，重新可见登录后原信封重放，没有因此新造任务或批次。

## 本轮真实推理与建议

本轮有 **3 次具备生产 C04/用量证据的新 LLM 调用**，均使用 `MiniMax-M3.1-Flash`，合计输入 10420、输出 1617、总计 12037 token；另一次三能力 smoke 的结构化调用成功后因 Embedding 不可达整体失败，不纳入这 3 次正式证据计数。

| 项目 | 结果与边界 | 精确证据 |
| --- | --- | --- |
| RI-S57 风险候选 | 受权重读同一历史五项上下文，经原生产模型运行时和新 Flash 部署产生 4 条候选，原 Schema 接受；输入 8151、输出 1549 token | `candidate-runtime-result.json`，原响应 `sha256:e1fe65e90cebfbdbe72da84b21f628c8b2243de9eae6173a7e6b230466f29dd5` |
| 会话流 | 正常结束，3 个文本增量，输入 233、输出 42 token | `stream-runtime-result.json`，原响应 `sha256:cc49846e5254cde508506eefe1f65ac17f5f31eec5800381a602d6354e07e2b8` |
| 处置建议模型任务 | `visible-flash-response-20261029-r2` 经正式 HTTP/C08/Worker 完成，输入 2036、输出 26 token，生成新候选 | `response-start-authenticated.json`、`response-runtime-evidence.jsonl`，原响应 `sha256:f8da4d0512dcdd948af0a3c745de232f84eed6efcc0541662563b9a7c2ab9b3f` |
| 建议三项约束与入库 | 正式 `warning-response.validate-and-record` 返回 200，触发一致性、规范合规性、现场可执行性均 true，形成正式建议 | `response-three-constraints-validation.json`、`response-formal-validation-evidence.jsonl`、`05-formal-response-recommendation.png` |

正式建议为 `response-recommendation-972a99295f8fa7df8411271ed5213524@1`，候选为 `recommendation-candidate-05d9d7117102a162c7f9743c7bbdf09e@1`；验证编号为 `recommendation-validation-972a99295f8fa7df8411271ed5213524@1`。三项约束使用原冻结措施集合、原版本现场上下文和验证策略，未修改阈值、资源或原预警事实。建议包含“暂停变径作业并复核压力与沉降记录”等原措施步骤；人工采纳和现场执行尚未进行。样本仅 1 个措施候选，不能证明多候选排序能力，也不代表真实工程处置有效性。

风险候选涉及支护失效、过挖沉降、装配连接失效、装备故障。4 个引用均真实存在于冻结五项上下文；其中装配连接引用来自机理上下文，不在检索增量的 5 个条目中，不将两者混为同一集合。所引段正文仅为 `mechanism-02/04/06/05` 编号，不能单独支持具体因果和现场条件。原输入仍缺少完整机理触发因素、演化和后果正文，故**风险识别效果未通过验收**。这是旧冻结输入上的新模型运行时对照，没有改写旧策略、复活旧图或形成新正式风险记录。

## 未通过的集成项

新 `visible-flash-identification-20261029-r2` 批次经正式启动与准备绑定，子运行 `identification-run:synthetic-station-tunnel-project:risk-flow-run:synthetic-station-tunnel-project:identify-and-assess:979851e18cee4307667f5f9792d623dd` 在 I3 终止为 `GENERATION_NOT_READY`。未进入 LLM，不能将前述组件推理对照算作该批次完成。失败工件 `sha256:87b474df9dc8dde42f2ec87469259d60f704318ca201ac718572e3aaf8e04b66`；`identification-failure-facts.json` 与 `03-identification-blocked.png` 保留证据。

原独立 Ollama `192.168.13.11:11434` 在本轮连接超时。真实网络 smoke 抛 `MODEL_SERVICE_UNAVAILABLE` 于 Embedding 阶段，故三能力 smoke 为 FAIL；没有切模型、维度、服务地址或以假向量补足。先恢复并核验原服务，再按原配置重跑；旧派生证据库投影事件耗尽的事务原因仍需另行定位，不能直接写激活表或重置预算。

## 工程核验与场景映射

- `pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/deployment/config-operations.test.ts`：2 文件、62 测试通过。既有返回结构、身份/版本、预算、授权及错误边界继续执行。
- 两份部署示例通过原生产 Schema；当前新目录通过 `resolveDeploymentPoliciesV1`，新模型引用、预算数值不变、Embedding/MinerU 不变断言通过。
- 本轮修改文件及 change 的 Prettier、`git diff --check` 通过；未新增文案/模型名静态测试。
- 本 change strict 和受影响的 3 份主规格 strict 通过。全库 strict 为 43 通过、3 失败，原因是本轮未改动的 `domain/module-interfaces-events-workflows`、`platform/http-command-query-sse-shell`、`web/identification-and-review-ui` 既有要求正文超过 500 字警告；未通过拆文本来掩盖。
- 新 Flash 身份场景由新 C04 响应和用量证明；历史版本场景由新旧引用并存与旧任务不变证明；联网/本地边界由配置与报告标注，未执行本地 GPU 或禁网验收。OCR 隔离沿原部署及预算边界保持，未重跑本地 OCR/GPU 性能测试。

未重新执行全仓构建/全套测试：本轮未修改生产逻辑或依赖；演示只替换显示值。完整业务、准确率、离线与多候选排序均未声明通过。保留 IP-04 和本 change 活动状态，不归档为整体验收完成。
