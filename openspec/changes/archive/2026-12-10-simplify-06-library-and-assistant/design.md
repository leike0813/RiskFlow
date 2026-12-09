# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph lib["资料库（/materials，routeId materials.root）"]
        LP["资料库分区壳（MaterialLibraryPage）"]
        EP["工程资料库分区：当前工程已登记资料"]
        PP["公共资料库分区：公共作用域只读"]
        PUB["写入口（导入/采用/发布）：仅资格成立时渲染"]
        LP --> EP
        LP --> PP
        EP --> PUB
    end
    subgraph asst["助手会话（/agent、/agent/tasks/:taskId、右停靠助手页签）"]
        AS["AssistantSession（S06 实现，props 沿 S01 D-14 契约）"]
        HEAD["会话头：任务类型、状态、发起方式"]
        MSG["消息流：用户指令 + Agent 消息"]
        CARD["确认卡：当前已登记提案"]
        RES["工作结果：正式结果引用或失败摘要"]
        TOOL["折叠区：处理步骤、候选与校验、用量明细"]
        AS --> HEAD --> MSG --> CARD --> RES
        AS --> TOOL
    end
    subgraph facts["既有事实源（不新增）"]
        ROUTE["路由表与别名解析（app/routes.ts、app/business-routes.ts）"]
        PANE["DocumentLibraryPane / DocumentReaderPane"]
        PROVIDER["AgentTaskProvider：单在途刷新与共享任务"]
        API["api/agentAuditOperations：agent-task.read 分支"]
        CONF["ConfirmButton 统一确认原语"]
        VIEW["ViewDisclosure / TechnicalDetails"]
        CTX["WebContextV1（只读）"]
    end
    ROUTE --> LP
    PANE --> LP
    PROVIDER --> AS
    API --> PROVIDER
    CONF --> CARD
    VIEW --> TOOL
    CTX --> EP
```

确认卡与提案的交互顺序：

```mermaid
sequenceDiagram
    participant U as 用户
    participant S as AssistantSession
    participant P as AgentTaskProvider
    participant A as agent-task.read 分支
    participant C as ConfirmButton 统一确认
    U->>S: 打开助手会话
    S->>P: 取共享任务与四段页事实
    P->>A: 有界窄读
    A-->>P: 安全投影、当前提案、结果或失败
    P-->>S: 同一任务事实
    S-->>U: 指令 + 消息 + 确认卡 + 工作结果（工具折叠）
    U->>S: 选择确认
    S->>C: 沿 agent-task.confirm-command 提交提案版本
    C-->>U: 原确认对话框；取消零写
    C->>A: 经原端口执行领域命令
```

## 方案与接口

复用既有承载，不新增读面、写命令、状态容器或框架：

- 资料库：`/materials` 已是 S01 固定的资料库规范承载（来源 S01 + D-05 路由契约表），本变更在其页面内加入分区壳；公共资料正文沿用 `MaterialLibraryPage` 既有读面与写入口，工程资料库分区复用既有工程资料读面与 `DocumentLibraryPane` / `DocumentReaderPane`，选中资料后进入既有 `/projects/documents/:docId` 深链。分区选择是页面内视图状态（URL 查询参数），不写 `WebContextV1`，页面内也不新增工程、评估单元或工序选择器（来源 S01 + D-06、D-07 上下文写入规则）。
- 助手会话：新增共享组件 `AssistantSession`，props 沿 S01 共享组件契约表（来源 S01 + D-14）：`taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state`；数据来源是既有 Agent 任务目录与详情读面。停靠、工作台与任务详情都渲染它，三视图共享同一 Provider 事实，不复制会话正文、不新增读面。
- 折叠与展开：复用 `components/ViewDisclosure.tsx` 与 `components/TechnicalDetails.tsx`，不新增折叠控件；失败段沿既有 `required` 语义自动展开。
- 确认卡：复用既有 `ConfirmButton` 统一确认原语与 `agent-task.confirm-command` 分支；提案字段展示复用 `agent/agentShared.tsx:551` 的 `AgentProposalPanel`。
- 返回原位置：会话级视图状态与 `AgentTaskProvider` 同生命周期（`props.projectId` 变化即清空），不新增服务端锚点字段。

删除与合并：`AgentTaskContent` 内联的提案确认块上移为独立确认卡；`AgentProposalPanel` 从「已定义未引用」变为确认卡的字段来源；助手正文的固定顺序改为「会话头 → 消息流 → 确认卡 → 工作结果 → 折叠区」。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | `/materials`（`materials.root`）为资料库规范承载，页内两分区；不新增路径与别名，不改该路由 `contextRequirement: "none"` | S01 路由契约表已把 `library` 指向该承载（来源 S01 + D-05）；改上下文要求会让公共资料不再免工程可达 | `pages/MaterialLibraryPage.tsx`、路由表 |
| D-02 | 分区选择是资料库页内视图状态（URL 查询参数），不写 `WebContextV1`，不新增三项上下文选择器 | 范围条是唯一上下文写入口（来源 S01 + D-06、D-07）；分区不是业务范围 | `pages/MaterialLibraryPage.tsx` |
| D-03 | 工程资料库分区复用既有工程资料读面与资料面板；未选择工程时呈现真实空态与引导；资料详情进入既有 `/projects/documents/:docId` 深链 | 不新增 API 分支，保留既有分页、解析与清洗语义 | `pages/MaterialLibraryPage.tsx`、`pages/documents/*`、`pages/DocumentWorkspace.tsx` |
| D-04 | 公共资料库分区只读呈现；导入、恢复、采用与发布入口沿既有 `ConfirmButton` 的 `requiredPermission` 与隐藏式 `availability` 按资格渲染 | 资格判定与审计已在既有链路内；另建客户端判断会与 C37 D-17 冲突 | `pages/MaterialLibraryPage.tsx` |
| D-05 | 公共资料发布入口只在同时具备来源工程读取或治理资格与公共维护资格时呈现，且只登记公共参考草稿 | 与既有「验收资料的访问与范围选择」契约一致；无资格时不渲染入口也不泄露受限资料存在性 | `pages/MaterialLibraryPage.tsx` |
| D-06 | 新增 `agent/AssistantSession.tsx`，props 沿 S01 共享组件契约表（`taskRef`、`messages`、`proposals`、`onConfirmProposal`、`state`），不新增字段语义 | S01 已把该组件的实现阶段定为 S06 并固定 props（来源 S01 + D-14）；重定义会连带后续阶段重规划 | `agent/AssistantSession.tsx`、三视图 |
| D-07 | 会话默认呈现用户指令、Agent 消息与工作结果；工具行动、逐项校验与用量明细进入折叠区，默认折叠、可展开 | 对应原型「先结论后过程」的阅读顺序；展开内容仍是原任务已登记事实。规格场景未限定视图模式，因此三段通过既有 `ViewDisclosure` 的可选 `collapsible` 开关在任何视图模式下都默认折叠，缺省语义（完整视图恒展开）不变 | `agent/AssistantSession.tsx`、`agent/AgentTaskContent.tsx`、`components/ViewDisclosure.tsx` |
| D-08 | 折叠不得掩盖失败与耗尽：折叠段读取失败时沿既有 `required` 自动展开，预算耗尽与失败原因在首屏摘要常显 | 保留 `web/agent-audit-and-operations-ui` 的 SV-R8 可见性承诺 | `agent/AssistantSession.tsx`、`agent/AgentTaskContent.tsx` |
| D-09 | 确认卡是独立呈现单元，复用 `AgentProposalPanel` 字段展示，只绑定已登记的当前提案版本；确认与拒绝沿既有 `agent-task.confirm-command` 分支；确认前零领域写命令，取消零写入 | 既有确认原语已处理陈旧提案与幂等重放；另建通道会复制确认语义 | `agent/AssistantSession.tsx`、`agent/agentShared.tsx` |
| D-10 | 确认卡不代替他人审批：不新增审批动作，不产生第二个决定记录，不出现代确认入口 | 评审决定与助手提案是两类权限，不得互相代替 | `agent/AssistantSession.tsx` |
| D-11 | 返回原位置是会话级视图状态，由与 `AgentTaskProvider` 同生命周期的状态承载，记录进入会话前的路由与精确引用；`props.projectId` 变化或注销即清空 | 服务端任务没有业务锚点字段（B7）；前端会话状态可满足且不伪造服务端事实 | `agent/AgentTaskProvider.tsx`、三视图 |
| D-12 | 三视图共用同一 `AssistantSession` 渲染与同一读面，不复制会话正文，不自动启动任务 | 既有「三视图共享同一任务」已成立，会话视图只是同一事实的另一种排布 | 三视图 |
| D-13 | 界面不承诺模型排队次序，不显示未登记的排队位置，也不新增锚点字段 | 排队优先级为待定项，服务端无业务级排队语义（B7） | `agent/AssistantSession.tsx` |
| D-14 | 文件所有权：本变更拥有 `pages/MaterialLibraryPage.tsx`、`pages/DocumentListPage.tsx`、`pages/DocumentWorkspace.tsx`、`pages/documents/*`、`pages/AgentWorkbenchPage.tsx`、`pages/AgentTaskDetailPage.tsx`、`agent/AgentDock.tsx`、`agent/AgentTaskContent.tsx`、`agent/AgentTaskProvider.tsx`、`agent/AssistantSession.tsx`（新增）、`agent/agentShared.tsx`、`api/agentAuditOperations.ts`、`api/searchDock.ts`、`shell/dock/RightDock.tsx` 及对应测试（含 `test/ssr-shells.test.tsx`：停靠正文改为会话视图后该既有壳层结构测试必须同步修订）；不修改 `apps/api`、`apps/worker`、`packages/*` | 与 S01 拥有的壳层、导航与路由文件不重叠，避免串行实施冲突 | 本变更 |
| D-15 | 升级条件：需要新增读面或写命令、需要改动 `WebContextV1` 或路由别名语义、需要改变统一确认原语语义、需要改变运行时预算、工具白名单或任务契约、需要新增依赖、需要改动 S01 已固定的共享组件 props | 超出已批准范围，必须回到讨论而不是自行补设计 | 本变更 |

## 跨阶段公共契约

本变更只消费 S01 已定死的契约，不重新定义，也不新增跨阶段公共契约：

- 路由与别名契约表（来源 S01 + D-05）：`library` → `materials.root` → `/materials`；`assistant` → `business.agent` → `/agent`；旧地址永久别名机制不变。
- 上下文写入规则（来源 S01 + D-06、D-07）：范围条是工程、评估单元与本次工序的唯一界面写入入口；页面内只能读 `WebContextV1`。
- 模式语义与密度令牌（来源 S01 + D-08、D-09）：折叠与分区只改变信息分层，不改密度刻度；简洁模式隐藏事实时仍用既有 `TechnicalDetails` 保留可展开入口。
- 共享组件契约表（来源 S01 + D-14）：`AssistantSession` 的必备 props 与禁止项按上表执行，实现归 S06。

## 文件变化

新增：

- `apps/web/src/agent/AssistantSession.tsx`：助手会话视图（会话头、消息流、确认卡、工作结果、折叠区）与返回原位置入口。
- `apps/web/src/agent/sessionOrigin.ts`：会话级原位置状态（记录、读取、清空），随工程切换与注销失效。

修改：

- `apps/web/src/pages/MaterialLibraryPage.tsx`：改为资料库分区壳；公共资料正文与既有写入口保留在公共资料库分区；工程资料库分区接入既有工程资料读面与资料面板；新增分区视图状态与发布入口的资格呈现。
- `apps/web/src/pages/documents/DocumentLibraryPane.tsx`、`DocumentReaderPane.tsx`：补齐在资料库分区中的复用参数（分区来源与无工程态），不改变既有读面语义。
- `apps/web/src/pages/DocumentWorkspace.tsx`、`DocumentListPage.tsx`：仅在需要时调整资料详情深链的返回目标，不改变工程资料工作区行为。
- `apps/web/src/agent/AgentTaskContent.tsx`：正文改为会话视图的折叠区与结果段；提案确认块上移为确认卡。
- `apps/web/src/agent/agentShared.tsx`：`AgentProposalPanel` 补齐外部副作用字段，供确认卡使用。
- `apps/web/src/agent/AgentDock.tsx`、`apps/web/src/pages/AgentWorkbenchPage.tsx`、`apps/web/src/pages/AgentTaskDetailPage.tsx`：改用 `AssistantSession`，接入返回原位置入口。
- `apps/web/src/agent/AgentTaskProvider.tsx`：承载会话级原位置状态的清理时机。
- `apps/web/src/api/agentAuditOperations.ts`、`apps/web/src/api/searchDock.ts`、`apps/web/src/shell/dock/RightDock.tsx`：仅在会话视图需要既有事实或停靠贡献时做最小接线调整，不新增读面分支。
- 测试：`apps/web/test/document-workspace.test.tsx`、新增 `apps/web/test/assistant-session.test.tsx`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/search-dock.spec.ts`。

不修改：`apps/api`、`apps/worker`、`packages/*`、识别与评估算法、专利步骤、既有写命令与统一确认原语、运行时预算与工具白名单。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：`pnpm test apps/web/test/document-workspace.test.tsx`、`pnpm test apps/web/test/assistant-session.test.tsx`。
- 规格结构：`openspec validate simplify-06-library-and-assistant --strict --no-interactive`；仓库级 `pnpm openspec:validate` 当前存在与本变更无关的既有告警与在途 change 失败项，实机结论以变更级校验为准。
- 浏览器规格：`pnpm test:browser` 需要真实 PostgreSQL、正式构建与真实会话；本变更只修订断言，实机运行由 S08 承接，宿主不可用时保持未完成。
- 风险一：把工具明细折叠后，用户看不到逐项校验而误判结论。缓解：折叠段失败自动展开，预算耗尽与失败原因首屏常显（D-08）。
- 风险二：公共资料分区化后，既有「公共资料」深链与旧地址的落点变化。缓解：`/materials` 路径与别名表不变，公共资料库分区作为默认分区承接旧地址。
- 风险三：返回原位置引入第二套会话状态，与 Provider 现有清理节奏不同步。缓解：原位置状态与 `AgentTaskProvider` 同生命周期（同一 `props.projectId` 依赖清理），并由单元测试锁定切换工程后的清空行为。
- 风险四：工程资料库分区在未选工程时可能被误呈现为公共资料。缓解：分区只读各自作用域，未选工程呈现真实空态与引导，不跨作用域回退。

## 待办边界

- 服务端助手任务锚点字段、模型有效并发与排队语义（B7）由后续后端单列 change 承接；本变更不实现、不占位、不在界面承诺排队次序。
- 四项待定能力（预警自动触发评估、助手排队优先级、操作员可起草规则类别、误识别纠正生效）保持待定，本变更不实现，界面不出现「待定」标签。
- 资料库与助手会话在真实浏览器下的取证实机验收由 S08 承接。
