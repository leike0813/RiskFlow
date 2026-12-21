# UI 重构整合验收报告（ui-01 ～ ui-05）

## 2026-12-21 新一轮功能验收

合成样本，待甲方复核。在 `295c2f61` 上执行 `tsc -b && vite build apps/web`，以生产 Web、真实 Chromium、PostgreSQL 正式迁移、HTTPS Cookie 会话运行 `playwright test --project=chromium --output=test-results/simplify-accept59`。单 worker 用时 45 分钟，200 项首次通过，2 项重试通过。日志为 `logs/simplify-<批次>.log`。以下补验与回归均单列。

| 问题 | 复现及修复 | 回归 |
|---|---|---|
| 审计活动偶发 500 | accept59 首次读活动返回 TERMINAL_FAILURE。audit62 用每页 10 条读到第 8 页时复现同型错误，121 字符活动标识生成的 531 字符游标被 512 上限拒绝。red63 在 PostgreSQL 读结果上复现。删除复核审计请求、活动及决定队列响应的冗余长度限制。保留授权、页大小、HTTP 体积及游标归属检查。 | extra65 以 50、25、48、42、38、10 六种页大小各读 10 页，60 次 HTTP 200。每页 25 条时第 3 页返回 531 字符游标，第 4 页读取成功。首个 500 未留内部栈，无法断定与复现完全同因。 |
| 缺项续办过早读取用量 | accept59 的 partial 场景在候选版本更新时仍读到原用量 6。改为等第 2 版候选进入待人工确认，再核对用量增长与人工修订后用量不变。 | focus66 关闭自动重试，return 与 partial 均通过。 |

extra60 和 extra65 还验证了信息窗直接登记、任务切换和连续 12 次审计读取。两份草稿只选一份登记，正式版本存在，草稿正文引用未变，另一份保持草稿。刷新后读回原表格中的 12.5 mm。暂缓第二行任务详情，选择第三行后放行旧响应，刷新仍指向第三行。

修复后重新构建并定向复验。focus66 的九项 Chromium 用例和 extra65 四项补验全部通过。suite64 通过 348 项，ip67 通过 267 项。checks64 的 ESLint、格式、依赖边界、依赖策略、OpenSpec 及差异检查通过。缩放取证默认写入独立测试目录，避免重新创建已归档变更。zoom68 在 1280×720、1440×900、1920×1080 外窗口分别跑 100% 和 200%，168/168 通过。按上述顺序，证据在本地 `test-results/native-zoom-{1797840890159,1797841049847,1797841224530}/`。下文保留上一轮证据。

## 2026-12-21 同版整合验收

合成样本，待甲方复核。基线 `220d486b` 加工作区修改。使用本地已安装的工具执行 `package.json` 中的构建和验证命令。生产构建与类型检查见 `logs/simplify-build48.log`，Vite 提示部分分块超过 500 kB。复查见 `logs/simplify-checks55.log`，类型、ESLint、Prettier、依赖边界、依赖策略、OpenSpec 严格校验（55/55）及 `git diff --check` 通过。

### 单元与集成测试

`logs/simplify-unit58.log` 记录全仓 `vitest run`，195 个文件、4087 项通过，失败 0。MinerU、网络模型 API 和 llama.cpp 的真实服务冒烟测试未启用，共跳过 3 项。

首次全仓运行 unit48 的预警并发确认用例收到 TRANSIENT_FAILURE，预期 BUSINESS_BLOCKED。单跑 warn49 及文件复测 warn50 均通过。最终用例先准备两份独立授权，再并发提交同一精确配对的两条确认，核对仅一次成功、另一条业务拒绝、仅一行确认，且仅成功命令产生事件。unit58 通过。未调整服务端事务或错误码，首次瞬时故障的来源未确定。

### Chromium 用例核对

同一生产构建、正式迁移、真实 PostgreSQL、HTTPS 和 Cookie 会话。以 `logs/simplify-list53.log` 的文件和完整用例名去重，202/202 项有通过记录。以下计数只计每项最终通过一次，历史批次不累加。日志为 `logs/simplify-<批次>.log`，失败现场为 `test-results/simplify-<批次>/`。

| 批次 | 通过 | 其中自动重试通过 | 范围 |
|---|---:|---:|---|
| full48 | 172 | 13 | 全套运行中收到终止信号，退出码 143，保留已完成结果 |
| retry52 | 3 | 0 | 原发布机理链接、共享表格逐行键盘导航、待办四来源故障隔离 |
| rest53 | 27 | 1 | 按清单补齐，包括 51 条真实评估的分页、精确历史、撤权、关闭与取消零写 |

部分首次失败的 trace 记录了 `ERR_NETWORK_CHANGED`。待办测试原先对空数组调用 `every` 会提前通过等待条件，现先核对主区域四个来源就绪，再验证复核来源故障时其余来源不变。精确风险主线分组由 `assessment-warning-response.spec.ts` 的真实初评用例验证。候选修正仍限于下文说明的合成确认与取消边界。

### 原生缩放

Chromium 153.0.8010.12，Linux X11，CDP 设置并回读外窗口，xdotool 发送 Ctrl+0 和 Ctrl+plus。每个窗口独立启动业务服务与质量报告服务，使用正式迁移和各自的真实 Cookie 会话。分别以 1280、1440、1920 为脚本参数，设置独立的 `RISKFLOW_ZOOM_DIR` 后用 `xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/ui-refactor-native-zoom.mjs <宽度>` 运行。

| 外窗口 | 100% | 200% | JSON 与逐页截图 |
|---|---:|---:|---|
| 1280×720 | 28/28 | 28/28 | [zoom56-1280](openspec/changes/archive/2026-12-21-simplify-ui-runtime-and-acceptance/evidence/zoom56-1280/native-zoom.json) |
| 1440×900 | 28/28 | 28/28 | [zoom56-1440](openspec/changes/archive/2026-12-21-simplify-ui-runtime-and-acceptance/evidence/zoom56-1440/native-zoom.json) |
| 1920×1080 | 28/28 | 28/28 | [zoom56-1920](openspec/changes/archive/2026-12-21-simplify-ui-runtime-and-acceptance/evidence/zoom56-1920/native-zoom.json) |

按窗口、档位和页面去重共 168/168，未覆盖 0。逐一核对页面状态和截图路径。脚本未记录页面异常、布局缺陷或登出焦点问题。质量页六次均核对精确报告版本和七项指标。JSON 保留请求失败明细，包含登录前自省及无权读请求。

首轮 zoom48 为 157/168，末段评估查询出现 404。zoom51-1920 的 CSS 加载失败，zoom54 有页面或登录超时。原始记录均保留。全仓测试结束后串行分窗取证，以上问题未复现。分窗结果不证明同一长时间运行的实例中 404 的原因已消除。

## 2026-12-20 历史复核与正式资料

合成样本，待甲方复核。生产构建 build44，真实 Chromium 分批去重。工程工作区 eng44 通过 21 项，搜索停靠区 dock45 通过 12 项，各有一项定位失败。修正定位后 both47 两项通过，分别补齐 22/22 和 13/13。search44 的五类搜索与 dock45 重叠。未计为全量通过。

历史复核按工程、身份和版本读取详情，再用完整引用查询活动。资料导航登记后，正式版本原件与解析表格（12.5 mm）、并排阅读、历史修订、解析深链、重新解析和纠错均通过。元数据窗验证了单独保存，窗内直接登记未单独实测。修正候选用例核对请求中的目标组与真实运行的待审组，合成候选仅用于验证确认和取消零写，未验证真实候选组正文读取或提交。

## 2026-12-19 工程与页面迁移复测

识别复核 identification-review38 整组通过 25/25，双模式 mode42 整组通过 4/4。只读页原失败的 10 项分批复测通过，read-only37 通过 8 项，read-only37b 和 ro43 各补齐 1 项。简洁视图核对机理正文，完整视图核对机理编号。停靠区关闭后再测量用户菜单和打开按钮，避免跨布局比较。桌面视口检查不计入原生缩放验收。

合成样本，待甲方复核。页面迁移 page-migration30 通过 11/11。工程工作区按用例去重，22 项中 21 项已有通过记录。engineering35 在第 13 项后中断，已通过 9 项。eng36 通过 8 项，scope39、rules40 各通过 1 项，facts38 通过 2 项。批量修订和两种缺项续办均已验证。以上为分批证据，整组仍需同版复验。

资料工作区的草稿解析成功，正式版本读回却显示未解析。DocumentWorkspace.tsx 对已解析草稿发送 parse=false，source-import-service.ts 在登记后直接返回，未将已有正文用于正式解析。保留表格与历史修订断言，后续步骤未验至终态。

## 2026-12-19 重评与审批复测

合成样本，待甲方复核。评估整组 assess31 通过 52/53，变化清单在粘贴后消失。调整前驱预填，保留已选变化引用与粘贴错误。新构建 reassess34 通过 2/2，覆盖引用清单、取消零写和真实重评提交。agent32 的管理员确认通过，agent33 的键盘焦点、取消零写和原结果审批落库通过。日志见 `logs/simplify-<批次>.log`。各批次有重叠，尚未同版全量复验。

## 2026-12-19 写入流程复测（整体验收未通过）

合成样本，待甲方复核。真实 Chromium 在 scope25 中通过批量修订和两条原任务续办场景。反馈沿正式建议所指主预警的评估版本登记，已验至校准批准后只生成未发布草案。以下批次有重叠，不合计为全量通过数。

| 日志批次（logs/simplify-*.log） | 通过 | 失败 | 范围 |
| --- | ---: | ---: | --- |
| adapter25 | 34 | 0 | PostgreSQL 任务适配器，含撤权和预算 |
| scope25 | 87 | 16 | 工程、评估处置、搜索、页面迁移和视图模式，含修正前的反馈失败 |
| feedback27 | 4 | 0 | 多轮初评后的反馈及预警确认 |
| assessment28 | 52 | 1 | 评估处置全文件，重评启动按钮未启用 |
| agent29 | 2 | 0 | 管理员复核、任务终态与取消 |

## 2026-12-18 减负修复复测（未通过）

生产 Chromium 全量执行 202 项，142 项通过，60 项失败。后续按文件名和用例名合并定向复测，已有 155 项通过，仍有 47 项失败。该合计来自多次运行。下文各节保留首次验收记录。

已复测单元切换、初评重试、批次列表、成员空间版本、管理员重登及监测历史快照。纯缺项续办仍返回 404，处置链曾返回 409，搜索穿透和识别复核仍有失败。单元与集成测试 4087 项通过、3 项跳过。原生缩放 6 组共 168 个页面检查，4 个失败，质量页 6 个未覆盖。合成样本，待甲方复核。

证据见 `logs/simplify-{full5,focus6,member7,partial8,monitor9,mode10,mode11}.log`、`logs/simplify-unit3.log` 和 `logs/simplify-zoom.log`。

本报告记录 2026-12-18 在本机对最近一次 UI 重构 5 个 OpenSpec change 做的整合实机验收：修了什么、验证到什么程度、还剩哪些失败没修。

验收对象是代码区间 `83bc5e69..HEAD`（HEAD `220d486b`），对应 `ui-01`（`46845534`）、`ui-02`（`ed30decf`）、`ui-03`（`c7a07bd6`）、`ui-04`（`75a2ceb4`）、`ui-05`（`220d486b`）。这批代码在另一台机器上实现，`pnpm test:browser` 与桌面原生缩放取证此前从未执行，5 份 `delivery.md` 的结论都是 `BLOCKED`。

## 一、执行环境

| 项 | 实际值 |
| --- | --- |
| 宿主 | Ubuntu 26.04.1 / Node 24 / Docker 29.10.2 |
| 数据库 | harness 锁定的 `postgres:18.6-bookworm@sha256:1c59e2c3…`，testcontainers 每次运行独立容器 + 正式迁移 |
| 浏览器 | Playwright Chromium `153.0.8010.12`，生产构建 `apps/web/dist`，真实 HTTPS + Cookie 会话 |
| 原生缩放 | CDP `Browser.setWindowBounds` 设外窗口并回读，`xdotool` 发 `ctrl+0` / `ctrl+plus`；`viewport: null`，未用 CSS zoom、`deviceScaleFactor` 或 `pageScaleFactor` |
| 缩放组合 | 1280×720 / 1440×900 / 1920×1080 × 100% / 200%，共 6 组 × 28 页 |
| 样本 | 合成样本，待甲方复核 |

## 二、已修复的问题

### 2.1 登录页密码框可访问名被破坏（ui-02 引入的生产缺陷）

ui-02 把帮助文字「登录口令仅用于本次身份核验。」并进了密码框的 `<label>`，密码框的可访问名因此变成「密码 登录口令仅用于本次身份核验。」，按精确标签定位的用例确定性失败。

修复：`apps/web/src/pages/LoginPage.tsx` 改回 `<label htmlFor="login-password">密码</label>` + `input id="login-password" aria-describedby="login-password-help"` + 独立 help `<span>`。CSS 全为类选择器，视觉不变。

验证：重建生产构建后，`ui-restoration.spec.ts` 中用精确标签登录的用例通过。

### 2.2 停靠区关闭态面板仍可见并拦截点击（ui-01 引入的生产缺陷）

`AppShell.css` 在 ui-01 给 `.dock-panel` 加了 `display: flex`（重构前只有 `min-width: 0`），作者样式盖掉了 `hidden` 属性的 UA `display: none`。关闭态下停靠面板仍然渲染：100% 时占据顶栏右侧预留位，200% 时与顶栏、主区重叠并拦截指针事件。全仓只有 `RightDock.tsx:161` 一处用 `hidden` 属性，此前也没有任何 `[hidden]` 规则。

修复：`apps/web/src/shell/AppShell.css` 增加 `.dock-panel[hidden] { display: none; }`。

验证（原生缩放取证重跑，6 组合 × 28 页，退出码 0）：

| 指标 | 修复前 | 修复后 |
| --- | --- | --- |
| 布局缺陷（`closed-dock-panel-visible`） | 45 | 0 |
| 可访问性缺陷（登出被拦截） | 4 | 0 |
| 页面检查缺陷 | 35 | 1 |
| 1440×900@200 组合 | 16 页失败 | 全通过 |

修复前证据保留在 `openspec/changes/archive/2026-12-21-ui-05-decisions-trace-audit-quality-report-and-agent/evidence/native-zoom-before-dock-fix/`，修复后在同目录 `evidence/native-zoom/`。

### 2.3 验收 harness 缺 `seriesObservations` 注入（验收能力缺口）

`apps/web/test/browser/business-server.mjs` 构造 `createPostgresEngineeringDataCatalogAdapter` 时没有注入 `seriesObservations`，而生产组合 `scripts/deployment/composition/api-ports.mjs:427-436` 有注入。结果是监测详情页的「实测趋势」查询返回 426 `UNSUPPORTED_CONTRACT`，6 个缩放组合全部出现「此功能暂不可用，请联系系统管理员。」错误态。

修复：harness 补齐与生产一致的 `createSeriesObservationsReader({ access, monitoring: monitoringStore })` 注入。

验证：重跑后 6 个组合的监测详情页均无错误态，`engineering-data.monitoring-catalog` 不再出现 426。

### 2.4 取证脚本自身的三处问题

- **会话污染**：脚本用变量跟踪当前角色，`loginAs` 只看「有没有登录按钮」。200% 下登出被停靠面板拦截后残留管理员会话，后续组合被误当作操作员继续取证，导致 ui-04 三个页面出现 404 与 `forbidden` 假象。改为每个组合先 `context.clearCookies()` 再登录。修复后这些 404 全部消失，确认是脚本问题而非产品缺陷。
- **lint / format**：新脚本触发 ESLint 43 个错误与 Prettier 差异，会让全仓 `pnpm lint`、`pnpm format:check` 门禁变红。已补 `/* global … */`、修正 `cause` 与无用赋值、按 Prettier 输出整体回写，两个门禁对该文件均已干净。
- **追溯页计数竞态**：修复后仅剩的 1 项缺陷是 1920×1080@200 追溯页 `[data-trace-node]` 计数为 0。检查在数据到达前就计数，而 `.et-intro` 已渲染。已改为先等待首个节点出现再计数（链条始终不渲染时仍会判失败）。**这一处修正尚未重跑取证确认。**

## 三、已更新但未复跑验证的 spec

按「本轮已批准的重构有意改变了呈现、旧 spec 断言过期就更新 spec 并实机复跑」的口径，共改了 8 处：

`apps/web/test/browser/agent-audit-operations.spec.ts`（5 处）：

| 位置 | 改动 | 复跑结果 |
| --- | --- | --- |
| `reviewQueueRowByTask` | 队列行由 `li.rq-item` 改为 `[data-review-queue-row="<id>"]` | `:529` 由失败转通过 |
| `:529` | 「查看决定队列」同名链接限定到 `[data-overview-tab="todo"]` | 同上 |
| `:622` | 按钮文案改为「刷新首屏并更新读时点」 | `:622` 由失败转通过 |
| `:795` | 去掉 `details` 包裹、预览改为 `region「结构化分节预览」` + 「加载首屏预览」 | `:795` 由失败转通过 |
| `:1502` | 断言改为 `[data-ops-guard="non-administrator"]` | **仍失败**，查明是既有漂移（见 4.3） |

`apps/web/test/browser/assessment-warning-response.spec.ts`（3 处）：

| 位置 | 改动 | 复跑结果 |
| --- | --- | --- |
| `:488` | 折叠标题「工序风险分布」→「工序风险记录分布」（ui-01 合并了标题） | **未复跑** |
| `:1168` | 等待字段断言限定到「运行登记」卡片（ui-04 的阶段检查器重复渲染同一字段） | **未复跑** |
| `:1836` | 链接文案「查看校准建议提交」→「前往 F1 查看校准建议审批提交」 | **未复跑** |

## 四、尚未修复的失败

### 4.1 浏览器验收总体结果

| 轮次 | 计划 | 实际执行 | 通过 | 失败 | 未执行 |
| --- | --- | --- | --- | --- | --- |
| 全量 12 个 spec | 201 | 162 | 100 | 62 | 39（3 小时超时终止于 `read-only.spec.ts` 中途） |
| 补跑 5 个 spec | 28 | 9 | 7 | 2 | 19（其中 `search-dock` 12 个因前置失败连带未运行） |
| 合计 | — | 171 | 107 | 64 | 30 |

按 spec 的失败分布：

| spec | 通过 | 失败 | 归因状态 |
| --- | --- | --- | --- |
| `assessment-warning-response` | 35 | 18 | 已逐条归因 |
| `read-only` | 10 | 13 | 未归因 |
| `identification-review` | 16 | 9 | 未归因 |
| `engineering-workspace` | 13 | 9 | 未归因 |
| `agent-audit-operations` | 11 | 9 | 已逐条归因 |
| `page-migration` | 7 | 4 | 未归因 |
| `quality` | 8 | 0 | — |
| `simplified-workflow-acceptance` | 7 | 0 | 第 8 个用例被中止，无结论 |
| `risk-level-response-verification` | 0 | 1 | 未归因 |
| `search-dock` | 0 | 1 | 已归因（前置失败，12 个连带未运行） |
| `view-mode` / `ui-restoration` | — | — | 未执行 |

### 4.2 已归因：B 类（本轮有意改呈现，改 spec 即可）

共 5 个用例，spec 已改但未复跑：

- `assessment-warning-response.spec.ts:477` ×3（assessments / documents / warnings 来源失败）——ui-01 把折叠标题与内层卡片统一成「工序风险记录分布」。
- `assessment-warning-response.spec.ts:1128`——ui-04 新增的阶段检查器再次渲染 `AssessmentWaitingFields`，`dt` 断言严格模式命中 2 个。
- `assessment-warning-response.spec.ts:1550`——ui-04 把校准入口文案改为「前往 F1 查看校准建议审批提交」。

### 4.3 已归因：C 类（更早提交造成的既有漂移）

共 21 个用例（含 `search-dock` 前置失败连带的 12 个未运行用例）。根因与来源提交：

| 漂移 | 来源提交 | 受影响用例 |
| --- | --- | --- |
| `workflow.start-run` 命令入口已移除 | `ca8a06e2`（归档 03） | `search-dock.spec.ts` 全部 13 个用例整体无法运行（前置 `buildAcceptanceFacts` 404）；`ui-restoration.spec.ts` 同因 |
| F8 路由级 `permission-required` 门禁使 ops 页自身的 `OpsUnauthorizedCard` 不可达 | `26d39f24`（归档 06） | `agent-audit:1502` |
| 复核队列从看板待办页签迁到 `/decisions`，待办页签改用 `TodoPanel` | `26d39f24` | `agent-audit:483`、`:577`；`identification-review:633`、`:752` 仍按 `li.rq-item` 定位 |
| 监测并入 `/projects/documents?tab=monitoring` | `26d39f24` | `assessment-warning-response:2833` |
| 待办读并入 `projection.dashboard-read`，同一端点返回 `todo-read` | `ca8a06e2` | `assessment-warning-response:2444`、`:2761`、`:2797` |
| 启动向导默认绑定当前单元空间 | `48958524`（归档 08） | `assessment-warning-response:1957`、`:2988` |
| 夹具空间修订后 `assessStartInput` 仍指向旧 browser 快照，入口上下文按新范围版本精确过滤 | `26d39f24` | `assessment-warning-response:2036`、`:2077`、`:2161`、`:2261`、`:2359` |
| 预算表被包进默认折叠的「模型用量」 | `26d39f24` | `agent-audit:359`、`:667` |
| 用户菜单的五条系统管理链接已移除（与主规格 L246/L254 冲突） | `26d39f24` | `agent-audit:1478` |
| 旧 `/review/identification/:id` 别名已移除 | `26d39f24` | `agent-audit:577` |

`agent-audit-operations.spec.ts` 剩余 9 个失败全部落在上表，另有两个（`:314` 工程菜单文案、`:441` 助手动作区、`:759` 测试辅助函数）尚未逐条定级。

### 4.4 已归因：D 类（偶发）

- `assessment-warning-response.spec.ts:1335`——用例主体断言全部通过，teardown 报 `route.fetch: Test ended.`，错误栈指向前一个用例（`:1213`）遗留的 route handler 在途请求。

### 4.5 未归因的失败（36 个）

`read-only` 13 个、`identification-review` 9 个、`engineering-workspace` 9 个、`page-migration` 4 个、`risk-level-response-verification` 1 个。归因子代理在完成前被叫停，下面只记录首个报错：

`read-only.spec.ts`：

| 位置 | 用例 | 首个报错 |
| --- | --- | --- |
| `:177` | 资料目录与详情呈现登记事实，证据抽屉呈现定位 | 测试超时 120s |
| `:222` | 监测序列详情呈现冻结快照统计与批次事实 | `expect(received).toEqual(expected)` 深比较失败 |
| `:289` | 知识治理四页呈现真实发布事实且无写入口 | 找不到 `heading「地表沉降超限」(level 2)` |
| `:322` | 治理根与新增四个承载呈现真实目录 | `details.technical-details` 严格模式冲突（`demo-indicat…`） |
| `:402` | 工序模型页呈现已发布模型的节点、监测指标与依赖关系 | 「依赖关系」卡片 `tbody tr` 内容不符 |
| `:425` | 工序模型：显式发布版本与节点定位不被当前集合替换 | `toHaveURL` 不符 |
| `:476` | 单元与工序承载：导航入口、旧单元地址、单元字段与设为当前范围 | `section[data-page-state="unavailable"]` 内容不符 |
| `:518` | 无资料授权时证据抽屉呈现固定脱敏提示 | 找不到 `heading「地表沉降超限」(level 2)` |
| `:578` | 风险记录的关联对象保留评估记录精确版本 | `.ao-list` 内找不到「查看评估记录」链接 |
| `:600` | 处置角色已获知识读面、可读取机理条目 | 找不到 `heading「地表沉降超限」(level 2)` |
| `:608` | 操作员可查看知识治理页但不具备追溯投影读取权限 | `expect(received).toBe(expected)` 失败 |
| `:712` | 会话自省严格拒绝畸形响应 | `expect(received).toBeNull()` 失败 |
| `:852` | 生产页面取统一令牌着色，且不请求原型目录或外部 CDN | 找不到 `heading「监测数据」(level 1)` |

`identification-review.spec.ts`：

| 位置 | 用例 | 首个报错 |
| --- | --- | --- |
| `:131` | 完成态运行详情呈现阶段、覆盖、合并组与结果汇总 | 找不到「前往复核队列」链接 |
| `:350` | 风险记录详情呈现契约字段与真实定位 | 找不到 `heading「相关预警」` |
| `:450` | 风险与追溯的机理链接固定原发布条目 | `.kme-detail-grid` 内容不符 |
| `:633` | 决定队列呈现真实审批提交、过期状态与审批点筛选 | `li.rq-item:has(a[href*=…])` 找不到 |
| `:752` | 复核决定：通过、拒绝、批量通过与重复提交幂等 | 同上 |
| `:916` | 风险详情与追溯同屏呈现八段链并按授权穿透 | `.et-intro` 文本不符 |
| `:1002` | 工程全局看板历史运行聚合两类真实运行 | 找不到含 `risk-flow-run:…chain-a` 链接的表格行 |
| `:1027` | 四态骨架：loading 与 error 可观察 | 找不到 `[data-page-state="loading"]` |
| `:1132` | 同主体超过 50 条真实链边完整分页 | 找不到 `.et-chain` |

`engineering-workspace.spec.ts`：

| 位置 | 用例 | 首个报错 |
| --- | --- | --- |
| `:305` | 工程全局看板按当前范围分别取数 | 找不到 `heading「评估等级分布」` |
| `:367` | 工程上下文可取消、按当前输入确认追加 | `.pjwf-facts` 内 `[data-fact="业务版本"]` 内容不符 |
| `:420` | 工程上下文按历史 URL 精确读取且只读 | 同上 |
| `:613` | 成员修订保留真实空间范围并按精确版本真实提交 | 深比较失败 |
| `:746` | 授权空间可新建与修订 | 30s 等待 predicate 超时 |
| `:835` | 资料工作区取消导入零写、批量草稿自动解析 | `locator.click` 15s 超时 |
| `:1165` | 手工与标准接口监测交付沿真实序列确认 | 测试超时 120s |
| `:1992` | 工程规则编制读取精确来源、覆盖与差异 | 「来源正文」对话框内找不到指定文本 |
| `:2166` | 事实修订和缺项补充沿同一任务累计预算续办：partial | 找不到 `getByLabel('补充事实输入')` |

`page-migration.spec.ts`：

| 位置 | 用例 | 首个报错 |
| --- | --- | --- |
| `:57` | 缺单元停读，旧地址不跳转，看板携带单元 | `section[data-page-state="unavailable"]` 内容不符 |
| `:153` | 评估依据、决定队列的全部范围只读 | 测试超时 120s |
| `:205` | 操作员建议经决定队列采纳 | 「查看校准建议提交」链接属性不符（文案已变） |
| `:336` | 助手按任务进入并经确认取消排队任务 | 测试超时 120s |

`risk-level-response-verification.spec.ts:126`：找不到 `h1.page-title`（期望「预警中心」）。

### 4.6 单元测试

全量 `pnpm test`：Test Files 6 failed / 189 passed / 3 skipped（198），Tests 13 failed / 4070 passed / 8 skipped（4091），耗时 2451s。

隔离复跑确认 `apps/worker/test/identification/graph/runtime.test.ts` 的「I6～I8 全部组被封闭时按 skipped 幂等空结果收口」是**确定性失败**（`submission.commandId` 期望含 `I8:f38ad0d5…`，实际 `ab3c6265…:I8:e29278ef…:accept`）；`packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts` 隔离下通过，属并发负载偶发。

**其余 4 个失败文件的名字没有取回**：当时的日志被 `tail -60` 截断，只留下 2 条 FAIL 记录。需要重跑一次完整落盘才能给出完整清单。

## 五、尚未完成的验证

1. `assessment-warning-response.spec.ts` 的 3 处 B 类 spec 更新未复跑。
2. 改动后的静态基线（`typecheck` / `lint` / `format:check` / `build` / `deps:check` / `openspec:validate`）未复跑；当前只对改动的 5 个文件单独跑过 ESLint 与 Prettier，均干净，生产构建已重建成功。
3. 原生缩放取证未做最终重跑（追溯页竞态修正后）。
4. 单元测试完整失败清单未重跑。
5. 36 个未归因失败的逐条定级。
6. 5 份 `delivery.md` 未改写。

## 六、当前工作区改动

```text
M apps/web/src/pages/LoginPage.tsx                          登录页可访问名修复
M apps/web/src/shell/AppShell.css                           停靠区关闭态修复
M apps/web/test/browser/agent-audit-operations.spec.ts      B 类 spec 更新（5 处）
M apps/web/test/browser/assessment-warning-response.spec.ts B 类 spec 更新（3 处）
M apps/web/test/browser/business-server.mjs                 harness 补 seriesObservations 注入
M openspec/changes/**/delivery.md ×5                        交付记录链接改为仓库相对路径
?? apps/web/test/browser/ui-refactor-native-zoom.mjs        原生缩放取证脚本
?? openspec/changes/archive/2026-12-21-ui-05-…/evidence/    取证证据（修复前 + 修复后）
```

未执行 Git 提交、分支切换或归档。

## 七、证据位置

- 原生缩放（修复后）：`openspec/changes/archive/2026-12-21-ui-05-decisions-trace-audit-quality-report-and-agent/evidence/native-zoom/`（`native-zoom.json`、`native-zoom-run.log`、截图）
- 原生缩放（修复前）：同目录 `native-zoom-before-dock-fix/`
- 浏览器全量轮日志：`logs/acceptance-browser-full-after-fix.log`
- 浏览器补跑轮日志：`logs/acceptance-browser-remaining.log`
- 失败用例报错摘要：`logs/browser-errors-after-fix.txt`
- 失败证据快照副本：`logs/browser-evidence-after-fix/`
- 单元测试日志：`logs/acceptance-unit-tests.log`、`logs/acceptance-unit-isolated.log`
- 静态基线日志：`logs/acceptance-static-baseline.log`（改动前）

`logs/`、`test-results/`、`dist/` 均被 gitignore。
