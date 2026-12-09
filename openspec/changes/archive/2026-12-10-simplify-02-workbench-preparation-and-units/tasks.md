# Tasks

## 1. 路由、别名与导航承载

- [x] 1.1 注册 `/scope`（`scope.root`）与 `/projects/context`（`projects.context`）路由种子，移除 `projects.spatial-scopes` 种子，并按既有"已知模板＋目标命中校验"登记 `/projects/spatial-scopes` → `/scope` 永久别名（保留 search）。IP-01。验证：`pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`
- [x] 1.2 将 S01 导航条目表中 `scope` 条目的 `available` 置为 true，其余条目与分组规则不动（来源 S01 + D-01/D-02）。IP-02。验证：`pnpm test apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts`

## 2. 页面级上下文动作入口

- [x] 2.1 消费 S01 提供的 `useScopeAction()`（来源 S01 + D-19）在单元页发起范围写入；确认不新增派发通道、不改 `app/App.tsx`、不在页面内新增范围选择器。IP-03。验证：`pnpm test apps/web/test/routing-context-actions.test.ts`、`pnpm typecheck`

## 3. 单元与工序承载

- [x] 3.1 新增 `apps/web/src/pages/scope/ScopeUnitsPage.tsx` 与样式：分「评估单元」「工序模型」两区；工序区复用既有发布读取与 `ProcessModelContent` 只读呈现，不提供工序创建、修订、删除或发布入口。IP-04。验证：`pnpm test apps/web/test/scope-units.test.tsx`、`pnpm typecheck`
- [x] 3.2 自工程上下文页迁入空间区段维护至 `apps/web/src/pages/scope/SpatialScopeUnits.tsx`：单元按名称、场地、里程、三维适用性呈现，缺项如实缺席；单元行动作经 `useScopeAction()` 派发 `spatial-scope-selected`；修订按精确 `scope`／`scopeVersion` 参数进入既有表单，不新增页内选择器。IP-05。验证：`pnpm test apps/web/test/scope-units.test.tsx`
- [x] 3.3 工程上下文页收敛为工程业务上下文维护（规范地址 `/projects/context`），空间区段维护迁出后不残留重复实现。IP-06。验证：`pnpm test apps/web/test/scope-units.test.tsx`、`pnpm typecheck`

## 4. 工程准备二级入口分组

- [x] 4.1 条目表改为三组结构并新增分组渲染组件，替换六个工程页的平铺二级入口；"工程上下文"条目地址改为 `/projects/context`；条目集合、地址语义与资格三态不变。IP-07。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`、`pnpm typecheck`

## 5. 工作台首屏三段

- [x] 5.1 工作台首屏改为当前范围状态、待我处理、最近结论三段；简洁模式以此顺序为默认首屏，完整模式保留既有分区顺序并同含三段；最近结论只取已登记事件与冻结等级分组，无结论为空态，单段失败不影响其它段。IP-08。验证：`pnpm test apps/web/test/scope-units.test.tsx apps/web/test/routing-context-actions.test.ts`

## 6. 单元与组件测试

- [x] 6.1 扩展路由、别名、导航与上下文断言，新增 `apps/web/test/scope-units.test.tsx` 覆盖单元字段、设为当前范围、维护语义、工序只读边界与工作台三段；不断言完整文案与字段顺序。IP-09。验证：`pnpm test apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/scope-units.test.tsx`

## 7. 浏览器验收断言

- [ ] 7.1 修订 `read-only.spec.ts`、`engineering-workspace.spec.ts`、`identification-review.spec.ts` 的导航分组、`/scope` 与旧单元地址可达、单元字段与设为当前范围、工序区无维护入口断言；实机运行需要真实 PostgreSQL、正式构建与 HTTPS 会话，宿主不可用时保持未完成并由 S08 承接。IP-10。验证：`pnpm test:browser`

## 8. 整合与交付记录

- [x] 8.1 运行类型、lint、格式与规格结构检查，确认无未解决的回归后整合本变更成果。验证：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`
- [x] 8.2 根据实际执行结果完成 delivery.md，记录实现成果、验证命令与结果、失败或未运行项、验收结论与续做交接。验证：`openspec instructions delivery --change simplify-02-workbench-preparation-and-units --json`

## 任务组依赖关系

```mermaid
flowchart TB
    T11["1.1 路由与别名<br/>IP-01"] --> T13["3.1 单元与工序承载骨架<br/>IP-04"]
    T12["1.2 导航置真<br/>IP-02"] --> T13
    T21["2.1 消费页面级动作入口<br/>IP-03"] --> T32["3.2 单元列表与维护迁入<br/>IP-05"]
    T13 --> T32
    T32 --> T33["3.3 工程上下文页收敛<br/>IP-06"]
    T12 --> T41["4.1 工程准备分组<br/>IP-07"]
    T33 --> T41
    T21 --> T51["5.1 工作台首屏三段<br/>IP-08"]
    T11 --> T61["6.1 单元与组件测试<br/>IP-09"]
    T12 --> T61
    T21 --> T61
    T32 --> T61
    T41 --> T61
    T51 --> T61
    T61 --> T71["7.1 浏览器断言<br/>IP-10"]
    T71 --> T81["8.1 整合检查"]
    T61 --> T81
    T81 --> T82["8.2 完成 delivery.md"]
```

并行与整合：1.1 与 1.2 写入不同文件，可并行；2.1 独立于页面任务，可与 3.1 并行。共享接口负责人：`app/routes.ts` 与 `app/business-routes.ts` 由 1.1 独占，3.x 与 4.1 只消费路由结果；`app/ScopeActionProvider.tsx` 由 S01 独占，本变更只消费 `useScopeAction()`。整合点为 6.1 的组件测试与 8.1 的整体检查。
