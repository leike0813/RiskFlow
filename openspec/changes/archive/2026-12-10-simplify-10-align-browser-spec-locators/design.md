# 实现设计

## 变更总览

```mermaid
flowchart TD
  A["read-only.spec.ts<br/>selectProject / 3 处文本断言"] --> R["范围条<br/>[data-scope-ribbon=true] select"]
  B["quality.spec.ts<br/>selectProject / 陈旧 closest"] --> R
  C["assessment-warning-response.spec.ts<br/>selectedProjectValue / 取消工程选择"] --> R
  D["engineering-workspace.spec.ts<br/>selectProject"] --> R
  E["read-only.spec.ts 174/175/395<br/>identification-review.spec.ts 189/400"] --> M["页面内容区<br/>main 或 main .page"]
  R -.->|"不改"| P["apps/web/src<br/>生产代码零改动"]
  M -.->|"不改"| P
```

## 方案与接口

只调整测试资产的定位方式，生产代码、界面结构、文案与读面全部不动。

- 工程切换：统一使用 `page.locator('[data-scope-ribbon="true"] select').first()`（范围条内第一个选择器即工程）。语义与旧上下文栏一致：`value` 为 `projectId`，选项来自成员目录读，切换经 `project-selected` 写回地址栏。不再打开或关闭 `details.app-engineering-menu`，因为该菜单现在只承载资料来源声明。
- 取消工程选择：`assessment-warning-response.spec.ts` 中改为范围条工程选择器 `selectOption("")`。
- 同名文本断言：收敛到页面内容区容器（`main` 或已存在的 `main .page` 变量），保留 `.first()`。不删除 `.first()`，否则会变成严格模式冲突。
- 陈旧引用：`quality.spec.ts` 键盘可达断言里的 `closest('nav, div[aria-label="工程上下文"]')` 改为 `closest('nav, [data-scope-ribbon="true"]')`，断言逻辑与期望不变。
- 死代码：`quality.spec.ts` 的 `openProjectContext` 与 `openDetails` 迁移后无调用点，删除；随之失效的 `Locator` 类型导入一并删除。`read-only.spec.ts` 的 `openDetails` 仍被 `openUserMenu`、`revealIdentifier` 等使用，保留。

不新增共享测试工具模块：四份规格各自保留本地 helper，避免为一次定位器迁移引入跨文件耦合。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 工程切换统一经 `[data-scope-ribbon="true"] select` 的第一个选择器读写 | 范围条是当前唯一的常驻范围入口；旧 `div[aria-label="工程上下文"]` 已不存在。备选是按 label 文本 `getByLabel("工程")`，但范围条的 `<label>` 没有 `for`/`id` 关联，语义化属性更稳定 | 四份规格的 helper |
| D-02 | 不再打开或关闭顶栏工程菜单 | 菜单内已无 `<select>`，开合只增加无意义步骤与断言 | `read-only`、`quality`、`engineering-workspace`、`assessment-warning-response` |
| D-03 | 取消工程选择改为范围条工程选择器 `selectOption("")` | 保留该用例原本要验的「经真实控件取消选择后旧修订清理」语义 | `assessment-warning-response.spec.ts` 单个用例 |
| D-04 | 同名文本断言收敛到页面内容区并保留 `.first()` | 外壳 chrome 的 `<option>` 在 DOM 顺序上先于 `main`，Chromium 判为 hidden；删 `.first()` 会变成严格模式冲突 | 5 处断言 |
| D-05 | 只改定位方式，不改任何断言的语义、期望值与用例结构 | 本次是定位器漂移修正，不是验收标准变更；改期望值会掩盖真实行为差异 | 全部改动 |
| D-06 | 删除 `quality.spec.ts` 迁移后无调用点的 `openProjectContext`、`openDetails` 与失效的 `Locator` 导入 | 保留死代码会触发 lint 并误导后续维护 | `quality.spec.ts` |
| D-07 | `quality.spec.ts` 的 `closest` 引用改为范围条容器，断言逻辑不动 | 该断言因 `||` 右侧恒真而不会失败，重写断言会扩大范围并可能改变既有结论 | `quality.spec.ts` 单处 |
| D-08 | 不新增共享测试工具模块，各规格保留本地 helper | 迁移面小，跨文件抽象的维护成本高于收益 | 四份规格 |
| D-09 | 实机运行与原生缩放取证不在本次范围，保持未完成 | 本机缺容器运行时与 `xdotool`；不以静态通过替代实机终态 | 验收记录 |

## 跨阶段公共契约

本变更不定死新的跨阶段公共契约。范围条的 `data-scope-ribbon="true"` 与三个选择器的顺序（工程、评估单元、本次工序）是既有实现事实，本次只引用、不重定义。

## 文件变化

| 文件 | 变化 |
| --- | --- |
| `apps/web/test/browser/read-only.spec.ts` | `selectProject` 改为范围条工程选择器并去掉菜单开合；174、175、395 三处文本断言限定到页面内容区 |
| `apps/web/test/browser/quality.spec.ts` | 删除 `openDetails`、`openProjectContext` 与 `Locator` 导入；`selectProject` 改为范围条；键盘可达断言的 `closest` 改为范围条容器 |
| `apps/web/test/browser/assessment-warning-response.spec.ts` | `selectedProjectValue` 改为范围条工程选择器；2856-2857 的取消工程选择改为范围条 |
| `apps/web/test/browser/engineering-workspace.spec.ts` | `selectProject` 改为范围条工程选择器并去掉菜单开合 |
| `apps/web/test/browser/identification-review.spec.ts` | 189、400 两处文本断言限定到页面内容区 |

不修改 `apps/web/src`、不修改任何规格文件、不修改用户文档。

## 验证与风险

- 静态与范围化门禁：`npx eslint apps/web`、本轮改动文件的 `npx prettier --check --end-of-line auto`、`pnpm exec playwright test -c playwright.config.ts --project=chromium --list apps/web/test/browser`（确认用例仍被收集、无语法错误）。
- 行为验证：实机浏览器运行仍不可执行（缺容器运行时）。已用本机 Playwright 与 Chromium 对等价 DOM 验证了「命中隐藏选项」与「严格模式冲突」两种失败形态，以及限定到 `main` 后通过；这属于受控输入下的实跑，不替代目标环境验证。
- 风险一：范围条工程选项来自成员目录读，若某用例依赖的工程不在目录内，`selectOption` 会失败。旧上下文栏用的是同一份 `projectOptions`，语义未变；无权工程用例（`quality.spec.ts` 的 `switchProjectInSpa`）本就经地址栏切换，不受影响。
- 风险二：范围条选项异步就绪，实机时序由后续宿主验收确认；本次不改变任何等待策略。
- 风险三：`read-only.spec.ts` 的 `selectProject` 原先会关闭菜单并断言已关闭，迁移后不再触碰菜单；已核对没有用例依赖迁移后的菜单开合状态。

## 待办边界

- 实机浏览器验收与原生缩放取证：由具备容器运行时的宿主承接（S08 的 2.1／2.2 与 S09 的实机终态仍保持未完成）。
