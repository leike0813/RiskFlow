# 调查依据

## 当前事实与复用选择

### 处置域页面与共享模块

- 处置域单一主标题与两个二级入口由 `apps/web/src/pages/responseShared.tsx` 定义：`responseTabs`（L20，预警／处置任务）、`RESPONSE_ROUTE_TITLES`（L28）、`RESPONSE_TITLE`（L36）；七类关系 `RESPONSE_RELATION_KINDS`（L39）与八环事实 `RESPONSE_EIGHT_RING_STEPS`（L66）是处置域唯一映射源；`RESPONSE_RECORD_KINDS`（L78）与 `RESPONSE_RELATION_RECORD_KINDS`（L91）把关系绑定到子记录 kind，`relationOfRecordKind`（L108）做反向映射。
- 规范地址语义：`parseResponseWorkspaceSelection`（L171）读出任务版本、页签与子记录三键；`responseRecordSelection`（L186）要求三键成套且种类与页签一致，缺项、重复、空值或矛盾一律不可定位；`buildResponseWorkspacePath`（L222）构造 `/warnings/tasks/:taskId?version=&tab=&recordKind=&recordId=&recordVersion=`；`responseRecordRef`（L250）把三键转为精确引用。
- 页面现状：`apps/web/src/pages/WarningCenterPage.tsx` 的 `WarningCenterPage`（L31）按触发类型读预警目录，列有预警事项、预警等级、触发类型、确认状态、登记时间与关联任务；`apps/web/src/pages/ResponseTasksPage.tsx` 的 `ResponseTasksPage`（L33）按状态读处置任务目录，列为处置任务、状态、风险输入、空间范围、关联预警、登记时间；`apps/web/src/pages/WarningTaskPage.tsx` 的 `WarningTaskPage`（L73）是八环工作区，任务概览卡有任务状态、风险主体、开立时间与关闭事实，八环导航用 `RESPONSE_EIGHT_RING_STEPS`（L58 的 `ResponseEightRingStep`、`relationOfStep` L60、`stepLabel` L63），七类关系由 `readWarningTaskRelations` 单类有界读取，选定子记录经 `locateWarningResponseRecord` 定位后由 `ResponseRecordBody`（L604）按关系类别渲染。
- 五个正文组件 `ResponseRecommendationSection.tsx`（L54）、`ResponseForecastSection.tsx`（L32）、`ResponseExecutionSection.tsx`（L55）、`ResponseFeedbackSection.tsx`（L45）、`ResponseCalibrationSection.tsx`（L160）已经按关系类别各自读取与写入，本变更不需要改动它们，只复用。
- 读面与命令（`apps/web/src/api/operations.ts`）：`readWarningCatalog`（L3818，条目含 `riskLevelOrdinal`、`warningRecordRef`、`taskRef`）、`readWarningTaskCatalog`（L3863，条目含 `taskRef`、`status`、`riskInput`、`spatialScopeRef`、`warningCount`，不含风险等级）、`readWarningResponseOverview`（L3910）、`readWarningRecord`（L3982）、`readWarningTask`（L4067）、`readWarningTaskRelations`（L4115）、`locateWarningResponseRecord`（L4161）、`readAssessmentRecordCatalog`（L3325）、`prepareRecommendationDecision`（L5013）与 `sendRecommendationDecision`（L5040）的一次性采纳／拒绝。
- 评估记录目录条目 `AssessmentRecordCatalogItemView`（L2940）带 `matrixPlot`（`RiskMatrixPlotView` L2896：`riskMatrixRef`、`riskLevelId`、`riskLevelOrdinal`）与 `occurredAt`；`WarningCatalogItemView`（L3749）带 `riskLevelOrdinal`；`WarningTaskCatalogItemView`（L3780）不带等级。

### 服务端筛选与排序（已核实）

- `packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts` 的 `#readWarningCatalog`（L3441）支持 `riskInput` 精确筛选（`risk_input_kind` + `risk_input_entity_id` + `risk_input_version_id` 三者同时相等），排序为 `occurred_at DESC, warning_record_id ASC, version_id ASC`；`#readTaskCatalog`（L3597）同样支持 `riskInput` 精确筛选（经任务—预警关联表的 EXISTS 子查询），排序为 `v.occurred_at DESC, t.task_id ASC, t.current_version_id ASC`。任务的风险输入版本只登记在关联预警上，按最新纳入的预警取当前版本，不从聚合键反推。
- `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#recordPage`（L5618）支持 `riskInput` 精确筛选（`risk_input_kind` + 风险记录／外部事件标识 + `risk_input_version_id`），排序为 `r.occurred_at DESC, r.record_id ASC`；因此按某个风险输入过滤时，返回页首条即为该风险输入最新一条已登记评估记录。
- 结论：风险主线键、任务目录按风险输入筛选、同风险预警清单与最新评估等级，全部可用既有读面取得，不需要新增服务端能力。

### 待办读面与契约

- `apps/web/src/shell/dock/TodoPanel.tsx`：`TODO_GROUPS_V1`（L19）定义两个语义组「待你复核／待你执行」与四个来源；`TODO_SOURCE_LABEL_V1`（L24）给出来源标签；`reviewTodoItemPath`（L37）按来源给详情路径；`TodoSourceBlock`（L78）逐来源独立读取、独立分页、独立失败并显示各自「本页 N 条」；`TodoPanel`（L258）按组渲染来源块。停靠区（`apps/web/src/shell/AppShell.tsx` L58 的 `TODO_DOCK_CONTRIBUTION`）与总览待办页（`apps/web/src/pages/RiskOverviewPage.tsx` L712）渲染同一个 `TodoPanel`，两处读面与详情天然一致。
- `packages/contracts/src/ports/index.ts`：`ReviewTodoItemV1Schema`（L7719）是四来源判别联合；预警来源条目 `ReviewTodoWarningItemV1Schema`（L7683）带 `item: WarningCatalogItemView`（含 `taskRef`、`riskEventSummary`、`riskLevelOrdinal`）；建议来源条目 `ReviewTodoRecommendationItemV1Schema`（L7707）带 `recommendationRef` 与 `taskRef`；公共部分 `reviewTodoItemBaseV1`（L7659 附近）给出 `summary`、`availableReason` 与可选 `risk: { levelId, comparability: "unavailable" }`。
- 契约注释明确：现有窄读没有冻结矩阵身份与等级序，`comparability` 恒为 `unavailable`，调用方不得据此推断跨矩阵严重度；因此待办条目只可展示原配置等级标识，不得补等级序，也不得跨来源比较严重度。

### 现状与目标的信息架构差异

```mermaid
flowchart LR
    subgraph now["当前处置域"]
        A1["预警中心 /warnings：按触发类型"]
        A2["处置任务 /warnings/tasks：按任务状态"]
        A3["任务工作区 /warnings/tasks/:taskId：八环"]
        A1 -. 无共同主线 .-> A2
        A2 -. 无共同主线 .-> A3
        A4["风险等级只出现在预警中心"]
    end
    subgraph target["目标处置域"]
        B1["风险主线列表：按精确风险输入分组"]
        B2["风险主线面板：同风险任务 + 已登记预警 + 最新风险等级"]
        B3["任务工作区：措施状态与最新风险等级分列"]
        B1 --> B2 --> B3
    end
    now --> target
```

已核实：当前处置域的两张列表、任务工作区的八环与子记录双版本语义、四来源待办的逐来源独立读取全部真实存在，且与已归档规格一致。未知环节：浏览器验收宿主（真实 PostgreSQL、正式构建与 HTTPS 会话）在本次规划中不可用，留给执行阶段与 S08 实机验收。

## 能力缺口与证据

| 简化设计需要 | 现状 | 证据 | 本变更是否依赖 |
| --- | --- | --- | --- |
| 处置方案（措施、频次、完成条件）提交与管理员决定、变更申请与「决定前原方案继续有效」、本轮措施完成登记 | 只有一次性采纳／拒绝，没有方案实体 | `packages/core/src/response-lifecycle/schema.ts` 的八环模型；`apps/web/src/api/operations.ts` 的 `prepareRecommendationDecision`（L5013）只接受 `decision` 与 `reasonCode` | 否：本变更只呈现既有事实，不新增方案入口 |
| 按人员身份排除自批 | 复核决定不校验决定人 ≠ 发起人 | `packages/core/src/review-audit/service.ts` | 否：本变更不新增审批动作，界面不承诺防自批 |
| 服务端按风险的处置聚合读面 | 无此读面 | 处置域只有按触发类型／状态／空间的目录读面 | 否：本变更用既有 `riskInput` 精确筛选在客户端做呈现分组，边界见 design D-02 |
| 处置任务条目自带风险等级 | 任务目录条目无等级字段 | `WarningTaskCatalogItemView`（`operations.ts` L3780） | 否：最新风险等级改从该风险输入最新已登记评估记录读取 |

上述缺口全部由后续后端单列 change（B5、B6）承接；本变更不依赖它们，也不为它们预留界面入口或占位状态。

## 影响方案的未知项与实验

- 未知项一：任务目录条目的 `riskInput` 精确版本能否稳定作为风险主线键。判断依据是服务端按 `risk_input_kind` + `risk_input_entity_id` + `risk_input_version_id` 三者相等筛选；核对方式为静态阅读 `postgres-warning-lifecycle-adapter.ts` 的两处目录查询与 `postgres-risk-assessment-engine.ts` 的 `#recordPage`，属静态阅读，不需实验。
- 未知项二：按某个风险输入读取评估记录目录时，返回页首条是否就是该风险输入最新一条评估记录。核对方式同上：`#recordPage` 的排序为 `occurred_at DESC`，且筛选在同一条 SQL 内生效；属静态阅读，不需实验。
- 未知项三：处置域新增的呈现是否影响既有浏览器断言（页面主标题「处置任务」、待办 `data-todo-*` 属性）。核对方式为静态阅读 `apps/web/test/browser/assessment-warning-response.spec.ts` 与 `apps/web/test/browser/search-dock.spec.ts`：前者断言 `h1.page-title` 文本，后者断言 `data-todo-source`／`data-todo-state`／`data-todo-page-count`／`data-todo-item`／`data-todo-continue`。结论：页面主标题与二级入口保持不变、`data-todo-*` 属性全部保留，断言按新呈现修订而不删除。
- 未运行任何构建、测试、浏览器验收或 OpenSpec 校验；本工件的全部结论来自静态阅读，证据等级为「代码与规格阅读」。

## 结论与承接

- 方案选择：复用既有处置域读面与命令，只新增一个风险主线分组契约（写入 `responseShared.tsx`）、一个风险主线面板组件（计划新增 `ResponseRiskMainlineSection.tsx`），并改造处置任务目录、任务工作区与停靠待办的呈现；不新增服务端能力、不新增状态容器、不新增依赖。
- 无阻塞项。剩余验证（浏览器断言修订、实机缩放与可达性）由本变更的 tasks 与 S08 实机验收承接。
- 与 S01 的关系：范围条契约、导航分组、模式语义与密度令牌、路由与别名表、共享组件 props、文件所有权与升级条件沿用 S01 design 的 D-01～D-17，本变更只引用不重定义；处置域页面只读 `WebContextV1`，不新增工程、评估单元与本次工序选择器。
