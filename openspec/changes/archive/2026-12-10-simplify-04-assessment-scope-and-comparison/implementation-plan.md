# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`9f2ecbedc6e21cc47e42d114816dd948137da182`（main，HEAD）。工作树在该基线上只有本轮新增的未跟踪目录：`openspec/changes/simplify-01…08-*/`、`openspec/schemas/riskflow-dev/`、`docs/design/simplified-ui-prototype/`；`apps/web`、`apps/api`、`apps/worker`、`packages/*` 无改动。
- 直接依赖（同批已规划 change）：`simplify-01-shell-scope-and-view-modes`（范围条 D-06／D-07、上下文写入规则、共享组件契约 D-14、`PageFrame` 区域种类 D-15、文件所有权 D-16、升级条件 D-17）；`simplify-03-identification-scope-reading`（`HistoryBatchList` 的实现承接，见第 7 节）。
- 已归档规格（只读引用）：`openspec/specs/web/assessment-warning-and-response-ui/spec.md`、`openspec/specs/web/design-system/spec.md`、`openspec/specs/risk-assessment/engine/spec.md`（冻结观测与重放约束，不修订）。
- 权威规格：本变更 `specs/web/assessment-warning-and-response-ui/spec.md` 的 delta（修订「评估候选与启动向导必须提交有限工作流」「运行与重评历史必须保持已成立事实」，新增「评估必须并列最近一次评估结论与最新未确认预警」）。
- 权威设计：本变更 `design.md` 的 D-01～D-10。
- 就绪判断：规划工件齐备即可进入 apply。本变更不依赖任何服务端能力缺口（B1–B8 均不涉及；B4 的补充准备选择读面以 D-08 的已登记辅助输入例外承接）。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/pages/PendingAssessmentPage.tsx`：`PendingAssessmentPage` L30、`startSelection` L37、`spatialScope` L39-44、`queryKey` L45、`readPendingRiskCatalog` 调用 L55-67、`columns` L69-181、`SectionTabs` L199、`AssessmentStartSection` 挂载 L251、`Card title="候选口径"` L256；`apps/web/src/api/operations.ts`：`readPendingRiskCatalog` L3160、`PendingCatalogView` L3152-3158、`PendingRiskItemView`；`apps/web/src/api/engineering.ts`：`usePageQuery` L109、`useEngineering` | 在既有页面上接入范围过滤与新读区，不新建页面 | 服务端按范围过滤的判定逻辑（`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts:5089` 的 `#readPendingCatalog`）、分页游标语义、`PendingRiskItemView` 字段定义 |
| IP-02 | `apps/web/src/api/operations.ts`：`readAssessmentEntryContext` L3262、`EntryContextView` L3245-3261、`preparationMissingKinds` 映射 L3308；`packages/contracts/src/ports/index.ts`：`BusinessPreparationMissingKindSchema` L883-892；`apps/web/src/pages/assessmentResponseShared.tsx`：`MISSING_LABEL` L236-244、`FieldRow` L177 | 缺项种类只从既有读面取值，标签映射集中在 `assessmentShared.tsx` | 缺项种类的判定逻辑（服务端 `postgres-risk-assessment-engine.ts:5417-5443`）、7 类枚举的配置语义 |
| IP-03 | `apps/web/src/api/operations.ts`：`readAssessmentRecordCatalog` L3325、`readAssessmentRecord` L3430、`readWarningCatalog` L3818、`WarningCatalogItemView` L3749-3760；`packages/contracts/src/ports/index.ts`：`AssessmentRecordViewV1Schema` L5710-5733、`AssessmentRecordCatalogItemV1Schema` L5609-5622；`apps/web/src/pages/assessmentResponseShared.tsx`：`VersionRefText` L84、`RiskBadge`（`apps/web/src/components/RiskBadge.tsx`） | 并列两侧分别消费两个既有读面的冻结字段 | P/C 与等级的推导、矩阵落点映射、风险等级语义、`matrixPlot` 的服务端判定 |
| IP-04 | `apps/web/src/api/operations.ts`：`readAssessmentRecordCatalog` L3325、`AssessmentRecordCatalogItemView`；`apps/web/src/pages/AssessmentRecordsPage.tsx`：`groupKeyOf` L29、`recordColumns` L125-260、`readReassessmentHistory` 调用 L108-140 | 批次条目 1:1 取自评估记录目录当前页 | 跨读面拼接、客户端聚合、等级重算、分页游标所有权 |
| IP-05 | `apps/web/src/pages/AssessmentStartSection.tsx`：`AssessmentStartSection` L571、`selection` L576、`entry`（entry-context）L700-724、`pending`（候选目录）L724-750、`preparationMissingKinds` L807-808、`runnable` L838-846、缺项渲染 L1342-1349、`selectScope` L875-893 | 接入范围引用与缺项种类呈现；既有表单结构、确认原语与命令封装不变 | 既有范围选择语义与 URL 参数（AS-R1 旧地址保全）、命令封装 `prepareStartAssessment`（`operations.ts:4807`）、确认原语与幂等身份 |
| IP-06 | `apps/web/src/pages/AssessmentStartSection.tsx`：`reason` L603、`previousRecord` L613-614、`predecessors`（前驱目录）L750-780、`ChangedInputPicker` L445-540、`asChangeReference` L100-110、`mergeChangedReferences` L133-148、前驱选择 L1187-1215、原因选择 L1236-1249；`apps/web/src/api/operations.ts`：`readAssessmentRecordCatalog` L3325、`readAssessmentRecord` L3430 | 预填只写表单初值，取值全部来自已登记事实 | 自动提交、自动采用最新监测、把冻结引用自动当作变化（既有 AS-S03）、确认失效规则 |
| IP-07 | `apps/web/src/pages/AssessmentSourceFields.tsx`：`AssessmentSourceFields` L19、`listSourceCatalog` L46、`readSourceSegments` L54、`selectedSegment` L62-73、`addEvidence` L117-128、证据段下拉 L296-320 | 核对并保持「只从当前范围内已登记资料段选择」的限定 | 资料目录读取语义、`EvidenceReference` 结构、准备冻结载荷（`operations.ts:4794`、`4907`） |
| IP-08 | `apps/web/src/pages/AssessmentRunPage.tsx`：`AssessmentRunPage` L56、`canSupplement` L162-163、`draft` L165、`supplement` L166-167、`supplementRef` L171-174、补充准备输入框 L434-460、`ConfirmButton` L466-467、`prepareAssessmentPreparationResume` 调用 L487-504；`apps/web/src/api/operations.ts`：`prepareAssessmentPreparationResume` L3548、`supplementPreparationRef` L3554、`3576-3578` | 只做辅助输入标注与说明，不改命令载荷与确认边界 | 续办命令的载荷结构、幂等身份、服务端对补充准备快照的复验 |
| IP-09 | `apps/web/src/pages/assessmentShared.tsx`：`assessmentTabs` L55、`ASSESSMENT_ROUTE_TITLES` L65、`parseAssessmentStartSelection` L216、`parseAssessmentRecordsSelection` L255、`withAssessmentSelection` L316、`assessmentRefUpdate` L329、`assessmentRiskInputUpdate` L338；`apps/web/src/pages/assessment-response.css` | 新增范围解析、缺项标签与预填辅助；既有解析与写回语义不变 | 既有 URL 参数名与解析规则、旧地址别名、`WebContextV1` 结构与 `revision` 语义 |
| IP-10 | `apps/web/src/shared/page-shells/PageFrame.tsx`：`PageRegionKindV1` L7-19（`comparison` 取值为**来源 S01 + D-15**）、`PageRegionDescriptorV1` L29-31、`PageFramePropsV1` L38-45、`data-region-kind` L100 | 并列区以既有 `comparison` 区域种类声明 | 既有 12 种区域种类、`PageFrame` 的 h1 与七态骨架 |
| IP-11 | `apps/web/src/shell/ScopeRibbon.tsx`（**来源 S01 + D-06**，只作范围写入入口的上下文，不直接调用）、`apps/web/src/app/state.ts`：`WebContextV1` L14-19、`createRequestRevisionGuard` L221-262 | 范围切换后的迟到响应按既有守卫丢弃 | `WebContextV1` 结构、`revision` 语义、范围条组件契约 |
| IP-12 | `apps/web/test/ssr-shells.test.tsx`、`apps/web/test/routing-context-actions.test.ts`、`apps/web/test/design-system.test.tsx`、`apps/web/test/view-mode.test.tsx`、`apps/web/test/business-routes.test.ts`、`apps/web/test/browser/assessment-warning-response.spec.ts` | 修订既有断言以匹配新契约 | 断言仍只针对稳定可观察行为，不断言完整文案、字段顺序或 CSS |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 评估候选与启动向导（AS-S11 范围绑定与缺项种类、AS-S02 保持） | `PendingAssessmentPage.tsx`：`spatialScope` L39-44、`readPendingRiskCatalog` 调用 L55-67、`columns` L69-181、`Card title="候选口径"` L256 | 两类 `riskInputKind` 都传同一 `spatialScopeRef`；候选列显示范围内名称与「范围内／范围外」判定依据；把「当前页条目」与「范围内总量」两种口径分开表述；当页无条目但仍有 `nextCursor` 时保留续页入口并给出当页无范围内条目的说明；候选口径卡片改为陈述当前范围与口径 | 服务端范围过滤逻辑、分页游标语义、`PendingRiskItemView` 字段、既有列的登记事实 |
| IP-02 | 1.2 | 评估候选与启动向导（AS-S11 缺项种类） | 新增 `apps/web/src/components/MissingItemsNotice.tsx`；`PendingAssessmentPage.tsx` 新增缺项读区；`assessmentShared.tsx` 新增缺项标签映射 | 按 S01 D-14 契约实现 `kinds`／`state` 两个 props；标签映射集中到 `assessmentShared.tsx` 并复用 `assessmentResponseShared.tsx` 的 `MISSING_LABEL` 语义；缺项为空时不渲染该区；读取失败时该区独立失败 | 缺项种类的判定逻辑、7 类枚举配置、缺项文案之外的任何业务含义 |
| IP-03 | 1.3 | 评估必须并列最近一次评估结论与最新未确认预警（AS-S16、AS-S17） | 新增 `apps/web/src/components/ObservationCompare.tsx`；`PendingAssessmentPage.tsx` 新增并列区；`assessmentShared.tsx` 新增两侧视图装配 | 按 S01 D-14 契约实现 `previous`／`latest`／`state`；`previous` 侧取 `readAssessmentRecordCatalog({spatialScopeRef})` 首条并按需读 `readAssessmentRecord` 取冻结规则与权重版本；`latest` 侧取 `readWarningCatalog({spatialScopeRef})` 中第一条 `acknowledged === false`；两侧各自标注自己的矩阵版本，等级不放在同一刻度上；任一侧失败只在该侧闭合 | P/C、等级与矩阵落点的推导、预警排序语义、`WarningCatalogItemView` 字段、两侧之间的版本互借 |
| IP-04 | 1.4 | 运行与重评历史必须保持已成立事实（AS-S14 评估批次可回看） | 复用 S03 交付的 `apps/web/src/components/HistoryBatchList.tsx`（**来源 S03**，本变更不新建第二份）；`PendingAssessmentPage.tsx` 新增批次区 | 按 S01 D-14 契约实现 `items`（batchRef/kind/startedAt/state）／`activeRef`／`onSelect`／`state`；条目 1:1 取自 `readAssessmentRecordCatalog({spatialScopeRef})` 当前页；`state` 取服务端 `riskState`；新增可选字段 `riskInput`／`riskLevelOrdinal`／`matrixVersion`；选中条目进入该记录版本的精确详情；不与重评历史跨读面拼接 | 客户端聚合、跨页拼接、等级重算、批次与重评历史的合并 |
| IP-05 | 2.1 | 评估候选与启动向导（AS-S11、AS-S02、AS-S03 保持） | `AssessmentStartSection.tsx`：`pending` L724-750、`preparationMissingKinds` L807-808、缺项渲染 L1342-1349、`runnable` L838-846 | 候选目录两类输入都带范围引用；缺项区改为按读面返回的种类逐项呈现并复用 `MissingItemsNotice`；缺项为空时不显示缺项提示 | 既有范围选择语义与 URL 参数、`entry-context` 读取条件、确认原语与幂等身份、`prepareStartAssessment` 载荷 |
| IP-06 | 2.2 | 评估候选与启动向导（AS-S12 预填不替代用户决定、AS-S03 保持） | `AssessmentStartSection.tsx`：`reason` L603、`predecessors` L750-780、`ChangedInputPicker` L445-540、前驱选择 L1187-1215、原因选择 L1236-1249 | 重评入口在精确风险输入下预填：前驱＝该输入最近一条已登记记录；原因＝既有原因枚举默认；变化引用＝该记录登记的监测类 `changedInputRefs`；预填项在表单中标为可改写的候选，未确认不进入提交载荷 | 自动提交、自动选择最新监测、把冻结引用自动当作变化、确认失效规则、命令封装 |
| IP-07 | 2.3 | 评估候选与启动向导（AS-S13 补充证据引用来自既有资料段） | `AssessmentSourceFields.tsx`：`selectedSegment` L62-73、`addEvidence` L117-128、证据段下拉 L296-320 | 核对并保持资料段候选限定在当前空间范围内；证据段为空或不在范围内时不产出引用；补充证据引用的呈现标明来源版本与段定位 | 资料目录读取语义、`EvidenceReference` 结构、准备冻结载荷 |
| IP-08 | 2.4 | 运行与重评历史必须保持已成立事实（AS-S15 补充准备引用的辅助输入例外） | `AssessmentRunPage.tsx`：`canSupplement` L162-163、`draft` L165、`supplementRef` L171-174、补充准备输入框 L434-460 | 补充准备快照的标识与版本输入旁标注其为已登记辅助输入，并说明该例外只覆盖这两个字段、随补充准备选择读面交付到期；保留既有提交与确认边界 | 命令载荷结构、幂等身份、服务端复验、输入框既有的可编辑与失效行为 |
| IP-09 | 3.1 | 全部 Requirement 的单元与组件断言 | `apps/web/test/ssr-shells.test.tsx`、`routing-context-actions.test.ts`、`design-system.test.tsx`、`view-mode.test.tsx`、`business-routes.test.ts` | 新增或修订断言：两类候选都带范围引用、当页无范围条目仍保留续页入口、缺项区只出现读面给出的种类、并列两侧各自带版本且不共用刻度、批次条目 1:1 对应记录版本 | 断言对象仍为稳定可观察行为，不断言完整文案、字段顺序或 CSS |
| IP-10 | 3.2 | 全部 Requirement 的浏览器断言 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 修订范围绑定、缺项区、并列区与批次区的浏览器断言；保持既有零跨 origin、不请求原型目录与外部 CDN 的断言 | 不引入 Mock 后端、不以静态成功页替代真实读面、不断言完整文案 |
| IP-11 | 4.1 | 跨阶段契约衔接（无独立 Requirement） | `PendingAssessmentPage.tsx` 与 `assessmentShared.tsx` 的上下文读取 | 范围切换后按既有 `createRequestRevisionGuard` 丢弃迟到响应；页面不新增评估单元／工序选择器 | `WebContextV1` 结构、`revision` 语义、范围条契约（S01 D-06／D-07） |
| IP-12 | 4.2 | 结构与静态检查 | 全仓 | 运行类型、lint、格式与规格校验；核对 design 的跨阶段契约字段未被实现改写 | 受保护文件（`shell/*`、`theme/*`、`app/*`、`apps/api`、`apps/worker`、`packages/*`）不得修改 |

## 4. 调用与副作用顺序

- 范围切换（用户操作）：范围条（S01 D-06）发出 `WebContextActionV1` → `reduceWebContext` 原子替换并递增 `revision` → 页面以新 `WebContextV1.spatialScopeRef` 重读 → 候选目录、缺项说明、并列区、批次区各自发一次有界读取 → 旧范围的迟到响应按 `createRequestRevisionGuard` 与请求序列号丢弃。范围切换不产生写命令。
- 页面读取顺序：先取范围（读 `WebContextV1`），再按范围并行发起候选目录、入口上下文（缺项）、记录目录（批次与并列的评估侧）与预警目录读取。四处读取互不阻塞、互不掩盖失败；任一处失败只在该区闭合，其余区保留已获准正文。
- 并列区装配：记录目录首条 → 评估侧摘要（目录条目自带 P/C、等级、矩阵版本）→ 需要规则与权重版本时对该记录发一次 `readAssessmentRecord`；预警侧取预警目录中第一条 `acknowledged === false`。两侧版本标识分别渲染，不做跨侧计算。
- 重评预填（用户操作）：前驱目录读回后取首条 → 预填前驱、原因与变化引用候选 → 用户改写或删除 → 提交仍走既有 `ConfirmButton` 与 `prepareStartAssessment`；预填值未经确认不进入命令载荷，改写后旧确认失效。
- 待准备续办（用户操作）：运行页等待态 → 用户输入补充准备快照的标识与版本 → 既有 `prepareAssessmentPreparationResume` 提交 → 服务端复验该引用存在与授权；本变更只增加辅助输入标注，不改命令与确认。

## 5. Schema、状态与持久化落实

- 不新增或修改任何领域 Schema、数据库表、迁移或服务端契约；`apps/api`、`apps/worker`、`packages/*` 不改。
- 界面状态：沿用 `WebContextV1`（含 `spatialScopeRef` 与 `revision`）与既有 URL 选择参数；新增的只有页面内局部状态（缺项读态、并列两侧读态、批次选中项、预填候选标记），不引入新的全局状态容器，也不写入 URL 之外的持久化位置。
- 持久化：不新增本地存储键；既有账号级视图模式偏好由 S01 负责，本变更不触碰。
- 权限：客户端只呈现既有读面返回的可用性；所有读取与写入仍由服务端授权。缺项区、并列区与批次区都不得因为某一侧无权而伪造空集合或另一来源的结果。
- 事务与审计：本变更不新增写命令，既有统一确认原语、幂等身份与审计留痕保持不变。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 评估候选与启动向导／AS-S11 范围绑定与缺项种类 | IP-01、IP-02、IP-05 | `apps/web/test/routing-context-actions.test.ts`、`apps/web/test/ssr-shells.test.tsx` | 上下文含工程与评估单元；候选目录返回范围内与范围外条目 | 两类输入的候选请求都带同一范围引用；范围外条目不出现；当页为空但有游标时续页入口仍存在；缺项区只出现读面返回的种类，无缺项时不渲染该区 | `pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx` |
| 评估候选与启动向导／AS-S12 预填不替代用户决定、AS-S03 保持 | IP-06 | `apps/web/test/routing-context-actions.test.ts` | 精确风险输入存在前驱记录 | 前驱、原因与变化引用被预填为可改写候选；未确认时不进入提交载荷；改写后旧确认失效 | `pnpm test apps/web/test/routing-context-actions.test.ts` |
| 评估候选与启动向导／AS-S13 补充证据引用来自既有资料段 | IP-07 | `apps/web/test/routing-context-actions.test.ts` | 资料目录含当前空间内与空间外的资料段 | 只有当前空间内的已登记资料段可加入补充证据引用；不接受手写来源标识 | `pnpm test apps/web/test/routing-context-actions.test.ts` |
| 评估必须并列最近一次评估结论与最新未确认预警／AS-S16、AS-S17 | IP-03 | `apps/web/test/ssr-shells.test.tsx` | 记录目录与预警目录返回不同冻结版本；一侧读取失败 | 两侧各自标注自己的矩阵与规则权重版本；等级不在同一刻度上；失败侧只在本侧闭合，另一侧正文保留 | `pnpm test apps/web/test/ssr-shells.test.tsx` |
| 运行与重评历史／AS-S14 评估批次可回看 | IP-04 | `apps/web/test/ssr-shells.test.tsx` | 记录目录当前页返回多条记录 | 批次条目与记录目录条目一一对应；选中进入精确详情；不出现跨读面拼接条目 | `pnpm test apps/web/test/ssr-shells.test.tsx` |
| 运行与重评历史／AS-S15 补充准备引用的辅助输入例外 | IP-08 | `apps/web/test/routing-context-actions.test.ts` | 运行处于待准备且缺项含资料 | 补充准备快照输入标注为已登记辅助输入并说明例外范围与到期条件；提交载荷与既有结构一致 | `pnpm test apps/web/test/routing-context-actions.test.ts` |
| 既有 Requirement 不回归 | IP-09 | `apps/web/test`（重点 `business-routes.test.ts`、`design-system.test.tsx`、`view-mode.test.tsx`） | 既有注册表与令牌桩 | 导航条目、路由别名、简洁密度与停靠默认断言不变 | `pnpm test apps/web/test` |
| 全部 Requirement 的浏览器断言 | IP-10 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 真实 PostgreSQL、正式构建、HTTPS 会话 | 范围绑定、缺项区、并列区与批次区在真实浏览器可用；零跨 origin 请求 | `pnpm test:browser`（需实机宿主；不可用时保持未完成并由 S08 承接） |
| 结构与静态检查 | IP-11、IP-12 | 全仓 | 无 | 类型、lint、格式与规格校验通过 | `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate` |

## 7. 文件清单与升级条件

新增：

- `apps/web/src/components/MissingItemsNotice.tsx`
- `apps/web/src/components/ObservationCompare.tsx`
- 不新增 `apps/web/src/components/HistoryBatchList.tsx`：复用 S03 交付的同名文件，只追加可选字段（见下方升级条件）

修改：

- `apps/web/src/pages/PendingAssessmentPage.tsx`
- `apps/web/src/pages/AssessmentStartSection.tsx`
- `apps/web/src/pages/AssessmentSourceFields.tsx`
- `apps/web/src/pages/AssessmentRunPage.tsx`
- `apps/web/src/pages/assessmentShared.tsx`
- `apps/web/src/pages/assessment-response.css`（按需）
- `apps/web/test/routing-context-actions.test.ts`
- `apps/web/test/ssr-shells.test.tsx`
- `apps/web/test/browser/assessment-warning-response.spec.ts`

受保护（不得修改）：`apps/web/src/shell/*`、`apps/web/src/theme/*`、`apps/web/src/app/*`、`apps/web/src/shared/*`、`apps/api`、`apps/worker`、`packages/*`、路由与别名登记表、`openspec/specs/**`（主规格只由 delta 修订后归档）。

升级条件（命中任一项即升级，不在实现阶段自行补设计）：

- 需要改变既有权限呈现、统一确认原语、路由匹配或永久别名语义；
- 需要新增读面或写命令，或改动 `apps/api`、`apps/worker`、`packages/*`；
- 需要改变 S01 D-14 共享组件契约的既有字段语义，或需要重定义 S01 D-06／D-07 的上下文写入规则；
- 需要在评估页新增评估单元或工序选择器；
- S03 已在 `apps/web/src/components/HistoryBatchList.tsx` 之外的路径交付同名组件，或其字段语义与 S01 D-14 不一致；
- 评估记录目录的服务端默认排序与「最近一次」的表述不符；
- 浏览器验收宿主不可用且影响本变更结论；
- 需要新增依赖或改变基线 commit。
