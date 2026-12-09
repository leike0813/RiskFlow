# 调查依据

## 当前事实与复用选择

调查方式：静态阅读与内容检索（只读）。未运行构建、测试、OpenSpec 校验或浏览器验收；下述命令行为与断言结果均未实证，由实现阶段承接。

已核实的既有能力与接入点（证据等级：静态阅读，文件与行号取自 base commit `9f2ecbedc6e21cc47e42d114816dd948137da182`）：

| 事实 | 证据位置 |
| --- | --- |
| 工作台承载为 `/overview`，页面 `RiskOverviewPage` 已按 `useEngineering()` 的 `context.spatialScopeRef` 向 `readRiskDashboard` 传范围 | `apps/web/src/pages/RiskOverviewPage.tsx:172`、`:179-201` |
| 总览读面返回六来源摘要与有界时间线；时间线事件带来源、登记时间与精确主体引用，等级分组按冻结矩阵版本给出 | `packages/contracts/src/ports/index.ts:7040-7184`、`apps/web/src/api/operations.ts:2784-2800` |
| 简洁模式总览当前顺序为待办摘要 → 态势分布 → 时间线 → 接入概况 | `apps/web/src/pages/RiskOverviewPage.tsx:546-580` |
| 工程准备页以 `PROJECT_NAVIGATION_ITEMS_V1` 平铺六条二级入口，多个页面共用同一条目表 | `apps/web/src/pages/project/projectNavigation.ts:7-15`、消费方 `ProjectOverviewPage.tsx:293`、`MonitoringDetailPage.tsx:723`、`MonitoringImport.tsx:1580`、`ProjectMembersPage.tsx:213`、`ProjectOpeningPage.tsx:92`、`ProjectContextPage.tsx:137` |
| 空间区段（评估单元）既有维护在工程上下文页内，含单元列表、名称、场地、里程、三维适用性与确认提交 | `apps/web/src/pages/project/ProjectContextPage.tsx:112`（页面）、`:595`（`SpatialSection`）、`:675`（`SpatialRevision`）、`:958-980`（里程字段） |
| 单元业务字段由既有 Schema 固定：名称、场地、里程、三维适用性、状态、生效期 | `packages/contracts/src/engineering-workspace/index.ts:133-149`、命令载荷 `:168-190` |
| 单元写入走既有工程上下文修订命令（统一确认、预期版本、幂等） | `apps/web/src/api/engineeringWorkspace.ts:323`（`prepareEngineeringWorkspaceRevision`）、`:339`（`sendEngineeringWorkspaceRevision`） |
| 工序模型只读实现可复用：发布集合读取 + 精确发布读取 + 正文组件 | `apps/web/src/pages/ProcessModelPage.tsx:22-60`、`apps/web/src/pages/ProcessModelContent.tsx:18-34` |
| 上下文模型已具备原子替换与修订号递增；页面当前只能读取上下文 | `apps/web/src/app/state.ts:14-19`、`:50-55`、`:112-167`；页面侧读取入口 `apps/web/src/api/engineering.ts:31-57` |
| 上下文写入目前只由壳层选择器发起，经 `App` 的 `contextChange` 归约后向上回传宿主 | `apps/web/src/app/App.tsx:572-581`、`apps/web/src/main.tsx:517` |
| 路由注册表按种子生成，别名按已知模板逐条特判且校验目标命中 | `apps/web/src/app/business-routes.ts:42-622`、`:647-651`；`apps/web/src/app/routes.ts:310-313`、`:444-505` |
| 既有旧地址：`/projects/spatial-scopes` 当前是已登记路由 `projects.spatial-scopes` | `apps/web/src/app/business-routes.ts:148-153` |
| 风险记录目录支持按工序节点筛选；待评估风险目录支持按空间范围读取 | `apps/web/src/api/operations.ts:2338-2355`、`:3160-3176` |

现状数据流（已核实关系；未运行验证）：

```mermaid
flowchart LR
    U[用户] --> RIB["范围条 ScopeRibbon<br/>（S01 引入，已实现）"]
    U --> OV["工作台 /overview<br/>RiskOverviewPage"]
    U --> PREP["工程准备 /projects<br/>ProjectOverviewPage"]
    U --> CTX["工程上下文 /projects/spatial-scopes<br/>ProjectContextPage"]
    RIB -->|dispatch WebContextActionV1| APP["App.contextChange<br/>reduceWebContext"]
    APP -->|onContextChange 向上回传| HOST["main.tsx 宿主持有 webContext"]
    HOST -->|EngineeringProvider| OV
    HOST --> PREP
    HOST --> CTX
    OV -->|readRiskDashboard(spatialScopeRef)| DASH["projection.dashboard-read"]
    OV -->|TodoPanel / 复核队列| TODO["既有待办来源"]
    PREP -->|listEngineeringWorkspace*Revisions| WS["engineering-workspace 读取"]
    CTX -->|prepare/sendEngineeringWorkspaceRevision| CMD["engineering-workspace/commands"]
    CTX -->|确认原语 ConfirmButton| CONF["统一确认与幂等"]
    PM["工序模型只读"] -->|readCurrentReleaseSet + readKnowledgeRelease| KM["knowledge-modeling 读取"]
```

复用选择：工作台沿既有总览读面与七态契约，不新增读面；单元维护沿既有空间区段修订命令与确认原语，不新建命令；工序模型复用既有发布读取与正文组件，不新建只读分支；上下文写入沿既有 `WebContextActionV1` 归约，不新建状态容器。

## 能力缺口与证据

| 缺口 | 证据位置 | 本变更是否依赖 |
| --- | --- | --- |
| 单元 × 工序关联实体、组合依据与四项识别条件就绪检查 | `packages/contracts/src/project-rules/index.ts:154-159`（规则作用范围，非单元工序关联） | 否；界面不呈现就绪、覆盖或关联状态 |
| 评估单元业务属性与项目工序维护 | `packages/contracts/src/engineering-workspace/index.ts:134-147`、`packages/contracts/src/ports/index.ts:4245-4257` | 否；单元仅用现有名称、场地、里程、三维适用性字段；工序维护不在本阶段交付 |
| 按（单元，工序）范围启动识别、现场核实提问、误识别纠正 | `packages/contracts/src/ports/index.ts:1788-1794` | 否；工作台不提供启动识别入口 |
| 处置方案审批、防自批、助手锚点与排队语义 | `packages/core/src/response-lifecycle/schema.ts:167-176`、`packages/core/src/agent-runtime/schema.ts:115-152` | 否；本阶段不承诺审批、并发或排队次序 |

文档漂移：`openspec/specs/web/engineering-and-knowledge-ui/spec.md` 的工程概览 Requirement 仍表述"不提前启用全站六导航"与旧六条工程规范地址的可达性；本变更按 S01 已归档的导航分组契约调整地址与分组表述，相应增量在本变更 delta 内以新增 Requirement 表达，不改写 S01 已归属的壳层与设计系统 Requirement。

## 影响方案的未知项与实验

- 未知项一：`/projects/spatial-scopes` 永久别名与既有工程规范地址集合的关系。旧地址一旦登记为别名即解析到 `/scope`，工程上下文页必须另有规范地址，否则工程业务上下文维护失去可达入口。方案：工程上下文页规范地址调整为 `/projects/context`（routeId `projects.context`），工程准备分组内的"工程上下文"入口指向该地址。该决定不依赖任何未核实假设，但改变了旧地址的落点，须在规格与浏览器断言中同步（见 delta 的 PJ-S20）。
- 未知项二：页面如何发起既有上下文写入。现有写入口只在壳层（`AppShell.tsx:348-372` → `App.contextChange`），页面侧无派发路径；`EngineeringProvider` 位于 `App` 之上，无法自上而下获得派发器。该入口已由 S01 定为跨阶段公共契约并实现：`app/ScopeActionProvider.tsx` 与 `useScopeAction()`（来源 S01 + D-19），范围三元组写回 URL 由 S01 D-18 统一负责。S02 只消费该 hook，不新增 Provider、不新增动作类型与状态，也不在页面内改写或解析 URL 范围参数。
- 未运行的实验：本阶段未运行任何构建、测试、OpenSpec 校验或浏览器验收；因此别名分支的实际解析结果、单测断言的具体形态与浏览器可达性均未实证。执行阶段必须按 implementation-plan 的验证矩阵逐项运行并如实记录。

## 结论与承接

已足够作出的选择：工作台三段取数边界、工程准备分组结构、单元字段与维护路径、工序只读承载、`/scope` 路由与永久别名、页面级上下文动作入口。无阻塞项。剩余验证由本变更的 implementation-plan 与 tasks 承接：类型、lint、格式、单测与规格结构由实现阶段在本工作区运行；浏览器实机验收需要真实 PostgreSQL、正式构建与 HTTPS 会话，宿主不可用时相关任务保持未完成并由 S08 承接。
