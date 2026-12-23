# Implementation Plan

## 1. 实施基线与权威来源

基于 d89c06969d8226c7d23e75aead0a37f465fbbdb9，执行本 change 的 D-01～10、9 份 delta 和项目规则。依赖版本与移除条件见 D-08。

## 2. 复用与接缝

沿用 AgentTaskProvider、sessionOrigin、原任务树、SSE、授权、activeHttpRouteCatalog、模型网关、PostgresRuntime、工作流发布和幂等业务命令。原有审批和 C08 保持。

## 3. 代码变更映射

- IP-01 / 1.1（D-03/05/06）会话接口与有界任务边界。AGENTS.md §2.1、packages/contracts/src/{assistant.ts,index.ts}、packages/core/src/model/{assistant.ts,index.ts} 定义唯一契约与对话运行器，apps/api/src/{app.ts,http.ts,assistant.ts} 注册当前会话和断线处理，scripts/deployment/{start.mjs,composition/assistant.mjs} 接宿主。直接写、会话权不等于业务权、撤权及重放。
- IP-02 / 2.1（D-02/04/07）会话归属、跨页、撤权、幂等与审计。packages/adapters/src/postgres/{assistant.ts,index.ts,migrations/agent-task/restore-engineering-assistant-dialog/000081_assistant_dialog.ts} 新增持久化；packages/adapters/test/postgres/{postgres-foundation,assistant}.test.ts 与 scripts/deployment/entrypoints.test.mjs 对齐迁移。经用户批准，同步 deployment/release-manifest.example.json 的 finalMigrationVersion 至 000081。
- IP-03 / 3.1（D-03/04）明确指令、询问、审批拒绝、批量与回链。apps/api/src/assistant-tools.ts 复用 http.ts 的命令目录、组装、授权与既有端口。apps/api/test/assistant-tools.test.ts 验证。
- IP-04 / 4.1（D-01/02/06）子任务不解锁、只读追问、待我回应及授权事实。apps/api/src/assistant-read.ts 和 apps/api/test/assistant-read.test.ts 复用现有查询、任务与待办接口，scripts/deployment/composition/assistant-read.mjs 支持运行状态解析。
- IP-05 / 5.1（D-05/06）发布冻结、后台优先、并发一与停止。packages/contracts/src/workflows/governance.ts、apps/worker/src/workflows/{index.ts,assistant-dialog/prompt.ts}、scripts/deployment/composition/{workflows,assistant-capacity}.mjs 注册模型步骤及共享名额，scripts/deployment/{assistant-capacity,composition}.test.mjs 与 packages/adapters/test/postgres/workflow-governance.test.ts 验证。
- IP-06 / 6.1（D-01/02）侧栏与主区分工、切换、终态、反馈、回链、原审批、分页。apps/web/src/agent/{AgentDock.tsx,AgentDock.css,AgentTaskProvider.tsx,AssistantSession.tsx,AgentTaskContent.tsx,AssistantDialog.tsx,AssistantDialog.css}、apps/web/src/{main.tsx,api/assistant.ts,pages/AgentWorkbenchPage.tsx,pages/AgentWorkbenchPage.css,pages/AgentTaskDetailPage.tsx,shell/dock/RightDock.tsx,shell/navigation.ts,shell/AppShell.tsx}。复用原路由与权限。apps/web/test/{assistant-dialog,assistant-session,ssr-shells}.test.tsx、apps/web/test/browser/{search-dock,agent-audit-operations}.spec.ts。
- IP-07 / 7.1 全场景集成，apps/api/test/{http-shell,assistant}.test.ts、packages/core/test/model/assistant.test.ts、scripts/deployment/assistant.test.mjs，实机记录放本目录 acceptance.md。

- IP-08 / 8.1（D-08）apps/web/package.json、pnpm-lock.yaml 纳入两个官方包。apps/web/src/agent/AssistantDialog.{tsx,css} 复用现有读写状态，apps/web/src/pages/{documents/DocumentLibraryPane.tsx,DocumentWorkspace.tsx,DocumentWorkspace.css} 调整共享目录。apps/web/test/{assistant-dialog,document-workspace}.test.tsx 回归，生产构建与 Chrome 核验侧栏、全宽、长名称、消息排版与发送停止。

### 原型复核后的实施范围

以下路径补充同编号文件清单。沿用当前工作区成果，未勾选的增量按依赖顺序实施。任务和运行仍以原读面为准。

| IP / 任务 | 契约及场景 | 文件、符号与改动 | 验证 |
|---|---|---|---|
| IP-01 / 1.2 | D-06/09，发送增量、失败和重连 | packages/contracts/src/assistant.ts 定义发送事件与安全失败，apps/api/src/{app,http,assistant}.ts 协商响应、同一轮次的中止与回读。packages/core/src/model/assistant.ts 的 runAssistantTurn 移除回答对象限制和普通追问的必经分类，保留工具授权。apps/web/src/api/{assistant,client}.ts 沿原身份读取增量 | apps/api/test/{assistant,http-shell}.test.ts、packages/core/test/model/assistant.test.ts 覆盖分段中文、终态、无重复写入与撤权 |
| IP-04 / 4.2 | D-02/09/10，根运行、连续追问与来源 | apps/api/src/{assistant-read,assistant}.ts 分离读依赖、引用和回执，按授权版本复用依据。scripts/deployment/composition/assistant-read.mjs 解析根运行，packages/contracts/src/assistant.ts 统一可见记录。沿用已登记的等待类别区分助手处理、人工审批与规则核查，发起及决定只标记是否本人。复用原 taskRef 与 runRef，按需补充 packages/adapters/src/postgres/assistant.ts 的有界回读 | apps/api/test/{assistant-read,assistant}.test.ts、packages/adapters/test/postgres/assistant.test.ts 覆盖同根多任务、首次追问前、换题、来源撤权及候选不外露 |
| IP-05 / 5.2 | D-05/09，普通文本流与并发 | scripts/deployment/composition/{assistant,assistant-capacity,workflows}.mjs、scripts/deployment/start.mjs 将 withAssistantCapacity 复用于 streamConversation，持有名额至流终止。apps/worker/src/workflows/{assistant-dialog/prompt,index}.ts 调整新发布提示。使用原 ModelGatewayPortV1，验证部署可用性 | scripts/deployment/{assistant-capacity,composition,entrypoints}.test.mjs 与真实模型验证并发一、取消、异常释放和旧发布回读 |
| IP-06 / 6.1 | D-01/08/10，SD-R3/R5、SV-R3、UI-SD1、SH-S04、SD-A1、WR-R3 | AppShell、RightDock、AgentDock、AgentWorkbenchPage、AssistantDialog 按职责拆分。补充 apps/web/src/{app/App.tsx,shell/AppShell.css,shell/dock/TodoPanel.tsx,pages/RiskOverviewPage.tsx,agent/sessionOrigin.ts}。移除停靠待办分支与全宽重复对话，保留总览队列和独立授权。用现有消息组件呈现步骤与回应，主区深链保持身份 | 原 IP-06 测试、apps/web/test/view-mode.test.tsx 和 apps/web/test/browser/{view-mode.spec.ts,read-only.spec.ts,ui-refactor-native-zoom.mjs,ui-restoration-native-zoom.mjs,search-dock-native-zoom.mjs} 同步独立授权和助手开合，检查键盘、局部滚动、切页草稿、单独权限、子任务终态及主区定位 |
| IP-07 / 7.1 | 全部交互及重试 | 原调用链联合取证，补充 apps/web/test/browser/{identification-review,assessment-warning-response,engineering-workspace}.spec.ts 的相关业务断点。acceptance.md 区别实测、失败、阻塞和设计样例 | 逐项核对[复核验收表](product-review.md)，保留旧失败并附修复后证据，原 SD-R6 桌面矩阵继续适用 |

## 4. 调用与副作用顺序

当前会话 → 服务端解析归属、权限与范围 → 申请轮次 → 固定工作流提示与模型 → 只读查询或限定动作 → 提交前重验 → 领域回执和审计 → 消息回链。任何拒绝不另寻工具，重放查原结果。

## 5. Schema、状态与持久化落实

按 D-07、D-09 和 D-10。模型与业务调用均在会话事务外，原任务进度不复制。迁移与历史回读可独立回归。

## 6. 验收证据矩阵

执行 node_modules/.bin/vitest run 加上述 IP 对应测试文件。IP-01/07 另跑 node_modules/.bin/tsc -b apps/api apps/worker apps/web、生产构建及实机验证。IP-02 真实 PostgreSQL 验证隔离和并发；IP-03/04 核对读写边界；IP-05 复核竞争与历史策略；IP-06 验证选择、实际对话和断线。浏览器用例单独走项目 Playwright 流程，不传给 Vitest。

## 7. 文件清单与升级条件

仅限第 3 节与本 change。公共行为、迁移或其他生产文件漂移先确认。

## 8. 验收 Agent 授权与限定审计

权限、事务、误写、审计和并发须复核。禁止绕过发布与人工决定。
