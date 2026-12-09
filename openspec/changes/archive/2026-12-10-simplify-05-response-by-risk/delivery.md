# 实际交付与交接

## 当前状态与成果

S05（处置域按风险主线聚合呈现）已在 `apps/web` 内完成实现：只改客户端呈现与读法，未新增服务端读面、写命令、领域 Schema、迁移或依赖；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs/**` 与 `openspec/config.yaml` 均未改动。

已实现行为与成果入口（按 IP-ID）：

- **IP-01**（`apps/web/src/pages/responseShared.tsx`）：新增风险主线契约。风险主线键 `responseRiskMainlineKey` 取处置任务条目自带的精确风险输入引用（kind + entityId + versionId，三者同时相等才算同一主线）；`groupResponseTasksByRisk` 只按当前页条目的 `riskInput` 分组，输出顺序沿输入顺序稳定，不重排、不合并、不跨页取数，组本身不派生任何合计；新增措施状态与最新风险等级的字段标签常量与两个投影函数（`RESPONSE_MEASURE_STATUS_FIELD_LABEL`、`RESPONSE_MEASURE_STATUS_LABEL`、`RESPONSE_LATEST_RISK_LEVEL_LABEL`、`responseMeasureStatusLabel`、`responseLatestRiskLevel`）。既有七类关系、八环步骤、记录种类、规范地址三键与旧地址模板表原样保留。
- **IP-02**（`apps/web/src/pages/ResponseTasksPage.tsx`）：目录改为按风险主线分组呈现。主标题「处置任务」与「预警／处置任务」二级入口不变；每条主线给出风险输入摘要、风险输入精确引用与空间范围，主线下的任务逐条保留自身精确引用、措施状态与关联预警计数；选中一条主线即挂载风险主线面板。筛选、续页与页内口径沿用既有 `readWarningTaskCatalog` 读面，页内计数标明「本页 N 条处置任务」。
- **IP-03**（`apps/web/src/pages/ResponseRiskMainlineSection.tsx`，新增）：按 `riskInput` 精确引用分别读取同风险处置任务（`readWarningTaskCatalog({riskInput})`）、同风险已登记预警（`readWarningCatalog({riskInput})`）与该风险输入最新已登记评估记录（`readAssessmentRecordCatalog({riskInput})`）。三段各自进入独立 `PageStateView`，失败只收口自身。等级只取评估记录冻结的 `matrixPlot.riskLevelId`／`riskLevelOrdinal` 并用既有 `RiskBadge` 呈现，页面不重算 P/C、不按当前矩阵解释历史记录；组件不发起任何写命令。
- **IP-04**（`apps/web/src/pages/WarningTaskPage.tsx`）：任务概览卡把措施状态与最新风险等级分列为两个独立字段。措施状态取处置任务自身的登记状态（共享模块单一标签来源）；「最新风险等级」由 `LatestRiskLevelField` 单独读 `readAssessmentRecordCatalog({ riskInput: task.riskInput })`，等级不可读时该行单独收口（并给出重试入口），措施状态、八环导航、子记录三键与关闭确认流程原样保留。概览卡下方挂载 IP-03 的风险主线面板。
- **IP-05**（`apps/web/src/shell/dock/TodoPanel.tsx`）：四来源仍按「待你复核／待你执行」两个语义组并列，各自独立授权、独立计数、独立分页与独立失败，全部 `data-todo-*` 属性保留，未给出跨来源合计。处置类条目补风险主线标识（安全摘要与处置任务引用）；warnings 与 recommendations 两个来源的详情链接改用 `buildResponseWorkspacePath` 构造的规范承载地址，任务版本与子记录三键成套给出；reviews 与 commands 两个来源的路径不变；来源给出的 `risk.levelId` 只按原配置身份展示，不补等级序、不跨来源比较严重度。
- **IP-06**（`apps/web/test/response-risk-mainline.test.ts`，新增）：7 条单元断言覆盖主线键区分、分组保留每个任务自身引用与状态、不同风险输入不并组、组内计数不被相加成主线计数、措施状态与最新风险等级各取自己的来源。
- **IP-07**（`apps/web/test/browser/assessment-warning-response.spec.ts`、`apps/web/test/browser/search-dock.spec.ts`）：处置域与待办断言按新呈现修订（风险主线分组、分列字段、等级不可读的独立收口、四来源不合并计数、风险主线标识与规范承载链接），既有主标题、二级入口、深链与全部 `data-todo-*` 断言保留。

与 proposal 完成判据的对应结论：

| 完成判据 | 结论 | 证据位置 |
| --- | --- | --- |
| 处置任务目录以风险输入为主线呈现，同一风险输入下每个任务各自可见、保留精确版本与登记状态，不同风险输入不并为一条，分组只作用于当前有界页 | PASS（客户端实现 + 单元断言） | `responseShared.tsx` 的 `groupResponseTasksByRisk`；`ResponseTasksPage.tsx`；`response-risk-mainline.test.ts` |
| 选中风险主线可读到该风险输入的已登记预警与最新风险等级，等级取自评估记录冻结矩阵落点，不重算、不按当前矩阵解释历史记录 | PASS（实现层面）；实机取证的浏览器断言 BLOCKED | `ResponseRiskMainlineSection.tsx` 三段独立读取；`WarningTaskPage.tsx` 的 `LatestRiskLevelField` |
| 措施状态与最新风险等级在任务概览中分列为两个独立字段，等级读不到或无权时该字段单独失败，界面无伪造等级、合并状态或占位标签 | PASS（实现 + 静态走查）；浏览器断言 BLOCKED | `WarningTaskPage.tsx` 的 `data-response-measure-status` 与 `data-response-latest-level-state` |
| 待办四来源仍按两个语义组并列、逐来源独立呈现与独立计数，跨来源不出现合计人数或统一风险事件数；处置类条目显示风险主线标识并跳转到规范承载 | PASS（实现 + 单元/静态走查）；浏览器断言 BLOCKED | `TodoPanel.tsx` 的 `TODO_GROUPS_V1`、`todoRiskMainline`、`reviewTodoItemPath` |
| 处置域既有深链、页面主标题与二级入口不变；既有写命令、确认原语与审计语义不变 | PASS | `ResponseTasksPage.tsx` 保留 `WARNING_TABS` 与主标题；`WarningTaskPage.tsx` 未改写关闭命令与 `ConfirmButton` 流程 |
| 既有浏览器规格同步修订并通过；新增分组与分列单元测试通过；typecheck／lint／format:check／openspec:validate 通过 | 部分 BLOCKED：单元测试、typecheck、lint、prettier、变更级 openspec 校验通过；浏览器规格实跑与全仓 `pnpm format:check`、全仓 `pnpm openspec:validate` 的基线失败见「实际验证」 | 见下表 |

## 验收结论

**PASS（客户端实现与可在本机执行的验证）＋ BLOCKED（浏览器验收部分）**。

- 范围内缺陷：本轮自查发现并已修复 2 项（见「审查与问题处理」），无遗留实现缺陷。
- 必需证据缺口：4.1／4.2／4.3 三项浏览器验收在本机不可运行（无 Docker／PostgreSQL／xdotool 宿主），相关任务保持未勾选，如实记为 BLOCKED，不得以静态通过替代。
- 边界：本记录只覆盖客户端呈现与读法。服务端按 `riskInput` 精确筛选能力、评估记录目录排序与冻结矩阵落点均为既有能力，本变更未新增、未改动，也未做服务端实机取证。

## 实际验证

环境：Windows 11 + PowerShell 7.6.10；Node.js 24；pnpm 11.10.0；TypeScript 5.9.3；vitest 4.1.11；prettier 3.9.6；eslint 10.9.1；仓库 `core.autocrlf=true`（工作树 CRLF）。

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01／IP-02／IP-06（WR-R3 风险主线分组保留每个任务的身份；聚合不合并不同口径的计数） | `pnpm test apps/web/test/response-risk-mainline.test.ts` | 合成目录条目夹具：同一 `riskInput` 两任务 + 另一 `riskInput` 一任务 | **通过**（1 文件 / 7 用例） |
| IP-01～IP-06 回归（处置域与待办既有行为断言仍成立） | `pnpm test apps/web/test` | 仓库既有 Web 单元测试（基线 17 文件 / 307 用例） | **通过**（18 文件 / 314 用例全绿，新增 1 文件 7 用例） |
| IP-01～IP-05 类型与静态检查 | `$env:NODE_OPTIONS='--max-old-space-size=12288'; pnpm typecheck` | `tsc -b --pretty false`（不带堆上限在本机 OOM） | **通过**（退出码 0，无输出） |
| IP-01～IP-05 静态规则 | `npx eslint apps/web` | eslint 10.9.1 | **通过**（退出码 0，无告警） |
| IP-01～IP-07 格式 | `npx prettier --check --end-of-line auto <本次 8 个改动文件>` | prettier 3.9.6；`--end-of-line auto` 对齐仓库 CRLF 工作树 | **通过**（All matched files use Prettier code style） |
| IP-01～IP-05 规格落点（两份 delta 与已归档主规格一致） | `openspec validate simplify-05-response-by-risk --strict --no-interactive` | OpenSpec CLI，schema `riskflow-dev` | **通过**（Change 'simplify-05-response-by-risk' is valid，退出码 0） |
| 全仓规格结构 | `pnpm openspec:validate` | `openspec validate --all --strict --no-interactive` | **基线失败（与本变更无关）**：52 passed / 5 failed；5 项均为既有主规格的 requirement 过长告警（`spec/domain/module-interfaces-events-workflows`、`spec/knowledge/structured-scoring-rules-and-applicable-rule-sets`、`spec/platform/http-command-query-sse-shell`、`spec/risk-assessment/engine`、`spec/web/identification-and-review-ui`）。本变更未修改任何 `openspec/specs/**` 文件；与本变更相关的 `spec/web/assessment-warning-and-response-ui` 与 `spec/web/search-and-dock` 均校验通过 |
| 全仓格式 | `pnpm format:check` | `prettier --check .`（默认 `--end-of-line lf`） | **基线失败（与本变更无关）**：`core.autocrlf=true` 使工作树为 CRLF，与 prettier 默认 `lf` 不一致必然报错，未改动的 `apps/web/src/pages/assessmentResponseShared.tsx`、`apps/web/src/pages/ResponseTasksPage.css` 等同样被列出；本次 8 个改动文件已用 `--end-of-line auto` 单独校验通过 |
| IP-07／4.1 处置域浏览器规格 | `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts` | 需要真实 PostgreSQL、正式构建与 HTTPS 会话 | **BLOCKED（未运行）**：本机无 Docker／PostgreSQL／xdotool 宿主；断言已按新呈现修订，待 S08 实机承接 |
| IP-07／4.2 待办浏览器规格 | `pnpm test:browser apps/web/test/browser/search-dock.spec.ts` | 同上 | **BLOCKED（未运行）**：同上；断言已修订（逐来源独立计数、风险主线标识、规范承载链接） |
| IP-07／4.3 处置闭环浏览器规格回归 | `pnpm test:browser apps/web/test/browser/risk-level-response-verification.spec.ts` | 同上 | **BLOCKED（未运行）**：同上；该规格未修改，关闭确认、八环关系与子记录定位的代码路径未改 |
| 根 `pnpm test`、`pnpm acceptance:synthetic`、原生缩放取证 | — | 宿主不可用 | **不适用／BLOCKED（未运行）** |

## 审查与问题处理

本轮自查（逐文件走查 + 静态检查 + 单元回归）发现并已在当前任务内修复：

1. **处置域同一字段出现两套措辞**（目录列「状态／处置中／已关闭」与任务概览行「任务状态／持续归集／已停止归集」并存）。修复：措辞统一到 design D-05 的语义——字段名一律「措施状态」，取值一律「持续归集／已停止归集」，取值表移入 `responseShared.tsx` 作为单一事实源，目录列、目录筛选芯片与任务概览行共用同一投影（`responseMeasureStatusLabel`）。既有语义（closed 只表示停止归集预警，不表示风险解除）不变。
2. **风险主线面板挂载位置导致大段缩进变更**。修复：面板改为在任务概览卡之后独立挂载（使用既有 `loadedTask`），避免为挂载面板而给概览卡整体加一层片段，diff 收敛到实际改动。

另记录两项实现细节（未改变公共契约与业务语义）：

- `responseShared.tsx` 在 IP-01 约定的三个符号之外增加了两个独立字段的标签常量与两个纯投影函数，用于承载 IP-01 要求的「措施状态／最新风险等级的字段标签常量」，并让两个字段的取值来源可被单元测试直接断言。
- 为稳定断言新增的语义化 `data-*` 钩子（不改变 UI 呈现、文案、行为、路由与权限语义）：`data-response-mainline*`（主线分区与面板）、`data-response-task-*`（任务引用／状态／空间／关联预警计数／页内计数）、`data-response-measure-status`、`data-response-latest-level-*`、`data-todo-mainline-*`、`data-todo-page-size`。

计划外文件：无。全部改动落在 implementation-plan 第 7 节的文件清单内（两个新增源文件与测试、四个修改源文件、两个浏览器规格），另加本 change 目录下的 `delivery.md` 与 `tasks.md` 工件。

## 未完成事项与下一步

- **4.1／4.2／4.3 浏览器验收（IP-07）**：断言已按本变更修订，但本机无 Docker／PostgreSQL／xdotool 宿主，三项保持未勾选并记为 BLOCKED。下一步：由具备真实 PostgreSQL、正式构建与 HTTPS 会话的实机阶段（计划中的 S08）执行 `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts`、`.../search-dock.spec.ts`、`.../risk-level-response-verification.spec.ts`，据实回填结果。
- **面板三段独立失败的实机证据**：`ResponseRiskMainlineSection` 的三段独立呈现与独立失败、以及「等级不可读只收口等级一行」的实机取证依赖上述浏览器验收，本轮只有实现与静态走查证据。
- **已知限制**：最新风险等级依赖评估读权与已登记评估记录；无评估读权或该风险输入尚无已登记评估记录时，该字段单独呈现不可用或暂无已登记评估结论，其余处置正文与任务状态不受影响。目录分组只作用于当前有界页，跨页取数与跨来源合计一律不做。
- 交付完成判定：本实现任务在上述 BLOCKED 项移交后即可收口；最终交付仍以 S08 实机验收为准。

### 主调度独立复核

- **门禁重跑**：`pnpm typecheck`（12G 堆）退出码 0；`pnpm test apps/web/test` 18 文件 / 314 测试全绿；`npx eslint apps/web` 0 问题；`openspec validate simplify-05-response-by-risk --strict --no-interactive` 通过；`apps/api`、`apps/worker`、`packages/*`、`openspec/specs`、`openspec/config.yaml` 无改动。
- **措辞统一核对**：字段名「措施状态」与取值「持续归集／已停止归集」有 design D-05（「各有自己的标签与来源」「标签沿用既有语义」）与施工图 IP-01／IP-02（「新增措施状态与最新风险等级的字段标签常量」「措施状态沿 `status` 映射 open／closed」）授权；取值表落在 `responseShared.tsx` 单一事实源，目录列、筛选芯片与任务概览共用同一投影；`closed` 只表示停止归集预警的既有语义未变。属用户可见文案变更，已在此确认。
- **旧地址保留核对**：`/warnings/tasks`、`/warnings/tasks/:taskId` 与 `/response/recommendations/:recommendationId` 路由仍登记在 `app/business-routes.ts`，本轮未改路由与别名；仅待办面板的 warnings／recommendations 详情链接改指规范承载并成套给出任务版本与子记录三键，符合任务 2.1。
- **主线面板核对**：同风险任务、同风险预警、最新已登记评估记录三段各自 `PageStateView` 独立呈现与独立失败；等级只取评估记录冻结的 `matrixPlot` 并用既有 `RiskBadge`，不重算 P/C、不用当前矩阵解释历史记录；预警条目只呈现其自身登记的预警等级、触发类型与确认事实，不映射风险等级徽章。
- **待办面板核对**：全部 `data-todo-*` 属性保留并新增 `data-todo-page-size`；四来源两语义组并列、逐来源独立计数，跨来源无合计；`reviews` 与 `commands` 来源不给出风险主线占位。
- **测试断言核对**：`response-risk-mainline.test.ts` 的 7 条断言全部基于纯函数与结构化字段（主线键、分组结果、条目引用与状态、组内计数、两个字段各自的来源与标签常量），未断言 UI 文案、HTML 结构或字段顺序。
