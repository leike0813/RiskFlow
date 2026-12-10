# 变更提议

## Why

`apps/web/test/browser` 下的既有浏览器验收规格与当前外壳实现已经发生定位器漂移。工程切换控件在早先的外壳重构中从顶栏上下文栏迁到常驻范围条，`div[aria-label="工程上下文"] select` 在 `apps/web/src` 与生产构建产物中都不存在，`details.app-engineering-menu` 内也不再包含任何 `<select>`，4 处切换工程的 helper 在真实宿主上会零匹配超时。S09 为范围条接上真实的评估单元与本次工序选项后，范围条里出现与页面内容同名的 `<option>` 文本，另有 5 处 `getByText(...).first()` 可见性断言会先命中 DOM 顺序更靠前、Chromium 判为 hidden 的选项而失败。本机没有容器运行时，这些规格从未实跑，漂移因此一直没被发现。不修正的话，真实宿主上的验收结论不可用。

## What Changes

- 修改 `read-only.spec.ts`、`quality.spec.ts`、`assessment-warning-response.spec.ts`、`engineering-workspace.spec.ts` 四份规格里的工程切换 helper：改为经范围条 `[data-scope-ribbon="true"]` 的第一个选择器读写工程，不再打开或关闭顶栏工程菜单（该菜单现在只承载资料来源声明）。
- 修正 `assessment-warning-response.spec.ts` 中经 `menu.locator("select").first()` 取消工程选择的一处，改为范围条的工程选择器。
- 修正 `quality.spec.ts` 键盘可达断言里对已移除上下文栏的 `closest` 引用，改为范围条容器。
- 把 5 处与范围条选项同名的文本可见性断言收敛到页面内容区（`main` 或 `main .page`），不删除 `.first()`。
- 不改生产代码，不改界面结构、文案与任何读面。

## 完成判据

- 四份规格中不再存在指向 `div[aria-label="工程上下文"]` 的定位器，也不存在从工程菜单内取 `<select>` 的写法。
- 5 处同名文本断言限定在页面内容区容器内。
- `pnpm exec playwright test --list` 仍能收集 `apps/web/test/browser` 的全部用例，`npx eslint apps/web` 与本轮文件的 prettier 校验通过。
- 实机运行与原生缩放取证不在本次完成判据内：本机缺容器运行时与 `xdotool`，相关结论保持未完成。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

无。本次只调整测试资产的定位方式，不改变任何用户或调用方可依赖的行为契约；按 schema 约定在 `.openspec.yaml` 声明 `skip_specs: true`。

## 依赖与范围外

- 直接依赖已归档的 `2026-12-10-simplify-09-wire-scope-ribbon-options`（范围条选项来源）与 `2026-12-10-simplify-08-accept-simplified-workflow-frontend`（实机验收规格）。
- 范围外：实机浏览器运行与原生缩放取证；范围条自身实现；其它测试目录。
- 本次不引入任何新依赖。

## RI / RA 追踪

不涉及识别或评估专利步骤变更：只调整浏览器验收规格的定位方式，识别与评估链路的行为、Schema 与版本引用均不变。

## 决策与授权依据

- 用户在本轮明确选择「两类一起修：收敛 5 处文本断言到页面容器内，并把 4 处工程切换 helper 迁移到范围条」。
- 用户同时授权直接按 OpenSpec 流程推进到归档与提交；Git 提交授权沿用本会话已给出的授权。
- 实机宿主仍不可用，用户此前只授权安装 Playwright Chromium，未授权安装容器运行时。
