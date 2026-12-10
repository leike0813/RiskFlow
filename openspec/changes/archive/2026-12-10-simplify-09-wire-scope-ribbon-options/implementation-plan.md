# Implementation Plan

## 1. 实施基线与权威来源

- 原始 base commit：`a660ca62`（S08 提交 `cd98af91` 之后对 `AGENTS.md` 范围条表述的修正）。S01–S08 已全部实现、归档并提交；本施工图的行号与符号位置是规划快照，与当前代码不一致时以当前代码为准并在 `delivery.md` 记下偏差。
- 直接依赖（已归档）：`simplify-01-shell-scope-and-view-modes`、`simplify-02-workbench-preparation-and-units`、`simplify-08-accept-simplified-workflow-frontend`。
- 权威规格：`openspec/specs/platform/web-shell-interaction-primitives/spec.md` 的「范围条必须是界面上下文的唯一常驻入口」，以及本变更 `specs/platform/web-shell-interaction-primitives/spec.md` 的新增 Requirement。
- 权威设计：本变更 `design.md` 的 D-01～D-10 与「跨阶段公共契约」。
- 就绪判断：规划工件齐备即可进入 apply。本变更不依赖任何服务端能力缺口，不新增读面、写命令、依赖、路由或共享组件 props。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `apps/web/src/api/operations.ts`：`SpatialScopeNodeView` L181、`EngineeringContextView` L188、`readEngineeringContext` L197、`ProcessModelNodeView` L852、`readKnowledgeRelease` L1684、`readCurrentReleaseSet` L1769；`apps/web/src/shell/ScopeRibbon.tsx`：`WebSpatialScopeOptionV1`／`WebProcessNodeOptionV1`、`scopeValue` L21 | 只映射既有读面返回的字段，不改读面、不改选项类型 | 读面字段形状、范围三元组语义、范围条当前值兜底 |
| IP-02 | `apps/web/src/api/engineering.ts`：`useEngineering` L51、`usePageQuery` L109；`apps/web/src/app/App.tsx`：`AppPropsV1` 的 `spatialScopeOptions`／`processNodeOptions`；`apps/web/src/shell/AppShell.tsx` L90–91、L660–661；`apps/web/src/main.tsx`：`<App` L488、`EngineeringGate` | 钩子在工程门禁内复用既有有界读取；宿主沿既有 props 传参 | 七态收敛、取消与序列号丢弃、props 契约、范围条写入规则 |
| IP-03 | `apps/web/test/scope-units.test.tsx`（SSR 与纯函数测试写法）、`apps/web/test/routing-context-actions.test.ts`（选择器契约测试写法） | 沿既有 vitest 写法测纯映射与读取组合 | 不引入 testing-library 或 jsdom；不锁定文案与 HTML 结构 |
| IP-04 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`：范围条用例 L163–213、`trackCommands`、`withProject`／`withRange` | 沿既有断言口径扩展范围条选择路径 | 既有断言口径、请求计数方式、合成样本标注 |
| IP-05 | `docs/user-guide/risk-workflow.md`「当前业务范围：评估单元 × 本次工序」、`docs/user-guide/engineering-data.md` 范围条段落 | 在既有段落内改写入口描述 | 既有能力依据链接与上下篇串联；不出现缺口编号或「待定」标签 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 范围条的评估单元与本次工序选项必须来自既有读面／已选工程下提供真实选项；读面缺失或失败时不呈现虚假选项 | 新增 `apps/web/src/app/scopeOptions.ts`：`spatialScopeOptionsFrom`、`processNodeOptionsFrom`、`readProcessModelRelease`、`useScopeRibbonOptions` | `spatialScopeOptionsFrom(view)` 把 `view.spatialScopes` 映射为 `{ ref, label }`：只接受 `kind === "spatial-scope"` 且实体与版本标识非空的引用，`label` 取 `name`、为空时回落实体标识，按读面顺序、重复精确引用只保留首次。`processNodeOptionsFrom(release)` 在 `release === null` 或 `body.definitionType !== "process-model"` 时返回空数组，否则把 `body.nodes` 映射为 `{ processNodeId, label }`：跳过空 `nodeId`，`label` 取 `processKind`、为空时回落节点标识，重复 `nodeId` 只保留首次。`readProcessModelRelease(projectId, signal)` 先读当前发布集合，取 `definitionType === "process-model"` 的成员；没有成员返回 `null`；有成员则读该发布正文并在非工序模型正文时返回 `null`。`useScopeRibbonOptions()` 用 `useEngineering()` 取工程上下文读结果、用 `usePageQuery` 读工序模型，两侧都只在 `ready` 时映射，其余状态返回空数组 | 不新增读面、写命令与依赖；不按停用、层级或适用性过滤；不伪造引用或默认名称；不发起空工程或跨工程查询 |
| IP-02 | 1.2 | 同上／已选工程下提供真实选项；选项读取的迟到响应不污染当前范围 | `apps/web/src/main.tsx`：新增 `AppWithScopeOptions`，`EngineeringGate` 内 `<App` L488 改为 `<AppWithScopeOptions` | 新增薄包装：`const { spatialScopeOptions, processNodeOptions } = useScopeRibbonOptions();` 后渲染 `<App {...props} spatialScopeOptions={spatialScopeOptions} processNodeOptions={processNodeOptions} />`，props 类型用 `AppPropsV1`；其余 props 原样透传 | 不改 `App`、`AppShell`、`ScopeRibbon` 的 props 与写入规则；不改上下文动作、URL 参数与模式语义；不新增界面状态或文案 |
| IP-03 | 1.3 | 全部 Scenario 的本机可验证部分 | 新增 `apps/web/test/scope-ribbon-options.test.ts` | 断言映射与读取组合的可观察行为：顺序、精确引用、标签回落、非法引用与空标识跳过、重复只保留首次、非工序模型正文与无成员返回空；读取组合用 `vi.mock` 替换两个既有读函数，断言只读当前发布集合的工序模型成员、读取失败向上抛而不吞 | 不锁定文案、字段顺序或 HTML 结构；不引入新测试框架；不为覆盖率补低价值用例 |
| IP-04 | 2.1 | 已选工程下提供真实选项／读面缺失或失败时不呈现虚假选项 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 范围条用例 | 用例改为：范围条三项选择器在已选工程下提供真实选项（评估单元与工序选项数大于零且值来自读面）；经范围条选择评估单元写回 `scopeRef`、pathname 不变、旧工序被清；经范围条选择本次工序写回 `processNode`；保留单元页「设为当前范围」与范围深链恢复断言；全程零写命令 | 不改其它用例；不断言完整文案、字段顺序或 CSS 类名；不新增写命令 |
| IP-05 | 2.2 | 全部 Scenario 的文档一致性 | `docs/user-guide/risk-workflow.md`、`docs/user-guide/engineering-data.md` | 改写范围条段落：已选工程下可直接在范围条选择评估单元与本次工序；单元页「设为当前范围」与范围深链仍然有效；换评估单元会清掉本次工序、换工程三项一起重置的既有语义不变 | 不出现缺口编号、占位或「待定」标签；不改其它章节与能力依据链接 |
| IP-06 | 3.1 | 全部 Requirement/Scenario | 根 `package.json` 的既有脚本 | 运行既有静态、单元与规格校验；不改脚本、不加依赖 | 不为凑覆盖率新增低价值测试；不以静态通过替代实机验收结论 |

## 4. 调用与副作用顺序

- 读取：`EngineeringGate` 已发起工程上下文读；`useScopeRibbonOptions` 在同一门禁内复用其 `ready` 结果映射单元选项，不重复发读。
- 工序选项：工程变化即由 `usePageQuery` 取消在途并重发两次有界读取（当前发布集合、工序模型发布正文）；迟到响应由序列号丢弃。
- 写入：范围条选择仍经既有上下文动作原子替换上下文、递增修订号并写回 URL；本 change 不新增任何写路径，也不产生业务写命令。
- 失败：任一读取失败、`idle`、`loading`、无工程或非工序模型正文都收敛为空选项，范围条沿用当前值兜底。
- 副作用：除两次有界读取外无其它副作用；不新增轮询、定时刷新或预取。

## 5. Schema、状态与持久化落实

- 不涉及：本变更不新增或修改任何服务端 Schema、数据库表、迁移、事务、索引或持久化事实；不改动 `packages/contracts`、`packages/core`、`packages/adapters`、`apps/api`、`apps/worker`。
- 状态语义：选项集合是既有读面结果的映射视图，不构成新的业务状态；上下文范围三元组仍由 `WebContextV1` 唯一拥有。
- 权限：读取沿既有工程授权与查询接缝；无权、失败与不存在不区分呈现，也不披露数量。
- 版本与冻结：工序选项取当前发布集合的工序模型发布正文，不回落其它版本，也不改写历史发布。
- 审计：本变更不产生业务审计事实。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 已选工程下提供真实选项 | IP-01、IP-02、IP-04 | `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | 真实 PostgreSQL 容器 + 正式迁移 + 生产构建 + Cookie 会话 + 既有合成工程 | 范围条提供读面返回的选项；经范围条选择写回 URL、pathname 不变、零写命令 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（需真实宿主） |
| 读面缺失或失败时不呈现虚假选项 | IP-01、IP-03 | `apps/web/test/scope-ribbon-options.test.ts` | 纯函数夹具：空视图、无工序模型成员、非工序模型正文、非法引用 | 映射返回空数组或跳过非法项；不产生伪造引用与默认名称 | `pnpm test apps/web/test` |
| 选项读取的迟到响应不污染当前范围 | IP-02 | `apps/web/test/scope-ribbon-options.test.ts`（读取组合）+ 既有 `usePageQuery` 契约 | 读取组合夹具 | 读取组合只取当前发布集合成员；迟到丢弃沿 `usePageQuery` 既有语义，不新增第二套 | `pnpm test apps/web/test` |
| 全部 Requirement/Scenario 的静态与回归前置 | IP-06 | 仓库既有检查 | 基线工作树 | 类型、静态、格式、单元与规格校验通过 | `pnpm build`、`pnpm test apps/web/test`、`npx eslint apps/web`、prettier、`openspec validate` |

## 7. 文件清单与升级条件

新增：

- `apps/web/src/app/scopeOptions.ts` —— 选项映射、工序模型读取组合与壳层选项钩子。
- `apps/web/test/scope-ribbon-options.test.ts` —— 映射与读取组合的稳定契约测试。

修改：

- `apps/web/src/main.tsx` —— 工程门禁内的薄包装接线。
- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts` —— 范围条用例扩展。
- `docs/user-guide/risk-workflow.md`、`docs/user-guide/engineering-data.md` —— 范围条选择说明。

受保护（只读核对，不修改）：`apps/web/src/app/App.tsx`、`apps/web/src/shell/AppShell.tsx`、`apps/web/src/shell/ScopeRibbon.tsx`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts`、既有 `apps/web/test/browser/*.spec.ts` 与三份 `*-native-zoom.mjs`、`docs/delivery/acceptance.md`、已归档 change 的证据目录。

升级条件（出现即停止实现并回到讨论，按 design 的 D-10 处理）：

- 需要新增读面、写命令、服务端能力或依赖，或改动 `packages/*`、`apps/api`、`apps/worker`。
- 需要改动 S01～S06 已定死的公共契约：范围条写入规则、路由与别名、模式语义与密度令牌、共享组件 props、页面区域种类、确认原语、权限呈现。
- 需要把选项来源改成推断、默认值或示例值，或为选项失败新增界面状态、文案或标签。
- 需要按停用、层级或适用性过滤选项，或合并范围条与 `/scope` 页的读面。
- 需要修改既有浏览器规格或既有 zoom runner，或改动既有归档证据目录。
- 验收宿主不可用且影响结论时，保持相关验证未完成并如实记录，不得以静态通过、构建成功或非空截图替代。
