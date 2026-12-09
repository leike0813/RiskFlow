# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph shell["S01 已交付（只引用，不重定义）"]
        SR["shell/ScopeRibbon.tsx<br/>D-06 范围条：工程/评估单元/本次工序唯一写入入口"]
        CTX["WebContextV1<br/>app/state.ts：spatialScopeRef"]
        PF["shared/page-shells/PageFrame.tsx<br/>D-15 新增 comparison 区域种类"]
    end
    subgraph s04["本变更 S04"]
        PAGE["pages/PendingAssessmentPage.tsx<br/>范围化评估页"]
        START["pages/AssessmentStartSection.tsx<br/>重评预填"]
        SRC["pages/AssessmentSourceFields.tsx<br/>补充证据引用范围限定"]
        RUN["pages/AssessmentRunPage.tsx<br/>补充准备辅助输入标注"]
        SHARED["pages/assessmentShared.tsx<br/>范围与选择辅助"]
    end
    subgraph components["共享组件（S01 D-14 契约，本变更实现）"]
        NOTICE["components/MissingItemsNotice.tsx<br/>kinds / state"]
        CMP["components/ObservationCompare.tsx<br/>previous / latest / state"]
        BATCH["components/HistoryBatchList.tsx<br/>items / activeRef / onSelect / state"]
    end
    subgraph reads["既有读面（不新增）"]
        R1["readPendingRiskCatalog L3160"]
        R2["readAssessmentEntryContext L3262"]
        R3["readAssessmentRecordCatalog L3325"]
        R4["readAssessmentRecord L3430"]
        R5["readWarningCatalog L3818"]
    end
    SR --> CTX
    CTX --> PAGE
    PAGE --> NOTICE
    PAGE --> CMP
    PAGE --> BATCH
    PAGE --> R1
    PAGE --> R3
    PAGE --> R5
    NOTICE --> R2
    CMP --> R3
    CMP --> R4
    CMP --> R5
    BATCH --> R3
    PF --> CMP
    START --> R3
    SRC --> R1
    RUN --> R3
    SHARED --> PAGE
```

评估域页面读取顺序与失败隔离：

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as 范围化评估页
    participant C as 待评估候选读面
    participant N as 缺项说明读面
    participant W as 预警目录读面
    U->>P: 在范围条切换评估单元
    P->>P: 读取 WebContextV1.spatialScopeRef
    P->>C: readPendingRiskCatalog(riskInputKind, spatialScopeRef)
    P->>N: readAssessmentEntryContext(projectRevisionRef, spatialScopeRef)
    P->>W: readWarningCatalog(spatialScopeRef)
    C-->>P: 范围内候选页（可能少于页大小）+ nextCursor
    N-->>P: preparationMissingKinds
    W-->>P: 预警页（按 occurred_at 倒序）
    Note over P,C: 任一读面失败只在该区闭合，其余区保留已获准正文
    Note over P,C: 范围切换后迟到的旧响应由既有请求序列号与 revision 守卫丢弃
```

## 方案与接口

### 复用与新增

- 复用既有读面与命令封装：`readPendingRiskCatalog`、`readAssessmentEntryContext`、`readAssessmentRecordCatalog`、`readAssessmentRecord`、`readWarningCatalog`（`apps/web/src/api/operations.ts`）。本变更不新增读面、不新增写命令、不新增服务端契约。
- 新增三个共享组件文件，实现 S01 D-14 共享组件契约表中归属 S04 的组件，props 与数据来源按该表固定，不重命名、不改数据来源：
  - `components/MissingItemsNotice.tsx`：props `kinds`、`state`；数据源 `readAssessmentEntryContext.preparationMissingKinds`。
  - `components/ObservationCompare.tsx`：props `previous`、`latest`、`state`；数据源为既有评估记录与预警读面的冻结版本。
  - `components/HistoryBatchList.tsx`：props `items`（batchRef/kind/startedAt/state）、`activeRef`、`onSelect`、`state`；数据源为既有评估记录目录读面。
- S01 D-14 表中归属 S04 的 `ResultTabs`（props `tabs`/`activeKey`/`onChange`）在本次范围内没有真实消费点：评估域的三个二级入口继续用既有 `components/SectionTabs.tsx`，本页不引入第二套页签。该组件留到 S05–S07 有真实消费点时再按同一契约实现，见「待办边界」。
- 复用既有页面与组件：`PendingAssessmentPage`、`AssessmentStartSection`、`AssessmentSourceFields`、`AssessmentRunPage`、`assessmentShared.tsx`、`assessmentResponseShared.tsx` 的 `FieldRow`／`NextPageButton`／`TechnicalDetails`、`Card`、`DataTable`、`StatusTag`、`RiskBadge`。

### 数据权威与不重算

- 评估结论侧的 P/C、等级与矩阵落点只来自 `readAssessmentRecordCatalog` 条目的 `likelihoodScore`／`consequenceScore`／`matrixPlot`；冻结的规则与权重版本只来自 `readAssessmentRecord` 的 `configurationRefs` 与 `matrixPlot.riskMatrixRef`。
- 预警侧只呈现 `readWarningCatalog` 条目自带的触发类型、预警等级、发生时刻与来源评估记录引用；预警的冻结阈值版本留在预警详情页读取，对照块不代读。
- 两侧版本不同时各自标注，不放在同一严重度刻度上比较；页面不做任何 P/C、等级或分带的重算。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 评估域的有效范围沿用页面既有选择语义：URL 的 `scope`/`scopeVersion` 优先，缺省时回退 `WebContextV1.spatialScopeRef`；本变更不新增范围写入入口，也不新增评估单元／工序选择器 | S01 D-06／D-07 定死范围条是三项范围的唯一界面写入入口且后续阶段只读 `WebContextV1`；但 S01 的风险三明确「评估页选择语义与 URL 参数不变」，改写既有 URL 范围参数会破坏 AS-R1 的旧地址保全。备选是把页面直接绑到上下文并删除既有范围参数，本变更不采用 | `PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx`、`assessmentShared.tsx` |
| D-02 | `readPendingRiskCatalog` 对两类 `riskInputKind` 都传同一 `spatialScopeRef`；页内出现「当前页条目」与「范围内总量」两种口径时只呈现前者 | 服务端 `#readPendingCatalog` 已在候选页之后按范围过滤，过滤后当页条目可能少于页大小而 `nextCursor` 仍指向下一页未过滤候选；把当页条数说成范围内总量是造假。备选是在客户端按范围二次过滤，会破坏分页语义并被 S01 D-14 的「禁止客户端聚合」覆盖 | `PendingAssessmentPage.tsx`、`AssessmentStartSection.tsx` |
| D-03 | 准备缺项只用 `MissingItemsNotice` 呈现 `preparationMissingKinds` 返回的种类；缺项为空时不渲染该区，读取失败时该区独立失败 | 服务端评估入口当前只产出 `scoring-configuration` 一种缺项，契约枚举有 7 类；只渲染一种会静默丢弃未来出现的种类。备选是按 7 类枚举硬编码文案映射，等于在页面复制服务端配置 | 新增 `components/MissingItemsNotice.tsx`、`assessmentShared.tsx`、`PendingAssessmentPage.tsx` |
| D-04 | 并列区用 `ObservationCompare`：`previous` 侧＝范围内最近一次评估结论，`latest` 侧＝范围内最新未确认预警；两侧各自带自己的冻结版本，失败互不掩盖 | S01 D-14 固定了该组件的 props 与「不重算 P/C、不混用矩阵或规则版本」的禁止项；B4 的「新旧观测与旧评估并列投影」不在本轮，两个既有读面已能给出两侧事实。备选是新增服务端并列投影，会越过本轮「先纯前端」的边界 | 新增 `components/ObservationCompare.tsx`、`PendingAssessmentPage.tsx` |
| D-05 | 评估批次用 `HistoryBatchList`，条目 1:1 取自 `readAssessmentRecordCatalog` 当前页，不与重评历史跨读面拼接；`state` 取服务端 `riskState` | S01 D-14 禁止该组件做客户端聚合与跨页拼接；评估域没有批次实体，评估记录版本是可回看的最小登记事实。条目扩展字段（风险输入、等级序、矩阵版本）按 D-14 允许的新增字段提供 | 新增 `components/HistoryBatchList.tsx`、`PendingAssessmentPage.tsx` |
| D-06 | 重评表单的预填只作候选：前驱取该精确风险输入的最近一条已登记记录，原因取既有原因枚举，变化引用取该记录登记的监测类变化引用；预填值可逐项改写或删除，未经用户确认不进入提交载荷 | 「重评由用户明确选择前驱、原因与真实变化引用」是既有要求，预填不得替代用户决定；预填值全部来自已登记事实，不做客户端推断。备选是自动选择最新监测快照，既有要求明确禁止 | `AssessmentStartSection.tsx`、`assessmentShared.tsx` |
| D-07 | 补充证据引用沿用 `AssessmentSourceFields` 的资料段选择路径，并确认其段候选限定在当前空间范围内；不新增选择面，也不接受手写来源标识 | 该能力已由既有实现交付（`AssessmentSourceFields.tsx:117-128`），本轮只核对与保持；B4 的补充准备选择读面属后端缺口 | `AssessmentSourceFields.tsx`（仅必要调整） |
| D-08 | 待准备续办的补充准备快照引用保留为已登记辅助输入：只覆盖该引用的标识与版本两个字段，页面标明辅助性质，提交仍由服务端复验该引用存在与授权；例外随 B4 的补充准备选择读面交付到期 | B4 落地前没有可选择的补充准备读面；UI-R1「业务表单不得要求输入内部 ID 或 JSON」与该例外存在张力，S01 的 `web/design-system` delta 已把「已登记辅助输入的例外及其到期条件」交给所属业务阶段规格记录，故例外写在本变更的 delta 中 | `AssessmentRunPage.tsx`、本变更的 `web/assessment-warning-and-response-ui` delta |
| D-09 | 文件所有权：本变更拥有 `apps/web/src/pages/{PendingAssessmentPage,AssessmentStartSection,AssessmentSourceFields,AssessmentRunPage,assessmentShared}.tsx` 与新增的三个共享组件文件；不修改 `shell/*`、`theme/*`、`app/*`、`apps/api`、`apps/worker`、`packages/*`；不新增依赖 | S01 D-16 已划定 `shell/*`、`theme/*`、`app/*` 的归属；本变更只在页面层与新组件层落地。S01 D-15 的 `comparison` 区域种类由 S01 提供，本变更只使用 | 本变更 |
| D-10 | 升级条件：需要改变既有权限呈现、确认原语、路由匹配或别名语义；需要新增读面或写命令；需要改动 `shell/*`、`theme/*`、`app/*`、服务端或契约包；需要改变 S01 D-14 共享组件契约的既有字段语义；需要引入新依赖；或记录目录服务端排序语义与「最近一次」的表述不符 | 超出已批准范围，必须回到讨论而不是在实现阶段自行补设计 | 本变更 |

## 跨阶段公共契约

本变更只引用 S01 已定死的契约，不重新定义：

- **范围写入与读取**（S01 D-06／D-07 与「上下文写入规则」）：范围条是工程、评估单元、本次工序的唯一界面写入入口；后续阶段不得在页面内新增这三项的选择器，只能读取 `WebContextV1`；切换范围经 `WebContextActionV1` 原子替换并递增 `revision`，页面按 `createRequestRevisionGuard` 丢弃迟到响应。
- **共享组件契约**（S01 D-14）：`MissingItemsNotice`（`kinds`／`state`）、`ObservationCompare`（`previous`／`latest`／`state`）、`HistoryBatchList`（`items`（batchRef/kind/startedAt/state）／`activeRef`／`onSelect`／`state`）的字段语义与数据来源固定；本变更只新增可选字段，不重命名、不删除既有字段。
- **页面区域种类**（S01 D-15）：`PageRegionKindV1` 已含 `comparison`，并列区以该区域种类声明，不新增区域种类。
- **模式与密度**（S01 D-08／D-09）：简洁模式令牌与信息分层沿用；隐藏内部编号时仍按 S01 的约定保留 `TechnicalDetails` 可展开入口。

本变更新增并对 S05–S08 生效的契约：并列区的两侧冻结版本口径（各自版本、不得混画）与批次条目的 1:1 记录版本映射规则，写在本变更的规格 delta 中，后续阶段只引用。

## 文件变化

新增：

- `apps/web/src/components/MissingItemsNotice.tsx`：准备缺项种类提示区，实现 S01 D-14 契约。
- `apps/web/src/components/ObservationCompare.tsx`：最近一次评估结论与最新未确认预警的并列区，实现 S01 D-14 契约。
- 复用 S03 交付的 `apps/web/src/components/HistoryBatchList.tsx`（来源 S03），只追加可选字段，不新建第二份。

修改：

- `apps/web/src/pages/PendingAssessmentPage.tsx`：范围绑定与范围化候选、缺项说明区、并列区、批次列表区。
- `apps/web/src/pages/AssessmentStartSection.tsx`：两类输入都传范围引用；缺项改为按读面返回种类呈现；重评预填。
- `apps/web/src/pages/AssessmentSourceFields.tsx`：确认并保持补充证据引用的范围限定（仅必要调整）。
- `apps/web/src/pages/AssessmentRunPage.tsx`：补充准备快照引用标注为已登记辅助输入，并保留既有提交与确认边界。
- `apps/web/src/pages/assessmentShared.tsx`：缺项种类标签、范围解析与预填辅助。
- `apps/web/src/pages/assessment-response.css`：并列区与批次列表的呈现样式（随实现所需最小改动）。

不修改：`apps/web/src/shell/*`、`apps/web/src/theme/*`、`apps/web/src/app/*`、`apps/api`、`apps/worker`、`packages/*`、既有路由与别名登记表。

文档漂移记录：主规格 `web/assessment-warning-and-response-ui` 的「评估候选与启动向导必须提交有限工作流」未描述范围绑定与缺项种类呈现，「运行与重评历史必须保持已成立事实」未描述批次回看与辅助输入例外，评估域也没有「最近一次评估结论与最新未确认预警并列」的条款。本变更在 delta 中补齐这三处，不改动处置域条款。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：`pnpm test apps/web/test`（重点 `ssr-shells.test.tsx`、`routing-context-actions.test.ts`、`design-system.test.tsx`、`view-mode.test.tsx`）。
- 规格结构：`pnpm openspec:validate` 与 `openspec validate simplify-04-assessment-scope-and-comparison --strict --no-interactive`。
- 浏览器规格：`apps/web/test/browser/assessment-warning-response.spec.ts` 的断言随本变更修订；`pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话，实机运行由 S08 承接，宿主不可用时保持未完成。
- 风险一：候选目录按范围过滤发生在候选页之后，当页可能为空但仍有游标。缓解：页面显式区分当页与范围总量，并在当页无条目时保留续页入口；不得用「范围内无待评估风险」这类结论覆盖空页。
- 风险二：两侧并列易被实现成统一严重度对比。缓解：D-04 与规格同时固定「各自版本、不得混画」，组件按两列独立呈现各自版本标识。
- 风险三：预填被实现成自动提交或自动采用最新监测。缓解：预填只写表单初值，提交载荷仍只取用户确认后的引用；既有 AS-S03 的确认失效规则不变。
- 风险四：`HistoryBatchList` 由 S03 实现、本变更复用并追加可选字段；若 S03 未按 S01 D-14 契约交付，按升级条件处理，不新建第二份。
- 风险五：内部标识例外被后续阶段误当成通用许可。缓解：例外只写在 `web/assessment-warning-and-response-ui` 的 delta 中，并写明到期条件与承接位置；`web/design-system` 不改。

## 待办边界

- `ResultTabs`（S01 D-14 契约表中归属 S04）在本轮没有真实消费点，不实现；由 S05–S07 中第一个需要结果页签的阶段按同一契约实现，或在本变更的 apply 阶段确认无消费点后正式结转。
- `HistoryBatchList` 的实现位置需在 apply 前与 S03 核对：若 S03 已交付该组件，本变更复用其文件与符号（标注「来源 S03」）；若 S03 尚未交付，则按 S01 D-14 契约在 `apps/web/src/components/HistoryBatchList.tsx` 实现。两种情况都不得出现两份不同字段的同名组件。
- 评估记录目录的服务端默认排序未在本轮定位到实现位置（见调查未知项 3）。若 apply 前核对发现排序语义与「最近一次」的表述不符，按 D-10 升级，不在客户端重排。
- B4 的补充准备选择读面、新旧观测并列投影与按范围批量启动落地后，按其规格替换 D-08 的辅助输入例外与本变更的相关呈现。
