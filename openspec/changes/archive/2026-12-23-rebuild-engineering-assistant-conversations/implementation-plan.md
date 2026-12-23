# Implementation Plan

## 1. 实施基线与权威来源

Base commit `d89c06969d8226c7d23e75aead0a37f465fbbdb9`。工作树未清洁，HEAD 不含同批前序 restore-engineering-assistant-dialog 的新增文件、依赖、迁移及未提交修改。必须在保有此前序的工作树实施。先核对 git status --short、前序 D-01–D-10、000081、assistant-dialog 提示和实际调用端，缺失则恢复同批输入后继续，禁止用 HEAD 覆盖。前序未完成实机项仍归其原记录。新交互以本项 specs 和 D-01–D-06 为准，原主规格其余场景继续适用。

## 2. 复用与接缝

|IP|复用位置|边界|
|---|---|---|
|01|apps/web/src/agent/AgentTaskProvider.tsx 的 useAgentTask、openTask、load|一个精确任务读取所有者，不另建详情缓存|
|02|前序 D-01、D-08 的 AssistantDialog 与 AgentDock|沿用 Ant Design X 和原壳层，不新增停靠管理器|
|03|前序 D-02、D-06 的 readAssistantWorkflow、createAssistantRunReader|根归属只算一次，待办与历史共用|
|04|前序 D-10 的 steps、原 AssistantSession 与业务受理回执|时间线由业务事实生成，原任务仍在主区|
|05|前序 D-05、D-09 的 runAssistantTurn 与原 NetworkApiModelGateway|无工具调用者及 C08 不变|
|06|前序 D-03、D-04、D-07 的 invokeAssistant、createAssistantStore|一次业务提交，一份领域审计|
|07|前序 acceptance.md 和 product-review.md|只作历史对照，不复用通过结论|

## 3. 代码变更映射

下表路径前缀 W=apps/web/src，A=apps/api/src，C=packages/contracts/src，K=packages/core/src，P=packages/adapters/src，S=scripts/deployment/composition。† 为前序新增符号或接线，D-ID 按 §2 同行。测试文件见 §6，均沿用现有用例扩展。区间含两端。

|IP-ID / 任务|场景|文件与符号|动作和不可破坏项|
|---|---|---|---|
|IP-01 / 1|U3.1–3|W/agent/AgentTaskProvider.tsx AgentTaskProvider、W/pages/AgentTaskDetailPage.tsx AgentTaskDetailPage、W/agent/AssistantDialog.tsx† useDialog|先拦截目录记录首次请求，再分离详情加载、超时、清理和列表状态，取消恢复时争抢。保留分段游标、原提案版本与会话来源|
|IP-02 / 2|U1.1–4、U2.3|W/agent/AssistantDialog.tsx† Dialog、AssistantProvider、AssistantDialog，W/agent/AssistantDialog.css†，W/agent/AgentDock.tsx AgentDock、useAgentDockContribution，W/pages/ProjectRuleCompilationPage.tsx，W/agent/AgentTaskProvider.tsx compilationPanel|实现 D-01 标签和独立恢复。编制内容回原页，删专用停靠贡献与混合选择。保留无权限和只读壳层|
|IP-03 / 3.0|H1.1–3|新增 packages/adapters/src/postgres/migrations/agent-task/rebuild-engineering-assistant-conversations/000082_assistant_work_directory.ts，deployment/release-manifest.example.json，packages/adapters/test/postgres/postgres-foundation.test.ts，scripts/deployment/entrypoints.test.mjs|按 D-07 添加索引和类别唯一约束，保留旧迁移、旧会话与回退保护。验证 pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts 及 pnpm exec vitest run scripts/deployment/entrypoints.test.mjs|
|IP-03 / 3|H1.1–3、R3.1|C/assistant.ts† AssistantRequestSchema、AssistantResultSchema、step，A/http.ts† assistantRunReader，A/assistant.ts† serveAssistant，A/assistant-read.ts† readAssistantWorkflow、readAssistantWaiting，S/assistant-read.mjs† createAssistantRunReader，scripts/deployment/start.mjs†|增加 works、work、步骤及游标，按原目录与精确读取取交集，兼容旧 taskRef。禁止目录全量拉取、按首个任务猜根|
|IP-03 / 3|H1.2–3|P/postgres/assistant.ts† createAssistantStore，A/assistant.ts† serveAssistant|按规范身份找本人追问，旧绑定显式匹配；独立工作不得串入根。历史资料逐项授权|
|IP-04 / 4|U2.1–3、R3.2–5|A/assistant-read.ts† readAssistantWorkflow、readAssistantApproval，S/assistant-read.mjs† createAssistantRunReader，W/api/assistant.ts† assistantRequest，W/agent/AssistantDialog.tsx† 和同名 CSS|从获权结果、任务、等待与审批构造时间线。区分候选与正式产出，补齐历史分页，根未终结禁输入|
|IP-04 / 4|U1.3、U2.1–2、R3.1–5|W/pages/AgentWorkbenchPage.tsx AgentWorkbenchPage 和同名 CSS，W/agent/AssistantSession.tsx AssistantSession，W/pages/AgentTaskDetailPage.tsx|主区三类目录、两项比较、待办及任务链接。移除工作台重复会话。详情保留四段及原命令|
|IP-04 / 4|U1.3、R3.3–5|W/pages/ 下 identification/UnitIdentificationControls.tsx、identification/ManualChecks.tsx、IdentificationRunPage.tsx、AssessmentStartSection.tsx、AssessmentRunPage.tsx、project/IngestionPage.tsx、ProjectRuleCompilationPage.tsx、WarningTaskPage.tsx|有精确回执才显式调用 openWork，办理后读原状态，避免第二条提交路径|
|IP-05 / 5|R1.1–4、H2.1–2|K/model/gateway.ts ModelGatewayPortV1、K/model/schema.ts 会话请求，P/model/network-api-model-gateway.ts NetworkApiModelGateway，K/model/assistant.ts† runAssistantTurn，apps/worker/src/workflows/assistant-dialog/prompt.ts† defaultPrompt|增加可选原生工具流，复用模型请求和版本发布，去掉固定分类与单次选源。禁动既有冻结提示和专用节点|
|IP-05 / 5|R1.2–4、H2.1–2|A/assistant.ts† serveAssistant、A/assistant-read.ts† readAssistantFacts、resolveAssistantTarget，C/assistant.ts† AssistantStreamEventSchema，W/api/assistant.ts† assistantRequest、W/agent/AssistantDialog.tsx†|逐次授权，串行观察结果，释放名额，按 turnId 合并正文与活动，重连读原轮次|
|IP-06 / 6|R2.1–4|C/assistant.ts、K/model/assistant.ts、P/postgres/assistant.ts、A/app.ts、A/assistant.ts、A/assistant-tools.ts、W/agent/AssistantDialog.tsx、W/pages/{DocumentWorkspace,MonitoringImport,ProjectRuleCompilationPage,knowledgeShared,ReportExportPage}.tsx，apps/api/test/assistant-tools.test.ts、apps/web/test/assistant-dialog.test.tsx、packages/adapters/test/postgres/assistant.test.ts|C/ports/index.ts、P/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts 和同名领域 postgres-engineering-data-catalog.test.ts 返回序列区段。K/project-rules/ports.ts、scripts/deployment/composition/project-rules.mjs 核对编制范围，P/workflow/postgres-report-export.ts 及 postgres-report-export.test.ts 核对报告范围。绑定当前页选择和原指令，复用原端口，校验范围、版本和同轮重放。核对未选、越权、误发布及成功回执。|
|IP-06 / 6|R2.1–4、H2.1–2|A/assistant-tools.ts† assistantOperations、executeAssistantOperation，A/assistant.ts† serveAssistant，K/model/assistant.ts† runAssistantTurn，A/http.ts，scripts/deployment/start.mjs|用 D-05 矩阵逐项接原类型化入口。移除正则取参。禁止模型指定身份、构造自由路由或代理人工决定|
|IP-06 / 6|R2.1–5|P/postgres/assistant.ts† createAssistantStore，P/review-audit/postgres-review-audit-read.ts PostgresReviewAuditRead，K/review-audit/ui-read.ts ReviewActivityEntryV1Schema、W/api/agentAuditOperations.ts readReviewActivities、W/pages/AuditLogPage.tsx、packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts，C/assistant.ts† AssistantStoredTurn|按 D-06 登记、对账和回读执行方式，在审计列表和详情显示，运行 pnpm exec vitest run packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts，拒绝重放异载荷，保留原匿名历史语义|
|IP-07 / 7|全部|本 change 的 delivery.md，执行后生成|记录实际版本、请求、身份、截图和未通过项，不改前序证据|

## 4. 调用与副作用顺序

1. 路由首次读取与工作流选择独立。换身份先废止旧写回资格，再取消请求，最后读取新目标。只有明确终态停刷。
2. 业务受理后才允许以回执打开工作；先验成员、范围和原对象，再查关联、分页和资料。回应走原端口，成功后重新读取，禁止乐观推断已恢复。
3. 发送按 D-05/D-06。排队前登记，取得名额后复验，模型返回后释放名额。写前按原指令、版本及当前权限确认可执行集合，逐项登记、派发、按原身份查收据。失败保留已成立项。前端收到 final 后才结束临时状态。

## 5. Schema、状态与持久化落实

C/assistant.ts 为对话 DTO 唯一来源。D-03 的 WorkKey 和游标、D-04 的来源、D-06 的活动沿原入口传输。复用 000081 JSON 可选字段和原命令表，不新建或回填业务表。原任务预算和原领域事务不变。按用户批准的 D-07 新增 000082 并区分独立身份，禁止静默合并。

## 6. 验收证据矩阵

以下命令在仓库根执行。用例文件即命令列出的路径。

|IP|场景及前置|通过条件|命令|
|---|---|---|---|
|IP-01|U3 全部，非首行终态、挂起目录、错序与撤权|首读不等目录，错误能恢复，旧对象不可操作|`pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts`|
|IP-02|U1 全部、U2.3，多会话与长中文|双入口始终可发现，草稿与焦点独立|`pnpm exec vitest run apps/web/test/assistant-dialog.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/ssr-shells.test.tsx`|
|IP-03|H1 全部、R3.1，无任务根、多子项、独立任务和跨页|同根唯一，权限与游标隔离|`pnpm exec vitest run apps/api/test/assistant-read.test.ts packages/adapters/test/postgres/assistant.test.ts`|
|IP-04|U2、R3 全部，退回后续办与终态追问|业务内容可核对，单一办理入口，根状态控制输入|`pnpm test:browser apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/view-mode.spec.ts`|
|IP-05|R1、H2 全部，分片、连续工具、断流与注入|自然文本免分类，模型按结果继续，停止无后续|`pnpm exec vitest run packages/core/test/model/assistant.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts apps/api/test/assistant.test.ts`|
|IP-06|R2、H2 全部，矩阵逐行正反例、撤权和重放|逐项对齐命令回执与审计，无重复副作用|`pnpm exec vitest run apps/api/test/assistant-tools.test.ts packages/adapters/test/postgres/assistant.test.ts apps/api/test/http-shell.test.ts`|
|IP-07|全部，生产构建与桌面实机|下述实机链全部完成|`pnpm typecheck && pnpm build`|

IP-07 使用本机可见 Chrome、PostgreSQL 正式迁移、Cookie 与 https://api.minimax.cn/v1 的 DeepSeek-Flash。合成样本，待甲方复核。记录实际部署版本、时间、模型请求及用量、脱敏对象引用、界面截图和业务回读，禁止保存密钥和思维链。

- 甲会话核对 DB-01 从 3.2 到 5.4 mm 间隔 4h，追问应能核对 0.55 mm/h。乙闲聊再换题，甲草稿仍在。检查正文分片、活动来源和新旧权限。
- 自由指令启动新识别，进入同一工作，找到实际证据、等待和本人结构化回应，验证原运行恢复、终结及只读追问。另从业务页启动并定位，不能借用历史终态拼接。
- 同批评估记录已定级和缺证两项的标识、依据与前后等级，补证续办后只变化受影响项。抽查九类工作、无模型步骤、命令矩阵、真实审计及回链。
- 重开处置建议组合排序、冷启动和快速切换，在两种视图验证。受控延迟与真实端点分开记。不能完成的人工决定、样本或宿主条件明确记阻塞。

## 7. 文件清单与升级条件

§3、§6 为允许修改的并集，新增本 change 规划和执行后交付记录，不删除既有文件。保护旧工件、历史迁移、锁文件、部署凭据、原图与业务规则。计划外文件、新公共契约、跨层直读、需新增索引或依赖、上游缺少可独立办理的动作，按项目 §3 升级，先完成其余独立项。

IP-06 R2.5 现场说明沿 packages/contracts/src/{assistant,ports/index}.ts、packages/adapters/src/{identification/candidate-finalization/approval-finalization-port,agent-runtime/postgres-agent-task-adapter}.ts、apps/api/src/{assistant-tools,assistant-read}.ts 和 apps/web/src/agent/AgentTaskContent.tsx 接入原登记事务，packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts 验证错版、幂等、仍待本人回应。apps/api/test/http-shell.test.ts 与 apps/api/test/assistant-tools.test.ts 覆盖入口。R2.3 在对话 DTO 追加未确认项序号，沿原会话读路径展示。IP-05 在助手契约区分部分计量，apps/api/test/http-shell.test.ts 与中断会话回读验证。

IP-04/05/06 实机勘误。apps/api/src/{assistant,assistant-tools}.ts、packages/core/src/model/assistant.ts、packages/core/test/model/assistant.test.ts 以成功回执结束写操作，拒绝无关追查。packages/contracts/src/assistant.ts、apps/web/src/{api/assistant.ts,agent/AssistantDialog.tsx} 接收登记事件。apps/web/src/pages/MonitoringImport.tsx 按当前区段版本提供操作。packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts 不将可续办提示混入缺项。以原预检测试、助手测试及实机核对。

IP-04 部分评分。apps/api/src/{assistant,assistant-read}.ts 共用 run-read，沿完成消息链接原评估。apps/web/src/pages/{AssessmentRunPage,assessmentResponseShared}.tsx 在无指标名时显示参与情况和缺证原因。以同批风险补证前后实机对照验证。

IP-04 同批复测勘误。apps/web/src/pages/AssessmentRecordPage.tsx 从结论区移除档位内码，保留明细。apps/api/src/assistant.ts 区分阈值尚无法判定与缺少配置，已定级摘要与主区暂评标注一致。

IP-04 scripts/deployment/composition/assistant-read.mjs 在当页获权任务内聚合候选检查与已登记的业务产物。工程规则以同一任务同一编制运行的就绪修订为独立工作终态。知识编制以关联修订提交为准。apps/web/src/agent/AssistantDialog.tsx 按任务折叠调用记录，保留时间、用量和失败。scripts/deployment/assistant.test.mjs 核验独立工作终态，实机复测编制历史及追问。

IP-06 apps/api/src/{app,http}.ts 将助手当前区段传给知识草稿 resolveScopes，scripts/deployment/start.mjs 在合并授权前验证每个来源业务区段，scripts/deployment/entrypoints.test.mjs 复用空库开通后登记的子区段监测资料，核对授权集合、错区段和错版。

IP-04 规则草稿回链。scripts/deployment/composition/assistant-read.mjs 只传同任务、同运行就绪修订的会话号、版本和登记时刻。apps/api/src/{http,assistant-read,assistant}.ts 经本人 read-draft 读取该版本摘要，拒绝或错版不带出计数、链接。复用原规则页版本参数，验证历史追问和回链。

IP-04 R3.5 scripts/deployment/composition/assistant-read.mjs、apps/api/src/{http,assistant-read,assistant}.ts 按准备版本回读各项、精确风险名称和来源，区分混合批次与单项。apps/api/test/assistant-read.test.ts 验证混合分流和错版。实机抽查双风险原记录、单项缺证和补证记录。

IP-06 评估配置草稿。apps/web/src/{pages/AssessmentConfigurationImport.tsx,api/operations.ts} 共用 prepareKnowledgeDraft 的载荷和原基版查询，仅向 saveKnowledgeDraft 提供唯一选中的候选。apps/api/src/assistant-tools.ts 复用 KnowledgeDraftPayloadSchema 和现有登记分支，区分指标、矩阵及措施库链接。沿用 apps/web/test/api-client-openapi.test.ts、apps/api/test/{assistant-tools,http-shell}.test.ts，实机检查修订回读、原发布不变及拒绝发布。

IP-06 packages/contracts/src/assistant.ts、apps/web/src/{agent/AssistantDialog,pages/knowledgeShared}.tsx 及 apps/api/src/assistant-tools.ts 共用页面对象授权检查与知识类型名。apps/api/test/assistant-tools.test.ts 增加对象前置、类型冲突、否定、提问及复合发布拒绝。生产 Chrome 验证页面所选配置和回执版本一致。

IP-06 apps/web/src/pages/GenerateRecommendation.tsx 仅在可办理且已选现场时提供任务与现场版本。packages/contracts/src/assistant.ts、apps/api/src/assistant-tools.ts 沿用 generateRecommendation 的任务回读、单元校验和生成命令，apps/api/test/assistant-tools.test.ts 覆盖原话与目标，采纳仍须本人办理。

IP-06 明确拒绝按原操作回执记账。packages/contracts/src/assistant.ts 共用原因说明，apps/api/src/{assistant-tools,assistant}.ts 将拒绝传给 packages/core/src/model/assistant.ts 结束本轮批处理。apps/web/src/{agent/AssistantDialog,pages/GenerateRecommendation}.tsx 留下原选择。packages/core/test/model/assistant.test.ts 区分已有回执的拒绝与断线。

IP-04 scripts/deployment/composition/assistant-read.mjs 与 apps/api/src/http.ts 在当前任务页内传递一份等待或完成的规则事实任务引用。apps/api/src/{assistant,assistant-read}.ts 沿用当前 agent-task.read 和 ruleFactReview.query，packages/contracts/src/assistant.ts、apps/web/src/agent/AssistantDialog.tsx 仅在对应任务旁显示状态计数。apps/api/test/assistant-read.test.ts 验证部分结果不外泄、不误报全部。

IP-04 scripts/deployment/assistant.test.mjs 核对 waiting-user-confirmation 在目录和关联任务均显示为等待回应。可重试失败不得解锁工作终态。

IP-03/IP-04 packages/adapters/src/workflow/postgres-workflow-adapter.ts 的 readProjectRuleCompilationAttempt 沿会话最新运行与登记过的等待任务读取 parent_run_ref，scripts/deployment/material-domain.test.mjs 核对运行中和结算后的原工作引用。沿用编制页和助手精确引用契约。

IP-04 apps/api/src/assistant-read.ts 沿 read-draft 读取非空问题页，复用同版草稿权限，首项摘要随完成步骤展示和追问，apps/api/test/assistant-read.test.ts 覆盖错版不混用和多项区分。

IP-04 R3 实机核对。packages/contracts/src/project-rules/index.ts 和 packages/core/src/project-rules/fact-review.ts 增加可选逐页业务说明，apps/web/src/api/operations.ts 透传，apps/web/src/pages/RuleFactsReview.tsx 展示含义和本地时间，apps/web/src/agent/AgentTaskContent.tsx 使用业务标题。packages/core/test/project-rules-runtime-facts.test.ts 验证页界与缺失，复用 5d09b47a 桌面验收。

IP-04 R3.2 知识编制。scripts/deployment/composition/assistant-read.mjs 由完成的任务关联精确修订，时间取 knowledge_revisions.recorded_at。apps/api/src/http.ts 传内部引用，apps/api/src/assistant-read.ts 按本人权限读取对应修订，复用 apps/api/src/assistant-tools.ts 的知识草稿路由。apps/api/test/assistant-read.test.ts 验证同版、错版与拒绝，实机检查修订晚于候选且可打开。无公开契约变更。
IP-04 apps/web/src/agent/AgentTaskContent.tsx 按任务类型区分知识修订与正式发布；知识编制的关联任务仅表示已提交修订。核对知识编制的终态只读追问。
IP-03/04 R3.1 识别和评估的事实抽取只随运行展示。packages/contracts/src/assistant.ts 共用独立工作类型，scripts/deployment/composition/assistant-read.mjs 与 apps/api/src/assistant-read.ts 统一归属。scripts/deployment/assistant.test.mjs、apps/api/test/assistant-read.test.ts 和 Chrome 复验工作台、根对话与关联任务。

IP-06 资料登记实机纠偏。packages/contracts/src/assistant.ts 接受页面动作“登记为工程资料”，沿用唯一选择和原话约束。apps/api/src/{assistant-tools,assistant-read}.ts 共用精确资料版本路径，仅受理时打开待整理。apps/api/test/assistant-tools.test.ts 复用指令、拒绝及版本测试。Chrome 复核正式正文和只读目录。

IP-06 D-05 复用已选输入。packages/contracts/src/assistant.ts、apps/api/src/{assistant-tools,assistant}.ts 和 apps/api/test/assistant-tools.test.ts 接受监测、执行、反馈、评估页所选版本，保持当前单元、本人权限和拒绝边界。apps/web/src/pages/MonitoringImport.tsx 按区段身份与原目录读取，MonitoringDetailPage.tsx 复用冻结表单，ResponseExecutionSection.tsx 复用执行与反馈表单，AssessmentStartSection.tsx 复用准备与启动。复测单元权限、缺输入、精确链接和回执。无迁移或依赖变更。

IP-06 R2.5 现场说明复测。apps/web/src/agent/AgentTaskContent.tsx 在同一等待重开时回填登记原文，用户可自行改写或暂不清楚，原确认入口不变。实机刷新核对未提交状态。

IP-06 反馈目录及本人提交按当前单元授权。apps/api/src/app.ts、apps/web/src/api/operations.ts 复用已有区段解析，ResponseExecutionSection.tsx 在执行详情只读执行、办理反馈，不重复登记。apps/web/src/pages/assessment-response.css 约束字段宽度。用真实区段反馈资料、独立行动及采纳后反馈复测。

IP-06 scripts/deployment/composition/assessment.mjs 的 artifactSourceScope 合并处置与校准所需范围，scripts/deployment/assessment-composition.test.mjs 扩展原任务启动测试。apps/web/src/pages/ResponseFeedbackSection.tsx 按实际偏差显示业务词和本地时间。

IP-06 校准任务完成后的原等待续办。packages/adapters/src/workflow/postgres-workflow-adapter.ts 和 packages/adapters/test/workflow/postgres-workflow-adapter.test.ts 共用 A3/A4 精确等待目录。scripts/deployment/start.mjs 和 scripts/deployment/entrypoints.test.mjs 只对完成的校准任务通知当前父等待，失败恢复仍须本人权限和原任务证明。

IP-04、IP-06 评估办理。packages/contracts/src/ports/index.ts 和 packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts 在适用性目录投影登记时间，同目录对应适配器测试核对。packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 补历史观测业务名称。apps/web/src/api/{operations,assessmentScoring}.ts 与 pages/{RuleSetsPage,AssessmentScoringReview,ReviewDetailPage}.tsx 复用档位显示，缺分时不提供直接接受。pages/{AssessmentStartSection,PendingAssessmentPage,assessmentShared}.tsx、pages/assessment-response.css、components/{HistoryBatchList,ObservationCompare}.tsx 约束快照列表、分开读取等级。apps/web/test/browser/{identification-review,assessment-warning-response}.spec.ts 验证退回、改判与分页，Chrome 复核已有候选。

IP-06 回执打开。apps/web/src/pages/ResponseRecordEntryPage.tsx 将已定位的任务记录交给 responseLocatedRecordPath，保留独立记录路径。apps/web/test/browser/assessment-warning-response.spec.ts 从只有子记录三键的反馈回执打开，核对所属任务、页签和原版本。

IP-06 校准回执详情。apps/web/src/pages/WarningTaskPage.tsx 去除内部读面说明，ResponseCalibrationSection.tsx 复用 EvidenceLink 定位来源，模型原始说明按需展开。回归独立执行、反馈和校准审批路径。

IP-06 评分回执和审批待办共用 apps/api/src/assistant-tools.ts 的 decisionPath，apps/api/src/assistant-read.ts 使用同一路径。apps/web/src/pages/ResponseRiskMainlineSection.tsx 与 components/EvidenceDrawer.tsx 去除重复说明。PendingAssessmentPage.tsx 复用同列普通链接样式，快照同时显示页内序号和登记时间。

IP-06 负向核对。apps/api/src/assistant-tools.ts 区分校准任务未取得、评分与校准明确拒绝、提交结果未知。apps/api/src/assistant.ts 只在明确拒绝时落未受理回执。apps/web/test/browser/page-migration.spec.ts 与处置浏览器测试共同按审批业务入口定位，保留实际目标版本和中断补办断言。

IP-06 评分送审的工件读取复用 mapArtifactErrorToModuleError。packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 及 packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts 验证不存在的候选版本返回领域错误，未知技术故障维持待核实。

IP-04 补证入口。packages/contracts/src/ports/index.ts 与 packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 从部分评分的原输入和准备快照读取 partialStart。apps/web/src/api/operations.ts 解码，pages/{PendingAssessmentPage,AssessmentRunPage,assessmentShared}.tsx 共用初评地址。apps/web/test/assessment-scope.test.tsx 与原部分评分实机核对范围、版本及未自动提交。

IP-04 Chrome 首屏修正。启动时 PendingAssessmentPage.tsx 收起重复队列，AssessmentStartSection.tsx 先显示本次输入。apps/web/test/browser/assessment-warning-response.spec.ts 在表单中切换来源并核对请求范围。风险选项复用摘要的精确版本判断，核对切换单元后旧选择清空、唯一快照重新带入、多条风险等待选择。
