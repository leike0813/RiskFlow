# 执行任务

```mermaid
flowchart TB
    T11["1.1 选项映射与壳层钩子（IP-01）"] --> T12["1.2 宿主接线（IP-02）"]
    T12 --> T13["1.3 映射与读取组合测试（IP-03）"]
    T13 --> T21["2.1 验收规格扩展（IP-04）"]
    T13 --> T22["2.2 用户指南更新（IP-05）"]
    T21 --> T31["3.1 静态与规格校验（IP-06）"]
    T22 --> T31
    T31 --> T32["3.2 整体核对"]
    T32 --> T33["3.3 完成 delivery.md"]
```

验证分两类：**【本机可运行】** 只依赖仓库与 Node 工具链；**【需真实宿主】** 需要真实 PostgreSQL 容器、生产构建、Chromium 与 HTTPS。宿主不可用时相关任务保持未完成并如实记录，不得以静态通过、构建成功或非空截图替代。

## 1. 接线实现

- [x] 1.1 新增 `apps/web/src/app/scopeOptions.ts`（IP-01）：实现 `spatialScopeOptionsFrom`、`processNodeOptionsFrom`、`readProcessModelRelease` 与 `useScopeRibbonOptions`；映射只取既有读面返回的精确引用与标识，顺序按读面、重复只保留首次、非法与空标识跳过，标签按 D-04 回落；读取组合只取当前发布集合的工序模型成员，不回落其它版本。验证：【本机可运行】`pnpm build`、`npx eslint apps/web`。
- [x] 1.2 修改 `apps/web/src/main.tsx`（IP-02）：在 `EngineeringGate` 内新增 `AppWithScopeOptions` 薄包装并替换 `<App`，传入 `spatialScopeOptions` 与 `processNodeOptions`；不改 `App`、`AppShell`、`ScopeRibbon` 的 props 与写入规则，不新增界面状态或文案。验证：【本机可运行】`pnpm build`、`npx eslint apps/web`。
- [x] 1.3 新增 `apps/web/test/scope-ribbon-options.test.ts`（IP-03）：覆盖映射顺序、精确引用、标签回落、非法与空标识跳过、重复只保留首次、非工序模型正文与无成员返回空，以及读取组合只取工序模型成员、读取失败向上抛。验证：【本机可运行】`pnpm test apps/web/test`。

## 2. 验收与文档

- [x] 2.1 扩展 `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 的范围条用例（IP-04）：断言已选工程下范围条提供读面返回的评估单元与工序选项，经范围条选择写回 `scopeRef` 与 `processNode`、pathname 不变、旧工序被清、全程零写命令，并保留单元页「设为当前范围」与范围深链恢复断言。验证：【本机可运行】`npx eslint apps/web`、prettier；【需真实宿主】`pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`，宿主不可用时本项的实机部分保持未完成并记录原因。
- [x] 2.2 更新 `docs/user-guide/risk-workflow.md` 与 `docs/user-guide/engineering-data.md`（IP-05）：写明已选工程下可直接在范围条选择评估单元与本次工序，单元页动作与范围深链仍然有效，既有换单元清工序、换工程重置三项的语义不变。验证：【本机可运行】prettier 与逐篇核对。

## 3. 校验与交付

- [x] 3.1 运行本机可运行的静态、单元与规格校验（IP-06）：`pnpm build`、`pnpm test apps/web/test`、`npx eslint apps/web`、本轮文件的 prettier 检查、`openspec validate simplify-09-wire-scope-ribbon-options --strict --no-interactive` 与 `openspec validate --specs --no-interactive`。
- [x] 3.2 整体核对本变更完成判据：选项全部来自既有读面、失败与空态不呈现虚假选项、不新增读面／写命令／依赖、不改范围条写入规则与共享组件 props、文档与验收规格与接线后的真实入口一致且无「待定」标签。
- [x] 3.3 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

- 当前下一步：1.1、1.2、1.3、2.1、2.2 已完成；2.1 的实机验证与 S08 的 2.1／2.2 一样因本机缺容器运行时（`Could not find a working container runtime strategy`）与 `xdotool` 未运行，范围条用例只完成静态、收集与格式校验。具备容器运行时的宿主上重跑 `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 即可取证。
- 相关文件：`openspec/changes/simplify-09-wire-scope-ribbon-options/` 下的 proposal、investigation、specs、design、implementation-plan 与本文件。
- 升级条件见 `design.md` 的 D-10 与 `implementation-plan.md` 第 7 节；宿主不可用时相关任务保持未完成并如实记录，不得以静态通过替代。
