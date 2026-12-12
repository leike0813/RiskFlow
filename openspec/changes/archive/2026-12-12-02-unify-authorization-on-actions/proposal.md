# 变更提议

## Why

当前授权是「32 个能力位 + 84 条分支表 + 五角色白名单」两层结构：HTTP 边缘按分支反查能力位复查，适配器按角色白名单判权，前端入口资格来自 `project-access` 返回的能力清单。复核人、现场处置人员、业务查看者三个角色的业务含义已被三级模型取代，白名单逐条枚举让操作员与管理员的边界只能靠读代码确认；三条入口资格伪动作把「入口是否呈现」伪装成权限；授权范围摘要把策略版本算进对账键，一次升版就让全部投影与查询对账失效；评估记录读与目录读的授权覆盖口径不一致，同一条记录在目录里可见却读不到。动作清单、角色模型与判权接缝必须一次性换成「角色 → 动作」平表，否则后续命令重排、单元参数与页面迁移都要在两套模型上打补丁。

## What Changes

把动作定为命名与判权的唯一单位，角色收敛为三级，并让判权接缝、授权上下文、入口呈现与对账键一次对齐：

- **契约层**：新增 27 个动作的闭合枚举与「角色 → 动作」平表；`MODULE_BRANCH_CAPABILITY_V1` 换成 `MODULE_BRANCH_ACTION_V1`（分支标识保留，路由条目不改）；`ModuleCapabilityV1` 与三条入口资格伪动作退场；授权上下文升 V2，`grantedCapabilities` 改为 `grantedActions`，V1 只用于解析历史快照。
- **核心层**：策略版本升 v8；判权函数改为按动作；工程成员只允许一个工程角色，项目管理员与操作员互斥。
- **适配器层**：判权与复验按动作；`project-access` 改返动作清单；助手写命令判权从「分支 + 硬编码能力字面量」改为动作；存量成员修订迁移为新角色（历史修订保留）。
- **API 边缘与前端**：边缘复查按动作；骨架入口不声明动作；前端能力来源改动作清单；`denied` 与 `business-unavailable` 分开呈现。
- **对账与口径**：授权范围摘要摘出策略版本；评估记录读与目录读的授权覆盖口径统一（承接在办 change 的 D-07）。
- **规格**：28 份规格的 delta，共 7 条新增、98 条改写、5 条移除。其中 75 条点名旧能力位或旧角色名，其余是判权机制条款与授权语境下以「能力」为判权单位的措辞。

范围外：路由与读面的重排、端点增删与新增命令（`03-reshape-command-and-read-surfaces`）、单元参数接线（03／04）、助手对话形态（05）、页面迁移（06）、复核任务端点的删除（03）。

## 完成判据

- 服务端判权只读「角色 → 动作」平表：任一分支、任一系统路由都能回答「它属于哪些动作、当前调用者是否持有」。
- 27 个动作与三级角色在契约层唯一导出；工程成员修订只允许一个工程角色，存量修订已迁移且历史修订与历史授权快照仍可解析。
- `project-access` 只返回动作清单；前端不再出现能力位字面量；`denied` 与 `business-unavailable` 在界面上可区分。
- 助手写命令按动作判权，确认者仍必须是任务发起人。
- 授权范围摘要不再随策略版本变化；评估记录读与目录读对同一授权上下文给出同一覆盖结论，在办 change 遗留的 `assessment-warning-response.spec.ts:2331` 转为通过。
- 28 份规格的 delta 中不再出现已退场的能力位标识与旧角色名，判权单位统一为动作；`openspec validate 02-unify-authorization-on-actions --strict` 通过。

## Capabilities

### New Capabilities

无。本次不新增 capability 路径，动作模型落在既有授权与壳层 capability 内。

### Modified Capabilities

- `platform/local-identity-project-authorization`：角色模型、动作枚举、策略版本、授权上下文、成员单角色、入口呈现、历史兼容。
- `platform/http-command-query-sse-shell`：逐请求签发与边缘复查、工程入口呈现、路由条目的动作声明。
- `platform/web-shell-interaction-primitives`：权限态与业务不可用态分离、导航与停靠的入口判据。
- `identification/versioned-dual-index-hybrid-retrieval`：授权范围摘要的组成。
- `data/agent-cleaning-and-partial-availability`、`domain/calibration-suggestion-and-governance-loop`、`domain/engineering-context-source-registry`、`domain/module-interfaces-events-workflows`、`domain/monitoring-batches-snapshots-features`、`domain/warning-tasks-and-in-app-notification`、`identification/human-review`、`identification/process-model-mechanism-and-evidence-governance`、`identification/risk-candidate-validation-merge-and-acceptance`、`domain/execution-forecast-feedback-and-deviation`、`domain/human-decision-and-feedback-command-wiring`、`knowledge/assessment-configuration-and-measure-governance`、`knowledge/governed-definition-lifecycle`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`platform/review-and-audit-runtime`、`platform/unified-bounded-agent-runtime`、`platform/workflow-package-governance`、`platform/offline-private-deployment-and-operations`、`web/agent-audit-and-operations-ui`、`web/assessment-warning-and-response-ui`、`web/engineering-and-knowledge-ui`、`web/identification-and-review-ui`、`web/risk-overview-dashboard`、`web/search-and-dock`：判权单位与角色名的术语修订。

## 依赖与范围外

- 直接依赖：无。本 change 是本轮的横切基础，`03`／`04`／`05` 依赖它，`06` 依赖全部接口形态。
- 同批约束：2–6 必须在同一次发布里全量切换（票据 15 不设并存期）；切换前排空在途运行，不承诺跨切换续办（handoff §6.3）。
- 已知约束：分支标识在本 change 保留，`MODULE_BRANCH_ACTION_V1` 是过渡期唯一判权映射，由 `03` 在重排后删除；复核任务相关端点与 Requirement 的存废归 `03`，本 change 只改其中的判权单位与角色名。
- 范围外：路由重排、端点增删、新增审批命令、单元参数、页面形态、助手对话形态、实机验收。

## RI / RA 追踪

不改变任何专利步骤的算法、Schema 或判定口径。本 change 只改判权接缝与授权上下文：RI-S14（授权与来源裁剪）与 RA-S1～RA-S7 的入口权限检查改按动作执行，P/C 计算、风险矩阵映射、阈值判断与版本重放仍由确定性领域模块负责，行为不变。

## 决策与授权依据

- 票据 07（三级角色、废除能力位与分支两层、操作员三类禁令、策略升版与历史兼容）：`.scratch/simplify-risk-workflow/issues/07-role-mapping.md`。
- 票据 16（补两个动作至 26 个、系统级知识治理、补充现场事实与修正）：`.scratch/simplify-risk-workflow/issues/16-recheck-closed-decisions.md`。
- 票据 17（84 条分支压成动作清单、入口资格伪动作与复核任务删除、读权限分类）：`.scratch/simplify-risk-workflow/issues/17-action-list-simplification.md`。
- 票据 24（动作是命名与判权的唯一单位、判权接缝、授权上下文改记动作、摘要与对账键）：`.scratch/simplify-risk-workflow/issues/24-action-command-read-surface-shape.md`。
- 票据 14（B6 剩余含义为无，防自批由同一工程内管理员与操作员互斥消解）：`.scratch/simplify-risk-workflow/issues/14-b5-b6-response-approval.md`。
- [动作与接口对照表](.scratch/simplify-risk-workflow/action-surface-mapping.md) §2 归属列与 §7 裁定 9（策略版本移出摘要、接受一次性对账键失效）。
- [交接稿](.scratch/simplify-risk-workflow/handoff.md) §3 切分、§6.3 切换前排空、§6.5 角色 → 动作一张平表。
- 在办 change `fix-simplified-workflow-acceptance-defects` 的 D-07：记录读与目录读授权覆盖口径统一，方向已裁定为「目录读改用 `workspaceSpatialScopeRefs`」，由本 change 实施。
- 用户 2026-12-11 决定：存量成员修订迁移为新角色、历史修订保留；02 保留分支标识只换映射表，03 重排后再删表；02 统一改写全部命中规格。
- 用户 2026-12-11 决定：新增第 27 个动作「助手会话」（发起、继续与结束助手会话），由本 change 承担枚举、平表与授权上下文上限的扩展；助手会话的契约、路由条目、读面与对话形态归 `05-rework-assistant-workspace`。
- 尚需确认：无。
