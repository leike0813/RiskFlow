# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph facts["既有事实源（不新增）"]
        WC["readWarningTaskCatalog：任务目录条目（taskRef/status/riskInput/warningCount）"]
        WW["readWarningCatalog：预警目录条目（riskLevelOrdinal/triggerType/taskRef）"]
        AR["readAssessmentRecordCatalog：评估记录目录（matrixPlot.riskLevelId/Ordinal）"]
        TR["readWarningTask / readWarningTaskRelations / locateWarningResponseRecord"]
        TD["readReviewTodo：四来源待办（逐来源独立分页与失败）"]
    end
    subgraph shared["处置域共享模块（改造）"]
        RS["responseShared.tsx：风险主线键与分组契约"]
    end
    subgraph newc["处置域页面（新增／改造）"]
        RTP["ResponseTasksPage：按风险主线分组的目录"]
        RMS["ResponseRiskMainlineSection（新增）：同风险任务 + 已登记预警 + 最新风险等级"]
        WTP["WarningTaskPage：措施状态与最新风险等级分列"]
    end
    subgraph dock["停靠待办（改造）"]
        TP["TodoPanel：四来源并列 + 风险主线标识 + 规范承载链接"]
    end
    WC --> RS
    RS --> RTP
    RS --> RMS
    WW --> RMS
    AR --> RMS
    TR --> RMS
    TR --> WTP
    RMS --> WTP
    TD --> TP
    RS --> TP
```

处置域一次读取的调用与副作用顺序（只读，无写命令）：

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as 处置任务页
    participant S as responseShared 分组契约
    participant M as 风险主线面板
    participant API as 处置与评估读面
    U->>P: 打开处置任务目录
    P->>API: readWarningTaskCatalog（工程 + 状态筛选 + 游标）
    API-->>P: 当前页任务条目
    P->>S: 按任务自带 riskInput 分组当前页条目
    S-->>P: 风险主线列表（每条任务保留自身引用与状态）
    U->>P: 选中一条风险主线
    P->>M: 传入该主线的 riskInput 与 taskRef
    M->>API: readWarningCatalog(riskInput) / readAssessmentRecordCatalog(riskInput)
    API-->>M: 已登记预警 / 该风险输入最新评估记录
    M-->>P: 已登记预警清单 + 最新风险等级（各自独立失败）
    Note over M,P: 迟到响应由 createRequestRevisionGuard 丢弃；本链路不产生写命令
```

## 方案与接口

复用既有读面与命令，只做呈现层改造：

- 风险主线键来自处置任务条目自带的 `riskInput`（`kind` + `entityId` + `versionId`）。服务端的任务目录按 `risk_input_kind` + `risk_input_entity_id` + `risk_input_version_id` 三者相等支持 `riskInput` 精确筛选，且排序为 `occurred_at DESC`，因此同一风险输入下的任务与预警都能用既有读面精确取回。
- 分组只发生在客户端、只作用于当前有界页：把当前页的任务条目按其 `riskInput` 精确引用分组，输出「风险主线 → 该主线下的任务条目」。每个任务条目仍是原有目录条目，保留自己的 `taskRef`、精确版本、登记状态、空间范围与关联预警计数。
- 风险主线面板（计划新增 `apps/web/src/pages/ResponseRiskMainlineSection.tsx`）承担三段读取：同风险输入的处置任务（`readWarningTaskCatalog({ riskInput })`）、同风险输入的已登记预警（`readWarningCatalog({ riskInput })`）、该风险输入最新已登记评估记录的等级（`readAssessmentRecordCatalog({ riskInput })`）。三段各自独立呈现、独立失败，任一段失败不抹掉其余已取得的正文。
- 最新风险等级取评估记录条目自带的 `matrixPlot.riskLevelId` 与 `matrixPlot.riskLevelOrdinal`。评估记录目录按 `occurred_at DESC` 排序且筛选在同一条查询内生效，故返回页首条即该风险输入最新一条已登记评估记录；页面直接复用既有 `RiskBadge` 呈现该等级，不自行计算等级。
- 措施状态沿用任务自身的 `status`（`open`／`closed`），标签沿用既有语义（持续归集／已停止归集），与最新风险等级并列为两个独立字段。
- 待办侧不新增读面：`TodoPanel` 继续逐来源调用 `readReviewTodo`，每个来源保留自己的「本页 N 条」、游标与失败状态；本变更只调整呈现——按两个语义组并列来源块、条目补上风险主线标识、处置类来源的详情链接改用 `buildResponseWorkspacePath` 构造的规范承载地址。
- 处置类的两个待办来源都能从既有条目直接得到规范地址所需的三键：预警来源条目带 `item.taskRef` 与 `item.warningRecordRef`，建议来源条目带 `taskRef` 与 `recommendationRef`，均为带版本的精确引用，因此链接构造不需要额外读取。
- 五个 `Response*Section.tsx` 正文组件与 `WarningRecordSection` 不改动，只复用。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 文件所有权：本变更拥有 `apps/web/src/pages/responseShared.tsx`、`ResponseTasksPage.tsx`、`WarningTaskPage.tsx`、`shell/dock/TodoPanel.tsx`、计划新增的 `apps/web/src/pages/ResponseRiskMainlineSection.tsx` 及处置域相关测试；不修改 `WarningCenterPage.tsx`、`WarningDetailPage.tsx`、`ResponseRecordEntryPage.tsx`、五个 `Response*Section.tsx`、`apps/api`、`apps/worker`、`packages/*`、`pages/RiskOverviewPage.tsx`（S02 拥有）、`pages/assessment*`（S04 拥有）、`shell/AppShell.tsx` 与 `shell/navigation.ts`（S01 拥有） | 处置域页面与共享模块是本变更的实际改动面；预警中心、预警详情、登记页与正文组件只读复用 | 本变更 |
| D-02 | 风险主线键 = 处置任务条目自带的精确 `riskInput` 引用（kind + entityId + versionId）；分组只作用于当前有界页，不跨页取数、不新增服务端读面 | 服务端已支持按 `riskInput` 三元组精确筛选任务与预警，评估记录目录同样支持按该三元组精确筛选；备选是新增服务端「按风险聚合处置」读面，属后端单列范围 | 处置任务目录、风险主线面板 |
| D-03 | 聚合只做呈现分组：同一风险主线下的每个任务各自保留精确引用、登记状态与授权；不生成新任务实体，不把不同来源或不同任务的计数相加，每项计数沿用服务端口径并标明页内口径 | 客户端聚合必须留在「当前页」边界内，否则会突破既有有界分页与来源独立契约；备选是把多个任务合并成一条处置主线，会丢失任务版本与状态 | 处置任务目录、风险主线面板 |
| D-04 | 最新风险等级 = 该风险输入最新一条已登记评估记录的冻结矩阵落点（`matrixPlot.riskLevelId` / `matrixPlot.riskLevelOrdinal`），读自 `readAssessmentRecordCatalog({ riskInput })`；评估记录目录按 `occurred_at DESC` 排序，故返回页首条即最新记录。等级读取不可用、无权或该风险输入尚无已登记评估记录时，该字段单独呈现不可用或暂无已登记评估结论，不显示伪造等级、不按当前矩阵解释历史记录、不以占位标签代替真实状态 | 任务目录条目本身不带风险等级（`WarningTaskCatalogItemView` 无等级字段），而评估记录目录已带冻结矩阵落点；备选是用预警等级代替，会把触发时点的等级当作当前等级，违反 RA-S3～RA-S6 的冻结解释要求 | 风险主线面板、任务工作区 |
| D-05 | 措施状态与最新风险等级分列为两个独立字段，各有自己的标签与来源；措施状态只表达该任务是否继续归集预警，仍不表达风险解除或八环完成；两者不合成单一状态徽标 | 现行界面把任务状态与风险信息分散在不同页面，容易被读成同一结论；备选是合成一个综合状态，会让风险等级随任务状态一起被误读 | 处置任务目录、任务工作区 |
| D-06 | 只使用既有读面与命令：`readWarningTaskCatalog`、`readWarningCatalog`、`readWarningResponseOverview`、`readWarningTask`、`readWarningTaskRelations`、`locateWarningResponseRecord`、`readAssessmentRecordCatalog`、`readReviewTodo`；不新增服务端读面与写命令，不改 `apps/api`、`apps/worker`、`packages/*` | 方案提交与管理员决定、变更申请、本轮措施完成登记属 B5，防自批属 B6，均在本轮范围外；界面不得承诺防自批，也不得把一次性采纳／拒绝包装成方案审批 | 全部处置域页面 |
| D-07 | 任务版本与子记录版本各自独立：任务版本取 `version` 参数，子记录三键 `recordKind` / `recordId` / `recordVersion` 必须成套且与页签一致；不得以子记录版本充当任务版本，不得跨风险主线复用子记录引用 | 既有 `responseRecordSelection` 已把该约束固化为可定位性判定；备选是合并成一个版本号，会让旧地址与精确深链失去可重建性 | 任务工作区、风险主线面板 |
| D-08 | 待办四来源在同一待办视图按「待你复核／待你执行」两个语义组并列呈现；每个来源仍独立授权、独立计数、独立分页与独立失败，不给出跨来源合计人数或统一风险事件数 | 既有服务端口径是逐来源独立聚合（`readReviewTodo` 按 `source` 返回单键），跨来源合计会突破 SD-R4 的「不相加」约束 | 停靠待办、总览待办 |
| D-09 | 待办条目补风险主线标识（安全摘要与处置任务引用）；处置类来源（warnings、recommendations）的详情链接改用 `buildResponseWorkspacePath` 构造的规范承载地址 `/warnings/tasks/:taskId?version=&tab=&recordKind=&recordId=&recordVersion=`，保留精确版本；来源给出的 `risk.levelId` 只按原配置身份展示，不补等级序、不跨来源比较严重度 | 旧地址虽永久可解析，但直接指向规范承载才能让「按风险看处置」可达；等级标识的 `comparability` 恒为 `unavailable`，补等级序会臆造跨矩阵严重度 | 停靠待办、总览待办 |
| D-10 | 权限与上下文变化的收口：评估读权缺失、等级读取失败、来源失败、撤权与上下文修订变化各自独立呈现；失败来源不冒充空或零结果；处置域页面只读 `WebContextV1` 并按 `createRequestRevisionGuard` 丢弃迟到响应，不新增工程、评估单元与本次工序选择器 | 沿用 S01「上下文写入规则」与既有七态约定；处置域必须保持「无本域以外权限仍可读取独立获准的处置事实」 | 处置域页面、停靠待办 |
| D-11 | 处置域路径、单页主标题与「预警／处置任务」二级入口不变：`/warnings`、`/warnings/:warningId`、`/warnings/tasks`、`/warnings/tasks/:taskId` 与既有别名解析全部保留；不新增路径、不改路由与别名表 | 处置域地址是已归档规格的公开承诺；S01 的路由与别名契约表（D-05）规定后续阶段只引用不重定义 | 处置域页面 |
| D-12 | 升级条件：需要新增服务端读面或写命令；需要改变处置方案提交与管理员决定语义；需要新增按人员身份排除自批；需要改动任务与子记录的双版本或授权规则；需要改动统一确认原语或审计语义；需要新增或修改路径与别名；浏览器验收宿主不可用且影响结论 | 超出已批准范围，必须回到讨论而不是自行补设计 | 本变更 |

## 跨阶段公共契约

本变更只引用 S01（`simplify-01-shell-scope-and-view-modes`）design 的 D-01～D-17，不重新定义：

- 范围条与上下文写入规则（引用 S01 D-06、D-07 与「上下文写入规则」）：工程、评估单元与本次工序的界面写入入口唯一属于范围条；处置域页面只读 `WebContextV1`，本变更不新增这三项选择器。
- 路由与别名契约（引用 S01 D-05）：本变更不新增路径、不改 `WEB_LEGACY_PATH_ALIASES_V1` 与别名匹配器。
- 模式语义与密度令牌（引用 S01 D-08、D-09）：简洁模式只按信息分层隐藏内部编号与版本台账，处置域不得因模式切换隐藏风险等级、任务状态或八环事实。
- 共享组件契约（引用 S01 D-14）：本变更新增 `ResponseRiskMainlineSection` 属处置域自有组件，不占用 S01 为 S03／S04／S06／S07 固定 props 的共享组件表；不重命名或删除既有共享组件字段。
- 区域种类（引用 S01 D-15）：本变更不使用 `comparison` 与 `inspector` 两种区域种类，避免与 S04、S07 的契约重叠。
- 文件所有权与升级条件（引用 S01 D-16、D-17）：处置域页面与共享模块归本变更，壳层、导航、路由与总览页归 S01／S02。

本变更自身定死、供后续阶段引用的契约：

- 风险主线键：`kind` + `entityId` + `versionId` 的精确风险输入引用（`responseShared.tsx` 的 `responseRiskMainlineKey`）。
- 风险主线分组契约：`groupResponseTasksByRisk(items)` 只按当前页条目的风险输入分组，输出顺序按服务端返回顺序稳定，不重排、不合并、不跨页。
- 风险主线面板契约：`ResponseRiskMainlineSection` 的 props 为 `riskInput`、`taskRef`、`spaceName`；数据来源固定为既有处置与评估读面；禁止客户端重算等级、禁止把任务版本当子记录版本、禁止跨来源合并计数。

## 文件变化

新增：

- `apps/web/src/pages/ResponseRiskMainlineSection.tsx`：风险主线面板，承载同风险任务、已登记预警与最新风险等级的三段独立读取与呈现。
- `apps/web/test/response-risk-mainline.test.ts`：风险主线分组与分列的单元断言。

修改：

- `apps/web/src/pages/responseShared.tsx`：新增风险主线键、分组函数与相关标签常量；既有关系、八环、记录种类与地址语义不改。
- `apps/web/src/pages/ResponseTasksPage.tsx`：目录由任务列表改为按风险主线分组的呈现，并挂载风险主线面板；主标题与二级入口不变。
- `apps/web/src/pages/WarningTaskPage.tsx`：任务概览卡新增「最新风险等级」独立字段，与措施状态分列；挂载风险主线面板；八环导航、子记录三键与关闭确认流程不变。
- `apps/web/src/shell/dock/TodoPanel.tsx`：条目补风险主线标识，处置类来源的详情链接改用规范承载地址；四来源的分页、计数、失败与 `data-todo-*` 属性不变。
- `apps/web/test/browser/assessment-warning-response.spec.ts`：按新的处置域呈现修订断言（主标题、二级入口、风险主线分组与分列字段）。
- `apps/web/test/browser/search-dock.spec.ts`：按新的待办呈现修订断言（风险主线标识与规范承载链接）。

不修改（只读复用）：`apps/web/src/pages/WarningCenterPage.tsx`、`apps/web/src/pages/WarningDetailPage.tsx`、`apps/web/src/pages/ResponseRecordEntryPage.tsx`、五个 `apps/web/src/pages/Response*Section.tsx`、`apps/web/src/api/operations.ts`、`apps/web/src/api/searchDock.ts`、`apps/web/src/pages/RiskOverviewPage.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/api`、`apps/worker`、`packages/*`。

已发现的文档漂移：`openspec/specs/web/assessment-warning-and-response-ui/spec.md` 的「预警与任务必须区分确认和闭环」未规定任务列表与任务详情必须呈现风险等级，也未规定状态与等级不得合并；本次以 MODIFIED 增量补齐，未静默忽略。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元测试：`pnpm test apps/web/test/response-risk-mainline.test.ts`；回归 `pnpm test apps/web/test`。
- 规格结构：`pnpm openspec:validate`。
- 浏览器规格：`pnpm test:browser`（重点 `assessment-warning-response.spec.ts` 与 `search-dock.spec.ts`）需要真实 PostgreSQL、正式构建与 HTTPS 会话；本变更只修订断言，实机运行由执行阶段与 S08 承接，宿主不可用时保持未完成并如实记录。
- 风险一：客户端按风险输入分组可能与「按来源独立分页」的口径冲突。缓解：分组只作用于当前页条目，页内计数沿用服务端口径并标明页内口径（design D-03）。
- 风险二：最新风险等级依赖评估读权，只读处置权限的用户看不到该字段。缓解：等级字段独立失败，措施状态与八环事实仍可用（design D-04、D-10），不显示占位等级。
- 风险三：待办条目改指规范承载地址可能影响既有旧地址断言。缓解：旧地址永久解析不变，改指的是链接目标而非契约；浏览器规格按新地址修订。
- 风险四：处置域新增面板引入额外读取，可能放大首屏请求量。缓解：面板只在选中风险主线后挂载读取，目录页不发起按风险的额外查询。

## 待办边界

- 处置方案（措施、频次、完成条件）提交与管理员决定、变更申请与「决定前原方案继续有效」、本轮措施完成登记由后端单列 change（B5）承接；本变更不渲染相关入口、不造假状态、不留占位。
- 按人员身份排除自批由 B6 承接；本变更不新增审批动作，界面不承诺防自批。
- 服务端「按风险的处置聚合读面」不在本变更范围；本变更只用既有读面的 `riskInput` 精确筛选加客户端当前页分组。
- 若 S04 的共享组件契约在实现前闭合且语义匹配，风险主线面板可改用该组件；这是可选优化，不是完成判据，改动不得改变本 design 定死的公共语义。
- 实机缩放、键盘可达与三类窗口验收由执行阶段与 S08 承接，本变更只保留可达性要求。
