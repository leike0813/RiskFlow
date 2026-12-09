# 变更提议

## Why

识别域当前的读面彼此割裂：风险记录目录面向整个工程分页，工序节点只能靠页面内下拉筛选，与壳层范围条各说各话；识别运行列表按时间平铺，用户分辨不出本次批次与历史批次；风险正文与依据只能整页跳转，从清单点进一条记录后要重新走一遍筛选和分页才能回到原处。简化操作流要求识别按「当前评估单元 × 本次工序」阅读，依据在侧滑中查看而不离开当前清单，批次可以回看。本变更只调整识别域读面的组织与承载，不改识别算法、评估口径与服务端契约；现有读面不支持的收窄条件不渲染入口、不造假状态。

## What Changes

- 在既有规范地址 `/identification/records`（二级入口「风险记录」）上交付范围化识别读面：当前工程、评估单元与本次工序只从 `WebContextV1` 读取，页面内不再新增这三项的选择器；既有页面内的工序节点下拉移除。
- 风险清单按读面支持的收窄条件呈现：工序节点沿当前上下文，识别批次沿所选批次；评估单元在识别记录目录读面没有对应过滤条件时只作阅读范围呈现，不表现为已按单元收窄。
- 新增批次列表区分最近一次识别批次与历史批次，可选中任一批次并回看其已成立记录；批次选择只在页面内持有，不写入范围上下文，也不触发重算。
- 风险记录识别侧正文改由侧滑抽屉承载（复用 S01 固定的 `RiskDetailDrawer`），关闭后回到打开它的卡片与原范围；既有精确详情地址 `/identification/records/:recordId` 及其下游目录与 `tab=trace` 保持可达。
- 依据入口复用既有证据抽屉的定位与脱敏两态（新增 `ExcerptDrawer`），任何授权状态下都不呈现段正文原文。
- 内部编号与精确版本进入既有 `TechnicalDetails` 辅助详情并可复制，不充当业务标题或业务编号。

## 完成判据

- 识别读面在 `/identification/records` 呈现当前范围的工序与所选批次下的风险记录，页面内没有工程、评估单元或工序选择器；范围变化后列表按新上下文重读。
- 批次列表区分本次与历史批次；选中历史批次后清单按该批次收窄，既有运行事实不被改写。
- 打开风险卡片弹出侧滑抽屉，关闭后焦点回到原卡片，范围不变；抽屉内依据入口只呈现定位摘要或固定脱敏提示。
- 内部编号与版本只在可展开、可复制的辅助详情中出现。
- `openspec validate simplify-03-identification-scope-reading --strict --no-interactive` 通过，`pnpm typecheck`、相关 `pnpm test apps/web/test/<file>`、`pnpm lint`、`pnpm format:check` 与 `pnpm openspec:validate` 通过。

## Capabilities

### Modified Capabilities

- `web/identification-and-review-ui`：修订「风险记录列表与详情必须呈现识别侧记录事实」「证据抽屉在识别与复核页面必须保持脱敏两态」「UI-ID1 识别页面必须按业务事实阅读」「SV-R6 识别结果优先」四个既有 Requirement 的增量场景，并新增「识别读面必须以当前范围为唯一范围来源」与「识别批次必须可按本次与历史回看」两个 Requirement。本阶段不修订 S02 归属的「ID-R1 识别工作区必须使用单一业务标题与只读工序模型」，也不改 S01 已归属的四份壳层与设计系统规格。

## 依赖与范围外

- 直接依赖同批 change `simplify-01-shell-scope-and-view-modes`：其 design 的 D-06、D-07（上下文写入规则、范围条为唯一范围写入口）、D-14（共享组件契约）与「共享组件契约」表中的 `RiskCard`、`RiskDetailDrawer`、`ExcerptDrawer`、`HistoryBatchList` 字段语义。本变更只引用并新增字段，不重新定义。
- 读面依赖已归档的 `2026-09-05-deliver-web-shell-and-interaction-primitives`、`2026-10-19-establish-web-design-system` 与本仓库既有识别域读面，不新增依赖、不改锁文件。
- 明确不交付：识别启动入口（依赖后端 B3「按单元 × 工序范围启动识别」）、未覆盖工序投影（B2）、现场核实提问与误识别纠正（B3，误识别纠正另属待定项，保持待定）、评估域下游目录改造（归 S04）。
- 能力缺口与证据位置见 `investigation.md`：识别记录目录读面没有空间范围过滤条件（`packages/contracts/src/ports/index.ts` 的 `record-catalog` 输入 schema 与 `apps/web/src/api/operations.ts` 的 `listRiskRecords`），因此评估单元收窄不在本阶段交付，缺口登记为 B2 的延伸，不以占位实现掩盖。

## RI / RA 追踪

本变更只调整识别侧读面的呈现与承载（RI-S1～RI-S6 的读取与追溯呈现），不改动识别步骤、阶段契约、证据登记与已成立的识别事实，不新增专利步骤。评估专利 RA-S1～RA-S7 不涉及：识别侧正文继续不混入评估等级、P/C、预警与处置正文。

## 决策与授权依据

- 范围依据：已批准计划快照「按图施工 S03 · 识别按范围阅读」与「后端单列清单」（`C:/Users/leike/.minimax/v2/sessions/2026/12/09/14-06-55-934-session_bXZzXzIyYzdmY2JiZDgzMzQ0ZjY5OTRjYWIyNzc2YzJmNGY0/artifacts/plan.md`）。
- 契约依据：`openspec/changes/simplify-01-shell-scope-and-view-modes/design.md` 的 D-06、D-07、D-14 与共享组件契约表。
- 授权依据：本轮只写 `openspec/changes/simplify-03-identification-scope-reading/` 内的规划工件，不改生产代码、不做 Git 写操作、不运行构建与测试。
- 尚需主调度知悉而非阻塞：识别记录目录不支持按评估单元收窄，本阶段以「如实说明未按单元收窄」交付，单元级收窄随 B2 落地后另开 change。
