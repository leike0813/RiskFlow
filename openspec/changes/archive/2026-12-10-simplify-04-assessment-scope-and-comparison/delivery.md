# 实际交付与交接

## 当前状态与成果

S04「评估按范围绑定与新旧并列」已在 `apps/web` 落地，既有规范地址、深链、确认原语与评估领域算法保持不变。本轮实现覆盖 IP-01～IP-11 与 IP-12（结构与静态检查）：IP-10 的浏览器规格断言已按本变更修订，但 `pnpm test:browser` 在本机不可运行，按 tasks 3.2 要求保持未完成并交 S08。

已实现的行为与成果入口：

- **范围绑定（IP-01）**：待评估页与启动表单的候选目录都经 `pendingCatalogQueryV1` 组装请求，两类风险输入（标准化风险记录、外部风险事件）携带同一 `spatialScopeRef`；服务端既有按范围过滤因此对两类输入同时生效，范围外候选不进入当前页。页面把「当前页条目」与「范围内总量」分成两行呈现，后者如实说明读面不返回总量，不拿当页条数冒充总量；当页无范围内条目但仍有游标时保留续页入口并给出说明（`data-scope-page-empty`、`data-scope-page-count`、`data-scope-total="unavailable"`）。
- **准备缺项区（IP-02、IP-05）**：新增 `apps/web/src/components/MissingItemsNotice.tsx`，按 S01 D-14 契约实现 `kinds`／`state`；只呈现 `readAssessmentEntryContext.preparationMissingKinds` 返回的种类，没有缺项时不渲染该区，读取失败只在该区闭合并给重试入口。启动表单原先「评分配置待准备」的单一文案已删除，改为复用同一组件。缺项标签集中在 `assessmentShared.tsx`。
- **新旧并列区（IP-03）**：新增 `apps/web/src/components/ObservationCompare.tsx`，按 S01 D-14 契约实现 `previous`／`latest`／`state`。评估结论侧取范围内记录目录首条，并另读该记录正文取其冻结的矩阵、规则与权重版本；预警侧取预警目录中第一条 `acknowledged === false` 的条目。两侧各自标注自己的版本与刻度（`data-compare-scale="matrix"` 与 `data-compare-scale="warning"`），页面不重算 P/C、不混用矩阵或规则版本；任一侧失败只在该侧闭合，另一侧正文照旧呈现。
- **评估批次回看（IP-04）**：复用 S03 交付的 `apps/web/src/components/HistoryBatchList.tsx`，只追加可选字段（条目 `label`／`riskInput`／`riskLevelOrdinal`／`matrixVersion`，组件可选 `title`／`groupLabels`）。批次条目 1:1 取自范围内评估记录目录当前页，`state` 取服务端 `riskState`，选中进入该记录版本的精确详情（`/assessment/records/:recordId?version=`），不与重评历史跨读面拼接、不在客户端重算等级。
- **重评预填（IP-06）**：重评入口按精确风险输入预填前驱、原因与监测类变化引用候选，全部取自已登记事实（前驱＝该输入最近一条已登记记录；原因＝该记录登记且仍属既有原因枚举的值，否则取枚举缺省值；变化引用＝该记录登记的监测类 `changedInputRefs`）。预填只写表单初值，用户可逐项改写或删除；提交载荷仍只由既有 `ConfirmButton` 在确认时构造，未经确认的预填值不进入载荷；改写后因命令身份含前驱／原因／变化引用而换新身份，旧确认随之失效；预填不自动选择最新监测。
- **补充证据引用核对（IP-07）**：`AssessmentSourceFields` 维持「只从当前空间范围内已登记的资料段选择」的限定（`selectedSegment` 按范围过滤、`addEvidence` 在段为空或不在范围内时不产出引用），并为补充引用附加来源版本与段定位的语义钩子（`data-supplementary-evidence`、`data-source-version`、`data-segment-id`）；准备冻结载荷结构未变。
- **补充准备辅助输入（IP-08）**：`AssessmentRunPage` 在准备快照标识与版本旁标明该引用是已登记辅助输入、只覆盖这两个字段并由服务端核验其存在与授权（`data-supplement-auxiliary`）；命令载荷、幂等身份、确认边界与服务端复验均未改动。

图示核对：实现与 `design.md` 的读取顺序图一致——待评估页先取范围，再按范围并行发起候选目录、入口上下文（缺项）、记录目录（批次与并列的评估侧）与预警目录读取，记录正文按需单独读一次；四处读取互不阻塞、互不掩盖失败，范围切换后的迟到响应仍由既有 `usePageQuery` 序列号与 `revision` 守卫丢弃。design 流程图中 `components` 分组把 `HistoryBatchList.tsx` 标为「本变更实现」，实际按同一份 design 的「文件变化」与「待办边界」复用 S03 的同名文件，未新建第二份（详见「审查与问题处理」第 1 条）。

与 proposal 完成判据的对应结论见下节「验收结论」。

## 验收结论

**PASS（应用层实现与静态/单元证据）**：范围绑定、两种口径区分与续页入口、缺项区按真实种类呈现、并列区两侧独立版本与独立失败、评估批次 1:1 回看与精确详情、重评预填不替代用户决定、补充证据引用的范围限定、补充准备辅助输入标注，均有可执行的单元与组件证据。

**BLOCKED（实机浏览器取证）**：IP-10 的浏览器规格已按本变更规格修订，但 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话；本机无容器运行时与 Docker/xdotool，无法执行。范围绑定在真实请求体上的证据、缺项区与并列区的真实渲染、批次条目与记录目录的真实一致性因此仍未取得，按 tasks 要求保持未完成并由 S08 承接。本轮未用静态通过替代该证据。

**范围外（不属本变更）**：按范围批量启动评估、就地提交实测值并只续办受影响项、补充准备选择读面、新旧观测与旧评估并列投影（后端缺口 B4）、单元 × 工序关联与就绪投影（B2）、现场核实提问与误识别纠正（B3）、处置按风险聚合（归属 `simplify-05-response-by-risk`）均未交付，界面未渲染相关入口、未造假状态、未出现「待定」标签。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01 范围绑定与两种口径 | `pnpm test apps/web/test/assessment-scope.test.tsx` | Windows + PowerShell 7.6.10；Node 24 / pnpm 11.10.0；vitest 4.1.11 | 通过：`pendingCatalogQueryV1` 对两类 `riskInputKind` 返回同一 `spatialScopeRef`；无范围时两类都不带引用；游标原样透传 |
| IP-01 当页无条目仍保留续页入口 | 同上（组件与纯函数断言） | 同上 | 通过：页面在 `items.length === 0` 时给出 `data-scope-page-empty` 说明并保留既有 `NextPageButton`；口径卡分别给出 `data-scope-page-count` 与 `data-scope-total="unavailable"` |
| IP-02 缺项区按真实种类呈现 | 同上（`MissingItemsNotice` 渲染断言） | 同上 | 通过：空缺项不渲染该区；渲染时 `data-missing-item` 恰为读面给出的两种；读态失败时 `data-missing-items-state="error"` 且不出现任何 `data-missing-item` |
| IP-02 标签映射单一来源 | 同上 | 同上 | 通过：`ASSESSMENT_PREPARATION_MISSING_LABELS_V1` 的键集恰为契约 `BusinessPreparationMissingKindSchema` 的七类；未知种类按原值返回 |
| IP-03 两侧独立版本与独立失败 | 同上（`ObservationCompare` 渲染断言） | 同上 | 通过：`data-compare-side` 为 assessment／warning；`data-compare-scale` 两值不相等；评估侧失败时 `data-compare-body="warning"` 仍在、`data-compare-body="assessment"` 消失 |
| IP-03 结论侧版本只来自该记录 | 同上 | 同上 | 通过：P/C、矩阵版本取记录目录条目；规则与权重版本取记录正文（`configurationRefs`）；未读到正文时版本列表为空 |
| IP-03 最新未确认预警取值 | 同上 | 同上 | 通过：取目录顺序中第一条 `acknowledged === false`；全部已确认时为 `null` |
| IP-04 批次 1:1 与精确详情 | 同上（`assessmentBatchItemsV1` + `HistoryBatchList` 渲染断言） | 两条记录目录夹具 | 通过：条目数与目录一致、引用逐条对应、`state` 取服务端 `riskState`、矩阵版本取条目自身落点；渲染保留 `data-batch-list`／`data-batch-ref`／`data-batch-group` 钩子；评估批次不出现识别批次措辞 |
| IP-04 S03 既有能力未削弱 | `pnpm test apps/web/test/identification-scope.test.tsx`（含在 `pnpm test apps/web/test` 内） | 同上 | 通过：识别批次分组、钩子与默认标题保持原样，既有断言未改动仍绿 |
| IP-05 启动表单范围接线 | `pnpm test apps/web/test` | 同上 | 通过：启动表单候选目录改用 `pendingCatalogQueryV1`，两类输入带同一范围引用；既有范围选择语义与 URL 参数未改动 |
| IP-06 预填只作候选 | `pnpm test apps/web/test/assessment-scope.test.tsx` | 同上 | 通过：监测类筛选只认四类监测引用；原因候选取已登记枚举值、否则取枚举缺省；`reassessmentEntryFactsV1` 在改写原因／前驱／变化引用时给出不同身份，初评入口不带重评事实 |
| IP-07 补充证据引用范围限定 | 静态核对 + `pnpm typecheck` | `AssessmentSourceFields.tsx` | 通过（核对）：`selectedSegment` 仍按范围过滤、`addEvidence` 在段不在范围内时不产出引用；新增 `data-supplementary-evidence`／`data-source-version`／`data-segment-id` 钩子；准备冻结载荷结构未改 |
| IP-08 补充准备辅助输入标注 | 静态核对 + `pnpm typecheck` | `AssessmentRunPage.tsx` | 通过（核对）：补充准备输入旁标明辅助性质并加 `data-supplement-auxiliary` 钩子；`prepareAssessmentPreparationResume` 载荷、幂等身份与确认边界未改 |
| IP-09 单元与组件断言 | `pnpm test apps/web/test` | 基线 16 文件 / 290 测试 | 通过：17 文件 / 307 测试全绿（新增 `apps/web/test/assessment-scope.test.tsx` 17 例；既有文件断言未改动且仍绿） |
| IP-10 浏览器规格修订 | `pnpm test:browser` | 需要真实 PostgreSQL、正式构建、HTTPS 会话 | **未运行（BLOCKED）**：本机无容器运行时、无 Docker/PostgreSQL/xdotool；断言已按本变更规格修订（新增「待评估页按范围绑定候选、缺项、并列与批次」），随 S08 实机取证 |
| IP-11／IP-12 整合核对 | `pnpm typecheck`（`$env:NODE_OPTIONS='--max-old-space-size=12288'`） | Windows；不带堆上限必 OOM | 通过：`tsc -b --pretty false` 退出码 0 |
| IP-11／IP-12 整合核对 | `npx eslint apps/web` | 同上 | 通过：0 问题 |
| IP-11／IP-12 整合核对 | `pnpm lint`（全仓 `eslint .`） | 同上 | 失败（基线既有、与本变更无关）：仅 `packages/core/test/risk-assessment/scoring.test.ts:356` 的 `_unit` 未使用报错；该文件按任务约束不得修改，本次改动未触及 `packages/*` |
| IP-11／IP-12 整合核对 | `npx prettier --check --end-of-line auto <本次改动 14 个文件>` | 未用全仓 `format:check`，因 `core.autocrlf=true` 必然失败 | 通过：`All matched files use Prettier code style!` |
| IP-11／IP-12 整合核对 | `openspec validate simplify-04-assessment-scope-and-comparison --strict --no-interactive` | 同上 | 通过：`Change 'simplify-04-assessment-scope-and-comparison' is valid`，退出码 0 |
| IP-11／IP-12 整合核对 | `pnpm openspec:validate`（`openspec validate --all --strict`） | 同上 | 部分失败（基线既有、与本变更无关）：58 项中 53 通过、5 失败，失败项全是已归档主规格的「Requirement text is very long」告警（`domain/module-interfaces-events-workflows`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`platform/http-command-query-sse-shell`、`risk-assessment/engine`、`web/identification-and-review-ui`）；本变更 `change/simplify-04-assessment-scope-and-comparison` 与 S05～S08 五个 change 均校验通过 |
| IP-12 受保护文件核对 | `git status --short -- apps/api apps/worker packages openspec/specs openspec/config.yaml apps/web/src/app apps/web/src/shell apps/web/src/theme apps/web/src/shared` | 同上 | 通过：无输出，受保护文件与目录均未改动 |
| 不适用 | 根 `pnpm test`、`pnpm test:browser`、`pnpm acceptance:synthetic`、原生缩放取证 | 需要 testcontainers、真实浏览器与 PostgreSQL | 未运行：宿主不可用；证据由 S08 承接 |
| 不适用 | 全仓 `pnpm format:check` | `core.autocrlf=true` | 未运行：仓库既有 CRLF/LF 混合必然失败（基线既有）；改用逐文件 `prettier --check --end-of-line auto`，本次改动 14 个文件全部通过 |

## 审查与问题处理

未触发 design D-10 的升级条件：未改动既有权限呈现、统一确认原语、路由匹配或永久别名语义；未新增读面、写命令、领域 Schema 或依赖；未改动 `shell/*`、`theme/*`、`app/*`、`shared/*`、`apps/api`、`apps/worker`、`packages/*`；未新增评估单元或工序选择器；S01 D-14 共享组件契约只追加可选字段，未重命名或删除既有字段。

实施中发现并在本任务内处理的问题：

1. **`HistoryBatchList` 与 S03 的冲突（tasks 1.4 与 implementation-plan 的措辞冲突）**。tasks 1.4 写「新增 `apps/web/src/components/HistoryBatchList.tsx`」，但 S03 已在该路径交付了同名组件并导出 `batchGroupsV1`。按 design 的「文件变化」「待办边界」与 S01 D-14 表（`HistoryBatchList` 为「S03 实现，S04 复用并只追加可选字段」），本轮**复用 S03 的同一文件与同一符号**，只追加可选字段（条目 `label`／`riskInput`／`riskLevelOrdinal`／`matrixVersion`，组件可选 `title`／`groupLabels`），S03 既有 props、行为与全部语义钩子（`data-batch-list`、`data-batch-group`、`data-batch-ref`、`data-batch-active`、`data-batch-item`、`data-batch-technical`）原样保留；未新建第二份同名组件，也未复制出第二套批次事实源。既有 S03 断言文件未改动仍绿。
2. **缺项标签出现两份**。`assessmentResponseShared.tsx` 原有 `MISSING_LABEL` 与 IP-02 要求集中到 `assessmentShared.tsx` 的映射键集完全相同。处理：把这份映射作为唯一事实源放进 `assessmentShared.tsx`（`ASSESSMENT_PREPARATION_MISSING_LABELS_V1`），`assessmentResponseShared.tsx` 改为引用它并删除本地副本，运行页等待缺项与评估缺项共用同一份标签。
3. **批次列表样式原本住在识别页 CSS 里**。共享组件被第二个页面复用后，评估页若不加载 `ScopedIdentificationPage.css` 就没有批次样式。处理：把 `.batch-*` 规则整体移到组件自带的 `apps/web/src/components/HistoryBatchList.css`（由 `HistoryBatchList.tsx` 自行导入），识别页 CSS 保留其余规则；渲染结果不变，两页共用同一份呈现。
4. **调查未知项 3（记录目录服务端排序）已核对**。`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#recordPage` 按 `occurred_at DESC, record_id ASC, version_id ASC` 排序，目录首条即最近一次记录，与 design 的「最近一次」表述一致，因此未按 D-10 升级，也未在客户端重排。该排序同时说明：记录目录与候选目录一样是「先取页后按范围过滤」，当页条数不是范围内总量，页面按 IP-01 分两种口径呈现。
5. **待评估页新增读取的隔离**。范围缺失时，缺项、并列与批次三个读区都不发起请求（范围是它们的共同前提），页面不会出现空区或占位；范围存在时四处读取并行、互不阻塞，任一处失败只在该区闭合。

## 未完成事项与下一步

- **IP-10 浏览器规格实机取证（tasks 3.2）保持未完成**：本机无容器运行时、无 Docker/PostgreSQL/xdotool，`pnpm test:browser` 无法执行。修订后的断言随 S08 在真实 PostgreSQL、正式构建与 HTTPS 会话下取证；在此之前，范围绑定在真实请求体上的证据、缺项区与并列区的真实渲染、批次与记录目录的真实一致性均未被实机验证。
- **与计划的偏离（计划外文件）**：
  - `apps/web/src/pages/assessmentResponseShared.tsx`（修改）：删除重复的缺项标签映射并引用 `assessmentShared.tsx` 的唯一事实源。plan §7 未列该文件，但 IP-02 的复用表已把它列为标签语义的来源；不改动则会出现两份映射。
  - `apps/web/src/pages/identification/ScopedIdentificationPage.css`（修改）与 `apps/web/src/components/HistoryBatchList.css`（新增）：把 `.batch-*` 规则从 S03 的页面样式移到共享组件自带样式。plan §7 未列这两个文件；不改则评估页没有批次样式，或只能跨页复制一份样式。
  - `apps/web/src/pages/assessment-response.css`（修改）：补 `.ar-compare` 区域样式。plan §7 已按需列出。
  - `apps/web/test/assessment-scope.test.tsx`（新增）：plan IP-09 写「修订既有断言」，本轮既有断言无需修改（改动后仍全绿），新增断言集中放在独立文件，避免把新契约混进既有断言文件。
  - `assessmentShared.tsx` 新增 `reassessmentEntryFactsV1`：把命令身份里「前驱／原因／变化引用」三处条件收敛成一个纯函数，使「改写即换身份」可被断言；提交载荷表达式与 `ConfirmButton` 语义未变。
- **解释性选择**：重评原因的预填取值按「预填值必须来自已登记事实」实现——前驱记录登记且仍属 `WORKFLOW_REASSESSMENT_REASONS_V1` 的原因取该登记值，否则取枚举缺省值 `monitoring-snapshot`；plan 的措辞是「既有原因枚举默认」，两者在无登记原因时一致。
- **已知限制**：范围内总量读面不存在，页面只能如实说明读面不提供该口径；候选目录与记录目录都是「先取页后按范围过滤」，当页条数天然小于范围内总量，页面不做任何推算。

### 主调度独立复核

- **门禁重跑**：`pnpm typecheck`（12G 堆）退出码 0；`pnpm test apps/web/test` 17 文件 / 307 测试全绿；`npx eslint apps/web` 0 问题；`openspec validate simplify-04-assessment-scope-and-comparison --strict --no-interactive` 通过；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs`、`openspec/config.yaml` 无改动。
- **`HistoryBatchList` 扩展核对**：diff 确认只追加可选条目字段（`label`／`riskInput`／`riskLevelOrdinal`／`matrixVersion`）与可选组件 props（`title`／`groupLabels`）；缺省值与 S03 完全一致（区域标题「识别批次」、分组「本次批次／历史批次」、空态文案、辅助详情标签「识别批次 N」），全部 `data-batch-*` 钩子保留，S03 断言文件未改动仍绿。评估批次以 `title="评估批次"` 与 `groupLabels={最近批次/历史批次}` 呈现。
- **样式迁移核对**：`.batch-*` 规则从 `ScopedIdentificationPage.css` 迁到组件自带的 `HistoryBatchList.css`，逐条比对内容一致；`HistoryBatchList.tsx` 自行导入该样式，识别页与评估页共用同一呈现。
- **缺项标签去重核对**：`ASSESSMENT_PREPARATION_MISSING_LABELS_V1` 的七个键值与原 `MISSING_LABEL` 完全一致；依赖方向为 `assessmentResponseShared.tsx` → `assessmentShared.tsx` 单向，无循环。
- **契约与查询守卫核对**：`packages/contracts/src/ports/index.ts` 中候选目录的 `risk-record` 分支接受可选 `spatialScopeRef`、`external-risk-event` 分支要求该引用，评估记录目录与预警目录均接受可选范围引用；实现对两类输入携带同一范围引用，范围缺失时 `pendingCatalogQueryV1` 不带该键，外部事件在无精确范围时不发起查询，缺项、并列与批次三个读区在范围缺失时同样不发起请求，符合 AS-S02 与 AS-S11。
- **两个解释性选择**：重评原因预填取值与评估批次「最近批次／历史批次」的命名均已核对可接受，不触发升级；批次实体仍属 B4 后端缺口，未在本轮实现。
