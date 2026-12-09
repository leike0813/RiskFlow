# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph s01["来源 S01（已实现并归档，公共契约由 S01 定死）"]
        NAV["shell/navigation.ts<br/>WEB_NAV_ENTRIES_V1（来源 S01 + D-01/D-02）"]
        RIB["shell/ScopeRibbon.tsx<br/>（来源 S01 + D-06）"]
        ALIAS["app/routes.ts 别名机制<br/>applyWebPathAliasV1（来源 S01 + D-05）"]
        ACT["app/ScopeActionProvider.tsx<br/>useScopeAction（来源 S01 + D-19）"]
    end
    subgraph s02["本变更 S02"]
        WKB["pages/RiskOverviewPage.tsx<br/>工作台首屏三段"]
        PREP["pages/ProjectOverviewPage.tsx<br/>+ pages/project/projectNavigation.ts<br/>工程准备分组"]
        UNITS["pages/scope/ScopeUnitsPage.tsx<br/>评估单元与工序"]
        RT["app/routes.ts<br/>/projects/spatial-scopes → /scope"]
        BR["app/business-routes.ts<br/>scope.root /projects/context"]
    end
    subgraph facts["既有事实源（不新增服务端能力）"]
        CTX["WebContextV1 + reduceWebContext"]
        DASH["readRiskDashboard<br/>projection.dashboard-read"]
        WS["listEngineeringWorkspaceSpatialRevisions<br/>engineering-workspace 读取"]
        CMD["prepare/sendEngineeringWorkspaceRevision<br/>engineering-workspace/commands"]
        KM["readCurrentReleaseSet + readKnowledgeRelease<br/>knowledge-modeling 读取"]
    end
    NAV -->|scope 条目 available 置真| PREP
    NAV -->|scope 条目 routeId scope.root| UNITS
    RT -->|永久别名| UNITS
    BR --> UNITS
    BR --> PREP
    WKB --> CTX
    WKB --> DASH
    PREP --> WS
    UNITS --> WS
    UNITS --> CMD
    UNITS --> KM
    UNITS -->|设为当前范围| ACT
    ACT --> CTX
    CTX -->|revision 递增| WKB
    RIB --> CTX
    ALIAS --> RT
```

页面级上下文动作与工作台读面的顺序：

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as /scope 单元页
    participant A as ScopeActionProvider
    participant C as reduceWebContext
    participant W as 工作台 /overview
    participant S as 既有读面
    U->>P: 对某单元执行"设为当前范围"
    P->>A: useScopeAction() 派发 spatial-scope-selected
    A->>C: reduceWebContext(current, action)
    C-->>A: 新 WebContextV1（revision+1，pathname 不变）
    A-->>P: 页面以新上下文重渲染，旧范围内容清除
    U->>W: 打开工作台
    W->>S: readRiskDashboard(projectId, { spatialScopeRef })
    S-->>W: 六来源摘要 + 有界时间线
    W-->>U: 当前范围状态 / 待我处理 / 最近结论（三段）
    Note over W,S: 迟到响应由既有代次判定丢弃；缺项与失败按七态呈现
```

## 方案与接口

复用既有能力，不新增服务端契约、领域 Schema、状态容器、框架或组件库。

- 工作台：沿 `readRiskDashboard` 的六来源摘要与有界时间线。首屏三段分别取自：当前范围状态＝`WebContextV1`（工程、评估单元、本次工序）＋各来源的 `scope` 与 `asOf`；待我处理＝既有待办来源（待复核、未确认预警、开放处置任务）与 `/overview?tab=todo` 深链；最近结论＝总览时间线中 `assessments` 与 `warnings` 来源的最新已登记事件及其精确主体引用，叠加评估的冻结矩阵等级分组。不新增读面、不重算 P/C、不混用矩阵版本。
- 工程准备：把 `PROJECT_NAVIGATION_ITEMS_V1` 的六条入口改为三组结构，渲染层新增分组组件；条目地址、资格判定与写入语义不变。
- 单元与工序：新增 `/scope` 承载。单元区读取既有空间区段业务修订（名称、场地、里程、三维适用性、状态与精确版本），维护沿既有 `prepareEngineeringWorkspaceRevision`／`sendEngineeringWorkspaceRevision` 与统一确认原语；单元行按精确 `scope`／`scopeVersion` 参数进入修订表单，不新增页内选择器。工序区复用 `readCurrentReleaseSet`＋`readKnowledgeRelease`＋`ProcessModelContent` 只读呈现，不新增工序写命令。
- 上下文写入：页面级范围写入消费 S01 提供的 `useScopeAction()`（来源 S01 + D-19），只派发既有 `WebContextActionV1`，不新增动作类型、不新建状态容器、不在页面内新增范围选择器；范围三元组写回 URL 由 S01 D-18 负责。
- 路由与别名：注册 `scope.root`（`/scope`）与 `projects.context`（`/projects/context`）；把 `/projects/spatial-scopes` 从路由种子改为永久别名，按既有"已知模板 + 目标命中校验"分支解析到 `/scope`，保留工程与查询串。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 规范承载登记为 `scope.root` → `/scope`；工程上下文页的规范地址改为 `projects.context` → `/projects/context`；旧 `/projects/spatial-scopes` 登记为永久别名 → `/scope` | S01 公共契约表已把 `scope` 条目的 routeId/path 定死，并要求 S02 注册时同步登记该永久别名；旧地址一旦成为别名即解析到 `/scope`，工程上下文页必须另有规范地址才能保持工程业务上下文维护可达（引用 S01 + D-05、D-02） | `app/business-routes.ts`、`app/routes.ts`、工程准备分组入口、浏览器断言 |
| D-02 | S01 导航条目表中 `scope` 条目的 `available` 由 false 置为 true，其余条目与分组规则不动 | S01 D-02 明确把该置真留给 S02；置真前不渲染入口，置真后渲染并注册路径，符合"未交付承载不渲染入口" | `shell/navigation.ts`（来源 S01 + D-01/D-02）、导航计数断言 |
| D-03 | 页面级范围写入消费 S01 提供的 `app/ScopeActionProvider.tsx`（`ScopeActionProvider`、`useScopeAction`；来源 S01 + D-19），本变更不重复实现、不改 `app/App.tsx` | S01 已把该入口定为跨阶段公共契约并实现；重复实现会出现第二套派发通道。备选是扩展 `EngineeringContextValue`，会把派发器塞进只读工程上下文 | 单元页、`pages/scope/*` |
| D-04 | "设为当前范围"经 S01 提供的 `useScopeAction()`（来源 S01 + D-19）只派发既有 `spatial-scope-selected`，由既有归约原子替换并递增修订号，当前 pathname 不变；范围三元组写回 URL 由 S01 D-18 统一负责，本变更不实现也不复制该机制 | 页面级入口与 URL 写回都已由 S01 定为跨阶段公共契约，S02 只消费；自行实现会产生第二套派发通道与第二套 URL 写回 | 单元页、上下文测试 |
| D-05 | 单元字段固定为名称、场地、里程、三维适用性（另附状态与精确版本），来源为既有空间区段业务修订；缺项如实缺席 | 既有 Schema 已固定这些字段，不引入第二套单元模型；技术标识只作可复制辅助信息 | `pages/scope/*`、工程上下文页的空间区段部分 |
| D-06 | 工序模型只读承载复用 `readCurrentReleaseSet`＋`readKnowledgeRelease`＋`ProcessModelContent`；不提供工序创建、修订、删除或发布入口 | 工序实体与维护权限属后端缺口 B1；界面先给只读事实，不渲染未交付入口 | `pages/scope/*`、识别域工序模型页 |
| D-07 | 工作台首屏三段顺序固定为当前范围状态 → 待我处理 → 最近结论；简洁模式按此顺序，完整模式保留既有分区顺序并同含三段 | S01 D-04/D-08 的模式语义规定模式只改信息分层与顺序，不改数据来源；本变更只重排首屏 | `pages/RiskOverviewPage.tsx` |
| D-08 | "最近结论"只取总览时间线中已登记的评估与预警事件及其精确主体引用，评估侧附冻结矩阵等级分组；无结论为空态 | 时间线是既有有界读面且已带精确主体引用；等级分组按冻结矩阵版本给出，不得跨矩阵合并 | `pages/RiskOverviewPage.tsx` |
| D-09 | 工程准备分组固定为资料与监测组（资料、监测、接入任务）、工程准备组（工程规则、工程上下文）、组织与开通组（成员、开通）；组内条目沿既有地址 | 只重排信息层级，不改条目集合、地址与资格语义；后续阶段引用本表 | `pages/project/projectNavigation.ts`、`.css` 与六个消费页面 |
| D-10 | 文件所有权：S02 拥有 `pages/RiskOverviewPage.tsx`、`pages/ProjectOverviewPage.tsx`、`pages/project/projectNavigation.ts`、`pages/project/ProjectContextPage.tsx`、`pages/scope/*`、`app/business-routes.ts`、`app/routes.ts`；`shell/navigation.ts` 只按 D-02 置真一个字段，其余不动 | 各阶段共享壳层与路由文件，串行实施避免冲突 | 本变更 |
| D-11 | 三段与单元区各自独立呈现七态；无权不披露对象名称、数量与存在性；缺项、失败与未交付能力不渲染占位、示例值或未交付标签 | 沿既有七态与统一确认语义；不造假状态是本阶段硬约束 | 全部受影响页面与测试 |
| D-12 | 升级条件：需要改变既有权限呈现、确认原语、别名语义或上下文结构；需要新增读面或写命令；需要新增依赖；需要改动 S01 已归属的壳层、设计系统与搜索停靠 Requirement；浏览器验收宿主不可用且影响结论 | 超出已批准范围，必须回到讨论而不是自行补设计 | 本变更 |

## 跨阶段公共契约

本变更定死、后续 change 只引用不重定义：

- 路由与别名：`/scope`（`scope.root`）为单元与工序的规范承载；`/projects/context`（`projects.context`）为工程上下文承载；`/projects/spatial-scopes` → `/scope` 为永久别名，保留工程与查询串。
- 评估单元：字段固定为名称、场地、里程、三维适用性（附状态与精确版本）；"设为当前范围"是唯一的范围写入动作入口（除壳层范围条外），语义为既有上下文原子替换。
- 工序模型：单元与工序承载中的工序区只读呈现所选精确发布版本，不提供工序维护入口。
- 工程准备分组：资料与监测组、工程准备组、组织与开通组，组内条目与地址固定。
- 工作台首屏：三段顺序与取数边界（当前范围状态、待我处理、最近结论），最近结论只引用已登记结论及其冻结版本。

本变更不重定义 S01 的公共契约：范围条组件契约与上下文写入规则（S01 + D-06）、导航条目表与资格三态（S01 + D-01/D-03/D-04）、路由与别名契约表（S01 + D-05）、模式语义与密度令牌（S01 + D-08/D-09）、共享组件 props（S01 + D-14）、`PageFrame` 区域种类（S01 + D-15）。

## 文件变化

新增：

- 不新增 `apps/web/src/app/ScopeActionProvider.tsx`：该文件由 S01 实现（来源 S01 + D-19），本变更只消费 `useScopeAction()`。
- `apps/web/src/pages/scope/ScopeUnitsPage.tsx`：单元与工序承载（单元区＋工序只读区）。
- `apps/web/src/pages/scope/SpatialScopeUnits.tsx`：评估单元列表与维护表单（自工程上下文页迁入的既有逻辑）。
- `apps/web/src/pages/scope/ScopeUnitsPage.css`：单元与工序承载样式。
- `apps/web/src/pages/project/ProjectNavigationGroups.tsx`：工程准备二级入口分组渲染。

修改：

- `apps/web/src/app/business-routes.ts`：移除 `projects.spatial-scopes` 种子，新增 `projects.context` 与 `scope.root` 种子。
- `apps/web/src/app/routes.ts`：新增 `/projects/spatial-scopes` → `/scope` 永久别名分支（已知模板＋目标命中校验，保留 search）。
- 不修改 `apps/web/src/app/App.tsx`：Provider 包裹由 S01 完成。
- `apps/web/src/pages/RiskOverviewPage.tsx`：首屏三段（当前范围状态、待我处理、最近结论）与简洁顺序。
- `apps/web/src/pages/ProjectOverviewPage.tsx`：工程准备页使用分组二级入口。
- `apps/web/src/pages/project/projectNavigation.ts`：分组结构与"工程上下文"条目地址更新。
- `apps/web/src/pages/project/ProjectContextPage.tsx`：空间区段维护迁出后仅保留工程业务上下文维护。
- `apps/web/src/shell/navigation.ts`：`scope` 条目 `available` 置真（仅此一处）。
- `apps/web/src/pages/MonitoringDetailPage.tsx`、`MonitoringImport.tsx`、`ProjectMembersPage.tsx`、`ProjectOpeningPage.tsx`：二级入口渲染改用分组组件。
- 测试：`apps/web/test/business-routes.test.ts`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx`、新增 `apps/web/test/scope-units.test.tsx`；浏览器断言更新 `apps/web/test/browser/read-only.spec.ts`、`apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/identification-review.spec.ts`。

不修改：`apps/api`、`apps/worker`、`packages/*`、既有领域 Schema 与数据库；S01 已归属的 `platform/web-shell-interaction-primitives`、`web/design-system`、`web/search-and-dock` 主规格。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：`pnpm test apps/web/test/business-routes.test.ts`、`pnpm test apps/web/test/routing-context-actions.test.ts`、`pnpm test apps/web/test/ssr-shells.test.tsx`、`pnpm test apps/web/test/scope-units.test.tsx`。
- 规格结构：`pnpm openspec:validate`。
- 浏览器验收：`pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本变更只修订断言，实机运行由 S08 承接，宿主不可用时保持未完成。
- 风险一：旧地址落点变化。`/projects/spatial-scopes` 由工程上下文页改为 `/scope`，依赖旧书签的用户会落到单元与工序页；缓解：永久别名保证可达且保留工程与查询串，工程上下文另设规范地址并在工程准备分组中直接可达。旧深链若带 `scope`／`scopeVersion` 参数，别名原样保留，目标页按既有成套参数校验处理。
- 风险二：工程上下文页拆分带来的回归。缓解：空间区段维护整体迁入新模块而非重写，既有确认原语、预期版本与幂等调用不改；工程业务上下文维护留在原页原位。
- 风险三：导航条目计数断言失效。缓解：断言改为按条目表的可用与模式过滤结果计算，不写死数字，与 S01 的同一约定一致。
- 风险四：范围写入 URL 后的刷新与深链行为变化。缓解：范围三元组写回 URL 由 S01 D-18 统一实现并验证，S02 只消费 `useScopeAction()`（来源 S01 + D-19），不在页面内另写参数或另加解析分支。
- 风险五：工作台"最近结论"可能被误读为最新评估结论。缓解：只呈现已登记事件的精确引用与登记时间，不重算 P/C、不跨来源推断先后。

## 待办边界

- 范围（评估单元、本次工序）的 URL 持久化由 S01 D-18 交付，本变更不实现；其实机验证随 S08 承接。
- 关联画布、组合依据配置、识别条件就绪检查、助手提取候选依赖 B1／B2 缺口，不在本阶段渲染入口。
- 工序维护依赖 B1 的工序实体与权限模型，界面保持只读。
- 浏览器实机验收（真实 PostgreSQL、正式构建、HTTPS 会话、三种桌面尺寸与原生缩放）由 S08 承接。
