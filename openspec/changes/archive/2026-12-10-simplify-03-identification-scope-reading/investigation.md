# 调查依据

## 当前事实与复用选择

调查方式：只读静态阅读（文件读取与检索）。本轮未运行构建、测试、OpenSpec CLI 校验或编排脚本；下述行号取自 base commit `9f2ecbedc6e21cc47e42d114816dd948137da182` 的工作树。

### 识别域现有读面

| 事实 | 位置 | 对本方案的影响 |
| --- | --- | --- |
| 风险记录目录页有页面内工序节点下拉（`aria-label="按工序节点筛选"`），选项只来自已读到的目录结果 | `apps/web/src/pages/RiskRecordListPage.tsx:167`（筛选 select）、`:94`（`processNodeId` 状态）、`:96`（工序选项来源注释） | 与 S01 D-06「范围条是工程、评估单元、本次工序的唯一界面写入入口」冲突，须移除 |
| 目录读面请求参数为 `cursor`、`processNodeId`、`acceptanceKind`，无空间范围条件 | `apps/web/src/api/operations.ts:2338`（`listRiskRecords`） | 评估单元无法作为清单过滤条件 |
| 服务端 `risk-identification.record-catalog` 输入 schema 同样只有 `cursor`、`pageSize`、`recordRefs`、`processNodeId`、`acceptanceKind`、`identificationRunRef` | `packages/contracts/src/ports/index.ts:5291` | 确认单元收窄是服务端缺口，不在前端补 |
| 目录条目与详情视图都没有空间范围字段（只有 `processNodeId`、`processNodeName`） | `apps/web/src/api/operations.ts:2323`（`RiskRecordCatalogItemView`）、`:2403`（`RiskRecordDetailView`） | 识别记录本身不携带评估单元，无法在客户端按单元归组 |
| 运行目录读面参数只有 `cursor` 与 `status` | `apps/web/src/api/operations.ts:2007`（`listIdentificationRuns`）、`packages/contracts/src/ports/index.ts:5277` | 批次不能按工序或单元过滤，「本次批次」只能按读面给出的工程级最近一次运行判定 |
| 运行详情与记录详情都按精确版本读取 | `apps/web/src/api/operations.ts:2220`（`readIdentificationRun`）、`:2436`（`readRiskRecord`） | 抽屉承载可直接复用同一读取，不新增查询分支 |
| 目录读面支持 `identificationRunRef` 过滤 | `apps/web/src/api/operations.ts:2344`（options.identificationRunRef）、`packages/contracts/src/ports/index.ts:5298` | 「本次与历史批次」可由批次选择真实收窄清单，不需要新读面 |
| 既有识别页地址与承载 | `apps/web/src/app/business-routes.ts:191`（`identification.root` → `IdentificationRunsPage`）、`:211`（`business.identification.records` → `RiskRecordListPage`）、`:221`（`business.identification.recordsparam` → `RiskDetailPage`） | 范围化读面可承载在既有地址上，不新增规范地址 |
| 识别域四个二级入口与六条规范地址是既有契约 | `apps/web/src/pages/identificationShared.tsx:4`（`identificationTabs`）、`:15`（`IDENTIFICATION_ROUTE_TITLES`） | 不改这两份常量即保持入口与地址不变 |

### 可复用的既有组件与契约

- 证据抽屉已实现「定位摘要 / 固定脱敏 / 失败」三态与「无来源版本引用不取数」：`apps/web/src/components/EvidenceDrawer.tsx:57`（`EvidenceProvider`）、`:39`（`useEvidence`）、`:21`（`EvidenceTarget`）、`:86`（`readEvidenceAccess` 调用）、`:128`（`withoutSourceRef` 分支）、`:179`（脱敏文案）、`:193`（章节路径与资料版本呈现）。
- 辅助详情与按需展开已存在：`apps/web/src/components/TechnicalDetails.tsx:5`（可复制条目）、`apps/web/src/components/ViewDisclosure.tsx:6`（按模式展开）。
- 识别域共用标签与页签：`apps/web/src/pages/identificationShared.tsx:31`（阶段）、`:45`（运行状态）、`:73`（`RunStatusTag`）、`:78`（验收方式）、`:98`（`processNodeLabel`）。
- 范围三元组只读入口：`apps/web/src/api/engineering.ts:31`（`EngineeringContextValue.context: WebContextV1`）、`apps/web/src/app/state.ts:14`（`WebContextV1` 含 `projectId`、`spatialScopeRef`、`processNodeId`、`revision`）、`:112`（`reduceWebContext`）、`:221`（`createRequestRevisionGuard`）。工程读面 `readEngineeringContext` 返回 `spatialScopes` 但没有工序列表（`apps/web/src/api/operations.ts:188`），因此页面不需要也不应自建工序选项全集。
- 风险记录详情正文已成型：`apps/web/src/pages/RiskDetailPage.tsx:266`（`RiskDetailContent`）、`:40`（`RiskDownstream` 下游目录）、`:375`（七态 `PageStateView`）、`:442`（证据段定位）、`:608`（`TechnicalDetails`）；追溯在 `apps/web/src/pages/RiskTraceSection.tsx:58`。
- S01 已固定跨阶段公共契约（`openspec/changes/simplify-01-shell-scope-and-view-modes/design.md`）：D-06 范围条 props 与位置、D-07 范围条不新增读面、D-14 共享组件契约字段不可改名或删除；共享组件契约表中 `RiskCard`、`RiskDetailDrawer`、`ExcerptDrawer`、`HistoryBatchList` 的必备字段已给出。本阶段只引用并追加字段。

### 现状阅读路径

```mermaid
flowchart LR
    U["用户"] --> A["/identification（识别任务）"]
    U --> B["/identification/records（风险记录）"]
    U --> C["/identification/records/:recordId（详情）"]
    A --> A1["listIdentificationRuns：按时间平铺，无本次/历史分组"]
    B --> B1["listRiskRecords：全工程分页"]
    B1 --> B2["页面内工序节点下拉（与范围条重复）"]
    B --> C
    C --> C1["readRiskRecord：精确版本"]
    C --> C2["证据抽屉：定位与脱敏两态"]
    C --> C3["下游目录：评估/预警/处置"]
    C3 -.->|"识别侧不需要"| R["评估域"]
```

来源：上表所列文件与行号。已核实：页面之间的链接、查询参数与承载关系。未知：服务端运行目录的实际排序实现（`apps/api/src/http.ts:1307` 只做分支映射，排序在模块侧），因此本阶段按「读面给出的顺序」表述，不在客户端重排。

## 能力缺口与证据

| 缺口 | 证据 | 本变更是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 识别记录目录不支持按评估单元（空间范围）过滤 | `packages/contracts/src/ports/index.ts:5291`；`apps/web/src/api/operations.ts:2338`；条目与详情视图无空间范围字段（`:2323`、`:2403`） | 不依赖：本阶段以「如实说明未按单元收窄」交付，不伪造单元收窄结果 | 后端单列清单 B2（单元 × 工序关联与收窄投影）；本 change 的范围外清单 |
| 没有单元 × 工序关联实体，无法判定「本次工序」与「本次批次」的覆盖关系 | 已批准计划「后端单列清单」B2；`packages/contracts/src/ports/index.ts` 无该关联契约 | 不依赖：批次按工程级最近一次运行判定 | B2 |
| 按（单元, 工序）范围启动识别、未覆盖工序、现场核实提问、误识别纠正无实体与命令 | 已批准计划 B3；`packages/contracts/src/ports/index.ts:1788` 一带识别计划只收输入快照 | 不依赖：本阶段不提供识别启动入口，也不呈现未覆盖工序 | B3；误识别纠正保持待定 |
| 运行目录不能按工序或单元过滤 | `packages/contracts/src/ports/index.ts:5277` | 不依赖：批次按工程级读面顺序分组 | B2 落地后可细化 |
| 识别侧没有风险等级事实 | 风险记录视图无等级字段（`apps/web/src/api/operations.ts:2403`），等级属评估域 | 不依赖：识别卡片不渲染等级 | 评估域（归 S04） |

## 影响方案的未知项与实验

本轮不需要实跑实验：交付边界由既有读面参数决定，缺口已由契约 schema 与客户端读面代码双重确认。

未运行、未验证的检查（如实标注）：本轮未运行 `pnpm typecheck`、`pnpm test`、`pnpm test:browser` 与 `openspec validate`；行号与参数以 base commit 的工作树静态阅读为准，实施阶段须以实际命令结果为准。浏览器实机证据由 S08 承接。

## 结论与承接

- 范围化识别读面可完全落在既有读面上：工序用 `processNodeId`、批次用 `identificationRunRef` 收窄，范围三元组只读 `WebContextV1`，页面内工序下拉移除。
- 评估单元收窄在服务端落地前不交付，界面如实说明，不由前端拼装伪收窄；该缺口转入 proposal 的范围外清单。
- 详情与依据改由侧滑承载后，既有精确详情地址、下游目录与 `tab=trace` 保持可达，识别侧正文不被评估域内容污染。
- 本阶段不触碰识别与评估步骤、Schema、持久化与权限判定；剩余实机证据（真实浏览器下的抽屉焦点返回、批次回看）由 S08 承接。
