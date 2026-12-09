# 调查依据

## 当前事实与复用选择

### 治理承载与页签条归属（现状，代码为事实源）

- 治理二级入口与标题的唯一现有来源是 `apps/web/src/pages/knowledgeShared.tsx`：`KNOWLEDGE_ROUTE_TITLES_V1`（L27-38，10 个规范地址）与 `knowledgeTabs`（L67-86，九个二级入口）。
- `knowledgeTabs` 被 11 处页面渲染为 `<SectionTabs items={knowledgeTabs} />`：八个知识治理页（`MechanismLibraryPage.tsx` L30、`RuleSetsPage.tsx` L229、`IndicatorConfigurationPage.tsx` L64、`RiskMatrixPage.tsx` L24、`MeasureLibraryPage.tsx` L34、`ProcessModelGovernancePage.tsx` L42、`StandardLibraryPage.tsx` L35、`CaseLibraryPage.tsx` L29）、治理根 `GovernanceWorkspacePage.tsx` L42，以及 **`AuditLogPage.tsx` L328 与 `ReportExportPage.tsx` L331**。第九个治理页 `RetrievalResultPage.tsx` 不渲染页签条（其标题块在 L74-80）。
- 已核实：审计页与报告页今天渲染的是**知识组**的页签条，与自身所属的审计／报告承载无关；这是本次归组要修的具体事实（跨组错挂）。
- `ProjectMembersPage.tsx` L213 渲染的是工程导航页签条 `PROJECT_NAVIGATION_ITEMS_V1`（`pages/project/projectNavigation.ts`），不是治理组页签条；该页没有任何治理组内入口。
- `pages/ops/AccessPage.tsx`（`AccessPage` L173）经 `pages/ops/opsShared.tsx` 的 `OpsPage`（L96）渲染系统管理页签条 `OPS_TABS`（L114 使用），同样没有治理组内入口。
- 治理根 `GovernanceWorkspacePage.tsx`（`GovernanceWorkspacePage` L23）同时渲染知识页签条（L42）、「知识承载」统计（`GovernanceStats` L44-52，计数取 `knowledgeTabs.length`）与九个入口的链接列表（`<Card title="知识承载">` L54 起），三者内容重复。
- 路由登记事实（`apps/web/src/app/business-routes.ts`）：治理根 `knowledge.root` L397、九个知识路由 L407-490、`projects.members` L158、`business.review.audit.audit` L509、`business.report.export` L529、`business.ops.access` L563。`/ops/access` 的 `contextRequirement` 为 `none`（系统级），其余治理承载为 `project`。
- `useProjectPath`（`apps/web/src/api/engineering.ts` L67）委托 `projectPathWithSelector`（`apps/web/src/api/context.ts` L98），只要当前有工程就会写入 `project` 与 `revision`；系统级入口不应经它生成链接。

### 追溯链的既有读面

- 追溯链唯一读面是 `apps/web/src/api/operations.ts` 的 `readTraceChainLinks`（L2662-2678），内部用 `readProjectionItems`（L2623 起）先 `projection.query`（`queryType: "trace-chain"`）再 `projection.result-read` 有界续页（每页 50，上限 `PROJECTION_MAX_ITEMS` 1000），条目类型 `TraceLinkItemView`（L2597-2602，字段 `fromRef`/`toRef`/`relation`/`evidenceLocator`）。
- `apps/web/src/pages/RiskTraceSection.tsx`（`RiskTraceSection` L58）是这条读面的唯一前端消费方：链边经 `downstreamRef`（L32）按关系与种类取下游引用；上游事实（资料段标识、工序节点、机理条目）来自入参 `RiskRecordDetailView`（`RiskTraceSectionProps` L18）；八个环节节点在组件内部以 `ChainNode`（L45-50，含 `ReactNode` 内容）就地拼装。
- 已核实：`RiskTraceSection` 只被 `RiskDetailPage.tsx` 使用（导入 L35、挂载 L385，位于 `tab=trace` 分支；页签判定 L275，页签条 L353）。
- 处置页 `WarningDetailPage.tsx` 已经按 `riskRecordId` 读取 `RiskRecordDetailView`（`readRiskRecord` 调用 L170，窄解析到当前权限下的唯一登记版本），因此处置页已具备检查器所需的上游事实；该页现有「追溯与重放」卡（L489-564）只是精确引用清单，不是链。
- `readRiskRecord` 在 `apps/web/src/api/operations.ts` L2436；`RiskRecordDetailView` 在 L2403-2421。
- 视图模式由 `apps/web/src/app/viewMode.tsx` 的 `useViewMode()` 暴露（`mode`/`setMode`），默认规则与账号级持久化不在本变更范围内。
- `apps/web/src/shared/page-shells/PageFrame.tsx` 的 `PageRegionKindV1`（L7-19）现有 12 种区域种类；S01 D-15 为本变更新增 `inspector`。S01 D-14 固定了共享组件 `InspectorPanel` 的必备 props（`subject`、`chain`、`state`）与数据来源（既有 trace-chain 读面）及禁止项（复制第二套追溯事实、跨权限拼接）。

### 上下文与范围条边界

- 界面上下文唯一来源 `WebContextV1`（`apps/web/src/app/state.ts` L14），原子替换与只增修订号经 `reduceWebContext`（L112），迟到响应由 `createRequestRevisionGuard`（L221）丢弃。
- S01 的「上下文写入规则」契约固定：范围条是工程、评估单元、本次工序的唯一界面写入入口，后续阶段只能在页面内**读取** `WebContextV1`，不得新增这三项选择器。本变更不产生任何写命令。

### 现状呈现关系

```mermaid
flowchart LR
    subgraph grp["现状分组呈现"]
        K0["/knowledge 治理根<br/>SectionTabs knowledgeTabs L42<br/>知识承载卡 L54-60"]
        K1["九个 /knowledge/* 治理页<br/>SectionTabs knowledgeTabs"]
        A1["/review-audit/audit 审计页<br/>SectionTabs knowledgeTabs L328"]
        R1["/report/export 报告页<br/>SectionTabs knowledgeTabs L331"]
        M1["/projects/members 成员页<br/>SectionTabs PROJECT_NAVIGATION_ITEMS_V1 L213"]
        O1["/ops/access 账号与权限<br/>SectionTabs OPS_TABS（opsShared L114）"]
    end
    K1 -. "同一份 knowledgeTabs" .-> A1
    K1 -. "同一份 knowledgeTabs" .-> R1
    K0 --- K1
```

已核实关系：九个知识治理页与治理根共享 `knowledgeTabs`；审计页与报告页复用同一份 `knowledgeTabs`；成员页与账号与权限页各有各的族内导航、均无治理组入口。未知环节：各治理承载在真实会话下的可读性与条目数量，需实机取证，本工件未运行。

### 追溯链的现状数据流

```mermaid
flowchart TB
    RD["RiskDetailPage（tab=trace）"] --> RTS["RiskTraceSection"]
    RTS --> READ["readTraceChainLinks<br/>projection.query trace-chain → projection.result-read"]
    RTS --> DETAIL["RiskRecordDetailView<br/>资料段 / 工序 / 机理条目"]
    RTS --> NODE["组件内就地拼装 ChainNode（八个环节）"]
    WD["WarningDetailPage"] --> RR["readRiskRecord（按 riskRecordId 窄解析）"]
    RR --> TECH["「追溯与重放」精确引用清单（不是链）"]
    NODE -. "无第二个消费方" .-> NODE
```

已核实：链的读取与拼装全部封闭在 `RiskTraceSection` 内，处置页没有消费方。未知环节：处置页按风险记录精确引用发起 `trace-chain` 投影查询时的服务端行为，需实机取证。

## 能力缺口与证据

| 简化设计需要 | 现状 | 证据 | 本变更是否依赖 |
| --- | --- | --- | --- |
| 按人员身份排除自批与角色扩展 | 复核决定不校验决定人 ≠ 发起人 | `packages/core/src/review-audit/service.ts` L96-121 | 否：界面不得承诺防自批，本变更不涉及复核决定 |
| 操作员可起草规则类别 | 无对应受权写入口 | `web/engineering-and-knowledge-ui` 的知识治理四页 Requirement（四页保持只读） | 否：保持不实现，不渲染入口、不留占位 |
| 单元 × 工序关联与识别条件就绪检查 | 无关联实体 | `packages/contracts/src/project-rules/index.ts` L154-159 | 否：本变更不新增范围写入入口 |
| 处置方案提交、变更申请与本轮措施完成 | 只有一次性采纳／拒绝 | `packages/core/src/ports/index.ts` L4354-4372 | 否：本变更不改动处置命令语义 |

以上缺口由已批准计划登记的后端单列 change（B1–B8）承接；本变更不依赖任何一项，不以占位实现掩盖。

## 文档漂移

- `openspec/specs/web/engineering-and-knowledge-ui/spec.md` 的 `GV-R1` Requirement 正文末句与 `GV-S03` 场景仍写「最终六导航／CH-9 六导航」，而 S01 已把一级导航固定为 8 + 3 共 11 个导航条目位（来源 S01 + D-04、D-05 契约表）。该规格的修订归属为 S02；S06、S07 做增量。本次由 S07 在同一规格内以 `MODIFIED` 增量修正这一处过时表述，避免同规格内自相矛盾；该 Requirement 的其余正文与全部场景保持原样。
- `openspec/specs/web/engineering-and-knowledge-ui/spec.md` 的 `GV-R1` 列出九个治理二级入口，本次归组不改变这九个入口的规范地址，与该 Requirement 不冲突。
- `web/agent-audit-and-operations-ui` 的 `GV-A1` 已要求「两个页面归治理呈现但不改变 URL、所属业务权限和精确对象语义」，本次归组与追溯检查器在此基础上增量，不改写其语义。

## 影响方案的未知项与实验

- 未知项一：处置页按风险记录精确引用发起 `trace-chain` 投影查询的可用性。判断依据是 `readTraceChainLinks` 以主体引用为唯一入参、投影读面与风险记录详情读面同源；核对方式是实机在处置页观察链是否可读。承接位置：本变更自身的实现任务与实机运行（不在 S08 验收范围）；本变更在规格中保留「链尾未成立时按既有结果如实呈现缺席」与「检查器与宿主正文独立状态」，不以静态判断替代。
- 未知项二：真实会话下各治理承载的可读性与条目数量。承接位置：本变更自身的实机运行（不在 S08 验收范围，宿主不可用时保持未完成并如实记录）；本变更只规定组间拒权与故障互不阻断、组归属不改权限语义。
- 未运行任何构建、测试、浏览器验收或 OpenSpec 严格校验以外的命令；本工件全部结论来自静态阅读，证据等级为「代码与规格阅读」。

## 结论与承接

- 方案选择：复用既有治理路由与页面承载，只新增一份治理分组事实源与一个组内入口组件，把审计页与报告页从知识组页签条改挂本组，并给成员页与账号与权限页补本组入口；追溯侧把链的读取与拼装抽到单一模块，`RiskTraceSection` 与新增检查器共用，完整模式在风险详情与处置页呈现检查器。不新增框架、组件库、状态容器、服务端读面或写命令。
- 无阻塞项。剩余验证（检查器在处置页的链可读性、组间权限隔离、完整模式同屏可达性）由本变更自身的任务承接，实机运行需要真实宿主，宿主不可用时保持未完成并如实记录。
- 跨阶段公共契约（S01 的导航条目与路由契约表、上下文写入规则、共享组件 `InspectorPanel` 契约、`PageRegionKindV1` 新增 `inspector`）在本变更 design 中只引用不重定义。
