# 实际交付与交接

## 当前状态与成果

本 change 的实施部分已完成：5 份浏览器验收规格的定位器已迁移到当前外壳实现，生产代码零改动。

- IP-01／IP-02：`read-only.spec.ts` 与 `engineering-workspace.spec.ts` 的 `selectProject` 改为范围条第一个选择器（`[data-scope-ribbon="true"] select`），不再开合顶栏工程菜单。
- IP-03：`quality.spec.ts` 的 `selectProject` 同样迁移；迁移后无调用点的 `openDetails`、`openProjectContext` 与失效的 `type Locator` 导入已删除。
- IP-04：`assessment-warning-response.spec.ts` 的 `selectedProjectValue` 改为范围条工程选择器；「切工程清除旧修订并丢弃旧总览迟到响应」用例里的取消工程选择改为范围条 `selectOption("")`。
- IP-05：5 处同名文本可见性断言收敛到页面内容区（`read-only.spec.ts` 168、169、390 行使用该用例已有的 `content` 或 `main`；`identification-review.spec.ts` 190、402 行使用 `main`），保留 `.first()` 与原有 `exact` 参数。
- IP-06：`quality.spec.ts` 键盘可达断言的 `closest` 引用改为 `[data-scope-ribbon="true"]`，断言逻辑与期望不变。

与 proposal 完成判据的对应：

- 「四份规格中不再存在指向 `div[aria-label="工程上下文"]` 的定位器，也不存在从工程菜单取 `<select>` 的写法」——已满足，检索 `apps/web/test/browser` 无残留。
- 「5 处同名文本断言限定在页面内容区容器内」——已满足。
- 「`--list` 仍能收集全部用例、eslint 与 prettier 通过」——已满足，见下表。
- 「实机运行与原生缩放取证不在完成判据内」——保持未完成。

## 验收结论

- 定位器迁移与静态门禁：PASS（范围限于本机静态与范围化检查）。
- 浏览器实机终态：BLOCKED。本机没有容器运行时，`startBusinessBrowserServer` 仍抛 `Could not find a working container runtime strategy`；原生缩放另需 Linux Xvfb 与 `xdotool`。本次不以静态通过替代实机终态。

## 实际验证

| IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01～IP-06 | `npx eslint apps/web` | 本机 Node 24、pnpm 工作区 | 通过，无告警 |
| IP-01～IP-06 | `npx prettier --check --end-of-line auto`（5 份改动规格） | 同上；工作树 CRLF、索引 LF | 通过 |
| IP-01～IP-06 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --list apps/web/test/browser` | Playwright 1.63.0、已安装 chromium-1243 | 通过，收集 195 个用例、11 个文件 |
| IP-01～IP-06 | 检索 `aria-label="工程上下文"`、`openProjectContext`、`type Locator`、`locator("select")` | `apps/web/test/browser` | 无残留；剩余 `.app-engineering-menu` 用法只读 `<summary>` 文本或资料来源声明 |
| 失败形态复现 | 用本机 Playwright 与 Chromium 对等价 DOM 执行 `getByText(...).first()`、未收敛 `getByText(...)` 与限定 `main` 三种写法 | 等价 DOM（范围条 `<select>` 位于 `main` 之前），非业务宿主 | 选项零尺寸判为 hidden；未收敛触发严格模式冲突；限定 `main` 后通过 |
| 实机浏览器运行 | `pnpm test:browser apps/web/test/browser` | 本机缺容器运行时 | 未运行 |

说明：等价 DOM 复现属于受控输入下的实跑，验证的是 Playwright 对 `<option>` 的定位与可见性语义，不是目标环境中的业务验收。

## 审查与问题处理

- 迁移前由两次只读调查确认漂移事实：范围条是当前唯一常驻范围入口，容器为 `data-scope-ribbon="true"`，第一个选择器为工程；`details.app-engineering-menu` 内已无 `<select>`。主调度复核了 `AppShell.tsx` 的渲染顺序（范围条在 `</header>` 之后、`nav` 与 `main` 之前）与 `ScopeRibbon.tsx` 的三个 `<label>`。
- 迁移只改定位方式，没有改任何断言的期望值、用例结构或业务请求序列；未在 `apps/web/src` 增加测试专用标记。
- 记录一项不改动但需知悉的观察：`quality.spec.ts` 键盘可达断言的 `expect(focused.inNavigationOrContext || focused.tag !== "").toBe(true)` 因 `||` 右侧恒真而不会失败，重写该断言超出本次范围，已按 D-07 只替换失效引用。

## 未完成事项与下一步

- 实机浏览器验收与原生缩放取证仍待具备容器运行时的宿主（`tasks.md` 3.2 已记录本结论）；S08 的 2.1／2.2 与 S09 的实机终态继续保持未完成。
- 已知限制：本次未在真实宿主上运行任何浏览器用例。若实机上范围条工程选项不含目标工程，或 `read-only.spec.ts` 的 `main .page` 不包含被断言的页面事实，仍可能失败；这两点需由宿主验收确认。
- 后续入口：在具备容器运行时的宿主上运行 `pnpm test:browser apps/web/test/browser`，先跑 `simplified-workflow-acceptance.spec.ts`，再跑本次迁移涉及的四份规格。
