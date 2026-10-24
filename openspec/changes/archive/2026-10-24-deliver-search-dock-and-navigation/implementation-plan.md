# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`366242a84c6b7d4731be7f384a4fa7c768c145ad`；规划前 clean。本轮仅创建本 change 及更新 UI planning 落点，不实现、不提交。
- 权威：本 change proposal、七份 delta、design D-01～D-12；主规格相同 capability 及 web/design-system、web/risk-overview-dashboard；UI主文档、路由、停靠、页面映射与后端附件。减负两归档 change 的 design/implementation-plan（前者另读 handoff）约束当前权限、内部可信读取与游标，不恢复已删除防御机制。
- 前序：archive 下 2026-10-19 establish-web-design-system、prepare-web-shell-route-and-access-seams；2026-10-20 deliver-risk-overview-dashboard、redesign-engineering-workspace；2026-10-21 redesign-identification-workspace、redesign-assessment-workspace；2026-10-22 redesign-warning-response-workspace、redesign-governance-workspace。旧verification结论只代表各自证据范围，IP-07重做本版组合。
- 顺序：IP-01 → IP-02 → IP-03 → IP-04/IP-05 → IP-06 → IP-07；共享文件由一个集成owner串行写。Implementation完整读取apply.contextFiles，不预建verification。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | contracts ports 的querySchema/moduleResultSchema/MODULE_BRANCH_CAPABILITY_V1、core access/policy | strict来源/聚合DTO，search分支及策略v5 | 版本、预算、任务、决定联合 |
| IP-02 | identification-read.readDashboard及#dashboardRecordQuery；assessment.#authorizedRecordBase；engineering catalog可见来源；warning.#readWarningCatalog；review.#queueRead；agent.#proposalSummary；recommendation.readRecommendationView | 所属SQL过滤、搜索、待办窄读；复核旧队列有界化 | 不跨域读私表，不遍历所有目录／原件 |
| IP-03 | core risk-dashboard/service 的来源权限／错误分离；HTTP route helper、ApiPortsV1；createDeploymentApiPortsV1 | 两个应用read与正式同源HTTP接线 | 不把dashboard摘要或C31投影变成新待办 |
| IP-04 | usePageQuery/submitQuery、RightDock、RiskOverviewPage、ReviewQueuePage | 搜索、四来源页与原复核section | 七态、工程选择器及每项决定 |
| IP-05 | AgentTaskProvider、AgentDock、AgentTaskDetailPage.TaskContent/ActionSection/CandidateSection、ReviewDetailPage | 一份共享正文、原精确决定／校验／确认 | 会话、刷新、预算、六识别分支、整体校准 |
| IP-06 | App.routeContentFor、routes.applyWebPathAliasV1、navigationPermission、confirmation/focus | 模态与焦点、精确旧模板、六导航及管理菜单 | 永久身份、当前权限与原命令 |
| IP-07 | 现有PG fixtures、HTTPS business-server、四套browser spec及native-zoom | 真实行为、组合回归、规模及原生缩放证据 | 不用fixture响应/静态页面冒充功能 |

## 3. 代码变更映射

以下文件集合为allowlist；`新增`是计划文件，当前不要求存在。brace写法为明确展开集合，不表示任意同目录文件许可。共享文件可出现在多个IP，但仍由唯一owner依序整合。

### IP-01 契约及策略（D-01/D-02/D-07）

- 修改 `packages/contracts/src/ports/index.ts`：新增SearchRead／ReviewTodoRead的请求/结果、source请求/结果、精确项判别联合及端口；仅增加projection.search映射，复用已有review-todo.read。固定完整after结构，来源result与聚合result不混用items/状态。
- 修改 `packages/core/src/access/policy.ts`：v5、history追加v5、四工程角色搜索分支，旧v1～v4注册保持。
- 扩现有 `packages/contracts/test/module-interfaces-events-workflows.test.ts`、`packages/contracts/test/c33-identification-review-read.test.ts`、`packages/core/test/access.test.ts`、`packages/adapters/test/auth/local-identity-project-authorization.test.ts`：非法字段/类型/分页/互斥游标、源身份联合、真实角色当前权和历史范围，不以完整错误文案或纯字段副本断言。
- 完成：C-01；需求SD-I1/SD-I2/SD-AC1，接口为后续IP唯一事实源，不加依赖或新capability。

### IP-02 所属来源查询（D-03～D-06/D-08）

- 修改 `packages/adapters/src/identification/read/postgres-risk-identification-read.ts`：新search；批量来源可见性、空间谓词在SQL排序/LIMIT前，复用同文件dashboard候选，不复用offset目录页后visible。
- 修改 `packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts`：新search；按精确source版本与当前空间/source权限过滤，join自有source_items名称，历史精确版本可命中，原件/段正文不取。
- 修改 `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts`：新search，复用原已受权记录基座，搜索不计算P/C或读当前矩阵。
- 修改 `packages/adapters/src/review-audit/postgres-review-queue-read.ts`：新search/readTodo；#queueRead下推筛选/EXISTS stale并用原语义keyset替代全量/O(n²)。复核保持工程级原权，不猜assignee；触发原因未登记不输出。
- 修改 `packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts`：新search/readTodoWarnings及建议有界组合窄方法；只读自有warning/task版本。扩其 `WarningResponseRecommendationReaderV1` 接缝引用新增C27候选读；复用原C41决定读取，故障不成为未决，原确认／关闭独立。
- 修改 `packages/adapters/src/recommendation/postgres-recommendation-adapter.ts`：新readTodoCandidates，正式建议自有表枚举、有界来源裁剪／时间／keyset；最多51行，不加任务遍历或C41私表访问。#verifyRead等来源技术异常不得catch成AUTHORIZATION_DENIED，保留原安全技术分类。
- 修改 `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`：新readTodoCommands，SQL待确认状态/当前提案/无确认记录/当前actor过滤，沿既有获权空间和全部来源资格；当前页提案有界读，缺/错提案及已终结不入待办。可选关联沿原任务/运行登记窄读，不扫描列表或从ID反推。
- 验收期用户批准补充 `packages/adapters/src/auth/postgres-local-identity-access.ts` 及其现有授权测试：新增 C06 所属冻结资源可见性 SQL 接缝，复用当前 `workspaceVisibility`，供命令／建议来源在 LIMIT 前裁剪；现有 auth index 同语义导出所需类型。所属 adapter 的 options 与正式组合根同步接入，不扩大业务权限或持久化范围。
- 扩现有测试：`packages/adapters/test/identification/postgres-risk-identification-read.test.ts`、`packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts`、`packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`、`packages/adapters/test/review-audit/postgres-review-queue-read.test.ts`、`packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`、`packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts`、`packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts`。
- 同语义fixture接线allowlist：`packages/adapters/test/{warning,recommendation,response-lifecycle,human-decision-feedback,calibration}/fixture.ts`；只补新增必要方法、原真实C04/PG及明确输入，不伪造未决或当前权限。
- 完成：C-02/C-03；SD-R1～SD-R4、SD-I1/SD-I2。风险等级按D-06不臆造顺序；建议页可空但有继续位置。

### IP-03 组合用例及生产出口（D-01/D-02/D-04/D-07/D-11）

- 新增 `packages/core/src/search-dock/{service,index}.ts`：createSearchReadService/createReviewTodoReadService，来源按键固定；来源各自当前授权，search合并最多255候选、source失败原位置重试；todo四页互不要求交集，无业务写。
- 修改 `packages/core/package.json`：按原 `./risk-dashboard` 模式导出 `./search-dock`，不新增包依赖或锁文件。
- 修改 `apps/api/src/http.ts`：ApiPortsV1两个可选注入位、两个唯一route、strict请求结果、未注入不激活；`apps/api/src/app.ts`仅在现有路由授权/结果处理确需接入处同语义消费，不加自制权限或新信封。
- 修改 `scripts/deployment/composition/api-ports.mjs`：required methods/providers、真实source注入；`scripts/deployment/start.mjs`：传递原正式实例及必要窄方法，不做迁移/业务驱动；`apps/web/test/browser/{business-server,server}.mjs`、`demo/test/browser/server.mjs`：同步同一正式接线。
- 修改 `apps/web/src/api/http.ts` 的闭合branch集合；新增 `apps/web/src/api/searchDock.ts`：沿原submitQuery、共享Schema解码、AbortSignal、对象精确path构造，不增加通用RPC。
- 新增 `packages/core/test/search-dock.test.ts`：全序边界、失败原位、页后候选不丢、拒权源不阻断、源不合法结果失败；测试可用小型纯来源fixture覆盖组合算法，不只断言转发调用。
- 扩 `apps/api/test/http-shell.test.ts`、`scripts/deployment/api-ports.test.mjs`、`scripts/deployment/entrypoints.test.mjs`、`apps/web/test/api-client-openapi.test.ts`；部署fixture同步仍用既有文件，缺方法明确失败。
- 完成：C-01/C-02/C-04；SD-H1/SD-AC1及SD-I1/SD-I2。

### IP-04 搜索与待办承载（D-02/D-08）

- 新增 `apps/web/src/shell/SearchPanel.tsx`、`apps/web/src/shell/SearchPanel.css`：顶栏触发、250ms单在途/取消、中文输入法、类型选择、键盘列表及本页/续页/失败重试，不接任意命令执行。
- 新增 `apps/web/src/shell/dock/TodoPanel.tsx`：共享四来源读取和内容，source独立状态／分页，收到精确ref才构造链接；不重抄业务正文或写入。
- 修改 `apps/web/src/shell/dock/RightDock.tsx`、`apps/web/src/shell/{AppShell.tsx,AppShell.css}`：todo/agent贡献与独立资格，原context贡献内移、可访问details与证据入口保留，窄宽局部滚动/收起。RightDock样式沿原AppShell.css，不新建并行主题文件。
- 修改 `apps/web/src/pages/RiskOverviewPage.tsx`：tab=todo承载、只在可见时读取；CH-3原摘要和runs保留，来源故障不相互污染，不建立统一待办总数。
- 迁移 `apps/web/src/pages/ReviewQueuePage.tsx` → 新 `apps/web/src/pages/ReviewQueueSection.tsx`，对应 `ReviewQueuePage.css` → `ReviewQueueSection.css`；保持既有decisionPlan/recordOutcome/batch结果，不保留default旧页alias或重复h1。section的reviewType/status进入URL、筛选变动清游标，沿原queue-read历史筛选和C07决定。
- 修改 `apps/web/src/api/operations.ts`：原readReviewQueue保留有界游标，按原Schema解码，所用结果不另造类型字段。不要因队列路由移除删除其它真实调用者的query branch。
- 扩 `apps/web/test/{routing-context-actions.test.ts,ssr-shells.test.tsx,focus.test.ts}`（稳定可观察行为）；增加浏览器场景归IP-07。
- 完成：C-04/C-05/C-06；SD-R1～SD-R5、SH-S04及原队列三个Scenario。

### IP-05 助手和统一复核正文（D-09）

- 修改 `apps/web/src/agent/{AgentTaskProvider.tsx,AgentDock.tsx,AgentDock.css,agentShared.tsx}`：唯一刷新与完整四段、独立页状态／游标/显式续页，关页及终态停止，任务/候选切换清旧校验。
- 新增 `apps/web/src/agent/AgentTaskContent.tsx`：从 `apps/web/src/pages/AgentTaskDetailPage.tsx` 提取现有TaskContent/ActionSection/CandidateSection及必要共享明细，原实现删除而非复制。修改原Detail与 `apps/web/src/pages/AgentWorkbenchPage.tsx` 共用该内容，原命令确认复用。
- 修改 `apps/web/src/api/agentAuditOperations.ts`：四段共享读取与安全错误透传、必要校验页游标，Agent精确身份参数不换成state taskVersion。已有detail窄读仍直接按目标引用。
- 验收修复同步 `packages/adapters/src/review-audit/postgres-review-audit-read.ts` 及其现有测试：pending 精确复核详情独立取得原 decide-review 当前资格；业务终态仍只读，读权不推导写权，未改变决定契约。
- 修改 `apps/web/src/pages/{ReviewDetailPage.tsx,ReviewDetailPage.css}`：同一正文保留原ReviewTaskFactsCard/ReviewDecisionPanel/ReviewDecisionRecordCard，内聚识别六分支/修正候选；校准target沿原readCalibrationSuggestion只读逐项校验，失败局部，决定仅原整体三类；清理reviewTabs及指向识别旧页的内部链接。
- 删除 `apps/web/src/pages/IdentificationReviewPage.tsx` 的独立实现，路由解析归IP-06；保留精确外部地址，不留兼容导出。
- 扩既有 `apps/web/test/confirmation.test.ts`（只有真实取消／重试／失效语义变化时）、`apps/web/test/ssr-shells.test.tsx`，浏览器覆盖共享任务/校准/识别决定归C-05。
- 完成：C-05/C-06；SD-R5/SD-A1、原统一复核全部四Scenario、SD-RV-S02。

### IP-06 覆盖层、入口与调用方原子切换（D-10）

- 新增 `apps/web/src/shell/ReviewOverlay.tsx`：同一复核视图的全屏容器／关闭/焦点，不持有业务事实。
- 修改 `apps/web/src/app/{App.tsx,routes.ts,business-routes.ts}`：短期背景URL与session/工程/焦点，路由与确认优先级、清旧请求、刷新直达；旧根/旧identification完整模板replace，保留audit/trace/runs；移除旧Queue/IdentificationReview加载，通用详情section固定为overview（不再reviews一级）。原review-audit.root路由标识只用于永久解析，不保留空页面contribution。
- 修改 `apps/web/src/shell/navigation.ts`：六项单一标题/目标，混合根入口按其获权子能力呈现；`apps/web/src/main.tsx`：当前会话／管理员呈现按已有独立server身份接入用户菜单，不改session DTO。
- 修改 `apps/web/src/components/AppShell.tsx`：只删除本轮废弃review标记或迁移所需section类型，不顺带删除所有页面透传容器。
- 修改 `apps/web/src/shared/focus.ts`：沿现有焦点恢复，模态顶层优先；唯一confirm controller保留，`apps/web/src/shared/{confirmation.ts,CommandConfirmationDialog.tsx,CommandConfirmationDialog.css}` 与 `apps/web/src/components/ConfirmButton.tsx` 只接入顶层优先，不建第二套确认。
- 迁移内部链接：`apps/web/src/pages/{IdentificationRunPage.tsx,RiskOverviewPage.tsx,ReviewDetailPage.tsx,ReviewQueueSection.tsx,AgentTaskDetailPage.tsx,AgentWorkbenchPage.tsx,ResponseCalibrationSection.tsx,responseShared.tsx}`、`apps/web/src/agent/{AgentDock.tsx,agentShared.tsx}`、`apps/web/src/components/AssociatedObjects.tsx`；只有真实旧复核链接/统一详情打开行为改变，其它正文不动。原AssociatedObjects精确ref映射沿原模式。
- 扩 `apps/web/test/{business-routes.test.ts,routing-context-actions.test.ts,focus.test.ts,confirmation.test.ts,ssr-shells.test.tsx}`：精确历史、模板不误伤、未知拒绝、背景清理/焦点／确认取消零写。删除锁定七导航数量或旧页签文字的实现细节断言，不重新钉新数量/文案当行为证据；路由可达性与实际权限保留。
- 完成：C-04/C-05/C-06；SH9及SD-RV1全部Scenario、SD-A-S03。

### IP-07 真实组合验收与交付说明（D-11/D-12）

- 新增 `apps/web/test/browser/search-dock.spec.ts`；修改已有 `apps/web/test/browser/{business-server.mjs,server.mjs,identification-review.spec.ts,agent-audit-operations.spec.ts,assessment-warning-response.spec.ts,read-only.spec.ts}`。新待办／搜索非空来源必须由真实领域登记/确认/决定播种，当前登录Cookie不能靠手工注入权限。原浏览器因入口切换而破的调用同版迁移，旧地址仍保留少数行为用例。
- 新增 `apps/web/test/browser/search-dock-native-zoom.mjs`，复用原native-zoom工具及模式但不改归档目录；新证据仅写 `openspec/changes/deliver-search-dock-and-navigation/evidence/`。缺Chromium/Xvfb/xdotool明确失败。
- 新增 `packages/adapters/test/workflow/postgres-search-dock.test.ts`：真实PG整合搜索／待办、固定规模性能；复用既有 `packages/adapters/test/postgres/fixture.ts` 及所属fixture，必要接线仅在该新文件。不新增通用fixture框架或bench配置。
- 更新本change `tasks.md`及运行证据；Finalizer才新建verification。仓库没有根README或docs目录，不新增无消费者的用户手册；已有UI路线与附件承担本包说明。
- 修改 `.scratch/ui-redesign-spec/issues/07-change-slicing-and-spec-landing.md`、`.scratch/riskflow-master-plan/prototypes/{ui-redesign-spec.md,backend-change-request-list.md,dock-todo-and-agent-contract.md,business-object-page-mapping.md,route-redirect-contract.md,agent-native-operating-contract.md}`：如实记录规划/实际交付阶段，统一搜索五类/本页计数/不可比较风险及双页签说明，§14沿同任务与禁思维链。Planning先记录规划落点，Implementation在smoke后更新真实实现，不提前标完成。
- 完成：C-01～C-08；SD-R6全部Scenario及所有新增行为真实宿主证据。此IP含一次限定审计证据收口，不代表Planning已运行业务测试。

## 4. 调用与副作用顺序

1. Web恢复安全Cookie会话／当前工程与入口呈现；仅活动可见承载发当前query。搜索关闭、过滤或工程变化先abort并丢旧代次。
2. HTTP strict解析、当前actor/project/入口branch；core组合对每来源使用原branch当前判权，来源解析自己登记范围，SQL在可见性内筛选排序／LIMIT。
3. 搜索合并有限页；待办按所属状态与精确决定收口。可选Agent关联在独立Agent授权后有界探查，不影响业务正文。技术失败返回原错误与原位置；只追加访问/安全审计，不写业务receipt/Outbox。
4. 点击精确ref进入所属详情／覆盖层，业务版本由原读面返回。确认冻结原类型化写入，取消零提交，提交时当前权限及状态再验证；C07/C08/C41既有事务/收据/审计原子性不变。
5. 关闭复核只恢复合法背景URL并重读，不复活旧正文；注销/切工程/撤权清背景、游标、确认和旧请求。API/Web/策略同版验收后启用最终入口。

## 5. Schema、状态与持久化落实

- SSOT：contracts公共引用/读DTO；Agent预算/候选沿core原Schema；没有第二套risk/assessment/response record。搜索keyword是文本匹配，不是领域事实或命令。
- query状态复用七态，source结果为闭合判别；task identity version与mutable taskVersion、review任务版本与target版本明确分开。
- 无新迁移/索引/表/事件/角色/capability或锁文件。策略v5仅branch变更；v1～v4只读解析保持。永久旧URL不删除数据或保留旧页面。
- 聚合只报本页可见数；建议有界候选扫描保留继续位置，原总览统计不变。等级没有可信顺序时按D-06保留事实及说明，不写假rank。
- HTTP安全错误沿原ModuleError/HttpError，未知技术异常不当授权拒绝或未决；审计失败不成功。性能结果包含实际数据库规模／行读取／延迟，而非源文本断言。

## 6. 验收证据矩阵

下列C-ID是施工命令，不是本轮通过记录。不存在的文件仅限本计划明确新增项；现存命令/host已调查。

| Requirement及完整Scenario集合 | IP-ID | 测试/前置与关键断言 | 命令 |
|---|---|---|---|
| SD-I1：SD-I-S01、SD-I-S02；SD-I2：SD-I-S03、SD-I-S04 | IP-01/02/03/07 | strict接口；当前来源权限、真实状态与精确ref；同时间Unicode、微秒、非法游标、失败不推进；无业务写入 | C-01/C-02/C-03/C-04/C-08 |
| SD-AC1：SD-AC-S01、SD-AC-S02 | IP-01/03/07 | 真实四工程角色、仅管理员、v1～v4登记对象、新增无关授权与当前撤权 | C-01/C-04/C-05 |
| SD-H1：SD-H-S01、SD-H-S02 | IP-03/07 | Cookie公开HTTP/真实ports/OpenAPI、缺端口、严格字段、拒权和技术错误 | C-04/C-05 |
| SD-R1：SD-S01、SD-S02、SD-S03 | IP-02/03/04/07 | 五来源中文/编号/字面特殊字符；页外历史直达，无权数据不参与结果；空词零查询/文本零命令 | C-02/C-04/C-05/C-08 |
| SD-R2：SD-S04、SD-S05 | IP-02/03/04/07 | 各100+记录/同刻Unicode/历史版，keyset全序；新增事实、撤权、源技术失败原位置retry | C-02/C-04/C-05/C-08 |
| SD-R3：SD-S06、SD-S07 | IP-02/03/04/07 | 四源各60+候选且有真实确认/决定/取消；命令精确提案、建议failed不当未决；有权源不被另一源拒权拖死 | C-03/C-05/C-08 |
| SD-R4：SD-S08、SD-S09 | IP-02/03/04/07 | 无等级、原level不可比较、同刻精确ref；reviewer零Agent关联披露且可真实决定；关联技术失败局部 | C-01/C-03/C-05/C-08 |
| SD-R5：SD-S10、SD-S11 | IP-04/05/07 | 独立页签七态、唯一Provider、五类任务四段及实际行动/候选/校验续页、隐藏/终态清刷新 | C-04/C-05/C-06 |
| SD-R6：SD-S12、SD-S13 | IP-06/07 | 六站主路径、当前单域角色、正式HTTPS/PG/Cookie、原命令/历史链接、六原生缩放与200次性能采样 | C-05/C-06/C-07/C-08 |
| Web shell 必须按承载就绪分阶段启用六导航：SH-S01 公共接缝先行保全已有入口、SH-S02 最终组合不得早于目标就绪、七项导航与路由一一对应、SH9-S01、SH9-S02、未交付根页面不伪装业务能力、未登记路径安全失败 | IP-06/07 | 前三项保留原阶段条件：以CH-2归档verification及固定基线原入口核对；当前C-05/C-06证明最终组合目标就绪及单域权、未知路径拒绝，不新增运行开关或重造七导航模式 | C-04/C-05/C-06 |
| 右侧停靠区必须按独立权限组合所属贡献：SH-S04、跨页面保持停靠状态、无资料正文权限的证据脱敏、未接入 Agent 功能、Agent 只展示获准的可审计内容 | IP-04/05/06/07 | 两资格相互独立、原证据贡献内移后仍可操作/脱敏、无假Agent/原响应 | C-04/C-05/C-06 |
| SH9-R1：SH9-S03、SH9-S04、SH9-S05 | IP-04/06/07 | Ctrl/Meta+K输入法、Tab/Escape、精确历史刷新、错误保持、背景合法性、确认最上层取消不退出复核、切工程迟到结果清理 | C-04/C-05/C-06 |
| 复核队列必须呈现真实任务并支持原样通过与拒绝：队列呈现真实任务、决定提交带确认与幂等、陈旧版本决定被拒 | IP-02/04/05/07 | 主区类型/全部状态/真实续页，原单项与批量部分失败、原幂等；superseded/decided只读，目标版本不偷换 | C-03/C-05 |
| SD-RV1：SD-RV-S01、SD-RV-S02 | IP-05/06/07 | 两旧根与两旧identification及通用别名；audit/trace/runs不误伤，未知拒绝；reviewer历史任务直读 | C-04/C-05 |
| 统一复核详情必须保持五类决定的原语义：五类任务按类型决定、修正并通过使用候选、陈旧任务与部分批量失败、SD-A-S01 | IP-05/06/07 | 六识别分支/上游修正、五复核类型、校准三类整体决定与逐项只读校验、七态与故障不关闭 | C-03/C-05/C-06 |
| SD-A1：SD-A-S02、SD-A-S03 | IP-05/06/07 | 助手实际续页/共享任务/确认取消与原身份重试；当前server管理员、无工程五管理入口、非管理员无资格 | C-04/C-05/C-06 |

### C-01 契约与角色

```sh
pnpm exec vitest run packages/contracts/test packages/core/test/access.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts
```

### C-02 搜索所有者

```sh
pnpm exec vitest run packages/adapters/test/identification/postgres-risk-identification-read.test.ts packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts
```

### C-03 四来源与原决定

```sh
pnpm exec vitest run packages/adapters/test/review-audit packages/adapters/test/warning packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts packages/adapters/test/human-decision-feedback
```

### C-04 应用/传输/宿主/Web接缝

```sh
pnpm exec vitest run packages/core/test/search-dock.test.ts apps/api/test/http-shell.test.ts scripts/deployment/api-ports.test.mjs scripts/deployment/entrypoints.test.mjs apps/web/test
```

### C-05 生产浏览器（smoke义务）

```sh
NODE_OPTIONS=--max-old-space-size=12288 pnpm build
pnpm exec playwright test -c playwright.config.ts --project=chromium --retries=0 apps/web/test/browser/search-dock.spec.ts apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts
```

原business-server负责正式dist/真实HTTPS/PG，不起Vite开发服务器；新增主路径必须真实操作并观察入库结果/当前授权，不只让单测通过。环境缺失非零或明确阻塞，不关键skip。

### C-06 原生缩放

```sh
xvfb-run -a node apps/web/test/browser/search-dock-native-zoom.mjs
```

复用已调查原native-zoom工具链；无xdotool/Chromium/Xvfb按失败记录，不用CSS zoom/deviceScaleFactor替代。证据存本change，不覆盖前序archive。

### C-07 工程与规格

```sh
NODE_OPTIONS=--max-old-space-size=12288 pnpm typecheck
pnpm lint
pnpm format:check
pnpm deps:check
pnpm deps:policy
openspec validate deliver-search-dock-and-navigation --strict --no-interactive
```

### C-08 真实PG聚合与性能

```sh
pnpm exec vitest run packages/adapters/test/workflow/postgres-search-dock.test.ts
```

同文件真实smoke覆盖正式来源实例、原C04提案/C41决定、无权插入/撤权、同刻微秒/Unicode、空但可续的建议页。按D-12规模采200次首屏/续页/重试，记录p50/p95/字节/应用最多255搜索候选及每源最多51扫描行；保存安全汇总到本change evidence，不设置未经批准的生产SLA。所有查询无新增领域写入或模型调用；审计失败不成功。

## 7. 文件清单与升级条件

第3节逐IP所有文件及明确新增文件为完整allowlist；现有exports沿原index导出方式，若新增方法因命名导出必须同步所属index，只允许 `packages/adapters/src/{warning,recommendation,agent-runtime,review-audit}/index.ts` 同语义导出，无兼容别名。新增core子路径不改变依赖方向。上述UI路线、附件和本change工件归IP-07；原研究资料、config/orchestration、锁文件、旧migration、归档证据及现场资料受保护。

实施前核对符号仍对应基线；若真实文件/命令缺席、Schema/权限/持久化/范围决定改变、需新依赖/迁移/计划外文件、无法取得真实提案/建议决定/等级/关联事实，停下升级到同change修订。不能以手填ID、读首页、吞异常、空total、假等级／关联、关键skip或换fixture期望规避。范围内测试失败由当前责任方修复；不提交、不切分支、不操作部署。

## 8. 验收 Agent 授权与限定审计

Finalizer对本计划allowlist内所有普通实现缺陷有核验/修复/回归责任，不退回首轮实现角色；公共语义改变升级。确认全部Requirement/Scenario/IP及C-01～C-08运行证据后才生成verification并记录真实最终HEAD/工作区边界。仅一次限定审计：SOURCE-VISIBILITY、POLICY-HISTORY、CURSOR-COMPLETENESS、PROPOSAL-CONFIRMATION、MODAL-LIFECYCLE；Auditor在自己的活动Task内闭合普通问题，结论入同一verification，缺证据不能PASS。合成样本待甲方复核，不等同正式部署/硬件/合同验收。
