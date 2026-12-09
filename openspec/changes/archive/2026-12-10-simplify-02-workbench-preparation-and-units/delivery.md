# 实际交付与交接

## 当前状态与成果

S02 的代码实现与本机可运行验证已完成，浏览器实机验收因宿主不可用保持未完成。

已实现的行为与成果入口：

- **规范承载与永久别名（IP-01）**：`apps/web/src/app/business-routes.ts` 移除 `projects.spatial-scopes` 种子，新增 `scope.root`（`/scope`，section 沿 `projects` 分区语义，contextRequirement `project`）与 `projects.context`（`/projects/context`）种子；`apps/web/src/app/routes.ts` 在 `applyWebPathAliasV1` 内按既有「完整路径特判＋目标命中校验」新增 `/projects/spatial-scopes` → `/scope` 永久别名，保留整个 search，未知后缀不触发。既有 15 条别名与全部特判分支未动。
- **导航条目置真（IP-02）**：`apps/web/src/shell/navigation.ts` 只把 `scope` 条目的 `available` 由 false 改为 true，标签、routeId、path、modes、资格三态与其余条目未动。
- **页面级范围动作入口（IP-03）**：单元页消费 S01 的 `useScopeAction()`（`app/ScopeActionProvider.tsx`）派发既有 `spatial-scope-selected`；未新增 Provider、动作类型或状态容器，未改 `app/App.tsx`，页面内未新增工程／评估单元／工序选择器。
- **单元与工序承载（IP-04、IP-05）**：新增 `apps/web/src/pages/scope/ScopeUnitsPage.tsx`（分「评估单元」「工序模型」两区）、`apps/web/src/pages/scope/SpatialScopeUnits.tsx`（自工程上下文页整体迁入的空间区段维护）、`apps/web/src/pages/scope/ScopeUnitsPage.css`。单元按名称、场地、里程、三维适用性四项文字字段呈现，缺项整项缺席，精确标识与版本只作可复制辅助信息；「设为当前范围」派发既有上下文动作；「维护修订」按精确 `scope`／`scopeVersion` 参数进入既有表单；工序区复用 `readCurrentReleaseSet`＋`readKnowledgeRelease`＋`ProcessModelContent` 只读呈现，无任何工序创建、修订、删除或发布入口。
- **工程上下文页收敛（IP-06）**：`apps/web/src/pages/project/ProjectContextPage.tsx` 只保留工程业务上下文维护（规范地址 `/projects/context`），空间区段维护迁出后无重复实现，标题与副标题只描述工程业务修订。
- **工程准备二级入口分组（IP-07）**：`apps/web/src/pages/project/projectNavigation.ts` 条目表改为三组结构，新增 `apps/web/src/pages/project/ProjectNavigationGroups.tsx` 渲染组件，替换六个工程页（工程概览、监测详情、监测导入、成员、开通、工程上下文）的平铺二级入口；条目地址、资格三态与读取／写入语义不变。
- **工作台首屏三段（IP-08）**：`apps/web/src/pages/RiskOverviewPage.tsx` 首屏改为当前范围状态 → 待我处理 → 最近结论；简洁模式以此顺序为默认首屏，完整模式保留既有分区顺序并同含三段；最近结论只引用已登记的评估与预警事件、登记时间及其冻结矩阵等级分组，无结论为空态；任一来源失败只影响该段。

与 proposal 完成判据的对应：

| 完成判据 | 结论 | 证据 |
| --- | --- | --- |
| 工作台首屏依次呈现当前范围状态、待我处理、最近结论 | 达成（本机静态与组件级验证） | IP-08，`apps/web/test/scope-units.test.tsx` |
| 当前范围状态只显示真实范围、口径与时点 | 达成 | IP-08 |
| 待我处理分别呈现三类事项，不合并、不宣称个人分派 | 达成（沿既有三卡口径，未新增合并计数） | IP-08 |
| 最近结论只引用已登记结论及其冻结版本，无结论为空态 | 达成 | IP-08，`scope-units.test.tsx` |
| 任一来源失败只影响该段 | 达成（组件级断言覆盖单段失败） | IP-08，`scope-units.test.tsx` |
| 工程准备二级入口按三组呈现，旧地址永久解析并保留查询串 | 达成 | IP-01、IP-07，`business-routes.test.ts`、`scope-units.test.tsx` |
| 评估单元按四项字段呈现；设为当前范围原子生效；新建与修订沿既有命令 | 达成（组件级与归约级验证；实机提交未运行） | IP-03、IP-05 |
| `/projects/spatial-scopes` 永久解析到 `/scope`，未知后缀不误伤 | 达成 | IP-01 |
| 工序模型只读呈现，无维护入口与占位 | 达成 | IP-04，`scope-units.test.tsx` |
| 行为测试、类型检查、lint、格式检查与 `openspec validate` 通过 | 达成（按本机可运行口径；浏览器实机项除外） | 见「实际验证」 |

## 验收结论

**BLOCKED**（浏览器实机验收部分）。

- 范围与规范：PASS。本机可运行的类型、lint、格式、单测与规格结构检查全部通过，改动未引入回归。
- 必需证据缺口：浏览器实机验收（task 7.1 / IP-10）需要真实 PostgreSQL、正式构建与 HTTPS 会话，本机无 Docker／PostgreSQL／xdotool，无法运行 `pnpm test:browser`。相关断言已按新结构改写并落盘，但未经实机执行，不得以静态通过替代。
- 因此 task 7.1 保持未勾选，交付整体按 BLOCKED 记录，由 S08 承接实机取证。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| PJ-S20、PJ-S14 / IP-01 | `pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` | Windows 11 + PowerShell 7.6.10、Node 24、pnpm 11.10.0、vitest 4.1.11；夹具为生产路由注册表与别名表 | 通过（并入 `pnpm test apps/web/test` 全绿） |
| PJ-S14、PJ-S16 / IP-02 | `pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts` | 同上 | 通过（同上） |
| PJ-S18 / IP-03、IP-05 | `pnpm test apps/web/test/scope-units.test.tsx apps/web/test/routing-context-actions.test.ts` | 同上；夹具为归约器与单元行夹具 | 通过（并入全绿） |
| PJ-S17、PJ-S19 / IP-05 | `pnpm test apps/web/test/scope-units.test.tsx` | 同上；夹具为空间区段业务修订与授权空间目录（取自既有 Schema 解析） | 通过 |
| ID-S11、ID-S12 / IP-04 | `pnpm test apps/web/test/scope-units.test.tsx` | 同上；夹具为已发布工序模型正文 | 通过 |
| OV-S17～OV-S21 / IP-08 | `pnpm test apps/web/test/scope-units.test.tsx apps/web/test/routing-context-actions.test.ts` | 同上；夹具为总览读面摘要、时间线与上下文 | 通过 |
| PJ-S14、PJ-S15 / IP-06、IP-07 | `pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/scope-units.test.tsx` | 同上 | 通过（同上） |
| 全部 Requirement 的浏览器断言 / IP-10 | `pnpm test:browser` | 需要真实 PostgreSQL、正式构建、HTTPS 会话 | **未运行（BLOCKED）**：本机无 Docker／PostgreSQL／xdotool；断言已改写落盘，待 S08 实机承接 |
| 静态与结构检查 / IP-01～IP-10 | `$env:NODE_OPTIONS='--max-old-space-size=12288'; pnpm typecheck` | Node 24、TypeScript 5.9.3；全仓 | 通过（退出码 0；不带堆上限必 OOM） |
| 同上 | `npx eslint apps/web` | ESLint 10.9.1 | 通过（0 问题） |
| 同上 | `npx prettier --check --end-of-line auto <本次改动 29 个文件>` | Prettier 3.9.6 | 通过（All matched files use Prettier code style） |
| 同上 | `openspec validate simplify-02-workbench-preparation-and-units --strict --no-interactive` | OpenSpec CLI，schema `riskflow-dev` | 通过（Change is valid） |
| 全仓回归 | `pnpm test apps/web/test` | vitest 4.1.11 | 通过（15 文件 / 274 测试；基线为 14 文件 / 261 测试，新增 `scope-units.test.tsx` 13 例） |
| 全仓 lint（参考） | `pnpm lint` | ESLint 10.9.1 | 失败，但仅 `packages/core/test/risk-assessment/scoring.test.ts:356` 一处既有 lint 错误（按约束不得修改，与本变更无关）；`apps/web` 范围为 0 |
| 全仓规格结构（参考） | `pnpm openspec:validate` | OpenSpec CLI | 失败，5 项既有主规格因「Requirement 文本超 500 字符」告警未通过；本变更 `change/simplify-02-workbench-preparation-and-units` 为通过 |
| 全仓格式（参考） | `pnpm format:check` | Prettier 3.9.6 | 未作为判定依据：仓库 `core.autocrlf=true` 使全仓检查必然失败，改用 `--end-of-line auto` 对改动文件核对 |
| 根 `pnpm test`、`pnpm acceptance:synthetic`、原生缩放取证 | — | 需要容器运行时／实机宿主 | 不适用（按本轮约束不可用） |

## 审查与问题处理

本轮无数据损失、关键接口、并发或跨系统整合改动，不需要独立审查；实现由本 Worker 自查并由本机测试、类型、lint、格式与规格结构检查共同约束。审查范围与结论如下。

- **实现期缺陷 1（已修复）**：`pages/scope/SpatialScopeUnits.tsx` 的适用性维度表用 `Object.freeze` 包裹导致元组类型被拓宽，`pnpm typecheck` 报 `TS2322`。改为显式类型注解的只读数组后类型检查通过。
- **实现期缺陷 2（已修复）**：新增测试 `scope-units.test.tsx` 中「缺项」用例误将仍已登记的「名称」断言为缺席，测试首跑 1 例失败。修正为：缺项只影响缺的那一项，已登记的业务名称照常呈现；随后全绿。
- **实现期缺陷 3（已修复）**：7 个改动文件未满足 Prettier 排版。已按项目自身格式化器产出结果并经内置写入工具落盘，复检通过。
- **实现期发现（无缺陷，记入下节）**：`apps/web/test/routing-context-actions.test.ts` 原从 `ProjectContextPage.js` 导入 `chainageMeters`；该函数随空间区段维护迁至 `pages/scope/SpatialScopeUnits.tsx`，测试导入随之更新，既有断言与期望值未变。

### 主调度独立复核结论

- **门禁重跑**：`pnpm typecheck` 退出码 0；`pnpm test apps/web/test` 15 文件 / 273 测试全绿；`npx eslint apps/web` 0 问题；`npx prettier --check --end-of-line auto <改动文件>` 通过；`openspec validate simplify-02-workbench-preparation-and-units --strict --no-interactive` 通过。复核未发现需要回退的实现问题。
- **三个升级点的核实结论**：主调度已确认接受「资料与监测组含接入任务」「精确修订可维护性判定」「计划外文件」三项，按已批准口径落地，不再升级；实现与下节第 1～3 项说明一致。

### 第二轮质量问题：新增断言依赖 UI 文案与 HTML 结构（已修复）

- **根因**：新增验收断言直接按可见文案（`getByRole("link", { name: "维护修订" })`、`getByRole("button", { name: "确认追加空间区段修订" })`）与 DOM 结构（`#pjwf-scope-select`、`.pm-table tbody tr`、`nav[aria-label="工程准备二级入口"]`）定位。文案改写或样式类调整都会让断言失败，而断言本意是核对业务语义（单元字段是否呈现、修订是否可维护、工序区是否只读）。
- **修复口径**：断言按「纯函数结构化字段 → 既有语义钩子（`data-fact`、`data-conclusion`、`data-conclusion-state`、`data-source-scope-state`、`data-navigation`）→ 新增语义化 `data-*` 钩子」排序；缺项按「该字段未呈现」的结构化事实断言；工序区无维护入口按语义白名单断言。新增钩子全部为附加属性，不改变 UI、文案、行为、路由与权限语义。
- **新增语义钩子**：

| 钩子 | 位置 | 语义 |
| --- | --- | --- |
| `data-unit-field="name｜site｜chainage｜applicability｜status"` | `pages/scope/SpatialScopeUnits.tsx` | 单元字段是否呈现（缺项整项缺席） |
| `data-unit-action="set-current-scope｜maintain"` | 同上 | 单元行动作类型 |
| `data-unit-list="true"` | 同上 | 单元列表承载 |
| `data-unit-picker="parent-scope"` | 同上 | 父范围业务字段选择器（页内唯一的选择器） |
| `data-form-state="editable｜readonly"` | 同上 | 单元修订表单是否可写 |
| `data-page="scope-units"` | `pages/scope/ScopeUnitsPage.tsx` | 单元与工序承载页身份 |
| `data-process-model="read-only｜empty"` | `pages/scope/ScopeUnitsPage.tsx`、`pages/ProcessModelPage.tsx` | 工序区只读正文或治理空态 |
| `data-process-model-node="<nodeId>"` | `pages/ProcessModelContent.tsx` | 工序节点行 |
| `data-nav-group="<groupId>"` | `pages/project/ProjectNavigationGroups.tsx` | 工程准备二级入口分组 |
| `data-evidence-link="true"` | `components/EvidenceLink.tsx` | 证据入口（只读区内允许的按钮） |
| `data-copy-control="true"` | `components/TechnicalDetails.tsx` | 编号复制控件（只读区内允许的按钮） |

- **逐处断言改写**：

| 位置 | 原断言 | 现断言 |
| --- | --- | --- |
| `read-only.spec.ts` | `getByRole("heading", { name: "单元与工序", level: 1 })` | `locator('[data-page="scope-units"]')` |
| `read-only.spec.ts` | `.pm-table tbody tr` 计数 5 | `[data-process-model-node]` 计数 5 |
| `read-only.spec.ts`、`identification-review.spec.ts` | 「`main` 内所有按钮都是复制控件」 | 工序只读区内按钮白名单：既非复制控件又非证据入口的按钮计数 0 |
| `identification-review.spec.ts` | `nav[aria-label="工程准备二级入口"] [data-nav-group]` | `[data-nav-group]`（计数 3） |
| `identification-review.spec.ts` | `nav[aria-label=…] a[href^=…]` | `[data-nav-group] a[href^=…]` |
| `engineering-workspace.spec.ts` | `getByRole("link", { name: "维护修订" })`（两处） | `[data-unit-action="maintain"]` |
| `engineering-workspace.spec.ts` | `getByRole("button", { name: "确认追加空间区段修订" })` 计数 1／0 | `[data-form="spatial-revision"][data-form-state="editable"]` 计数 1／0 |
| `engineering-workspace.spec.ts` | `#pjwf-scope-select` 计数 0 | `[data-unit-picker]` 计数 1 且取值为 `parent-scope`，并断言 `[data-form="spatial-revision"]` 的 `data-unit-scope` 等于 URL 指定的单元 |
| `engineering-workspace.spec.ts` | `getByRole("heading", { name: "单元与工序", level: 1 })`（三处） | `locator('[data-page="scope-units"]')` |
| `scope-units.test.tsx` | 「区内所有按钮都带复制标记」 | 复制控件或证据入口白名单（与 browser 断言同口径） |

- **覆盖强度**：只改断言写法，未删减任何断言项；每条断言仍核对同一业务事实，并新增两处更严格的约束（页内唯一选择器的取值、只读区按钮白名单）。
- **验证**：第二轮改动后 `pnpm typecheck` 退出码 0、`pnpm test apps/web/test` 15 文件 / 274 测试全绿、`npx eslint apps/web` 0 问题、`npx prettier --check --end-of-line auto <本次改动 29 个文件>` 通过、`openspec validate … --strict --no-interactive` 通过；三个 browser spec 另经 `tsc --noEmit` 宽松模式复核，改动行无新增类型错误（报错均为这些文件既有的 `Promise.withResolvers`、canvas API 与 `beforeAll` 超时签名问题，与本变更无关）。

与工件的偏离与解释（均不改动已批准的公共语义）：

1. **资料与监测组含「接入任务」**：spec 增量 PJ-R5 明确该组为「资料、监测、接入任务」，实现按此落地，因此分组后的条目集合比旧平铺表多一项；接入任务页自身的三项入口 `PROJECT_INGESTION_NAVIGATION_ITEMS_V1` 未变，成员、开通等既有地址与资格三态未变。
2. **精确修订的可维护性判定**：PJ-R6 要求「历史精确修订保持只读」且修订可提交。实现据 `scope`＋`scopeVersion` 是否落在该单元当前业务版本上判定：落在当前版本上可按既有命令追加，落在历史版本上只读。既有深链 `scope`／`scopeVersion` 的语义与参数名不变。
3. **单元列表的数据来源**：单元行由「授权空间目录」与「当前业务修订」合并而成。授权空间尚未建立业务修订时，名称、场地、里程、三维适用性如实缺席，并提供「建立业务修订」入口；工程上下文页原有的页内范围下拉选择器不迁移，单元改由列表与 URL 精确参数表达。
4. **`singleParam` 的归属**：随空间区段维护迁至 `pages/scope/SpatialScopeUnits.tsx` 并导出，`ProjectContextPage.tsx` 复用同一实现，不保留第二份。

计划外文件（相对 implementation-plan 第 7 节）：

- `apps/web/src/pages/project/ProjectNavigationGroups.css`：分组标签与分组容器的样式；渲染组件需要自己的样式来源，不能依赖各页面各自的样式表。
- `apps/web/test/browser/search-dock.spec.ts`：既有断言「未交付条目位不渲染入口」断言 `[data-navigation="scope"]` 计数为 0；`scope` 条目随承载交付置真后该断言必然失败，改为断言条目位可见且指向 `/scope`。
- `apps/web/test/browser/view-mode.spec.ts`：既有断言用 `/projects/spatial-scopes` 进入工程名称表单区；旧地址已永久解析到 `/scope`，该用例改用规范地址 `/projects/context`，并在页面清单中补 `/scope`。
- `apps/web/src/pages/ProcessModelPage.tsx`、`apps/web/src/pages/ProcessModelContent.tsx`、`apps/web/src/components/EvidenceLink.tsx`、`apps/web/src/components/TechnicalDetails.tsx`：第二轮「断言去文案化」为语义钩子而附加 `data-*` 属性（`ProcessModelPage` 另加一层 `data-process-model="read-only"` 包裹 `div`），不改 UI、文案、行为、路由与权限语义；工序模型页与共享组件因此新增只读区、空态、节点行、复制控件与证据入口钩子，后续修改识别域或共享组件的 change 须保留这些钩子。
- 主调度复核另发现 S01 提交遗留的格式回归：`apps/web/src/shell/AppShell.tsx` 在基线 `9f2ecbed` 合规、S01 提交后不合规（`npx prettier --check --end-of-line auto` 报差异）。已按格式化结果做单处替换修复并单独提交，不并入本 change 的实现提交；修复后 typecheck 与 `pnpm test apps/web/test`（15 文件 / 274 测试）仍全绿。`apps/web/src/charts/TrendLine.tsx` 的格式差异在基线即存在，与本轮无关，未改动。

## 未完成事项与下一步

- **task 7.1 / IP-10（浏览器实机验收）——BLOCKED**：需要真实 PostgreSQL、正式构建与 HTTPS 会话；本机无 Docker／PostgreSQL／xdotool，`pnpm test:browser` 不可运行。已改写并落盘的断言：
  - `apps/web/test/browser/read-only.spec.ts`：新增「单元与工序承载」用例——导航条目指向 `/scope`、旧地址永久解析并保留查询串、单元四项业务字段、设为当前范围后路径不变且范围三元组写回 URL、工序区只读且无维护入口。
  - `apps/web/test/browser/engineering-workspace.spec.ts`：工程上下文用例改用 `/projects/context`；历史 URL 用例拆分为工程上下文只读与单元承载可维护性两段；空间业务修订连续追加用例改为在 `/scope` 从单元列表进入既有表单。
  - `apps/web/test/browser/identification-review.spec.ts`：新增「工程准备二级入口按业务分组呈现，识别域工序模型无维护入口」用例。
  - `apps/web/test/browser/search-dock.spec.ts`、`apps/web/test/browser/view-mode.spec.ts`：按上文第 2、3 项同步。
  - 第二轮已把上述断言从 UI 文案与 DOM 结构改写为语义钩子断言（见「审查与问题处理」），验收意图未变，但改写后的断言同样未经实机执行。
  下一步：由 S08（或具备实机宿主的后续轮次）在真实 PostgreSQL、正式构建与 HTTPS 会话下运行 `pnpm test:browser`，据实机结果修正断言或实现，并回填本节结论。
- **其余 tasks 全部完成**：1.1～6.1、8.1、8.2 已勾选；实机验收以外的必需检查均在本机实际运行并通过。
- 已知限制：范围三元组的 URL 持久化由 S01 D-18 承担，本变更只消费；本轮未改动 S01 的范围条、导航条目表其余字段与搜索停靠契约。
