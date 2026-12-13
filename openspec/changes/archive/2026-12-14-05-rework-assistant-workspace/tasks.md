# 执行任务

```mermaid
flowchart TB
  T12["T-12 B7 真实并发名额"] --> T15["T-15 整合"]
  T13["T-13 任务中心正文、回应与取消"] --> T15
  T14["T-14 识别待答项接入 03"] --> T15
  T15 --> T06["06 S9 页面装配"]
```

开发按接口就绪分段。T-12 可独立实施。T-13 的进度、原提案、取消与返回来源只依赖当前任务读面与 02。13.2 中的新修订续办等 03 的 `revisionRef` 恢复接口。T-14 在 03 的 supplement 路由与处理器就绪后接入。T-15 完成后交 06 S9，归档顺序保持 03 → 04 → 05 → 06 → 07。

## 1. B7 真实并发名额与持久排队（T-12，IP-17）

- [x] 12.1 修改 apps/worker/src/agent-runtime/runner.ts 的 AgentRuntimeRunner.runOnce，以 maxConcurrentTasks 建独立槽循环。每个槽只在空闲时调用既有 store.claim，单任务完成、等待或终态后再领取下一条。用本地 AbortSignal 在槽失败时停止兄弟槽领取，等待全部槽收口后抛出首错。保持现有 runTask、runClaim、claim 排序、租约、状态机与冻结预算。验证 pnpm exec vitest run apps/worker/test/agent-runtime/runner.test.ts 与 pnpm typecheck。
- [x] 12.2 修改 packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts 的 uiActionAvailability，使 waiting-user-confirmation 和其它非终态任务可取消，终态仍为 TASK_NOT_CANCELLABLE。取消命令、事务与幂等载荷不变。并发领取时只有提交新租约的槽能执行任务，重放不能领走另一槽的租约。验证 pnpm exec vitest run packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts。
- [x] 12.3 扩展 apps/worker/test/agent-runtime/runner.test.ts，覆盖三任务两名额，前两项同时执行、第三项等待，活跃执行不超名额、超额任务保持未领取、释放后同一 AgentTaskRefV1 被领取、兄弟槽失败全部收口。不得用 new task、预算重置或模型替身成功代替排队断言。
- [x] 12.4 扩展 packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts，覆盖 pending 任务取消后 claim 跳过，无 attempt、动作、模型或工具调用，取消审计与任务身份保留。覆盖运行中取消沿用协作 AbortSignal 与既有事实保留。

## 2. 任务中心正文、必要回应与取消（T-13，IP-14）

- [x] 13.1 重构 apps/web/src/agent/AssistantSession.tsx，移除 AssistantSessionMessageV1、assistantSessionMessagesV1 与固定用户／Agent 消息渲染。首屏改为既有任务头、状态、更新时间、冻结输入、预算摘要、必要回应、正式结果与安全失败。pending 显示排队中，不显示未登记队位、开始时间或推理占用者。保留同一 Provider 的单在途刷新与可见性清理。
- [x] 13.2 在 apps/web/src/agent/AgentTaskContent.tsx 对齐必要回应：当前提案只走 ProposalCard；规则事实新修订在既有事实页或任务正文直接确认取得 revisionRef 后，以 ruleFactReview: {expectedTaskVersion, revisionRef} 走 agent-task.resume-task；缺项仍用 ruleFactInput；历史决定仅供追溯及原等待续办。不得把旧复核决定转为新修订，不得新建任务或重置预算。验证 apps/web/test/assistant-session.test.tsx。
- [x] 13.3 在 apps/web/src/agent/agentShared.tsx 新增 agentTaskCancelPlanV1 与取消结果提交 helper，复用 prepareCommand、sendPreparedCommand、ConfirmButton 与 CancelAgentTaskCommandV1，reasonCode 为 user-request。请求冻结当前任务引用与状态版本，成功后用原 refreshNow 刷新同一任务。终态不显示可提交取消。
- [x] 13.4 在 AssistantSession 操作区接入取消入口，仅按服务端动作可用性呈现。等待确认任务可取消，确认与取消不双成立。排队取消成功显示同一任务 cancelled，执行中取消沿用协作停止，已提交事实、工件与审计保留。
- [x] 13.5 保留并回归 apps/web/src/agent/sessionOrigin.ts 的原位置返回。从业务页进入任务视图可回原 URL／工程，切工程或注销清空，无原位置不渲染入口，返回零业务写入。不得新增服务端锚点或存储。
- [x] 13.6 更新 apps/web/test/ssr-shells.test.tsx 的等待夹具并扩展 apps/web/test/assistant-session.test.tsx，覆盖伪消息消失、任务进度与预算结果可见、排队状态、刷新无业务写入、revisionRef 续办、取消排队／运行中／等待确认／终态、返回来源。只断言稳定行为，不锁定完整文案。

## 3. 识别待答项接入 03（T-14，IP-18）

- [x] 14.1 在任务必要回应部件中仅对识别任务真实的 input-required 安全投影显示补充表单。从 detail.domainReview.partialResultRef 与 detail.summary.taskVersion 构造 risk-identification.supplement 的 answer-question 或 not-clear，不接收客户端自报授权、运行身份或新命令。
- [x] 14.2 成功响应的 agentTaskRef 必须等于当前任务，随后刷新原任务并显示服务端当前状态。版本错配、失败或撤权保留原等待与输入，不新建任务、不替换命令、不扩大来源或预算。
- [x] 14.3 附记录与识别结果修正沿用 03 的命令及 06 的识别页与证据选择入口。当前任务没有真实选择项时不显示该分支，前台不手填任意技术引用，不新增工件／证据 API。
- [x] 14.4 在 apps/web/test/assistant-session.test.tsx 与对应 API 测试中添加回答、暂不清楚的命令构造和刷新回归。该任务在 03 的 supplement 路由与处理器就绪后执行。

## 4. 整合（T-15，IP-16）

- [x] 15.1 核对 2 个规格文件的 5 条 Requirement delta 与 D-14／D-22／D-24／D-25～D-29，确认无新 capability、表、DTO、迁移、依赖、会话、自由对话、工具目录、executionMode、模型闸门、assistant-dialog 或 AGENTS 修改。确认 05 不修改 apps/web/src/app/**、apps/web/src/shell/**、apps/web/src/pages/** 与 ViewDisclosure。
- [x] 15.2 运行 pnpm exec vitest run apps/worker/test/agent-runtime/runner.test.ts packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts apps/web/test/assistant-session.test.tsx，再运行 pnpm typecheck、pnpm lint、pnpm test、pnpm build 与 openspec validate 05-rework-assistant-workspace --strict --no-interactive，记录实际结果。完成本 change 的 `delivery.md`，记录结果与 06 接线所需条件。

## 交接

实际结果与 S3、S9 接线边界见 `delivery.md`。
