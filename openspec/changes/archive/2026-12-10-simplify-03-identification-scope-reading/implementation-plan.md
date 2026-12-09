# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（main）。工作树在该基线上只有未跟踪目录：`docs/design/`、`openspec/schemas/riskflow-dev/`、`openspec/changes/simplify-01…08-*/`；`apps/web`、`apps/api`、`apps/worker`、`packages/*` 无改动。
- 直接依赖（同批已规划 change）：`simplify-01-shell-scope-and-view-modes`。本变更只引用其 design 的 D-02、D-04、D-05、D-06、D-07、D-14、D-16、D-17 与「共享组件契约」表，不重新定义，也不修改其任何文件。依赖链按已批准计划为 S01 → S02 → S03；本变更不引用 S02 引入的符号，S02 归属的「工序模型只读边界」Requirement 本变更不触碰。
- 权威规格：`openspec/specs/web/identification-and-review-ui/spec.md`（既有 21 条 Requirement，本变更只修订其中 4 条并新增 2 条）与本变更 `specs/web/identification-and-review-ui/spec.md` 的 delta。
- 权威设计：本变更 `design.md` 的 D-01～D-12 与「跨阶段公共契约」。
- 就绪判断：本施工图只引用 base commit 上真实存在的符号与本变更计划新增的文件；S01 引入的 `ScopeRibbon` 虽未落地，但本变更不导入其符号（页面只读既有 `WebContextV1`），因此施工图本身成立。D-01 描述的用户可写范围入口依赖 S01 的范围条，按既有实施顺序由 S01 提供；浏览器断言中「范围条切换工序后清单随之收窄」一项需要 S01 落地才能通过，未落地时保持未完成并交 S08。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/app/state.ts`：`WebContextV1` L14-19、`WebContextActionV1` L50-55、`reduceWebContext` L112-167、`createRequestRevisionGuard` L221-262；`apps/web/src/api/engineering.ts`：`EngineeringContextValue` L31-40、`useEngineering` L51-58、`usePageQuery` L109 | 页面只读 `context` 取工程、评估单元与本次工序，按 `revision` 丢弃迟到响应 | 上下文结构、`revision` 语义、动作派发 |
| IP-01 | `apps/web/src/shell/ScopeRibbon.tsx`（**来源 S01 + D-06**，尚未落地） | 只作为范围唯一写入口被引用；本变更不改它，也不在页面内复制选择器 | 范围条 props、范围写入规则、`available` 语义（S01 D-02） |
| IP-02 | `apps/web/src/api/operations.ts`：`listRiskRecords` L2338（options 含 `processNodeId` L2341、`identificationRunRef` L2344）、`RiskRecordCatalogItemView` L2323、`RiskRecordCatalogPageView` L2333 | 只传读面支持的收窄条件，沿用既有游标 | 目录读面参数集合、分页与游标语义、条目标识 |
| IP-03 | `apps/web/src/api/operations.ts`：`listRiskRecords` L2338；服务端 schema `packages/contracts/src/ports/index.ts:5291`（无空间范围字段） | 评估单元不参与过滤，按 D-02 如实呈现 | 空间范围过滤（服务端没有该条件）、客户端按单元归组 |
| IP-04 | `apps/web/src/api/operations.ts`：`listIdentificationRuns` L2007、`IdentificationRunListItemView` L1989、`IdentificationRunListPageView` L2002；`apps/web/src/pages/identificationShared.tsx`：`RUN_STATUS_LABEL` L45、`RunStatusTag` L73、`STAGE_LABEL` L31、`processNodeLabel` L98 | 批次列表复用运行目录读面与既有标签 | 运行状态词表、阶段词表、游标语义、批次排序规则 |
| IP-05 | `apps/web/src/api/operations.ts`：`listRiskRecords` L2338、`listIdentificationRuns` L2007 | 批次选择映射为 `identificationRunRef` 过滤 | 批次重排、跨页拼接、重算 |
| IP-06 | `apps/web/src/components/DataTable.tsx`：`DataTable` L34、`DataTableColumn`；`apps/web/src/pages/identificationShared.tsx`：`ACCEPTANCE_KIND_LABEL` L78 | 卡片渲染既有标签 | 风险等级（识别侧无等级事实，`level` 传 `undefined`） |
| IP-07 | `apps/web/src/pages/RiskDetailPage.tsx`：`RiskDetailPage` L261、`RiskDetailContent` L266、`readRiskRecord` 调用 L290、`evidenceSources` L291、七字段 `rdp-fields` L403-466、`TechnicalDetails` L442 与 L608；`apps/web/src/pages/RiskTraceSection.tsx`：`RiskTraceSection` L58、`RiskTraceSectionProps` L18 | 抽成识别侧正文共享组件，供抽屉与详情页共用同一份正文 | 评估域下游目录、`tab=trace`、版本写回、精确地址 |
| IP-08 | `apps/web/src/components/EvidenceDrawer.tsx`：`EvidenceTarget` L21、`useEvidence` L39、`EvidenceProvider` L57、`readEvidenceAccess` 调用 L86、`withoutSourceRef` L128、脱敏文案 L179；`apps/web/src/api/operations.ts`：`readEvidenceAccess` L624、`EvidenceAccessItemView` L615 | 抽出 `useEvidenceAccess(target)`，既有证据抽屉与新增依据抽屉共用读取与三态 | 段正文原文、脱敏文案、绕取原文的路径 |
| IP-09 | `apps/web/src/components/TechnicalDetails.tsx`：`TechnicalDetails` L5；`apps/web/src/components/ViewDisclosure.tsx`：`ViewDisclosure` L6 | 内部编号与精确版本进既有辅助详情 | 编号与精确链接的对应关系 |
| IP-10 | `apps/web/src/app/viewMode.tsx`：`useViewMode` L61；`apps/web/src/components/ViewDisclosure.tsx`：`ViewDisclosure` L6 | 简洁模式按信息分层，被隐藏的事实留在辅助详情 | 直接删除内部事实、隐藏失败与历史状态 |
| IP-11 | `apps/web/test/business-routes.test.ts`（`describe("C37 生产路由注册表")` L16 等）；`apps/web/test/ssr-shells.test.tsx`（`describe("C10 Web shell SSR 结构")` L107 等） | 复用既有测试夹具与断言风格，新增一个识别域组件测试文件 | 断言完整文案、字段顺序与实现细节 |
| IP-12 | `apps/web/test/browser/identification-review.spec.ts`：既有 `test("风险记录列表支持工序节点与验收方式筛选，行点击进入详情")` L315、`test("风险记录详情呈现契约字段与真实定位，受限来源记录失败关闭")` L360 | 复用既有浏览器夹具、登录流程与失败关闭用例 | Mock 后端、跨 origin 请求、原型目录引用 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 3.1 | 识别读面必须以当前范围为唯一范围来源（范围只读且页面内没有范围选择器）；风险记录列表与详情必须呈现识别侧记录事实（ID-S03 筛选与续页保持业务范围） | 新增 `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`；`apps/web/src/pages/RiskRecordListPage.tsx`：`RiskRecordListPage` L90 | 读面改为组合 `useEngineering().context` 的 `projectId`、`spatialScopeRef`、`processNodeId`、`revision`；删除页面内工序节点下拉（L167）与 `processNodeId` 局部状态（L94）与工序选项收集（L116-133）；清单请求条件只由上下文与批次选择决定 | `identificationTabs` 与 `IDENTIFICATION_ROUTE_TITLES`（四个二级入口与六条规范地址）、`acceptanceKind` 页面筛选、`resetPaging` 语义、`PageStateView` 七态 |
| IP-02 | 3.2 | 识别读面必须以当前范围为唯一范围来源（工序与批次收窄真实生效）；风险记录列表与详情必须呈现识别侧记录事实（ID-S03） | `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`；`apps/web/src/api/operations.ts`：`listRiskRecords` L2338 | 请求条件为 `processNodeId = context.processNodeId`（为空则不过滤）与 `identificationRunRef = 所选批次`（未选则不过滤）；条件变化即回到首屏并清空旧游标 | 目录读面参数集合、每页条数、游标语义 |
| IP-03 | 3.3 | 识别读面必须以当前范围为唯一范围来源（评估单元不伪造收窄） | `apps/web/src/pages/identification/ScopedIdentificationPage.tsx` | 呈现当前评估单元为阅读范围，并显式说明记录清单未按该单元收窄；不按单元过滤、不把当前页条数宣称为单元总量 | 不新增空间范围请求参数、不做客户端按单元归组 |
| IP-04 | 3.4 | 识别批次必须可按本次与历史回看（本次与历史分组）；识别页面必须按业务事实阅读（UI-ID-S01） | 新增 `apps/web/src/components/HistoryBatchList.tsx`；`apps/web/src/api/operations.ts`：`listIdentificationRuns` L2007；`apps/web/src/pages/IdentificationRunsPage.tsx`：`IdentificationRunsPage` L69 | 批次列表经 `listIdentificationRuns` 有界读取；首条为本次批次，其余为历史批次；每条给出运行状态、启动时间与已登记触发原因；`.items`、`.activeRef`、`.onSelect`、`.state` 沿 S01 D-14 契约，追加 `currentRef`；既有识别任务页的运行条目给出到范围化读面的批次入口 | 运行状态与阶段词表、读面排序、客户端跨页拼接、运行详情精确地址 |
| IP-05 | 3.5 | 识别批次必须可按本次与历史回看（选择历史批次回看、批次切换不改变范围） | `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`、`apps/web/src/components/HistoryBatchList.tsx` | 批次选择为页面局部状态；选中后清单按该批次 `identificationRunRef` 收窄；切换批次回到首屏；不写 URL、不写 `WebContextV1`、不触发重算 | 范围条状态、`revision` 语义、既有运行详情地址 |
| IP-06 | 3.6 | 识别页面必须按业务事实阅读（UI-ID-S01、S03-S03） | 新增 `apps/web/src/components/RiskCard.tsx` | 卡片按 S01 D-14 契约实现（`subject`、`title`、`summary`、`level`、`state`、`actions`、`onOpenDetail`），追加 `processNodeName`、`acceptanceKind`、`confidence`、`superseded`；`level` 传 `undefined` | 客户端聚合、等级推算、以内部 ID 作主标题 |
| IP-07 | 3.7 | 风险记录列表与详情必须呈现识别侧记录事实（S03-S01、记录详情呈现精确版本正文、评估域内容缺席不编造） | 新增 `apps/web/src/components/RiskDetailDrawer.tsx`；`apps/web/src/pages/RiskDetailPage.tsx`：`RiskDetailContent` L266 | 把识别侧正文（七字段与信封）抽成共享组件，抽屉与详情页共用；抽屉按 `subject` 精确引用读取 `readRiskRecord`（L290 既有调用形态），给出精确地址链接，关闭后归还焦点 | 评估域下游目录（`RiskDownstream` L40）、`tab=trace`、版本写回、精确地址语义 |
| IP-08 | 3.8 | 证据抽屉在识别与复核页面必须保持脱敏两态（无授权时固定脱敏、S03-S02） | `apps/web/src/components/EvidenceDrawer.tsx`：`EvidenceProvider` L57；新增 `apps/web/src/components/ExcerptDrawer.tsx` | 抽出并导出 `useEvidenceAccess(target)`（读取 + 定位摘要 / 固定脱敏 / 失败三态 + 无来源版本不取数）；既有证据抽屉改为复用它；依据抽屉按 S01 D-14 契约（`open`、`target`、`onClose`）实现，追加 `title` | 段正文原文、脱敏文案、无授权时的替代取数 |
| IP-09 | 3.9 | 识别页面必须按业务事实阅读（S03-S03） | `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`、`apps/web/src/components/RiskCard.tsx`、`apps/web/src/components/RiskDetailDrawer.tsx`、`apps/web/src/components/HistoryBatchList.tsx` | 内部编号、精确版本与工序节点标识只出现在 `TechnicalDetails`（L5）与 `ViewDisclosure`（L6）内，可复制 | 业务标题与首列的业务化呈现、精确链接指向 |
| IP-10 | 3.10 | 识别结果优先（SV-S07、S03-S04） | `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`、`apps/web/src/components/HistoryBatchList.tsx` | 简洁视图保留清单、批次列表与详情入口可达；隐藏的内部编号与版本保留在辅助详情；历史与已取代状态不折叠消失 | 简洁模式令牌与密度（S01 D-08）、失败与历史状态的可见性 |
| IP-11 | 4.1 | 全部 Requirement 的单元与组件断言 | 新增 `apps/web/test/identification-scope.test.tsx`；`apps/web/test/business-routes.test.ts`、`apps/web/test/ssr-shells.test.tsx` | 新增组件断言：范围只读且无页面内范围选择器、工序与批次收窄、评估单元如实呈现、本次与历史分组、批次选择收窄、抽屉开关与焦点归还、依据抽屉两态；既有路由与壳层断言保持不变 | 断言完整文案、字段顺序、内部实现细节 |
| IP-12 | 4.2 | 全部 Requirement 的浏览器断言 | `apps/web/test/browser/identification-review.spec.ts` | 修订 `test("风险记录列表支持工序节点与验收方式筛选，行点击进入详情")`（L315）为「工序条件随范围、行点击打开侧滑抽屉、抽屉给出精确地址链接、关闭回到原卡片」；新增批次分组、依据脱敏与返回原位用例；保留 L360 起的失败关闭与版本切换用例 | 不引入 Mock 后端、不请求原型目录或外部 CDN、不删既有覆盖 |
| IP-13 | 4.3 | 全部 Requirement 的整合核对 | 全仓 | 按 design D-12 检查升级条件是否触发；核对 S01 D-14 固定字段未被改名或删除；核对受保护文件未被修改 | 越过 S01 共享组件字段、引入新依赖、修改受保护文件 |

## 4. 调用与副作用顺序

1. 进入读面：读 `context`（`projectId`、`spatialScopeRef`、`processNodeId`、`revision`）→ 并行发起批次列表与清单读取 → 按既有七态渲染。
2. 范围变化：范围条派发既有 `WebContextActionV1` → `reduceWebContext` 原子替换并递增 `revision` → 读面按新上下文重读；上一轮在途响应由 `createRequestRevisionGuard` 丢弃。
3. 批次选择：写页面局部状态 → 清单按新条件回到首屏 → 批次列表的 `activeRef` 同步；不写 URL、不写上下文、不产生服务端副作用。
4. 打开卡片：记录触发元素 → 抽屉按 `subject` 的精确引用发起 `readRiskRecord` → 呈现识别侧正文；抽屉内给出精确地址链接，点击才离开当前清单。
5. 打开依据：抽屉内依据入口 → `useEvidenceAccess` 按同一 `readEvidenceAccess` 读面取数 → 呈现定位摘要、固定脱敏或失败；无来源版本引用时不发请求。
6. 关闭：抽屉归位并把焦点还给触发元素；范围、批次选择与清单游标保持不变。
7. 失败与竞态：读面失败沿 `PageStateView` 呈现结构化错误与重试；无权沿既有权限骨架呈现，不泄露条目数量与标识。

本变更不产生任何写命令：没有确认原语、没有幂等身份、没有审计写入。

## 5. Schema、状态与持久化落实

- 不新增或修改任何领域 Schema、契约、数据库表、迁移或服务端接口。
- 客户端状态：范围三元组与 `revision` 沿用 `WebContextV1`；批次选择、抽屉开关与游标是页面局部状态，不持久化、不进 URL。
- 持久化：不新增本地存储键；不改动 S01 的视图模式偏好键 `riskflow:view-mode:v1:<accountId>`。
- 权限：客户端只呈现既有七态与无权骨架，所有读取与授权仍由服务端按 `risk-identification.read` 判定；不新增能力项。
- 事务与审计：本变更无写命令，因此不涉及事务边界与审计写入；既有识别事实的审计引用保持原样。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 识别读面 / 范围只读且页面内没有范围选择器 | IP-01、IP-11 | `apps/web/test/identification-scope.test.tsx` | 注入 `EngineeringProvider` 的上下文含工程、评估单元与工序 | 页面呈现三项范围且无工程、评估单元、工序选择器；上下文变化后重新读取 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别读面 / 工序与批次收窄真实生效；风险记录列表 / ID-S03 | IP-02、IP-11 | `apps/web/test/identification-scope.test.tsx` | 桩 `listRiskRecords` 记录请求参数 | 请求带 `processNodeId` 与 `identificationRunRef`；条件变化回到首屏 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别读面 / 评估单元不伪造收窄 | IP-03、IP-11 | `apps/web/test/identification-scope.test.tsx` | 上下文含评估单元 | 页面说明清单未按单元收窄；请求参数不含空间范围 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别批次 / 本次与历史分组、批次切换不改变范围 | IP-04、IP-05、IP-11 | `apps/web/test/identification-scope.test.tsx` | 桩 `listIdentificationRuns` 返回多条 | 首条为本次批次；切换批次不改上下文与范围条状态 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别批次 / 选择历史批次回看 | IP-05、IP-11 | `apps/web/test/identification-scope.test.tsx` | 桩清单返回按批次区分的条目 | 选中历史批次后请求带该批次引用，无重新执行调用 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别页面必须按业务事实阅读 / UI-ID-S01、S03-S03 | IP-06、IP-09、IP-11 | `apps/web/test/identification-scope.test.tsx` | 卡片与清单夹具 | 首列为业务摘要；内部编号只出现在可展开的辅助详情中 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 风险记录列表与详情 / S03-S01、记录详情呈现精确版本正文、评估域内容缺席不编造 | IP-07、IP-11 | `apps/web/test/identification-scope.test.tsx` | 桩 `readRiskRecord` | 抽屉按精确版本呈现识别侧正文；无评估域内容；关闭后焦点回到原卡片 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 证据抽屉脱敏两态 / 无授权时固定脱敏、S03-S02 | IP-08、IP-11 | `apps/web/test/identification-scope.test.tsx` | 桩 `readEvidenceAccess` 返回无授权与授权两种 | 无授权只呈现定位摘要与脱敏提示；任何情况不呈现段正文原文 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 识别结果优先 / SV-S07、S03-S04 | IP-10、IP-11 | `apps/web/test/identification-scope.test.tsx` | 简洁模式上下文 | 清单、批次与详情入口可达；内部编号仍可在辅助详情展开 | `pnpm test apps/web/test/identification-scope.test.tsx` |
| 路由与地址不变 | IP-11 | `apps/web/test/business-routes.test.ts` | 现有注册表 | 识别域四条路径与别名解析结果不变 | `pnpm test apps/web/test/business-routes.test.ts` |
| 壳层与页面结构未破坏 | IP-11 | `apps/web/test/ssr-shells.test.tsx` | 既有壳层渲染夹具 | 既有壳层与页面断言不变 | `pnpm test apps/web/test/ssr-shells.test.tsx` |
| 全部 Requirement 的浏览器断言 | IP-12 | `apps/web/test/browser/identification-review.spec.ts` | 真实 PostgreSQL、正式构建、HTTPS 会话 | 范围收窄、批次分组、抽屉开关、依据脱敏、返回原卡片；零跨 origin 请求 | `pnpm test:browser`（需实机宿主；不可用或 S01 未落地时保持未完成并由 S08 承接） |
| 结构与静态检查 | IP-01～IP-13 | 全仓 | 无 | 类型、lint、格式与规格结构 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：`apps/web/src/pages/identification/ScopedIdentificationPage.tsx`、`apps/web/src/pages/identification/ScopedIdentificationPage.css`、`apps/web/src/components/RiskCard.tsx`、`apps/web/src/components/RiskDetailDrawer.tsx`、`apps/web/src/components/ExcerptDrawer.tsx`、`apps/web/src/components/HistoryBatchList.tsx`、`apps/web/test/identification-scope.test.tsx`。

修改：`apps/web/src/pages/RiskRecordListPage.tsx`、`apps/web/src/pages/RiskDetailPage.tsx`、`apps/web/src/pages/IdentificationRunsPage.tsx`、`apps/web/src/pages/identificationShared.tsx`、`apps/web/src/components/EvidenceDrawer.tsx`、`apps/web/test/browser/identification-review.spec.ts`。

受保护（不得修改）：`apps/web/src/app/routes.ts`、`apps/web/src/app/business-routes.ts`、`apps/web/src/shell/*`、`apps/web/src/theme/*`、`packages/*`、`apps/api/*`、`apps/worker/*`。

升级条件（触发即回到讨论，不在实现任务内自行补设计）：需要改变 S01 D-14 共享组件的固定字段或 D-06/D-07 的上下文写入规则；需要新增读面或写命令；需要新增规范地址或别名；需要按评估单元过滤而服务端没有对应条件；需要改动识别与评估步骤、Schema、持久化、权限或审计；需要引入新依赖；发现本施工图引用的符号与实际代码不符。
