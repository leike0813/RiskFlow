# 现状调查

本件记录 change 02 的事实基线：票据决议核对、代码现状、规格命中面、迁移与对账影响，以及仍未验证的事项。全部结论来自静态阅读，未运行测试、未连库、未做实机请求。

## 1. 决议核对

| 票据 | 结论 | 本 change 落点 |
| --- | --- | --- |
| 07 | 三级角色；废除「每角色枚举白名单」与「能力位 + 分支」两层；管理员全量、操作员三类禁令；取消复核人角色；策略升一版、旧身份只用于解析 | 角色 → 动作平表、策略 v8、历史兼容、成员单角色 |
| 16 | 动作由 24 补至 26；系统级知识治理与补充现场事实与修正两个动作 | 动作枚举（票据口径 26 个） |
| 用户 2026-12-11 决定 | 新增第 27 个动作「助手会话」（发起、继续与结束助手会话），由本 change 承担枚举与平表扩展；会话的契约、路由与对话形态归 `05` | 动作枚举扩到 27、平表与上下文上限同步 |
| 17 | 84 条分支压成动作清单；三条入口资格伪动作删除；复核任务三分支删除；内嵌工作流与运行内部检索转系统自动；读权限四类 | 动作清单、伪动作退场、分支 → 动作映射 |
| 24 | 动作是命名与判权的唯一单位；判权失败仍统一 404；`grantedCapabilities` 改记授予的动作；两套动作命名空间并入；`project-access` 改返动作清单；助手写命令判权改动作；摘要含策略版本需处理 | 判权接缝、授权上下文 V2、入口呈现、助手判权、摘要 |
| 14 | 四个审批点；B6 剩余含义为无，防自批由同一工程内管理员与操作员互斥消解 | 成员单角色互斥；决定校验不再需要判身份 |
| 对照表 §7.9 | 策略版本移出 `authorizationScopeDigest`，接受一次性全量对账键失效，实施前取证是否有代码依赖策略版本触发失效 | 见 §5.4 |
| handoff §6.3 | 切换前排空，不承诺跨切换续办 | 迁移与升版在同一发布窗口内完成 |
| handoff §6.5 | 角色 → 动作一张平表，不按对象层级细分 | 平表设计 |
| 在办 change D-07 | 目录读改用 `workspaceSpatialScopeRefs` | 见 §6 |

## 2. 判权接缝现状

### 2.1 能力位与分支表

- 32 个能力位：`packages/contracts/src/ports/index.ts:669-706`（`ModuleCapabilityV1_VALUES`）。
- 84 条分支 → 能力位：`packages/contracts/src/ports/index.ts:708-803`（`MODULE_BRANCH_CAPABILITY_V1`）。注释 `:775-778` 说明该表同时承担签发（能力 → 分支反查按表顺序取首个匹配）与校验（分支 → 能力）两个方向，插入位置会改写既有分支签发。
- 角色 → 分支白名单：`packages/core/src/access/policy.ts:45-145`。`system-administrator` 是空集，`project-risk-manager` 是全部分支，`reviewer`／`field-responder`／`business-viewer` 各自枚举。
- 策略版本：`packages/core/src/access/policy.ts:19-39`，当前 `access-policy/v7`，`ACCESS_POLICY_HISTORY_VERSIONS` 为 v1–v7 的平铺列表，不保存旧版本白名单内容。
- 核心层另有两组与分支表并行的动作名字面量：`SYSTEM_ACCESS_ACTIONS_V1`（7 项，`policy.ts:147-155`）与 `PROJECT_MANAGER_ACCESS_ACTIONS_V1`（4 项，`policy.ts:157-162`），`revise-membership` 同时出现在两组。
- 契约镜像：`demo/v2/src/app/contract-mirror.ts:10-46` 复制能力位、分支表与角色表，`demo/v2/tools/check-contract-mirror.check.mjs` 做一致性校验。
- 数据库不存能力位或分支表：角色以字符串存 `business.project_membership_revision_roles`（主键 `(revision_id, role)`，CHECK 限定在五个角色名内，`packages/adapters/src/postgres/migrations/platform/deliver-local-identity-and-project-authorization/000003_local_identity_and_authorization.ts:7`、`:394-411`）；系统级授予是账号行上的布尔列 `business.local_accounts.system_administrator`（同文件 `:103`）。

### 2.2 判权在哪些层执行

- HTTP 边缘签发授权请求并复查能力位：`apps/api/src/app.ts:368-392`、`:410-430`；`requiredCapability` 由 `MODULE_BRANCH_CAPABILITY_V1[branch]` 派生（`apps/api/src/http.ts:730` 附近的 `route()`）。
- 适配器实际判权：`packages/adapters/src/auth/postgres-local-identity-access.ts:2422-2508`（`evaluateCurrentAccess`），顺序为账号有效 → 工程 active → 成员 active → `isBranchAllowed(membership.roles, branch)` → 成员空间范围非空 → 请求范围被覆盖 → 来源授权。
- 核心层来源判定再次按分支判权：`packages/core/src/access/authorization.ts:261-298`（`:265` 再调 `isBranchAllowed`）。
- 判权失败统一映射为 404：`apps/api/src/http.ts:1648-1655`、`:1539-1546`、`:1757`；客户端把 404 归一为 `forbidden`（`apps/web/src/api/engineering.ts:84-85`、`apps/web/src/api/http.ts:223-224`）。
- `authorizeBusinessAction` 在核心层读面、适配器层与 Agent 运行时被重复调用（`packages/core/src/search-dock/service.ts:347,585`、`packages/core/src/risk-dashboard/service.ts:341`、`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:1200,1228,1598,1744,2372,2494`、`packages/adapters/src/auth/postgres-local-identity-access.ts:3895` 等）。

### 2.3 授权上下文

- `AuthorizationContextV1Schema`：`packages/contracts/src/ports/index.ts:858`，`grantedCapabilities` 在 `:844`。
- 每次签发只放一个能力位：`packages/adapters/src/auth/postgres-local-identity-access.ts:3197`；复验依赖单元素约束：`:3932-3933`、`:3955-3957`。
- 持久化到 `business.authorization_contexts`，附 `revision_snapshot`（`:3282-3300`）；同 `invocation_id` 重放返回既有上下文，字段不一致报 `IDEMPOTENCY_CONFLICT`（`:3219-3279`）。
- 历史快照解析：`:921-930` 只确认主体与范围，随后按当前账号、当前成员与 `isBranchAllowed` 重新判权；`isRegisteredAccessPolicyVersion` 只接受显式登记的版本号（`packages/core/test/access.test.ts:274-285` 断言 `latest`、`v0` 被拒）。

### 2.4 前端能力来源与四态

- 会话自省不返回能力清单（`apps/api/src/http.ts:431-439`）；业务路由的 `requiredViewCapability` 全部为 `null`（`apps/web/src/app/business-routes.ts` 共 38 处）。
- 唯一入口能力来源是 `GET /api/v1/projects/:projectId/access`（`apps/api/src/http.ts:2346-2354`），服务端按「角色 → 分支 → 能力」两级派生（`packages/adapters/src/auth/postgres-local-identity-access.ts:4699-4704`）；契约 `ProjectAccessPresentationV1Schema` 在 `packages/contracts/src/ports/index.ts:6769-6779`。
- 前端按能力字面量分支 11 个文件：`apps/web/src/shell/navigation.ts:62,72,82,132,144,155,189-199`、`apps/web/src/shell/dock/RightDock.tsx:44-55`、`apps/web/src/main.tsx:504,610`、`apps/web/src/api/http.ts:461,480`、`apps/web/src/api/engineering.ts:85,99`、`apps/web/src/quality/QualityPage.tsx:178`、`apps/web/src/pages/ops/opsShared.tsx:21,144`、`apps/web/src/pages/RetrievalResultPage.tsx:60` 等。前端没有角色白名单副本。
- 动作可用性四态契约在 `packages/contracts/src/ports/index.ts:5384-5402`；`hidden` 在服务端没有生产者，前端把「分支不在列表」降级为 `hidden`。`ActionGate`（`apps/web/src/pages/assessmentResponseShared.tsx:141-166`）把 `denied` 与 `business-unavailable` 合并为同一文案。

### 2.5 入口资格伪动作

三条伪动作都是真实 HTTP 查询分支：`projection.search`（`ports/index.ts:779`）、`review-todo.read`（`:798`，唯一自映射的能力位）、`projection.dashboard-read`（`:801`）；路由在 `apps/api/src/http.ts:1361-1383`；角色授予在 `packages/core/src/access/policy.ts:76,103,137`；前端消费在 `apps/web/src/api/searchDock.ts:20-22`、`apps/web/src/shell/SearchPanel.tsx:298`、`apps/web/src/shell/dock/RightDock.tsx:40-46`。

### 2.6 助手写命令判权

- 工具白名单按任务类型版本化：`packages/core/src/agent-runtime/schema.ts:376-389`，执行点 `packages/core/src/agent-runtime/runtime.ts:940-959`。
- 写命令判权在适配器层，用「分支 + 硬编码能力字面量」双重表达：`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts:294`（`TODO_COMMAND_CONFIRM_CAPABILITY = "agent-task.confirm"`）、`:1228-1237`；恢复动作同样独立授权（`:1196-1217`）。
- 确认者必须是任务发起人：`:1223`（`summary.initiatorActorId === query.actorId`）。
- 审计以 `actor_ref` 记提交人并附 `authorization_context_ref`：`:3364-3384`。

## 3. 授权范围摘要与对账键

- 定义只有一处：`packages/core/src/retrieval/service.ts:98-114`，入参含 `projectId`、空间范围、来源授权引用与策略版本引用，不含 `actorId`。
- 消费与比较点：`packages/core/src/retrieval/service.ts:581`、`:1495`、`:1603`；worker 5 个模块 27 处（`retrieval/projection-handler.ts` 12、`risk-flow/graph.ts` 3、`assessment/graph.ts` 4、`identification/graph/graph.ts` 3、`identification/graph/runtime.ts` 3、`project-rules/composition.ts` 2）；部署侧 `scripts/deployment/composition/quality-gate.mjs:423,545,619,659,1030`、`scripts/deployment/start.mjs:656-658`。
- 已有不依赖策略版本的变体：`packages/core/src/retrieval/service.ts:766`、`:1314` 用 `sha256CanonicalJson(ids)` 另算摘要。
- 现有测试只断言摘要与调用者身份、集合顺序无关、与来源授权集合有关（`packages/core/test/retrieval/retrieval.test.ts:614-632`），没有任何断言依赖策略版本触发失效。

## 4. 规格命中面

按 32 个能力位标识、四个旧角色名与「能力位／能力枚举／能力清单／`grantedCapabilities`／`ModuleCapabilityV1`」措辞提取，`openspec/specs` 共 924 条 Requirement 中命中 75 条，分布在 25 份规格：

| 规格 | 条数 | 规格 | 条数 |
| --- | --- | --- | --- |
| `platform/http-command-query-sse-shell` | 14 | `domain/module-interfaces-events-workflows` | 11 |
| `platform/local-identity-project-authorization` | 6 | `platform/review-and-audit-runtime` | 5 |
| `web/engineering-and-knowledge-ui` | 5 | `web/identification-and-review-ui` | 5 |
| `platform/offline-private-deployment-and-operations` | 4 | `data/agent-cleaning-and-partial-availability` | 2 |
| `domain/calibration-suggestion-and-governance-loop` | 2 | `domain/engineering-context-source-registry` | 2 |
| `domain/warning-tasks-and-in-app-notification` | 2 | `knowledge/structured-scoring-rules-and-applicable-rule-sets` | 2 |
| `platform/web-shell-interaction-primitives` | 3 | `domain/monitoring-batches-snapshots-features` | 1 |
| `identification/graph` | 1 | `identification/human-review` | 1 |
| `identification/process-model-mechanism-and-evidence-governance` | 1 | `identification/risk-candidate-validation-merge-and-acceptance` | 1 |
| `knowledge/governed-definition-lifecycle` | 1 | `platform/electron-https-client` | 1 |
| `platform/unified-bounded-agent-runtime` | 1 | `platform/workflow-package-governance` | 1 |
| `quality/evaluation-and-browser-acceptance` | 1 | `web/agent-audit-and-operations-ui` | 1 |
| `web/risk-overview-dashboard` | 1 | | |

命中行清单见 `.scratch/simplify-risk-workflow/02-spec-hits-full.md`。其中 4 条是分支名包含能力位标识造成的误命中，不改写：`agent-task.resume-task`（`http-command-query-sse-shell:660`）、`workflow.resume-run`（`module-interfaces-events-workflows:1252`、`:1289`、`identification/graph:424`、`platform/electron-https-client:72`、`offline-private-deployment-and-operations:467`）、`knowledge-modeling.governance-read`（`web/engineering-and-knowledge-ui:124`）。分支标识在本 change 保留。

本 change 的 delta 最终覆盖 28 份规格：7 条新增、98 条改写、5 条移除。除上述 75 条命中外，还包含判权机制条款（角色模型、入口呈现、授权上下文、策略版本、摘要组成、权限态分离）以及授权语境下以「能力」为判权单位的 24 条 Requirement。

另有 122 条 Requirement 在授权语境里泛用「能力」「角色」二字，其中多数指业务能力、模型能力、本机能力、数据库角色或编排角色，不需要改；本 change 只改以 C06 判权为单位使用「能力」的句子，并逐条在 delta 中落位。提取件见 `.scratch/simplify-risk-workflow/02-spec-hits-extra.md`。

## 5. 动作与映射

### 5.1 32 个能力位 → 动作

| 能力位 | 动作 |
| --- | --- |
| `material-library.read` | 读资料正文与原件 |
| `material-library.maintain` | 系统管理 |
| `engineering-data.read` | 读工程业务事实 |
| `engineering-data.write` | 登记资料与监测 |
| `engineering-data.freeze` | 冻结识别与评估输入 |
| `knowledge-modeling.read` | 读工程业务事实 |
| `knowledge-modeling.govern` | 提交规则与知识修订（发布、停用、回滚与组装适用规则集按分支细分） |
| `knowledge-modeling.retrieve` | 读工程业务事实 |
| `risk-identification.read` | 读工程业务事实 |
| `risk-identification.run` | 启动识别 |
| `risk-identification.finalize` | 验收识别结果（候选合并与路由验收按分支归启动识别） |
| `risk-assessment.read` | 读工程业务事实 |
| `risk-assessment.prepare` | 发起评估 |
| `risk-assessment.evaluate` | 执行评分（接受评分按分支归接受或改判评分） |
| `warning-response.read` | 读工程业务事实 |
| `warning-response.recommend` | 提出处置建议 |
| `warning-response.record` | 按分支细分：确认预警、采纳与关闭处置、登记执行与反馈、提交校准建议、批准校准、提出处置建议 |
| `review-audit.read` | 读审计与追溯 |
| `review-audit.request` | 提交规则与知识修订（临时，03 删除该端点） |
| `review-audit.decide` | 四个审批动作（临时，03 删除该端点） |
| `agent-task.read` | 读工程业务事实 |
| `review-todo.read` | 读工程业务事实（入口资格取消） |
| `agent-task.start`／`resume`／`cancel` | 发起、继续与取消助手任务 |
| `agent-task.confirm` | 确认助手写命令 |
| `workflow.start` | 发起评估 |
| `workflow.resume`／`cancel` | 发起、继续与取消助手任务 |
| `projection.query`／`subscribe` | 读工程业务事实 |
| `projection.export` | 导出报告 |

### 5.2 分支 → 动作的归属规则

84 条分支的动作取[动作与接口对照表](.scratch/simplify-risk-workflow/action-surface-mapping.md) §2 的「归属」列。归位为「动作命令族」「动作命令族读侧」「读面族」「内部步骤」的分支直接取该动作；其余三类需要过渡期归属：

- 系统自动 9 条：`knowledge-modeling.hybrid-evidence`、`relationship-context`、`measure-candidates`、`risk-identification.merge-run-candidates`、`route-acceptance` 归启动识别；`warning-response.calculate-deviation` 归登记执行与反馈；`workflow.start-run` 归发起评估；`workflow.resume-run`、`workflow.cancel-run` 归发起、继续与取消助手任务。
- 删除 6 条：`knowledge-modeling.request-review`、`review-audit.request-review` 归提交规则与知识修订；`review-audit.decide-review` 声明四个审批动作；`review-audit.queue-read` 归读审计与追溯；`review-todo.read`、`projection.subscribe` 归读工程业务事实。`projection.search` 与 `projection.dashboard-read` 归读工程业务事实。
- 骨架保留 7 条（`riskflow_login`、`change-password`、`logout`、`introspect`、`member-projects`、`openapi`、`project-access`）不声明动作，判权只校验会话；`project-access` 另需工程成员资格。

42 条系统路由按对照表 §2.11／§2.12 的归属在路由条目上声明动作；系统管理入口（`administration-commands`、`material-imports.execute`、`material-library.execute`）与系统级知识治理不要求工程成员资格。

### 5.3 判权规则

路由条目声明一个或多个动作；调用者必须持有全部声明动作，缺一即拒绝（失败关闭）。一个面确需按请求种类服务不同动作时，由 `03` 引入显式选择器，本 change 不引入。

### 5.4 摘要与对账键

把策略版本移出摘要后，切换时已登记的投影与查询对账键会与新算法重算值不一致，触发一次性全量失效；此后策略升版不再使对账键失效。已取证：没有任何测试或生产代码把「摘要因策略版本变化而不同」当作失效触发条件，比较点只做相等判断（§3）。读侧可见性仍由 `workspaceVisibility` 与逐次授权保证，不依赖摘要。

## 6. D-07 记录读与目录读授权覆盖口径

在办 change `fix-simplified-workflow-acceptance-defects` 的 design D-07 记录：`assessment-warning-response.spec.ts:2331` 的提交与运行均成功，`record-read` 与 `reassessment-history` 返回 404，同一次 `record-catalog` 返回 200 并列出同一记录。差异来自 `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#recordReadScopes` 使用 `workspaceSpatialScopeRefs`，而目录读使用 `verified.spatialScopeRefs`；引入提交为 `a06af0f`（2026-12-07）。方向已裁定为「目录读改用 `workspaceSpatialScopeRefs`」，由本 change 实施；该测试是全量回归里唯一未转绿的失败。

## 7. 迁移事实

- 存量角色名到新角色的映射是确定的：含 `project-risk-manager` 的当前成员修订映射为项目管理员；只含 `reviewer`／`field-responder`／`business-viewer` 的映射为操作员。
- 仅含 `system-administrator` 的成员修订在新模型下没有对应工程角色。系统级授予独立存于 `business.local_accounts.system_administrator`，该修订保持原样，新策略对 `system-administrator` 仍返回空动作集（与现状一致，零业务能力）。
- `project_membership_revision_roles` 的主键允许一个修订多个角色；单角色约束需要新增约束，且必须容纳历史修订里的旧角色名。
- 读模型 `SystemMembershipDirectoryItemV1Schema`（`packages/core/src/access/administration.ts:120`）限定 `roles` 为 1–4 个预设角色，写入侧需同步改为单角色。

## 8. 未运行与证据边界

- 未运行 `pnpm build`、未运行任何测试、未连接 PostgreSQL、未做实机请求；所有运行时结论均由代码路径推导。
- 目录层 122 个 operationId 不等于运行时注册条数：系统路由按注入位过滤，未注入时端点不激活，未逐条验证。
- 授权上下文 jsonb 列是否带 `schemaVersion` 约束未核对；`business.authorization_contexts` 与 `security_audit_events` 的列定义只读到建表清单与 `policy_ref`。
- `demo/v2` 契约镜像校验是否在 CI 强制执行未查证。
- CodeGraph 索引版本落后于运行引擎，本次结论靠逐文件检索获得。

## 9. 影响方案的未知项

1. 迁移在数据库迁移内完成还是作为受控部署动作执行，取决于 `business.project_membership_revisions` 的列约束与安全审计表的必填列；实施前必须核对。
2. 授权上下文升 V2 后，历史快照的 `schemaVersion` 分布未统计；若存在 `schemaVersion` 为空或非 `"1"` 的行，解析路径需要显式处理。
3. `MODULE_BRANCH_ACTION_V1` 中 `review-audit.decide-review` 声明四个审批动作，是否与现有 `review-audit` 适配器的复验路径兼容未验证。
4. 前端 11 个按能力分支的文件里，`apps/web/src/api/http.ts:461,480` 的「分支 → 能力必须一致」客户端校验改为动作后，是否影响既有操作描述符缓存未验证。
