# 执行任务

```mermaid
flowchart LR
    T11["1.1 条目模型与分组导航"] --> T12["1.2 未交付条目与路径"]
    T11 --> T13["1.3 范围条"]
    T13 --> T14["1.4 范围写回 URL"]
    T14 --> T15["1.5 页面级动作入口"]
    T12 --> T31["3.1 命令面板跳转分组"]
    T11 --> T31
    T21["2.1 密度令牌"] --> T22["2.2 simple.css 分层"]
    T22 --> T23["2.3 停靠默认页签"]
    T23 --> T24["2.4 窄宽自动折叠"]
    T24 --> T25["2.5 ModeSwitch 与图标"]
    T31 --> T32["3.2 PageFrame 区域种类"]
    T15 --> T41["4.1 单元与组件测试修订"]
    T25 --> T41
    T32 --> T41
    T41 --> T42["4.2 浏览器规格修订"]
    T42 --> T43["4.3 整合核对"]
    T43 --> T44["4.4 delivery 记录"]
```

## 1. 导航与范围

- [x] 1.1 实施 IP-01：新增 `WebNavEntryIdV1`、`WebNavEntryV1` 与 `WEB_NAV_ENTRIES_V1`，`navigationForRoute` 改为按条目查找，新增 `shell/NavGroups.tsx` 并让 `AppShell` 按模式与可用性渲染分组导航；完成依据为条目集合与分组顺序符合 design 的导航契约表。验证：`pnpm typecheck && pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx`。
- [x] 1.2 实施 IP-02：把「单元与工序」条目置为 `available: false`，确认 `/scope` 未注册且既有别名与特判分支不变；完成依据为 `/scope` 得到 not-found、15 条既有别名解析结果不变。验证：`pnpm test apps/web/test/business-routes.test.ts`。
- [x] 1.4 实施 IP-13：扩展 `api/context.ts` 的选择器解析与拼装，使工程、评估单元精确引用与本次工序都写回 URL，`main.tsx` 初始上下文与 `App.tsx` 的 `contextChange` 双向同步；完成依据为切换范围后 URL 与上下文一致、刷新或深链可恢复三元组、非法值按未选择处理。验证：`pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/business-routes.test.ts`。
- [x] 1.5 实施 IP-14：新增 `app/ScopeActionProvider.tsx`（`ScopeActionProvider`、`useScopeAction`）并在 `App.tsx` 路由内容外层包裹；完成依据为页面动作只转发既有 `WebContextActionV1`、复用同一 URL 写回且不新增选择器。验证：`pnpm typecheck && pnpm test apps/web/test/routing-context-actions.test.ts`。
- [x] 1.3 实施 IP-03：新增 `shell/ScopeRibbon.tsx` 并在顶栏下方常驻挂载，迁移三项上下文选择器，保留 `AssessmentSourcePicker` 与页面级上下文详情；完成依据为范围条在全部已交付业务页常驻、切换写回上下文并递增 `revision`、不产生写命令。验证：`pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx`。

## 2. 模式、密度与停靠

- [x] 2.1 实施 IP-04：按 D-08 改 `theme/tokens.css` 的简洁模式块并新增 `--bp-nav-collapse`；完成依据为简洁模式正文 14px/22px、控件 32px、行高 36px、顶栏 44px 且基础令牌不变。验证：`pnpm test apps/web/test/design-system.test.tsx apps/web/test/view-mode.test.tsx`。
- [x] 2.2 实施 IP-05：按 D-09 删除 `theme/simple.css` 的字号放大覆盖，保留布局规则；完成依据为简洁模式不再整体放大且不隐藏任何业务内容。验证：`pnpm test apps/web/test/design-system.test.tsx apps/web/test/view-mode.test.tsx`。
- [x] 2.3 实施 IP-06：移除简洁模式强制关闭停靠，改为默认选中首个获权页签；完成依据为有助手权时默认 `agent`、无助手权时默认 `todo`、都拒权时收起。验证：`pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx`。
- [x] 2.4 实施 IP-07：以 `matchMedia` 实现窄宽自动折叠并保留手动选择；完成依据为不超过 1180px 自动折叠、恢复后回到手动选择、SSR 保持默认。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [x] 2.5 实施 IP-09：抽出 `components/ModeSwitch.tsx` 并补 `scope`、`members`、`audit` 三个图标；完成依据为顶栏复用同一开关且 `data-view-mode` 位置不变。验证：`pnpm typecheck && pnpm test apps/web/test/ssr-shells.test.tsx`。

## 3. 命令面板与承载扩展

- [x] 3.1 实施 IP-08：把 `SearchPanel` 的导航快捷入口改为常驻跳转分组并按可用性与模式过滤；完成依据为动作列表与导航条目集合一致且只读。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [x] 3.2 实施 IP-10：为 `PageRegionKindV1` 增加 `comparison` 与 `inspector`；完成依据为新区域种类可声明且 `data-region-kind` 正确。验证：`pnpm typecheck && pnpm test apps/web/test/ssr-shells.test.tsx`。

## 4. 测试、整合与交付

- [x] 4.1 实施 IP-11：修订五个单元与组件测试文件的导航计数、令牌桩与停靠默认断言；完成依据为断言按条目表过滤结果计算且不写死数字。验证：`pnpm test apps/web/test`。
- [ ] 4.2 实施 IP-12：修订四个浏览器规格文件（导航分组、简洁密度、停靠默认、范围条与窄宽折叠），保持 `read-only.spec.ts` 的导航宽度、停靠宽度与零跨 origin 断言；完成依据为断言与新规格一致。验证：`pnpm test:browser`（需真实 PostgreSQL、正式构建与 HTTPS 会话；宿主不可用时保持未完成并由 S08 承接）。
  - 2026-12-09：四个规格文件的断言修订已完成（导航分组、简洁密度 14px、停靠默认获权页签、范围条常驻与窄宽折叠），但本机无 Docker／PostgreSQL／xdotool，无法执行实机浏览器验收，故本项保持未勾选，由 S08 承接实机运行。
- [x] 4.3 整合核对：确认未修改受保护文件，运行 `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`，并核对 design 的跨阶段公共契约字段未被实现改写；发现漂移时按 D-17 升级。
- [x] 4.4 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：进入 apply 前确认本 change 的规划工件已齐备（`openspec status --change simplify-01-shell-scope-and-view-modes --json` 的 `applyRequires` 全部满足），并在获得实现授权后从任务 1.1 开始。执行后的结果与交接背景写入 `delivery.md`；本轮只完成规划工件，未修改任何生产代码。
