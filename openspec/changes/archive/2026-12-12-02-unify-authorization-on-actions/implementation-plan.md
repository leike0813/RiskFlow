# 实施计划

## 基线

- base commit：`13685b2df3ea213d064ca39a4059867699f50a68`（与 `01-extend-guangbai-case-package` 同一基线）。
- 就绪条件：proposal、investigation、specs（28 份 delta）、design、tasks 齐备；`openspec validate 02-unify-authorization-on-actions --strict` 通过。
- 实施顺序：先契约与核心，再适配器与迁移，再 API 边缘与前端，最后镜像与规格核对。契约层改动会让全仓类型检查失败，必须在同一轮内改完消费方。

## 依赖

```mermaid
flowchart LR
  IP01["IP-01 动作与角色枚举"] --> IP02["IP-02 分支到动作表"]
  IP01 --> IP03["IP-03 策略 v8 与平表"]
  IP02 --> IP03
  IP03 --> IP04["IP-04 判权与来源裁剪"]
  IP01 --> IP05["IP-05 授权上下文 V2"]
  IP05 --> IP06["IP-06 授权范围摘要"]
  IP04 --> IP07["IP-07 适配器判权与入口呈现"]
  IP05 --> IP07
  IP03 --> IP08["IP-08 成员单角色与迁移"]
  IP07 --> IP09["IP-09 API 边缘"]
  IP07 --> IP10["IP-10 前端动作来源"]
  IP10 --> IP11["IP-11 权限态分离"]
  IP03 --> IP12["IP-12 助手写命令判权"]
  IP07 --> IP13["IP-13 记录读与目录读口径"]
  IP02 --> IP14["IP-14 契约镜像"]
  IP09 --> IP15["IP-15 规格与回归核对"]
  IP11 --> IP15
  IP12 --> IP15
  IP13 --> IP15
  IP14 --> IP15
  IP06 --> IP15
  IP08 --> IP15
```

## 施工图

| IP-ID | 覆盖 Requirement／Scenario | 计划文件与现有符号 | 实现动作 | 验证证据 |
| --- | --- | --- | --- | --- |
| IP-01 | 动作是命名与判权的唯一单位；三级角色以角色到动作平表生效 | `packages/contracts/src/vocabulary/index.ts:216-224`（`PRESET_ROLE_V1_VALUES`、`PresetRoleV1Schema`） | 新增 `ACTION_V1_VALUES`／`ActionV1Schema`（27 项，design D-01 的标识与名称）、`PROJECT_ROLE_V1_VALUES`／`ProjectRoleV1Schema`（两项）与系统级授予常量；`PresetRoleV1` 保留为历史角色名并加注释说明只用于解析 | `pnpm exec vitest run packages/contracts/test`；新增断言覆盖 27 个动作、两角色与历史角色名仍可解析 |
| IP-02 | 动作是命名与判权的唯一单位（一个面可属多个动作） | `packages/contracts/src/ports/index.ts:669-706`（能力位枚举）、`:708-803`（`MODULE_BRANCH_CAPABILITY_V1`）、`:803`（`ModuleBranchV1`） | 删除 `ModuleCapabilityV1_VALUES`／`ModuleCapabilityV1Schema` 与 `MODULE_BRANCH_CAPABILITY_V1`；新增 `MODULE_BRANCH_ACTION_V1`（84 条分支 → 动作数组，按对照表 §2 归属与 investigation §5.2 例外）；`ModuleBranchV1` 保持不变；删除三条入口资格伪动作的能力位自映射 | `pnpm exec vitest run packages/contracts/test`；断言 84 条分支各有非空或骨架空动作数组，且无能力位残留 |
| IP-03 | 三级角色以角色到动作平表生效；策略版本升版只追加且历史身份只用于解析 | `packages/core/src/access/policy.ts:19-39`（版本与历史）、`:45-145`（`roleBranches`）、`:147-187`（两套动作字面量、`branchCapability`、`branchesForRoles`、`capabilitiesForBranches`、`isBranchAllowed`） | 升 `access-policy/v8` 并追加历史版本；用 `roleActions` 平表取代 `roleBranches`；新增 `actionsForRole`、`isActionAllowed`、`branchActions`；`SYSTEM_ACCESS_ACTIONS_V1` 与 `PROJECT_MANAGER_ACCESS_ACTIONS_V1` 并入 27 个动作后删除；历史角色名 `system-administrator` 在平表中返回空集 | `pnpm exec vitest run packages/core/test/access.test.ts`；断言操作员 15、项目管理员 25、系统级 2，且 v1–v7 仍可解析、`latest`／`v0` 被拒 |
| IP-04 | 动作是命名与判权的唯一单位（判权规则） | `packages/core/src/access/authorization.ts:96-102`（`BusinessActionAuthorizationInputV1`）、`:252-298`（`evaluateSourceAccess`、`:265` 的 `isBranchAllowed`）、`:299`（`isAuthorizationSubset`） | 请求形状由 `capability`／`branch` 改为 `actions`；来源裁剪与子授权校验按动作；保持空间树校验与来源授权语义不变 | `pnpm exec vitest run packages/core/test/access.test.ts packages/core/test`；按动作的允许、拒绝、子授权不扩权三组断言 |
| IP-05 | 授权上下文记录授予的动作并保留历史快照可解析 | `packages/contracts/src/ports/index.ts:844`（`grantedCapabilities`）、`:858`（`AuthorizationContextV1Schema`） | 新增 `AuthorizationContextV2Schema`（`grantedActions`，去重、上限 27）；V1 保留只读解析；导出联合类型供摘要与复验使用 | `pnpm exec vitest run packages/contracts/test`；V1 与 V2 各一组解析断言，V2 拒绝重复动作与超长数组 |
| IP-06 | 授权范围摘要只覆盖资源范围 | `packages/core/src/retrieval/service.ts:98-114`（摘要定义）、`:581`、`:1495`、`:1603`（比较点） | 摘要入参接受 V1 与 V2；去掉 `authorizationPolicyRef`；保持 `projectId`、空间范围、来源授权引用与顺序无关性 | `pnpm exec vitest run packages/core/test/retrieval`；断言换 actor、换顺序、换策略版本摘要不变，换来源授权摘要变化 |
| IP-07 | 授权上下文记录授予的动作；AC-R2 工程入口动作呈现 | `packages/adapters/src/auth/postgres-local-identity-access.ts:2422-2508`（`evaluateCurrentAccess`）、`:3192-3205`（签发）、`:3282-3300`（持久化）、`:3895-3960`（复验）、`:4699-4704`（入口呈现）、`:921-930`（历史快照解析） | 判权改为「角色持有分支声明的全部动作」；签发 `grantedActions`；复验的单元素约束改为非空且不超过 27；入口呈现改返动作清单（`ProjectAccessPresentationV2Schema`）；历史快照仍按 V1 解析后重新判权 | `pnpm exec vitest run packages/adapters/test`；判权、复验、入口呈现与历史快照四组断言 |
| IP-08 | 三级角色以角色到动作平表生效（同一工程只允许一个工程角色）；工程成员和空间授权范围使用版本化边界 | `packages/core/src/access/administration.ts:120`（读模型 `roles` 1–4）、`packages/contracts/src/engineering-workspace/index.ts:483`（角色数组）、`packages/adapters/src/postgres/migrations/platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.ts:7`、`:394-411`（角色表与 CHECK） | 写入侧只接受 `ProjectRoleV1` 且长度为 1；读模型改为单角色；新增迁移（下一个可用序号，实施时确认）：按 design D-07 映射追加新成员修订并复制空间范围、扩展 CHECK 为「旧五名 + 新两名」、新增 `(revision_id) WHERE role IN ('project-administrator','operator')` 唯一索引、追加安全审计事件、幂等 | 迁移在测试库执行两次结果一致；`pnpm exec vitest run packages/adapters/test packages/core/test/access.test.ts`；断言单角色约束、历史修订可读、仅含 `system-administrator` 的修订不被改写 |
| IP-09 | 授权上下文必须由服务端逐请求签发；HT-R1 工程入口动作呈现；路由条目的动作声明 | `apps/api/src/app.ts:368-392`（签发）、`:410-430`（边缘复查）、`apps/api/src/http.ts:730` 附近 `route()`（`requiredCapability` 派生）、`:1361-1383`（伪动作路由）、`:2346-2354`（入口呈现路由） | 路由条目由 `requiredCapability` 改为 `requiredActions`；边缘复查改为「`grantedActions` 含全部声明动作」；42 条系统路由按对照表 §2.11／§2.12 声明动作；骨架入口声明空数组且只校验会话；`workflow-management-command` 归动作 25 | `pnpm exec vitest run apps/api/test`；边缘复查、伪造字段拒绝、跨工程拒绝与骨架入口四组断言 |
| IP-10 | AC-R2 工程入口动作呈现；Web shell 导航与停靠的入口判据 | `apps/web/src/api/http.ts:70`、`:461,480`、`apps/web/src/api/engineering.ts:84-99`、`apps/web/src/api/operations.ts:2817-2850`、`apps/web/src/shell/navigation.ts:62-199`、`apps/web/src/shell/dock/RightDock.tsx:40-55`、`apps/web/src/main.tsx:504,610`、`apps/web/src/quality/QualityPage.tsx:178`、`apps/web/src/pages/ops/opsShared.tsx:21,144`、`apps/web/src/pages/RetrievalResultPage.tsx:60` | 能力清单来源改动作清单；11 个按能力字面量分支处改为按动作；客户端「分支 → 能力一致」校验改为「分支 → 动作一致」；待办与助手入口判据改为动作 23 与动作 10 | `pnpm build` 与 `pnpm exec vitest run apps/web`；全仓检索不再出现能力位字面量 |
| IP-11 | 权限态必须与业务不可用态和隐匿态分离 | `apps/web/src/pages/assessmentResponseShared.tsx:141-166`（`ActionGate`）、`apps/web/src/shared/page-shells/PageFrame.tsx:74-75`、`apps/web/src/agent/agentShared.tsx:445`、`apps/web/src/pages/ReviewDetailPage.tsx:204-215`、`apps/web/src/pages/RuleFactsReview.tsx:303` | `denied` 与 `business-unavailable` 分别呈现：前者说明所需动作，后者显示 `reasonCode`；`hidden` 行为不变 | `pnpm exec vitest run apps/web`；两类态的呈现断言各一组 |
| IP-12 | C35 Agent 任务只读投影；助手写命令判权改动作 | `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:294`（硬编码能力字面量）、`:1196-1245`（恢复与确认的判权）、`:1223`（确认者必须是发起人）、`:2719-2760`（确认链路） | 能力字面量改为动作引用（确认用动作 14，恢复与取消用动作 13）；判权不再双重表达；发起人约束与审计 `actor_ref` 保持不变 | `pnpm exec vitest run packages/adapters/test`；确认者非发起人拒绝、动作不足拒绝、审计记录提交人三组断言 |
| IP-13 | 记录读与目录读授权覆盖口径统一（承接在办 change D-07） | `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts`（`#recordReadScopes` 用 `workspaceSpatialScopeRefs`；目录读用 `verified.spatialScopeRefs`） | 目录读改用 `workspaceSpatialScopeRefs`，与记录读一致；不改变空间树与来源授权语义 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts` 全绿，含 `:2331` 场景 |
| IP-14 | 契约镜像同步 | `demo/v2/src/app/contract-mirror.ts:10-46`、`demo/v2/tools/check-contract-mirror.check.mjs` | 镜像改为动作、分支到动作表与新角色表；校验脚本同步 | `node demo/v2/tools/check-contract-mirror.check.mjs` |
| IP-15 | 全部 delta | `openspec/changes/02-unify-authorization-on-actions/specs/**`（28 份） | 核对实现与 delta 一致；确认无能力位与旧角色名残留；不新增、不删除 delta 之外的规格改动 | `openspec validate 02-unify-authorization-on-actions --strict --no-interactive`；`pnpm exec vitest run`；`pnpm lint`；`pnpm format:check` |

## 约束

- 分支标识保留：不得在本 change 删除、合并或重命名任何分支与端点，那是 `03` 的范围。
- 不得新增命令、不得新增依赖、不得改页面形态与助手对话形态；动作枚举与平表扩到 27 是唯一例外，助手会话的命令、读面与对话形态由 `05` 承接。
- 授权失败仍统一 404；不得引入 403 或新的错误码。
- 迁移必须幂等，且不得改写历史成员修订、历史授权上下文与既有审计行。
- 摘要只改定义处；worker 与部署脚本的消费点不改。
- MODIFIED delta 已按原文逐条生成，实施时不得顺手改写 delta 之外的规格条文。
- 遇到 delta 与代码现状冲突、计划外公共契约变更、需要新增迁移或依赖时，停止并升级，不得自行补设计。

## 验证命令汇总

```bash
pnpm exec vitest run packages/contracts/test
pnpm exec vitest run packages/core/test/access.test.ts packages/core/test/retrieval
pnpm exec vitest run packages/adapters/test
pnpm exec vitest run apps/api/test
pnpm exec vitest run apps/web
pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts
node demo/v2/tools/check-contract-mirror.check.mjs
pnpm build && pnpm typecheck && pnpm lint && pnpm format:check
openspec validate 02-unify-authorization-on-actions --strict --no-interactive
```
