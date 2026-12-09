# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph shell["壳层（S01 已交付，本变更只读）"]
        RIB["ScopeRibbon：工程 / 评估单元 / 本次工序（唯一范围写入口）"]
        CTX["WebContextV1（app/state.ts）"]
    end
    subgraph read["识别读面（本变更）"]
        SCOPE["ScopedIdentificationPage（/identification/records）"]
        BATCH["HistoryBatchList：本次批次 / 历史批次"]
        CARD["RiskCard：风险事件摘要 · 工序 · 验收方式 · 置信度 · 当前效力"]
        DETAIL["RiskDetailDrawer：识别侧正文 + 精确地址链接"]
        EXCERPT["ExcerptDrawer：定位摘要 / 固定脱敏"]
        AUX["TechnicalDetails：内部编号与版本（可复制）"]
    end
    subgraph facts["既有读面与组件（不新建事实源）"]
        RL["listRiskRecords（record-catalog）"]
        RR["listIdentificationRuns（run-list）"]
        RD["readRiskRecord（record-read）"]
        EV["EvidenceProvider / readEvidenceAccess"]
    end
    subgraph keep["保持不变的承载"]
        RUNS["/identification：识别任务（运行列表）"]
        FULL["/identification/records/:recordId：完整详情（下游目录 + tab=trace）"]
    end
    RIB --> CTX --> SCOPE
    SCOPE --> BATCH
    SCOPE --> CARD
    CARD --> DETAIL
    DETAIL --> EXCERPT
    SCOPE --> AUX
    BATCH --> RR
    SCOPE --> RL
    DETAIL --> RD
    EXCERPT --> EV
    SCOPE -.->|"精确地址链接"| FULL
    RUNS -.->|"批次条目跳范围化读面"| SCOPE
```

范围化读面只做三件事：按当前范围与所选批次读既有事实、把识别侧正文与依据放进侧滑、把内部编号收进可复制的辅助详情。识别步骤、评估口径与服务端契约都不动。

## 方案与接口

### 复用为主

- 范围三元组沿用 `WebContextV1`（`apps/web/src/app/state.ts:14`）与 `useEngineering().context`（`apps/web/src/api/engineering.ts:31`）。页面只读，不新增上下文容器，也不新增工程、评估单元或工序的选择器；范围条是唯一写入口（引用 S01 D-06、D-07 的上下文写入规则）。
- 清单读面沿用 `listRiskRecords`（`apps/web/src/api/operations.ts:2338`），批次读面沿用 `listIdentificationRuns`（`apps/web/src/api/operations.ts:2007`），详情沿用 `readRiskRecord`（`:2436`）。不新增查询分支、不新增后端契约。
- 依据读取沿用 `readEvidenceAccess` 与 `EvidenceProvider` 的三态（`apps/web/src/components/EvidenceDrawer.tsx:57`）。把读取与状态收敛成可复用的 `useEvidenceAccess(target)`，既有证据抽屉与新增依据抽屉共用同一实现，不复制第二份读取逻辑。
- 辅助详情沿用 `TechnicalDetails`（`apps/web/src/components/TechnicalDetails.tsx:5`）与 `ViewDisclosure`（`apps/web/src/components/ViewDisclosure.tsx:6`），不新造可复制控件。
- 识别域标签沿用 `identificationShared.tsx` 的 `STAGE_LABEL`、`RUN_STATUS_LABEL`、`RunStatusTag`、`ACCEPTANCE_KIND_LABEL`、`processNodeLabel`；四个二级入口与六条规范地址（`identificationTabs`、`IDENTIFICATION_ROUTE_TITLES`）保持不变。

### 新增与拆分

- 新增范围化识别读面组件 `ScopedIdentificationPage`，承载在既有规范地址 `/identification/records`（`apps/web/src/app/business-routes.ts:211` 的 `business.identification.records`），路由与别名表不动，不新增第七条规范地址。
- `RiskRecordListPage.tsx` 改为该读面的承载：删除页面内工序节点下拉（现状 `apps/web/src/pages/RiskRecordListPage.tsx:167`），工序条件改为只读 `context.processNodeId`；验收方式筛选保留在页面内（它不是范围三元组）。
- 新增共享组件 `RiskCard`、`RiskDetailDrawer`、`ExcerptDrawer`、`HistoryBatchList`，字段语义按 S01 D-14 的共享组件契约表实现（实现阶段归属本变更，见 D-08）。
- 把 `RiskDetailPage.tsx` 的识别侧正文（七字段与信封）抽成共享组件，识别侧正文只有一份事实，完整详情页与抽屉共用；下游目录、`tab=trace` 与版本写回仍属完整详情页。

### 关键交互顺序

```mermaid
sequenceDiagram
    participant U as 用户
    participant P as ScopedIdentificationPage
    participant C as WebContextV1
    participant Q as 识别读面
    participant D as RiskDetailDrawer
    participant E as ExcerptDrawer
    U->>P: 在范围条选择评估单元或本次工序
    P->>C: 只读 context（projectId / spatialScopeRef / processNodeId / revision）
    P->>Q: listRiskRecords(processNodeId, identificationRunRef, cursor)
    Q-->>P: 风险记录条目或七态之一
    U->>P: 点击风险卡片
    P->>D: 打开（subject = 卡片精确引用），记录 returnFocus
    D->>Q: readRiskRecord(精确版本)
    Q-->>D: 识别侧正文（不含评估域）
    U->>D: 打开依据入口
    D->>E: 打开（target = EvidenceTarget）
    E->>Q: readEvidenceAccess（与既有证据抽屉同一读面）
    Q-->>E: 定位摘要 / 固定脱敏 / 失败
    U->>E: 关闭
    E-->>D: 归还焦点
    U->>D: 关闭
    D-->>P: 归还焦点到原卡片
    Note over P,C: 范围变化递增 revision，迟到响应按 createRequestRevisionGuard 丢弃
```

失败路径：范围或批次切换后到达的旧响应一律丢弃；读面失败沿既有七态呈现结构化错误与重试；无授权沿既有权限骨架呈现，不泄露条目数量或标识。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 识别读面只读 `useEngineering().context`；删除 `RiskRecordListPage.tsx:167` 的页面内工序节点下拉 | S01 D-06、D-07 已把范围条定为工程、评估单元与工序的唯一界面写入口；备选是保留页面内选择器，会出现两个范围真相 | 范围化读面、风险清单、壳层契约 |
| D-02 | 清单只用读面支持的收窄条件：工序节点取 `context.processNodeId`，批次取所选 `identificationRunRef`；`spatialScopeRef` 不参与过滤，评估单元只作阅读范围呈现 | `risk-identification.record-catalog` 输入 schema 只有 `processNodeId`、`acceptanceKind`、`identificationRunRef`（`packages/contracts/src/ports/index.ts:5291`）；备选是客户端按单元归组，属于伪造收窄 | 清单请求参数、范围条文案 |
| D-03 | 范围化读面承载在既有 `/identification/records`，不新增规范地址与别名 | 「四个二级入口与六条规范地址」是既有契约；备选是新开路径，会连带改 `跨页深链必须使用领域标识` 与路由表 | 路由注册、识别域标题常量 |
| D-04 | 批次即识别运行；「本次批次」= 读面给出的工程级最近一次识别运行，「历史批次」= 其余；批次选择是页面局部状态，不写 URL、不写 `WebContextV1` | 运行目录读面没有工序或单元过滤（`packages/contracts/src/ports/index.ts:5277`），只能按工程级顺序分组；备选是把批次塞进范围三元组，会破坏 S01 的上下文语义 | 批次列表、清单请求参数 |
| D-05 | 识别侧正文由 `RiskDetailDrawer` 承载；完整详情页 `/identification/records/:recordId`（含下游目录与 `tab=trace`）保留，抽屉给出该精确地址链接；识别侧正文抽成共享组件供两处复用 | 既要侧滑阅读，又要保住深链与评估域下游目录；备选是把详情整体搬进抽屉，会让「风险列表 → 精确风险详情」的深链失效并复制下游查询 | 抽屉、详情页、追溯 |
| D-06 | 从 `EvidenceDrawer.tsx` 抽出 `useEvidenceAccess(target)`（读取与三态），既有证据抽屉与新增 `ExcerptDrawer` 共用；任何授权状态下不呈现段正文原文 | 既有抽屉已实现脱敏两态与「无来源版本不取数」（`EvidenceDrawer.tsx:128`、`:179`）；备选是复制一份读取，会让两态漂移 | 证据抽屉、依据抽屉 |
| D-07 | 内部编号、精确版本与工序节点标识只出现在 `TechnicalDetails` 辅助详情并可复制；简洁模式隐藏时保留展开入口 | S01 的模式语义契约要求隐藏的内部事实必须留在 `TechnicalDetails` 与 `ViewDisclosure`；备选是直接隐藏，等于删除事实 | 风险清单、批次列表、识别侧详情 |
| D-08 | S01 固定字段不可改名或删除；本变更只追加：`RiskCard` 加 `processNodeName`、`acceptanceKind`、`confidence`、`superseded`；`RiskDetailDrawer` 加 `recordRef`、`onOpenFullDetail`；`ExcerptDrawer` 加 `title`；`HistoryBatchList` 加 `currentRef` | S01 D-14 允许后续阶段新增字段；识别侧卡片没有风险等级事实，`level` 传 `undefined`，不得由前端推算 | 四个共享组件 |
| D-09 | 打开抽屉时记录触发元素，关闭后按 `returnFocus` 归还焦点；范围变化按 `revision` 丢弃迟到响应（`createRequestRevisionGuard`，`apps/web/src/app/state.ts:221`） | 「关闭后回到原卡片与原范围」是可观察行为；备选是关闭即卸载抽屉而不还焦点，会让键盘用户丢失位置 | 抽屉、焦点管理、读面竞态 |
| D-10 | 文件所有权：本变更拥有 `apps/web/src/pages/identification/*`、`apps/web/src/pages/Identification*`、`RiskRecordListPage.tsx`、`RiskDetailPage.tsx`、`RiskTraceSection.tsx`、`identificationShared.tsx`、`apps/web/src/components/{RiskCard,RiskDetailDrawer,ExcerptDrawer,HistoryBatchList,EvidenceDrawer}.tsx` 及对应测试；不改 `shell/*`、`theme/*`、`app/routes.ts`、`app/business-routes.ts`、`packages/*`、`apps/api`、`apps/worker` | 壳层与路由由 S01 拥有，串行实施避免冲突；本变更不需要新地址，故不碰路由表 | 本变更 |
| D-11 | 七态沿用 `usePageQuery` 与 `PageStateView`；空态只给已登记的真实下一步，不伪造条目、不把当前页条数当作范围总量 | 既有一致性要求（识别域既有空、加载、异常、权限骨架要求）；备选是自建状态机会出现第二套状态机 | 读面、批次列表 |
| D-12 | 升级条件：需要改动 S01 共享组件的固定字段或上下文写入规则；需要新增读面或写命令；需要新增规范地址或别名；需要按评估单元过滤而服务端没有对应条件；需要改动识别与评估步骤、Schema、持久化或权限判定 | 超出本阶段范围，必须回到讨论而不是自行补设计 | 本变更 |

## 跨阶段公共契约

本变更只引用 S01 已定死的契约，不重新定义：

- S01 D-06、D-07 的上下文写入规则：范围条是工程、评估单元、本次工序的唯一界面写入口；页面只读 `WebContextV1`。
- S01 D-14 与「共享组件契约」表：`RiskCard`、`RiskDetailDrawer`、`ExcerptDrawer`、`HistoryBatchList` 的必备字段语义与禁止项（不得客户端聚合、不得暴露内部 ID 为主标题、不得呈现段正文原文、不得关闭后丢失原范围、不得客户端重算）。
- S01 D-04、D-05：导航分组与路由别名表不变，本变更不新增条目位与路径。
- S01 D-02：未交付承载不渲染入口；本变更不新增任何入口位。

本变更对共享组件只追加字段（D-08），不重命名、不删除既有字段。规格修订归属上，识别域的「工序模型只读边界」仍归 S02，本变更不触碰该 Requirement。

## 文件变化

新增：

- `apps/web/src/pages/identification/ScopedIdentificationPage.tsx`：范围化识别读面（范围读取、批次列表、清单、抽屉编排）。
- `apps/web/src/pages/identification/ScopedIdentificationPage.css`：读面与抽屉的局部样式。
- `apps/web/src/components/RiskCard.tsx`：风险卡片（D-08 字段）。
- `apps/web/src/components/RiskDetailDrawer.tsx`：识别侧详情抽屉。
- `apps/web/src/components/ExcerptDrawer.tsx`：依据抽屉。
- `apps/web/src/components/HistoryBatchList.tsx`：批次列表（本次与历史）。
- `apps/web/test/identification-scope.test.tsx`：范围读数、批次选择、抽屉开关与焦点归还的组件断言。

修改：

- `apps/web/src/pages/RiskRecordListPage.tsx`：改为范围化读面承载，移除页面内工序节点下拉。
- `apps/web/src/pages/RiskDetailPage.tsx`：抽出识别侧正文为共享组件，完整详情与下游目录保持。
- `apps/web/src/pages/IdentificationRunsPage.tsx`：批次条目指向范围化读面。
- `apps/web/src/pages/identificationShared.tsx`：批次与范围文案。
- `apps/web/src/components/EvidenceDrawer.tsx`：抽出并导出 `useEvidenceAccess`。
- `apps/web/test/browser/identification-review.spec.ts`：批次分组、抽屉开关、依据脱敏与返回原位的浏览器断言。

不修改：`apps/web/src/app/routes.ts`、`apps/web/src/app/business-routes.ts`、`shell/*`、`theme/*`、`packages/*`、`apps/api`、`apps/worker`。

文档漂移：识别域四个二级入口与六条规范地址（`openspec/specs/web/identification-and-review-ui/spec.md` 的「识别与复核页面必须只经既有 HTTP 面取得业务事实」）保持不变，本变更未发现该规格与代码不一致之处。

## 验证与风险

- 类型与静态检查：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- 单元与组件测试：`pnpm test apps/web/test/identification-scope.test.tsx`（新增），并复核既有 `pnpm test apps/web/test/business-routes.test.ts`（地址与别名不变）、`pnpm test apps/web/test/ssr-shells.test.tsx`（壳层与页面结构未破坏）。
- 规格结构：`pnpm openspec:validate`。
- 浏览器规格：`pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本变更只修订断言，实机运行由 S08 承接，宿主不可用时保持未完成。
- 风险一：移除页面内工序选择器后，用户在 S01 范围条落地前无法在页面上改工序。缓解：本变更在 S01 之后实施；实施顺序由 S01 → S02 → S03 的既有链路保证。
- 风险二：抽屉与完整详情页共用识别侧正文时出现两份事实。缓解：识别侧正文抽成单一共享组件，详情页与抽屉都只渲染它（IP-06）。
- 风险三：按批次收窄后翻页游标与批次条件脱节。缓解：批次或工序变化即回到首屏，沿既有 `resetPaging` 语义。
- 风险四：评估单元无法收窄被误读为缺陷。缓解：界面如实说明清单未按该单元收窄（delta 场景「评估单元不伪造收窄」）。
- 风险五：既有浏览器断言依赖风险记录表格结构。缓解：断言改为按稳定可观察行为（抽屉、批次分组、焦点返回）修订，不断言完整文案与字段顺序。

## 待办边界

- 识别启动入口、按单元 × 工序范围启动识别、未覆盖工序投影随 B2、B3 落地后另开 change；本变更不预留入口、不造假状态。
- 误识别纠正保持待定，本变更不实现、不出现「待定」标签。
- 评估单元级收窄、评估域按范围呈现与新旧并列归 S04；处置与助手会话归 S05、S06。
- 实机浏览器证据（真实 Chromium 下的抽屉焦点返回、批次回看、缩放与键盘可达）由 S08 承接。
