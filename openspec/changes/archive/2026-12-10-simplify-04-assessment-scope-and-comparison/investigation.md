# 调查依据

## 当前事实与复用选择

### 证据等级说明

本轮只做只读检索与文件阅读，未运行构建、测试、服务或浏览器验收。除 OpenSpec CLI 的 `status` 与 `validate`（只读）外，所有结论均为**静态阅读**所得；标注「已核实」的仅指代码路径与调用关系在文本上成立，不表示运行时已验证。

### 评估域当前读取路径（静态阅读，已核实关系）

```mermaid
flowchart TB
    subgraph page["apps/web/src/pages"]
        P["PendingAssessmentPage.tsx<br/>L30 PendingAssessmentPage"]
        S["AssessmentStartSection.tsx<br/>L571 AssessmentStartSection"]
        F["AssessmentSourceFields.tsx<br/>L19 AssessmentSourceFields"]
        R["AssessmentRunPage.tsx<br/>L56 AssessmentRunPage"]
        RS["AssessmentRecordsPage.tsx<br/>L39 AssessmentRecordsPage"]
    end
    subgraph api["apps/web/src/api/operations.ts"]
        O1["L3160 readPendingRiskCatalog"]
        O2["L3262 readAssessmentEntryContext<br/>L3308 preparationMissingKinds"]
        O3["L3325 readAssessmentRecordCatalog"]
        O4["L3371 readReassessmentHistory"]
        O5["L3430 readAssessmentRecord"]
        O6["L3818 readWarningCatalog"]
        O7["L3548 prepareAssessmentPreparationResume<br/>L3554 supplementPreparationRef"]
        O8["L4807 prepareStartAssessment<br/>L4794 supplementaryEvidenceReferences"]
    end
    subgraph server["packages/adapters/src"]
        E1["postgres-risk-assessment-engine.ts<br/>L5089 #readPendingCatalog<br/>范围过滤在候选页之后"]
        E2["postgres-warning-lifecycle-adapter.ts<br/>L3411 #readableScopeIds<br/>L3442 #readWarningCatalog"]
    end
    P --> O1
    S --> O1
    S --> O2
    S --> O3
    S --> O8
    F --> O8
    R --> O7
    RS --> O3
    RS --> O4
    O1 --> E1
    O6 --> E2
    O3 --> E1
    O4 --> E1
```

来源：上表所有行号为 base commit `9f2ecbedc6e21cc47e42d114816dd948137da182` 上的静态阅读结果。未知环节：候选目录与记录目录在真实数据库上的分页与排序行为未实跑核对。

### 事实 1：待评估候选按范围过滤由服务端完成，但前端只对一类输入传范围

- `readPendingRiskCatalog`（`apps/web/src/api/operations.ts:3160`）对两类 `riskInputKind` 都接受可选 `spatialScopeRef`；端口契约 `packages/contracts/src/ports/index.ts:5805-5819` 中 `risk-record` 分支的 `spatialScopeRef` 为可选，`external-risk-event` 分支为必填。
- 服务端 `#readPendingCatalog`（`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts:5089`）在拿到候选页之后，按 `candidate.spatialScopeRefs` 与请求范围的版本做过滤（该过滤同时作用于两类输入）。
- 现状：`PendingAssessmentPage.tsx:55-67` 只在 `riskInputKind === "external-risk-event"` 时传 `spatialScopeRef`；`AssessmentStartSection.tsx:724-750` 同样只对外部事件分支传范围，注释写明「标准化风险记录的空间可选，不因选了空间就少列」。
- 结论：范围过滤能力已存在于服务端与契约，前端缺的是「两类输入都传同一范围引用」这一接线，**无需服务端改动**。

### 事实 2：范围过滤发生在候选页之后，当页条数不等于范围内总量

- `#readPendingCatalog` 先取一页候选（`pageSize` 默认 50），再逐条按范围过滤，因此返回的 `items` 可能少于请求页大小，而 `nextCursor` 仍指向下一页未过滤候选。
- `usePageQuery`（`apps/web/src/api/engineering.ts:109`）不会产出 `empty` 态；`PendingAssessmentPage.tsx:192-249` 在条目为空时仍渲染表格与 `NextPageButton`（`apps/web/src/pages/assessmentResponseShared.tsx:190`），没有面向用户的空态说明。
- 结论：范围化呈现必须显式区分「当前页条目」与「范围内总量」，并在当页无条目但仍有游标时保留续页入口。

### 事实 3：准备缺项只有启动表单在读，且只渲染一种缺项

- `readAssessmentEntryContext`（`apps/web/src/api/operations.ts:3262`）返回 `preparationMissingKinds`（映射在 `:3308`），契约枚举 `BusinessPreparationMissingKindSchema`（`packages/contracts/src/ports/index.ts:883`）共 7 类。
- 服务端评估入口上下文当前只会产出 `"scoring-configuration"` 一种缺项（`postgres-risk-assessment-engine.ts:5417-5443`），为空表示无缺项。
- 现状：`AssessmentStartSection.tsx:807-808` 读取该字段，但 `:1342-1349` 只渲染「评分配置待准备」一句与一个重查按钮，其余种类（若将来出现）被静默丢弃；缺项事实没有独立呈现区。
- 结论：缺项说明可以只做前端接线，但呈现必须按读面返回的种类逐项列出，不得伪造、不得静默丢弃。

### 事实 4：最近一次评估结论与最新未确认预警可由两个既有读面分别取得

- 评估侧：`readAssessmentRecordCatalog`（`operations.ts:3325`）支持 `spatialScopeRef`、`riskInput`、`entryMode`；目录条目自带 `likelihoodScore`、`consequenceScore`、`riskState` 与 `matrixPlot`（含 `riskMatrixRef`）。`readAssessmentRecord`（`operations.ts:3430`）提供 `configurationRefs`（指标体系、权重集、评分策略、阈值等冻结引用）与 `matrixPlot.riskMatrixRef`。
- 预警侧：`readWarningCatalog`（`operations.ts:3818`）支持 `spatialScopeRef`、`riskInput`、`triggerType`，条目自带 `acknowledged`、`warningLevel`、`triggerType`、`occurredAt` 与来源 `assessmentRecordRef`。服务端按 `occurred_at DESC` 排序（`postgres-warning-lifecycle-adapter.ts:3442-3477`），并按请求范围收窄可读范围（`:3411-3427`）。
- 结论：两侧并列不需要新的服务端读面；两侧的冻结版本各自来自自身记录，页面不得互相解释，也不得把不同矩阵版本混画为统一严重度。

### 事实 5：评估批次没有列表入口，重评历史已有独立读面

- 评估记录目录只出现在 `/assessment/records`（`AssessmentRecordsPage.tsx:39`），条目按完整风险输入身份分组（`:29`），并另读重评历史（`:108-140`）。评估域没有按空间范围组织的批次列表入口。
- `readReassessmentHistory`（`operations.ts:3371`）按精确风险输入读取，`AssessmentRecordsPage.tsx:113-140` 已有该读区与独立游标。

### 事实 6：重评表单的前驱、原因与变化引用全部需要人工从目录重选

- 前驱目录：`AssessmentStartSection.tsx:750-780` 按精确风险输入读 `readAssessmentRecordCatalog`，表单在 `:1187-1215` 用 `<select>` 选择，未做预填。
- 原因：`:603` 的 `reason` 状态初值为 `"monitoring-snapshot"`（既有默认枚举），表单在 `:1236-1249` 选择。
- 变化引用：`ChangedInputPicker`（`:445-540`）从已选监测快照、适用性快照、发布集、历史记录拼出候选；既有要求「重评由用户明确选择前驱、原因与真实变化引用」（主规格「评估候选与启动向导必须提交有限工作流」）。
- 记录侧可用事实：`AssessmentRecordViewV1`（`packages/contracts/src/ports/index.ts:5710-5733`）暴露 `previousAssessmentRecordRef`、`reassessmentReason`、`changedInputRefs`，其中 `changedInputRefs` 的 `kind` 覆盖 `MonitoringSnapshotRefV1Schema` 等监测类引用（`:572-601`）。

### 事实 7：补充准备快照标识目前由用户手填，且没有对应读面

- `AssessmentRunPage.tsx:165-174` 用两个自由文本框收集补充准备快照的 `entityId` 与 `versionId`，在 `:434-460` 渲染，提交给 `prepareAssessmentPreparationResume`（`operations.ts:3548`，字段 `supplementPreparationRef` 在 `:3554`）。
- 全仓检索 `supplementPreparationRef` 的命中只在命令与续办载荷侧：`apps/web/src/api/operations.ts:3554`、`:3576-3578`，`packages/contracts/src/ports/index.ts:2124`，`packages/core/src/risk-assessment/engine/service.ts:162`，`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts:2195`、`:2397`，以及 `apps/worker/src/assessment/runtime.ts:596-702` 与 `apps/worker/src/assessment/graph.ts:226`、`:2790-2964`；没有任何一处提供「列出可选择的补充准备快照」的读面。检索命中的 `read-cleaning-preparation-catalog-slice`（`packages/core/src/engineering-data/cleaning/schema.ts:211`、`apps/worker/src/engineering-data/cleaning/runtime.ts:279`）属工程数据清洗 Agent 的受限工具，与评估续办的补充准备选择无关。
- 这与 `web/design-system` 的 UI-R1「业务表单不得要求输入内部 ID 或 JSON」存在张力；S01 的 `web/design-system` delta 已写明「既有已登记辅助输入的例外及其到期条件由所属业务阶段规格记录」，因此例外必须落在本变更的 `web/assessment-warning-and-response-ui` delta 中。

### 事实 8：补充证据引用已从既有资料段选择，范围限定已具备

- `AssessmentSourceFields.tsx:117-128` 的 `addEvidence` 只接受来自 `listSourceCatalog`（`:46`）与 `readSourceSegments`（`:54`）的资料段，且 `selectedSegment`（`:62-73`）要求段落在当前空间范围内。
- 命令侧 `prepareStartAssessment` 接受 `supplementaryEvidenceReferences`（`operations.ts:4794`，透传到准备冻结载荷 `:4907`）。
- 结论：该能力已交付，S04 的增量是「保持并核对其范围限定」，不是新建选择面。

### 事实 9：共享组件契约已由 S01 定死

- `simplify-01-shell-scope-and-view-modes/design.md` 的「共享组件契约」表给出 `ObservationCompare`（props `previous`／`latest`／`state`，数据源为既有评估记录与预警读面的冻结版本，禁止重算 P/C、混用矩阵或规则版本）、`MissingItemsNotice`（props `kinds`／`state`，数据源 `readAssessmentEntryContext.preparationMissingKinds`，禁止伪造缺项、要求输入内部 ID）、`ResultTabs`、`HistoryBatchList`（props `items`（batchRef/kind/startedAt/state）／`activeRef`／`onSelect`／`state`，数据源为既有识别运行与评估记录目录读面，禁止客户端聚合、跨页拼接、重算）。
- 同一文件 D-15 为 `PageFrame` 增加 `comparison` 区域种类；D-06／D-07 固定范围条是工程、评估单元、本次工序的唯一界面写入入口，后续阶段只读 `WebContextV1`；D-16／D-17 固定文件所有权与升级条件。
- 本变更按上表实现，不重命名字段、不改数据来源、不新增读面。

## 能力缺口与证据

| 缺口 | 证据位置 | 本变更是否依赖 | 承接位置 |
| --- | --- | --- | --- |
| 按范围批量启动评估、就地提交实测值并只续办受影响项、补充准备选择读面、新旧观测与旧评估并列投影 | 已批准计划的「后端单列清单」B4；`packages/contracts/src/ports/index.ts:1338-1352` 的评估准备命令载荷只接受单个 `riskInput` 与单个 `spatialScopeRef`，补证字段 `supplementaryEvidenceReferences` 只能引用已登记的 `EvidenceReference`；续办载荷 `supplementPreparationRef`（`packages/contracts/src/ports/index.ts:2124`）只能引用已登记的补充准备快照 | **部分依赖且已降级**：本变更的「新旧并列」只并列「最近一次评估结论」与「最新未确认预警」两个既有读面事实，不做新旧观测对照投影；补充准备快照引用只保留为已登记辅助输入 | B4（后续 change）；本变更在规格中写明例外与到期条件 |
| 单元 × 工序关联、组合依据与就绪投影 | 计划 B2；`packages/contracts/src/project-rules/index.ts:154-159` | 否 | B2 |
| 评估域按工序拼接评估清单 | 计划 S04「不交付」项 | 否 | 不交付；界面不渲染入口 |
| 处置按风险聚合、措施状态与风险等级分列、待办聚合 | 计划 S05 范围 | 否 | `simplify-05-response-by-risk` |
| 评估记录目录按空间范围之外的批次身份 | `readAssessmentRecordCatalog` 只有记录维度，无批次实体 | 否（以记录版本作为批次条目，1:1 对应） | 不交付 |

## 影响方案的未知项与实验

本轮没有运行受控输入下的实跑实验。以下未知项不改变本变更的契约选择，但影响验收证据的取得方式：

1. 候选目录在真实数据上「按范围过滤后当页为空但仍有游标」的出现频率未知。判据：验收时需构造范围内条目落在第二页以外的数据；若不可得，改为断言「保留续页入口」这一可观察行为本身。
2. `readWarningCatalog` 在真实数据上「首条即最新未确认预警」的顺序保证依赖服务端 `occurred_at DESC` 排序，已在代码中核实，但未在真实数据库上核对。判据：验收时以目录返回顺序断言，不在客户端重排。
3. `readAssessmentRecordCatalog` 的默认排序未在本轮定位到实现位置。判据：验收时以服务端返回的首条为「最近一次」，若实际排序不是倒序，则按服务端顺序取首条并在规格中保留「服务端顺序」表述。**该未知项在 apply 前必须由实现 Agent 核对，若与服务端顺序语义不符，按 D-10 升级而不是在客户端重排。**
4. 浏览器验收宿主（真实 PostgreSQL、正式构建、HTTPS 会话）本轮不可用；实机结论由 S08 承接。

## 结论与承接

- 无阻塞问题，基于以下假设制定方案：候选目录、记录目录与预警目录在既有服务端实现下已能按范围返回；前端只需要补齐接线、呈现与预填。
- 已作出的选择：范围绑定只读 `WebContextV1`；范围过滤复用既有 `pending-catalog` 能力；缺项说明只呈现既有读面给出的种类；并列与批次列表分别以记录目录与预警目录为唯一数据源；预填只作候选且不自动提交；补充准备快照标识保留为已登记辅助输入并在规格中写明例外与到期条件。
- 剩余验证由后续工作承接：真实浏览器与真实数据库上的呈现与缩放验收由 `simplify-08-accept-simplified-workflow-frontend` 承接；B4 落地后按其规格替换本变更的辅助输入例外。
