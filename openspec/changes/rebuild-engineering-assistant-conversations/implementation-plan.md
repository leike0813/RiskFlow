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
|IP-06 / 6|R2.1–4、H2.1–2|A/assistant-tools.ts† assistantOperations、executeAssistantOperation，A/assistant.ts† serveAssistant，K/model/assistant.ts† runAssistantTurn，A/http.ts，scripts/deployment/start.mjs|用 D-05 矩阵逐项接原类型化入口。移除正则取参。禁止模型指定身份、构造自由路由或代理人工决定|
|IP-06 / 6|R2.1–4|P/postgres/assistant.ts† createAssistantStore，P/review-audit/postgres-review-audit-read.ts PostgresReviewAuditRead，K/review-audit/ui-read.ts ReviewActivityEntryV1Schema、W/api/agentAuditOperations.ts readReviewActivities、W/pages/AuditLogPage.tsx、packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts，C/assistant.ts† AssistantStoredTurn|按 D-06 登记、对账和回读执行方式，在审计列表和详情显示，运行 pnpm exec vitest run packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts，拒绝重放异载荷，保留原匿名历史语义|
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
