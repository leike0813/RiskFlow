# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`d32bcdb`。
- 权威来源：本 change 的 `proposal.md`、`specs/` 五份 delta、`design.md` 的 D-01～D-08。
- 直接依赖（已归档，只引用不改）：`2026-12-10-simplify-01-shell-scope-and-view-modes`、`2026-12-10-simplify-03-identification-scope-reading`、`2026-12-10-simplify-09-wire-scope-ribbon-options`。
- 就绪条件：五份规划工件齐备；D-07 记录读授权口径按升级处理，不在本计划内。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | `apps/web/src/app/scopeOptions.ts` 的 `useScopeRibbonOptions`、`readProcessModelRelease`；`apps/web/src/api/session.ts` 的 `useSession`；`apps/web/src/api/engineering.ts` 的 `usePageQuery` | 在调用点加会话门禁与会话键依赖 | 不改 `usePageQuery` 的取消与序列号语义 |
| IP-02 | `apps/web/src/components/RiskDetailDrawer.tsx` 的 `RiskDetailDrawer`；`apps/web/src/shared/focus.ts` 的 `restoreFocus` | 组件内 ref 记录触发元素 | 不改 props 契约，不新增 Escape 路径 |
| IP-03 | `apps/web/src/api/engineeringWorkspace.ts` 的 `currentSpatialRevisionByScope` | 改选择口径为修订链 | 不改服务端读面与契约 |
| IP-04 | `ProjectOverviewPage`、`MaterialLibraryPage`、`ProjectRuleCompilationPage` 中对该 helper 的调用 | 复核呈现，不复制口径 | 口径只有 `currentSpatialRevisionByScope` 一处 |
| IP-05 | `apps/web/src/pages/scope/SpatialScopeUnits.tsx` 的 `SpatialScopeUnits`；`ProjectMembershipForm.tsx` 的 `useWorkspaceDirectory` | 按 `scopes.state` 同口径呈现失败与空态 | 不新增第二套状态机 |
| IP-06 | `apps/web/src/pages/AssessmentStartSection.tsx` 的失效清理 effect 与 `selectScope` | 增加工程标识变化分支，复用既有清理集合 | 不改 `App.tsx` 的 URL 写回规则 |
| IP-07 | 三份规格的 `governanceGroupPaths` | 把 origin 作为 `evaluateAll` 参数传入 | 不改断言强度 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 范围条会话门禁 | agent-audit-and-operations-ui「会话恢复完成前不得发起业务查询」全部 Scenario；D-01 | `apps/web/src/app/scopeOptions.ts` 的 `useScopeRibbonOptions` | 取 `useSession()`；仅 `authenticated` 时发请求，否则查询函数 resolve `null`；会话键并入 `deps` | `usePageQuery` 语义、`App`/`ScopeRibbon` props、既有空选项收敛 |
| IP-02 | 抽屉焦点归还 | identification-and-review-ui「识别侧滑抽屉必须按关闭路径归还焦点」全部 Scenario；D-02 | `apps/web/src/components/RiskDetailDrawer.tsx` | ref 记录打开时的触发元素；关闭按钮关闭归还；`onOpenFullDetail` 与卸载不归还；`isConnected` 兜底 | props 契约、组件挂载方式、无 Escape 路径 |
| IP-03 | 当前修订口径 | engineering-and-knowledge-ui「单元承载必须按修订链呈现当前区段业务修订」前两个 Scenario；D-03 | `apps/web/src/api/engineeringWorkspace.ts` 的 `currentSpatialRevisionByScope` | 去掉 wall-clock 生效期过滤，按修订链取未被后继引用的最新版本 | 服务端读面、契约、夹具 `NOW` |
| IP-04 | 调用方复核 | 同上；D-03 | `ProjectOverviewPage`、`MaterialLibraryPage`、`ProjectRuleCompilationPage` | 复核范围标签呈现，必要时调整；不复制口径 | 不新增第二处口径实现 |
| IP-05 | 读失败呈现 | engineering-and-knowledge-ui 同 Requirement 后两个 Scenario；D-04 | `apps/web/src/pages/scope/SpatialScopeUnits.tsx` | 空间修订读按授权空间读同口径呈现失败与空态；`currentProject` 为 null 时不静默返回空列表 | 不新增业务文案以外的界面状态 |
| IP-06 | 工程变化即失效 | assessment-warning-and-response-ui「工程标识变化必须立即失效页面自有范围选择」全部 Scenario；D-05 | `apps/web/src/pages/AssessmentStartSection.tsx` | 以 ref 记录上一次工程标识，变化时立即清空页面自有范围与关联选择；保留既有兜底 effect | 壳层 URL 写回规则、同一工程内硬刷新保留选择 |
| IP-07 | 规格 helper | 验收规格自洽；D-06 | `read-only.spec.ts`、`engineering-workspace.spec.ts`、`agent-audit-operations.spec.ts` 的 `governanceGroupPaths` | origin 作为 `evaluateAll` 参数传入 | 断言强度 |
| IP-08 | 并列区断言 | quality「验收规格与取证工具必须与真实读面事实一致」第一个 Scenario；D-06 | `simplified-workflow-acceptance.spec.ts` 并列区断言 | 按读面事实分支：有正文要求两侧正文与冻结版本，无正文要求如实空态 | 不得降级为只断言不报错 |
| IP-09 | 迟到响应前提 | D-06 | `simplified-workflow-acceptance.spec.ts` 迟到响应用例；必要时 `business-server.mjs` | IP-03 完成后复核单元数前提；仍不足时播种第二个评估单元 | 不得跳过该用例 |
| IP-10 | 原生缩放取证 | quality 同 Requirement 第二个 Scenario；D-06 | `simplified-workflow-native-zoom.mjs` | 测量前等待取证面内容就绪；证据输出路径可配置 | 不得用视口或 CSS 缩放冒充原生缩放 |
| IP-11 | 识别批次用例 | D-06 | `identification-review.spec.ts` 批次用例 | 显式选择持有已验收记录的历史批次；新增空态独立断言 | 不改夹具记录归属 |
| IP-12 | 追溯断言 | D-06 | `identification-review.spec.ts` 两处追溯用例 | 显式切简洁视图，保留页签内追溯断言 | 不删断言、不降低强度 |
| IP-13 | 质量夹具 | D-06 | `apps/web/test/browser/server.mjs` | 统一使用真实登记的工程修订，数据集、测试地址与 `reportArtifactRef` 一致 | 产品侧不改 |
| IP-14 | `/scope` 用例 | D-06 | `engineering-workspace.spec.ts` 单元用例 | 改用单元列表「维护修订」链接取精确参数再断言事实块与可写表单 | 保留历史修订只读断言 |
| IP-15 | 监听时序 | quality 同 Requirement；D-06 | `assessment-warning-response.spec.ts` 待评估页用例 | 请求监听挂载移到触发该请求的导航之前 | 不改产品请求形态 |
| IP-16 | 播种成本 | D-06 | `assessment-warning-response.spec.ts` 矩阵续页用例；必要时 `business-server.mjs` | 降低单轮播种成本或与预算对齐 | 不降低分页与游标断言强度 |
| IP-17 | 缩小视口复核 | D-06 | `read-only.spec.ts` 缩小视口用例 | 先复现定位具体断言；时机问题按 IP-10 同法修，产品问题按缺陷修 | 不得以静态通过替代实机终态 |
| IP-18 | 验收记录 | D-08 | `artifacts/acceptance-2026-12-10/README.md`、`results.json` | 补全第六节与 regression 块 | 不改既有结论事实 |

## 4. 调用与副作用顺序

- 范围条：会话自省 → 确认为正式会话 → 按会话键与工程读当前发布集合 → 读工序模型发布正文 → 收敛为选项；任一读失败收敛为空选项，不发写命令。
- 抽屉：打开记录触发元素 → 关闭按钮关闭 → 归还焦点；导航离开或卸载 → 不归还。
- 单元页：读工程上下文 → 读授权空间与空间修订列表 → 按修订链选当前修订 → 合成单元行；读失败呈现可重试失败态。
- 启动向导：工程标识变化 → 立即清空页面自有范围与关联选择 → 既有兜底 effect 继续按上下文核对。
- 全流程无写命令、无事务、无迁移；失败不产生部分写入。

## 5. Schema、状态与持久化落实

- 不改任何 Schema、契约、表结构、权限、事务与迁移。
- 不新增前端状态容器：范围条选项、抽屉焦点记录、单元行与向导选择均沿既有状态。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| 会话恢复完成前不得发起业务查询 | IP-01 | `apps/web/test/browser/quality.spec.ts` | 真实会话自省延迟 | 恢复完成前与改密前业务查询为空 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/quality.spec.ts -g 恢复前不查业务` |
| 识别侧滑抽屉焦点归还 | IP-02 | `apps/web/test/browser/identification-review.spec.ts` | 已登录、当前范围有风险记录 | 关闭后卡片标题获焦；导航离开不抢焦点 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/identification-review.spec.ts -g 侧滑抽屉` |
| 单元承载按修订链呈现 | IP-03、IP-04、IP-05 | `apps/web/test/browser/read-only.spec.ts`、`engineering-workspace.spec.ts` | 夹具已登记区段业务修订 | 单元行呈现四项业务字段；维护链接为「维护修订」 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/engineering-workspace.spec.ts` |
| 工程标识变化即失效 | IP-06 | `apps/web/test/browser/assessment-warning-response.spec.ts` | 已选空间范围后切工程 | 切换后无启动入口、无残留选择 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts -g 工程切换不残留` |
| 验收规格与取证工具自洽 | IP-07～IP-17 | 五份既有规格与 S08 规格 | 真实 Chromium、生产构建、真实 PostgreSQL、正式迁移 | 16 个回归失败转绿；S08 八用例全绿 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/quality.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/simplified-workflow-acceptance.spec.ts` |
| 原生缩放取证 | IP-10 | `simplified-workflow-native-zoom.mjs` | 真实外窗口与原生输入 | 至少一个组合改变二维区域 scrollLeft | `xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/simplified-workflow-native-zoom.mjs` |

## 7. 文件清单与升级条件

**修改**：`apps/web/src/app/scopeOptions.ts`、`apps/web/src/components/RiskDetailDrawer.tsx`、`apps/web/src/api/engineeringWorkspace.ts`、`apps/web/src/pages/scope/SpatialScopeUnits.tsx`、`apps/web/src/pages/AssessmentStartSection.tsx`、`apps/web/src/pages/ProjectOverviewPage.tsx`（仅在复核需要时）、`apps/web/test/browser/{read-only,engineering-workspace,agent-audit-operations,identification-review,assessment-warning-response,simplified-workflow-acceptance}.spec.ts`、`apps/web/test/browser/server.mjs`、`apps/web/test/browser/business-server.mjs`（仅在 IP-09/IP-16 需要时）、`apps/web/test/browser/simplified-workflow-native-zoom.mjs`、`artifacts/acceptance-2026-12-10/{README.md,results.json}`。

**不修改**：`packages/**`、`apps/api/**`、`packages/contracts/**`、锁文件、Git 历史。

**升级条件**：
- 记录读与目录读的授权覆盖口径统一（D-07）——权限语义变更，升级由用户裁定。
- IP-17 复现后若判定为窄视口下二维区域不可滚动或控件被裁的产品缺陷，需确认是否纳入本 change。
- 任何需要改动公共契约、权限、事务、持久化、迁移、依赖或范围的决定。

## 8. 验收 Agent 授权与限定审计

- 授权范围：本 change 的 `apps/web` 前端与 `apps/web/test/browser` 验收规格、夹具与取证工具，以及验收记录更新。
- 受保护语义边界：`packages/**` 与 `apps/api/**` 的授权、契约与读面；壳层 URL 写回规则；`usePageQuery` 的取消与序列号语义。
- 限定审计标签：会话门禁是否覆盖全部会话态；焦点归还是否区分两条关闭路径；修订链口径是否只有一处事实源。
