# 公共资料与工程规则逐步验收记录

**B01 合成评估场景已验证 A1。** 在另建的 `a1-synthetic-j3KJSq/` 副本中，经正式工程工作区登记 B01 区段修订 3（刀盘扩径）和修订 4（盾体扩径）。两份适用性快照均使用用户确认的「原位变径盾构、粉质黏土」。分别为已入库的三条风险冻结评估准备并解析适用依据，三次准备和三次依据解析均返回 HTTP 200。带预建准备快照的启动入口三次在 A0 拒权；使用工作流自身冻结准备的入口时，三次均越过 A1，在 A2 以 `project-rules-not-ready` 终止。

A2 按准备快照的精确区段修订读取工程规则。现有工程规则修订 12 的五个发布范围均绑定区段修订 2，修订 3 与 4 没有对应的已发布范围。当前两个场景尚无 P/C、评估记录和预警。证据在该副本的两份 `*-snapshot.json`、三份 `*-basis.json` 及 `assessment-errors.json`。原识别父运行仍保留 A1 等待。

**独立 B01 父运行 `409bd74725fc2c0393dbcf205bf68bf9` 已完成识别并创建三个评估子运行。** I6/I7 将七条候选送入六个复核组。用户确认后，六次 C07 决定均返回 HTTP 200。刀盘扩径的掌子面塌方、携砂涌水，以及盾体扩径的携砂涌水按潜在风险获准。两组沉降超限及接缝承载与支护刚度合并组被拒绝。父运行接纳决定后返回 HTTP 202，识别子运行完成 I9，正式记录三条，拒绝三组，待审零组。

评估 A1 正在等待适用评分依据，尚无评估记录或预警。B01 的冻结适用性为 `variable-diameter-shield / synthetic-soft-clay / preparation`。发布 `knowledge-release-58134308-2966-44ff-9664-dbd4072707c4` 中的掌子面压力、沉降和地层等级三条评分规则均要求中文工法、地层及工序取值；三条均不匹配。按原准备快照和业务时刻单独调用评估依据接口返回 HTTP 422，阻断对象为 `scoring-rule:applicable-set`。见 `i6-batch-FNptIy/` 下的 `review-detail-*.json`、`decision-*.json`、`resume-41751b57.json`、`26-*-{child,parent}.json`、`a1-basis.json` 和 `a1-published-applicability.json`。

**I6 来源授权修复及冻结输入复验。** 独立 B01 库以原发起人、区段及原始单项来源，向正式合并接口提交上一批刀盘扩径及盾体扩径的两份 I5 校验集。返回 HTTP 200，计划版本 `8ed3638d1f8da4277778e516f675dcd86cc97ab082af7829c49d81dcd8dc73bf` 将七条候选分成四组（2、1、3、1 条）。回执位于 `scoped-batch-6ecsy6/i6-frozen-merge-{input,result}.json`。部署网关直接回归在修复前两个嵌入用例失败；修复后部署入口测试 112 项通过，覆盖父工件来源去重、允许与拒权。旧父运行保留 I6 失败终态。

**独立批次 `0ef01084ade222a1b8464bb6ae0ba5f2` 已到 I6。** 使用修订 12 和 B01 检索清单，十项规则事实获接纳，六条人工核查登记成功。四项检索审阅完成。扩径准备、变径空间扩挖在 I5 用尽生成预算；刀盘扩径与盾体扩径分别登记了通过校验的候选集；缩径转换的补搜锚点越出冻结候选集，被工具策略拒绝。

接纳第五项失败通知时，子运行进入 I6 合并，随后以 `AUTHORIZATION_DENIED` 终止，父运行返回 HTTP 500。两份校验候选集的空间均与合并调用一致，各需四项工程来源授权，调用仅带一项；合并嵌入调用已取得三份公共资料的读取决定。正式风险、评估、预警均为零。回执保存在独立实例 `scoped-batch-6ecsy6/` 下的 `item-first.log`、`items-rest.log`、`stages.ndjson`、`i6-parent-access.ndjson` 和 `26-*-{child,parent}.json`。

**12 月 2 日，独立 B01 库发布工程规则修订 12 并验证检索投影范围。** 修订 12 的发布回执为 `positive-rules-publication.json`。父运行 `437df004801700c294c7b820fb48b82d` 接纳十项规则事实并登记六项核查。五项检索审阅均在首次模型调用前因空间授权不足失败。逐项接纳失败通知后，识别子运行到 I9，正式风险和评估数均为零。见该实例 `batch-nkaCjG/advance-items.log` 及最终父子运行回执。

投影时误用了工程根范围，审阅候选从工程索引清单继承了根范围，而五项任务的空间授权仅为 B01。原代际按 B01 重投返回 `generation-identity-drift`。经 C07 复核和用户确认，以相同机理、标准库、案例库发布新检索证据基础 `knowledge-release-fad2f974-6cac-4405-9024-9d0e12faac73`。首次按 B01 投影成功，登记的清单有 15 个成员，空间仅含 B01。对应证据为 `positive-scope-lineage.json`、`b01-index-result.json`、`b01-scoped-retrieval-evidence-base-release.json`、`b01-scoped-result.json` 和新批次的 `registered-manifest.json`。

**12 月 2 日，I3 工作项缺依据修复及独立正向案例。** 缺受力依赖的双工作项回归在修复前终止整个识别运行。修复后，I3 阶段结果保留该项的审阅任务、正式检索结果、缺项原因和阻断依据，另一项完成入库。识别上下文和识别图两份测试全部通过（83 项）。原缺签案例继续作为等待分支证据。

独立实例 `repair-self-check-J3RtB3/fact-version/d20-positive-wXKW7c/` 登记并解析了 B01 三条受力关系及盾体扩径的模拟签认。首次将工程根和 B01 资料一并按 B01 请求清洗时，Worker 首次行动被拒权。分别核对资料范围后，工程根和 B01 的两份知识来源完成清洗，冻结准备快照 `identification-preparation-99dca6580533e291f05c5edada96a08ae9d8dc41`。按用户决定发布工序模型、风险机理与检索证据基础，三份正式回执分别为 `positive-model-release.json`、`positive-risk-mechanism-release.json`、`positive-retrieval-evidence-base-release.json`。新检索依据已在独立 Qdrant 完成投影。

新父运行 `437df004801700c294c7b820fb48b82d` 在 I1 返回 `source-revision-required`。B01 工程资料目录由修订 26 增至 27，工程规则输入须纳入新增样本。沿当前发布提交清单后，规则编制 Worker 完成修订 12，五个范围均就绪，包含九条规则、十份来源。候选逐项对照保存在 `positive-rule-comparison-*.json`。此时该父运行尚无正式风险、评估或预警结果。

**合成父运行已通过刀盘扩径 I4/I5，等待盾体扩径核查。** 修复 I4 工程来源复验后，副本和原运行都消费了各自的正式审阅结果。原运行刀盘扩径的候选生成调用模型 1 次，生成 4 条候选，4 条均通过确定性校验，修正轮数为 0。其他工作项尚待收口，正式风险记录及评估子运行计数均为 0。

原运行的缩径转换审阅调用模型 1 次、工具 1 次，由于补搜锚点不属于冻结候选而返回 `AGENT_TOOL_NOT_ALLOWED`。同输入的另一个副本审阅成功，后续上下文装配因缺受力依赖关系而终止，见 `review-d15-k5mv8D/d19-EDH3d5/`。先在独立库核对失败通知，再向原合成父运行提交同一终态通知，返回 HTTP 202。五项实际覆盖为刀盘扩径完成，扩径准备、变径空间扩挖及缩径转换失败，盾体扩径待核查。见实例 `repair-self-check-J3RtB3/fact-version/indexed-case-Aoun1I/30-*-{resume,task}.json` 和 `31-*-{resume,child,parent}.json`。刀盘扩径校验集工件的版本为 `sha256:9261e90384f654cb8f962743fb033551f4b7ceb37f8644000e802fc64a09f92a`。

本轮回归通过 270 项，含 C08 数据库 30 项、C04 工件 34 项、规则事实 3 项、模型步骤与资料契约 27 项、部署入口 110 项，以及识别图与父工作流 66 项。最后两份工作流测试涵盖风险入库、评估、预警、处置与反馈，使用独立测试夹具。

**刀盘扩径检索审阅完成。** C08 按工件清单的三份公共资料复验，通过首条模型行动登记。首次副本在模型请求发送前遇到 `schema.convert`，使用文档证据的等类型归一化后，新副本和原合成父运行 `5dc41add737c4e2075eff9768ddfb4da` 各以 1 次模型调用、0 次工具调用、1 版候选和 2 个对象完成审阅。原合成父运行的第二项失败通知返回 202，随后刀盘扩径任务登记正式检索结果 `300444eb-59bd-4c88-b22f-01c278c0c825`。任务计量为 8246 个输入 token、834 个输出 token。

以原合成父运行的已完成任务另建副本续办，识别子运行 I3 完成，I4 模型预检返回 `AUTHORIZATION_DENIED / artifact.authorization`。模型上下文工件要求 6 个工程来源授权，调用携带 1 个，3 份公共资料的读取决定均存在。合成父运行保留已完成的审阅任务，以便修复后续办。现役 B01 仍待补事实。本次证据在 `repair-self-check-J3RtB3/fact-version/` 的 `indexed-case-Aoun1I/30-*-{resume,task}.json`、`review-d15-k5mv8D/d17-YOxP8x/schema-conversion.json`、`review-d15-k5mv8D/d18-NKdfN2/27-*-{task,child}.json` 和 `review-d15-k5mv8D/i4-uz3iB2/i4-trace.json`。

**12 月 2 日，B01 区段节点复验通过。** 从刀盘扩径待执行任务复制独立数据库和工件目录。Worker 通过冻结模型版本与节点归属核查，写入首条模型行动意图。C08 随后在登记该意图时返回 `AGENT_TOOL_FAILURE / worker.step`，模型、工具及候选计数均为 0。同一待执行快照的两个诊断副本定位到 `reserveAction → assertUsable → ARTIFACT_ACCESS_DENIED`。任务和意图工件的工程、区段与 6 个来源授权相符。意图从父工件继承了 3 份公共资料的读取要求，C08 登记引用时传入的资料读取决定为空。合成父运行仍等待原变径空间扩挖任务的失败通知，现役 B01 保留待补。

本轮部署装配 33 项、C17 精确发布与撤权回归 1 项、同库核查补录与续办回归 1 项通过。同库夹具已接入正式检索审阅授权端口。实例目录 `repair-self-check-J3RtB3/fact-version/review-d15-k5mv8D/` 下，`d16-JxMKbN/27-*-task.json` 和 `material-comparison.json` 保存任务回执与授权对照；`d16-trace-H06Vy8/d16-errors.json` 与 `d16-budget-w92g1V/d16-errors.json` 分别保存行动登记和工件引用拒绝的调用栈。

**当前验收口径。** 软件发布前优先验证功能。案例可使用明确标注、输入与预期结果可复现的合成样本；按实际运行回执核对事实复核与续办、识别结果、评估计算、预警和处置反馈。案例数值与现场实测是否一致留待工程应用验证。B01 原运行按此前决定保留待补，独立案例使用自己的运行和结果引用。旧库恢复及迁移重放延至发布准备阶段。

**检索审阅来源授权已验证。** 独立父运行 `5dc41add737c4e2075eff9768ddfb4da` 通过正式失败通知记录首个工作项失败，返回 HTTP 202，进入变径空间扩挖审阅。新任务和候选工件均登记 6 个来源授权，逐项比较缺失数为 0；首个任务仍为 1/6。新任务成功读取候选，随后在 `worker.retrieval-review.authorization` 被拒绝，模型和工具调用均为 0。回执在 `repair-self-check-J3RtB3/fact-version/indexed-case-Aoun1I/27-*-{resume,task,child,parent}.json`，同目录 `27-sources-4QOUdm.json` 保存任务和工件的逐项授权对照。

以独立库保存下一工作项刀盘扩径的待执行状态并复跑 Worker，得到相同拒绝。追踪显示精确工作项读取成功；检索输入重新应用已接纳的人工核查补充时，目标校验读取已发布工序模型的 C04 工件。该工件登记在 B01 的直属父范围（工程根），C06 在空间覆盖检查拒绝。当前合成父运行保留在 I3，未产生已接纳风险或评估子运行。诊断文件为同级 `review-d15-k5mv8D/scope-trace-xzZr3k/28-1796192815218-trace.json`。

**12 月 2 日合成运行的工序就绪与检索复验。** 父运行 `50cb0702ee7bcc45ad2919374cf8482d` 续办后，在正式工作项判定端口逐项读回，扩径准备、变径空间扩挖、刀盘扩径、缩径转换的人工核查与事实均满足。盾体扩径事实满足，人工核查因缺签认未满足。扩径准备随后进入 I3 检索，基线查询的规范池零命中、机理池无适用来源、参考池未请求。V2 审阅准备对空候选抛出 `RETRIEVAL_CANDIDATE_SET_EMPTY`，父运行返回 HTTP 500，进入终态。

该副本的 PostgreSQL 冻结了 672 个可见索引点，Qdrant 起初只有 15 个点，与这些冻结点重合 0 个。按点 ID 和冻结代际，从同工程的隔离索引补齐 672 个点，逐批读回载荷。保留原查询工件，重放扩径准备仍读到已登记的空结果。在诊断库对尚无基线结果的变径空间扩挖、刀盘扩径、缩径转换调用正式审阅准备入口，分别登记了含 2 条规范依据的候选集。这是审阅输入，尚待 Worker 和后续识别验证。证据在 `repair-self-check-J3RtB3/fact-version/same-case-monitor-unit-format-20261202T0408341Z-LT0V7H/` 的 `18-*-resume.json`、`20-*-gates.json`、`21-*-probe.json`、`22-*-indexed.json` 与 `23-*-probe.json`。

**同案例在索引齐备后重新发起。** 独立父运行 `5dc41add737c4e2075eff9768ddfb4da` 绑定原清洗快照，规则事实 Worker 使用 2/4 turn，经正式修订、复核和接纳登记十项事实。六条核查均登记成功，盾体扩径仍记为未满足。续办返回 HTTP 202，扩径准备生成两条规范候选，首次进入 `retrieval-review` 任务。Worker 首次行动在 `deployment-context` 报 `AGENT_AUTHORIZATION_DENIED`，任务不可重试。任务冻结 1 个来源授权，候选工件清单要求 6 个，其中 5 个在任务冻结范围外；同一行动有拒绝审计。模型与工具调用计数均为 0，已接纳风险和评估子运行均为 0。父运行停在等待此审阅任务。实机回执在 `repair-self-check-J3RtB3/fact-version/indexed-case-Aoun1I/` 的 `11-*-accept.json`、`12-*-resume.json`、`26-*-task.json`、`26-*-child.json`。工序就绪定向回归和修复 change 的严格校验通过。

12 月 2 日在独立合成环境复跑。识别运行及父工作流验收两文件共 66 项通过，覆盖等待恢复、结果追溯、预警触发与无触发、幂等重放等行为。浏览器分别验证修订批准、退回、部分事实补充三条路径，检查原任务和累计预算；另一用例从评估形成预警，完成采纳、执行和反馈，校准批准后形成未发布草案。首次事实复核在测试宿主报 `AGENT_TOOL_FAILURE`，补接正式工件清单读取器后三条复核用例均通过。这些分段用例使用合成输入及部分领域端口替身，B01 同一现役运行的全链仍待验证。日志位于实例 `functional-synthetic-wD5SiS/{graph,browser,fact-browser}.log`。

**12 月 2 日规则事实候选已通过副本验证。** 真实 Worker 使用原 MiniMax 模型和每任务 4 turn 的预算。第一次复验发现打开来源时复制完整引用也会产生非法 JSON。按目录观察编号和页内位置读取后，Worker 登记了 4 版可解析候选；七个布尔值多带单位，均被领域校验拒绝。候选格式按数值与非数值区分单位后，新父运行 `50cb0702ee7bcc45ad2919374cf8482d` 的第 1 版成功登记，10 项来源均还原为精确文件证据，全部进入 C07 复核。见 `repair-self-check-J3RtB3/fact-version/same-case-monitor-unit-format-20261202T0408341Z-LT0V7H/` 的任务、行动、候选和事实回执。

同一合成父运行随后完成事实接纳。复核人将读数对应至 B01-DB-01 和 B01-D01，读回全部 10 项修订后批准；Worker 完成任务，累计使用 1/4 turn。父运行接纳事实集后返回 HTTP 202，转入 I3 的 `project-rule-check` 等待。五道工序的冻结清单共要求 6 条人工核查，已有核查引用为 0。副本通过正式 HTTP 入口提交首条扩径准备核查，返回 404。按当前时刻再次请求并记录服务端拒绝原因，确认入口按 `engineering-data.register-source-delivery` 授权，登记服务按 `knowledge-modeling.submit-revision` 复验，因 `AUTHORIZATION_DENIED` 在证据核验前终止。本次登记成功 0 条，识别结果 0 条，评估子运行 0 个。四工序现场台账中盾体扩径一行仍为待签认。上述目录的 `11-*-decision.json`、`11-*-accept.json`、`11-1796185263474-*.json`、`12-*-PRECHECK-result.json` 和 `13-*-diagnosis.json` 分别保存决定、接纳、读回及拒绝证据。

**同一合成运行已接纳核查补充。** 用户确认沿用工程知识治理资格后，读者提交首条核查返回 404，工程治理人员提交六条均返回 200，分别生成核查引用和审计记录。五条结果为满足，盾体扩径因缺项目签认为未满足。首次续办返回 503，原因是补充正文中的业务区段修订被用于 C04 工件的访问范围。复用必需清单的访问修订映射后，原运行以同一组六条引用重试，返回 202。按识别子运行的最新登记读回，I3 同时持有六成员补充工件与原十项事实集。工作计划仍有五个待办，已接纳风险和评估子运行均为零。

六条人工核查规则共声明八个检查项，均未配置自动取值绑定，冻结事实清单中没有对应的需求。I3 的事实就绪判断却对全部规则声明逐项要求机器事实，因此四个核查满足的工序仍在等待。该判断与盾体扩径的实际缺签分别记录。实机证据见同目录 `14-reader-1796187144479.json`、`12-1796187146830-*-result.json`、`16-1796187280264-traces.json`、`16-1796187384620-resume.json`、`17-1796187558861-registered.json`。

本次部署回归覆盖 `material-domain.test.mjs`、`composition.test.mjs`、`assessment-composition.test.mjs`，合计 97 项通过。登记用例通过 HTTP 提交同一载荷，复验无权者零写入与有权者的核查回执。夹具沿用正式宿主的 C06 授权上下文和 C04 工件读取器。

**此前的单案例基线。** 在独立库 `riskflow_version_j3rtb3` 和独立工件目录中，通过正式 API 与 Worker 使用原模型和每任务 4 turn 预算。对副本继承的运行接纳部分结果，返回 HTTP 202，I3 仍在等待。提交指定测点、时段和值的合成补充后，恢复命令返回 HTTP 200，Worker 读回 `AGENT_BUDGET_EXHAUSTED / turn-limit`。

随后独立启动两次 `identify-and-assess`。五份来源的运行 `862af428c93ae759e9acd53484a45f26` 生成 5 个工作项。Worker 读取了《项目关键节点清单》正文，其他工具动作是读取要求或列来源。首版的 10 项均为缺项，父运行的评估子运行列表为空。另一次只选合成监测台账，沿清洗入口冻结新快照后启动识别。运行 `ef1f288d89256d1b1653970f4605d8c4` 的事实任务读到台账，累计调用工具 11 次，用完 4 个 turn，登记候选数为 0。末次错误为 `AGENT_VALIDATION_REJECTED / chat.output-schema`。取三次候选响应的输出字段复核，模型均返回 `stop`，三个输出均无法解析为 JSON。这两次运行尚无可供后续评估、预警和反馈核对的已接纳风险记录。回执、审计及可重跑的 `verify.mjs` 位于实例 `repair-self-check-J3RtB3/fact-version/single-case-e548S4/`。

依据本 change 的 D-19、IP-14 和任务 14.2。**12 月 2 日，B01 现役原识别运行已越过 I1、I2。** 原运行在 I3 等待规则事实补充。5 个工作项均可读，首版事实候选的 10 项要求均标为缺项。原工程规则有两批发布，另已登记一份独立公共参考草稿。此前的问题与复现步骤见[本轮自查记录](self-check-2026-12-02.md)。11 月 19 日以后历次用户核验见[原库丢失后重新验收](#原库丢失后重新验收2026-11-19)。

**现役 A10 工具与候选。** 运行时在模型请求中给出已登记候选的下一版。新副本在 4 个 turn 内登记候选 1 并等待人工补充。现役 API 和 Worker 加载同一策略后沿原事件重建检索，保留 `source-ingestion-policy@v4`。原父运行 `2511363697d34830b66ffd2266bd8796` 续办返回 HTTP 202。现役规则事实 Worker 使用 3/4 turn，登记第 1 版候选，状态为 `waiting-user-confirmation`。正式规则事实查询返回 10 条缺项，涉及累计位移、基线、观测签认、速率、建筑物位移与复核。尚未产出本次运行的风险记录或评估。见实例 `repair-self-check-J3RtB3/live-facts/{activation.log,reprojection.json,resume.json,child-after.json,workflow-facts.json,review-read.json}`。

对候选逐项查询冻结来源，10 项各返回 5 个来源，去重后的 5 份正文均通过正式复核接口读回。地表台账列有 11 月 25～26 日多测点，签认台账含已签认与待签认记录。模型候选中的缺项说明仅作为待核记录。现役数据按原任务、测点、时段和证据补核，A01 序列另行办理。见 `live-facts/review-sources.json` 和 `review-source-bodies.json`。

**工程摘要草稿。** 维护者在 B01 工程资料页选择最近一批已发布规则，读取 9 条原证据。第一次取消产生 0 个写命令，随后单次确认收到 HTTP 200，登记公共参考原件 `shared-material:4823f1856fc7aa2c26a283c74177f5b5fc95de54`，审计尾标为 `:ready`。原件正文逐字等于用户确认的文本，技术解析已成功。见实例 `repair-self-check-J3RtB3/share-draft-1796172448239.json` 和 `share-draft-readback.json`。

12 月 2 日用户确认保留公共参考草稿，暂不发布，并要求 B01 原运行保留在 I3 待补事实。该运行的后续识别、评估与预警等待负责人提供适用的测点、时段和签认依据。其他功能验收可独立推进。

**A15 已登记首条文件序列。** 12 月 2 日在现役 Chrome 核对 A01 区段 K0+040 的 A01-DB-01。整理修订 4 保存并通过校验，修订 5 确认。选择“已是累计值”后，预览和落库读回均显示 11 月 22～24 日每天北京时间 08:00 的 +5.8、+6.0、−6.4 mm，原值对应 CSV 第 2～4 行第 17 列。三条样本的来源均保留 12480.0 mm 基线，可用时间均为北京时间 11 月 25 日 13:46:51.018。第二条样本保留人工复核阈值备注；缺基线的 A01-DB-02、缺签认的 A01-DB-03 和属于 A02 的观测均留在本批之外。

现役序列为 `A01-DB-01-cumulative-displacement@1`，文件交付任务 `3878b367-aeef-4593-89da-388df213be03` 返回一个成功测点、一个批次。复核、交付和样本读回见实例 `repair-self-check-J3RtB3/ingestion/{a01-live-review-1796174830877,a01-live-delivery-1796174892388,a01-live-samples-1796175094478}.json`。手工和接口交付的隔离 Chromium 两例通过，PostgreSQL 直接回归覆盖幂等、冲突及逐序列部分失败；这两种接入尚无现役业务样本。见 `live-facts/{monitor-browser,monitor-pg,monitor-approved-targeted,monitor-confirmed-browser}.log`。

最终 Web 构建在现役按精确序列版本重开并读回同一批次。隔离浏览器另行验证编辑后的方案刷新可读、资料确认、换算交付及快照冻结。类型检查、lint、依赖和两份 OpenSpec 严格校验通过。全仓格式检查列出 4 个原有文件，路径见 `live-facts/final-gates.log`。

**恢复副本。** 在 `riskflow_selfcheck_recovery` 以正式迁移 CLI 的报告模式读到 000061，目标 000075，有 14 个待执行迁移，应用数为 0。旧库读回 60 个资料版本、6 条风险、13 条评估和 43,709 条审计，抽样历史评估保有 P=3.6、C=2、level-3 以及风险、输入、决定和审计引用。管理员缺 2 个来源授权，现有操作员缺 58 个；逐账号复验未取得覆盖全部来源的恢复级凭据。B02/B03 的升级和幂等重放仍待验。见同级验收目录 `self-check-20261202-oQGE8w/isolation-recovery-20261202-oqge8w/evidence/{official-report-before-upgrade,historical-readback,source-access-difference,c06-operator-full-range-proof}.json`。

下方首轮表格记录 11 月 14 日起原实例的结果。当时 A01～A07 已完成用户核验，A06 的 PDF 正式解析和 A07 的实际下游规则影响待补验，A08 用户核验不通过，A09 尚未执行。

**12 月 2 日修复复演。** 从现役库和 C04 复制的隔离副本保留了原运行及其等待版本。在分池候选策略下，18 项门通过，双索引对账为 1、授权泄露为 0。原六题按历史分池策略复跑，向量、BM25、融合 Recall@5 分别为 0.708、0.597、0.708，融合 nDCG@5 为 0.544，四项均低于原门槛。按原命令续办后，识别子运行完成 I1、I2，生成 5 个工作项；I3 读回工作计划时以 `work-plan-missing` 终止，父运行响应 HTTP 500。工作计划已登记，工件上的授权区段修订与正文中的业务区段修订采用不同标识。现场原运行保留在 I1。证据位于本实例 `repair-self-check-J3RtB3/{six-priority,pooled}/`，含质量报告、发布回执和子运行读回。

同一隔离运行在 I2 派发了规则事实提取任务。Worker 消耗 1 个 turn，首次工具请求为读取第 0 页需求。在 C04 复验上下文时，该行动的安全审计记录 `AUTHORIZATION_DENIED`，任务终态为 `AGENT_AUTHORIZATION_DENIED`。同一行动的治理读上下文有 1 个区段、0 个资料授权引用；规则集和必需规则清单工件分别登记了 1 个和 6 个资料授权引用。诊断、审计及授权读回见 `pooled/{rule-facts,rule-fact-audit,rule-fact-auth-readback}.json`。此任务没有产出可接纳的事实。

**原运行在页面和观察器中均显示知识等待。** Chrome 详情显示“等待中”“等待知识准备”，工作项数仍为 0。正式观察器查询一次，记录 `BLOCKED`、`KNOWLEDGE_PREPARATION_REQUIRED` 和原准备任务的精确引用。系统管理员打开健康页，API、PostgreSQL、工件存储和模型网关四行分别显示可用。见实例 `repair-self-check-J3RtB3/live-{wait,health}.{json,png}` 和 `observation-1796168478410/functional.md`。

**I3 经批准修复后再次隔离续办。** 重建独立 PostgreSQL 库、C04 目录及 Qdrant 服务，原父运行、输入快照和精确知识等待引用随备份恢复。原事件通过 18 项分池门，I3 工作计划按同一区段身份读取、保留冻结业务修订。原父运行返回 HTTP 202，子运行在 I3 显示 5 项覆盖，并指明等待规则事实提取任务。适配器 19 项回归通过。见实例 `repair-self-check-J3RtB3/i3-approved/{reprojection,resume,run-read}.json` 和 `adapter-suite.log`。旧副本的任务冻结 5 个资料授权，5 份必需规则清单各登记 6 个；现役原运行保留知识等待，等待 Worker 的授权路径验证。

**A10 规则事实工具在新副本读到冻结规则。** 由同一备份恢复的 `riskflow_facts_j3rtb3` 以原事件重建检索并续办原运行。I3 等待事实任务，5 个工作项可读。C06 为新任务核准 6 个来源授权。Worker 完成 12 次领域工具调用，随后在 4 个 turn 内未登记候选，末次模型输出被 `candidate-version-mismatch` 拒绝，任务状态为 `retryable-failure`。现役任务尚未派发。见实例 `repair-self-check-J3RtB3/fact-worker/{reprojection,resume,run-read,worker-result}.json`。

**A06 自托管 PDF 已解析。** 维护者对原 590 字节 PDF 重试一次，本地 MinerU 成功返回 1 个正文块和 1 个资料段。原件 SHA-256 为 `c89d52a71faa9356059996ac022b407c3f7eb9ceeda01716561e2a9791e2c931`。只读重开正文并排页及解析历史，后者列出两次失败和本次成功。官网对同一文件的两次历史请求均在 120 秒截止时仍为 `pending`，结果为 `MINERU_TIMEOUT`。本地成功回执和截图见同级验收目录 `self-check-20261202-plan07-tGdA0i/{plan07-readback.json,13-side-by-side.png,14-parse-history-after.png}`。

**公共资料入口和权限复验。** 维护者与普通读者均从带工程参数和无工程参数的导航进入公共目录；普通读者可读已发布的指定参考。查询一条导入记录、读取同一工程私有原件，普通读者均收到 404，维护者均收到 200。首批页面仍向读者显示“导入文件”。补上维护资格判断后，现役 Chrome 复验确认仅维护者可见导入按钮和导入记录，读者仍可打开已发布参考。指定账号发布与拒绝读取的浏览器回归通过。见 `repair-self-check-J3RtB3/public-{maintainer,reader}-{default,project}.png`、`public-authority-1796168812699.json`、`live-controls-{maintainer,reader}.json` 和 `public-regression.log`。

**B01 区段和发布范围。** 现役 Chrome 读到一个当前区段，展开历史后有两行。历史链接打开业务修订 1，当前表单选中修订 2。修订 10 的发布窗口列出五个范围，其选项值与原发布记录的五个范围逐项一致，标签分别显示扩径准备、变径空间扩挖、刀盘扩径、盾体扩径和缩径转换的冻结节点。原草稿未登记工序模型发布引用，此处按冻结节点辨认。取消窗口产生 0 个写命令，操作前后 B01 的工程规则发布均为 2 批。见实例 `repair-self-check-J3RtB3/live-scope-1796170981559.json`、`live-rule-scope-preview-1796170981564.json` 和 `scope-release-{before,after}.txt`。

每一步操作完成后，记录页面、动作和实际结果，向用户汇报并等待核验，再进入下一步。不得后台预填工程、规则或业务结果；取消、失败、缺配置和等待均按实际终态记录。

**A15 首次整理记录（文件交付前）。** 12 月 2 日，验收 API、Worker 同时启用该工程的 `source-ingestion-policy@v4`，并继续使用现役检索策略。维护者在 Chrome 对原 `04-地表沉降监测原始记录.csv` 发起新整理。工作区 `source-ingestion-fb5921b9-fbc0-4f27-aa87-903df3cd0f82` 的 Agent 已完成，页面可读各列、原行及复核意见。旧工作区 `source-ingestion-fb4d9002-658a-4fe9-93ef-c8dc7a3b873a` 仍保留缺配置状态。A01-DB-02 缺基线，A01-DB-03 缺复测签认；A01-DB-01 同一基线的三行可供负责人确认时区和指标。尚未形成序列或交付回执。见实例 `repair-self-check-J3RtB3/ingestion/live-review.{json,png}`。

## 本次环境

12 月 2 日修复回归中，资料迁移文件 7 项和工程规则存储文件 15 项通过。发布审计故障用例独立启动 PostgreSQL 并通过，证明成功前的决定、发布、审计和回执一同回滚，原命令重试成功。迁移拒绝旧格式时，CLI 在独立副本上返回 `MATERIAL_UPGRADE_BACKUP_LEGACY_FORMAT`。这轮回归对应自查 13、14；旧库升级取证另记。

| 项目                                  | 实际记录 |
| ------------------------------------- | -------- |
| 日期、操作者、核验人                  | 2026-11-14 08:25（北京时间）；Agent 沿正式 UI 操作；用户待核验 |
| 应用版本、Git 检查点及未提交改动标识  | HEAD `38401fcb364aa415a7b41f708febdc228db96aa5` 加当前未提交实现；初始化时 tracked diff 摘要及清单见独立目录 `environment.json`，不是已提交检查点 |
| 隔离空库名称与独立工件目录            | 新 PostgreSQL 18.6 容器 `34d0ba21df82`；数据库 `riskflow_material_rules_20261114`；目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`；正式初始化至 000074，只创建首个管理员 |
| 旧库副本及升级前备份引用              | 未准备，B01～B05 未执行；原验收库未操作 |
| 浏览器、入口地址及宿主形态            | Playwright Chromium，生产 Web + 正式 `start.mjs --role api` 的 administration-api；同源本地自签 HTTPS `https://127.0.0.1:42295`；合置 synthetic-acceptance |
| LLM 部署版本、任务策略与预算引用      | A01 无工程绑定，未配置或调用 LLM；后续业务模型与策略尚未启用 |
| MinerU、embedding 实际服务与版本      | A01 未配置或调用；后续分别取证 |
| 输入资料来源、真实/合成性质、批准状态 | A01 只使用合成验收账号；无业务资料、规则或结果；普通账号及公共维护授予沿 UI 创建 |

空库只初始化管理员；工程、空间和业务资料沿正式 UI 创建。旧库验证只操作隔离副本，保留原验收库。模型、解析服务或业务输入未齐备时记录阻塞，不使用合成响应填补真实模型证据。

## 空库逐步操作

以下“预期检查”是验收目标；每行的实际结果、证据与用户核验必须在操作后填写。

| 步骤 | 页面与动作                                                     | 预期检查                                                                                                                  | 实际结果/终态 | 证据引用 | 用户核验/问题 |
| ---- | -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------- | -------- | ------------- |
| A01  | 登录、修改初始密码、维护账号与角色                             | 当前会话及维护资格生效；空库未预填工程                                                                                    | 管理员首次改密、创建普通账号和授予公共维护资格成功；2账号、0工程 | 见下方 A01 记录 | 用户核验通过，继续 A02 |
| A02  | 无工程进入公共资料中心，上传规范和参考资料                     | 归属为系统公共；实际原件、解析任务及失败原因可查看；基础接入不依赖 LLM                                                    | 公共维护者上传合成TXT规范/CSV参考，原生解析均成功，保持草稿 | 见下方 A02 记录 | 用户核验通过，继续 A03 |
| A03  | 阅读公共原件、正文、表格及邻块，查看解析历史                   | 原件与精确解析引用一致，真实段 ID 与位置可追溯；返回保留阅读位置                                                          | 原件字节/正文/表格/定位及刷新、单次解析历史已核对；样本均单块 | 见下方 A03 记录 | 用户核验通过，继续 A04 |
| A04  | 公共维护者确认资料及可见范围，再用普通账号读取                 | 真实确认/发布/审计成立；库内共享可读，指定范围按当前资格；维护公共库不获得工程私有权限                                    | 共享规范与指定读者参考发布成功；普通读者均可读，未列入维护者读取参考404；工程私有资料待后续取证 | 见下方 A04 记录 | 用户核验通过，继续 A05 |
| A05  | 创建工程及空间修订，采用规范的明确版本                         | 工程沿 UI 创建；采用固定版本、范围与时点，不生成原件副本                                                                  | 工程和空间业务修订、规范采用成功；精确引用及原件复用已只读核对 | 见下方 A05 记录 | 用户同意记录问题后继续；A05-UI-01/02 待修复 |
| A06  | 拖放或批量导入 PDF/DOCX/XLSX/CSV，设置名称与主分类             | 实际解析分别沿 MinerU/原生解析；可读原件、成功或失败成果，上传不自动等于业务可用                                          | 四文件批量上传、信息保存及登记；CSV/XLSX 原生解析成功，PDF/DOCX 缺 MinerU；原件4/4字节一致 | 见下方 A06 记录 | 用户已核验，继续 A07；真实 MinerU/PDF预览待补 |
| A07  | 修改资料范围/状态/理由，重解析并查看历史；显式提交解析纠错     | 信息修订不改原件；重解析保留历史；只有实际纠错产生对应影响，陈旧修订拒绝                                                  | XLSX 移除/恢复、重解析、精确历史读取及显式纠错完成；原件不变，纠错事件1条、待投递 | 见下方 A07 记录 | 用户已核验；旧标签仅命中幂等冲突，陈旧版本及下游影响待补验 |
| A08  | 发起工程规则编制，查看原文、条款、覆盖与缺项；对话反馈后修订   | 固定真实任务、输入和版本；反馈绑定原会话；来源及强制要求明确，独立策略缺失时显示未就绪                                    | 基础宿主未挂编制接口，列表404；空间可选、工序空、确认禁用；未提交命令或调用模型 | 见下方 A08 记录 | 受阻、未通过；配置前置及未就绪展示待补 |
| A09  | 查看差异，选择精确工程规则和评分候选，先取消再确认             | 取消无业务发布；确认在同一事务形成真实 C07/C19/C16 结果；未选项不转正，陈旧基线拒绝                                       | 未执行        | 待记录   | 未核验        |
| A10  | 启动识别，查看工作项及事实提取任务                             | 输入固定原规则/资料；一次运行共用事实任务，来源工具只读冻结范围；缺项仅阻依赖项                                           | 未执行        | 待记录   | 未核验        |
| A11  | 在原审阅页核对原文与事实，批准/修订并补充缺项后显式恢复        | 实测、原文陈述和估计分别标识；必要 C07 决定真实；同任务/上下文/预算延续，未接纳预写不可消费                               | 未执行        | 待记录   | 未核验        |
| A12  | 核查实际识别结果与追溯链                                       | 工程安全条件违反可成为风险依据；候选合法性约束沿确定性校验收口；资料段→工序→机理→风险记录可读                             | 未执行        | 待记录   | 未核验        |
| A13  | 从真实风险事件进入评估，处理核查/事实/评分等待并恢复           | V3 冻结原工程规则；risk-event 使用真实对象/空间；事实与辅助评分分别沿原任务；P/C、矩阵和评分依据可解释                    | 未执行        | 待记录   | 未核验        |
| A14  | 查看预警、处置、执行反馈与校准建议                             | 原处置约束成立；采纳/执行及校准生效由真实决定控制；后继结果保留原规则和评分引用                                           | 未执行        | 待记录   | 未核验        |
| A15  | 在原监测页面导入文件、登记手工观测、提交接口批次               | 三类接入形成真实序列/样本/回执；按序列显示失败，同 id 同载荷幂等、异载荷冲突，不伪造文件定位                              | 未执行        | 待记录   | 未核验        |
| A16  | 查看来源变更影响、历史报告与审计；撤销资格后刷新受限对象       | 影响按实际登记与分页呈现；普通升级不改历史；撤回/撤权封闭失败，报告不泄露受限正文                                         | 未执行        | 待记录   | 未核验        |
| A17  | 对工程已发布成果填写脱敏共享正文，先取消，再登记草稿并确认发布 | 提交者具备两类当前资格；草稿不自动发布；普通公共读者只能读取摘要，原工程原件及受限依据保持隔离；来源撤回阻止新共享/新发布 | 未执行        | 待记录   | 未核验        |

## 旧库副本与故障证据

| 步骤 | 动作及检查                                                                                          | 实际结果/终态 | 证据引用 | 用户核验/问题 |
| ---- | --------------------------------------------------------------------------------------------------- | ------------- | -------- | ------------- |
| B01  | 记录副本身份、应用/工件备份和报告模式输出；确认目标不是原验收库                                     | 未执行        | 待记录   | 未核验        |
| B02  | 使用正式升级工具执行现有迁移链；核对旧 ID、原件 Hash、解析历史、权限与批准、目录/成员索引及待核对项 | 未执行        | 待记录   | 未核验        |
| B03  | 再次升级、重放历史识别/评估/报告，核对原引用与结果；新事实存在时不做破坏性降级                      | 未执行        | 待记录   | 未核验        |
| B04  | 在隔离测试中注入审计/阶段提交故障，核对接纳、游标、成功回执整体回滚；预写工件不生效                 | 未执行        | 待记录   | 未核验        |
| B05  | 在隔离测试中注入提交后检查点故障，按已提交游标恢复；同键重投不另建任务或重置预算                    | 未执行        | 待记录   | 未核验        |

故障测试可引用对应自动化记录，但须注明输入和替身边界；不得将其填写为真实模型或 UI 操作通过。

## 预置包工具输入

预置登记使用 `node scripts/deployment/import-material-package.mjs --config <部署配置> --manifest <发布清单> --package <MaterialPackageV1文件> --files <本地工件文件表> --actor <当前登记账号ID> --issued-at <本次登记时间> --output <新的回执文件>`。续办时保持同一包ID、资料ID与登记时间。部署配置中的凭据仍由既有秘密文件加载，不放进包或命令参数。

本地工件文件表为 `[{"artifactRef":{"kind":"content-artifact","reference":{"entityId":"…","versionId":"sha256:…"}},"path":"相对文件表的路径"}]`。它提供包内原件、两份正文及批准工件的真实字节；两份正文引用相同时只需一份文件。工具按包内精确引用校验字节及V2正文绑定，再通过C04、原目录服务、解析台账和预置发布服务登记，不重新解释已审核正文。缺字节、错绑定或未知历史信息明确拒绝，不能用文件名或最新解析替代。

每个资料项沿既有阶段事务完成，回执保留实际原件、解析和发布引用；中断可保留草稿、工件及已完成项，按同一命令身份续办。工具不承诺整包跨C04/C03原子，也不替代工程采用、规则确认及本清单逐步人工核验。

## 单步补充记录

- 步骤编号、执行时间、页面地址：待记录。
- 实际动作、输入与权限：待记录。
- 实际结果、终态、错误码或等待原因：待记录。
- 原件/解析/规则/任务/运行/审计等精确引用：待记录。
- 截图或日志路径及敏感信息处理：待记录。
- 真实模型、真实解析与合成业务输入的边界：待记录。
- 用户核验结论、问题及后续动作：未核验。

A01～A04 已完成实际操作并由用户核验通过；A05 用户同意保留 A05-UI-01/02 后继续；A06 用户已核验，真实 MinerU/PDF预览仍待补；A07 用户已核验，陈旧版本分支及下游影响待补验；A08 入口已检查、部署前置缺失受阻；A09～A17、B01～B05 未执行。任务 14.2、最终 verification 与归档以实际操作和核验记录为准。

### A01（2026-11-14 08:25，北京时间）

- 页面：`https://127.0.0.1:42295/ops/access`。初始管理员 `acceptadmin` 首次登录被要求改密，保存新密码后进入正式管理页；初始密码和新密码均只保存在隔离目录的 0600 秘密文件，不写入本记录。
- 实际操作：通过页面创建普通账号 `acceptmaint`（隔离验收公共维护者），再通过原确认控件授予公共资料维护资格。页面显示管理员无需改密、普通账号需首次改密且公共维护已授予，创建表单口令已清空；未开通工程，因此未伪造工程成员或空间角色。
- 读回：正式初始化后为 1账号/0工程；上述 UI 操作后独立数据库只读计数为 2账号/0工程。页面工程开通状态显示“当前没有已登记工程”。
- 证据目录：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`；`environment.json`、`config.json`、`manifest.json`、`api.log`、`a01-result.json`、`a01-first-password-required.png`、`a01-accounts-and-public-grant.png`。生产 Web 包有实际字节/摘要；该清单用于本地功能验收，不代表完整离线发布或 Desktop 验收。
- 用户核验：用户回复“A01 通过，继续 A02”。A01 没有调用 LLM、MinerU 或 embedding。

### A02（2026-11-14 09:02，北京时间）

- 使用普通公共维护账号 `acceptmaint` 首次改密后，无工程进入公共资料中心；通过正式上传和原确认控件分别上传 `合成规范-上传验收-20261114.txt`（282字节）与 `合成参考-上传验收-20261114.csv`，分类为规范/参考。文件明确标注“合成验收样本、待甲方复核”，不是现行工程规范或真实监测事实。
- 正式解析 Worker 沿同一独立部署配置启动，日志为 `worker.log`。TXT 和 CSV 均经真实原生解析成功，页面显示“已解析”和“草稿”，没有确认发布；未调用 LLM、MinerU 或 embedding。A03 的正文/表格/定位与解析历史尚未核验。
- 上传后独立库只读计数为2账号、0工程、0 Agent任务，记录为 `a02-observed-counts.json`。
- 规范原件：`material-import-0af33682ff49a8e4f121f23efee0b4d86d7c3468`，版本 `sha256:aab269a1485589f831a69421d5eedfd5a2888a7cfa5b10c6aebce7fef7a35742`；解析 `material-parse-dcaada18d399b5b0064b8267c649ba8d0884b82a@1`，2026-11-14T01:02:29.086Z 成功。
- 参考原件：`material-import-1ef086fc8e78a0f3e5d313f6f0dd7ab897a713ec`，版本 `sha256:e151f00c8e37e8ff97259b0aa04582abad3afd270d786d575d41c140617a30b2`；解析 `material-parse-7b3b4aa05c525140ef47671c6d49137fe41a817a@1`，2026-11-14T01:02:32.556Z 成功。
- 证据仍在独立目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`inputs/` 两份原文件、`a02-result.json`（实际原件/解析/正文引用）、`a02-progress.json`、`a02-standard-uploaded.png`、`a02-reference-uploaded.png`；API/Worker 日志只记录运行状态。
- 用户核验：用户回复“A02 通过，继续 A03”。上传和技术解析保留草稿，资料发布及业务规则确认沿后续步骤执行。

### A03（2026-11-14 09:16，北京时间）

- 账号仍为无工程公共维护者 `acceptmaint`。从资料列表打开上述两份草稿，分别核对原件、解析正文和并排对照；正式原件 GET 返回字节逐一等于上传文件，TXT 正文可读，CSV 表格显示4列、3行（含标题行），两条数据为施工资料核对、监测记录核对。
- 定位按钮使用服务端真实段标识。TXT 为 `m202f8ed5e22e7b3862ef4c41b4443a77-p56fd1b05a5b45da5ea19afd31c6a595f74f575bfb972868aa66e7ddf13a1ffdd_document-lines_1_5`；CSV 为 `m767f1c67dae6168602dde32f1afaba99-p22ce95eafb516464d18464311e0443dfbdb96dd8995e037db3beeb90468592e5_csv_1-csv_1`。点击后进入并排对照，URL保留精确原件/解析/段；刷新后仍是同一段，再返回目录仍可见原资料项。
- 每份资料的解析历史均只有一项真实成功成果，点击历史条目仍读取 A02 的同一精确解析。两份样本各只有一个解析块，因此没有可切换的邻块或跨页坐标，未制造旧解析或邻接证据；多格式资料及历史修订沿后续步骤实际验证。
- 证据位于同一独立目录：`a03-result.json`（原件/解析/段引用和定位URL）、`a03-standard-compare.png`、`a03-reference-compare.png`、`a03-reference-table-full.png`、`a03-reference-table-right.png`、`a03-standard-history.png`、`a03-reference-history.png`。截图已等待原件正文加载完成，CSV 另有全宽与横向滚动后的右侧内容，四列及完整性质文字已核对。本步只读业务资料，没有重解析、发布、采用或业务模型调用。
- 用户核验：用户回复“核验完毕，请继续”，进入 A04。

### A04（2026-11-14 10:04 发布，10:11 完成读回与补拍，北京时间）

- 管理员沿 `/ops/access` UI 创建普通读者 `acceptreader`，不授公共维护资格；该账号首次登录改密。发布前读者读取两份草稿元数据均为404。当前独立库为3账号、0工程、0 Agent任务。
- 本步发现发布页面固定使用库内共享，未呈现已批准的指定账号范围。已在 `MaterialLibraryPage.tsx` 复用唯一 `MaterialVisibilityV1Schema` 和原发布命令，补可见范围及账号标识选择，空指定范围不可确认；范围进入原确认摘要及意图修订。没有新增账号目录读取权限、公开契约或依赖。
- 公共维护者 `acceptmaint` 在资料信息中将规范设为库内共享，将参考设为指定账号，仅列入普通读者 `account-7295915d-a85a-4c57-ad68-a94d7b61f68a`。两份均先取消，取消时发布请求为0；随后确认各一次，返回真实成功回执。指定范围不包含维护者本人。
- 规范发布 `knowledge-release-05f3cd09-a245-4f3f-80d5-69b5b4801b71@1`，真实 C07 任务 `review-task-07855ad1-d682-457e-87f4-c993625068d5@1`、决定 `review-decision-1f3a14d2-b8ca-4d60-80f5-dfe8f721adc8@1`，审计 `67bd543e-0b61-498e-8b36-830f750914f9`。
- 参考发布 `knowledge-release-6db5060f-e4b9-48ee-ba75-f8f7e0c5370c@1`，真实 C07 任务 `review-task-4be062ee-2b4b-4d43-a2ed-5fa647a2da75@1`、决定 `review-decision-cb15d49c-6be7-42b0-88da-1025c81a9ace@1`，审计 `1beaf211-1b58-4193-9300-13949d743f49`。两次 C16 发布均固定 A02 的原件和成功解析，C07 决定均为维护者的 `approve-publication`；只读核对发布、任务、决定、操作者、命令和审计引用逐一对应。
- 普通读者沿 `/materials` 读取两份发布后的目录、正文/表格、元数据及原件，GET均成功，原件字节仍等于上传文件。随后切回公共维护者，指定参考的元数据和原件均404，参考目录省略该资料，维护资格不能绕过指定范围。当前没有工程或工程私有对象，实际私有对象隔离证据留待后续步骤，不据本步宣称通过。
- 证据目录仍为 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`a04-result.json`、`a04-progress.json`、`a04-reference-check.json`；截图 `a04-reader-without-maintenance.png`、`a04-standard-publication-confirm.png`、`a04-reference-publication-confirm.png`、`a04-reader-standard-published.png`、`a04-reader-reference-published.png`、`a04-reader-reference-right.png`、`a04-maintainer-specified-denied.png`。最后一张已等待当前参考目录真实响应为空及页面显示“暂无资料”后补拍，参考另有横向滚动后的完整性质列。账号密码未写入记录或日志。
- 首次脚本在发布成功后的账号切换遇到登录页空白超时；独立探测及两次续办均未复现，原因未确定，保留失败日志。续办按已保存回执跳过已发布项，未重复创建账号或发布。另修正取证脚本不存在的 `release_ref` 列名，未改业务数据库或生产实现。
- 自动化：相关 Web 三文件92项通过；共享发布/采用与新增指定范围两项浏览器测试零重试通过；全仓类型构建、Web生产构建及相关ESLint/Prettier通过。当前整组38项浏览器未重跑，不能据两项聚焦测试称全量通过。
- 用户核验：2026-11-16 在当前可见桌面的 Chrome 中以 `acceptreader` 登录并打开规范正文后，用户回复“核验无误，请继续”，A04 通过并进入 A05。本步未调用 LLM、MinerU 或 embedding。

### A05（2026-11-16 09:13～09:25，北京时间）

- 页面与操作：全部业务写入在用户当前可见桌面的 Chrome 沿正式 UI 完成。管理员 `acceptadmin` 在 `/projects/opening` 开通 `project-673f38601b74`，指定 `acceptmaint` 为初始风险负责人；随后退出管理员，以该负责人在 `/projects/spatial-scopes?project=project-673f38601b74` 登记工程和空间业务修订。
- 合成工程 `Synthetic-A05-20261116` 的业务版本为 `project-673f38601b74@1`，生命周期为准备中；施工方法 `variable-diameter-shield`、地层条件 `synthetic-soft-clay`、工序阶段 `preparation`，生效 `2026-11-16T01:14:00.000Z`。区段 `Synthetic-Scope-A01`、工点 `Synthetic-Worksite-01`、里程 0–100 米，空间业务版本为 `scope-be1ca8a3-5f83-4af5-a8b1-86df9a9ac7ac@1`。业务区段修订与授权空间修订分别记录，没有把二者版本混为一谈。
- 采用：在公共规范中心选中 A04 已发布的整份合成规范，选择工程根授权范围后确认，页面显示真实“命令已提交”，随后在“工程已采用”读取修订 1 的详情。采用 `adoption-fab6d1dd-34cc-4265-bded-36c6cb32afc8@1`，状态 `active`，生效 `2026-11-16T01:19:58.079Z`，记录 `2026-11-16T01:21:22.223Z`。
- 精确依据：原件仍为 `material-import-0af33682ff49a8e4f121f23efee0b4d86d7c3468@sha256:aab269a1485589f831a69421d5eedfd5a2888a7cfa5b10c6aebce7fef7a35742`，发布仍为 `knowledge-release-05f3cd09-a245-4f3f-80d5-69b5b4801b71@1`；采用范围固定 `scope-be1ca8a3-5f83-4af5-a8b1-86df9a9ac7ac@scope-revision-41b8f020-437a-48ad-84fd-231e83c0147a`，审计 `5529b6fd-f158-4cbd-b0e9-a2d83a02c4a0`。
- 只读取证：在同一隔离库的只读事务中核对工程/空间修订各一条、采用一条、采用审计一条，采用原件与发布引用逐字段等于 A02/A04，授权范围等于当前登记修订。全库仍只有两份系统归属原件，无工程归属原件；当前 3 账号、1 工程、0 Agent 任务。取证程序没有写业务数据库。
- 证据目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`a05-result.json`、`a05-opening-result.png`、`a05-project-revision.png`、`a05-spatial-revision.png`、`a05-adoption-confirm.png`、`a05-adoption-submitted.png`、`a05-adoption-detail.png`、`a05-scope-selector-internal-id.png`。当前可见 Chrome 保持 `acceptmaint` 会话和采用详情页，供用户继续核验。
- 边界与核验：本步为真实正式 UI/数据库操作，工程和区段业务内容明确合成，未调用 LLM、MinerU 或 embedding。用户发现以下可辨识性问题并要求“先记录下来”；问题未修复，A05 不记通过，未进入 A06。14.2、14.3 保持未完成。

### A05 待处理问题（2026-11-16）

- **A05-UI-01：采用范围只显示内部 ID。** 用户在当前可见 Chrome 的“采用到当前工程”窗口发现：范围选项与已选项仅显示 `scope-be1ca8a3-5f83-4af5-a8b1-86df9a9ac7ac`，没有区段名称、工点或里程，无法判断对应的实际范围。该工程已登记区段 `Synthetic-Scope-A01`、工点 `Synthetic-Worksite-01`、里程 0–100 米，界面仍未呈现这些信息。
- 证据：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/a05-scope-selector-internal-id.png`；现有范围选择实现位于 `apps/web/src/pages/MaterialLibraryPage.tsx` 的“采用范围”Select。
- **A05-UI-02：工程已采用列表与详情以内部引用代替业务信息。** 用户在采用详情页再次指出大量内部 ID 无法理解。抽屉以工程 ID 标识工程，以发布 ID 作为列表主标题，详情直接堆放 adoption/release/original/scope 引用、SHA-256 和机器时间，缺少工程名称、规范名称与可辨认版本、区段名称/工点/里程的主要展示。长引用还撑出横向滚动，增加阅读困难。这是实际可用性缺陷，业务采用成功不能替代 UI 验收。
- 详情证据：`/tmp/riskflow-material-rules-acceptance-20261114-JouOdR/a05-adoption-detail.png`。待修方向：列表与详情优先呈现工程名、规范名及业务版本、范围名称/工点/里程、状态与本地可读生效时间；精确内部引用、摘要和机器时间归入可展开的追溯详情。历史名称须有真实读取依据，不能用当前名称冒充历史事实；权限受限或名称缺失时明确表达，不凭 ID 猜名称。范围选择、采用列表和详情需一并核对。
- 状态：**待修复，未验收通过**。用户要求“先记录下来”，本轮只记录问题和截图，不调整公开读取契约或修改界面。后续应让用户通过业务名称与实际范围辨认选项；精确 ID 与版本继续用于追溯。
- 续办决定：用户回复“记录了即可，继续吧”，同意保留 A05-UI-01/02 并进入 A06；该决定不表示界面缺陷已修复或通过验收。

### A06（2026-11-16 11:18～11:29，北京时间）

- 页面与账号：当前可见桌面的 Chrome，`acceptmaint`，工程 `Synthetic-A05-20261116` 的 `/projects/documents?project=project-673f38601b74`。会话已失效时沿登录表单恢复同一账号，全部上传、信息保存与正式登记命令均由可见 UI 发出。
- 输入：复用仓库 `packages/adapters/test/fixtures/structured-document-conversion/` 的四份可重建合成 C12 样例，复制到隔离目录 `inputs/synthetic-A06-20261116.{csv,docx,pdf,xlsx}`，分别 62、1198、590、6478 字节；来源、摘要和大小见 `a06-inputs.json`。没有使用研究原件或甲方真实资料。
- 操作：文件选择器批选四文件后确认导入；文件名作为资料名称保留。批量信息编辑将资料类型设为“其他”、提供单位设为 `Synthetic-Acceptance`、交付时间设为 `2026-11-16T03:18:00.000Z`、覆盖区段选为 `Synthetic-Scope-A01`，保存后再勾选四文件并确认“登记并解析”。批次为 `import-8e63f5f0-c9f4-4bfb-a9a0-1a2a5d343fea`，读回修订28。
- 实际终态：CSV/XLSX 为 `succeeded`，真实原生解析成功；PDF/DOCX 已登记来源和原件，但本次批次项目为 `failed`、`BUSINESS_BLOCKED`。自动解析阶段页面明确显示 `MINERU_DEPLOYMENT_NOT_FOUND`，没有成功 MinerU 成果；正式资料目录显示未解析。成功上传/登记不等于解析或业务理解成功。未启用 LLM/embedding，CSV/XLSX 页面另显示“理解未配置”。
- 原件与成果：四份工程归属原件的正式下载均返回200，字节逐一等于上传输入。CSV 正文为2行3列，保留带换行的引用字段；XLSX 为2行2列，公式缓存值2及数值1.2均可读。两份原生正文各一块、各一条成功精确解析，PDF/DOCX 正式解析历史为空，不补造失败运行或成功正文。
- 精确来源：CSV `s_5e40f6d3ccc8a245dd26b58b7fb4a5fd@1`、DOCX `s_d2f34e39b0b87579446e843657fd58c1@1`、PDF `s_ae1c2250b6dbd78f6c28934bf313762f@1`、XLSX `s_e236aadcbdcc3232838012dcb713e2f9@1`。CSV 解析 `source-parse-5cf6a639b93ddf626d835a0cc11fcc5b1a1820809e3a8364f1213c7fb8949293@1`，XLSX 解析 `source-parse-ba7be98f75519b7a53296ab5803ee6a63abc64efe588c79fd238fc090246ee7b@1`；原件、资料、placement、正文及定位完整引用见 `a06-result.json`。
- 可见限制：PDF 原件页显示“原件预览失败，可下载原文件查看”，下载字节已核对一致；PDF 页面内预览未成功，不据原件可下载宣称预览通过。真实 MinerU 解析仍须配置服务后补验，保持未决。
- 证据目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`a06-inputs.json`、`a06-result.json`、`a06-upload-confirm.png`、`a06-metadata-confirm.png`、`a06-draft-parse-status.png`、`a06-pdf-preview-failed.png`、`a06-xlsx-content.png`。辅助脚本仅登录、查询和下载，无业务命令；断言原件4/4字节一致、两份表格结构/关键值/精确解析及失败格式无成功解析。
- 用户核验：恢复当前可见 Chrome 的 `acceptmaint` 登录并加载 XLSX 并排对照后，用户回复“核验完毕”，继续 A07。真实 MinerU 和 PDF 预览保持未决，A05 两个 UI 问题未修复；14.2、14.3 保持未完成。

### A07（2026-11-16 12:22～12:30，北京时间）

- 页面与输入：当前可见桌面的 Chrome、`acceptmaint`、原工程资料工作台；继续操作 A06 的 `synthetic-A06-20261116.xlsx`，来源 `s_e236aadcbdcc3232838012dcb713e2f9@1`。全部业务写入由可见 UI 发出，辅助脚本仅登录、查询、下载及只读事务取证。
- 适用范围：先取消确认，再以理由 `Synthetic-A07-remove` 提交移除，资料及 placement 修订由1升为2、状态 `removed`；按当前修订以 `Synthetic-A07-restore` 恢复为 `active`、修订3。历史三行保持 `active → removed → active`，空间集合仍为 `Synthetic-Scope-A01@1`；没有验证更换到另一区段。两次修订审计分别为 `ac71af7f-ee2f-4d33-925d-5b7caf5417e0`、`8e8ca40d-5f87-43c8-afa4-75c4c25b7201`。
- 旧标签提交：保留旧修订确认后，在另一标签完成移除，再提交旧标签，页面返回 `IDEMPOTENCY_CONFLICT`，没有覆盖新修订。该错误来自命令回执的幂等冲突，不能作为 `STALE_VERSION` 分支取证；未保存此次失败请求完整载荷，具体复用哪条命令身份未确认。陈旧版本保护仍需独立补验，不记通过。
- 普通重解析：从“处理与清洗”确认重新解析，成功成果从1条增为2条，资料修订仍为3，纠错仍0条；原件与目录变更记录不变。旧解析 `source-parse-ba7be98f75519b7a53296ab5803ee6a63abc64efe588c79fd238fc090246ee7b@1`、新解析 `source-parse-f44c0d0399fe26f94b828cbbb22c07f36c45b84613cfeacf08633fd13268d2ca@1` 均精确可读；从历史选择旧解析并刷新后仍读取旧解析，表格关键值2和1.2保留。
- 显式纠错：选择上述旧、新成果，理由为 `Synthetic-A07 correction rehearsal; native tables identical; no real defect asserted.`，先取消并只读确认纠错0条、修订3，再确认提交。最终资料修订4、纠错1条、成功解析2条，placement仍修订3有效，原件与目录变更记录不变。这是同内容合成引用更替演练，不代表发现或修复了真实解析错误。
- 精确事实：纠错 `web-source-import-project-673f38601b74-mwirm6ar-2@1`，审计 `14947328-9085-454f-9d37-ad3cc8ffe556`；同事务纠错事件 `4b170509-9a52-416a-9eee-9bff854bb618`（`materials.material-parse-corrected.v1`）恰1条，生产命令、原件、新旧解析、理由及审计引用一致。取证时该事件仍为 `pending`，工程规则影响表无行；只能证明事件已登记，未证明下游已消费或影响生效。当前资料规则引用查询为空，不能据此宣称已发布规则或在途运行的失效行为通过。
- 只读验证：原件下载200且与输入字节一致；重解析不写纠错/目录、取消纠错不写、显式纠错恰1条、两条解析按精确引用读取、范围历史及3条维护审计均有断言。当前可见 Chrome 保留“解析历史”抽屉，显示资料修订4与两条成功解析，供用户核验。
- 证据目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`a07-result.json`、`a07-event-evidence.json`、`a07-before-reparse.json`、`a07-after-reparse.json`、`a07-correction-cancelled.json`、`a07-after-correction.json`；截图 `a07-stale-rejected.png`（仅幂等冲突）、`a07-placement-removed.png`、`a07-old-parse-after-refresh.png`、`a07-correction-confirm.png`、`a07-correction-submitted.png`、`a07-final-history.png`。
- 用户核验：用户回复“核验完毕”，继续 A08。陈旧版本、跨区段更换、实际被引用规则及下游影响仍未取证；A05 UI、真实 MinerU 与 PDF 预览问题继续保留。未调用 LLM、MinerU 或 embedding；14.2/14.3 保持未完成，未改业务代码、提交或归档。

### A08（2026-11-16 12:58～13:01，北京时间）

- 页面与账号：当前可见桌面 Chrome、`acceptmaint`，进入 `/projects/rules?project=project-673f38601b74`。工程名称为 `Synthetic-A05-20261116`；列表显示“内容加载失败，请重试”，展开详情为 `TERMINAL_FAILURE`、请求号 `web-request`。辅助只读会话对同一查询取得 HTTP404 `NOT_FOUND`，请求号 `44f95a92-01a2-48a8-94e3-14ab65b06f32`，不是成功空列表。
- 新建窗口：可打开“新建编制会话”，空间可以按业务名称选中 `Synthetic-Scope-A01`；工序下拉显示“暂无数据”，默认用途为识别约束和人工核查。“确认来源选择”禁用，未提交 `prepare-session` 或编制命令；关闭窗口没有创建会话。参考资料选择和补充说明未提交，未生成来源清单或编制结果。
- 部署原因：当前为 `administration-api` 基础宿主，实际配置 `projectBindings=[]`。`scripts/deployment/start.mjs:3702` 仅在 `host.projectRules.http` 存在时注入编制端口；`scripts/deployment/composition/project-rules.mjs:1184` 在无工程绑定时返回 `ready:false`。当前未读到可用的已发布工序，未进一步判断是否曾导入或发布；不把普通工程维护就绪等同于完整规则业务就绪。
- 只读状态：`business.rule_compilation_sessions`、`rule_compilation_revisions`、`rule_compilation_feedback`、`agent_tasks` 均0行。没有伪造工序节点、公开引用、候选、任务或反馈；没有修改配置、重启宿主、调用 LLM/MinerU/embedding。
- **A08-UI-01：缺部署前置显示为通用加载失败。** 当前基础宿主的列表404被页面显示为 `TERMINAL_FAILURE`，没有明确说明编制业务未就绪及所缺前置；不能据此记“独立策略缺失时显示未就绪”通过。该现场只能验证基础宿主缺端口，尚未进入完整宿主内独立策略缺失的业务分支。新建窗口默认宽度下多个选择器过窄、字段换行拆散，也保留截图待修；本轮未修改界面。
- 后续条件：需先准备隔离环境的完整业务宿主及真实工程绑定、已发布工序与评估配置、独立编制模型策略，再从同一入口补验服务端来源冻结、真实编制任务、原文/条款/覆盖/缺项、反馈及同会话修订。不能以已有自动化替身结果或后台插入规则替代。真实 MinerU 与先前 UI/预览/下游影响问题继续保留。
- 只读 scout 补充：完整宿主已绑定工程但缺编制策略时，既有 `scripts/deployment/material-domain.test.mjs:1085` 覆盖可读空会话、编制返回422 `BUSINESS_BLOCKED` 的分支；这与当前基础宿主缺端口的404不同。本轮未重跑该测试，不能代替实机缺策略分支取证。
- 证据目录 `/tmp/riskflow-material-rules-acceptance-20261114-JouOdR`：`a08-readback.json`、`a08-state.json`、`a08-result.json`、`a08-list-failed.png`、`a08-list-error-detail.png`、`a08-process-empty.png`、`a08-new-session-blocked.png`。当前可见 Chrome 停在工程规则页及展开的失败详情，供核对阻塞现场。
- 状态：A08 受阻、未通过，A09 未执行。14.2/14.3 保持未完成，整体仍42/44；未创建 verification、提交或归档。

### 修复change接续（2026-11-16）

用户已批准实施独立 `repair-material-rule-acceptance-blockers`。问题、修复及证据逐项记在[修复清单](../repair-material-rule-acceptance-blockers/issues.md)，本节不改写A01～A08的原始结论。

- 原部署配置按用户指示复用；具体MinerU候选获批准后，API/Worker沿同一数据库、角色、账号、工程及工件根接续。原PDF/DOCX已沿桌面Chrome真实确认解析成功，分别登记1/3段；原件字节、A06导入失败历史及A07成立的XLSX第二次解析保留。参见[正式接续及成果记录](../repair-material-rule-acceptance-blockers/deployment-readiness.md)。用户已核验A06修复通过。
- A07错误信封另修前端顶层code读取；可见Chrome补验新标签资料修订5→6成功，旧标签持5提交明确`STALE_VERSION`。当前隔离库读回修订仍6、最新理由`Synthetic-A07-current-v6-20261116`，旧提交未覆盖，证据`repair-a07-stale-v5-readback.json`及`/tmp/riskflow-a07-v5-stale-result.png`。跨区段与实际规则依赖影响仍待补验。
- A08用户已批准治理准备补案A及资料清洗前置调整A。临时空库已沿真实HTTP发布一份评估配置；工序模型须先沿原C15生成真实准备快照。当前实例候选及恢复步骤已落稿，服务尚未切换，不能据测试或无监听装配宣称实机清洗/编制通过。原14.2/14.3保持未完成。
- 采用业务名称、错误状态、命令唯一身份及PDFworker资源已修；两组完整浏览器回归56项通过，7页PDF翻页/缩放/下载另行通过。自动化不替代真实A08编制或用户复验。
- A08进一步确认首次治理发布的宿主准备循环，已给出[治理准备补案](../repair-material-rule-acceptance-blockers/governance-preparation-supplement.md)，待批准后实施。原编制、来源影响及A09后继验收仍待办，父change14.2/14.3保持未勾选。
- A06修复补验：按用户要求在桌面Chrome直接打开PDF/Word并排对照，分别核验原件预览、正文及表格；用户确认“核验无误，请继续”。本条闭合A06原预览与MinerU缺配置问题，不改写此前失败证据，也不代表A08或整体验收通过。
- 2026-11-17：用户批准清洗准备具体候选后，已切原API/Worker，沿桌面Chrome登记原批准包正文并启动真实MiniMax清洗。1任务完成、全部段保留；任务详情返回丢本地引用后，使用原正式HTTP完成同一任务，取得1准备快照，没有重复调用模型。随后经原C17/C18/C19→C07→C16发布5类基础知识、11类评估配置及1个3成员评分包，共17发布/17份负责人真实决定，非UI全程治理。真实引用、原失败和RAB-11/12新增问题见[修复记录](../repair-material-rule-acceptance-blockers/issues.md)。完整候选已通过API/Worker无监听装配；具体预算、隔离Qdrant和恢复步骤在[接续记录](../repair-material-rule-acceptance-blockers/deployment-readiness.md)，尚待本次服务切换审阅，A08编制/反馈和A09均未执行。原14.2/14.3及42/44保持。

### A08 接续结果（2026-11-17，待用户核验）

- 用户批准完整宿主具体切换后，独立Qdrant健康、API/Worker进入running，仍为原账号、数据库、工程及资料。部署回归3文件43项通过，精确配置、预算及恢复顺序见[激活记录](../repair-material-rule-acceptance-blockers/deployment-readiness.md#激活结果与-a08-真实编制反馈2026-11-17)。
- 当前可见Chrome以acceptmaint选择原区段及真实发布的扩径准备工序，确认来源后建立会话；首轮MiniMax完成，保存一次反馈，再在同会话完成修订。会话 `web-rule-compilation-project-673f38601b74-1841ebfc-1e87-423f-a165-476615bd8113`，修订4。两次业务任务均completed；当前和旧稿可通过原HTTP精确读取，当前稿明确引用首稿及保存的反馈工件。业务写入沿可见UI，辅助只读取证不冒充UI操作。
- 当前草稿为1个人工核查规则、1条款、9来源、1个open待解决问题，coverage为空、校验findings为空。反馈将资料名称、来源版本、原始文件、解析一致性及实际查验版本细化为5项输入，差异为1个成员修改。原文仅支持合成资料管理核查，模型保留缺工程判断依据限制；不据此声称工程风险阈值或覆盖完整。
- 证据在原实例目录：`repair-a08-final-20261117.json`、`repair-a08-http-final-20261117.json`；截图 `/tmp/riskflow-a08-feedback-current.png`、`/tmp/riskflow-a08-clause-visible.png`、`/tmp/riskflow-a08-source-visible.png`、`/tmp/riskflow-a08-diff-visible.png`。当前桌面Chrome已打开同会话差异页，来源正文仍可从条款打开。
- 编制页仍堆内部ID，新增RAB-13，最小来源名称读取[补案A](../repair-material-rule-acceptance-blockers/compilation-display-labels-supplement.md)待批准。用户尚未核验本轮A08；A09发布未执行，实际规则依赖影响仍待补验。父任务14.2/14.3及42/44保持，未创建verification、提交或归档。

### A08 名称修复后待核验对象（2026-11-17）

用户在名称补案确认后回复“继续”，已按批准方案实施。当前可见Chrome打开同一会话修订4的规则正文：人工核查规则分为资料名称、来源版本、原始文件、解析一致性及实际查验版本5项；区段显示Synthetic-Scope-A01，来源使用真实原始文件名。会话、输入、原件和解析等内部ID归入“编号与版本”，原精确引用和反馈不变。进入“来源”可按文件名打开正文；进入“差异”可看首稿与修订稿；“待解决”仍保留缺工程判断依据的问题，“覆盖”仍为空。截图 `/tmp/riskflow-a08-readable-final-desktop.png`，详细验证见[接续记录](../repair-material-rule-acceptance-blockers/deployment-readiness.md#编制名称补案-a-的读取接线2026-11-17)。

契约22项、存储/部署24项、Web96项通过，类型/范围lint/format/依赖及生产构建通过；辅助三桌面尺寸100%和当前1920×1080原生200%可读，不冒称全部尺寸/表单通过。当前正式读回仍2个completed编制任务、1反馈、2草稿、会话修订4；没有重新调用模型或发布。A08用户核验、其它影响/并发/账号切换及剩余尺寸仍待，父14.2/14.3与42/44不变。

### 原库丢失后重新验收（2026-11-19）

原隔离实例的 PostgreSQL 数据已丢失。按用户指示建立新一轮独立空库，从 A01 开始。上一轮发布、会话和取证仍按原记录引用。

- 本轮实例位于 `/home/joshua/.local/share/riskflow/acceptance/material-rules-20261119-wEG6ZR`。PostgreSQL 18.6 将该目录下的 `postgres/` 绑定到容器的 `/var/lib/postgresql`，关闭自动删除。工件、原件、测试输入和本轮证据也在该实例目录。实际发布配置和清单见 `environment.json`、`config.json` 和 `manifest.json`。
- `pnpm build` 通过。生产 Web、正式基础 API 和 Worker 已运行。HTTPS 登录页返回 200，匿名会话接口返回 401。隔离库迁移至 `000074`，初始只创建管理员，读回 1 账号、0 工程。
- **A01 已核验。** 可见桌面 Chrome 沿正式 UI 登录并完成管理员首次改密，创建 `acceptmaint` 并授予公共资料维护资格。数据库只读复核得到 2 账号、0 工程，管理员已改密，普通账号当时仍须首次改密，公共维护资格已生效。账号操作后的页面为 `https://127.0.0.1:42296/ops/access`，证据为实例目录中的 `a01-result.json`、`a01-first-password-required.png` 和 `a01-accounts-and-public-grant.png`。本步未调用模型或 MinerU。用户回复“核验完毕，请继续”。
- PostgreSQL 容器重启前后均读回 2 账号、0 工程，随后确认 API 和 Worker 恢复。备份目录为 `backups/A01-20261119T211129+0800-BDwGE2/`，含数据库逻辑备份和集群角色定义。已读取备份目录并核对校验和，恢复尚未演练。

#### A02 公共资料上传与解析

- 普通公共维护者 `acceptmaint` 完成首次改密。在无工程的情况下，通过正式页面分别上传 `合成规范-上传验收-20261114.txt` 和 `合成参考-上传验收-20261114.csv`。沿用上一轮两份合成样本，两份原件均归属系统。Worker 原生解析成功，规范和参考列表都显示“已解析”和“草稿”。
- 同一隔离库读回 2 账号、0 工程、0 发布、0 Agent 任务。规范解析为 `material-parse-aeec7d65331732ea4b4782fcd6461b0b3eeb4d35@1`，参考解析为 `material-parse-d3cbecc96a0d0a6ab6c56e300f9cfac7733fd16b@1`。实例目录内的 `a02-result.json` 和 `a02-readback.json` 记录完整原件及解析引用。本步未调用业务模型、MinerU 或 embedding。
- 正式页面截图为 `a02-standard-uploaded.png` 和 `a02-reference-uploaded.png`。数据库、角色及工件备份位于 `backups/A02-20261119T211531+0800-3aTRvr/`，已检查归档目录及校验和。
- **A02 已核验。** 用户回复“核验完毕，请继续”。

#### A03 原件、正文与解析历史

- 公共维护者 `acceptmaint` 在桌面 Chrome 从公共资料列表分别打开规范和参考草稿。正式原件接口返回的两份文件均与当轮上传文件逐字节一致。规范正文可读，参考表格有 4 列、2 条数据，表头与施工资料核对、监测记录核对两行均已检查。
- 两份草稿均从解析正文定位到原件与正文的并排对照。刷新后保留同一原件、解析版本与来源段。解析历史各有 1 项，重新选择后读到的仍是 A02 的对应解析修订，再返回目录仍能找到原资料。两份样本各有 1 个解析块，本轮没有可切换的相邻块。
- 实例目录内的 `a03-result.json` 保存精确原件、解析、段和定位地址，`a03-readback.json` 与 A02 的业务读回一致。截图包括两份并排对照、参考表格和两份解析历史。本步未提交重解析、发布或采用。
- **A03 已核验。** 用户回复“核验完毕，继续”。

#### A04 公共资料发布与访问范围

- 管理员沿桌面 Chrome 创建普通读者 `acceptreader`，未授公共维护资格。普通读者完成首次改密后读取两份草稿，元数据均返回 404。
- 公共维护者 `acceptmaint` 将规范设为库内共享，将参考设为仅指定普通读者可见。两份资料均先取消，未发出发布请求，随后各确认一次并取得成功回执。普通读者从目录打开两份正文，元数据和原件均返回 200，原件与上传文件逐字节一致。切回未列入指定范围的公共维护者后，参考目录为空，指定参考的元数据和原件均返回 404。
- 规范发布 `knowledge-release-30575d50-2220-4678-b1e2-44f8378a22ef@1`，参考发布 `knowledge-release-ae77faf7-f657-487f-9e8b-40ab844ead8a@1`。各自固定 A02 原件和解析修订。C07 任务和批准决定、C16 发布及审计的引用与原回执对应。取证脚本首次误判了公共发布的系统命名空间，修正后仅复查原回执及读权限。数据库最终有 3 账号、0 工程、0 Agent 任务和 2 条发布。
- 实例目录的 `a04-result.json` 保存两份范围、回执、复核和审计引用。桌面 Chrome 保留普通读者的参考正文页。数据库、角色和工件备份位于 `backups/A04-20261119T215219+0800-CXGf0z/`，已核对归档目录和校验和。
- **A04 已核验。** 2026-11-25 在桌面 Chrome 恢复 `acceptreader` 登录，两份正文均重新打开。用户回复“核验完毕，继续”。本步未调用模型或 MinerU，工程私有资料的隔离尚未取证。

#### A05 工程开通、区段登记与规范采用（2026-11-25）

- `acceptadmin` 沿桌面 Chrome 开通工程 `project-c1b10cf49f20`，指定 `acceptmaint` 为初始风险负责人。负责人在工程上下文登记合成工程 `Synthetic-A05-20261125` 和区段 `Synthetic-Scope-A01`，工点 `Synthetic-Worksite-01`，里程 0–100 米，工程与区段业务修订均为 1。
- 负责人在公共资料的「规范」中采用 `合成规范-上传验收-20261114.txt`，固定 A04 发布 `knowledge-release-30575d50-2220-4678-b1e2-44f8378a22ef@1` 和授权范围 `scope-030ccd74-2f19-4baf-9f33-5fc841728c6f@scope-revision-749e9d19-c028-42ea-ac1b-250d39a99e0c`。采用修订 `adoption-815e9a88-8fac-4508-9429-69e333c770e7@1` 已生效。只读查询核对了 A02 原件、发布、授权范围和四次操作的审计，全库仍为两份系统原件、两条发布、一个工程和零个 Agent 任务。
- 本轮采用范围和详情显示工程名、规范名、区段、工点及里程，精确引用可以在「编号与版本」展开。选择范围后下拉菜单仍打开，需点弹窗空白处关闭再确认。取证脚本曾误等开通及工程修订的确认弹窗，经页面和数据库核实成功后从已有记录接续，未重复提交。
- 持久实例内的 `a05-ui-result.json`、`a05-readback.json` 和 `a05-*.png` 保存回执、读回与页面证据。数据库、角色及工件备份在 `backups/A05-20261125T103029+0800-XczS9e/`，归档目录和校验和已核对，尚未演练恢复。
- **A05 已核验。** 桌面 Chrome 展示「工程已采用」详情后，用户回复“核验完毕”。本步未调用模型或 MinerU。

#### A06 工程资料导入、解析与原件预览（2026-11-25）

- 负责人 `acceptmaint` 在桌面 Chrome 对 A05 工程批量上传并登记四份合成样本 `synthetic-A06-20261116.{csv,xlsx,pdf,docx}`，名称沿用文件名，分类为「其他」，提供单位为 `Synthetic-Acceptance`，交付时间为北京时间 10:39，覆盖区段为 `Synthetic-Scope-A01`。批次 `import-5495215b-aff5-4854-a5dd-82e466245bef`，重试后修订 31。正式接口下载的四份原件均与上传文件逐字节一致，归属为本工程。
- CSV 和 XLSX 走原生解析。CSV 保留 2 行 3 列及带换行的备注，XLSX 保留 2 行 2 列及数值 2、1.2。DOCX 的正式解析经 MinerU `official-v4` 成功，产出标题、段落和表格 3 段。三份正文均沿精确解析引用可读。
- PDF 和 DOCX 的上传预解析均曾返回 `MINERU_ARTIFACT_PERSISTENCE_FAILED`。DOCX 正式解析成功后，「待整理」仍同时显示「已完成」和「解析失败」，资料目录和正文页显示「已解析」。PDF 正式解析及一次界面重试均为 `MINERU_TIMEOUT`，约 120 秒，最后保存的两次官网状态均为 `pending`。两条失败历史均保留，界面显示 `TERMINAL_FAILURE`，本轮没有成功的 PDF 正文。
- 四份原件在资料页均可预览，PDF 原件第 1 页可显示并选择 `C12 fixture PDF`，DOCX 可并排核对标题、段落和表格。业务理解工作区为 `configuration-missing`，Agent 任务数为零。
- 证据在同一持久实例，包含 `a06-document-readback.json`、`a06-storage-readback.json`、`a06-conversion-evidence.json` 和四份 `a06-*-compare.png`。数据库、角色和工件备份在 `backups/A06-20261125T105153+0800-Lqsi5R/`，归档目录和校验和已核对，恢复尚未演练。
- **A06 已核验，PDF 正式解析未通过。** 用户同意保留本轮超时结果并继续 A07，依据是前一轮同一合成 PDF 已通过验收。用户推测 MinerU 优先额度用尽，当前证据只确认服务在两次截止时均返回 `pending`。

#### A07 资料适用范围、解析历史与纠错（2026-11-25）

- 负责人 `acceptmaint` 在桌面 Chrome 操作 A06 的 `synthetic-A06-20261116.xlsx`，来源 `s_8ab5e5be862c62bdb7aceab423739598@1`。取消移除后未写入；确认移除和恢复后，范围历史依次为修订 1 适用、修订 2 已移除、修订 3 适用。另一标签持修订 1 提交时收到 HTTP 409 `STALE_VERSION`，当时的修订 2 未被覆盖。
- 通过「处理与清洗」执行一次原生重解析，成功成果由一份增至两份，资料修订仍为 3，原件和目录变更记录不变。两份成果都可按精确引用读取，表格值 2、1.2 一致；选中首份成果刷新后仍保持原引用。
- 用两份相同内容的解析成果进行纠错演练。取消后未写入；确认后产生资料修订 4、一条纠错及一条审计。事件 `30b9af4a-3f90-46c7-8765-6cdd507029ff` 同事务登记，状态 `pending`。当前基础 Worker 只消费资料和监测导入事件，工程没有已发布规则依赖该解析。未产生消费回执或规则影响，实际下游影响待补验。
- 通过工程成员和工程上下文页面新建并登记合成子区段 `Synthetic-Scope-A02`，工点 `Synthetic-Worksite-02`，50–100 米。将 XLSX 适用范围从 `Synthetic-Scope-A01` 切到子区段，再恢复至原区段，分别形成资料修订 5、6。只读核对确认修订 6 仍为适用、原件身份及下载字节保持一致，两份成功解析和单条纠错均保留。子区段保留以便追溯。
- 证据为实例内 `a07-result.json`、`a07-cross-scope-result.json`、`a07-event-evidence.json` 和 `a07-*.png`。数据库、角色及工件备份位于 `backups/A07-20261125T121847+0800-Rll8Ai/`，归档目录和校验和已核对，恢复尚未演练。
- **A07 已核验。** 桌面 Chrome 展示 XLSX「解析历史」中的资料修订 6 和两条成功解析后，用户回复“核验完毕”。实际下游规则影响仍待补验。

#### A08 治理准备与编制入口（2026-11-25）

- `acceptmaint` 沿同一实例的桌面 Chrome 上传并登记上一轮已批准复用的合成基础包资料，来源 `s_74bd21f4a822d98724241d2ecbf73577@1`。CSV 已原生解析，下载字节与上传文件一致，证据 `a08-foundation-input.json`。工程规则页显示「工程规则编制尚未启用」，「新建编制」禁用。当前工程为零发布、零编制会话、零 Agent 任务，桌面 Chrome 保留入口现场。
- 持久实例内 `config-a08-governance-preparation-20261125.json` 拟启用工程 `project-c1b10cf49f20` 的治理与清洗准备。策略目录 `data/policies/governance-preparation-20261125.json` 使用新目录版本，复用上轮批准的清洗、知识校验和评分治理策略，绑定新工程。原 MiniMax-M3.1-Flash 部署和清洗 V1 预算保持。实际 API、Worker 均已按候选和原发布清单装配并关闭，未监听、未领取工作或调用模型。证据 `a08-governance-preflight.log`。
- 用户回复“批准”后，仅切换本实例 API 和 Worker 到治理准备候选，沿用原 HTTPS、PostgreSQL 与工件目录。两项服务恢复，HTTPS 匿名会话接口返回 401。切换前备份 `backups/A08-preparation-20261125T123628+0800-B6kawQ/` 已校验。
- 通过桌面 Chrome 对该基础包发起一项正式 MiniMax 清洗任务，真实终态 `completed`，3 次模型调用、2 次工具调用、1 个保留段，无纠正和重试。浏览器进入任务详情后，沿原正式 HTTP 完成同一任务并冻结 `identification-preparation-07215aabfec299c917f20d1f40d834cceace5b31@1`。清洗启动与快照分别取证，完成步骤经正式 API 执行。
- 经 `provision.mjs` 登记候选工件及正式 C07、C16、C17、C18、C19 命令，本轮工程发布工序、机理、规范、案例、组合检索证据库共 5 类、评估配置 11 类及 1 个含 3 条成员的结构化评分包。只读核对 17 条工程发布各有批准决定和审计。另登记并逐字节核对新评估配置 CSV 和现场条件 CSV；现场上下文工件只引用本轮现场来源。数据库读回为 `a08-governance-readback.json`，全量正式回执在实例 `inputs/a08-governance-*`，编制会话为零。

#### A08 完整宿主切换与编制（2026-11-25）

- `config-a08-full-host-20261125.json` 只绑定本轮工程和新的治理发布及现场工件，使用本轮数据与工件目录。API 与 Worker 无监听装配均通过，证据 `a08-full-host-preflight.log`。编制沿用 MiniMax-M3.1-Flash 和上轮独立 V2 预算（4 turns、2,097,152 加权 token、输出权重 4、并发 1、30 分钟）。Embedding 服务只读目录可达，模型摘要匹配，尚未执行编制或 embedding 请求。
- 批准后使用本机已有、与上轮一致的 Qdrant 固定镜像，在本实例启动独立容器，将 `data/qdrant-a08-20261125` 绑定到存储目录并仅监听 `127.0.0.1:19674`。健康检查通过后，将本实例 API 与 Worker 切到完整候选，保留原 HTTPS、数据库和工件。若切换失败，只恢复这两项服务的治理准备配置；保留所有数据库及工件历史。备份 `backups/A08-governance-20261125T124603+0800-0sPNOh/` 已校验，恢复尚未演练。
- 用户回复“批准”后，启动本实例的独立 Qdrant，持久目录按候选挂载且健康检查通过。完整 API 和 Worker 正常运行，HTTPS 匿名会话接口 401，OpenAPI 200。A07 纠错事件已投递，`project-rule-source-impact` 消费回执为 `completed`、尝试 1 次。本工程没有依赖该解析的已发布工程规则，仍未验证实际规则影响。
- 初次冻结来源时，所选区段包含 A06 解析失败的合成 PDF，服务器返回 HTTP 422。沿桌面 Chrome 暂停该 PDF 的适用性后重新选择来源，成功创建会话 `web-rule-compilation-project-c1b10cf49f20-4b71f004-a686-4f99-a900-6a8ca1a9a076`。PDF 原件及两条解析失败记录保持，适用范围修订 2 为已移除。选取原区段、已发布工序「扩径准备」、识别约束和人工核查用途。冻结清单含 6 份工程资料、1 份已采用规范和 1 条合成补充说明。
- 通过桌面 Chrome 分别提交首稿编制和同会话反馈修订，保存 1 条反馈。两阶段各有两项任务达到 4 turn 上限并以 `AGENT_BUDGET_EXHAUSTED` 结束，各自第三项任务完成。六项任务沿用同一已批准预算；失败终态和候选记录保留。两份成功稿均可按精确引用读取，当前会话修订为 8，最新稿状态为 `ready`。
- 修订稿含 1 条资料管理人工核查规则、1 条条款、8 项来源、1 项人工核查覆盖及 1 个未解决问题。差异记录了成员修改、条款新增和覆盖新增。缺项是工程安全条件与识别阈值的依据，仍待补充。数据库审计读回为 17 条工程基础治理发布、0 条工程规则集发布。A09 尚未操作。
- 正式读回见实例内 `a08-compilation-final.json`、`a08-compilation-http-readback.json` 和 `a08-final-audit.json`。桌面 Chrome 取证包括 `a08-verified-{members,clauses,source,coverage,issues,diff}.png`。已有记录确认修订稿可审阅，本次交接没有新增规则发布决定。
- 本轮备份位于 `backups/A08-20261125T130909+0800-L8tA8c/`，含数据库逻辑备份、集群角色定义和工件。已复核全部 SHA-256、数据库归档目录和完整转储流，以及工件包清单和压缩完整性。PostgreSQL 仍运行，实测数据目录绑定到家目录的 btrfs 磁盘，容器自动删除关闭。备份恢复尚未演练。接续见实例目录内 `handoff-2026-11-25-a08.md`。
- **用户核验不通过。** 当前规则只有资料管理要求，缺少拟真工程内容，无法据此判断工程规则编制是否正常。用户同时指出审阅界面较为简陋，要求改进。正式读回显示，修订稿唯一的规则成员引用了资料管理规范，已确认的补充说明也明确要求按该规范核查记录。原稿与读回保留，本次核验停在 A08。

#### A08 拟真工程资料复验（2026-11-25）

- 用户批准先提交当前实现和验收基线，再进行一轮修订。基线为 `7c061987a0fa6a269426275d85b0460bfd8d8474`。仍使用原持久 PostgreSQL、工件目录及工程 `Synthetic-A05-20261125`。本轮任务归修复 change D-14、IP-03 和 IP-09。
- 在 `inputs/a08-r2/` 准备同一工程与工序的四份合成原件：专项施工方案节选、班前技术交底、临时支护验收记录和地表沉降监测原始记录。CSV 含相邻区段、阈值等值及负值、缺基线与缺复测签认。独立人工核验表 `acceptance-expectations.md` 留在实例目录。通过可见 Chrome 上传和登记，4 份原件均与正式下载字节一致，4 份解析成功，两个 CSV 均返回表格块。施工方案沿公共资料流程确认后采用到 A01，发布 `knowledge-release-b5b2fcfc-770d-4dfb-9b7f-1f6572bfd252@1`，采用 `adoption-cbea8318-7742-4b0f-9338-bdfb307e064f@1`。证据为 `a08-r2-source-evidence.json` 及各 UI 回执。
- 在原工程和区段新建独立会话 `web-rule-compilation-project-c1b10cf49f20-f758b54f-39c8-4e02-a7c5-12187e7455ce`，服务端冻结 11 项来源，复核四份拟真原件的精确解析版本均在清单中。沿同一已批准模型和预算完成真实首稿和一次反馈修订。首稿完成于会话修订 2，用 2 turn，含 5 条带原文证据的条款，规则、覆盖和待解决均为空。反馈保存后，修订稿完成于会话修订 4，用 3 turn，共 3 条规则、5 条条款、4 项覆盖、2 个开放缺项。两个真实终态及精确正式读回见实例中 `a08-r2-first-*` 与 `a08-r2-revision-*`。
- 修订稿区分 A01 和相邻 A02 支护验收，分别登记缺基线与缺签认。监测正文和适用条件保留同点、同基线、有符号累计量、绝对值和 `≥ 6 mm`。结构化工程断言却重复阈值比较，未检查是否实际发起人工复核。5 条适用强制条款中的 3.1 班前安排也未单列覆盖。按 `a08-r2-semantic-review.md` 记录为部分符合，A08 保持未通过。只读审计确认工程规则集发布仍为 0，A09 未执行。
- 已部署生产 Web。打开规则页可见三条规则及原始文件名，条款上的精确来源入口高亮方案原文，再按 Escape 可关闭。用上一轮确有修改项的草稿检验双栏，1920px 桌面正常缩放下为双列，原生 200% 下为单列，文档可用宽度和滚动宽度分别为 1920/1920 与 960/960。最终可见 Chrome 留在本轮修订稿，证据 `a08-r2-review-ready.png`、`a08-r2-review-source.png`、`a08-r2-review-comparison-normal.png`、`a08-r2-review-diff-200.png` 和 `a08-r2-review-viewport.json`。聚焦 Vitest 20 项、Playwright 1 项、生产构建、范围内 ESLint/Prettier、OpenSpec strict 及 `git diff --check` 通过。
- 备份位于实例 `backups/A08-R2-before-20261125T134317+0800-2E9Vby/` 和 `backups/A08-R2-after-20261125T135412+0800-Wikz3I/`。数据库、角色、工件及正式读回均通过归档与校验和检查，恢复尚未演练。
- 用户复核指出本轮缺少正式规范依据。在同一 Chrome 会话复查，「公共资料 → 规范」可见两份库内共享文件并可打开新方案正文，两份均为合成文件。「参考」显示暂无资料，A04 的合成参考只授权给指定读者。截图为 `a08-r2-public-standard-open.png` 和 `a08-r2-public-reference-explicit.png`。将合成专项施工方案登记到规范分类并采用，仅验证了接入流程，工程规则草稿没有当前工程已确认适用的正式规范条文作为依据。历史实例标准原文记录不计入本轮导入与采用。

#### A08 正式规范与工程规则编制复验（2026-11-25）

- 使用原持久化实例，新建 B01 验收区段并登记为 `Synthetic-Scope-B01`。五份拟真项目资料为关键节点清单、扩径准备专项方案控制表、现场检查台账、监测原始记录台账和签认台账。专项方案与现场记录区分项目控制值、实际观测和签认状态。人工预期表独立保存于实例的 `inputs/a08-r3/README.md`。
- 批次上传的原件被冻结在根区段，登记工作授权只覆盖 B01。精确工件权限检查拒绝登记，五次失败保留在原批次。通过已有 `source-files` 接口按 B01 精确范围登记同一批原始字节，五份均采用实际 CSV 表格解析。已对照正式回执、两类读取、解析版本和持久工件的原件字节，证据为 `a08-r3-project-http-receipts.json` 和 `a08-r3-project-evidence.json`。该批次导入问题仍开放。
- 住建部发布的 GB 55033-2022《城市轨道交通工程项目规范》原件已上传到公共资料，保留原 42 页与 SHA-256 `907ffd92c569f79f163121904cccce69bc20905f9563854960bd184ca76f6fef`。在 PDF 第 8 页（印刷页 4）核对第 2.1.24 条。公共导入路由改用既有文件体积限额后实际上传成功，首轮 MinerU 官网上限 120 秒时以 `MINERU_TIMEOUT` 结束。原件与失败记录均保留。[住建部公告及附件](https://www.mohurd.gov.cn/gongkai/zc/wjk/art/2024/art_17339_767715.html)
- 复验前的数据库备份为实例 `backups/A08-R3-before-shQg2C0g/database.dump`，SHA-256 与 PostgreSQL 归档目录已核对。PostgreSQL 容器实际绑定实例内 `postgres/`。
- 编制提示 `engineering-rules-v2` 接入原有界工作流。来源工具提供规范段和表格行证据，校验拒绝漏掉条款去向、不可解析的证据、恒真断言及缺运行绑定的自动判定。受阻草稿可读，发布确认只接受就绪范围。两组聚焦测试共 175 项通过，精确来源浏览器回归 1 项通过，生产构建、范围内 ESLint/Prettier、OpenSpec 严格校验和 `git diff --check` 通过。模型正式取证沿本轮来源完成后继续。
- 同一 PDF 的第 2 次官网解析在 20 分钟截止时仍处于 `pending`，以 `MINERU_TIMEOUT` 结束。第 3 次使用已部署的本机 MinerU 4.0.12，识别 42 页并产生含第 2.1.24 条的真实正文及 273 条原响应。质量工件登记时，宿主未复用同一资料的已验证维护决定，补发了过多读取授权，导致解析登记以 `DOCUMENT_CONVERSION_FAILED` 结束。用实际 275 个关联工件复现并核对拒绝位置。修正后同批工件可关联保存，257 个响应的回归通过，随后沿正式入口重试同一原件。
- 第 4 次解析正式成功，成果 `material-parse-d9ada243919050e444b3055252b7697434e5ed3b@1`。已核对解析正文第 2.1.24 条与原件一致。在可见 Chrome 确认公共发布并采用到 B01，采用为 `adoption-565de3c5-beec-4151-98cd-d3ef4925d196@1`。公开目录、发布、采用和解析读回保存在实例 `a08-r3-standard-*`。
- 新建编制窗口列出了两个同名 B01 历史修订。按受权工程上下文读取当前 B01 业务修订 2，经正式 `prepare-session` 固定精确范围。会话为 `a08-r3-prepare-exact-scope`，冻结清单恰含一份已采用正式规范和五份拟真工程原件，逐项核对了精确解析引用。重复修订选择器的问题保留，当前会话可直接打开审阅。
- 真实 MiniMax-M3.1-Flash 的首次提交因候选复写冻结来源而被校验拒绝，达到 4 turn 后失败。该候选还将中文业务名称填作运行适用性值，正式匹配会漏选规则。下一次编制经可见 Chrome 提交了已冻结的三个工程适用性原值及引用已登记来源的说明。之后完成首稿和两次反馈修订，均使用 `engineering-rules-v2` 与原有预算，每项完成任务使用 1 turn。结构化校验、预算台账、反馈、首稿、两次修订和失败历史分别保留。实例证据为 `a08-r3-final-audit.json`、`a08-r3-first-*`、`a08-r3-revision-*`、`a08-r3-intermediate-review-THs5Nx0Z/`。
- 会话修订 7 的草稿有 5 条规则、5 条适用条款及逐条覆盖、6 份冻结来源。两条人工核查对应规范义务和本次作业的临时支护，三个识别约束对应地表累计沉降、沉降速率和周边建（构）筑物沉降。对照规范第 8 页和专项方案表第 2 至 5 行核对原文依据。反馈修订补足基线、签认、连续观测配对、观测时段、异常加测和变更后重新核查。生产选取器使用冻结适用性值选中全部 5 条成员。
- 生产求值器与人工核查就绪计算完成 13 个只读回放。8.0 mm 等值及负向等值未复核时判违反，9.2 mm 有同次复核签认时满足，低于控制值而明知缺复测签认时判违反，事实未知时待核。连续同点同基线观测得 1.4 mm/d，判满足；跨区段不能形成配对。D-01 的 3.2 mm 及具备观测单位和签认的证据判满足。临时支护证据齐备通过该核查，签认不全或只有邻区段记录时均未就绪；缺施工前核查记录同样未就绪。回放事实由人员依据表格行取值，包含一项数值反号反例和一项邻区段核查身份模拟。证据见 `a08-r3-evaluation-cases.json` 和 `a08-r3-evaluation-result.json`。监测时点、岗位与实际签认由核查人员依规则正文和原始台账复核。
- 可见 Chrome 已核验最新草稿、覆盖、两次修订差异，以及规范精确段与 KZ-01 精确表格行。1920px 桌面 100% 为双列，200% 为单列，核对页面无整体横向溢出。证据为 `a08-r3-review-*.png` 和 `a08-r3-review-viewport.json`。浏览器停在本会话规则正文。
- 原 PostgreSQL 容器继续使用实例下 `postgres/` 的 btrfs 挂载，容器自动删除关闭。复验后备份为 `backups/A08-R3-after-20261125T164201+0800-LHr2EZxY/`。数据库归档目录、归档流、角色定义、工件、验收证据包均已保存并校验。恢复演练待办。
- **2026-11-30 用户已完成 A08-R3 草稿核验。** 用户确认此前关于浏览器未显示核验页面的反馈为误报，认为 B01 本版规则较前一版有明显进步，希望进一步优化。复验留存的工程规则集发布数量为 0，A09 仍待发布授权。工程适用性原值与来源引用说明曾由验收人提供给编制任务，Agent 自动取得这些适用性值的能力仍待闭合。

#### A08 工作流升级后续验（2026-12-01）

- 将工作流变更同步到主工作区，沿用原持久验收实例。备份校验通过后应用迁移 `000075`，重启 API 和 Worker，HTTPS 已提供新版 Web。备份位于实例 `backups/A08-R3-after-20261201T085843+0800-wsakRQBu/`。
- 在原 B01 会话 `a08-r3-prepare-exact-scope` 提交修订，直接沿用原来源和已保存意见。工作流版本 `project-rule-compilation@default-1` 完成会话修订 8。新任务的 V2 冻结快照自动带入 B01 适用性原值，与上次核对值一致。模型调用 2 次，累计输入 70,293 token。
- 草稿覆盖 5 条有原文依据的条款，生产选取器选中全部 5 条规则，13 项只读回放均符合预期。Chrome 已打开第 8 版规则正文，用户确认核验完成。数据库中该工程的规则集发布批次仍为 0。任务读回、回放和页面截图位于实例 `A08-workflow-main-Dr4deq/`。

#### A09 工程规则发布（2026-12-01）

- 从第 8 版会话差异页进入发布，选中 B01 就绪范围与工程规则正文。本批次有 5 条工程规则，评分候选为 0。第一次取消确认后，浏览器未发送发布命令，数据库发布批次仍为 0。预览证据位于实例 `A09-preview-9ZcPiu/`。
- 用户明确确认后，经 Chrome 正式命令确认发布。发布批次从 0 增至 1，正式规则集为 `knowledge-release-e64b9159-1ceb-4cd8-8435-7bf671207c67@1`。只读核对确认同一批次关联 C07 批准决定、C16 发布、审计、提交回执及发布事件。正式正文保留 B01 的 5 条规则和 6 份输入来源，本批次没有评分发布。
- 在隔离 B01 验收副本经同一发布入口提交陈旧会话修订，返回 HTTP 409 `STALE_VERSION`，副本发布批次保持 0。Chrome 停在本次正式发布的成功页。回执、数据库核对、陈旧版本取证和截图位于实例 `A09-publish-xGuXTH/`。

#### A10 B01 识别启动与规则覆盖（2026-12-01）

- 经正式 HTTP 启动 B01 识别父运行。复用 A08 的 B01 空间修订 2 和五份冻结工程资料，完成真实 Agent 清洗，在原运行绑定准备快照 `identification-preparation-683f0adf388a98e394cd33b85fd82f62a71b65b2@1`。只读核对确认准备快照的五份来源版本与启动命令一致，父子运行使用同一组工作流包发布引用。
- 识别子流程在 I1 返回 `project-rules-not-ready`。已发布 B01 规则集覆盖扩径准备。按正式工序模型与风险机理，变径空间扩挖、刀盘扩径、盾体扩径和缩径转换同样适用于本运行，但没有 B01 已发布规则覆盖。运行尚未冻结正式识别输入、登记工作项或创建事实提取任务。启动、清洗、恢复回执和覆盖对照位于实例 `A10-identification-86tzxT/`。
- 复核现有资料后确认，B01 范围内登记的五份工程文件均为扩径准备样本。GB 55033-2022 第 2.1.24 条提供关键节点管控和施工前核查的通用义务，其余四个工序的项目控制条件和现场证据仍缺。现有工序及机理发布用于确定适用工序，B01 专项依据需另行补齐。部署预检还发现公共检索和运行事实提取策略尚未配置，本次运行未进入对应阶段。
- 隔离的 PostgreSQL/Qdrant 集成用例「同库 C15 准备至 I1 冻结，C30 核查补录恢复原运行并登记 C21/C08 任务」通过，覆盖缺规则时等待以及依据齐备后的续办。B01 实机仍停在 I1。
- 用户在识别等待页观察到每 5 秒刷新时的闪动。已记录为[后续界面改进 A10-UI-01](../repair-material-rule-acceptance-blockers/issues.md#后续界面改进)。

#### A10 补齐 B01 四工序编制依据（2026-12-01）

- 经正式资料入口登记并解析三份明确标注的合成验收样本，包括四工序关键节点清单、施工前核查方案及现场核查与签认台账。四个样本分别关联实际工序节点。盾体扩径保留项目签认缺项，用于后续核查等待取证。
- 首次来源修订返回 `STALE_VERSION`，入口读到了 A09 发布前冻结的清单。经既有来源修订命令提交当前目录修订、A09 正式发布基线和精确解析证据，原会话成功登记新来源。新编制沿 `project-rule-compilation@default-1` 完成修订 10。
- 新草稿共 9 条规则、5 个就绪工序范围、9 份冻结来源。与 A09 正式正文逐字段核对，原扩径准备的 5 条规则完全一致。四道工序各增加一条人工核查规则及三条原文依据覆盖。发布批次仍为 1。资料、回执、草稿及核对记录位于实例 `A10-b01-supplement-XsyUbp/`。

#### A10 B01 扩展规则发布与识别复验（2026-12-01）

- 用户确认后，在 Chrome 从原会话修订 10 正式发布 9 条规则，覆盖 5 个工序范围。发布批次从 1 增至 2。新发布为 `knowledge-release-467902d5-dd06-4bfe-ac92-114e680c8e68@1`，承接 A09 发布 `knowledge-release-e64b9159-1ceb-4cd8-8435-7bf671207c67@1`。只读核对确认 C07 批准、发布审计、9 条规则、5 个工序范围及 9 份来源。回执、核对及截图位于实例 `A10-b01-publish-XmL3GC/`。
- 实机原 A10 以原等待引用提交 `knowledge-ready`，返回 HTTP 202 且等待状态版本相同。隔离副本以新命令身份重复该续办，也保留原等待版本，且没有重新调用 I1 的规则输入准备端口。C30 把 `knowledge-ready` 映射为 `inputs-ready`，构造已建立识别子运行的续办参数时未传递这一原因。
- 在实机新批次 `a10-b01-five-node-recheck` 绑定原清洗准备快照，父运行 `risk-flow-run:project-c1b10cf49f20:identify-and-assess:3aca199c2445aeb416bc829d0d7d007d` 返回 HTTP 500 `TERMINAL_FAILURE`。识别子运行在 I1 记录 `unrecognized-port-failure`。发生失败前已冻结 B01 适用性快照并通过规则来源读取授权，尚未保存必需规则清单、正式识别输入或工作项。
- 在独立 PostgreSQL 与 C04 副本通过同一 API 和实际冻结输入复现 500。底层是必需规则清单写入前的 `additionalSpatialScopeRefs` 校验：清单正文使用工程空间修订 `@2`，当前授权提供同一区段的权限修订。副本探针用当前授权中同区段的范围修订登记工件访问元数据，正文保留工程空间修订 `@2`。HTTP 返回 202，登记 5 份必需规则清单，I1 进入 `retrieval-index-not-ready` 等待。回放证据位于实例 `A10-b01-i1-replay-JddYOz/` 的 `as-deployed-result.json`、`access-scope-probe-result.json` 和 `original-resume-probe-result.json`。
- 实机验收仍待完成。I1 探针仅在隔离副本执行。当前实机部署缺公共检索和规则事实提取策略绑定，规则事实任务、识别结果及评估均尚未取证。

#### A10 原运行续办与 V2 检索实测（2026-12-01）

- 正式修复由 C30 将精确 `knowledge-ready` 传给原 C24 子运行。I1 清单正文保留工程空间修订，C04 访问范围使用同一区段的当前权限修订。续办重新检查准备条件，同一等待原因沿用原版本。实机以新命令续办原运行 `2511363697d34830b66ffd2266bd8796`，HTTP 202 返回新等待版本。子运行写入 5 份规则清单，从规则未就绪进入 `retrieval-index-not-ready`，沿用原清洗快照和正式规则发布。
- API 和 Worker 已切至 `material-rules-b01-a10-resume-2`，启用公共检索和有界规则事实提取绑定。工程基准从原数据集转换为 V2，保留 6 条查询、标注与阈值。公共基准用两份库内共享合成样本。原 Ollama 服务已从 0.40.3 升至 0.40.16，部署配置登记新的 embedding 部署引用，实测模型仍为相同摘要的 `qwen3-embedding:4b`。
- 沿原事件和原授权重放，两个库内共享材料 V2 索引已激活。指定范围材料的原事件仍返回授权拒绝。GB 55033-2022 的当前解析产生 146 个表格字段，其中 33 组 `(sheet,row,column)` 同时属于多个表，索引读取返回 `MATERIAL_TABLE_COORDINATE_AMBIGUOUS`。原发布和解析引用保留。
- 工程知识用原发布事件执行 V2 重建。实机固定合成基准的向量、BM25 和 RRF Recall@5 分别为 0.639、0.625、0.583，阈值为 0.80、0.80、0.90。双索引对账为 1，授权泄露为 0，查询 p95 为 8.57 ms。质量门拒绝激活工程 V2 代际。原 V1 的历史质量报告亦未通过召回门。
- 新配置生效并完成索引尝试后，再用原运行的当前等待引用续办，仍返回 HTTP 202 和同一等待版本。规则事实绑定已加载，实机尚未创建对应任务或产生识别、评估结果。
- 证据位于实例 `A10-b01-resume-4pMiCv/`。工程和公共实测报告分别为实例 `logs/retrieval-quality/52f93306-4bf3-4de9-86c3-988a92eba74f.json`、`logs/retrieval-quality/daad4892-c3dd-4f2f-963c-745b94037905.json`。识别与父流程、部署组合、检索与 API 端口回归共 192 项通过。

#### 工程检索真实资料复测

- 待补充获授权的脱敏工程资料，优先选用实际施工方案、工前核查记录和风险案例。随资料整理现场查询，并由业务人员标注明确对应的工序、风险机理和原文证据段。冻结资料版本、查询和标注后建立真实资料基准。
- 首轮复测沿用 `qwen3-embedding:4b`（2560 维）和当前检索策略，保留现有六题合成基准供对照。记录每题在向量、BM25 和 RRF 中的排名与漏项，据此判断需要调整的环节。

#### 工程检索扩充合成基准

- 样例采用 `~/Workspace/Paper/RiskFlow/work/案例资料/RiskFlow拟真案例包-v2/`。已核对 11 个主线任务、1 个结构化对照和 6 个挑战变式的输入清单，239 个文件引用均存在。各截面来自同一虚构工程。
- 首轮拟选 T01、T03、T06、T08、T10，各覆盖一个工序。T04 用于检验待核读数，T11 与 T10 对照迟到回执。按各任务 `manifest.json` 的输入白名单与截止时间独立检索，同源格式副本只选一份。由评阅说明辅助拟定查询，最终相关性标注落到白名单内的原文段或记录；评价答案与全期汇编留在索引外。
- 七个截面的隔离检索诊断已完成。按任务白名单切分 1,281 个证据块，冻结 21 条人工标注，使用真实 `qwen3-embedding:4b`（2560 维）及现有 Qdrant 双索引和等权 RRF。向量、BM25、融合前五依次命中 6/21、7/21、7/21，两路前 20 并集覆盖 18/21。T04 未索引稍后才可用的复测和更正；T10 未索引迟到签收、关闭通知及 D21；T11 的签收正文和记录分别排在融合第 3、4。
- 逐题排名、精确标注与复跑脚本位于实例 `A10-synthetic-retrieval-bcoA5p/`。这套标注按指定证据位置计数，等价证据仍需在逐题分析中核对。原六题合成基准保留，B01 的业务资料、发布、索引和运行没有变更，正式检索质量门尚待复测。

#### A10 规范索引重建与 B01 六题复测（2026-12-01）

- 表格证据按页、表 ID、行和列精确读取。隔离回放核对 GB 55033-2022 原解析的 664 个证据块及其中 145 个表格单元格，同页两张表的同坐标各返回正确证据，跨表坐标组合被拒绝。沿原公共索引事件重建后，实机原发布 `knowledge-release-37e36ea2-6944-40ca-a9bf-5364807adfc2@1` 的 664 块索引已激活，通过现行公共质量门。发布仍为一版，原事件完成回执保持，运维审计为 `retrieval-reprojection:b01-a10-gb55033-reproject-acceptance`。
- 合成验收实例的 API 和 Worker 切至 `material-rules-b01-a10-table-corpus-1`。新版本将公共检索与工程合并检索的成员上限从 512 调至 768，以容纳原解析全量证据。沿用 `qwen3-embedding:4b`（2560 维）、原排序策略、六题与质量阈值。API 会话入口和 Worker 启动状态均已复核。
- 工程正式六题复测的向量、BM25、RRF Recall@5 为 0.639、0.583、0.583，阈值依次为 0.80、0.80、0.90。上次实测依次为 0.639、0.625、0.583。RRF nDCG@5 为 0.870，双索引对账为 1，授权泄露为 0，查询 p95 为 9.92 ms。工程代际未激活，A10 保留原 `retrieval-index-not-ready` 等待，本轮未发送续办命令。
- 六题对应的主机理和案例均在三路前两位。RRF 未命中的 9 条标注均为辅助规范条目。沉降题的监测条目在向量第 7、BM25 第 6，前五之外。突涌题和装配连接题的监测条目没有进入 BM25 候选，装配连接题的该条目在向量第 5。
- 澄湾七题使用原两路各前 20 条候选离线重排，标注命中从原融合的 7/21 提至仅加时间的 10/21、再加对象匹配与来源去重的 12/21。组合变体把 T11 签收正文从第 3 提至第 1，但挤掉了 T03 累计位移证据，且 T04 旧点数仍排在当班确认之前。重排仅用于离线对照。
- 读回、重建回执、六题排名和重排证据位于实例 `A10-b01-evidence-retrieval-MVCK9j/`。工程与公共正式报告依次为实例 `logs/retrieval-quality/4e73661d-c5e2-4fea-b607-9b5ec39f43ce.json` 和 `logs/retrieval-quality/c8a32a85-5026-4d42-816b-14383a16f3c1.json`。两套基准均使用合成样本，待甲方复核。
