# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`5a0719cce635bfce12e13b4a2b1fcc0212f3b57a`（`接线范围条的评估单元与本次工序选项`）。工作树除本 change 目录外干净。
- 直接依赖：已归档 `2026-12-10-simplify-09-wire-scope-ribbon-options`（范围条评估单元与本次工序选项来源）、`2026-12-10-simplify-08-accept-simplified-workflow-frontend`（实机验收规格）。
- 权威来源：`design.md` 的 D-01～D-09；`investigation.md` 的漂移点与实验结论。本 change 声明 `skip_specs: true`，没有规格级行为变化，因此施工图按 design 决策映射，不虚构 Requirement/Scenario。
- 就绪判断：定位器目标已核实（范围条 `data-scope-ribbon="true"` 与三个选择器顺序），失败形态已用本机 Playwright 与 Chromium 在等价 DOM 上复现，施工图可写清。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/shell/ScopeRibbon.tsx` 的 `ScopeRibbon`（容器 `data-scope-ribbon="true"`，第一个 `<select>` 为工程） | 规格按语义化属性定位，不新增测试专用标记 | 不在测试里复制范围条的选项来源、写入规则或上下文动作语义 |
| IP-02 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 的范围条取证写法（`[data-scope-ribbon="true"] select` 的 `nth(0)`） | 同一 locator 形态，保持仓库内一致 | 不复制该规格的选项断言与双向引用转换 |
| IP-03 | `apps/web/test/browser/read-only.spec.ts` 的 `openDetails`、`openUserMenu`、`revealIdentifier` | 保留；仅去掉 `selectProject` 对 `openDetails` 的调用 | 不改 `openDetails` 的语义与其它调用点 |
| IP-04 | `apps/web/test/browser/assessment-warning-response.spec.ts` 的 `openEngineeringMenu` | 保留给资料来源相关用例；不再用于取工程 `<select>` | 不改资料来源声明的定位与断言 |

## 3. 代码变更映射

| IP-ID | Task | design 决策 | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | D-01、D-02 | `apps/web/test/browser/read-only.spec.ts` 的 `selectProject`（现 128–139 行） | 删除 `.app-engineering-menu` 的开合与 `div[aria-label="工程上下文"] select` 定位，改为 `page.locator('[data-scope-ribbon="true"] select').first()`，保留 `selectOption(server.projectId)` 与 `toHaveValue(server.projectId)`；同步更新函数上方注释 | `openDetails`、`openUserMenu`、`revealIdentifier`、`expectProjectOverview` 及其余用例 |
| IP-02 | 1.1 | D-01、D-02 | `apps/web/test/browser/engineering-workspace.spec.ts` 的 `selectProject`（现 66–73 行） | 删除菜单开合与旧定位器，改为范围条第一个选择器，保留取值与 `toHaveValue` 断言 | 该文件其余 14 处 `selectProject` 调用点与其断言 |
| IP-03 | 1.2 | D-01、D-02、D-06 | `apps/web/test/browser/quality.spec.ts` 的 `openDetails`、`openProjectContext`、`selectProject` 与第 2 行类型导入 | 删除 `openDetails` 与 `openProjectContext`（迁移后无调用点），`selectProject` 改为范围条第一个选择器；`import { expect, test, type Locator, type Page }` 去掉 `type Locator` | `switchProjectInSpa`、`ensureSession`、`expectSummary` 等其余 helper 与用例 |
| IP-04 | 1.3 | D-01、D-03 | `apps/web/test/browser/assessment-warning-response.spec.ts` 的 `selectedProjectValue`（现 43–44 行）与「切工程清除旧修订并丢弃旧总览迟到响应」用例中的 `const menu = await openEngineeringMenu(page); await menu.locator("select").first().selectOption("");`（现 2856–2857 行） | `selectedProjectValue` 改为范围条第一个选择器 `inputValue()`；取消工程选择改为范围条第一个选择器 `selectOption("")`，不再打开工程菜单；同步更新两处注释 | `openEngineeringMenu` 本身、资料来源相关用例、`switchProject` 与 `expectSelectedProject` 的语义 |
| IP-05 | 2.1 | D-04、D-05 | `apps/web/test/browser/read-only.spec.ts` 现 174、175、395 行；`apps/web/test/browser/identification-review.spec.ts` 现 189、400 行 | 把 `page.getByText(...).first()` 收敛为页面内容区：174/175 使用该用例已有的 `content`（`main .page`）变量，395 与 identification-review 的 189/400 使用 `page.locator("main").getByText(...)`；保留 `.first()` 与原有 `exact` 参数 | 断言文本、`exact` 参数、`toBeVisible()` 期望与用例结构 |
| IP-06 | 2.2 | D-07 | `apps/web/test/browser/quality.spec.ts` 键盘可达断言中的 `closest('nav, div[aria-label="工程上下文"]')`（现 481 行） | 改为 `closest('nav, [data-scope-ribbon="true"]')` | 该断言的 `expect(focused.inNavigationOrContext \|\| focused.tag !== "").toBe(true)` 逻辑与期望 |

## 4. 调用与副作用顺序

不涉及运行时调用链或副作用：本 change 只改测试资产的定位器，不发起新的读写、不改变任何业务请求序列。IP-01～IP-04 迁移后减少一次工程菜单开合；IP-05、IP-06 只改变定位范围。失败与重试语义不变。

## 5. Schema、状态与持久化落实

不涉及 Schema、状态转换、持久化、权限、事务与迁移。

## 6. 验收证据矩阵

| design 决策 | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| D-01、D-02 | IP-01 | `apps/web/test/browser/read-only.spec.ts` | 已登录操作员，范围条渲染 | `selectProject` 经范围条选择器选中 `server.projectId` 且 `toHaveValue` 成立 | `npx eslint apps/web`；`pnpm exec playwright test -c playwright.config.ts --project=chromium --list apps/web/test/browser` |
| D-01、D-02 | IP-02 | `apps/web/test/browser/engineering-workspace.spec.ts` | 同上 | 同上 | 同上 |
| D-01、D-02、D-06 | IP-03 | `apps/web/test/browser/quality.spec.ts` | 同上 | `selectProject` 经范围条选中工程；文件内不再有 `openProjectContext`/`openDetails` 与 `Locator` 导入 | 同上 |
| D-01、D-03 | IP-04 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 同上 | `selectedProjectValue` 读范围条工程值；取消工程选择后 URL 不再带 `revision` | 同上 |
| D-04、D-05 | IP-05 | `read-only.spec.ts`、`identification-review.spec.ts` | 范围条选项已就绪 | 5 处同名文本断言在页面内容区内命中可见元素 | 同上 |
| D-07 | IP-06 | `quality.spec.ts` | 同上 | 键盘可达断言仍成立 | 同上 |

实机浏览器运行仍不可执行（本机缺容器运行时），本矩阵只覆盖静态与范围化门禁；实机终态由后续宿主承接。

## 7. 文件清单与升级条件

- 修改：`apps/web/test/browser/read-only.spec.ts`、`engineering-workspace.spec.ts`、`quality.spec.ts`、`assessment-warning-response.spec.ts`、`identification-review.spec.ts`。
- 新增：本 change 的规划工件；不新增生产代码、测试工具模块或文档。
- 受保护：`apps/web/src/**`、`openspec/specs/**`、`openspec/config.yaml`、用户文档。

升级条件（出现即停下并交回讨论，不自行决定）：

- 迁移中发现范围条的工程选择器在某些页面不可用、不可选或选项不含目标工程。
- 需要改动任何断言的期望值、用例结构或业务请求序列。
- 需要在 `apps/web/src` 增加测试专用标记或属性。
- 目标行号与本施工图不一致（代码漂移）。
