# 范围三元组现状事实（票据 12 的现状盘点）

Type: asset
Status: resolved
Scope: 票据 12「范围三元组在识别、评估、处置的落地」的现状盘点

> 本册是票据 12 的现状盘点资产，随票据 12 结案。

来源：2026-12-10 由只读子代理对 `apps/web` 及相关服务端代码做的现状调查；只登记事实，不作保留或退役判断。证据位置为 `文件:行号`，对应调查当时的代码状态。

---
调查完成。以下是结构化事实清单（均为只读观察，未修改任何文件）。

---

## 1. 范围状态如何存储与传递

| 角色 | 位置 | 导出符号 |
|---|---|---|
| 唯一状态模型 | `apps/web/src/app/state.ts:14-19` | `WebContextV1 {revision, projectId, spatialScopeRef, processNodeId}` |
| 动作集合 | `apps/web/src/app/state.ts:50-55` | `WebContextActionV1`：`project-selected` / `spatial-scope-selected` / `process-node-selected` / `replace` / `clear` |
| 归约器 | `apps/web/src/app/state.ts:112-167` | `reduceWebContext`（别名 `contextReducer`:169） |
| 唯一持有者 | `apps/web/src/app/App.tsx:390-392` | `AppShellBody` 内 `useState<WebContextV1>`；宿主镜像 `apps/web/src/main.tsx:222-232`、`main.tsx:543` |
| 上下文动作入口 | `apps/web/src/app/ScopeActionProvider.tsx:13,20,28` | `ScopeActionProvider` / `useScopeAction`；挂在路由内容上 `App.tsx:697-718` |
| 范围条组件 | `apps/web/src/shell/ScopeRibbon.tsx:32` | `ScopeRibbon`；挂载点 `apps/web/src/shell/AppShell.tsx:687-694` |
| 范围条选项来源 | `apps/web/src/app/scopeOptions.ts:95`（另有 `:22-47`、`:50-64`） | `useScopeRibbonOptions`；评估单元取工程上下文读 `spatialScopes`，工序取当前发布集合的工序模型正文 |
| 工程上下文 Provider | `apps/web/src/api/engineering.ts:46,51` | `EngineeringProvider` / `useEngineering`；宿主门禁 `apps/web/src/main.tsx:565-641`（`EngineeringGate`） |

- 切工程清空单元与工序：`state.ts:139-147`；换单元清空工序：`state.ts:148-158`；无工程时拒绝写单元/工序：`state.ts:149,159`。
- 页面级范围写入唯一既有入口：`apps/web/src/pages/scope/SpatialScopeUnits.tsx:292`（`useScopeAction`）、`:358-361`（`setCurrentScope`）、动作构造 `:182-185`（`currentScopeActionV1` → `spatial-scope-selected`）。

## 2. 地址是否承载范围

- 路径段不含范围；范围全部走查询参数：`project`、`revision`、`scopeRef`、`processNode` — `apps/web/src/api/context.ts:27-28`、解析 `:107-124`、拼装 `:142-173`、`:179-210`。
- 刷新/粘贴恢复：初值由 URL 解析 — `main.tsx:222-232`；运行期 URL→上下文同步 effect — `App.tsx:542-581`（工程不同→`replace`；同工程且 URL 明示范围→`replace`；URL 未表达范围→保持上下文不变，`:562-564`）。
- 无 storage/cookie 承载范围：`localStorage` 仅用于视图模式 — `apps/web/src/app/viewMode.tsx:7-23`。
- 写回 URL 时联动清理：切工程删 `scopeRef`/`processNode` — `App.tsx:613-631`（`:625-626`）；换单元删 `processNode` — `App.tsx:638-653`（`:648`）。
- 页面内跳转带范围：`projectPathWithSelector` `api/context.ts:179-210`；`useProjectPath` `api/engineering.ts:67-70`；壳层导航显式补范围 `App.tsx:589-601`。

## 3. 缺少范围时各页面实际行为

- 路由门禁只要求「工程」：类型含 `none|project|spatial|process` — `apps/web/src/app/routes.ts:42`，但业务路由只出现 `none`/`project`（`apps/web/src/app/business-routes.ts`，无 `spatial`/`process` 实例）。门禁判据 `App.tsx:309-326`：无工程→`PageFrame` empty + 引导段；缺单元/工序**不**构成门禁。
- 范围条：无工程时单元/工序 select 禁用 — `ScopeRibbon.tsx:94,109`；空值文案「未选择评估单元」「未选择工序节点」 — `:96,111`。
- 识别：清单按工序收窄，无工序则不过滤 — `apps/web/src/pages/identification/ScopedIdentificationPage.tsx:64-73,211-224`；单元只作阅读呈现并声明「未按该单元收窄」 — `:50-54,150-152,182-184`；空态「当前范围下暂无风险记录」 — `:384,390`。识别运行列表只按工程 — `apps/web/src/pages/IdentificationRunsPage.tsx:86-97,116`。
- 评估：待评估页空间取 URL `scope/scopeVersion`，缺省回落 `context.spatialScopeRef` — `apps/web/src/pages/PendingAssessmentPage.tsx:99-104`；外部风险输入无空间不发请求 `:111-121`；记录目录/预警扫描无空间直接 `resolve(null)` `:151-164,174-207`。评估启动页自带「空间范围」选择器，无空间只呈现「请先选择空间范围。」且候选区不渲染 — `apps/web/src/pages/AssessmentStartSection.tsx:1033-1034,1052-1071,1078-1081`；选择不成套 → `unavailable/ASSESSMENT_SELECTION_INVALID` `:1018-1027`（规则 `apps/web/src/pages/assessmentShared.tsx:381-393,454`）。
- 处置：使用工程级确认作用域（不含单元/工序） — `apps/web/src/components/ConfirmButton.tsx:160-176`；`WarningTaskPage.tsx:233,456`、`ResponseRecommendationSection.tsx:95`；处置任务列表只按工程 — `apps/web/src/pages/ResponseTasksPage.tsx:45-48,147`；预警中心只按工程 — `apps/web/src/pages/WarningCenterPage.tsx:37-50,173`。
- NOT_FOUND 同形化：对象 404 → `forbidden` — `api/engineering.ts:81-93`；路由未找到 → `UnavailableRoute` code `not-found` — `App.tsx:286-289`。

## 4. 是否存在第二套范围写入路径

- 范围三元组正规链路：`ScopeRibbon.tsx:61-74` → `onContextAction` → `App.tsx:664-677` → 写 URL `App.tsx:613-663`。页面动作走 `useScopeAction`（`SpatialScopeUnits.tsx:292,358-361`）。
- **绕过点（页面自建空间选择器）**：评估启动页直接 `setSearchParams` 写 `scope`/`scopeVersion` — `AssessmentStartSection.tsx:633-638,977-992,1052-1071`（更新键构造 `assessmentShared.tsx:561-567`）。`api/context.ts:22-28` 明确记载这两组参数与范围三元组互不相干，即当前存在两套并行的「空间」概念。
- URL→上下文回灌也是一条范围写入通道（粘贴地址即写上下文） — `App.tsx:542-581`。
- 其余 `setSearchParams` 属页面自有选择，非范围三元组：`AssessmentRecordPage.tsx:110`、`AssessmentRecordsPage.tsx:56`、`DocumentOriginalView.tsx:65`、`project/IngestionPage.tsx:146-157`、`ResponseRecommendationSection.tsx:72,123`；`AppShell.tsx:281` 写的是资料来源声明。

## 5. 在途任务与范围的关系

- 上下文修订号变化即重挂整个路由子树：`App.tsx:696`（`key={pathname:context.revision}`）→ 页面局部状态丢失、轮询停止。
- `usePageQuery`：依赖变化取消在途 + 序列号挡迟到响应 — `api/engineering.ts:134-175`；queryKey 只含 `projectId/revisionId/assessmentSources` + 显式 deps `:119-124`（单元/工序不自动进 key，需页面显式传 deps）。
- 识别运行按 `runId/version` 读，不绑定单元/工序；重挂后自动刷新预算重置 — `apps/web/src/pages/IdentificationRunPage.tsx:137-158,193-206`。
- 评估运行页与处置页的确认作用域只含工程 + 上下文修订 + 会话 — `ConfirmButton.tsx:160-176`；scope/intentRevision/pathname 变化使旧确认计划失效 `:76-83`。
- 助手任务只绑定工程，不绑定单元/工序 — `main.tsx:626-635`、`apps/web/src/agent/AgentTaskProvider.tsx:178-188`；切工程 → 中止在途、清快照、停轮询 `:256-283,287-294`。
- `freezeRunContext` / `contextMatchesFrozenRun` 已定义但生产代码无调用点（仅 `state.ts:172-205` 定义 + 单测）。
- 未提交输入：评估启动页在工程标识变化时清空 scope-bound 选择 — `AssessmentStartSection.tsx:684-698,700-742`；字段草稿键含工程/修订/空间 `:646-661`；识别页批次选择按修订失效 `ScopedIdentificationPage.tsx:200-202`；处置建议页在范围键变化时清空地址上的监测快照选择 `ResponseRecommendationSection.tsx:64-73`。

## 6. 多范围并存时的辨认

- 识别页 `ScopeReading` 呈现当前工程/单元/工序，缺项不呈现 — `ScopedIdentificationPage.tsx:121-155`；总览页同样呈现三项 — `apps/web/src/pages/RiskOverviewPage.tsx:222-238`。
- 页面标题取路由注册表 `title`，不含范围信息 — `AppShell.tsx:133-138`；仓库内**未找到**面包屑组件（grep `面包屑|breadcrumb` 无命中）。
- 按当前范围过滤的列表：识别记录页（按工序） `ScopedIdentificationPage.tsx:211-224`；评估待办（按空间） `PendingAssessmentPage.tsx:111-121,151-164`。**只按工程**：识别运行列表、处置任务列表、预警中心（见第 3 条）。
- 范围条本身是常驻辨认位（顶栏下方、全页可见） — `AppShell.tsx:687-694`。

## 7. 现有测试中与范围切换相关的用例

单元/组件级：
- `apps/web/test/routing-context-actions.test.ts:241-294`「cascades context changes and drops stale requests」：切工程后 `spatialScopeRef`/`processNodeId` 均归 null、修订号递增；`:295-316` URL 解析；`:317-368` 不占用既有 `scope/scopeVersion`；`:369-404` 页面内跳转携带范围。
- `apps/web/test/scope-units.test.tsx:340-364`「设为当前范围只派发既有上下文动作，修订号递增且不跳转」。
- `apps/web/test/assessment-scope.test.tsx:102-137`（含 `:120`「没有范围时两类都不带范围引用」）。
- `apps/web/test/identification-scope.test.tsx:149-227`（范围只读自上下文、无页面内选择器、单元只作阅读范围、清单只用读面支持的收窄条件）。
- `apps/web/test/scope-ribbon-options.test.ts:68-195`；`apps/web/test/ssr-shells.test.tsx:215`（`useScopeAction` 接线）。

浏览器级：
- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts:245-330`：范围条三选择、写回地址栏且路径不变、换单元即清工序、单元页「设为当前范围」、深链恢复同一范围、**不产生任何领域写命令**。
- `apps/web/test/browser/read-only.spec.ts:475-517`：单元承载与「设为当前范围」写回 `scopeRef`。
- `apps/web/test/browser/assessment-warning-response.spec.ts:2856-2868`：经范围条清空工程选择后旧 `revision` 与旧内容不复活。
- `apps/web/test/browser/ui-restoration.spec.ts:206,290-291`：范围条常驻、恰好 3 个 select。
- `apps/web/test/browser/engineering-workspace.spec.ts:67-71`、`quality.spec.ts:51-56`：工程切换由常驻范围条承担。

**未找到**：浏览器层断言「切换工程后 `scopeRef`/`processNode` 从地址栏被清除」的用例——该行为目前只有 reducer 层单测覆盖（`routing-context-actions.test.ts:256-262`）。

---

### 需要留意的三处现状事实（非判断）
1. 范围三元组只有「工程」被路由门禁强制；单元与工序缺失不阻断任何页面。
2. 评估域存在两套并行空间概念：范围条三元组（`scopeRef`/`processNode`）与评估启动页自有的 `scope`/`scopeVersion`（后者绕过范围条直接写 URL）。
3. `selector.spatialScopeRef` / `selector.processNodeId` 在页面代码中**零消费**（仅出现在 `api/context.ts` 内部拼装），业务页面实际读取的是 `context.*`；评估单元因此目前只作阅读呈现，未进入请求过滤。

### 建议下一步（供派单方判断）
若要判断「哪些可复用、哪些要改」，最有信息量的三个切点是：评估启动页自有的空间选择器与范围条单元的合并口径；`usePageQuery` 的 queryKey 是否纳入单元/工序；以及 `freezeRunContext`/`contextMatchesFrozenRun` 这套已定义但未接线的运行绑定机制是否复用。
