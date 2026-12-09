# Implementation Plan

## 1. 实施基线与权威来源

- 固定 base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（本计划撰写时的 `HEAD`）。
- 工作树状态：相对该 base commit，`apps/web`、`packages/*`、`apps/api`、`apps/worker` 的生产代码未修改；未跟踪内容只有本批 change 目录与 `docs/design/`（原型参考副本，非运行依赖）。本计划的符号与行号均以该 base commit 为准。
- 权威来源：本 change 的 `specs/**`（三份 delta）、`design.md`（D-01～D-15）与已批准的《RiskFlow 简化操作流 UI 分阶段重构计划》S06 段。
- 跨阶段契约来源：`simplify-01-shell-scope-and-view-modes`（来源 S01）的 design.md D-01～D-17 与「跨阶段公共契约」章节。S06 只消费其中的路由与别名契约表、上下文写入规则、模式语义与共享组件契约，不重新定义。
- 就绪判断：S01 的规划工件已固定公共契约，S06 的施工图可在其之上写齐；但 S01 的代码尚未落地，S06 的实现必须按 S01 design 的契约接线。若 S01 的共享组件 props、路由表或上下文写入规则发生变化，按 S01 D-17 升级并重规划本计划，不得自行改语义。
- 范围提醒：本计划不引入依赖、不新增读面与写命令、不改运行时预算与工具白名单。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/api/agentAuditOperations.ts:160` `AgentTaskSummaryView`、`:418` `AgentTaskDetailView`、`:129` `AgentTaskRefView` | 会话头与消息流只由既有详情投影组装 | 不得新增读面或拼装第二套会话正文 |
| IP-02 | `apps/web/src/components/ViewDisclosure.tsx:6` `ViewDisclosure`、`apps/web/src/components/TechnicalDetails.tsx:5` `TechnicalDetails` | 折叠区与可展开技术详情 | 不得另造折叠控件或删除事实 |
| IP-03 | `apps/web/src/agent/agentShared.tsx:551` `AgentProposalPanel`、`:167` `AgentCard`、`:147` `AgentField`、`:184` `AgentEmpty`、`:103` `TaskStatusChip` | 确认卡字段展示与卡片外观 | 不得复制提案字段定义或改动确认语义 |
| IP-04 | `apps/web/src/agent/AgentTaskProvider.tsx:170` `AgentTaskProvider`、`:249`–`:254` 工程切换清理 effect、`:155` `useAgentTask` | 会话级原位置状态随同生命周期清理 | 不得新建第二个 Provider 或另存任务副本 |
| IP-05 | `apps/web/src/agent/AgentDock.tsx:52` `AgentDockContent`、`:193` `AgentDock`、`:212` `useAgentDockContribution` | 停靠助手页签渲染会话视图 | 不得复制会话正文或新增停靠页签 |
| IP-06 | `apps/web/src/pages/MaterialLibraryPage.tsx:328` `MaterialLibraryPage`、`:892` `Tabs`、`:817` 页头、`:903` / `:1005` 资料面板复用点 | 资料库分区壳 | 不得复制公共资料读面或改写其写命令 |
| IP-07 | `apps/web/src/pages/documents/DocumentLibraryPane.tsx:15` `DocumentLibraryPane`、`DocumentReaderPane.tsx:12` `DocumentReaderPane`、`apps/web/src/pages/DocumentWorkspace.tsx:281` `DocumentWorkspace`、`:1464` / `:1747` 面板使用点 | 工程资料库分区复用既有资料读面与面板 | 不得另写工程资料目录读面 |
| IP-08 | `apps/web/src/pages/MaterialLibraryPage.tsx:746` 与 `:1404` `material-library.maintain`、`:1288` 与 `:1704` `knowledge-modeling.govern`、`:1405` `availability: { kind: "hidden" }` | 公共资料写入口的资格判定与隐藏式呈现 | 不得在客户端另判业务权限 |
| IP-09 | `apps/web/src/components/ConfirmButton.tsx` `ConfirmButton` 与 `useProjectConfirmationScope` / `useSystemConfirmationScope` | 发布入口沿统一确认原语 | 不得绕过确认或引入第二种确认控件 |
| IP-10 | `apps/web/src/shell/dock/RightDock.tsx:44` `DOCK_CONTRIBUTIONS_V1`、`:49` `dockContributionsV1`、`:77` `RightDock`；`apps/web/src/api/searchDock.ts:45` `readSearch`、`:68` `readReviewTodo`、`:91` `searchItemPath`；`apps/web/src/api/agentAuditOperations.ts:191`/ `:437` / `:506` / `:560` / `:609` 五段窄读 | 停靠贡献与既有读面接线 | 不得新增读面分支或复制分页语义 |
| IP-11 | 来源 S01 + D-14 共享组件契约表中的 `AssistantSession`（必备 props `taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state`；来源 S01 + D-05 路由契约表中的 `materials.root`、`business.agent`） | 会话组件契约与承载路径 | 不得重命名或删除 S01 固定字段；不得改路由与别名表 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 2.1 | `web/agent-audit-and-operations-ui` / 「Agent 三种视图必须共享同一任务及有界刷新」/ 场景「会话默认只显示指令、消息与结果」 | 新增 `apps/web/src/agent/AssistantSession.tsx`（实现阶段 S06，props 契约来源 S01 + D-14）；既有 `apps/web/src/api/agentAuditOperations.ts:160`、`:418` | 以 `summary.agentTaskRef.triggerMode`、`summary.frozenInputRef`、`summary.status`、`resultRef`、`safeError` 组装会话头与消息流：用户指令＝发起方式与冻结输入引用的业务摘要，Agent 消息＝任务状态与阶段等已登记安全事实，工作结果＝正式结果引用或失败摘要 | 不新增读面；不展示原模型响应或思维链；不改运行时字段 |
| IP-02 | 2.1 | `web/agent-audit-and-operations-ui` / 「Agent 三种视图必须共享同一任务及有界刷新」/ 场景「会话默认只显示指令、消息与结果」「折叠不掩盖失败与耗尽」 | `apps/web/src/agent/AgentTaskContent.tsx:709` `ViewDisclosure`（处理步骤）、`:733` `ViewDisclosure`（候选与校验）、`:804` `data-agent-segment="budget"`、`:855` `data-agent-segment="result"`；既有 `apps/web/src/components/ViewDisclosure.tsx:6` | 把工具行动、逐项校验与用量明细移入折叠区（默认折叠、可展开），结果段留在首屏；折叠段读取失败时沿既有 `required` 自动展开，预算耗尽与失败原因在首屏摘要常显 | 不删除任何已登记事实；不隐藏失败、耗尽与待确认提案；不改四段独立失败语义 |
| IP-03 | 2.2 | `web/agent-audit-and-operations-ui` / 「Agent 操作必须使用真实类型化入口与提案确认」/ 场景「确认卡呈现且确认前不执行」「确认卡不代替他人审批」 | `apps/web/src/agent/AssistantSession.tsx`（新增确认卡）；既有 `apps/web/src/agent/agentShared.tsx:551` `AgentProposalPanel`（补 `externalEffects` 字段）；既有 `apps/web/src/agent/AgentTaskContent.tsx:912` `ConfirmButton`、`:931` `branch: "agent-task.confirm-command"` | 把提案确认块上移为独立确认卡：展示目标对象、精确版本、预期效果与外部副作用；确认与拒绝仍经既有 `ConfirmButton` 与 `agent-task.confirm-command` 分支提交当前提案版本；卡内不新增审批动作 | 确认前零领域写命令；取消零写入；不代替他人审批；不改幂等与陈旧提案收口 |
| IP-04 | 2.3 | `web/agent-audit-and-operations-ui` / 「助手会话必须可返回原业务位置」/ 场景「会话内返回原业务位置」「切工程或注销清空原位置」「无原位置时不渲染返回入口」 | 新增 `apps/web/src/agent/sessionOrigin.ts`；既有 `apps/web/src/agent/AgentTaskProvider.tsx:249`–`:254` 工程切换清理 effect、`:261`–`:263` 资格被拒清理 | 记录进入会话前的路由与精确引用，提供返回入口；状态随 `props.projectId` 变化与注销清空；无原位置时不渲染入口 | 不写 `WebContextV1`；不新增工程、评估单元或工序选择器；不伪造服务端锚点字段 |
| IP-05 | 2.1 | `web/agent-audit-and-operations-ui` / 「Agent 三种视图必须共享同一任务及有界刷新」/ 场景「停靠与全屏共享任务」「旧任务直接打开」 | 既有 `apps/web/src/agent/AgentDock.tsx:52`、`:193`、`apps/web/src/pages/AgentWorkbenchPage.tsx:36`、`apps/web/src/pages/AgentTaskDetailPage.tsx:110`、`:190` | 三视图改渲染 `AssistantSession`，保持同一 Provider 任务事实与单在途刷新 | 不复制会话正文；不自动启动任务；不改变深链可达性 |
| IP-06 | 3.1 | `web/engineering-and-knowledge-ui` / 「资料库必须按工程资料与公共资料分区呈现」/ 场景「工程资料库分区按当前工程读取」「公共资料库分区只读且写入口按资格呈现」「分区切换不产生写命令」 | `apps/web/src/pages/MaterialLibraryPage.tsx:328`、`:892` `Tabs`、`:817` 页头、`:903` / `:1005` 面板复用点 | 改为资料库分区壳：工程资料库分区与公共资料库分区；分区选择写入页面内视图状态（URL 查询参数） | 不改 `materials.root` 路径、`contextRequirement` 与别名表；不改公共资料读面与写命令 |
| IP-07 | 3.2 | `web/engineering-and-knowledge-ui` / 「资料库必须按工程资料与公共资料分区呈现」/ 场景「工程资料库分区按当前工程读取」 | 既有 `apps/web/src/pages/documents/DocumentLibraryPane.tsx:15`、`DocumentReaderPane.tsx:12`、`apps/web/src/pages/DocumentWorkspace.tsx:281`、`:1464`、`:1747`、`apps/web/src/api/documentWorkspace.ts` | 工程资料库分区复用既有工程资料读面与两个资料面板；未选择工程时呈现真实空态与引导；选中资料进入既有 `/projects/documents/:docId` 深链 | 不新增 API 分支；不改工程资料的分页、解析与清洗语义 |
| IP-08 | 3.3 | `web/engineering-and-knowledge-ui` / 「资料库必须按工程资料与公共资料分区呈现」/ 场景「公共资料库分区只读且写入口按资格呈现」 | 既有 `apps/web/src/pages/MaterialLibraryPage.tsx:746`、`:1288`、`:1404`、`:1704`、`:1405` | 公共资料库分区只读呈现；导入、恢复、采用与撤回入口继续用 `requiredPermission` 与隐藏式 `availability`，无资格时不渲染入口 | 不在客户端另判业务权限；不泄露受限资料的数量、名称或存在性 |
| IP-09 | 3.4 | `web/engineering-and-knowledge-ui` / 「资料库必须按工程资料与公共资料分区呈现」/ 场景「公共资料库分区只读且写入口按资格呈现」 | `apps/web/src/pages/MaterialLibraryPage.tsx`（公共资料发布入口）；既有 `apps/web/src/components/ConfirmButton.tsx` `ConfirmButton`、`useProjectConfirmationScope` | 发布入口仅在来源工程读取或治理资格与公共维护资格同时成立时渲染；提交仍经统一确认原语，只登记公共参考草稿 | 不新增发布命令；不在无资格时泄露受限资料存在性；不代替他人确认 |
| IP-10 | 3.5 | `web/agent-audit-and-operations-ui` / 「Agent 三种视图必须共享同一任务及有界刷新」/ 场景「正常游标可翻页」「故障有明确反馈」；`web/engineering-and-knowledge-ui` / 「资料库必须按工程资料与公共资料分区呈现」/ 场景「分区切换不产生写命令」 | 既有 `apps/web/src/shell/dock/RightDock.tsx:44`、`:49`、`:77`、`apps/web/src/api/searchDock.ts:45`、`:68`、`:91`、`apps/web/src/api/agentAuditOperations.ts:191`、`:437`、`:506`、`:560`、`:609` | 只做会话视图与分区所需的最小接线调整（停靠贡献、既有读面参数），保持单在途刷新与各段独立失败 | 不新增读面分支；不复制分页语义；不改别名与跳转路径 |
| IP-11 | 4.1 | 全部三份 delta 的 Requirement 与场景 | `openspec/changes/simplify-06-library-and-assistant/specs/**`、`design.md`、`implementation-plan.md`、`tasks.md` | 规格与工件随实现同步更新；S01 契约变更时按 S01 D-17 升级 | 不在实现阶段新增公共语义；不删除既有场景 |

## 4. 调用与副作用顺序

资料库分区：

1. 用户进入 `/materials`，页面读取既有公共资料读面（工程资料库分区需当前工程上下文）。
2. 切换分区＝更新页面内视图状态并按需重新读取对应作用域的既有读面；不发起写命令。
3. 选中工程资料进入既有 `/projects/documents/:docId` 深链；选中公共资料在公共资料库分区内按既有读面展开。
4. 写入口（导入、恢复、采用、撤回、发布）一律经既有 `ConfirmButton`：先取确认范围与资格，计划冻结请求信封与幂等身份，用户确认后才提交；取消零写入。

助手会话与确认卡：

1. 打开会话：三视图从 `AgentTaskProvider` 取共享任务事实（目录、详情、四段页），单在途刷新。
2. `AssistantSession` 按会话头 → 消息流 → 确认卡 → 工作结果 → 折叠区的顺序渲染；折叠区读取失败时自动展开。
3. 用户在确认卡选择确认或拒绝：沿 `ConfirmButton` 的 `agent-task.confirm-command` 分支提交当前提案版本；确认前不产生领域写命令；取消零写入。
4. 确认后由既有原端口执行领域命令并刷新共享任务事实；陈旧提案以结构化失败收口，不转移到新提案。
5. 返回原位置：读取会话级原位置状态并导航回原路由；切换工程或注销时该状态被清空。

失败与恢复：分区切换与会话渲染的读失败各自局部呈现并可重试；确认失败保持原提案可见并可重新确认；原位置缺失时不渲染返回入口。

## 5. Schema、状态与持久化落实

- 不涉及新的 Schema、数据库表或持久化。本变更不新增读面与写命令，不改 `packages/contracts` 与 `packages/core`。
- 客户端视图状态有两处，均为页面级或会话级状态：资料库分区选择（URL 查询参数）与助手会话原位置（`agent/sessionOrigin.ts`，随 `AgentTaskProvider` 生命周期清理）。两者都不写入 `WebContextV1`，也不改变既有上下文写入规则。
- 权限：沿既有能力位与统一确认原语的 `requiredPermission`、`availability` 与作用域；不在客户端判定业务权限。
- 事务与迁移：不涉及。既有工程资料与公共资料的持久化、迁移与版本语义不变。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 「Agent 三种视图必须共享同一任务及有界刷新」/ 会话默认只显示指令、消息与结果 | IP-01, IP-02, IP-05 | `apps/web/test/assistant-session.test.tsx`（新增） | 构造既有任务详情投影（summary、budget、resultRef） | 首屏含指令、消息与结果；处理步骤、候选与校验、用量明细处于折叠态且可展开；不出现原模型响应或思维链字段 | `pnpm test apps/web/test/assistant-session.test.tsx` |
| 「Agent 三种视图必须共享同一任务及有界刷新」/ 折叠不掩盖失败与耗尽 | IP-02 | `apps/web/test/assistant-session.test.tsx` | 构造 `safeError` 与预算耗尽投影 | 失败原因与耗尽事实在折叠状态下仍可见；折叠段失败自动展开 | `pnpm test apps/web/test/assistant-session.test.tsx` |
| 「Agent 三种视图必须共享同一任务及有界刷新」/ 停靠与全屏共享任务、旧任务直接打开、正常游标可翻页、故障有明确反馈 | IP-05, IP-10 | `apps/web/test/browser/agent-audit-operations.spec.ts` | 真实 PostgreSQL、正式构建、真实会话 | 三视图指向同一任务；深链直读；续页与失败反馈保持既有语义 | `pnpm test:browser` |
| 「Agent 操作必须使用真实类型化入口与提案确认」/ 确认卡呈现且确认前不执行 | IP-03 | `apps/web/test/assistant-session.test.tsx`、`apps/web/test/browser/agent-audit-operations.spec.ts` | 构造当前提案投影 | 确认卡含目标对象、精确版本、预期效果与外部副作用；确认前零领域写命令；取消零写入 | `pnpm test apps/web/test/assistant-session.test.tsx`；`pnpm test:browser` |
| 「Agent 操作必须使用真实类型化入口与提案确认」/ 确认卡不代替他人审批 | IP-03 | `apps/web/test/assistant-session.test.tsx` | 同上 | 确认卡无代审批动作；确认只产生该提案自身的一次确认记录 | `pnpm test apps/web/test/assistant-session.test.tsx` |
| 「助手会话必须可返回原业务位置」/ 会话内返回原业务位置、切工程或注销清空原位置、无原位置时不渲染返回入口 | IP-04 | `apps/web/test/assistant-session.test.tsx` | 模拟进入会话前的路由与工程上下文 | 返回后路由与筛选、分页保持；切换工程后返回入口消失且旧位置不回显；深链进入时无返回入口 | `pnpm test apps/web/test/assistant-session.test.tsx` |
| 「资料库必须按工程资料与公共资料分区呈现」/ 工程资料库分区按当前工程读取 | IP-06, IP-07 | `apps/web/test/document-workspace.test.tsx` | 既有工程资料读面投影 | 分区只列当前工程资料；未选工程时为空态与引导，不回退公共资料 | `pnpm test apps/web/test/document-workspace.test.tsx` |
| 「资料库必须按工程资料与公共资料分区呈现」/ 公共资料库分区只读且写入口按资格呈现 | IP-08, IP-09 | `apps/web/test/document-workspace.test.tsx`、`apps/web/test/browser/engineering-workspace.spec.ts` | 有维护资格与无维护资格两种会话 | 有资格时写入口出现且经统一确认；无资格时不渲染入口，也不显示受限资料数量或名称 | `pnpm test apps/web/test/document-workspace.test.tsx`；`pnpm test:browser` |
| 「资料库必须按工程资料与公共资料分区呈现」/ 分区切换不产生写命令 | IP-06, IP-10 | `apps/web/test/document-workspace.test.tsx` | 记录请求 | 切换分区只发生读面读取，无写命令 | `pnpm test apps/web/test/document-workspace.test.tsx` |
| 「界面呈现必须只暴露安全投影且确认前不执行」/ 三条场景 | IP-01, IP-03, IP-04 | `apps/web/test/assistant-session.test.tsx` | 既有任务投影 | 只呈现安全投影与结果引用；确认前无写命令；界面未新增读面或写命令 | `pnpm test apps/web/test/assistant-session.test.tsx` |
| 变更级规格结构 | IP-11 | — | — | 严格校验无错误与警告 | `openspec validate simplify-06-library-and-assistant --strict --no-interactive` |
| 类型、静态与格式 | IP-01～IP-11 | — | — | 无类型错误、无 lint 违规、格式一致 | `pnpm typecheck`；`pnpm lint`；`pnpm format:check` |

## 7. 文件清单与升级条件

- 新增：`apps/web/src/agent/AssistantSession.tsx`、`apps/web/src/agent/sessionOrigin.ts`、`apps/web/test/assistant-session.test.tsx`。
- 修改：`apps/web/src/pages/MaterialLibraryPage.tsx`、`apps/web/src/pages/documents/DocumentLibraryPane.tsx`、`apps/web/src/pages/documents/DocumentReaderPane.tsx`、`apps/web/src/pages/DocumentWorkspace.tsx`、`apps/web/src/pages/DocumentListPage.tsx`、`apps/web/src/agent/AgentTaskContent.tsx`、`apps/web/src/agent/agentShared.tsx`、`apps/web/src/agent/AgentDock.tsx`、`apps/web/src/agent/AgentTaskProvider.tsx`、`apps/web/src/pages/AgentWorkbenchPage.tsx`、`apps/web/src/pages/AgentTaskDetailPage.tsx`、`apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/api/searchDock.ts`、`apps/web/src/shell/dock/RightDock.tsx`、`apps/web/test/document-workspace.test.tsx`、`apps/web/test/ssr-shells.test.tsx`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/search-dock.spec.ts`。
- 实现期补记（按实际实现同步）：`apps/web/test/ssr-shells.test.tsx` 原属既有壳层结构测试，因停靠正文改为会话视图、四段顺序改为「结果留在首屏」而必须同步修订；该文件不在本计划原清单内，属实现期新增的范围内修订，已在 `design.md` D-14 文件所有权中补记。
- 受保护（不修改）：`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**`（主规格只由 archive 写入）、S01 拥有的壳层、导航、路由与主题文件。
- 升级条件（触发即停并回到讨论）：需要新增读面或写命令；需要改动 `WebContextV1`、路由或别名语义；需要改变统一确认原语语义；需要改变运行时预算、工具白名单或任务契约；需要改动 S01 已固定的共享组件 props 或导航条目表；需要新增依赖；浏览器验收宿主不可用且影响结论。
