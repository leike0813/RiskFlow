# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph groups["治理分组（S07 定死的单一事实源）"]
        G1["机理与规则治理<br/>root /knowledge<br/>九个二级入口"]
        G2["成员与授权<br/>root /projects/members<br/>+ 账号与权限"]
        G3["审计与追溯<br/>root /review-audit/audit<br/>+ 报告导出"]
    end
    subgraph groupview["组内入口呈现"]
        GN["GovernanceGroupNav（新增）"]
        K["九个治理页<br/>+ 治理根三组索引"]
        A["审计页 / 报告页"]
        M["成员页 / 账号与权限页"]
    end
    subgraph inspector["同屏追溯检查器"]
        TC["traceChain.ts（新增）<br/>useRiskTraceChain + TraceChainNodeV1"]
        IP["InspectorPanel.tsx（新增）"]
        RT["RiskTraceSection.tsx（改用同一构造点）"]
        RD["RiskDetailPage 风险详情"]
        WD["WarningDetailPage 处置页"]
    end
    subgraph facts["既有事实源（不新增）"]
        READ["readTraceChainLinks<br/>projection.query trace-chain"]
        RR["readRiskRecord / RiskRecordDetailView"]
        WEB["WebContextV1 / useViewMode / SectionTabs 样式"]
        S01["S01 契约：三个治理条目位、InspectorPanel props、inspector 区域种类"]
    end
    G1 --> GN
    G2 --> GN
    G3 --> GN
    GN --> K
    GN --> A
    GN --> M
    TC --> READ
    TC --> RR
    TC --> RT
    TC --> IP
    IP --> RD
    IP --> WD
    RT --> RD
    WEB --> GN
    WEB --> TC
    S01 --> GN
    S01 --> IP
```

检查器的读取与失败边界：

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as 宿主页面（风险详情 / 处置页）
    participant H as useRiskTraceChain
    participant API as apps/api 投影读面
    U->>P: 打开完整模式承载
    P->>H: 传入已读到的记录正文与主体精确引用
    H->>API: projection.query（queryType trace-chain，主体为该精确引用）
    API-->>H: queryResultRef
    H->>API: projection.result-read 有界续页
    API-->>H: trace-link 条目
    H-->>P: state（七态）+ chain（八个环节节点）
    P->>U: 检查器按固定顺序呈现，未成立环节按结果说明
    Note over H,API: 失败或无权只影响检查器状态，不清空宿主正文
    Note over P,U: 简洁模式不发起本链路读取
```

## 方案与接口

### 治理分组

- 新增 `apps/web/src/pages/governanceGroups.tsx`，唯一承载：组 id 与标签、组根的 routeId 与规范地址、组内每个入口的 routeId／标签／规范地址／上下文语义（`project` 或 `system`）。
- `apps/web/src/pages/knowledgeShared.tsx` 的 `KNOWLEDGE_ROUTE_TITLES_V1` 与 `knowledgeTabs` 改为从该模块派生，删除重复的地址与文案定义；九个知识治理页不再各自维护入口清单。
- 新增 `GovernanceGroupNav` 组件（同一模块内）：props `groupId`；渲染 `<nav className="section-tabs gov-group-nav" data-governance-group={groupId}>`，条目按组内顺序呈现。工程上下文入口经 `useProjectPath()` 生成链接；系统级入口直接使用其规范地址，不带工程选择器。
- `SectionTabs`（`apps/web/src/components/SectionTabs.tsx` L13）保留原语义与原消费方（评估、识别、处置、总览族页签条），本变更不改它；治理组入口条由新的 `GovernanceGroupNav` 承担，两者复用同一套 `.section-tabs` 样式类。

### 追溯链与检查器

- 新增 `apps/web/src/pages/traceChain.ts`：
  - `TraceChainNodeV1`：从 `RiskTraceSection.tsx` 内部 `ChainNode`（L45-50）移出并导出，字段语义不变（`order`、`kind`、`absent`、`content`）。
  - `useRiskTraceChain(input)`：读取 `readTraceChainLinks` 并按既有关系与种类规则拼装八个环节节点，返回 `{ state, chain }`。链边取自既有 `downstreamRef` 规则（L32），上游事实取自入参记录正文。
- `apps/web/src/pages/RiskTraceSection.tsx` 改为调用 `useRiskTraceChain`，保留其既有 props（`detail`、`evidenceSources`、`onRetry`）、卡片结构、说明文案与技术详情条目；页签内追溯的地址、状态与重试语义不变。
- 新增 `apps/web/src/pages/InspectorPanel.tsx`：props `subject`（被检视主体的精确引用）、`chain`（环节节点数组）、`state`（承载链读取状态的七态）。组件只渲染，不发起任何读取；其根节点承载 `data-region-kind="inspector"`。
- `apps/web/src/pages/RiskDetailPage.tsx`：完整模式渲染检查器并隐藏其页签内追溯页签；简洁模式保持现状（页签内追溯与 `tab=trace` 地址不变）。
- `apps/web/src/pages/WarningDetailPage.tsx`：完整模式在其已读到的风险记录正文基础上渲染检查器；简洁模式不渲染。
- 主机页面不新增任何工程／评估单元／工序选择器，只读既有 `WebContextV1`。

### 关键取舍

- 不新建追溯事实：链的读取与拼装只有一处（`traceChain.ts`），`RiskTraceSection` 与检查器共用；检查器不按名称、当前版本或页面内缓存推断链边。
- 不动既有写命令：治理组入口条只产生 `Link` 导航，不产生业务写操作，不绕过统一确认原语。
- 不引入第二套导航：治理组入口条只服务治理三组，其余族页签条沿用既有 `SectionTabs`。
- 归组不改变权限语义：组内入口条的可见性不由客户端判定业务无权决定；无权区域由目标承载自身的权限骨架呈现。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 治理三组、各组根地址与全部组内入口的规范地址、标签、routeId 与上下文语义由新增模块 `apps/web/src/pages/governanceGroups.tsx` 唯一承载；`knowledgeShared.tsx` 的 `KNOWLEDGE_ROUTE_TITLES_V1` 与 `knowledgeTabs` 改为从该模块派生 | 现状下九个知识入口、审计页与报告页共用同一份 `knowledgeTabs`，地址与文案没有单一事实源；备选是继续在各页各自维护清单，会继续出现跨组错挂 | `pages/governanceGroups.tsx`（新增）、`pages/knowledgeShared.tsx` |
| D-02 | 组划分为：机理与规则治理＝`/knowledge` 根 + 九个二级入口；成员与授权＝`/projects/members` 根 + 账号与权限；审计与追溯＝`/review-audit/audit` 根 + 报告导出 | 与 S01 固定的三个治理条目位及其根地址（来源 S01 + D-05 契约表）一一对应；备选是新增第四个组，会与已冻结的导航条目位冲突 | 治理三组全部页面 |
| D-03 | 组内入口条由新组件 `GovernanceGroupNav`（props `groupId`）承担；九个治理页、审计页、报告页、成员页与账号与权限页共十三个挂载点统一渲染本组入口条（治理根改为三组索引，不另挂组内入口条）；审计页与报告页不再渲染知识组入口条 | 直接修复已核实的跨组错挂（`AuditLogPage.tsx` L328、`ReportExportPage.tsx` L331 渲染 `knowledgeTabs`）；备选是继续复用 `SectionTabs` 并传不同数组，会保留两份定义并让「组」这一概念只存在于数据里 | 十三个页面挂载点、`components/SectionTabs.tsx`（不改） |
| D-04 | 治理根 `/knowledge` 改为三组工作区索引：按组分区列出组根与组内入口，并保留既有「当前版本」概览；删除与三组索引重复的知识入口卡片与重复计数 | 现状下治理根同时渲染知识页签条、九个入口链接卡片与取自 `knowledgeTabs.length` 的计数，内容重复；备选是保留全部三处会让同一组入口出现三次 | `pages/GovernanceWorkspacePage.tsx` |
| D-05 | 系统级入口（账号与权限，路由 `contextRequirement` 为 `none`）的链接直接使用其规范地址，不经 `useProjectPath()`；工程上下文入口经 `useProjectPath()` 写回工程与修订 | `projectPathWithSelector`（`apps/web/src/api/context.ts` L98）只要有工程就会写入 `project`，会把系统级承载绑定到工程上下文 | `pages/governanceGroups.tsx`、`pages/ops/AccessPage.tsx` |
| D-06 | 链的读取与八环节拼装抽到新增模块 `apps/web/src/pages/traceChain.ts`：导出 `TraceChainNodeV1`（原 `RiskTraceSection.tsx` 内部 `ChainNode` L47-52）与 `useRiskTraceChain`；`RiskTraceSection` 改为调用它并保留既有 props 与呈现 | 禁止复制第二套追溯事实；只有一处构造点才能让检查器与页签内追溯永远一致 | `pages/traceChain.ts`（新增）、`pages/RiskTraceSection.tsx` |
| D-07 | `InspectorPanel` 的必备 props 沿用 S01 固定的 `subject`、`chain`、`state`（来源 S01 + D-14），组件只渲染不读取；`chain` 的元素类型为 `TraceChainNodeV1` | S01 的共享组件契约已冻结字段语义，本变更只新增字段语义的具体类型，不重命名或删除既有字段 | `pages/InspectorPanel.tsx`（新增） |
| D-08 | 检查器只在完整模式呈现：完整模式的风险详情与处置页同屏显示检查器；简洁模式不呈现，风险详情既有 `tab=trace` 页签内追溯保持可达且地址不变。完整模式下 `tab=trace` 的地址同样不变，但内容由检查器承载、不再渲染页签内追溯——否则该地址下完整模式没有检查器，与 GV-A-S08「完整模式打开风险记录详情承载即同屏可见」冲突 | 已批准计划要求完整模式同屏暴露全链路；简洁模式隐藏内部编号与版本台账属于各业务阶段的职责 | `pages/RiskDetailPage.tsx`、`pages/WarningDetailPage.tsx` |
| D-09 | 检查器根节点承载 `data-region-kind="inspector"`（区域种类名称取自 S01 + D-15 新增的 `PageRegionKindV1` 成员）；承载页面不得再把检查器声明为同名 PageFrame 区域，避免同一属性出现两处 | 两个挂载点都不使用 `PageFrame` 组合，属性由组件自身唯一承载，便于测试按稳定属性定位 | `pages/InspectorPanel.tsx`、`pages/RiskDetailPage.tsx`、`pages/WarningDetailPage.tsx` |
| D-10 | 归组只改呈现与入口分组：任何承载的命令、权限判定、版本读取、确认原语与审计记录语义保持不变；组内入口条不产生业务写操作 | 硬约束要求；备选是让组入口承担筛选或批量动作，会把呈现层变成新的业务入口 | 全部治理承载 |
| D-11 | 文件所有权：本变更拥有 `apps/web/src/pages/governanceGroups.ts`（治理分组事实源）、`apps/web/src/pages/GovernanceGroupNav.tsx`（组内入口条组件）、`apps/web/src/pages/traceChain.tsx`、`apps/web/src/pages/InspectorPanel.tsx`、`apps/web/src/pages/InspectorPanel.css` 及十三个挂载点（九个治理页、审计页、报告页、成员页、账号与权限页）的入口条改动。跨阶段重叠文件：`pages/RiskDetailPage.tsx`（S03 识别按范围阅读）、`pages/RiskTraceSection.tsx`（S03）、`pages/WarningDetailPage.tsx`（S05 处置按风险聚合）、`pages/project/ProjectMembersPage.tsx`（S02 工程准备与评估单元）、`pages/ops/AccessPage.tsx`（S06/S08 之外的辅助承载）；重叠文件只做入口条与检查器挂载的最小改动，不改写 S02～S06 的业务结构 | 各阶段串行实施且共享这些文件；写明边界可避免实现阶段互相覆盖。事实源与入口条组件按「事实／视图」分成两个模块，只为让浏览器规格能直接按分组事实源计算预期，组划分与地址语义未变 | 跨阶段协作 |
| D-12 | 界面与规格中不出现任何标注未交付能力的占位标签；不渲染操作员起草规则类别的入口；不在任何界面承诺按人员身份排除自批或新增角色 | 已批准计划把这四项列为保持不实现；后端缺口 B6 未落地前界面承诺防自批会失真 | 全部界面与本变更 delta spec |
| D-13 | 升级条件：需要改变 S01 的导航条目与路由契约表、共享组件 props 或 `PageRegionKindV1`；需要新增服务端读面或写命令；需要改动识别、评估、处置或复核的业务语义；需要改动 S02～S06 已落地的页面结构；浏览器验收宿主不可用且影响结论 | 超出已批准范围，必须回到讨论而不是自行补设计 | 本变更 |

## 跨阶段公共契约

以下契约全部来自 S01（`simplify-01-shell-scope-and-view-modes` 的 design.md），本变更**只引用、不重定义**：

- 导航条目与路由契约表（S01 + D-05）：本变更的三个治理组根地址必须等于该表的 `governance-mechanism`（`/knowledge`）、`governance-members`（`/projects/members`）、`governance-audit`（`/review-audit/audit`）三行；条目 id、routeId、path 与 access 语义不变。
- 条目位与权限呈现规则（S01 + D-01、D-03）：本变更的组内入口条不新增权限判定，不改变 denied／unknown 三态语义。
- 上下文写入规则（S01 上下文写入规则小节）：范围条是工程、评估单元、本次工序的唯一界面写入入口；本变更的页面只读 `WebContextV1`，不新增这三项选择器。
- 共享组件契约（S01 + D-14）：`InspectorPanel` 的必备 props 为 `subject`、`chain`、`state`，数据来源为既有 trace-chain 读面，禁止复制第二套追溯事实与跨权限拼接；本变更只补充 `chain` 的元素类型语义，不重命名或删除字段。
- 模式语义（S01 模式语义与密度令牌小节）：模式只改变信息分层与密度，不重建页面、不改变工程、URL、精确引用、筛选与未提交输入；本变更的检查器只在完整模式出现，属信息分层的一部分。
- 页面区域种类（S01 + D-15）：`PageRegionKindV1` 新增 `inspector`；本变更按 D-09 使用该名称，不新增其它区域种类。

## 文件变化

新增：

- `apps/web/src/pages/governanceGroups.tsx`：治理分组事实源与 `GovernanceGroupNav` 组件。
- `apps/web/src/pages/traceChain.ts`：`TraceChainNodeV1` 与 `useRiskTraceChain`。
- `apps/web/src/pages/InspectorPanel.tsx`：同屏追溯检查器。

修改：

- `apps/web/src/pages/knowledgeShared.tsx`：`KNOWLEDGE_ROUTE_TITLES_V1` 与入口清单改为从分组事实源派生，删除重复定义。
- `apps/web/src/pages/GovernanceWorkspacePage.tsx`：改为三组工作区索引，去掉重复卡片与重复计数。
- 九个治理页（`MechanismLibraryPage.tsx`、`RuleSetsPage.tsx`、`IndicatorConfigurationPage.tsx`、`RiskMatrixPage.tsx`、`MeasureLibraryPage.tsx`、`ProcessModelGovernancePage.tsx`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx`、`RetrievalResultPage.tsx`）：入口条改用本组入口条组件。
- `apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/pages/ReportExportPage.tsx`：入口条改用本组入口条组件，移除知识组入口条。
- `apps/web/src/pages/project/ProjectMembersPage.tsx`、`apps/web/src/pages/ops/AccessPage.tsx`：在既有族导航之上补本组入口条。
- `apps/web/src/pages/RiskTraceSection.tsx`：改用共享链构造点，保持既有 props 与呈现。
- `apps/web/src/pages/RiskDetailPage.tsx`、`apps/web/src/pages/WarningDetailPage.tsx`：完整模式挂载检查器。
- 测试：`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/read-only.spec.ts`，以及新增或扩展的单元与组件测试文件。

不修改：`apps/api`、`apps/worker`、`packages/*`、`apps/web/src/app/routes.ts` 的匹配与别名逻辑、`apps/web/src/app/state.ts`、`apps/web/src/app/viewMode.tsx`、`apps/web/src/components/SectionTabs.tsx`、`openspec/specs/*`（由归档同步处理）。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：新增覆盖分组事实源的导出完整性、三组入口归属、组内入口条渲染、以及检查器在完整／简洁两种模式下的挂载差异；既有断言按新分组修订。
- 规格结构：`pnpm openspec:validate`。
- 浏览器规格：`pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本变更只修订断言，实机运行需要真实宿主，宿主不可用时相关任务保持未完成并如实记录。已批准计划的 S08 验收范围为六类前端可走通情形，不含治理三页与同屏检查器，因此本变更的浏览器证据不交给 S08。
- 风险一：审计页与报告页改挂本组入口条后，既有依赖知识页签条的浏览器断言失效。缓解：断言改为按分组事实源计算，不写死条目数量。
- 风险二：检查器在处置页发起 `trace-chain` 投影查询时若服务端不按风险记录精确引用登记链边，检查器会显示真实缺席。缓解：规格保留「链尾未成立按既有结果说明缺席」，不由客户端补造。
- 风险三：跨阶段重叠文件（RiskDetailPage、RiskTraceSection、WarningDetailPage、ProjectMembersPage、AccessPage）在 S02～S06 落地后结构可能变化。缓解：IP-05～IP-09 只做最小挂载改动；结构漂移时按 D-13 升级并基于新的 base commit 重排施工图，不自行补设计。
- 风险四：简洁模式隐藏检查器后，用户在简洁模式仍需经页签内追溯查看链路。缓解：规格固定 `tab=trace` 地址与状态不变，不删除任何既有入口。
- 风险五：本变更依赖 S01 的导航条目位与共享组件契约；S01 已实现并归档（`00196c31`）。缓解：本变更只引用 S01 已冻结并已落地的表项；实施时若发现落地契约与引用不一致，按 D-13 升级。

## 待办边界

- 实机验收（三种桌面窗口与原生缩放、真实会话下的组间权限隔离、检查器在处置页的链可读性）不在 S08 的验收范围内，由本变更自身的任务承接；宿主不可用时相关任务保持未完成并如实记录，不以静态通过替代。
- `pages/ops/*` 中除账号与权限外的系统管理承载（数据来源、健康、模型版本、备份、工作流）继续是系统管理辅助入口，其呈现归 `web/agent-audit-and-operations-ui` 的系统管理 Requirement，不在本变更范围。
- 处置页检查器在处置承载按风险聚合后的具体挂载位置（S05 落地后的页面结构）由 IP-09 在实施时按 S05 的实际结构核对；结构变化时按 D-13 升级。
