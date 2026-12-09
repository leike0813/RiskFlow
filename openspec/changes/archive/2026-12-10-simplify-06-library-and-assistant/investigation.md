# 调查依据

## 当前事实与复用选择

### 资料库承载现状

- 资料相关路由分散在两条既有承载上：公共资料是 `materials.root` → `/materials` → `apps/web/src/pages/MaterialLibraryPage.tsx:328`（`apps/web/src/app/business-routes.ts:54`、`apps/web/src/app/routes.ts:161`），该路由的 `contextRequirement` 为 `none`，即公共资料不要求先选工程；工程资料是 `business.projects.documents` → `/projects/documents` → `apps/web/src/pages/DocumentListPage.tsx:1` → `apps/web/src/pages/DocumentWorkspace.tsx:281`（`apps/web/src/app/business-routes.ts:107`）。
- 两个页面已经共用同一对资料面板：`apps/web/src/pages/documents/DocumentLibraryPane.tsx:15` 与 `apps/web/src/pages/documents/DocumentReaderPane.tsx:12`；公共资料页在 `MaterialLibraryPage.tsx:903` 与 `:1005` 复用它们，工程资料页在 `DocumentWorkspace.tsx:1464` 与 `:1747` 复用它们。资料目录与阅读器因此已是可复用单元，`<h1>公共资料</h1>`（`MaterialLibraryPage.tsx:817`）只是公共承载自己的页头。
- 公共资料页的写入口已经按能力门禁：导入与恢复用 `material-library.maintain`（`MaterialLibraryPage.tsx:746`、`:1404`），采用与撤回用 `knowledge-modeling.govern`（`:1288`、`:1704`），无前置条件时以 `availability: { kind: "hidden" }` 隐藏入口（`:1405`）。资格判定、确认原语与审计语义都在既有链路内，本变更不另建一套。
- 已归档规格 `web/engineering-and-knowledge-ui` 已经约定「工程事实按当前工程读取，系统公共资料按公共作用域读取，不要求先选择工程」，以及公共资料读写的真实资格边界（`### Requirement: 验收资料的访问与范围选择`）。分区呈现沿这两条既有事实，不改变读面作用域。

### 助手会话现状

- 助手三视图已经共享同一份任务事实：`apps/web/src/agent/AgentTaskProvider.tsx:170` 拥有单在途刷新与共享选择，`apps/web/src/agent/AgentTaskContent.tsx:570` 是唯一正文组件，停靠（`apps/web/src/agent/AgentDock.tsx:52`、`:193`）、工作台（`apps/web/src/pages/AgentWorkbenchPage.tsx:36`）与详情页（`apps/web/src/pages/AgentTaskDetailPage.tsx:110`、`:190`）都渲染它。三视图与单在途刷新已经成立，本变更不新建第二套会话。
- 读面是同一条 `agent-task.read` 分支（`apps/web/src/api/agentAuditOperations.ts:125`）上的五段窄读：目录 `:191`、详情 `:437`、行动 `:506`、候选 `:560`、逐项校验 `:609`。会话视图不新增读面。
- 折叠能力已经存在：`apps/web/src/components/ViewDisclosure.tsx:6` 已被用于「处理步骤」与「处理建议与规则校验」（`AgentTaskContent.tsx:709`、`:733`）；「模型用量」（`:804`）与「处理结果」（`:855`）目前始终展开。
- 提案确认已经走统一确认原语：`AgentTaskContent.tsx:912` 的 `ConfirmButton` 使用 `branch: "agent-task.confirm-command"`（`:931`），绑定当前提案版本与目标预期版本；提案只读摘要有现成组件 `apps/web/src/agent/agentShared.tsx:551` 的 `AgentProposalPanel`，当前没有任何调用点。
- 切工程与注销的清理已经在 Provider 内成立：`AgentTaskProvider.tsx:249`–`:254` 在 `props.projectId` 变化时清空快照与任务选择，`:261`–`:263` 在资格被拒时同样清空。返回原位置所需的「会话级状态随工程切换清空」可沿同一生命周期落位。
- 停靠贡献是既有契约：`apps/web/src/shell/dock/RightDock.tsx:44` 的 `DOCK_CONTRIBUTIONS_V1`、`:49` 的 `dockContributionsV1`、`:77` 的 `RightDock`，助手贡献由 `AgentDock.tsx:212` 的 `useAgentDockContribution` 提供。

### S01 已固定的跨阶段公共契约（引用，不重定义）

- 导航条目与路由契约表（S01 D-05）：`library` → `materials.root` → `/materials`；`assistant` → `business.agent` → `/agent`。本变更在这两个既有承载内做分区与会话呈现，不新增路径、不改别名表。
- 上下文写入规则（S01 D-06、D-07）：范围条是工程、评估单元、本次工序的唯一界面写入入口；页面内不得新增这三项选择器，只能读 `WebContextV1`。资料库分区与助手会话因此不新增上下文选择器。
- 共享组件契约表（S01 D-14）：`AssistantSession` 的必备 props 为 `taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state`，数据来源是既有 Agent 任务目录与详情读面，禁止确认前执行、采集思维链、暴露原模型响应。本变更按此契约实现该组件。

### 现状信息架构与目标形态

```mermaid
flowchart LR
    subgraph now["当前（已核实）"]
        N1["/materials → MaterialLibraryPage（公共资料，只读 + 按资格写入口）"]
        N2["/projects/documents → DocumentWorkspace（工程资料）"]
        N3["助手三视图：停靠 / 工作台 / 任务详情"]
        N4["正文固定顺序：处理步骤(折叠) → 候选与校验(折叠) → 模型用量(展开) → 处理结果(展开) + 提案确认"]
        N5["提案确认混在处理结果区"]
        N6["没有从助手回到原业务位置的入口"]
    end
    subgraph target["本变更目标"]
        T1["/materials 资料库：工程资料库分区 + 公共资料库分区"]
        T2["公共资料库分区只读；写入口按资格"]
        T3["助手会话视图：指令 + 消息 + 结果"]
        T4["工具行动 / 候选校验 / 用量明细折叠可展开"]
        T5["确认卡：独立单元，确认前不执行"]
        T6["会话级返回原位置，切换工程或注销清空"]
    end
    now --> target
```

已核实：上述路由、组件、读面、折叠与确认接线均已逐处读取代码确认。未知环节：「用户指令」在既有读面里只有发起方式与冻结输入引用等安全摘要，没有独立的指令正文读面；该呈现由 `implementation-plan.md` 的 IP-01 在实现时按既有字段收口，不新增读面。

## 能力缺口与证据

| 简化目标需要 | 现状 | 证据 | 本变更是否依赖 |
| --- | --- | --- | --- |
| 助手任务的业务锚点字段（助手任务可指回发起它的业务对象位置） | 任务信封只有父运行与冻结输入引用，没有指向业务位置的字段 | `packages/core/src/agent-runtime/schema.ts:110`–`:134` | 否：返回原位置是前端会话级视图状态，不写服务端锚点，也不伪造 |
| 模型有效并发与排队语义 | 任务预算里的 `maxConcurrentActions` 是单任务动作并发上限，运行时按任务校验，没有业务级排队次序 | `packages/core/src/agent-runtime/schema.ts:233`、`packages/core/src/agent-runtime/runtime.ts:430` | 否：界面不承诺排队次序，也不显示未登记的排队位置 |
| 公共资料发布的独立资格判定读面 | 发布与采用资格已由既有能力位（`material-library.maintain`、`knowledge-modeling.govern`）在统一确认原语内判定 | `apps/web/src/pages/MaterialLibraryPage.tsx:746`、`:1288`、`:1704` | 否：沿用既有能力位与隐藏式入口，不新增读面 |

本变更不依赖任何服务端能力缺口；B7 由后续后端单列 change 承接。

## 影响方案的未知项与实验

- 未知项一：工程资料库分区在 `/materials` 内的读取入口。判断依据是该分区必须复用既有工程资料读面，而不是新写一套目录读取；核对方式为静态阅读 `DocumentWorkspace.tsx` 与 `api/documentWorkspace.ts` 的既有接线，属静态阅读，不需实验。结论：复用既有读面与既有 `DocumentLibraryPane`，不新增 API 分支。
- 未知项二：折叠后仍需保持失败与预算耗尽可见。核对方式为阅读既有 `ViewDisclosure` 的 `required` 语义与 `AgentTaskContent.tsx:709`、`:733` 的既有用法，属静态阅读。结论：沿用 `required` 打开失败段，预算耗尽另以摘要形式留在首屏。
- 未运行任何构建、测试、浏览器验收或 OpenSpec CLI 校验以外的命令；本工件结论均来自静态阅读，证据等级为「代码与规格阅读」。

## 结论与承接

- 方案选择：复用既有路由承载、资料面板、任务 Provider、统一确认原语与折叠组件，只新增资料库分区壳、`AssistantSession` 会话视图、确认卡与会话级返回原位置状态；不新增框架、组件库、状态容器或服务端读面。
- 无阻塞项。剩余验证（真实浏览器下的分区切换、确认前零写、返回原位置与切工程清空）由本变更的 tasks 与 S08 实机验收承接。
