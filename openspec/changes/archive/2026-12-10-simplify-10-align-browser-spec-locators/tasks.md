# 执行任务

## 1. 工程切换定位器迁移

- [x] 1.1 迁移 `read-only.spec.ts` 与 `engineering-workspace.spec.ts` 的 `selectProject` 到范围条第一个选择器（IP-01、IP-02）。验证：`npx eslint apps/web`。
- [x] 1.2 迁移 `quality.spec.ts` 的 `selectProject`，删除无调用点的 `openDetails`、`openProjectContext` 与失效的 `Locator` 导入（IP-03）。验证：`npx eslint apps/web`。
- [x] 1.3 迁移 `assessment-warning-response.spec.ts` 的 `selectedProjectValue` 与取消工程选择一处（IP-04）。验证：`npx eslint apps/web`。

## 2. 同名文本断言收敛

- [x] 2.1 把 5 处同名文本可见性断言收敛到页面内容区，保留 `.first()` 与原有 `exact` 参数（IP-05）。验证：`npx eslint apps/web`。
- [x] 2.2 修正 `quality.spec.ts` 键盘可达断言里对已移除上下文栏的 `closest` 引用（IP-06）。验证：`npx eslint apps/web`。

## 3. 整合与交付

- [x] 3.1 范围化校验：`npx eslint apps/web`、本轮改动文件的 `npx prettier --check --end-of-line auto`、`pnpm exec playwright test -c playwright.config.ts --project=chromium --list apps/web/test/browser`，并确认四份规格中不再存在 `div[aria-label="工程上下文"]` 定位器与从工程菜单取 `<select>` 的写法。
- [x] 3.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。实机浏览器运行与原生缩放取证保持未完成并如实记录。

## 续做入口

实施与范围化校验已完成，结果与交接背景见 `delivery.md`。下一步在具备容器运行时的宿主上运行 `pnpm test:browser apps/web/test/browser`，先跑 `simplified-workflow-acceptance.spec.ts`，再跑本次迁移涉及的四份规格。
