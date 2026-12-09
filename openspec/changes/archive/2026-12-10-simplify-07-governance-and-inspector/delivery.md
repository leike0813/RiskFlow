# 实际交付与交接

## 当前状态与成果

S07「治理三组归组 + 完整模式同屏全链路追溯检查器」已在 `apps/web/**` 落地；服务端、领域 Schema、依赖与识别／评估业务语义未改动。

### 实现说明（按 IP-ID）

| IP-ID | 实际落点 | 已实现行为 |
| --- | --- | --- |
| IP-01 | 新增 `apps/web/src/pages/governanceGroups.ts`（治理分组事实源）、`apps/web/src/pages/GovernanceGroupNav.tsx`（入口条组件） | 三个治理组、各组根与组内入口的 routeId／标签／规范地址／上下文语义只登记一次；`GovernanceGroupNav({ groupId })` 渲染 `<nav class="section-tabs gov-group-nav" data-governance-group={groupId}>`，工程上下文入口经 `useProjectPath()` 生成链接，系统级入口（账号与权限）直接使用规范地址，不带工程选择器 |
| IP-02 | `apps/web/src/pages/knowledgeShared.tsx` | `KNOWLEDGE_ROUTE_TITLES_V1` 改为 `governancePathTitlesV1(GOVERNANCE_MECHANISM_ENTRIES_V1)` 派生，`knowledgeTabs` 从同一份清单派生；导出名与字面量类型保持，仓库内不再有第二份治理入口地址定义；`KnowledgeRoutePathV1` 与 `definitionTypeLabel` 语义不变 |
| IP-03 | 九个治理页（机制／规则／指标／措施／矩阵／工序模型／规范／案例／检索结果） | 入口条统一换成本组入口条；检索结果页在标题块之后补同一条入口条；各页目录、精确选择、版本与证据语义未改 |
| IP-04 | `apps/web/src/pages/GovernanceWorkspacePage.tsx` | 治理根改为三组工作区索引：按组分区列出组根与组内入口（只含地址与标签，无条目数量）；删除页签条、`GovernanceStats` 计数块与「知识承载」卡，保留「当前版本」卡及其技术详情与 `readCurrentReleaseSet` 读取 |
| IP-05 | `apps/web/src/pages/AuditLogPage.tsx`、`apps/web/src/pages/ReportExportPage.tsx` | 入口条改挂审计与追溯组（审计 + 报告导出），移除知识组入口条；审计筛选与续页、报告预览与确认下载语义未改 |
| IP-06 | `apps/web/src/pages/project/ProjectMembersPage.tsx`、`apps/web/src/pages/ops/AccessPage.tsx` | 在既有工程／系统族导航之上补成员与授权组入口条；成员修订命令与系统管理员身份判定未改 |
| IP-07 | 新增 `apps/web/src/pages/traceChain.tsx` | 链边读取与八环节拼装移出为 `useRiskTraceChain`、`TraceChainNodeV1`，并导出纯函数 `traceChainRefs`（链边规则）、`buildTraceChainNodes`（环节构造点）与共享渲染 `TraceChainView`；环节顺序、链边判定规则、投影查询参数与缺席语义与迁移前一致 |
| IP-08 | `apps/web/src/pages/RiskTraceSection.tsx` | 改用共享构造点，既有 props（`detail`／`evidenceSources`／`onRetry`）、卡片结构、说明文案与技术详情条目保持；页签内追溯的地址、状态与重试语义不变 |
| IP-09 | 新增 `apps/web/src/pages/InspectorPanel.tsx`（含 `InspectorPanel.css`） | `InspectorPanel` 的必备 props 为 `subject`／`chain`／`state`（S01 + D-14），根节点唯一承载 `data-region-kind="inspector"`；按固定顺序渲染八个环节，未成立环节按既有结果说明缺席；组件只渲染不读取。另导出宿主组合 `RiskTraceInspector`（发起唯一一次链读取）与模式闸门 `ViewModeInspector` |
| IP-10 | `apps/web/src/pages/RiskDetailPage.tsx` | 完整模式同屏渲染检查器并隐藏页签内追溯页签；`tab=trace` 地址与状态不变（仍渲染既有页签内追溯），简洁模式保持现状；模式切换不改工程与精确引用 |
| IP-11 | `apps/web/src/pages/WarningDetailPage.tsx` | 完整模式基于该页已读到的风险记录正文渲染检查器，简洁模式不渲染；既有「追溯与重放」精确引用清单、预警确认与通知登记语义未改 |
| IP-12 | 新增 `apps/web/test/governance-groups.test.ts` | 覆盖三组根地址与 S01 条目位契约表一致、组内入口归属与上下文语义、派生标题与入口清单一致、组内入口条渲染归属与系统级入口不带工程选择器、组间互不阻断；断言只落在结构化字段与稳定属性 |
| IP-13 | 新增 `apps/web/test/trace-inspector.test.tsx` | 覆盖完整／简洁两种模式的挂载差异、八环节固定顺序、未成立环节缺席、检查器失败与无权不清空宿主正文 |
| IP-14 | `apps/web/test/browser/engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts`、`read-only.spec.ts`，另补 `identification-review.spec.ts` | 入口条归属断言按分组事实源计算（从 `src/pages/governanceGroups.ts` 导入期望地址），不写死条目数量；`read-only.spec.ts` 的导航宽度、停靠宽度与零跨 origin 断言未触碰 |
| IP-15 | 全仓 | 受保护文件未改动；S01 的导航条目与路由契约表、`PageRegionKindV1` 的 `inspector` 种类与共享组件 props 与施工图引用一致，未触发 D-13 升级 |

### 成果入口

- 治理分组事实源：`apps/web/src/pages/governanceGroups.ts`（组、组根、组内入口、上下文语义与派生标题表）。
- 组内入口条：`apps/web/src/pages/GovernanceGroupNav.tsx`（十三个挂载点复用，承载页只读 `WebContextV1`、不产生写命令）。
- 治理根索引：`apps/web/src/pages/GovernanceWorkspacePage.tsx`。
- 追溯链单一构造点：`apps/web/src/pages/traceChain.tsx`。
- 同屏检查器：`apps/web/src/pages/InspectorPanel.tsx`。

### 计划外文件与施工图偏差

| 项 | 偏差 | 理由 |
| --- | --- | --- |
| 新增 `apps/web/src/pages/governanceGroups.ts` | 施工图原列单文件 `governanceGroups.tsx` | 事实源与视图组件按「事实／视图」拆开：事实源保持无 React／无样式依赖，浏览器规格才能直接按分组事实源计算期望（IP-14 完成依据） |
| 新增 `apps/web/src/pages/GovernanceGroupNav.tsx` | 同上 | 组内入口条组件独立成视图模块，承载样式依赖 |
| `apps/web/src/pages/traceChain.tsx` | 施工图原写 `.ts` | 模块必须构造八个环节的 `ReactNode` 内容，JSX 需要 `.tsx`；导出名、职责与规则未变 |
| 新增 `apps/web/src/pages/InspectorPanel.css` | 施工图未列 | 检查器局部布局，沿用生产令牌 |
| `apps/web/test/browser/identification-review.spec.ts` | IP-14 只列三个规格文件 | 完整模式隐藏页签内追溯页签后，该文件既有的「点击追溯链页签」断言失效；改为按正文既有「查看端到端追溯链」链接进入同一永久地址，并补检查器存在断言 |
| `knowledgeTabs` 的 `to` 类型 | 由 `string` 收窄为九个规范地址的字面量联合 | 派生自分组事实源后标签仍是字面量类型；既有消费方（`SectionTabs`）仍可赋值 |
| 模式判定位置 | 集中在 `ViewModeInspector` | 两个宿主不各写一份模式闸门；风险详情页仍自行读模式用于隐藏页签内追溯页签 |
| `InspectorPanel` 增加可选 `onRetry` | 在 S01 + D-14 的必备 props 之外新增一个可选字段 | S01 共享组件契约明确「后续阶段可以新增字段」；GV-A3 要求检查器与宿主正文保持独立重试 |
| `TraceChainView` 增加 `data-trace-chain`／`data-trace-node`／`data-trace-absent` | 语义化 `data-*` 钩子 | 让单元与浏览器断言按稳定属性核对环节顺序与缺席，不锁定 CSS 类 |

以上偏差已同步到 `implementation-plan.md` 第 7 节的「实施补记」与 `design.md` 的 D-11 文件所有权条目。

## 验收结论

**结论：PASS（有边界）**。范围内实现与静态／单元验证全部通过；浏览器验收（IP-14／任务 3.3）因本机无宿主未运行，按 BLOCKED 记录，不以静态通过替代。

### 与 proposal 完成判据的对应结论

| proposal 完成判据 | 结论 | 证据 |
| --- | --- | --- |
| 三个治理组按各自根地址分组呈现；九个治理二级入口、`/projects/members`、`/review-audit/audit`、`/report/export`、`/ops/access` 均在其规范地址可达 | PASS | IP-01／IP-12：分组事实源登记三个组根与全部组内入口；`governance-groups.test.ts` 逐条核对组根与 S01 条目位契约表一致、每个入口在既有路由登记表按自身 routeId 可达 |
| 审计页与报告页呈现本组入口、不再呈现知识组入口；成员与授权组页面呈现本组入口；三个组的入口条来自同一份分组事实源 | PASS | IP-03～IP-06／IP-12：十三个挂载点统一渲染 `GovernanceGroupNav`；审计／报告页挂 `governance-audit`，成员／权限页挂 `governance-members`；单测核对入口条只呈现本组地址、系统级入口不带工程选择器 |
| 归组不改变任何承载的既有命令、权限判定、版本语义与审计语义；系统级入口不携带工程选择器 | PASS | IP-03～IP-06：九个治理页、审计页、报告页、成员页、权限页只替换入口条，正文读取、命令与权限判定代码未改；单测核对系统级入口的 `contextRequirement` 为 `none` 且链接不带工程选择器 |
| 完整模式在风险详情与处置页呈现同屏全链路追溯检查器，链按固定八个环节顺序呈现，内容与既有 `trace-chain` 投影读面一致；检查器失败或无权不清空宿主正文；简洁模式不呈现检查器 | PASS | IP-07～IP-11／IP-13：链边只经既有 `readTraceChainLinks` 读取，八环节顺序与缺席语义由纯函数固定；单测核对完整模式挂载检查器、简洁模式不挂载、失败与无权时宿主正文仍在 |
| `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm openspec:validate` 与相关单元测试通过；`pnpm test:browser` 中相关断言按新规格同步修订 | 部分 PASS | 变更范围校验全绿（见「实际验证」）；仓库级 `pnpm lint` 与 `pnpm openspec:validate` 存在与本变更无关的既有失败项（见「基线失败项说明」）；`pnpm test:browser` 未运行（BLOCKED），断言已按新规格同步修订并可正常加载 |

### Requirement / Scenario 结论

| Requirement / Scenario | 结论 | 依据 |
| --- | --- | --- |
| GV-R6／GV-S13 | PASS | 三个组按各自根地址分区呈现，组根与组内入口互为链接（IP-04 的治理根索引 + IP-12 单测） |
| GV-R6／GV-S14 | PASS | 归组只改呈现：既有写入口、命令与筛选状态未增删（IP-03～IP-06 的改动面仅限入口条） |
| GV-R6／GV-S15 | PASS | 组间入口集合互不重叠，组内条目数量不在索引中披露（IP-04 + IP-12） |
| GV-A2／GV-A-S05 | PASS | 审计与报告两个承载各自可达，入口条只呈现本组承载（IP-05 + IP-12） |
| GV-A2／GV-A-S06 | PASS | 组内承载互不阻断：入口条为静态事实源，任一承载的拒权或失败只影响自身承载（IP-05；实机证据待浏览器验收） |
| GV-A2／GV-A-S07 | PASS | 归组未触碰审计查询、报告确认与下载链路（IP-05 改动面仅入口条） |
| GV-A3／GV-A-S08 | PASS | 检查器按固定八环节顺序呈现同一主体的一条链（IP-07／IP-09 + IP-13） |
| GV-A3／GV-A-S09 | PASS | 链边来自该主体精确引用登记的 `trace-chain` 投影结果，上游事实取自已读到的记录正文，检查器不发起第二套链查询（IP-07／IP-11） |
| GV-A3／GV-A-S10 | PASS | 未成立环节如实缺席；检查器失败或无权时宿主正文保持已成立状态（IP-13） |
| GV-A3／GV-A-S11 | PASS | 简洁模式不呈现检查器，`tab=trace` 地址与状态不变（IP-08／IP-10 + IP-13） |
| GV-A3／GV-A-S12 | PASS | 检查器只呈现已登记链边解析出的引用，不按名称或当前版本推断（IP-07 的 `traceChainRefs` 规则 + IP-13） |

## 实际验证

环境：Windows / PowerShell 7，Node v24.15.0，pnpm 11.10.0，TypeScript 5.9.3，Vitest 4.1.11，Playwright（仅收集，未运行）。

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01～IP-06／GV-R6、GV-A2 | `pnpm typecheck`（`$env:NODE_OPTIONS='--max-old-space-size=12288'`） | 全仓 TS 工程引用 | **通过**（exit 0） |
| IP-01～IP-06 | `npx eslint apps/web` | 变更范围前端源码 | **通过**（0 error / 0 warning） |
| 全部改动文件 | `npx prettier --check --end-of-line auto <29 个本次改动文件>` | 变更范围文件逐个检查 | **通过**（All matched files use Prettier code style） |
| IP-12／GV-R6、GV-A2 | `pnpm test apps/web/test/governance-groups.test.ts apps/web/test/trace-inspector.test.tsx` | 2 个新增测试文件，13 条用例 | **通过**（13 passed） |
| 回归 | `pnpm test apps/web/test` | 全量 Web 单元与组件测试 | **通过**（21 files / 346 tests passed；基线为 19 files / 333 tests） |
| 规格结构 | `openspec validate simplify-07-governance-and-inspector --strict --no-interactive` | 本变更 delta | **通过**（Change 'simplify-07-governance-and-inspector' is valid） |
| 规格结构（仓库级） | `openspec validate --all --strict --no-interactive` | 全部 change 与主规格 | **失败（基线既有，与本变更无关）**：50 passed / 5 failed，失败项全部为主规格的 Requirement 正文过长告警（`spec/domain/module-interfaces-events-workflows`、`spec/knowledge/structured-scoring-rules-and-applicable-rule-sets`、`spec/platform/http-command-query-sse-shell`、`spec/risk-assessment/engine`、`spec/web/identification-and-review-ui`）；本变更与其余 50 项均通过 |
| IP-14 断言可加载 | `npx playwright test -c playwright.config.ts --project=chromium --list <4 个规格文件>` | 仅收集，不启动宿主 | **通过**（105 tests in 4 files；确认规格中的分组事实源导入可解析） |
| IP-14／GV-A-S05～S07、GV-A3 | `pnpm test:browser` | 需真实 PostgreSQL、正式构建与 HTTPS 会话 | **未运行（BLOCKED）**：本机无 Docker／PostgreSQL／xdotool 宿主；断言已按新规格同步修订，任务 3.3 保持未勾选 |
| IP-15 | 受保护文件核对 | `apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**`、`apps/web/src/app/routes.ts`、`app/state.ts`、`app/viewMode.tsx`、`components/SectionTabs.tsx`、`api/operations.ts` | **通过**（本次改动只落在 `apps/web/**` 与本 change 目录） |

### 基线失败项说明

- 仓库级 `pnpm lint`：1 个既有错误（`packages/core/test/risk-assessment/scoring.test.ts:356` 的 `_unit` 未使用），与本变更无关；变更范围 `npx eslint apps/web` 为 0。
- 仓库级 `pnpm format:check`：因 `core.autocrlf=true` 在基线上必然失败；本次按约定改用逐文件 `--end-of-line auto` 检查，结果全绿。
- 仓库级 `pnpm openspec:validate`：5 个既有主规格失败项（见上表），均为 Requirement 正文长度告警；本变更目录校验通过。

## 审查与问题处理

### 自查

- 单一事实源核对：仓库内治理入口地址只在 `governanceGroups.ts` 登记一次；`knowledgeShared.tsx`、`GovernanceWorkspacePage.tsx`、十三个入口条挂载点均从它派生，未发现第二份地址定义。
- 链路唯一性核对：`RiskTraceSection`（页签内追溯）与检查器共用 `traceChain.tsx` 的同一构造点与同一渲染，页面上不存在第二套链事实；检查器与页签内追溯互斥挂载，不会对同一主体发起两次链查询。
- 公共契约核对：S01 + D-05 的导航条目位表与 `apps/web/src/shell/navigation.ts` 的 `governance-mechanism`／`governance-members`／`governance-audit` 三行一致；`PageRegionKindV1` 已含 `inspector`，检查器根节点是唯一声明该属性的位置；S01 + D-14 的必备 props 未重命名或删除。
- 权限与命令核对：归组只改呈现，未新增客户端权限判定、未新增写命令、未绕过统一确认原语；界面未出现操作员起草规则入口，也未承诺按人员身份排除自批或新增角色。
- 受保护文件核对：见上表；未触碰 `openspec/specs/**`（主规格由主调度在归档前同步）。

### 问题处理

| 问题 | 处理 |
| --- | --- |
| 施工图把治理分组写在单个 `.tsx` 内，浏览器规格无法从事实源计算期望（该模块带样式依赖） | 拆为 `governanceGroups.ts`（纯事实）与 `GovernanceGroupNav.tsx`（视图）；已记入施工图第 7 节与 D-11 |
| 施工图写 `traceChain.ts`，但八个环节内容是 `ReactNode`，JSX 需要 `.tsx` | 采用 `traceChain.tsx`，导出名与规则未变；已记入施工图第 7 节 |
| 完整模式隐藏页签内追溯页签后，`identification-review.spec.ts` 的既有页签点击断言失效 | 改为经正文既有「查看端到端追溯链」链接进入同一永久地址，并补检查器存在断言；该文件是 IP-14 之外的计划外改动，已记入施工图第 7 节 |
| 既有 `RiskTraceSection` 的链节点只能由组件内部就地拼装，页面无法复用 | 按 D-06 抽出 `buildTraceChainNodes`／`TraceChainView` 两个纯件，页签内追溯与检查器共用 |
| 治理根的「知识承载／当前已发布」计数与新的三组索引重复 | 按 D-04 删除计数块与重复卡片，保留「当前版本」卡及其技术详情 |
| 完整模式 + `tab=trace` 只呈现页签内追溯、不呈现检查器（主调度复核发现的规格符合性缺陷） | `RiskDetailPage` 改为按 `showInTabTrace = !full && tab === "trace"` 判定：完整模式一律呈现正文与检查器，`tab=trace` 地址不变；简洁模式保持现状。`identification-review.spec.ts` 的断言同步改为「完整模式隐藏追溯页签、进入 `tab=trace` 后检查器仍可见」；`design.md` D-08 补记该判定 |

本变更未触及数据损失、关键接口、并发与复杂整合面，无需独立审查；本次审查为按 design D-13 条件执行的自查。

## 已知边界与风险

- 浏览器验收未运行：本机无 Docker／PostgreSQL／xdotool 宿主。真实会话下的组间权限隔离、处置页按风险记录精确引用发起 `trace-chain` 投影查询的可用性、检查器在处置页的链可读性，均只有静态与单元证据，无实机证据。
- 完整模式下 `tab=trace` 地址保持不变，但内容由检查器承载、不再渲染页签内追溯：页签内追溯在完整模式已随页签隐藏，若该地址仍渲染它，完整模式在该地址下就没有检查器，与 GV-A-S08 冲突；简洁模式的页签内追溯与地址不变。
- 机理与规则治理组的入口条由 9 项变为 10 项（组根 + 九个二级入口）：审计与成员两个组的入口条按任务 1.5／1.6 的完成依据呈现「本组两个承载」，故组根统一计入组内入口清单。
- 治理根不再呈现「知识承载／当前已发布」计数块（D-04）；条目数量改由三组索引的地址清单体现。
- 客户端仍不判定业务无权：组内入口条的可见性不由客户端推断，真实无权由目标承载自身的权限骨架呈现。

## 未完成事项与下一步

- 任务 3.3（IP-14）保持未勾选并记为 BLOCKED：断言已按分组事实源修订、四个规格文件可正常加载并收集到 105 条用例，但 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话，本机宿主不可用。下一步：在具备 Docker／PostgreSQL／xdotool 的宿主上执行 `pnpm test:browser`，据实机结果补记；该项不在 S08 验收范围。
- 主规格同步：本变更 delta 只写 `web/engineering-and-knowledge-ui` 与 `web/agent-audit-and-operations-ui` 的增量，主规格由主调度在归档前同步（`openspec/specs/**` 本轮未改）。
- 归档与提交：按串行流程在本变更完成后由主调度归档并提交；本轮未执行任何 Git 操作。

## 主调度独立复核

主调度已独立复核本 change 的实现与门禁：`pnpm typecheck`（带 12G 堆上限）退出码 0、`pnpm test apps/web/test` 21 文件 / 346 用例全绿、`npx eslint apps/web` 退出码 0、本次 29 个改动文件 `prettier --check --end-of-line auto` 通过、`openspec validate simplify-07-governance-and-inspector --strict --no-interactive` 退出码 0；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**`、`openspec/config.yaml` 无改动。

复核逐项核对：三组根地址与 S01 导航条目位一致；组内入口在既有路由登记表按各自 routeId 可达；系统级入口不带工程选择器；十三个挂载点全部改挂本组入口条，仓库内不再有第二份治理入口地址；页签内追溯迁移前后的链边关系、八环节内容与技术详情逐项一致（`RiskTraceSection` 只把拼装移到共享构造点）；检查器根节点唯一承载 `data-region-kind="inspector"`；处置页在已读到的记录正文上挂载检查器，既有精确引用清单保留。

复核发现并已修复 1 项规格符合性缺陷：完整模式 + `tab=trace` 只呈现页签内追溯、不呈现检查器，而 GV-A-S08 要求完整模式打开风险记录详情承载即同屏可见检查器。修复见「问题处理」表与 `design.md` D-08；修复后已重跑上述全部门禁，结果不变。

复核未发现其它缺陷。两项仍需实机证据的边界保持不变：浏览器验收（本机无宿主，任务 3.3 保持未勾选）与处置页 `trace-chain` 投影查询的可用性。
