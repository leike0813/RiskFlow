# Implementation Plan

## 1. 基线与来源

- 修订基线为 `060151f36dbe7d8d8ffc90455ea00b811e2965d9` 及在途 03 改动。
- 本 change 只影响 2 个规格文件，共 5 条 Requirement delta。权威设计是 D-14、D-22、D-24、D-25～D-29。
- 直接依赖 02 的任务动作判权与 03 的 risk-identification.supplement、ruleFactReview revisionRef 恢复接口。04 人工绑定不新增 Agent 类型。
- 开发可在接口就绪后分段进行，归档顺序仍为 03 → 04 → 05 → 06 → 07。06 的 S9 在 05 完成后接任务正文。

## 2. 复用接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制 |
| --- | --- | --- | --- |
| IP-17 | apps/worker/src/agent-runtime/runner.ts 的 AgentRuntimeRunnerOptionsV1、runOnce、runClaim；packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts 的 activeStatuses、claim、cancelTask | 在同一 runner 内以 maxConcurrentTasks 建真实槽循环，每槽空闲时才 claim。沿用既有队列、SKIP LOCKED、租约、状态机与预算台账。 | 新队列表、新 permit、新状态、替代任务、预算重置 |
| IP-14 | apps/web/src/agent/AssistantSession.tsx、AgentTaskContent.tsx、agentShared.tsx、AgentTaskProvider.tsx、sessionOrigin.ts | 删除固定伪消息，复用任务详情、动作、预算、提案、结果、单在途刷新、ConfirmButton 与原位置。 | 第二个轮询、会话 DTO、服务端锚点、自由输入 |
| IP-18 | packages/contracts/src/ports/index.ts 的 IdentificationSupplementPayloadV1Schema、risk-identification.supplement；03 的处理器；03 的 ruleFactReview revisionRef 接口 | 从任务详情已有安全投影构造原命令。识别待答使用 supplement，规则事实新修订使用 revisionRef，缺项使用 ruleFactInput。 | 补充 Schema、诊断工件、恢复事务、授权、新任务 |
| IP-16 | 2 个规格文件的 5 条 Requirement delta、现有 Agent 三视图测试与任务运行测试 | 核对任务中心、排队、回应、取消、返回来源和无新会话，执行最小回归。 | 页面装配、ViewDisclosure、AGENTS、主规格 |

## 3. 实施项

### T-12 B7 真实并发名额（IP-17）

1. 修改 AgentRuntimeRunner.runOnce，按 maxConcurrentTasks 启动槽循环。每槽在一次 claim 后执行 runTask 或 runClaim，完成、等待或终态后再 claim 下一条，不先批量领取。`PostgresAgentTaskAdapter.claim` 只交出本次事务实际取得的租约，移除同毫秒幂等重放对活跃租约的重复分发，在 PostgreSQL 套件中覆盖同一 Worker 同时领取。
2. 用本地 AbortController 组合外部 signal。任一槽未预期失败时停止其它槽领取，传播取消并等待全部槽收口后抛出首个错误，不留下未等待 Promise。
3. processed 返回实际领取并执行的任务数，既有 run 循环在仍有任务时继续调用 runOnce。
4. 修改 PostgresAgentTaskAdapter 的 uiActionAvailability，使 waiting-user-confirmation 也可取消，终态保持 TASK_NOT_CANCELLABLE。取消命令与事务不变。
5. 在 apps/worker/test/agent-runtime/runner.test.ts 增加三任务、两名额测试，证明前两项确实同时执行且第三项保持未领取，任一名额释放后同一引用被领取，活跃执行数不超过名额。再覆盖槽失败时兄弟槽取消并全部收口。
6. 在 packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts 增加 pending 取消回归，证明后续 claim 跳过该任务，无 attempt、动作、模型或工具调用，取消审计与身份保留。

### T-13 任务中心正文、必要回应与取消（IP-14）

1. 重构 AssistantSession，删除 AssistantSessionMessageV1 与 assistantSessionMessagesV1 的固定用户／Agent 消息。首屏改为任务头、状态、更新时间、冻结输入、预算摘要、必要回应、正式结果与安全失败。
2. pending 显示排队中。正文显示已登记动作与更新时间，不显示队位、预计开始时间或推理占用者。刷新继续走原 Provider。
3. 必要回应只按真实事实显示。当前提案沿用 ProposalCard。规则事实新修订由既有事实页或任务正文直接确认并取得 revisionRef，再构造 ruleFactReview: {expectedTaskVersion, revisionRef}。缺项使用 ruleFactInput。历史决定仅供追溯及原等待续办。
4. 在 agentShared 增加 agentTaskCancelPlanV1 与取消结果提交 helper，使用 prepareCommand、sendPreparedCommand、CancelAgentTaskCommandV1 的既有结果联合，reasonCode 为 user-request，目标为原任务，结果以 AgentTaskRefV1Schema 校验。
5. 在 AssistantSession 操作区接入 ConfirmButton。仅按服务端动作可用性展示，成功后原 refreshNow 刷新同一任务。终态不伪造取消成功，等待确认任务可取消。
6. 返回来源继续复用 sessionOrigin 与原返回按钮，只补回归。
7. 更新 apps/web/test/assistant-session.test.tsx，覆盖伪消息消失、冻结输入／预算／结果保留、排队状态、进度读取零写入、规则事实 revisionRef 续办、取消计划与完成后刷新、原位置返回与清空。`apps/web/test/ssr-shells.test.tsx` 的待回应任务使用真实等待状态，已完成任务不再显示回应入口。

### T-14 识别待答项接入（IP-18）

1. 只对识别任务真实 input-required 投影显示识别补充表单。从 detail.domainReview 读取 partialResultRef，从 detail.summary.taskVersion 读取 expectedTaskVersion，不接受客户端自报授权或运行身份。
2. 回答使用 risk-identification.supplement 的 answer-question，暂不清楚使用 not-clear，二者均带同一 agentTaskRef、expectedTaskVersion、partialResultRef。
3. 附记录与识别结果修正复用 03 的命令，选择及修正界面由 06 的识别页承载。05 不新增任意工件或证据选择器，不手填技术引用。任务正文没有真实选择项时不显示该分支。
4. 成功响应的 agentTaskRef 必须等于当前任务，随后刷新原任务并显示服务端当前状态。失败或版本错配保留原等待与输入。
5. 用回答与暂不清楚两类命令测试验证任务版本、部分结果和原任务刷新。该步骤在 03 路由与处理器就绪后执行。

### T-15 整合（IP-16）

1. 核对没有新增 capability、表、DTO、迁移、依赖、会话、自由对话、工具目录、executionMode、模型闸门、assistant-dialog 或 AGENTS 修改。
2. 检查 05 不修改 apps/web/src/app/**、apps/web/src/shell/**、apps/web/src/pages/** 或 ViewDisclosure。
3. 运行聚焦测试、typecheck、lint、build 与本 change 严格校验。依据实际结果更新 tasks 和 delivery，verification 由后续验收阶段负责。

## 4. 副作用顺序

B7 Worker: runOnce 启动 N 个空闲槽 → 每槽 claim 一条 → 执行 → 等待／完成／失败／取消 → 释放租约 → 同槽领取下一条。

取消: 用户确认 → 原 ConfirmButton 冻结任务与理由 → agent-task.cancel-task 事务 → 刷新同一任务。排队取消后 claim 排除，运行取消经 lease monitor 传播 AbortSignal。

必要回应: 读任务安全投影 → 选择真实分支 → 原确认或命令提交 → 同一 agentTaskRef 刷新。当前提案只走 confirm-command，规则事实只走 resume-task，识别待答只走 risk-identification.supplement。

读取: 只经 agent-task.read，不调用 claim、reserveAction、模型或领域工具。

## 5. 验证矩阵

| 规格行为 | IP-ID | 检查 | 关键断言 | 命令 |
| --- | --- | --- | --- | --- |
| 名额满时保留 pending，释放后同任务继续 | IP-17 | apps/worker/test/agent-runtime/runner.test.ts | 活跃 claim 不超过名额，第 N+1 任务首次未领取，释放后同一引用被领取 | pnpm exec vitest run apps/worker/test/agent-runtime/runner.test.ts |
| 排队取消不执行 | IP-17、IP-14 | adapter、runner、前端测试 | 后续 claim 跳过，无模型／工具／动作／预算，取消审计保留 | pnpm exec vitest run packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts |
| 三视图共享任务且显示真实进度 | IP-14 | apps/web/test/assistant-session.test.tsx | 同一任务、单在途刷新、状态动作预算结果可见，无伪消息 | pnpm exec vitest run apps/web/test/assistant-session.test.tsx |
| pending 可观察且读取不占名额 | IP-14、IP-17 | 前端与 runner 测试 | 显示排队中，无虚构队位，读不 claim 或改预算 | 聚焦测试组合 |
| 必要回应绑定原任务 | IP-14、IP-18 | `apps/web/test/assistant-session.test.tsx` 与 `apps/api/test/http-shell.test.ts` | 提案、revisionRef、缺项、识别补充各走原命令与原版本 | 聚焦测试组合 |
| 取消排队与执行中任务 | IP-14、IP-17 | 前端、adapter、runner 测试 | 排队不执行，执行中协作取消，确认与取消不双成立 | 聚焦测试组合 |
| 返回来源不写业务 | IP-14、IP-16 | apps/web/test/assistant-session.test.tsx | 原 URL／工程返回，切工程与注销清空 | pnpm exec vitest run apps/web/test/assistant-session.test.tsx |
| 整体一致 | IP-16 | 全套检查 | 无新依赖、迁移、会话或 06 负责的页面文件 | pnpm typecheck && pnpm lint && pnpm test && pnpm build && openspec validate 05-rework-assistant-workspace --strict --no-interactive |

## 6. 文件清单与升级条件

- 修改文件见 design。不新增生产文件。测试优先扩展现有文件。
- 禁止新增依赖、锁文件、迁移、配置、包导出、DTO、表、路由、页面。
- 升级条件: 需要改变取消公共载荷、状态机或预算策略；需要新队列或 permit；识别待答无法从既有 domainReview 或 03 安全投影构造；06 要求 05 修改页面装配；槽实现要求改变 claim 排序或配置字段。
