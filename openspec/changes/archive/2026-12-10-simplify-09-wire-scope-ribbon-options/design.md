# 实现设计

## 变更总览

```mermaid
flowchart TB
    subgraph reads["既有读面（不修改）"]
        CTX["readEngineeringContext<br/>spatialScopes"]
        RS["readCurrentReleaseSet"]
        KR["readKnowledgeRelease<br/>process-model nodes"]
    end
    subgraph new["本 change 新增"]
        MOD["apps/web/src/app/scopeOptions.ts<br/>映射 + 读取组合 + 壳层钩子"]
        TEST["apps/web/test/scope-ribbon-options.test.ts"]
    end
    subgraph changed["本 change 修改"]
        MAIN["apps/web/src/main.tsx<br/>EngineeringGate 内薄包装"]
        SPEC["apps/web/test/browser/<br/>simplified-workflow-acceptance.spec.ts"]
        DOC["docs/user-guide/risk-workflow.md<br/>docs/user-guide/engineering-data.md"]
    end
    subgraph kept["既有契约（不改）"]
        APP["App / AppShell props"]
        RIBBON["ScopeRibbon 写入与兜底"]
    end
    CTX --> MOD
    RS --> MOD
    KR --> MOD
    MOD --> MAIN
    MAIN --> APP
    APP --> RIBBON
    MOD --> TEST
    RIBBON --> SPEC
    SPEC --> DOC
```

## 方案与接口

本 change 不新增业务能力，只补齐范围条两个选择器的选项来源。

- **映射（纯函数）**：`spatialScopeOptionsFrom(view)` 把工程上下文读的 `spatialScopes` 映射为 `WebSpatialScopeOptionV1`；`processNodeOptionsFrom(release)` 把工序模型发布正文映射为 `WebProcessNodeOptionV1`。两者都不发请求、不读上下文，可直接单测。
- **读取组合**：`readProcessModelRelease(projectId, signal)` 按 `/scope` 页既有组合读取当前发布集合并取工序模型发布正文；集合中没有工序模型成员时返回 `null`，不回落任何其它版本。
- **壳层钩子**：`useScopeRibbonOptions()` 在 `EngineeringProvider` 内用 `useEngineering()` 取工程上下文读结果、用 `usePageQuery` 读取工序模型，把两个映射结果交给宿主。读取失败、`idle`、`loading`、无工程与非工序模型正文都收敛为空选项。
- **接线**：`main.tsx` 在 `EngineeringGate` 内以 `AppPropsV1` 的薄包装渲染 `App`，传入 `spatialScopeOptions` 与 `processNodeOptions`；`App`、`AppShell`、`ScopeRibbon` 的 props 与写入规则不变。

不复制的事实：范围三元组的 URL 参数、上下文动作、修订号与迟到响应语义、范围条当前值兜底、单元与工序的既有读面形状全部沿用前序 change，本 change 只引用不改写。

## 决策

| D-ID | 决策 | 理由与备选 | 影响面 |
| --- | --- | --- | --- |
| D-01 | 选项来源固定为两个既有读面：工程上下文读的 `spatialScopes` 与当前发布集合的工序模型发布正文 | 核对 `operations.ts` 与 `/scope` 页后确认两者都已存在；备选是新增壳层读面，会扩大服务端契约与授权面 | `scopeOptions.ts`、`main.tsx` |
| D-02 | 新增 `apps/web/src/app/scopeOptions.ts` 承载纯映射、读取组合与壳层钩子；壳层读取复用 `usePageQuery` | 复用既有七态、取消与序列号丢弃，不手写第二套；备选是在 `main.tsx` 内联，会让映射无法单测 | 新增模块、单元测试 |
| D-03 | 接线位置固定在 `main.tsx` 的 `EngineeringGate` 内，用 `AppPropsV1` 薄包装传给 `App` | 钩子需要 `EngineeringProvider`；不改 `App`／`AppShell`／`ScopeRibbon` 的 props 契约，避免触碰 S01 已定死的公共契约 | `main.tsx` |
| D-04 | 映射口径：单元 `ref` 只接受 `kind === "spatial-scope"` 的精确引用，`label` 取读面 `name`、为空时回落实体标识；工序 `label` 取 `processKind`、为空时回落节点标识；顺序按读面返回，重复精确引用只保留首次，空标识跳过 | 只呈现读面真实事实，不伪造引用也不新造文案；备选是补默认名称，会把未登记说成已登记 | `scopeOptions.ts`、单元测试 |
| D-05 | 失败与空态不新增界面状态：选项为空时范围条沿用既有当前值兜底，不新增占位、示例值或状态标签 | 范围条已有 `status` 槽位承载工程上下文状态；新增文案等于把读取失败说成业务状态 | 范围条呈现、文档 |
| D-06 | 不引入额外过滤语义：不按停用、层级或适用性筛选项，与 `/scope` 页对同一读面的呈现口径一致 | 当前发布集合本身即当前版本；自行过滤会引入读面之外的业务判断 | `scopeOptions.ts` |
| D-07 | 读取预算固定为工程切换后的两次有界读取，由 `usePageQuery` 统一取消与丢弃迟到响应；不新增轮询、定时刷新或预取 | 壳层常驻读取必须可取消、可丢弃；备选是页面级按需读取，会让范围条选项随页面抖动 | `scopeOptions.ts`、`main.tsx` |
| D-08 | 测试只落在稳定可观察契约：映射与读取组合的纯函数行为，以及验收规格中范围条选择的 URL、pathname、请求计数与结构化字段 | 不锁定文案、字段顺序或 HTML 结构；备选是断言完整下拉结构，会随呈现调整而失效 | 单元测试、验收规格 |
| D-09 | 实机取证仍受宿主限制：本机已装 Chromium，但缺容器运行时与 `xdotool`，相关验证保持未完成并如实记录 | 用户决定只安装 Chromium；不得以静态通过、构建成功或非空截图替代实机终态 | 验收任务、delivery 记录 |
| D-10 | 升级条件：需要新增读面、写命令或依赖；需要改范围条写入规则、路由与别名、共享组件 props、确认原语或权限呈现；需要把选项来源改成推断或默认值；需要为选项失败新增界面状态 | 超出本阶段范围，必须回到讨论而不是在实现阶段自行补设计 | 本 change |

## 跨阶段公共契约

本 change 不定死任何跨阶段公共契约，只引用前序 change 已固定的契约：

- S01（`simplify-01-shell-scope-and-view-modes`）：D-06／D-07 范围条三项范围的选择与只读语义、D-19 页面级上下文动作入口、D-18 工程与范围选择器只由 URL 表达。
- S02（`simplify-02-workbench-preparation-and-units`）：D-01 `/scope` 规范承载与工序模型只读呈现。
- S08（`simplify-08-accept-simplified-workflow-frontend`）：实机验收规格的断言口径与证据落位。

## 文件变化

新增：

- `apps/web/src/app/scopeOptions.ts` —— 选项映射、工序模型读取组合与壳层选项钩子。
- `apps/web/test/scope-ribbon-options.test.ts` —— 映射与读取组合的稳定契约测试。

修改：

- `apps/web/src/main.tsx` —— 在 `EngineeringGate` 内以薄包装把两个选项集合传给 `App`。
- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` —— 范围条用例改为断言经范围条选择写回 URL，并保留单元页动作与深链恢复断言。
- `docs/user-guide/risk-workflow.md`、`docs/user-guide/engineering-data.md` —— 范围条可直接选择评估单元与本次工序。

不修改：`apps/web/src/app/App.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/shell/ScopeRibbon.tsx`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts`、既有浏览器规格与三份 `*-native-zoom.mjs`、`docs/delivery/acceptance.md`、已归档 change 的证据目录。

## 验证与风险

- 本机可运行的检查：`pnpm build`、`pnpm test apps/web/test`、`npx eslint apps/web`、本轮文件的 prettier 检查、`openspec validate`。
- 需要真实宿主的检查：`pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`；本机缺容器运行时，按 D-09 保持未完成并记录原因。
- 风险一：工程切换新增两次读取，可能与页面读取竞争。缓解：复用 `usePageQuery` 的取消与序列号丢弃，不新增轮询。
- 风险二：范围条单元选项与 `/scope` 页单元列表来自不同读面，可能出现差异。缓解：两者都是服务端事实，本 change 不合并读面、不推断一致性，差异在验收中按各自读面核对。
- 风险三：选项读取失败时选项静默为空，可能被读成「没有工序」。缓解：与接线前行为一致；按 D-05 不新增状态标签，该边界写入 delivery 记录。
- 风险四：实机取证仍不可用。缓解：结论如实记录阻塞原因与已完成的替代静态检查，不包装为通过。

## 待办边界

- 不改 S01 已定死的范围条写入规则、路由与别名、共享组件 props 与页面级上下文动作入口。
- 不新增服务端读面、写命令、依赖与迁移；不改动 `packages/*`、`apps/api`、`apps/worker`。
- B1～B8 全部后端能力缺口不在本轮实现。
- `docs/delivery/acceptance.md` 的证据分层索引不在本轮更新。
- 实机浏览器验收与原生缩放取证由具备容器运行时与原生缩放输入的宿主承接。
