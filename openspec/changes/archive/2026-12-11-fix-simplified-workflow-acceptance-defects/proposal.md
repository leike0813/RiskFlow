# 变更提议

## Why

A 轮实机验收（`artifacts/acceptance-2026-12-10/`）与 5 份既有浏览器规格回归暴露 16 个稳定失败：范围条在会话建立前发起业务读、识别抽屉关闭后焦点不归还、单元页读不到已登记的区段业务修订，以及一批验收规格、夹具与取证工具自身的缺陷。这些失败使简化操作流无法在真实宿主上通过既有契约，必须在进入 B 轮广白全链验收前收口。

## What Changes

- 范围条选项读取加会话门禁：未认证不发请求，会话键并入查询依赖，登录后无需整页刷新即有工序选项；恢复完成前与改密前不发出任何业务查询。
- 识别抽屉在打开时记录触发元素，关闭按钮关闭后归还焦点；「打开完整详情」导航离开与随页面卸载不归还焦点。
- 单元页「当前区段业务修订」改为按修订链取最新版本，与服务端 `readCurrentSpatialRevision` 对齐，不再按 wall clock 生效期过滤。
- 单元页空间修订读失败与「没有修订」显式区分，失败可重试。
- 评估启动向导在工程标识变化时立即失效页面自有的 scope-bound 选择，不等读面 settle。
- 修正 3 份浏览器规格中在浏览器上下文引用 Node 侧 `server` 的 `governanceGroupPaths` helper。
- 修正 S08 并列区断言（按读面事实分支）、迟到响应用例的单元数前提、原生缩放取证时机与证据输出路径。
- 修正识别批次用例（显式选择持有已验收记录的历史批次）、完整视图下追溯断言（显式切简洁视图）、`/scope` 无 `scope` 参数的用例（改用维护链接取精确参数）。
- 修正质量夹具的工程修订身份（统一为真实登记修订）。
- 修正待评估页用例的请求监听时序与矩阵续页用例的播种成本。

## 完成判据

- `quality.spec.ts:223` / `:274` 通过：恢复完成前与改密前没有任何业务查询；登录后不刷新即有工序选项。
- `identification-review.spec.ts:317` 通过：关闭抽屉后焦点回到打开它的卡片；导航到完整详情不抢焦点。
- `read-only.spec.ts:473` 与 `engineering-workspace.spec.ts:331` 通过：单元行呈现名称、场地、里程与三维适用性，维护链接为「维护修订」。
- `assessment-warning-response.spec.ts:2063` 通过：切换工程后旧工程的范围选择立即失效，不残留可提交入口。
- `assessment-warning-response.spec.ts:2945` / `:3025` 通过。
- S08 规格 8 用例全绿；并列区断言仍要求冻结版本两侧。
- 5 份既有规格回归 16 个失败全部转绿。
- `pnpm typecheck`、`pnpm lint`、`pnpm format:check` 与相关测试通过。

## Capabilities

### Modified Capabilities

- `web/engineering-and-knowledge-ui`：修订单元承载的「当前区段业务修订」口径与读失败呈现。
- `web/identification-and-review-ui`：修订识别侧滑抽屉的焦点归还契约。
- `web/agent-audit-and-operations-ui`：补充会话恢复完成前不得发起业务查询的条款。
- `web/assessment-warning-and-response-ui`：补充工程标识变化时页面自有范围选择立即失效的条款。
- `quality/evaluation-and-browser-acceptance`：补充验收规格与取证工具的时机与断言前提要求。

## 依赖与范围外

- 直接依赖已归档的 `2026-12-10-simplify-01-shell-scope-and-view-modes`（范围条与上下文写入规则）、`2026-12-10-simplify-03-identification-scope-reading`（D-09 焦点归还）、`2026-12-10-simplify-09-wire-scope-ribbon-options`（范围条选项来源）。本变更只修复其实现漂移，不重新定义其契约。
- 不新增依赖，不改锁文件。
- 范围外：`assessment-warning-response.spec.ts:2331` 的记录读授权口径不一致（`#recordReadScopes` 用工作区覆盖闭包、目录读用 `verified.spatialScopeRefs`）属权限语义变更，按 `IMPLEMENTATION-ORCHESTRATION-HANDBOOK.md` §4.2 升级由用户裁定，本变更不实现。
- 范围外：B 轮广白案例全链实机验收。

## RI / RA 追踪

本变更只修复前端读面呈现、焦点管理与验收工具，不改动识别步骤、评估口径、P/C 计算、风险矩阵与阈值；不新增专利步骤。RI-S1～RI-S6 与 RA-S1～RA-S7 的既有事实与可追溯链不变。

## 决策与授权依据

- 范围依据：已批准计划快照「RiskFlow 简化操作流 A 轮验收缺陷修复方案」。
- 口径依据：用户裁定「当前区段业务修订按修订链最新即当前」「`/scope` 无 `scope` 参数改规格」「工程修订追加后区段目录为空是期望行为」。
- 授权依据：允许按需修改共享 hook 语义与验收夹具播种；不得自行提交代码、修改 Git 历史或切换分支。
