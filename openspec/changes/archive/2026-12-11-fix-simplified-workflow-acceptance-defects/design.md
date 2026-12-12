# 设计

## 范围与基线

- Base commit：`d32bcdb`（`main`，S01–S10 已归档）。
- 本变更只改 `apps/web` 前端与 `apps/web/test/browser` 验收规格、夹具与取证工具；`packages/` 与 `apps/api` 不改。
- 记录读授权口径不一致（`assessment-warning-response.spec.ts:2331`）按 D-07 升级，不在本变更实现。

## D-01 范围条选项读取的会话门禁

**问题**：`useScopeRibbonOptions` 经 `usePageQuery` 读取当前发布集合，查询键只含工程与修订维度，会话建立前即发请求并返回 401，失败后不随登录重试；`EngineeringGate` 只对自身的工程上下文读做 `canReadBusiness` 门禁，`children` 无条件渲染。

**决定**：
- 在 `apps/web/src/app/scopeOptions.ts` 的 `useScopeRibbonOptions` 内取 `useSession()`；仅当 `session.kind === "authenticated"` 时发起读取，否则查询函数直接 resolve `null`（收敛为空选项、不发请求）。
- 会话键（`metadata.sessionRef` + `metadata.accountRef`）并入 `usePageQuery` 的 `deps`，使登录、登出与换账号后查询键变化即重取。
- 不改 `usePageQuery` 的取消与序列号语义，不改 `App` / `ScopeRibbon` 的 props 契约，不新增界面状态或文案。
- 未认证时选项为空与既有「读取未就绪、失败都收敛为空选项」一致；范围条沿用上下文当前值兜底。

**理由**：`AppWithScopeOptions` 渲染在 `SessionProvider` 之内，`useSession()` 可用；把门禁放在调用点而不是共享 hook，避免波及全部页面读。

**风险**：401 会派发 `SESSION_REQUIRED_EVENT` 并可能把会话置为匿名；本决定消除会话建立前的 401，因此该时序风险不再存在，但实现 MUST NOT 依赖这一顺序。

## D-02 识别侧滑抽屉的焦点归还

**问题**：页面用 `{ subject, returnFocus } | null` 作抽屉状态，关闭时 `open` 与 `returnFocus` 在同一渲染同时置空，`RiskDetailDrawer` 的归还 effect 拿到 `null`，`restoreFocus(null)` 空转。

**决定**：
- `RiskDetailDrawer` 内部用 ref 在 `open === true` 期间记录触发元素；关闭时使用 ref 中的记录而非已置空的 prop。
- 显式区分关闭路径：关闭按钮（`onClose`）归还焦点；「打开完整详情」（`onOpenFullDetail`）与随页面卸载不归还焦点。
- 叠加兜底：触发元素已不在文档中（`isConnected === false`）时不得强行聚焦。
- 不改 props 契约；组件关闭后保持挂载；不新增 Escape 关闭路径。

## D-03 当前区段业务修订口径

**问题**：前端 `currentSpatialRevisionByScope` 以 wall clock 按生效期过滤，服务端 `readCurrentSpatialRevision` 按修订链取最新；夹具生效期为 2030-06-02，真实时钟更早，唯一一条修订被前端丢弃。

**决定（用户裁定）**：
- `currentSpatialRevisionByScope` 改为按修订链选择：同一区段取未被后继 `previousRevisionRef` 引用的最新版本，去掉 wall-clock 生效期过滤。
- 服务端读面与 `packages/contracts/src/engineering-workspace/index.ts` 契约不改；夹具 `NOW` 不作为修复手段。
- 必须复核三个调用方：`ProjectOverviewPage.tsx`、`MaterialLibraryPage`、`ProjectRuleCompilationPage.tsx` 的范围标签呈现，确认不出现错误呈现。
- 工程修订追加后区段目录为空属契约行为（用户裁定为期望），页面如实呈现，不回落其它工程修订。

## D-04 单元页空间修订读的失败呈现

**决定**：`SpatialScopeUnits` 对空间修订读按授权空间读同口径呈现失败与空态，使「读失败」与「当前工程修订下没有区段业务修订」可区分，失败可重试；`currentProject` 为 null 时不再静默返回空列表。

## D-05 工程标识变化即失效页面自有范围选择

**问题**：`AssessmentStartSection` 的「上下文失效清空」effect 在 `context.state` 为 `loading` / `idle` 时直接 return；切工程后页面自有的 `scope`/`scopeVersion` 等参数仍留在地址，表单继续渲染可提交入口，实测兜底清理比断言窗口晚约 1 秒。

**决定**：
- 在 `AssessmentStartSection` 内以 ref 记录上一次工程标识；工程标识变化时立即清空页面自有的空间范围及其关联选择（风险输入、适用性快照、前驱记录、变化引用与各游标），不等读面 settle。
- 保留既有「上下文失效清空」effect 作为兜底。
- 不改壳层 `App.tsx` 的 URL 写回规则（S01 D-18 保留页面自有 `scope`/`scopeVersion`），失效判定由页面自身负责。

**理由**：壳层保留页面自有参数是 S01 的既定契约；把失效判定放在页面内既满足「切换工程不残留旧范围选择」，又不改动壳层契约。

## D-06 验收规格、夹具与取证工具修正

**决定**：以下均为测试侧修正，不改产品行为：

- `governanceGroupPaths`（`read-only.spec.ts`、`engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts` 三处）：把 origin 作为 `evaluateAll` 参数传入，消除浏览器上下文引用 Node 侧 `server`。
- S08 并列区断言：按读面事实分支，有正文要求两侧正文与各自冻结版本，无正文要求如实空态；不得降级为只断言不报错。
- S08 迟到响应用例：D-03 修好后复核单元数前提；仍不足时由 `business-server.mjs` 播种第二个评估单元。
- 原生缩放取证：测量前等待取证面内容就绪；证据输出路径改为可配置，不再写入已归档 change 目录。
- 识别批次用例：显式选择持有已验收记录的历史批次；另加「收窄到无记录批次 → 如实空态 + 地址不变」的独立断言。
- 完整视图下追溯断言（`:1017` / `:1229`）：显式切简洁视图，保留页签内追溯验收，不删断言。
- `/scope` 无 `scope` 参数用例：改用单元列表「维护修订」链接取精确参数再断言事实块与可写表单。
- 质量夹具：统一使用真实登记的工程修订，使数据集、测试地址与 `reportArtifactRef` 一致。
- 待评估页用例：把请求监听挂载移到触发该请求的导航之前。
- 矩阵续页用例：降低单轮播种成本（直接播种投影行）或与预算对齐。
- `read-only.spec.ts:1090`：先复现定位具体断言；属取证时机则按原生缩放同法等待内容就绪，属产品问题则按产品缺陷修。

## D-07 记录读授权口径不一致（升级，不实现）

**事实**：`assessment-warning-response.spec.ts:2331` 的提交与运行均成功；`record-read` 与 `reassessment-history` 返回 404（`AUTHORIZATION_DENIED` 经 `apps/api/src/http.ts` 同形化为 `NOT_FOUND`），同一次 `record-catalog` 返回 200 并列出同一记录。差异来自 `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#recordReadScopes` 使用 `workspaceSpatialScopeRefs`（工作区覆盖闭包），而目录读使用 `verified.spatialScopeRefs`；引入提交为 `a06af0f`（2026-12-07），与本次前端重构无关。

**决定**：统一两处覆盖口径属权限语义变更，按 `IMPLEMENTATION-ORCHESTRATION-HANDBOOK.md` §4.2 升级由用户裁定；本变更不实现、不改断言。候选方向：（a）目录读也用 `#recordReadScopes`（收紧）；（b）记录读改用 `verified.spatialScopeRefs`（放宽）。

## D-08 验证与回归

- 最小必要验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、相关单元测试，以及按缺陷分组的浏览器规格复跑。
- 浏览器验收必须在真实 Chromium + 生产构建 + 真实 PostgreSQL + 正式迁移 + Cookie 会话下执行；原生缩放取证必须在具备真实外窗口与原生输入的宿主上执行。
- 全量回归：S08 规格 8 用例 + 5 份既有规格（`read-only` / `quality` / `assessment-warning-response` / `identification-review` / `engineering-workspace`）。
- 验收记录更新：`artifacts/acceptance-2026-12-10/README.md` 第六节与 `results.json` 的 regression 块。

## D-09 窄视口下停靠区自动收起（IP-17，用户裁定纳入本变更）

**问题**：S01 D-10 让简洁视图默认展开 22rem 停靠区；`.app-shell[data-dock="open"]` 的列宽为 `nav-width-compact(48px) + minmax(0,1fr) + dock-width(22rem)`。360px 视口下两个固定列合计 400px，主区列塌缩为 0：实测 `.data-table-host` 宽度为 0（`left=48, right=48`），首个可操作行矩形 `[-292,441,48.09,488]` 完全落在可见区之外。原生 200% 缩放把 CSS 视口减半后同样受影响。

**决定（用户裁定：纳入本 change 修产品）**：
- `AppShell` 增加停靠区窄宽自动收起：视口不超过 880px（紧凑导航 48px + 停靠区 352px 之外，主区至少留 480px）时渲染为收起态；阈值常量与 `theme/tokens.css` 的 `--bp-dock-collapse` 同值，两处必须同时改。
- 自动收起只压制默认展开与助手聚焦带来的展开；用户显式选择过的页签（含路由传入的初始页签）仍然优先，不改写用户的选择。
- 不改停靠区默认展开规则（S01 D-10）、不改导航自动折叠（S01 D-11）、不改右栏宽度令牌。

**理由**：与既有导航自动折叠同一模式（`matchMedia` + 手动选择优先），不引入第二套状态；主区保有可用宽度即可满足「二维表格在自身区域滚动、操作控件不被裁掉」。

## 状态、并发与失败语义

- `usePageQuery` 语义不变：工程或依赖变化即取消在途并重建查询，迟到响应由序列号丢弃，无工程时 idle 不发请求。
- 范围条选项：未认证不发请求；认证后按会话键重取；失败仍收敛为空选项。
- 抽屉焦点：打开记录触发元素；关闭按钮关闭归还；导航离开与卸载不归还；触发元素不在文档中不强行聚焦。
- 单元页当前修订：按修订链最新；工程修订追加后区段目录为空如实呈现；读失败可重试。
- 启动向导：工程标识变化立即失效页面自有范围选择；同一工程内硬刷新按地址重建的选择保留。

## 依赖

- 不新增依赖，不改锁文件。
