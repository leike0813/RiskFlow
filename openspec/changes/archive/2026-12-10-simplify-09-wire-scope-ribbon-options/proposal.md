# 变更提议

## Why

范围条是工程、评估单元与本次工序三项范围的唯一常驻选择器，但生产宿主从未向 `App` 传 `spatialScopeOptions` 与 `processNodeOptions`，两个下拉只有上下文当前值，用户无法在范围条切换评估单元与本次工序，只能经单元页「设为当前范围」或范围深链进入。S08 的实机验收按该真实接线取证，并把缺口登记为观察项。核对代码后确认两个读面都已存在：工程上下文读返回 `spatialScopes`，当前发布集合与工序模型发布正文返回工序节点。本 change 只补齐壳层的选项来源，不新增服务端读面、写命令或依赖，也不改范围条的写入规则。

## What Changes

- 新增 `apps/web/src/app/scopeOptions.ts`：评估单元与本次工序选项的纯映射、既有读面的工序模型读取组合，以及工程门禁内的壳层选项钩子。
- 修改 `apps/web/src/main.tsx`：在 `EngineeringGate` 内用薄包装把两个选项集合传给 `App`。
- 新增 `apps/web/test/scope-ribbon-options.test.ts`：映射与读取组合的稳定契约测试。
- 更新 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 的范围条用例：接线后范围条提供真实选项，断言经范围条选择写回 URL，并保留单元页动作与深链恢复断言。
- 更新 `docs/user-guide/risk-workflow.md` 与 `docs/user-guide/engineering-data.md`：范围条可直接选择评估单元与本次工序，单元页动作与范围深链仍然有效。
- 不新增服务端读面、写命令、依赖、路由或共享组件 props；不改范围条写入规则、模式语义、确认原语与页面范围动作入口。

## 完成判据

1. `openspec validate simplify-09-wire-scope-ribbon-options --strict --no-interactive` 退出码为 0。
2. 已选工程下，范围条的评估单元与本次工序选择器提供既有读面返回的真实选项；经范围条选择后写回 URL、当前 pathname 不变、上下文修订号递增，且不产生任何业务写命令。
3. 尚未选择工程、当前发布集合没有工序模型发布版本或任一读面读取失败时，范围条不呈现虚假选项，只保留上下文当前值，不新增占位、示例值或状态标签，也不发起空工程或跨工程查询。
4. 切换工程或范围期间，迟到的旧选项读取不污染当前范围条与页面。
5. 本机可运行检查通过：`pnpm build`、`pnpm test apps/web/test`、`npx eslint apps/web`、本轮文件的 prettier 检查与 OpenSpec 校验；实机浏览器取证仍受宿主限制时如实记录，不以静态通过替代。
6. 用户指南与验收规格与接线后的真实入口一致，正文不含开发思路、兼容性说明或「待定」标签。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/web-shell-interaction-primitives`：新增一条 Requirement——范围条的评估单元与本次工序选项必须来自既有读面。既有 Requirement 的正文与场景不改写。

## 依赖与范围外

- 直接依赖（已归档）：`simplify-01-shell-scope-and-view-modes`（范围条写入规则与页面级上下文动作入口）、`simplify-02-workbench-preparation-and-units`（`/scope` 单元与工序承载）、`simplify-08-accept-simplified-workflow-frontend`（实机验收规格与观察项登记）。
- 范围外：服务端缺口 B1～B8 全部；治理三页与同屏全链路检查器；`docs/delivery/acceptance.md`；范围条写入规则、路由与别名、共享组件 props、确认原语的任何改动；实机宿主取证（本机缺容器运行时）。
- 依赖治理：不新增任何依赖，不改动 `packages/*`、`apps/api`、`apps/worker`。

## RI / RA 追踪

本 change 不改变 RI-S1～RI-S6 与 RA-S1～RA-S7 的任何步骤、Schema 或算法，只把既有读面已返回的评估单元与工序节点接到范围条选项上。

## 决策与授权依据

- 用户在本会话明确决定：新开 change 接线范围条的评估单元与本次工序选项；并决定只安装 Playwright Chromium，不安装容器运行时。
- S08 的 `evidence/simplified-workflow-acceptance.json` 把接线描述为「壳层新增工序模型读面」，本 change 以代码核对后更正：两个读面都已存在，缺的只是壳层选项来源。
- Git 提交沿用本会话已获得的授权；不安装容器运行时，因此实机取证仍保持未完成。
