# 交付记录

## 当前状态与成果

本轮以 `060151f` 和原施工工作树为起点。下方「早期施工记录」保留当时的失败和交接情况。本节及当前 tasks 说明最终状态。

- **命令与读面**。API 按契约层动作表签发和复验。六条旧 HTTP 端点已移除，订阅仅保留 SSE 及其授权标识。登记查询统一经投影读取，工程上下文和监测目录各用一个入口，决定队列、看板与追溯读按资格和范围分页。历史任务只读。
- **审批**。四个审批点共用提交和决定，退回和改判必填理由。撤回件只能以新理由重提原冻结对象，新版本显式关联首份提交。识别和评分据此恢复原等待，校准按实际决定归档。处置建议提交与采纳、执行、反馈各有独立事实。
- **识别与评估**。三类现场补充沿原任务、原预算处理。组内修正生成新候选和校验集，分立或修订决定沿 I6～I8 重入。初评、重评、历史回填由服务端解析运行策略。A2 冻结输入，A3 提交需要人工接受的评分，未获接受的判断不得参与正式计算。
- **治理与资料**。知识发布、回滚、工程规则确认和规则事实修订保留实际确认理由。结构化评分发布在同一事务核对本修订的冲突集合。操作员保留工程资料上传，元数据修订、移动、移除及解析纠错均要求本工程项目管理员。公共资料只由系统管理员维护。
- **数据库和接线**。000077 增加审批提交、决定、审计和新旧引用兼容，000078 登记下游事实单元。未回填旧记录。桌面客户端、部署组合根与验收脚本改用新入口。Web 在真实单元不可用时不伪造工序。D-17 六个接口按注入启用，03 的默认宿主没有这些处理器。

## 验收结论

03 实现完成。类型检查、静态检查、生产构建与严格规格校验通过。整仓回归有一项超时，该文件按原条件单独复跑全部通过。三项外部服务冒烟测试未启用。

## 实际验证

样本均为合成样本，待甲方复核。以下定向运行有交集，数量不能相加。PostgreSQL 集成用例使用项目 Testcontainers 和正式迁移。临时日志位于本机 `/tmp/flow03-*.log`，不随仓库提交。

| 范围 | 命令或操作 | 结果与边界 |
| --- | --- | --- |
| IP-01～06 | `pnpm exec vitest run packages/contracts/test` | 198 项通过，含拒绝替换冻结对象和不带理由重提。 |
| IP-07、08、11、14 | `pnpm exec vitest run packages/adapters/test/review-audit packages/contracts/test/approval-contracts.test.ts apps/web/test scripts/deployment/entrypoints.test.mjs` | 541 项通过。含真实数据库撤回、后继、决定及原等待读取。事件分派用记录型运行端口校验传参，不代表实机运行。 |
| IP-09、10、12 | 评估引擎三入口、评分追溯、Agent 补充、识别图按组重路由 | 使用真实准备、候选、权限与事务。三入口的运行启动窄桩只验证启动参数与重投；图运行和冻结评分另测。结构化回答 7 项、重路由 8 项、评分追溯 4 项定向通过。 |
| IP-12～14 | 规则冲突发布、知识治理、校准、清洗与单元过滤 | 定向通过。含旧冲突确认集合拒绝、精确集合发布，撤回后重提的校准决定归档和跨单元冲突拒绝。 |
| IP-15～17 | `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/api/test/sse.test.ts apps/web/test/api-client-openapi.test.ts packages/contracts/test/unit-parameter.test.ts` | 152 项通过。注入预检后可调用，其余五个入口不出现在运行中 OpenAPI，直接调用返回 404。桌面安全、打包和验收脚本另经 Vitest 核对。 |
| IP-19 | `pnpm lint`、`pnpm typecheck`、`pnpm build` | 均退出 0。Web 生产构建有大分块警告。 |
| IP-19 | `pnpm test --maxWorkers=4` | 196 个文件，4005 项通过，1 项超时，3 项按配置跳过（MinerU、网络模型、llama.cpp）。唯一失败是 `scripts/deployment/material-domain.test.mjs` 的工程采用 HTTP 历史读取用例在 30 秒超时，整仓命令退出 1。 |
| IP-19 | `pnpm exec vitest run scripts/deployment/material-domain.test.mjs` | 原超时及断言不变，10 项全部通过。没有把整仓命令记作一次全绿。 |
| IP-19 | OpenSpec 严格校验与同步核查 | 本 change、53 份主规格及 5 个活动 change 均通过。逐项核对 30 份 delta 共 218 项操作（新增 35、修改 163、移除 20），无缺失或不一致。旧复核分支名只用于解析历史登记和拒绝签发测试。 |

## 审查与问题处理

独立核查指出重提后的审批事件缺少原等待恢复证据，已在部署事件用例参数化覆盖首提与重提。复查另发现旧撤回件仍展示重提动作、审计引用版本固定、校准草案仍引首份提交、工程规则使用固定理由和 D-17 路由缺失，均已修正。读操作不按最新决定替代历史引用。

早期全量运行曾暴露处置决定夹具、评分冲突有效时刻及旧部署产物问题。已修正输入、保留领域错误并重建依赖。构建过程中新增接口曾导致 API 读取旧契约声明，重新编译 contracts 后 API 定向检查已通过。未以跳过测试或强制发射方式消除错误。另修正七份历史诊断脚本的浏览器全局声明与未使用赋值，未改验收记录。

处置建议未通过三项约束时，C27 只保存候选及拒绝证据。A8 将拒绝结果交给 A9 汇总为 `recommendation-validation-rejected`，避免生成永远不能批准的任务。历史 A8 等待引用保留读取。验收同时核对失败前后的正式建议数量，避免其他案例留下的记录影响断言。

系统定义写入显式保存 `owner_kind`，满足迁移 000068 对 `riskflow-system` 的约束。知识治理和处置建议的 PostgreSQL 集成回归共 50 项通过。系统定义测试对普通人拒绝、管理员提交和发布作了核验，系统身份和 C17 策略使用受控测试端口，发布行落在真实事务中。

## 未完成事项与下一步

04 提供真实工序、版本化绑定、预检与启动实现，并替换监测序列的临时单值筛选。05 负责助手交互，06 负责范围条和页面迁移，07 负责真实用户走查。本轮没有执行真实浏览器、Electron 端到端或甲方验收库历史数据分布统计。独立 demo 镜像按 IP-18 延期。

---

## 早期施工记录

## 任务 1.1（IP-01 契约层动作声明）

### 实施结果

- `packages/contracts/src/ports/index.ts`：删除 02 的 `MODULE_BRANCH_ACTION_V1` 与本地 `branchActions`；新增 54 条对外命令与查询的 `*_REQUIRED_ACTIONS` 常量、`INTERNAL_STEP_ACTION_V1`、`MODULE_BRANCH_V1_VALUES`（三段闭合清单）、`BRANCH_REQUIRED_ACTIONS_V1` 与 `requiredActionsForBranchV1`；84 处 `branchActions("…")` 调用点改为引用对应常量或内部步骤表。
- `packages/core/src/access/policy.ts`：`branchActions`／`branchesForActions` 改用契约层解析入口；`branchesForActions` 只反查可解析分支。
- 生产读点（41 个文件）、测试与部署脚本改用 `requiredActionsForBranchV1`。
- `apps/api/src/http.ts`：`route()` 按解析入口声明动作；提前删除 9 条已退场分支的路由条目（IP-15 删除子集的提前执行）。
- `apps/web/src/api/http.ts`、`apps/web/src/shared/actions.ts`：改用 `BRANCH_REQUIRED_ACTIONS_V1` 只读索引视图，已退场分支按未知分支收口。
- 新增 `packages/contracts/test/ports-actions.test.ts`（5 例）。

### 与施工图的差异

1. **内部步骤表键数为 20 而非 21**：`review-audit.verify-knowledge-revision-approval` 同时出现在 D-01 的「4 条无路由跨模块凭据」与 D-21 的已退场清单；按权威 delta（`domain/module-interfaces-events-workflows`：「`review-audit.verify-knowledge-revision-approval` 不再存在」）与 D-21 归入已退场段，故 `INTERNAL_STEP_ACTION_V1` 为 20 条键。
2. **解析入口返回非空元组**：`requiredActionsForBranchV1` 返回 `readonly [ActionV1, ...ActionV1[]]`，保持既有调用点 `…[0]` 的类型安全；每条可解析分支至少声明一个动作。
3. **已退场契约的过渡常量**：9 条尚未删除的已退场契约 Schema 保留模块内历史动作常量（不进入 `BRANCH_REQUIRED_ACTIONS_V1`，解析入口对其仍返回稳定失败），契约在 IP-04／IP-05 删除时一并删除。
4. **计划外文件**：`scripts/deployment/**`（6 个文件）引用已删除的导出，改为解析入口；`demo/v2/**` 归 IP-18（任务 10.2）。
5. **提前删除路由条目**：9 条已退场分支的路由条目在任务 1.1 内删除，否则 `route()` 会在模块加载期对已退场分支抛错。

### 中间态已知失败

- `packages/contracts/test` 5 例断言已退场分支动作的用例失败（归任务 3.1／4.1 删除对应契约时处理）。
- 生产中仍引用已退场标识的签发与读点按稳定失败收口，待 IP-04／IP-05／IP-06／IP-07／IP-13／IP-14 改接：`apps/api/src/app.ts`（规则事实修订系统路由、原件字节系统路由、SSE 订阅）、`packages/adapters/src/review-audit/**`、`packages/adapters/src/knowledge-governance/**`、`packages/adapters/src/project-rules/**`、`packages/adapters/src/engineering-data/**`、`packages/core/src/search-dock/service.ts`、`packages/core/src/risk-dashboard/service.ts`、`apps/web/src/api/operations.ts` 等。

### 验证

- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -b --pretty false` → 通过（0 错误）。
- `pnpm exec vitest run packages/contracts/test/ports-actions.test.ts` → 5 passed。
- `pnpm exec prettier --check`（全部改动文件）→ 通过。

## 任务 1.2（IP-02 单元参数）

### 实施结果

- `packages/contracts/src/common/index.ts`：新增 `versionedRef` 辅助、`SpatialScopeRefV1Schema`（规范声明自 ports 迁入）、`EngineeringProcessRefV1Schema`、`EvaluationUnitRefV1Schema` 及对应类型；`CommandEnvelopeSchema` 新增可选 `unit`。
- `packages/contracts/src/ports/index.ts`：原位再导出三个单元引用 Schema 与类型（单元形状只定义一次）；`querySchema` 内联信封新增可选 `unit`；新增 `UNIT_SCOPED_COMMAND_BRANCHES_V1`（14 条按单元落位的写命令分支）、`UnitScopedCommandBranchV1` 与 `isUnitScopedCommandBranchV1`。
- `apps/api/src/http.ts`：`httpEnvelopeBase` 新增可选 `unit`；`commandTransportSchemaFor` 增加 `requiresUnit` 参数，`route()` 按 `isUnitScopedCommandBranchV1(definition.branch)` 使按单元落位分支的传输信封 `unit` 必填；`assembleCommandRequest`／`assembleQueryRequest` 逐字段搬运。
- 测试：新增 `packages/contracts/test/unit-parameter.test.ts`（11 例）；`apps/api/test/http-shell.test.ts` 新增 `unit` 夹具、两例路由用例与一条目录级断言（14 条分支的路由条目 `requestSchema` 对缺 `unit` 的请求体必须报出 `path=["unit"]`）。

### 与施工图的差异

1. **强制位置由领域命令契约改为对外传输层**。IP-02 写「按单元落位的写命令在各自 `superRefine` 要求非空」。实施时确认内部签发点在单元来源接线前拿不到单元参数，领域契约强制会阻断既有内部流程；经用户裁决「选一个最干净的改法」后定为：对外 HTTP 边界强制 `unit`（缺失以 400 `CONTRACT_INVALID` 拒绝），领域命令契约的 `unit` 保持可选。「哪些命令按单元落位」仍只在契约层声明一次（`UNIT_SCOPED_COMMAND_BRANCHES_V1`），传输层不另立清单。单元来源接线完成后可再收紧领域契约。
2. **单元形状只声明一次**：`SpatialScopeRefV1Schema` 的规范声明迁至 `common`，`ports` 原位再导出，避免单元形状两处定义。
3. **未纳入本任务的 `unit` 要求**：`close-task`、`acknowledge` 与内部步骤命令不要求 `unit`；`submit-scoring`／`submit-recommendation`／`supplement`／审批命令的 `unit` 要求随任务 2.1／5.1 落地。

### 已知缺口

- 内部签发点仍无单元来源：`apps/worker/src/assessment/graph.ts`（`assessment-preparation`／`reassessment`／`historical-backfill`／`initial`／`accept-scoring`／`create-calibration-suggestion`）、`apps/worker/src/identification/graph/graph.ts`（`accept-groups`）、`packages/adapters/src/engineering-data/context-source/source-processing.ts`（`identification-preparation`／`complete-identification-preparation`）、`packages/adapters/src/engineering-data/monitoring/monitoring-workspace-service.ts`（`monitoring-snapshot`，来自系统路由）。delta 同时要求系统路由不带 `unit` 且服务端 MUST NOT 从 `requestedSpatialScopeRefs` 推导单元，故这些点不伪造单元；单元来源属 04（绑定）与任务 7.1（运行内化）。
- 前端（`apps/web`）尚未对这 14 条分支发送 `unit`，范围条接线归 IP-16（任务 9.1）与 change 04／06；在此之前这些分支的浏览器调用会以契约失败拒绝。
- `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 以 `{...valid, kind: "accept-scoring"}` 内部重签发，spread 继承 `unit`，未单独验证。

### 中间态失败变化

- `pnpm exec vitest run packages`：39 failed files／73 passed／3 skipped（任务 1.2 改动前为 41／71／3）。按用例标题比对新增 21 条用例级失败，全部落在 `packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts`（3 例，签发已退场 `engineering-data.context-read`／`read-result`）与 `packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts`（18 例，签发已退场 `knowledge-modeling.request-review`／`review-audit.decide-review`）。这两个文件在改动前因领域契约强制 `unit` 在 `beforeAll` 整体中止（各 1 条套件级失败），单元参数改为可选后套件得以运行，失败按用例粒度显现；根因同为任务 1.1 的已退场分支稳定失败（授权层以 `ACCESS_TERMINAL_FAILURE` 收口），分别归任务 4.1（IP-05）与任务 3.1（IP-04）。
- `unit is required` 相关失败归零；`retired branch` 相关失败 55 处，全部为任务 1.1 中间态。

### 验证

- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -b --pretty false` → 通过（0 错误，并重建各包 dist）。
- `pnpm exec vitest run packages/contracts/test/unit-parameter.test.ts packages/contracts/test/ports-actions.test.ts` → 16 passed。
- `pnpm exec vitest run apps/api/test/http-shell.test.ts` → 76 passed／10 failed；失败清单与改动前逐条相同，全部为已退场分支中间态，日志中无 `unit` 相关失败。
- `pnpm exec vitest run apps scripts` → 12 failed files／66 passed（改动前 15／63），无新增失败。
- `pnpm exec prettier --check`（全部改动文件）→ 通过。

## 任务 2.1（IP-03 审批契约与四个审批点的命令）

### 实施结果

- `packages/contracts/src/vocabulary/index.ts`：新增 `APPROVAL_POINT_V1_VALUES`（四个审批点）与 `APPROVAL_SUBMISSION_STATUS_V1_VALUES`（五态）及其 Schema 与类型。
- `packages/contracts/src/ports/index.ts`：
  - 新增 `ApprovalSubmissionIdentityRefV1Schema`、`ApprovalSubmissionRefV1Schema`（按审批点限定审批对象类型，对象版本随引用冻结）、`ApprovalSubmissionV1Schema`、`ApprovalDecisionRefV1Schema`、`ApprovalDecisionV1Schema`。
  - 新增审批命令载荷工厂（决定／撤回／重提）与确定性收口 `checkApprovalCommand`：提交必须属于本命令审批点、决定命令的审批对象必须与提交冻结对象及版本一致、退回与改判必须写理由。
  - 决定种类子集 `approvalDecisionSubset` 仍以 `ReviewDecisionV1Schema` 为唯一决定种类联合，按审批点与种类收窄，不另立第二份声明。
  - 14 条新分支进入 `MODULE_BRANCH_V1_VALUES` 与 `BRANCH_REQUIRED_ACTIONS_V1`，并导出 14 个 `*_REQUIRED_ACTIONS` 常量（不新增动作枚举值）。
  - 沿用命令重塑为审批决定载荷：`risk-assessment.accept-scoring`（批准）、`risk-assessment.revise-scoring`（改判）、`warning-response.adopt-recommendation`（批准）。
  - 新增命令：识别验收 `approve-acceptance`／`return-acceptance`／`withdraw-acceptance`／`resubmit-acceptance`；评分 `return-scoring`／`withdraw-scoring`／`resubmit-scoring`；处置 `return-recommendation`／`withdraw-recommendation`／`resubmit-recommendation`；校准 `approve-calibration`／`return-calibration`／`withdraw-calibration`／`resubmit-calibration`。
  - 前置改审批决定引用：`risk-identification.accept-groups.decisionRefs` 成员、两条校准写命令的 `reviewDecisionRef` → `approvalDecisionRef`。
  - 自带人工确认：`publish-approved-release`／`rollback-by-new-release` 去掉 `reviewDecisionRef` 并新增必填 `reason`。
- `packages/contracts/src/project-rules/index.ts`：`RuleFactRevisionCommandV1Schema` 去掉 `reviewTaskRef`（`reason` 保持必填）。
- 新增 `packages/contracts/test/approval-contracts.test.ts`（14 例）；同步更新 `unit-parameter.test.ts` 与 `module-interfaces-events-workflows.test.ts` 中受影响的夹具。

### 实施前升级与裁决

施工图只给出决定命令的「最小集」，未固定三个沿用命令的既有专有字段去留、审批点标识与改判载荷，属公共 Schema 语义决定，按 §7 升级条件停手提问；用户答复「选一个你认为最干净的方案」，据此定：

1. **沿用命令载荷＝重塑式**：三个沿用命令统一为审批决定载荷（审批提交引用 + 审批对象引用 + 决定种类 + 理由），移除与审批语义重复或已由新命令承接的字段（`accept-scoring` 的 `contextRef`／`agentTaskRef`／`reviewTaskRef`；`adopt-recommendation` 的 `responseRecommendationRef`／`decision: adopted|declined`／`reasonCode`，退回改由 `return-recommendation` 承接）；仅保留与审批模型正交且被既有 C41 接线要求的 `preActionMonitoringSnapshotRef`。
2. **审批点标识＝审批语义标识**：`identification-acceptance`／`scoring-acceptance`／`response-adoption`／`calibration-approval`，与既有 `reviewType` 区分。
3. **改判保留 `items`**：决定人提交逐指标修订内容，服务端校验后生成新评分对象版本并把决定绑定到该精确版本（规格要求「改判 MUST 携带被修订的精确评分对象版本」由服务端绑定满足）。
4. **处置采纳的批准种类**：按「决定种类沿用既有成员」取 `response-candidate` 下的 `submit-revised-candidate`；退回取 `return-upstream`／`reject`。

### 与施工图的差异

- `matchingReviewTarget` 前移到目标引用声明之后，供复核决定命令与审批命令共用（同一模块内单一声明）。
- 决定种类子集用 `z.lazy` 前向引用 `ReviewDecisionV1Schema`，避免为调整声明顺序而搬动既有决定种类块。
- `review-audit.verify-calibration-suggestion-approval` 查询仍用 `reviewDecisionRef`：改按审批决定属 IP-04（任务 3.1）。

### 中间态已知失败

- `tsc -b`：104 处类型错误，**全部**落在 `packages/core/src/**` 与 `packages/adapters/src/**`（契约先行的既定顺序），归任务 2.2／2.3／5.2／6.1；`packages/contracts` 自身 0 错误。
- `packages/contracts/test`：6 例失败——5 例为任务 1.1 的已退场分支中间态（c32／c33／ch9 分支动作映射、知识修订批准证明、`review-todo.read`），1 例为 C41 采纳决定用例（载荷重塑后语义变更，归 IP-07／IP-12）。

### 验证

- `pnpm exec vitest run packages/contracts/test/approval-contracts.test.ts` → 14 passed。
- `pnpm exec vitest run packages/contracts/test` → 194 passed／6 failed（见上）。
- `pnpm exec prettier --check`（全部改动文件）→ 通过。
- `pnpm exec tsc -b --pretty false` → `packages/contracts` 0 错误；contracts dist 已重建。

## 任务 2.2（IP-08 审批提交与决定的领域纯函数）

### 实施结果

- 新增 `packages/core/src/review-audit/approval.ts`：
  - 状态行 `ApprovalSubmissionStateV1Schema`（在契约事实 `ApprovalSubmissionV1` 上补工程边界、阻塞型审批点的等待运行与终态转换时间，并按五态校验字段一致性）与 `ApprovalDecisionStateV1Schema`（补工程边界、决定人授权上下文与记录时间）。
  - 常量与判定：`APPROVAL_POINT_REVIEW_TYPE_V1`（审批点 → 决定所属复核类型）、`BLOCKING_APPROVAL_POINTS_V1`／`isBlockingApprovalPointV1`、`APPROVAL_RETURN_DECISION_KINDS_V1`／`isReturnApprovalDecisionV1`。
  - 引用比较与键：`approvalSubmissionRefEquals`、`approvalStableTargetKey`。
  - 纯函数：`createApprovalSubmission`（提交即冻结对象版本）、`withdrawApprovalSubmission`（仅 `submitted` 可撤回）、`supersedeApprovalSubmission`（只有待决定提交转为 `superseded`，已决定提交原样返回）、`resubmitApprovalSubmission`（新提交行 + 旧待决定行 `superseded`，已决定／已撤回行保持不可变）、`decideApprovalSubmission`（按提交唯一；写入前校验工程、提交版本、冻结对象版本、审批点与决定种类、提交状态与退回理由；成功时返回决定行与转换后的提交行）。
  - 失败统一为 `ApprovalRejectionV1`：结果码取 `STALE_VERSION`／`ENTITY_NOT_FOUND`／`UNSUPPORTED_CONTRACT`（与 `ModuleErrorV1` 同源）加稳定 `reasonCode`；任一校验失败都不产生决定，提交事实保持不变。
- `packages/core/src/review-audit/index.ts`：新增一行 `export * from ./approval.js` 导出。
- 新增 `packages/core/test/review-audit/approval.test.ts`（12 例）。
- `packages/core/src/review-audit/service.ts` 未改动，复核任务历史解析函数保持只读。

### 与施工图的差异

1. **计划外文件 `index.ts`（一行导出）**：施工图只列 `approval.ts` 与 `service.ts`，但模块须经包导出 `@riskflow/core/review-audit` 才能被任务 2.3 的适配器引用。
2. **状态行在契约事实上扩展工程与等待运行**：契约事实 `ApprovalSubmissionV1` 按 IP-03 字段清单不含工程与等待运行；delta 要求提交记录所属工程、提交详情与追溯可关联等待/恢复运行、决定保存授权上下文与三类时间。扩展只落在 core 状态行，契约事实字段不变，任务 2.3 的迁移按该状态行建列。
3. **审批点与决定种类的对应在 core 声明一次**（`APPROVAL_POINT_REVIEW_TYPE_V1`）；命令契约按审批点收窄可取种类，决定种类联合仍只有 `ReviewDecisionV1Schema` 一份。
4. **理由必填在 core 按决定种类判定退回类**（`reject`／`return-upstream`／`return-for-revision`）。改判命令 `revise-scoring` 的 `reason` 必填由命令契约强制：状态机无法从决定种类区分「批准修订候选」与「改判」，故不在此重复判定。
5. **阻塞型审批点必须绑定等待运行**：识别验收与评分接受缺等待运行时以 `UNSUPPORTED_CONTRACT` 拒绝，处置采纳与校准批准不要求；重提命令载荷不带等待运行，缺省沿用既有提交的等待运行。
6. **重提的新提交行身份由调用方给出**，core 拒绝与既有提交同一身份的「重提」（`approval-resubmit-identity-reuse`），避免同一行自取代。

### 中间态已知失败

- `tsc -b` 仍为 104 处错误，与任务 2.1 后逐条相同（无新增、无消失），全部为契约先行的 core/adapters 中间态。
- `packages/core/test`：26 failed／886 passed。其中 5 个文件为任务 1.1 的已退场分支中间态（`access.test.ts`、`identification/candidate-finalization.test.ts`、`identification/human-review.test.ts` 收集期 `retired branch: review-audit.decide-review`、`risk-dashboard`、`search-dock`）；2 例为任务 2.1 契约重塑所致（`project-rules-runtime-facts.test.ts` 的 `reviewTaskRef` 未识别、`response-lifecycle.test.ts` 的采纳决定载荷），归任务 5.2／6.1。无与本任务相关的失败。

### 验证

- `pnpm exec vitest run packages/core/test/review-audit` → 2 files／21 passed。
- `pnpm exec vitest run packages/core/test` → 886 passed／26 failed（见上）。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -b --pretty false` → 104 错误，与基线逐条相同；`packages/core/src/review-audit/approval.ts` 0 错误。
- `pnpm exec eslint`（approval.ts、index.ts、approval.test.ts）→ 通过。
- `pnpm exec prettier --check`（同上三个文件）→ 通过。

## 任务 2.3（IP-11 审批表迁移、审批适配器与读侧三态）

### 实施结果

- 新增迁移 `packages/adapters/src/postgres/migrations/review-audit/reshape-command-and-read-surfaces/000077_approval_submissions_and_decisions.ts`：
  - 只追加表 `business.approval_submissions`、`business.approval_decisions` 与 `audit.approval_rejections`，列按 core 状态行 `ApprovalSubmissionStateV1Schema`／`ApprovalDecisionStateV1Schema` 建；含状态一致性、身份与 JSON 形状约束、终态不可改写触发器（函数对 `riskflow_app` 与 `public` 撤销 EXECUTE）、索引，以及 `riskflow_app` 的 SELECT／INSERT 与提交行限定列 UPDATE 授权。
  - 相关业务表新增 `approval_decision_ref` 列；按 D-23 对五处既有约束做「只放宽不收紧」替换，`knowledge_releases_json_ck` 只放宽、`knowledge_review_links` 不动；校准谱系预留表纳入本迁移。
  - `audit.review_activity_v1` 原列顺序不变，末尾追加 `approval_submission_ref`／`approval_decision_ref` 两列，并新增四分支：审批审计条目、提交兜底（无审计条目时）、被取代、决定拒绝。
  - `down()` 先 `REVOKE ALL` → `DROP VIEW` → `CREATE VIEW` → `GRANT SELECT`（`CREATE OR REPLACE VIEW` 不能删列）。
- 新增 `packages/adapters/src/review-audit/postgres-approval-adapter.ts`（`PostgresApprovalAdapter`、`createPostgresApprovalAdapter`）：实现 `ApprovalSubmissionWritePortV1` 与 `ApprovalDecisionWritePortV1` 的 `submit`／`resubmit`／`withdraw`／`decide` 与事务内创建 `createSubmissionInTransaction`；审计 targetRef、事件 aggregateRef 与回执 resultRef 一律用身份引用；`stable_target_key` 存 base64url；不调用 `access.verify`；拒绝审计只对 `decide` 的 `STALE_VERSION`／`ENTITY_NOT_FOUND` 追加；错误映射为 `IDEMPOTENCY_CONFLICT`／`TRANSIENT_FAILURE`／`TERMINAL_FAILURE`。`packages/adapters/src/review-audit/index.ts` 新增一行导出。
- 契约层：`packages/contracts/src/events/index.ts` 新增三条只引用型审批事件；`packages/contracts/src/ports/index.ts` 新增 `ApprovalSubmissionIdentityRefV1Schema`／`ApprovalDecisionRefV1Schema` 并纳入 `ContractReferenceV1Schema`；`packages/contracts/src/materials/index.ts` 的 `MaterialPublicationApprovalV1Schema` 新增 `command-confirmed`。
- core：`packages/core/src/review-audit/approval.ts` 的 `ApprovalSubmissionCreateInputV1` 新增必填 `commandId`；`schema.ts` 活动码与来源类型补审批条目、`service.ts` 补五条中文文案、`ui-read.ts` 改用共享来源类型枚举。
- 读侧三态：识别记录详情与标准化风险输入事实读的验收决定引用、校准读出的复核／审批引用、知识治理发布读的自带确认形状、复核活动读的审批引用定位与四条审批 action 去重。
- 新增 `packages/adapters/test/review-audit/postgres-approval-adapter.test.ts`（12 例）。

### 与施工图的差异

1. **读侧三处公共契约扩展**（经用户裁决一并实施，按计划外公共契约登记）：`RiskRecordReadSuccessV1Schema.acceptanceDecisionRef` 联合新增 `ApprovalDecisionRefV1Schema`；`calibration-read` 结果新增可选 `approvalSubmissionRef`／`approvalDecisionRef`；`MaterialPublicationApprovalV1Schema` 新增 `command-confirmed`。
2. **决定行不新增「输入输出引用」列**：提交引用与冻结对象引用即输入引用，决定引用即输出引用。
3. **新增只追加表 `audit.approval_rejections` 并扩展活动视图**（经用户裁决）。
4. **活动投影条目不新增审批引用字段**：`ReviewActivityEntryV1` 属未批准的第四处公共契约扩展；审批事实在本任务只以闭合活动码、来源类型、subject／target／waitingRun／command 参数呈现，审批决定引用在活动条目与 `trace` 中的暴露归任务 3.2（IP-14）。
5. **事务内创建输入新增必填 `commandId`**：被取代元数据必填，DB 约束要求。
6. **先确定性校验、再取代既有提交**：`#submitInTransaction` 与 `createSubmissionInTransaction` 都先调用 `createApprovalSubmission`，通过后才加锁、查待决定行、取代并插入；事务内创建失败时不在调用方事务内留下取代或插入。
7. **活动读面排除四条审批 action**（避免与视图重复），主题谓词支持按审批提交／决定引用定位。
8. **校准适配器读侧用 `safeParse` 容忍 null**：`SuggestionRow`／`DeviationRecordRow` 的复核列类型与谱系预留行类型未改，归任务 6.1（IP-07）。
9. **lint 清理**：删除本 change 引入但未使用的 `ApprovalPointV1Schema` 导入与孤儿常量 `ENGINEERING_DATA_SOURCE_ORIGINAL_READ_REQUIRED_ACTIONS`（其唯一历史消费方 `SourceOriginalQueryV1Schema` 自 HEAD 起使用内联字面量，本 change 未改该行）。
10. **本地验证需先刷新 core 产物**：`tsc -p packages/core/tsconfig.json --noEmitOnError false`（`tsconfig.base.json` 的 `noEmitOnError` 不改；`dist/` 已在 `.gitignore`）。否则 adapters 会编译到过期 core 产物并报出大量假错误。
11. **活动投影用例的读取时点**取 `2030-01-01T00:00:02Z`：适配器记录时点为 `00:00:01Z`，读取按 `recorded_at` 上界过滤，时点取 `requestedAt`（`00:00:00Z`）会把审批条目全部排除。

### 中间态已知失败

- `packages/adapters/test/review-audit`：35 passed／22 failed。21 例落在 `postgres-review-audit-adapter.test.ts`（5）与 `postgres-review-queue-read.test.ts`（16），全部为 `retired branch: review-audit.*` 及其连带的 `todo read failed`／任务详情失败，归任务 3.1／3.2；本任务的 `postgres-approval-adapter.test.ts` 12 例全通过。
- `tsc -b`：66 处（任务 2.2 后基线 104）。逐条归一比对后无本任务引入的新错误：唯一差异是 `postgres-calibration-adapter.ts` 既有 15 处 TS2339 与 2 处 TS2345 的报错文案随契约联合新增 `approvalDecisionRef` 漂移，该文件错误数由 20 降至 19；本任务改动的 11 个源文件 0 错误。剩余分布：评估引擎 19、校准适配器 19、知识治理适配器 10、core 人工决定反馈 8、其余 core／adapters／worker／web 11。

### 验证

- `pnpm exec vitest run packages/adapters/test/review-audit/postgres-approval-adapter.test.ts` → 12 passed。
- `pnpm exec vitest run packages/adapters/test/review-audit` → 35 passed／22 failed（见上）。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -b --pretty false` → 66 错误（见上）；`pnpm exec tsc -p packages/contracts/tsconfig.json --noEmit` → 0 错误。
- `pnpm exec eslint`（14 个改动文件）→ 通过。
- `pnpm exec prettier --check`（同上）→ 通过。
- `pnpm exec openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive` → valid。

## 任务 3.1（IP-04 复核退场与决定队列）

### 实施结果

- `packages/contracts/src/ports/index.ts`：
  - 删除复核请求与复核决定的命令契约（`ReviewRequestV1Schema`／`ReviewRequestV1`／`ReviewRequestPayloadV1Schema`／`reviewRequestBase`／`reviewTargetMatchesType`、`ReviewDecisionCommandV1Schema`／`ReviewDecisionCommandV1`／`ReviewDecisionCommandPayloadV1Schema`）及其成功与结果形状；`ReviewAuditPortV1` 只保留 `trace`。
  - 删除知识修订批准证明的查询、结果形状与端口方法（`verify-knowledge-revision-approval` 退场）。
  - 校准批准证明改按审批决定：查询的决定引用由 `reviewDecisionRef` 改为 `approvalDecisionRef`；三个已决结果成员由 `reviewTaskRef`／`reviewDecisionRef` 改为 `approvalSubmissionRef`／`approvalDecisionRef`。
  - 删除 `ReviewQueueReadQueryV1Schema`／`ReviewQueueReadResultV1Schema`／`ReviewQueueReadPortV1` 与 `ReviewQueuePageV1Schema`；`ReviewQueueItemV1Schema` 暂留（待办「复核」来源项仍引用，任务 4.1 改接决定队列时删除）。
  - 删除 `ReviewTodoReadQueryV1Schema`／`ReviewTodoReadSuccessV1Schema`／`ReviewTodoReadResultV1Schema`／`ReviewTodoReadPortV1`；待办来源族（条目、来源状态、来源窄读请求与结果、来源集合接口）暂留，任务 4.1 并入 `projection.dashboard-read`。
  - 删除 `RunSubscriptionRequestV1Schema`、`ProjectionPortV1.subscribe` 及订阅成功／结果形状。
  - 删除 `KnowledgeGovernanceCommandV1Schema` 的 `request-review` 成员与 `review-task` 成功结果。
  - 已退场分支的历史动作常量组只剩工程数据两条；分支标识闭合清单不动，已退场标识仍只读解析、解析动作时稳定失败。
- `packages/core/src/review-audit/ui-read.ts`：
  - 新增 `ApprovalSubmissionDetailV1Schema`（kind `submission-detail`，在契约事实 `ApprovalSubmissionV1` 上扩展工程、等待运行、终态时间、决定与动作可用性）、`DecisionQueueItemV1Schema`／`DecisionQueuePageV1Schema`（kind `decision-queue`，页大小上界 50）、`ApprovalSubmissionReadRefV1Schema`（完整引用或身份引用）。
  - 读查询、传输载荷与结果联合各增两个 kind；查询信封的动作改引用契约层 `REVIEW_AUDIT_READ_REQUIRED_ACTIONS`，不再内联动作字面量。
- 测试：`packages/contracts/test/module-interfaces-events-workflows.test.ts`（退场断言、校准证明改审批决定、知识治理结果对齐）、`c33-identification-review-read.test.ts`（删除复核队列读断言）、`ch9-search-dock.test.ts`（删除待办读断言）。

### 与施工图的差异

1. **决定队列与提交详情落在 core 的 C35 读面**：D-25 指定决定队列走 `review-audit.read`，该分支已由 `domainQueryRoutes(ReviewAuditReadQueryV1Schema…)` 单一端口承载；新增 kind 不需要新端口或新路由条目，契约形状仍由所属 review-audit 模块定义。
2. **知识修订复核请求命令一并删除**：§7 删除清单列了该端点契约，delta「复核请求与知识修订批准证明端口退场」要求复核请求不再对外，D-24 明确 knowledge-revision 不再有提交入口。
3. **计划外删除**：`ProjectionSubscriptionSuccessV1Schema`／`ProjectionSubscriptionResultV1Schema`（订阅端点退场后无消费方）、`ReviewQueuePageV1Schema`（队列读结果的内层形状）。
4. **动作字面量**：ui-read 四处 `["read-audit-and-trace"]` 改为引用契约层常量（D-18）。
5. **提交详情携带决定理由文本**：决定队列条目按 delta 不返回理由正文；详情读面保留决定自身的理由，它不是上游候选、规则或证据正文。
6. **决定队列条目补 `submittedBy`**：模块接口 delta 未列提交人，平台 delta 要求返回提交人。

### 中间态已知失败

- `packages/contracts/test`：190 passed／2 failed——`c32-read-surface.test.ts` 的 `engineering-data.context-read` 已退场断言（归任务 4.1）与 C41 采纳决定载荷用例（任务 2.1 遗留，归 IP-07／IP-12）。
- `packages/core` 类型检查 22 处错误，全部为引用已删除契约的中间态：`review-audit/service.ts`（3）、`identification/human-review/*`（3）、`identification/candidate-finalization/*`（4）归任务 6.1（IP-07）与 3.2（IP-14）；`search-dock/service.ts`（3）归任务 4.2（IP-13）；`human-decision-feedback/service.ts`（8）与 `project-rules/fact-review.ts`（1）为任务 2.1 遗留。`ui-read.ts` 0 错误。
- `packages/core/test/review-audit/review-audit.test.ts` 仍导入已删除的复核命令契约，随 `review-audit/service.ts` 一并处理。

### 验证

- `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts` → 43 passed／1 failed（C41 遗留）。
- `pnpm exec vitest run packages/contracts/test` → 190 passed／2 failed（见上）。
- `pnpm exec tsc -p packages/contracts/tsconfig.json --noEmit` → 0 错误；`pnpm exec tsc -p packages/core/tsconfig.json --noEmit` → 22 错误（见上）。
- `pnpm exec eslint`（5 个改动文件）→ 通过；`pnpm exec prettier --check`（同上）→ 通过。

## 任务 3.2（IP-14 复核写入口退场与决定队列读面）

### 实施结果

- `packages/adapters/src/review-audit/postgres-review-audit-adapter.ts`（1990 行 → 1457 行）：
  - 删除对外的复核请求与决定入口，以及事务内的确认写方法 `confirmProjectRuleRevisionInTransaction`、`confirmMaterialRevisionInTransaction`、`#requestInTransaction`、`#decideInTransaction`；知识修订批准证明 `verifyKnowledgeRevisionApproval` 随契约退场一并删除。
  - 删除随之失效的模块级符号：`jsonValue`、`randomId`、`targetAsContractReference`、`taskAsContractReference`、`taskRow`、`auditTrailRef`、`makeRequestEvent`、`makeDecisionEvent`、`ReviewFailure`／`reviewFailure` 与类型别名 `ReviewWriteRequestV1`／`ReviewWriteDecisionV1`。
  - 保留 `readProjectRuleApprovalInTransaction`、`#projectDecisionWithTask`、历史窄读（`readRuleConflictDecision`、`readIdentificationGroupDecision`、`readPendingIdentificationReview`、`readAssessmentScoringDecision`、`assertPendingRuleFactRevision`、`readRuleFactDecision`）、`trace`，以及改按 `approvalDecisionRef` 验证的 `verifyCalibrationSuggestionApproval`。
- `packages/adapters/src/review-audit/postgres-review-queue-read.ts`：删除队列读与待办读入口，只保留搜索来源与仪表盘复核来源；授权分支与错误阶段由已退场的 `review-audit.queue-read` 改为 `review-audit.read`（D-21 不得签发已退场分支）。
- `packages/core/src/review-audit/service.ts`（160 行 → 55 行）：删除写侧三函数 `createPendingReviewTask`、`supersedeReviewTask`、`validateReviewDecision` 与 `ReviewDecisionValidationV1`，以及随之失效的 `reviewTargetEntityKey`、`reviewTaskIdentityKey`；只保留只读解析（`reviewTargetEquals`、`reviewTaskRefEquals`）与活动展示。
- 测试：
  - `packages/adapters/test/review-audit/fixture.ts` 新增 `SeedReviewTaskInputV1` 与 `seedReviewTask`：历史复核任务与决定按登记行形状直接播种，SQL 由两个测试文件共用。
  - `postgres-review-audit-adapter.test.ts` 删除写侧用例与本地播种助手。
  - `postgres-review-queue-read.test.ts` 重写为搜索与仪表盘两个来源的 9 例。
  - `packages/core/test/review-audit/review-audit.test.ts` 删除写侧与已退场 `task-detail` 用例。

### 与施工图的差异

1. **core 写侧清理提前执行**：按用户裁决，`service.ts` 的写侧三函数与适配器事务内写方法在本任务内删除（原属任务 6.1 的 core 清理范围）。已知代价是 `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-adapter.ts` 对 `Pick<PostgresReviewAuditAdapter, "confirm…InTransaction">` 的引用失效，该文件归任务 6.1。
2. **队列读适配器的消费方改接仍在任务 4.2**：本任务只把保留的搜索与仪表盘来源改按 `review-audit.read` 复验；core 搜索／看板服务与看板适配器的来源分支改接决定队列读面按 IP-13 归任务 4.2。
3. **计划外文件**：`packages/adapters/test/review-audit/fixture.ts`（新增共享播种助手）与 `packages/core/src/review-audit/service.ts`（提前清理）不在 §7 文件清单内。
4. **构造函数选项保留、字段删除**：写路径退场后 `transactionUnit` 与 `materialAccess` 已无读取方，两个私有字段按 lint 删除；选项本身保留在 `PostgresReviewAuditAdapterOptions` 上，以免破坏测试夹具、worker 与部署组合根的既有调用方，随任务 6.1／11.1 的调用方迁移一并移除。
5. **五处测试期望按契约与夹具修正**（均为测试侧问题，非实现缺陷）：
   - 识别 `approve-revised-candidate` 的修订候选引用按契约用 `identification-candidate-set`；
   - 校准证明的拒权替身改抛 `AccessServiceError`（普通 `Error` 会被映射为 `TERMINAL_FAILURE`）；
   - 追溯查询显式传 `asOfRecordedAt`（缺省取真实库时钟，命中不了 2030 年的播种行）；
   - 授权上下文 `grantedActions` 去重（契约要求无重复）；
   - 决定队列三条提交各用不同 `issuedAt`（`submitted_at` 取自命令 `issuedAt`，与适配器时钟无关）。

### 中间态已知失败

- `packages/adapters` 类型检查 142 处错误，`src/review-audit/**` 为 0。其余分布：`knowledge-governance` 69（含本次删除 `confirm…InTransaction` 后新增的 5 处）、`calibration` 24、`risk-assessment/engine` 19、`project-rules/fact-review` 13、`identification-knowledge` 9、`workflow` 2、`response-lifecycle` 2、`recommendation` 2、`project-rules/runtime-facts` 2；全部归任务 6.1／4.2／5.2。
- `apps/api` 类型检查 1 处错误：`apps/api/src/app.ts:1634` 的 `projection.subscribe`（任务 8.1）。
- `packages/core` 类型检查 19 处错误，全部在 `identification/human-review/service.ts`、`project-rules/fact-review.ts`、`search-dock/service.ts`（任务 6.1／4.1）。
- 仍调用已删除入口的调用方：`apps/worker/src/identification/{human-review,candidate-finalization}/composition.ts`、`apps/worker/src/assessment/graph.ts`、`scripts/deployment/**`、`apps/web/test/browser/business-server.mjs`、`packages/adapters/test/workflow/postgres-search-dock.test.ts`（任务 6.1／9.1／10.2／4.2）。

### 验证

- `pnpm exec vitest run packages/adapters/test/review-audit` → 3 文件 34 passed。
- `pnpm exec vitest run packages/core/test/review-audit` → 2 文件 17 passed。
- `pnpm exec eslint`（7 个改动文件）→ 通过；`pnpm exec prettier --check`（同上）→ 通过。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p packages/adapters/tsconfig.json --noEmit` → 142 错误（基线 144，见上）；`… -p apps/api/tsconfig.json --noEmit` → 1 错误（基线 5，见上）。
- `pnpm exec openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive` → valid。
## 任务 4.1（IP-05 读面归并的契约层）
### 实施结果
- `packages/contracts/src/ports/index.ts`（8440 行）：
  - 退场分支常量组 `ENGINEERING_DATA_CONTEXT_READ_REQUIRED_ACTIONS` 与 `ENGINEERING_DATA_READ_RESULT_REQUIRED_ACTIONS` 删除；评估入口上下文读改用新增导出 `ASSESSMENT_ENTRY_CONTEXT_READ_REQUIRED_ACTIONS`。
  - 删除 `EngineeringContextReadSuccessV1Schema`、`EngineeringDataReadResultPayloadV1Schema`、`EngineeringDataReadResultSuccessV1Schema`（`EngineeringSpatialScopeNodeV1Schema` 保留，供工作区上下文投影复用）。
  - `ProjectionResultItemV1Schema` 的声明位置移到三类工程数据结果之后，联合成员加入既有三类成功 Schema，并新增导出 `PROJECTION_RESULT_QUERY_TYPE_V1_VALUES`（7 值：既有 4 类 + `source-segments`／`evidence-access`／`monitoring-snapshot`）；`ProjectionResultReadPageV1Schema` 的内联枚举改用同一常量。
  - 新增 `MonitoringSampleViewV1Schema` 与 `MonitoringSeriesObservationsPageV1Schema`（`series-observations`、条目 ≤ 50、`conflictingTimes`、`nextBefore`）。
  - `EngineeringDataCatalogQueryV1Schema` 删除 `context-read` 与 `read-result` 两个 kind，新增 `series-observations` kind（`{ monitoringSeriesRef, before? }`，动作取 `ENGINEERING_DATA_MONITORING_CATALOG_REQUIRED_ACTIONS`）；成功联合去掉两类已退场结果、加入 `MonitoringSeriesObservationsPageV1Schema`。
  - 删除 `SourceOriginalReadResultV1Schema` 与 `SourceOriginalReadPortV1.read`；保留 `SourceOriginalQueryV1Schema`／`SourceOriginalInfoV1Schema` 作字节通路 DTO。
  - 删除 `REVIEW_QUEUE_TASK_STATUS_V1_VALUES`／`ReviewQueueTaskStatusV1Schema` 与 `ReviewQueueItemV1Schema`；`ReviewTodoSubjectRefV1Schema` 首成员与 `ReviewTodoReviewItemV1Schema` 的 `subjectRef` 改为 `ApprovalSubmissionIdentityRefV1Schema`，`item` 改为 `ApprovalSubmissionV1Schema`。
  - 仪表盘读块（查询、成功、结果、端口）移到文件末尾；`RiskDashboardReadQueryV1Schema` 改为 `kind: "read" | "todo"` 的判别联合（todo 载荷 `source?`／`cursor?`／`retryCursor?`／`pageSize?`，`cursor` 与 `retryCursor` 互斥），新增 `RiskDashboardTodoReadSuccessV1Schema`（`todo-read`、`schemaVersion`、`asOf`、`sources`），`RiskDashboardReadResultV1` 成功值扩为两类。
  - `ApplicabilityMetadataDimensionSchema` 的导入改到 `../vocabulary/index.js`（原从 `../records/index.js` 导入的路径并不存在该导出）。
- `packages/contracts/src/engineering-workspace/index.ts`：`context` 成功投影新增两个必填字段 `spatialScopes: EngineeringSpatialScopeNodeV1[]`（≤ 256）与 `missingApplicabilityDimensions: ApplicabilityMetadataDimensionSchema[]`（≤ 8）。
- `packages/contracts/src/engineering-workspace/document-workspace.ts`：`metadata` 结果新增必填 `original: SourceOriginalInfoV1Schema`。
- `packages/contracts/src/engineering-workspace/monitoring-workspace.ts`：`sampleView` 改为 `MonitoringSampleViewV1Schema.extend({ sourceMetadata?, sourceProvenance? })`；删除自身的 `series-observations` 查询 kind 与结果变体。
- 契约测试：`c32-read-surface.test.ts`（分支映射改五条、查询形态改三种、缺动作用例改 `source-catalog`、「工程上下文读成功形状」改为「测点查看成功形状，且归并后的目录不再接受已退场结果」）、`ch9-search-dock.test.ts`（两处 `reviews` 待办项夹具改为审批提交事实）、`engineering-workspace.test.ts`（上下文投影补 `spatialScopes: []` 与三个维度值）。
### 与施工图的差异
1. **R6 与 D-11 的字面冲突**：D-11 写「删除整条系统路由 `monitoring-workspace.read`」，但监测 delta 要求「MUST NOT 保留第二套独立的监测序列读取端点」。按用户裁决，只把 `series-observations` 并入 `engineering-data.monitoring-catalog`，系统路由 `monitoring-workspace.read` 保留其余 5 个导入预览／作业／策略／样本 kind。观测条目 DTO 迁到 ports，监测工作区的 `samples` 用 `MonitoringSampleViewV1Schema.extend(...)`，避免把 `MonitoringSourceProvenanceV3Schema` 跨层移动（它依赖 `engineering-workspace/source-metadata.ts`，而后者 import ports，移动会成环）。
2. **R1 保留两个 Schema**：施工图 IP-05 写「删除 `SourceOriginalQueryV1Schema`／`SourceOriginalInfoV1Schema` 的独立读面」。实际只删除 `SourceOriginalReadResultV1Schema` 与端口 `read()`，两个 Schema 保留作字节通路 DTO，原件元数据并入资料正文读面 `metadata` kind 的 `original` 字段。
3. **计划外导出**：`ASSESSMENT_ENTRY_CONTEXT_READ_REQUIRED_ACTIONS`、`PROJECTION_RESULT_QUERY_TYPE_V1_VALUES`、`MonitoringSampleViewV1Schema`、`MonitoringSeriesObservationsPageV1Schema`、`RiskDashboardTodoReadSuccessV1Schema` 不在 §7 清单内，均为归并所需。
4. **仪表盘读块整体移位**：待办来源族定义在原仪表盘读块之后，为让 `todo` 查询引用 `ReviewTodoSourceV1Schema`，读块移到文件末尾；导出名与形状不变。
5. **`context` 投影只加两个字段**：未新增 `contextStatus`／`currentProjectRevisionRef`，因为 `project` 修订已含等价事实，避免重复事实源。
6. **计划外文件**：`packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts` 仍签发已退场分支 `engineering-data.context-read` 与 `engineering-data.source-original-read`（D-21 禁止），`apps/api/src/app.ts:1335` 亦然；两者不在 IP-13 的文件清单内，按契约退场的直接后果在任务 4.2 一并改接并在此登记。
### 中间态已知失败
- `packages/core` 类型检查 34 处错误（基线 22）。本次新增 15 处全部在 `packages/core/src/risk-dashboard/service.ts`（13，仪表盘查询改为判别联合后未按 `kind` 收窄）与 `packages/core/src/search-dock/service.ts`（2，待办主体改为审批提交引用），归任务 4.2；同时修掉 3 处 `review-audit/service.ts` 的基线错误。
- `packages/adapters` 类型检查 190 处错误（基线 142）。本次新增 48 处：`engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts` 40、`engineering-data/monitoring/monitoring-workspace-service.ts` 6、`engineering-data/workspace/postgres-engineering-workspace-adapter.ts` 1（均归任务 4.2），以及计划外文件 `workflow/postgres-report-export.ts:86` 1 处（`ProjectionResultItemV1` 联合扩宽后 `sectionOfItem` 未按策略章节窄化）。另有 3 处 TS2305 取代了基线中同文件的 TS2724（`calibration`／`knowledge-governance`／`recommendation` 引用 3.1 已退场的 `ReviewRequestV1Schema` 等），净变化为 0，归任务 6.1。
- `apps/api` 类型检查 1 处错误（`apps/api/src/app.ts:1634` 的 `projection.subscribe`），与基线一致，归任务 8.1。
- 契约测试唯一失败用例是既有的 C41 采纳决定载荷用例（归 IP-07／IP-12），本次未新增失败。
### 验证
- `pnpm exec tsc -p packages/contracts/tsconfig.json --noEmit` → 0 错误；`pnpm exec tsc -p packages/contracts/tsconfig.json`（重建契约产物）→ 成功。
- `pnpm exec vitest run packages/contracts/test` → 191 passed／1 failed（失败为既有 C41 用例，基线 190 passed／2 failed，本次修掉了 `engineering-data.context-read` 已退场断言）。
- `pnpm exec prettier --check` 与 `pnpm exec eslint`（7 个改动文件）→ 通过。
- `pnpm exec openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive` → valid。

## 任务 4.2（IP-13 适配器分派与读实现）

### 实施结果

- 工程数据目录适配器与结果读取：删除 `context-read`／`read-result` 的分支分派；`series-observations` 经监测目录分支返回跨批次实际观测；工程数据三类结果统一由 `projection.result-read` 承载（新增 `packages/adapters/src/engineering-data/catalog/engineering-result-read.ts`）。
- 上下文来源登记：已退场分支改接（`engineering-data.context-read` → `engineering-data.source-catalog`；原件字节通路的复验改 `engineering-data.source-segments`，与调用方签发分支一致）。
- 工程工作区适配器：`context` kind 产出空间区段树与缺失适用性维度；区段树按空间身份去重并解析当前修订，不重复登记历史修订。
- 监测：新增 `packages/adapters/src/engineering-data/monitoring/series-observations-reader.ts`；监测工作区服务去掉原系统路由的 kind。
- core 搜索与看板：来源分支改接决定队列读面 `review-audit.read`；待办四来源聚合迁入 `packages/core/src/risk-dashboard/todo.ts`，由看板读面 `todo` 查询分派；新增 `packages/core/src/risk-dashboard/timestamp.ts`。
- 复核审计读：新增 `readTodo`（`packages/adapters/src/review-audit/postgres-review-audit-read.ts`），只列 `submitted` 提交、稳定排序、keyset 续页、逐来源复验 `review-audit.read`。
- 测试迁移：目录适配器、上下文来源、工程工作区、搜索停靠、风险看板、审批适配器（新增 `readTodo` 用例）。历史复核任务改由 `seedReviewTask` 直接播种登记行。

### 与施工图的差异

1. **空间区段树的实现修正**：原实现按 `listSpatialRevisions` 逐行产出节点，同一区段的历史修订会重复登记；改为按稳定空间身份去重并经 `readCurrentSpatialRevision` 解析当前修订，只保留 `active`。
2. **计划外文件**：`packages/adapters/src/review-audit/postgres-review-audit-read.ts`（`readTodo`）、`packages/adapters/src/engineering-data/catalog/engineering-result-read.ts`、`packages/adapters/src/engineering-data/monitoring/series-observations-reader.ts`、`packages/core/src/risk-dashboard/{todo,timestamp}.ts`。
3. **提前执行任务 6.1 的最小分支改接**（用户 2026-12-13 裁决）：`packages/core/src/identification/human-review/service.ts` 不再在模块加载期签发已退场的 `review-audit.decide-review`，改按存活分支 `risk-identification.approve-acceptance` 声明动作。该模块的写路径（已退场端口方法与已删除契约符号）仍待任务 6.1 迁移。
4. **提前执行任务 5.2 的知识发布最小改接**（用户 2026-12-13 裁决）：
   - `#publish` 的非批量路径不再要求独立批准证明（design D-06：发布命令自带人工确认，契约已要求必填 `reason`），工程集中确认的批量路径保持原语义；
   - `releaseFromRow` 对两列批准引用皆空且无发布来源的行给出 `command-confirmed` 来源（确认人即发布命令执行者）；
   - 资料发布不再调用任务 3.2 已删除的 `confirmMaterialRevisionInTransaction`，`materialReview` 选项与三处接线（工程规则夹具、资料存储测试、部署组合根 `materials.mjs`）一并删除；
   - 评分规则夹具与处置夹具改为直接发布并带理由，不再使用已退场的 `request-review` 命令与 `decideReview`。

### 中间态已知失败

- **清洗存储 10 例为 HEAD 基线既有失败**：`packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts` 的 10 例在本 change 动手前即失败（`/tmp/head-packages-full.log` 2026-12-12 在 HEAD 工作树的全量运行与 `/tmp/dcs.log` 2026-12-11 的单文件运行记录了同样的 10 例）。本任务的验证按「相对基线无新增失败」判读。
- 回滚路径 `#rollback` 仍按已退场的批准证明与已删除的 `verifyKnowledgeRevisionApproval`，归任务 5.2；工程集中确认批量路径仍调用已删除的 `confirmProjectRuleRevisionInTransaction`，归任务 6.1。
- 类型检查：`packages/adapters` 133 处（基线 135，净减 2，无新增；另有 3 处 TS2305 取代同文件 TS2724 的既有替换）；`apps/api` 1 处（`apps/api/src/app.ts:1634` 的 `projection.subscribe`，归任务 8.1）。

### 验证

- `pnpm exec vitest run packages/adapters/test/engineering-data packages/adapters/test/workflow` → 19 passed／1 failed 文件，377 passed／10 failed（失败全部为上述清洗存储基线失败）。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p packages/adapters/tsconfig.json --noEmit` → 133 错误（基线 135）；`… -p apps/api/tsconfig.json --noEmit` → 1 错误（基线 1）。
- `pnpm exec prettier --check` 与 `pnpm exec eslint`（本任务改动文件）→ 通过。
- `pnpm exec openspec validate 03-reshape-command-and-read-surfaces --strict --no-interactive` → valid。

## 任务 5.1（IP-06 契约层）

### 实施结果

- 动作与分支登记（`packages/contracts/src/ports/index.ts`）：新增四个动作常量 `RISK_ASSESSMENT_SUBMIT_SCORING_REQUIRED_ACTIONS`（`perform-scoring`）、`WARNING_RESPONSE_SUBMIT_RECOMMENDATION_REQUIRED_ACTIONS`（`propose-response-recommendation`）、`RISK_IDENTIFICATION_SUPPLEMENT_REQUIRED_ACTIONS`（`supplement-site-facts-and-corrections`）、`SYSTEM_KNOWLEDGE_GOVERNANCE_REQUIRED_ACTIONS`（`govern-system-knowledge`）；`MODULE_BRANCH_V1_VALUES`／`BRANCH_REQUIRED_ACTIONS_V1`／`UNIT_SCOPED_COMMAND_BRANCHES_V1` 登记 `risk-identification.supplement`、`risk-assessment.submit-scoring`、`warning-response.submit-recommendation` 三条对外分支，单元落位清单由 14 条增至 17 条。
- 知识治理：抽出并导出 `SubmitRevisionPayloadV1Schema`、`PublishApprovedReleasePayloadV1Schema`、`DeactivateReleasePayloadV1Schema`、`RollbackByNewReleasePayloadV1Schema`；新增 `SystemKnowledgeGovernanceCommandV1Schema`（`scope: "system"` + `action` 四 kind）与 `SystemKnowledgeGovernanceCommandResultV1Schema`（按 kind 核对成功结果）；`KNOWLEDGE_GOVERNANCE_SUCCESS_KIND_BY_COMMAND` 的 satisfies 扩到系统命令 kind。
- 三条评估命令：`AssessmentPreparationCommandV1Schema` 的 `initial`／`reassessment`／`historical-backfill` 统一新增必填 `changedInputRefs`（1..64）与必填 `reason`（新枚举 `ASSESSMENT_REASON_V1_VALUES`：monitoring-snapshot／applicability-metadata／applicable-rule-set／weight-or-strategy／risk-matrix）；新增 `ASSESSMENT_CHANGED_INPUT_MAX_V1 = 64`，`WORKFLOW_REASSESSMENT_INPUT_MAX_V1` 改为引用它；载荷不含 `graphVersion`／`retryPolicyRef`（服务端解析）；`AssessmentPreparationSuccessV1Schema` 新增必填 `workflowRunRef`。
- 评分与处置提交：`AssessmentScoringCommandV1Schema` 新增 `submit-scoring`（`scoringCandidateRef` + 可选 `revisedScoringRef`），`AssessmentScoringSuccessV1Schema` 新增 `submitted`；`RecommendationCommandV1Schema` 新增 `submit-recommendation`（`recommendationCandidateRef` + 必填 `reason`），`RecommendationSuccessV1Schema` 新增 `submitted`。
- 识别补充命令族：`IdentificationCandidateRevisionFieldsV1Schema`、`IdentificationCandidateRevisionV1Schema`、`IdentificationSupplementPayloadV1Schema`（`answer-question`／`attach-record`／`not-clear`／`result-correction`）、`IdentificationSupplementCommandV1Schema`、`IdentificationSupplementSuccessV1Schema`、`IdentificationSupplementResultV1Schema`。
- 工作流治理（`packages/contracts/src/workflows/governance.ts`）：`WorkflowReleaseV1Schema.action` 增 `deactivate`／`rollback` 并新增可选 `reasonCode`／`basedOnReleaseRef`；`WorkflowManagementCommandV1Schema` 新增 `deactivate`（`reasonCode` 必填）与 `rollback`（`historicalReleaseRef` + `reasonCode`）；`WorkflowManagementCommandResultV1Schema` 新增 `deactivated`／`rolled-back`，并加 superRefine 强制结果种类与 `release.action` 一致。
- 规则事实复核读面退场（`packages/contracts/src/project-rules/index.ts`）：`RuleFactReviewTargetV1Schema` 只保留 `task` 变体，`RuleFactReviewResultV1Schema` 去掉 `reviewTaskRef`。
- 材料写命令按对象层级归位：`packages/contracts/src/materials/index.ts` 新增 `ProjectMaterialMaintenanceCommandV1Schema`（`revise-placement`／`record-parse-correction`）；`SourceImportCommandPayloadV1Schema` 删除两个材料 kind，`SourceImportResultV1Schema` 删除 `material-revision` 成员。
- 契约测试：`unit-parameter.test.ts`（三条评估夹具补字段、新增三条分支条目）、`module-interfaces-events-workflows.test.ts`（评估夹具与 `workflowRunRef`、C41 采纳决定夹具改审批决定载荷）、`approval-contracts.test.ts`（新增「提交侧命令、系统级知识治理与工作流停用回滚」用例）、`material-domain.test.ts`（材料归位用例）。

### 与施工图的差异

1. **系统级知识治理另立命令**：施工图只写「kind 四判别、scope=system」，未指定命令形状。实际新增 `SystemKnowledgeGovernanceCommandV1Schema`（`scope: "system"` + `action` 四 kind，复用工程命令的载荷形状），而不是在工程命令上用可选 scope 表达——同一入口不产生系统与工程两类对象。
2. **提交类成功结果只返回提交引用**：`submit-scoring`／`submit-recommendation` 的成功结果只返回 `approvalSubmissionRef`（提交引用已含冻结对象版本），不重复声明对象版本。
3. **`submit-recommendation` 载荷最小**：只带候选精确版本与必填理由，单元由命令信封的 `unit` 承载。
4. **三条评估命令的 `reason` 与 `changedInputRefs` 在三条都必填**：按 delta 字面执行，不只给重评。
5. **`reviewTaskRef` 改可选而非删除**：`RuleRuntimeFactRevisionV1Schema.reviewTaskRef` 改为可选，使历史修订行仍可解析。
6. **MAT-R11 归位的权限边界变化（待用户确认）**：材料写命令按对象层级归位后，工程资料的材料维护（`revise-placement`／`record-parse-correction`）在契约层归 `register-source-and-monitoring`，不再与公共库的 `manage-system` 同入口。delta 的「归位 MUST NOT 改变既有权限边界」按「同一入口不产生两类对象」理解；若甲方口径要求工程资料材料维护仍需 `manage-system`，需在任务 5.2 的授权装配处按动作常量另行声明。
7. **施工图 §2 末三行的 IP 编号偏移**：§2 「复用与接缝」表的 IP-12／IP-13／IP-14 行内容对应 §3 的 IP-16（前端调用点）／IP-17（桌面与验收入口）／IP-18（镜像）。实施一律以 §3 与 `tasks.md` 的编号为准（任务 5.2 = IP-12 命令处理器）。

### 中间态已知失败

- `packages/core` 类型检查 19 处（基线 16）：新增 3 处全部在 `packages/core/src/project-rules/fact-review.ts`（`:145`、`:146`、`:197`，规则事实复核读面退场），归任务 6.1。
- `packages/adapters` 类型检查 141 处（基线 133）：新增 8 处——`engineering-data/context-source/source-import-service.ts` 4 处（材料 kind 与 `material-revision` 结果退场，归任务 5.2／9.1）、`postgres/workflow-governance.ts` 1 处（工作流命令扩宽，归任务 5.2）、`project-rules/fact-review.ts` 3 处（归任务 6.1）。
- `apps/api` 类型检查 1 处（`apps/api/src/app.ts:1634` 的 `projection.subscribe`），与基线一致，归任务 8.1。
- 契约测试 198 passed／0 failed：任务 4.1 登记的既有 C41 采纳决定用例已随审批决定载荷改夹具后通过。

### 验证

- `pnpm exec tsc -p packages/contracts/tsconfig.json --noEmit` → 0 错误；`pnpm exec tsc -p packages/contracts/tsconfig.json`（重建契约产物）→ 成功。
- `pnpm exec vitest run packages/contracts/test --reporter=dot` → 11 文件／198 用例全部通过。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p packages/core/tsconfig.json --noEmit` → 19 错误（基线 16）；`… -p packages/adapters/tsconfig.json --noEmit` → 141 错误（基线 133）；`… -p apps/api/tsconfig.json --noEmit` → 1 错误（基线 1）。
- `pnpm exec prettier --check` 与 `pnpm exec eslint`（9 个改动文件）→ 通过。

## 任务 5.2（IP-12 命令处理器，进行中）

本节记录任务 5.2 已实施的部分、用户裁决与计划外登记；未完成部分见「剩余」。

### 实施结果

1. **工作流包停用与回滚**（`packages/adapters/src/postgres/workflow-governance.ts`）：`execute` 先按命令解析配置（`restore-default` 取默认配置、`publish` 解析命令配置、`deactivate` 沿用被停用发布的配置、`rollback` 沿用历史发布的配置，取不到即 `package-unavailable`）；原 `publish` 改名 `appendRelease`，发布行新增 `reasonCode`（停用／回滚）与 `basedOnReleaseRef`（回滚），成功结果按命令种类返回 `published`／`deactivated`／`rolled-back`；`freeze` 按每包最新决定组装绑定，最新决定为 `deactivate` 的包不进入新运行绑定（已冻结运行仍按原引用解析，`exact`／`read` 仍如实返回停用行）。
2. **工程资料材料维护（MAT-R11）**：`packages/core/src/access/authorization.ts` 的 `MATERIAL_ACTION_V1_VALUES` 增加 `register-source-and-monitoring`；`postgres-material-store.ts` 的 `executeCatalogMutation` 改为按归属范围期望动作（工程范围期望 `register-source-and-monitoring` 且只受理 `revise-placement`／`record-parse-correction`，系统范围仍为 `manage-system`）；`source-import-service.ts` 删除 `materialCatalog` 选项与两个已退场 kind 的委派分支；`scripts/deployment/start.mjs` 去掉对应装配；新增 `packages/adapters/src/materials/project-material-maintenance.ts`（`ProjectMaterialMaintenancePortV1`）并在 `materials/index.ts` 导出。
3. **知识治理回滚与复核请求退场**（`postgres-knowledge-governance-adapter.ts`）：`#rollback` 改为发布命令自带人工确认（design D-06），删除 `#reviewAuthorization` 调用、批准证明校验与复核链接读写，保留人工 invocation 校验、历史发布与修订查找与发布时间线校验；删除 `govern` 的 `case "request-review"`、`#requestReview`、`#reviewAuthorization`、两个已退场导出类型、`reviewContextMatches` 与 `reviewAudit`／`reviewAuthorizationProvider` 选项，并清理随之失效的导入、`commitWithoutEvents` 与两个不再被调用的私有断言方法。
4. **系统级知识治理入口 `governSystem`**：
   - 访问适配器新增 `authorizeSystemKnowledgeGovernance`（`packages/adapters/src/auth/postgres-local-identity-access.ts`），与 `authorizeWorkflowAdministration` 共用同一实现与同一系统管理授权上下文（按 `invocationId` 复用），只认当前系统管理员会话；两者由同一个 `authorizeSystemAdministration(stage)` 工厂产出。
   - 知识治理适配器新增可选依赖 `systemAdministration` 与公开方法 `governSystem({ sessionToken, command })`：判权走系统管理接缝，命令落在系统命名空间（`riskflow-system`），与工程范围的定义、修订与发布集合隔离；系统范围只接受公共识别知识、评估配置与 `structured-scoring-rule`，其它定义类型以 `BUSINESS_BLOCKED`（`system-scope-definition-type-not-allowed`）拒绝。
   - 四个私有处理器新增「入口已判定的授权上下文」参数：工程范围仍由 C06 复验当前权限，系统范围不再经工程判权——该路径在 `evaluateCurrentAccess` 明确拒绝系统命名空间。
5. **评估单元落位基础设施**：
   - 新增迁移 `packages/adapters/src/postgres/migrations/platform/reshape-command-and-read-surfaces/000078_evaluation_unit_placements.ts`（计划外，见下）：单表 `business.evaluation_unit_placements` 按「提交结果引用的种类 + 实体 + 版本」登记单元，只追加，`riskflow_app` 只有 `SELECT`／`INSERT`。
   - 新增 `packages/adapters/src/evaluation-units/unit-placement.ts`：`registerUnitPlacement`（首次登记、已登记且一致时幂等、不一致抛 `EvaluationUnitPlacementConflictError` 且不改写已登记事实）、`registerCommandUnitPlacement`、读面过滤谓词 `placedOutsideUnitPredicate`（排除登记在其它单元上的事实，未登记的事实与登记在本单元的事实保留，按精确实体与版本匹配）。
   - `packages/adapters/src/postgres/transaction-unit.ts` 在命令提交的同一事务内登记落位，冲突错误不折算成持久化故障；`packages/adapters/src/postgres/types.ts` 登记新表。
6. **审批命令成功结果契约**（`packages/contracts/src/ports/index.ts`）：新增 `ApprovalDecidedSuccessV1Schema`／`ApprovalWithdrawnSuccessV1Schema`／`ApprovalResubmittedSuccessV1Schema`，接入识别终审、评分、处置记录与校准治理四个成功联合；`adoption` 成功成员新增可选 `approvalDecisionRef`；新增 `CalibrationApprovalCommandResultV1Schema` 与端口方法 `CalibrationGovernancePortV1.decideApproval`。
7. **审批命令共享处理器**（`packages/adapters/src/review-audit/approval-commands.ts`）：按命令种类解析审批点与操作（决定／撤回／重提）与提交侧命令，命令入口按动作复验当前授权（`verifyApprovalCommandV1`），再委派审批写端口；结果统一映射为 `decided`／`withdrawn`／`resubmitted` 或结构化失败，不泄露提交是否存在。
8. **评估引擎评分审批**（`postgres-risk-assessment-engine.ts`）：`scoring` 按命令种类分派——`submit-scoring` 冻结候选精确版本并登记提交；`accept-scoring`／`revise-scoring`／`return-scoring`／`withdraw-scoring`／`resubmit-scoring` 走审批写端口；接受与改判成立后生成冻结评分并记录审批提交与决定引用；正式评估前的冻结评分复验改为按工件重算比对（`#verifyAcceptedScoring`）。新增审批写端口注入位 `approval`。
9. **三条评估命令内启动运行**：引擎新增 `runStart` 注入位与 `#startAssessmentRun`——入口模式由命令种类确定（`initial`→`assess`、`reassessment`→`reassess`、`historical-backfill`→`historical-backfill`），`graphVersion`／`retryPolicyRef` 由 `entryRunPolicy` 解析，成功结果返回 `workflowRunRef`；core 新增与既有映射互逆的 `workflowReassessmentReasonForAssessmentV1`。
10. **校准、处置与识别审批命令**：校准适配器新增 `decideApproval`（批准、退回、撤回、重提）；建议适配器新增 `submitRecommendation`（候选须在当前授权空间内）；处置生命周期适配器新增 `decideApproval`（退回、撤回、重提）；识别终审新增端口包装 `createApprovalFinalizationPortV1`（审批命令走审批写端口，其余终审命令原样委派领域服务）。

### 用户裁决与计划外登记

- **单元落位三项（用户 2026-12-13 裁决，交主代理定最干净方案）**：单表按事实引用登记单元，不改公共契约；历史事实首次落位——接受并登记命令单元，不回填历史数据，后续命令必须与已登记单元一致；delta 点名的业务读面统一按登记过滤、缺省视为全部。
- **系统级知识治理的判权接缝（用户 2026-12-13 裁决，交主代理定最干净方案）**：复用既有系统管理接缝完整实现系统范围，不新增契约层分支标识，不改动作判权模型。
- **计划外迁移**：`000078_evaluation_unit_placements.ts` 不在施工图的迁移清单内（施工图只授权 `000077` 审批迁移），按用户裁决新增。
- **计划外 core 文件**：`packages/core/src/access/authorization.ts` 增加 `register-source-and-monitoring` 到 `MATERIAL_ACTION_V1_VALUES`（MAT-R11 归位所需）。
- **计划外适配器接口**：`PostgresLocalIdentityAccess` 新增 `authorizeSystemKnowledgeGovernance`（适配器内部接口，不进 `@riskflow/contracts`）。
- **计划外公共契约**：施工图与 delta 只规定审批命令形态与状态机，未规定成功结果形状。按「决定返回决定引用、撤回只改变提交状态、重提返回新提交与被取代提交」补齐四个成功联合与校准端口方法；`adoption` 增加可选 `approvalDecisionRef`。
- **计划外 core schema**：`AcceptedAssessmentScoringSetV1Schema` 增加可选 `approvalSubmissionRef`／`approvalDecisionRef`（历史工件两列为空，新工件由接受与改判写入）。
- **计划外 core 函数**：`packages/core/src/workflow/service.ts` 新增 `workflowReassessmentReasonForAssessmentV1`（与既有 `assessmentReasonForWorkflowReassessmentV1` 互逆）。
- **计划外注入位**：评估引擎新增 `approval`／`runStart`，校准、建议与处置适配器新增 `approval`，识别终审新增端口包装模块——均为可选依赖，未注入时审批命令按契约不支持收口。

### 剩余

- 读面按登记过滤的接入：已于本轮续做完成（识别、评估、预警与处置、监测目录、看板、投影取结果），详见文末「任务 5.2 续做补记」。
- 识别补充命令（`risk-identification.supplement` 四类）处理器。
- `adopt-recommendation` 的审批决定登记：C41 人工决定与反馈服务（core）仍按旧载荷处理，需随任务 6.1 接入审批写端口。
- 组合根注入（引擎 `approval`／`runStart`、校准／建议／处置 `approval`、识别端口包装、系统级知识治理）与路由登记归任务 8.1。
- worker A3 仍以旧 `accept-scoring` 载荷调用引擎，随任务 6.1 改为创建审批提交并消费决定。
- 系统级知识治理的组合根注入与系统路由登记（归任务 8.1）。
- 连带待修：组合根仍向知识治理适配器传 `reviewAudit`（`scripts/deployment/composition/materials.mjs`、`scripts/deployment/start.mjs`），测试夹具 `packages/adapters/test/knowledge-governance/fixture.ts` 仍引用已删除的两个类型并提供 `reviewAuthorizationProvider()`——两者不在适配器类型检查范围内，需在跑适配器测试前修正。

### 验证

- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p packages/adapters/tsconfig.json --noEmit`：81 错误，较任务 5.1 的 141 处减少 60 处（知识治理 55、资料导入服务 4、工作流治理 1），无新增。
- `pnpm exec eslint`（本轮改动的适配器文件）→ 通过；`pnpm exec prettier --check`（本轮改动的 9 个文件）→ 通过。

## 任务 5.2 续做补记（2026-12-13：单元落位接线与读面过滤）

### 实施结果

1. **单元落位写侧接线缺陷修复**：原实现读 `command.payload.unit`，而契约把 `unit` 放在信封顶层、`AtomicCommandV1` 没有该字段，落位登记实际永不触发。修复：`packages/core/src/persistence/schema.ts` 的 `AtomicCommandV1Schema` 新增可选 `unit`（幂等摘要仍只覆盖 `payload`，不改幂等键语义）；`registerCommandUnitPlacement` 改读 `command.unit`；评估引擎、建议、人工决定反馈、校准、识别终审 `accept-groups`、审批适配器与 `approval-commands.ts` 的原子命令构造点透传 `unit`。`ApprovalCommandEnvelopeV1.unit` 与 core `ApprovalCommandIdentityV1.unit` 改为 `T | undefined`（`exactOptionalPropertyTypes`）。
2. **过滤谓词改为「单元缺省即恒真」**：`placedOutsideUnitPredicate` 的 `unit` 改为 `EvaluationUnitRefV1 | undefined`，缺省返回 `true`；各读面无条件挂一条谓词，「缺省视为全部」只声明一次。
3. **业务读面按单元过滤已接通**：
   - 识别读面（`postgres-risk-identification-read.ts`）：`#latestRunStateRow`（谓词作用在已选出的最新版本上，不回落更早版本）、`#runStateRowOfVersion`、`#runList`、`#runRead`、`#recordCatalog`、`#recordRead`；事实种类为 `workflow-run` 与 `standardized-risk-record`。
   - 评估读面（`postgres-risk-assessment-engine.ts`）：`#authorizedRecordBase` 新增 `unit` 形参并挂 `risk-assessment-record` 谓词，两处转调识别记录目录补 `unit`。
   - 预警与处置读面（`postgres-warning-lifecycle-adapter.ts`）：`#readWarningCatalog`（`warning-record`）、`#readTaskCatalog`（`warning-response-task`）与两处下游转调。
   - 监测目录（`postgres-engineering-data-catalog-adapter.ts`）：`#visibleMonitoringSeries`（`monitoring-series`）、`#readMonitoringCatalog`、`#readMonitoringSeriesDetail`。
   - 看板六来源：契约 `riskDashboardSourceRequestBaseV1` 新增可选 `unit`，core `risk-dashboard/service.ts` 的 `base` 补 `unit`；识别、评估、预警、监测四个来源按单元过滤，资料来源与审批队列来源按 delta 不按单元过滤。
   - 搜索停靠（`search`）不在 delta 点名的业务读面清单内，不按单元过滤。
4. **投影取结果按单元过滤**（本轮收口）：
   - 契约 `ProjectionResultReadRequestV1Schema` 新增可选 `unit`，HTTP `invokeProjectionResultRead` 搬运 `query.unit`。
   - `unit-placement.ts` 新增身份键 `unitPlacementFactKey` 与批量判定 `placementsOutsideUnit`（单元缺省或无事实时返回空集）。
   - 投影适配器新增私有 `#filterByUnit` 与模块级 `itemUnitRefs`／`unitFactOfRef`：`#readRunView`、`#readTraceChain`、`#readAssociationGraph`、`#readRiskOverview` 四个展开方法在游标校验之后、分页之前按条目自身的必需版本化引用过滤——运行摘要看 `workflowRunRef`，链边看 `fromRef` 与 `toRef`，报告事实看 `workflowRunRef` 与 `factRef`，缺席项看 `workflowRunRef`；可选的补充引用不参与判定。

### 用户裁决与计划外登记

- **投影取结果的过滤粒度（用户 2026-12-13 裁决，交主代理定最干净方案）**：按条目自身的必需版本化引用过滤，在分页之前统一施加，游标校验仍在未过滤的候选上执行，不改变既有游标与越界语义。
- **看板与投影取结果的可选 `unit`（用户 2026-12-13 同意）**：契约新增可选字段并接通到读面过滤，单元缺省即全部。
- **计划外公共契约**：`riskDashboardSourceRequestBaseV1.unit`、`ProjectionResultReadRequestV1Schema.unit`。
- **计划外 core schema**：`AtomicCommandV1Schema.unit`（内部持久化 schema，不是公共契约）。

### 已知缺口

- 工程数据已登记查询的结果读取（`engineering-results` 委派路径与三条工程数据条目）不按单元过滤：delta 的业务读面清单未点名该路径，监测目录已另行过滤。
- 历史事实未回填落位（按裁决不回填），未登记落位的事实在各读面保持可见。

### 验证

- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p packages/adapters/tsconfig.json --noEmit`：62 处，与本轮修复前的基线（`/tmp/new-ad-52j.txt`）逐条相同，无新增、无消失；`packages/adapters/src/evaluation-units/unit-placement.ts` 与投影适配器本轮新增代码 0 错误。
- `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -p apps/api/tsconfig.json --noEmit`：1 处（`apps/api/src/app.ts` 的 `projection.subscribe`，归任务 8.1），与基线一致。
- `packages/contracts` 构建 0 错误；`packages/core` 构建 19 处，与基线一致（`--noEmitOnError false` 仍产出 dist）。
- `pnpm exec eslint` 与 `pnpm exec prettier --check`（本轮改动文件）→ 通过。
- 未运行 vitest：适配器测试夹具与组合根的连带破损（知识治理夹具仍引用已删除类型）未修，属任务 6.1／8.1。
