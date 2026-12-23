# 实际交付与交接

## 当前状态与成果

基线 9d96cb16 加工作区整改，未提交。详情可以独立首读，右栏区分自由会话与工作流，主区承担查找和比较。工作目录及子任务分别续页。助手已确认的业务回执和轮次链接一并保存，停止时保留已显示的部分回答。

## 验收结论

BLOCKED。以下记录分属自动化、既有工作回读、新会话和故障注入。同一识别的现场回应、恢复、终结及追问已经实测。仍缺同一评估批次内混合状态及九类工作和写入矩阵的完整证据。前序 restore-engineering-assistant-dialog 仍开放。

## 实际验证

合成样本，待甲方复核。[Chrome 取证目录](../../../artifacts/rebuild-engineering-assistant-conversations/)含页面截图及合成复测资料。

|Requirement / Scenario / IP-ID|命令或操作|环境/版本/样本|结果|
|---|---|---|---|
|IP-01 首读、错序与恢复|挂起目录、切换详情、返回错误版本、延迟 17 秒再重试|生产 Chrome，处置建议组合排序 c4cee5f6…@1 → 辅助评分 be2a9676…|冷启动不等目录，切换页面后旧详情未覆盖，错版和超时可恢复。见 cold、switched、wrong、timeout、retried|
|IP-01/02/04 详情、双视图与路由|pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/view-mode.spec.ts --output=/tmp/rf-clear-brows-01 --retries=0|整改中间构建，Chromium|24/24，含终态停刷、隐藏恢复和撤权。未覆盖全部业务回执|
|IP-02 历史及草稿|输入未发送草稿、切换工作流、刷新、新建|1050×800 和 1920×1000|原草稿保留，新会话独立。见 draft、chat|
|IP-03 身份与分页|实际目录续页、拒绝异账号游标，等时间任务用临时 SQL 样本走同一读函数|PostgreSQL 000082|20+16 无重复，含无任务根。65 项同时间按 64+1 读完，拒绝跨工作类别游标|
|IP-05 原生查证与上下文|查 DB-01 后追问小时增量，另开会话问候、换题|MiniMax 中国端点 DeepSeek-Flash，下穿铁路段，盾构掘进|5eb6d08d… 两轮各两次请求，1806、2143 tokens。08:00 至 12:00 从 3.2 增至 5.4 mm，平均 0.55 mm/h。e3141f6c… 两轮各一次，601、749 tokens。见 read、follow、chat、other|
|IP-05 停止|流中停止并刷新，核对 assistant_turns|同端点 db30576a…|一轮 stopped，零动作，2 条模型引用，已登记 821 tokens，部分文本仍在。见 stopped、stopreload|
|IP-06 回执|pnpm exec vitest run packages/adapters/test/postgres/assistant.test.ts|PostgreSQL|异目标和重复回执拒绝，停止后回读只有一个链接，独立与根同引用隔离|
|IP-07 集成|pnpm typecheck && pnpm build，Vitest 覆盖 Web、助手、网关与审计|工作区构建|构建通过，存在大分块警告。36 文件 619 项通过|
|IP-04 比较与终态追问|工作台搜索识别、比较两项、打开已结束工作|12 月 22 日 23:19:11 盾构掘进、09:29:01 刀盘扩径|10 项中 4 项终态。前者等现场核查，后者只读追问返回 0/0/0，未据此推断无风险。见 compare、workdone、terminal、awaiting|
|IP-05/06 导出与断线|选择风险概览，要求导出，下载并核对查询版本。另在回执落库后、仍在回答时刷新|生产 Chrome，DeepSeek-Flash，PostgreSQL 000082|5db9df60… 两次请求共 1692 tokens，JSON 含 12 项，来源准确，历史自动刷新。f9115839… 停止，1 张回执，2 条模型引用，仅首个请求返回 794 tokens。部分计量单独呈现，复读同一会话核对 794 tokens。见 selected、exported、afterexport、dropped、usage|
|IP-06 审计|审计与追溯首屏核对四次导出|同库同账号|四对申请、生成均标为工程助手执行。见 audit-new|
|IP-05/06 自动化|助手容量、后台优先、取消、报告范围与摘要测试，助手及 HTTP、模型、审计回归|工作区|分轮 4 文件 47 项和 11 文件 234 项通过，含后项撤权保留前项回执。与早先测试有重合|

|IP-06 R2.5 现场说明|原任务适配器、HTTP、助手及审计等 14 个测试文件|正式迁移 PostgreSQL 合成夹具，规则事实抽取待答|314 项通过。说明在原等待回读，错版、跨工序拒绝，重复登记不改变任务状态，本人仍能另行作答。首次与编译并行跑时登记用例失败，完成编译后定向与整组回归均通过|
|IP-06 R2.3 逐项回执|pnpm exec vitest run packages/adapters/test/postgres/assistant.test.ts|两项启动，首项已登记，第二项在停止后才有领域回执|首项保留，第二项先显示待核实，原请求只读重放。补入匹配的领域回执后两项工作分别可定位。无关联的缺失回执不推断成功|

|IP-04 主区与工作流定位|生产 Chrome 打开 12fcf2af… 的历史启动回执。先点击业务链接，再点击查看本次工作|同一识别 12 月 22 日 23:19:11，1400×875|主区定位盾构掘进识别任务，右栏仍为原自由会话。显式切换后右栏定位同一工作和缩径转换核查，主区不变。见 receipt、receipt-run、receipt-flow。工作台待我回应展示 6 条复核，见 awaiting|
|IP-05/06 回执复验|pnpm typecheck、pnpm build、定向 ESLint、Vitest|最后两轮工作区构建|回执与接口 7 文件 131 项，调整双入口后助手组件 2 文件 28 项通过。仍有大分块警告|

## 审查与问题处理

首轮构建暴露编制页遗留 JSX，清理后重建通过。首次脚本按错误按钮名查找新会话超时，核对实际控件后重跑。原事故任务不在验收库，使用同类任务复现。子任务超过 64 项会丢失后续记录，已补游标。原断线恢复代码仅在整轮没有成功项时取第一笔启动结果，已改为逐项核对。

## 12 月 23 日接续前的状态

首轮导出已生成但主区未刷新，已修复。c921bf21… 首轮回执落库后刷新会误回新对话，见 first-drop。会话位置改在接收首个有效事件时保存，复测没有重复导出。

核对 IP-04 九类工作的业务内容与本人回应。IP-06 已接资料、监测、规则草稿、知识草稿、报告所选对象和待答任务的独立现场说明。仅导出完成真实模型写入和下载核对。其余仍需逐行动作和拒绝实测，任务页说明不会触发本人确认续办。实机仅有七类历史任务，缺知识编制和规则事实抽取。当前选中对象仅支持快捷指令和有限表达，通用工作时间线也未覆盖九类任务的全部业务事实。IP-07 仍需同一批已定级与缺证风险前后对照。原现场任务要求区段第 5 版，现有缩径补页属于第 4 版，不替用户选依据或作现场决定。

### 12 月 23 日桌面复测（合成样本，待甲方复核）

隔离库 assistant_fresh82，桌面 Chrome、生产构建、Cookie、MiniMax 中国端点 DeepSeek-Flash。截图及第五版复测记录在 artifacts/rebuild-engineering-assistant-conversations/。

- source-saved、site、checked、resumed-review、flow-check、precheck、closed、asked。助手 d1da28a7 登记第五版复测资料 s_afbbb1e83f976001c59bef22e84f1061@1。测试人员以 gb-admin 在业务页按预设观测核对正文并登记满足，继续原识别 df31d52da59a132bfdd96dadfa93c706。09:45:16 进检索审阅，09:45:30 子任务完成，预检后继续，09:47:07 根完成，候选、验收、风险均为零。终态追问 f6264f32 说明无风险可评估。追问初次并行读取出现 404，已将轮询推迟至登记事件。
- wrong-monitor、monitor-ok。第 3 版与第 5 版不符，登记拒绝。换到匹配的 ST-01 第 2 版，08:00 的 3.2 mm 已入库，模型 f3b18e35 却查无关资料并称未登记。改为成功后直接显示领域回执，09:00 的 3.4 mm 在 441ddcb4 一次请求后主区与回执一致，回链正确。
- rule-work、rule-progress、rule-end。88d7a190 于 09:57:04 受理缩径转换规则编制，09:58:29 回读第 2 修订，1 条规则、1 条款、25 个来源、0 缺项。未发布。草稿原文仍出现范围和节点内码。
- paired-before、paired-partial。同批拼装连接失效已有两次第 2 级评估。支护变形仅选 13:26 泥水压力，10:02:48 运行 0dce50a0dd96b6e17b98ae189a86256f 取得 P=1，C 缺依据。主区显示未定级，侧栏只显示完成。适用性快照同名难区分，监测项长文溢出。

#### 同批识别风险的补证对照

合成样本，待甲方复核。下穿铁路段，盾体扩径 GB-DEV-008。编号为后缀，按风险、准备快照、输入快照、评分记录逐项关联。原识别 4c32b0e72c13 同时为两条风险准备了 d33d3fb0a9、f9876fc222，均未直接产生评分。

|风险|补证前|补证后|
|---|---|---|
|拼装连接失效 14c00e8bc1|12 月 16 日 13:27:15 和 13:41:14，c448f630d6df@1、29d6f1b90263@1。输入 69041b17b4、aee5050526，P=1、C=8、第 2 级|两条记录、版本、输入引用和登记时间不变|
|支护变形越限 c2d3a95d2c|12 月 23 日 10:02:48，准备 43d89987e7，压力 172 kPa，P=1，缺沉降，C 未算。原终态回读仍未定级|10:10:40 新运行 8403887c829e14b14f5b057481bd9f33，准备 8316c74658，输入 8f129e37e3，10:10:49 登记 6c685c41d281@1。P=1、C=8，暂评第 2 级，地层资料取值仍未参与。沉降 5.4 mm 达到 ≥5 mm，预警 1 条|

同一适用性版本 377504dc97e5@1，同为 12 月 16 日 13:26 的泥水压力 b62a1d72@1，新增沉降 633f44aa@1。paired-fixed、paired-input、paired-after、paired-final 分别为原终态、两项输入、新运行与评分回读。paired-asked 误称需要确定阈值并补齐所有未参与项。修正读面后 paired-corrected 在原会话解释已有规则因缺观测无法判断越限，两轴可计算后才有定级条件。原回答保留。首轮 9 个文件 209 项、调整后 3 个文件 46 项通过，计数重叠。pnpm typecheck 和 pnpm build 通过，useChart 有分块警告。

以上是同一识别批次的独立评估。按 causal_run_ref 对照，库内 6 个各含两条风险的准备批次中，2 批各有两份正式记录，4 批均无正式记录。不能据此认定同一评估根混合状态已实测。

#### 编制工作历史与只读追问

合成样本，待甲方复核。rule-history 中工程规则修订已就绪，原工作流只有 finalize 状态，没有 run-result，助手仍在轮询。独立编制改读同一任务同一运行的就绪修订。rule-fold 将 11 次模型和工具调用折叠到任务下，第一版候选因补充条款无效被拒，第二版完成校验，09:58:31 有草稿登记。切换 API 时有一次 502，重新加载后正常。rule-follow 在原会话真实追问，模型正确区分校验、草稿生成与正式发布。未发布或审批。

助手时间线按获权任务读取清洗、资料接入、知识修订、规则草稿、处置候选及校准送审的登记事实，核对候选检查项数和已知退回原因。此库有七种任务，未覆盖知识编制和规则事实抽取。知识草稿保存与知识编制任务分开验收。部署与容量 3 项、界面和读取 8 项、助手操作和 HTTP 112 项通过，计数重叠。浏览器 23/24，双视图最后一次访问 /overview 于 10:20:27.735 返回 500，dist/index.html 在 10:20:28.580 重建，另行稳定构建复测。

稳定构建单独重跑 view-mode.spec.ts:82 通过，覆盖 25 个页面，两次运行合计覆盖此前 24 个用例。rule-backlink 实测点击“查看本次草稿”，第 2 修订主区与侧栏均为 1 条规则、1 条款、25 个来源、0 缺项。知识登记的空库首次安装测试核对了子区段、错版与错区段，保留完整清单授权，没有取得真实助手保存首版的回执。

#### 双风险实机回读与边界

合成样本，待甲方复核。12 月 22 日 00:44:10 的刀盘扩径运行 738db2b1e6e1 实际登记两条风险，见 batch-both。时间线按评分登记时间显示 00:47:15 渗流突涌、00:47:25 过挖与地表沉降。batch-explain 中真实模型分别答出 P=3、C=8、暂评第 3 级。两条回链分别打开 06f4eacf 与 b1a7a31e，见 batch-first、batch-second。partial-child 另验证单项未定级的链接选择精确子运行 31a5274adf。侧栏首屏至多回读 4 个准备项，超过时提供原运行入口。模型答复不作为评分依据。

10 个文件 212 项回归通过。补充等待分支后助手读取测试 4 项通过，覆盖同批错版、无权、零分和等待缺项，pnpm typecheck 与 pnpm build 通过。双定级、单条部分评分和受控等待分开记录。仍缺同一评估根混合状态的真实业务证据，不能合并算作通过。

#### 指标配置草稿与自然指令

合成样本，待甲方复核。12 月 23 日下穿铁路段 · 盾构掘进，桌面 Chrome、正式迁移 000082、DeepSeek-Flash。导入附件「合成样本，待甲方复核-指标草稿.json」并勾选一份。否定提问未写入，模型对草稿状态的泛化回答未作为业务事实。首次“请把选中的指标体系保存为知识草稿。”误报无工具，使用“保存当前知识草稿”成功。见 draft-ready、draft-denied、draft-natural-failed、draft-saved、draft-detail、draft-readback。

调整后换用附件「合成样本，待甲方复核-自然语言草稿.json」，新会话重试原句，11:18:44 登记成功。由回执打开准确草稿，展开可见新名称“盾构掘进支护压力异常可能性”。只读核对 indicator-system 的修订数 1 → 2 → 3，发布数保持 1。见 draft-natural-ready、draft-natural-retest、draft-natural-detail。此次验证配置登记，知识编制工作流单独验收。构建及类型检查通过，助手回归 9 文件 211 项通过。

#### 处置任务的现场选择与拒绝

合成样本，待甲方复核。12 月 23 日 GB-LINE-SEC01 模拟断面 · 刀盘扩径，桌面 Chrome、DeepSeek-Flash。打开 28d104ab… 第 2 版，选择 5 月 12 日 12:10 已核对、两项资源的现场。输入“请按选中的现场记录生成处置建议。”，未输入编号。首次 f87399c7 只显示待核实。核对无新增排序任务或正式建议后复测。e575c09c 记录 blocked / measure-category-unbound，页面指向处置策略类别绑定，保留现场选择，回链仍为原任务，建议数为零。见 recommend-selected、recommend-reply、recommend-retest。回归 9 文件 213 项通过。该样本仅验证拒绝，未验证生成、候选、登记或采纳。

#### 抽取与编制的前置条件

合成样本，待甲方复核。12 月 23 日 11:33 前核对 assistant_fresh82 的 6 份已发布规则草稿，每份 5 条，运行输入均为空。prepareRuleRuntimeFactManifest 不会产生对应抽取任务。规则事实按本人获权复核结果展示计数，工作列表把内部等待本人确认状态映射为等待。工作目录、助手与部署 10 文件 217 项，生产 Chromium 24 项全部通过。fact-regression-loaded 为刀盘扩径双定级历史，不能算规则事实抽取实机记录。

知识编制的两条候选路径另查。识别知识的 prepareOrReplayAuthoringTask 在当前仓库只查到测试调用，评分规则的部署 startAgentTask 明确返回 DEPLOYMENT_SCORING_AGENT_AUTHORING_UNAVAILABLE。未用导入修订或规则草稿代替编制工作。

11:37:35 按意见续编缩径转换核查。11:39:47 新草稿含一项绑定当前运行观测时点的最终支护压力输入，原文缺少测点、时点和记录方式等依据，未发布。等待时“查看本次工作”使用状态版本 2bef0c0e，结算后为 66531304，两次均返回 404。任务父运行与草稿同指 58910886，改按任务父引用读取，重开和刷新正常。旧浏览器已保存的错误引用需从业务页重新打开。见 rule-input-loaded、rule-input-closed-error、rule-input-reopen。rule-input-question 为首次只读追问，模型只能回答缺项数量。

#### 编制问题回读与补证复测

合成样本，待甲方复核。12 月 23 日 11:45:06 在 58910886 原工作追问，ac9a38d3 正确指出缺少测点、观测时点、单位换算和可定位的复测原文，说明应补同范围的记录模板。见 rule-input-answered。问题只读同版首项，正文最多 600 字。模型用量按首笔请求计，5add9800 保存配置草稿 836 tokens，58750726 处置拒绝 891 tokens，ac9a38d3 追问 4146 tokens。历史失败轮保留。

11:46:45 修订来源后按意见重编，沿“查看本次工作”打开 fe660e09，点击关联任务，主区显示同一发起时刻。11:47:56 任务完成，11:47:58 由同一工作回链新草稿。见 rule-live-reopen、rule-live-linked、rule-live-end、rule-live-backlink。两次编制的模型调用分别为成功 5 次、失败 3 次及成功 2 次、失败 1 次。按已完成调用统计输入和输出分别为 212019 / 7591、70791 / 6869 tokens。没有把失败尝试当作有效草稿。

新增的隔离样本补充说明如下。

> 合成样本，待甲方复核。仅用于下穿铁路段缩径转换演练。《压力恢复复测记录模板》第 1 条。缩径转换完成并恢复支护压力后，在本次运行观测时点，由现场人员在缩径转换支护压力表 P-01 核对稳定复测读数。记录区段、工序、观测时点、测点、最终支护压力实测值、原单位、记录人和复核人。最终支护压力是 P-01 在本次运行观测时点的最终稳定读数，以 MPa 登记，原读数为 kPa 时除以 1000。只接受同区段、同工序、同测点、同时点的复测文件或人工记录，缺失则待补。此处未设通用限值，不能用目标值替代实测值。第 2 条。保留连接检查、压力恢复复测、沉降复核、处置闭环四项核对，由现场人员本人签认后决定是否放行。

**遗留问题。** 新稿已采用 P-01 测点、记录时点、MPa 和 kPa 换算，但仍保留原缺项。正文还把“已标注待补”列为放行条件之一，与缺项时暂停存在歧义。测试人员未签认、未提交发布。见 rule-live-issue、rule-live-validation、rule-live-readiness。界面“待解决”只提供查看，“校验”未列出发现，发布范围选择窗口可以打开。仅查看后退出。代码核对如下。

- packages/core/src/project-rules/service.ts 从原稿继承 issues，propose-resolution 只能建议，发布就绪检查对 open 项阻断相应范围。packages/adapters/src/project-rules/postgres-project-rule-store.ts 在提交事务复验未就绪区段。没有通过实际发布命令验证该拒绝。
- apps/worker/src/project-rules/composition.ts 的 readyScopeIds 依赖提示版本，这两份草稿都未登记该字段。apps/web/src/pages/ProjectRuleCompilationPage.tsx 允许未提供就绪列表时进入确认。建议按同一发布就绪结果显示待处理范围和原因，允许有权人员对照原稿、证据与修订稿决定是否解决具体问题。决定应保留原问题、修订、理由、办理人及时间，助手无权代为关闭。不得因新稿提到该测点自动放行。
- 在补齐实际规则输入并完成有效发布之前，此样本不能计入 rule-fact-extraction 工作流。原规则与已发布版本未变。

回归记录。pnpm typecheck、pnpm build、变更文件 ESLint、git diff --check、openspec validate --all --strict 通过。助手测试含部署读取共 10 文件 219 项通过。scripts/deployment/material-domain.test.mjs 定向同库 C15 案例通过，断言编制等待到结算的任务和运行引用不变。24 项 Chromium 回归在编制身份修复前执行。身份修复后在真实桌面单独复查新旧编制及刷新、详情、草稿、追问。构建保留 useChart 体积提示。

## 12 月 23 日 12:39 至 12:47 续验

合成样本，待甲方复核。核对补充模板后，修订 6 经 DeepSeek-Flash 重编并在隔离库发布。原稿缺项、决定、正式工件和审计已回读，见 [resolve-project-rule-issues 的验收记录](../resolve-project-rule-issues/delivery.md)。未签认任何实际现场结论。

12:46:36 下穿铁路段的盾构掘进工序绑定缩径转换节点，预检一项可启动。新识别根 658e14a2 在 I1 等待，[任务页和助手](../../../artifacts/rebuild-engineering-assistant-conversations/rule-selection-wait.png)都只显示等待知识准备。持久化原因是 project-rule-selection-required。工程规则 52aab9f7（五工序）和 3f145ff3（本次缩径转换）属于不同定义，覆盖同一区段和工序。packages/core/src/project-rules/service.ts 的 selectProjectRulePublication 要求唯一适用发布。当前入口未给出业务选择，等待摘要也没有说明冲突对象。未触发运行事实提取，IP-04、IP-07 保持未完成。

下一步在原单元预检中仅对多套适用规则呈现选择，显示规则名称、范围和发布日期。唯一命中沿用原路径。启动和原任务续办均须保留明确选定的版本，并验证旧任务冻结依据。不可默认取时间最近的规则覆盖另一套定义。此项涉及运行输入和续办契约，需要单独设计。

## 12 月 23 日 13:21 后续验

合成样本，待甲方复核。原识别从 I1 选定缩径转换核查并进入 I3，见 [单元规则选择](../select-unit-project-rules/delivery.md)。DeepSeek-Flash 首轮 2346 输入、114 输出，随后读取事实需求时因整批工件覆盖两区段被拒，任务 966796c6 失败。修复后使用原身份和清单读回三段正文，见 [事实来源](../scope-rule-facts-to-unit-preparation/delivery.md)。回读没有重跑模型。

Chrome 原任务详情显示不可重试，预检仍要求等待完成。部署的 readUnitRun 只转交成功，未传递识别图已有的 agent-task-failed。IP-04、IP-07 仍待实机闭合。

## 12 月 23 日 13:41 至 13:44 真实事实提取

合成样本，待甲方复核。原识别等待已按真实失败结束，见 [失败处理](../settle-failed-unit-fact-tasks/delivery.md)。同库隔离副本 assistant_fact_1342 单独运行新 Worker。以 Chrome 从单元发起识别并打开「查看本次工作」。根 1b5e5a7a、事实任务 5d09b47a，MiniMax 中国端点 DeepSeek-Flash。6 次模型调用和 5 次工具调用后[第一版候选](../settle-failed-unit-fact-tasks/evidence/fresh-dialog.png)缺少最终支护压力。由关联任务进入[详情](../settle-failed-unit-fact-tasks/evidence/fresh-details.png)，在合成样本[声明暂不清楚](../settle-failed-unit-fact-tasks/evidence/fresh-unknown.png)。[第二版](../settle-failed-unit-fact-tasks/evidence/fresh-after.png)保留缺项。累计 8 次模型、6 次工具，输入 42600、输出 1952 token，原预算 2/4 轮。未虚构实测或重复点击消耗预算。

发现详情暴露 inputId、目标种类、空间编号、UTC 及 missing，确认框把任务引用作为标题。侧栏能打开工作和展示两个版本，仍待可理解的回应入口。未通过完整识别评估、知识编制或全部 D-05 验收。

## 13:51 事实核对界面复测

合成样本，待甲方复核。同一条 5d09b47a 刷新后先看[核对事项和原依据](../../../artifacts/rebuild-engineering-assistant-conversations/human-facts.png)，再填补充说明。实机显示规则原文中的最终支护压力实测值、MPa、当地时间及待补充，五列表格 717px，未超出容器。规则原文和模型解释仍较长。展开[确认](../../../artifacts/rebuild-engineering-assistant-conversations/human-confirm.png)显示运行事实提取及创建时间，取消后仍是第 2 版，8 次模型调用、6 次工具。API 切换时旧页轮询有短暂 502，重载后正常。

初次测试读到未重编的严格契约，includeInputLabels 被拒。重新编译后项目规则事实、适配器、SSR 和助手工具四文件 82 项通过，pnpm build、六文件 ESLint、git diff --check、OpenSpec 59 项严格校验通过。读取不到冻结声明时仅显示页内事项序号。此项不替代知识编制、混合评估与写命令矩阵验收。后续可在隔离副本 assistant_fact_1342 接续，需要配置有效模型凭据。不要重复声明暂不清楚。
