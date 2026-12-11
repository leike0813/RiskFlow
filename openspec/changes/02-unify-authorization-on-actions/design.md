# 设计

本件只定 change 02 的技术决策与边界。动作清单、角色模型与判权接缝的方向来自票据 07／16／17／24 与[动作与接口对照表](.scratch/simplify-risk-workflow/action-surface-mapping.md)，本件不重复论证。

## 变更总览

```mermaid
flowchart TB
  subgraph C["packages/contracts"]
    A1["ActionV1 枚举（27）"]
    A2["MODULE_BRANCH_ACTION_V1（84 分支 → 动作）"]
    A3["AuthorizationContextV2（grantedActions）"]
    A4["ProjectAccessPresentationV2（actions）"]
    A5["ProjectRoleV1 / 系统级授予"]
  end
  subgraph K["packages/core"]
    B1["access/policy：v8 + 角色 → 动作平表"]
    B2["access/authorization：按动作判权与来源裁剪"]
    B3["retrieval/service：摘要只含资源范围"]
  end
  subgraph P["packages/adapters"]
    C1["auth：判权、复验、入口呈现、成员迁移"]
    C2["agent-runtime：写命令判权改动作"]
    C3["risk-assessment：记录读与目录读口径统一"]
    C4["postgres/migrations：角色迁移与单角色约束"]
  end
  subgraph E["apps"]
    D1["api：边缘复查按动作、骨架入口不声明动作"]
    D2["web：动作清单来源、权限态分离"]
    D3["worker：消费摘要，无代码改动"]
  end
  A1 --> B1
  A2 --> B1
  A5 --> B1
  B1 --> C1
  A3 --> C1
  A4 --> C1
  C1 --> D1
  C1 --> D2
  B3 --> D3
  C4 --> C1
```

## D-01 动作枚举与命名

27 个动作在 `packages/contracts/src/vocabulary/index.ts` 唯一导出，标识用 ASCII kebab-case，中文名作为展示名。动作是判权的唯一单位，一个面可属多个动作。

| # | 标识 | 名称 | 归属 |
| --- | --- | --- | --- |
| 1 | `register-source-and-monitoring` | 登记资料与监测 | 操作员 |
| 2 | `freeze-identification-and-assessment-input` | 冻结识别与评估输入 | 操作员 |
| 3 | `start-identification` | 启动识别 | 操作员 |
| 4 | `start-assessment` | 发起评估 | 操作员 |
| 5 | `perform-scoring` | 执行评分 | 操作员 |
| 6 | `propose-response-recommendation` | 提出处置建议 | 操作员 |
| 7 | `record-execution-and-feedback` | 登记执行与反馈 | 操作员 |
| 8 | `submit-calibration-suggestion` | 提交校准建议 | 操作员 |
| 9 | `supplement-site-facts-and-corrections` | 补充现场事实与修正 | 操作员 |
| 10 | `read-project-business-facts` | 读工程业务事实 | 操作员 |
| 11 | `read-source-content-and-originals` | 读资料正文与原件 | 操作员 |
| 12 | `export-report` | 导出报告 | 操作员 |
| 13 | `manage-assistant-task` | 发起、继续与取消助手任务 | 操作员 |
| 14 | `confirm-assistant-command` | 确认助手写命令 | 操作员 |
| 15 | `accept-identification-results` | 验收识别结果 | 管理员专属 |
| 16 | `accept-or-revise-scoring` | 接受或改判评分 | 管理员专属 |
| 17 | `acknowledge-warning` | 确认预警 | 管理员专属 |
| 18 | `adopt-and-close-response` | 采纳与关闭处置 | 管理员专属 |
| 19 | `approve-calibration` | 批准校准 | 管理员专属 |
| 20 | `submit-rule-and-knowledge-revision` | 提交规则与知识修订 | 管理员专属 |
| 21 | `publish-deactivate-and-rollback` | 发布、停用与回滚 | 管理员专属 |
| 22 | `assemble-applicable-rule-set` | 组装适用规则集 | 管理员专属 |
| 23 | `read-audit-and-trace` | 读审计与追溯 | 管理员专属 |
| 24 | `manage-project` | 工程管理 | 管理员专属 |
| 25 | `manage-system` | 系统管理 | 系统级授予 |
| 26 | `govern-system-knowledge` | 系统级知识治理 | 系统级授予 |
| 27 | `manage-assistant-session` | 发起、继续与结束助手会话 | 操作员 |

## D-02 角色模型与平表

- 工程级角色两个：`project-administrator`（项目管理员）、`operator`（操作员），在 `packages/contracts/src/vocabulary/index.ts` 新增 `ProjectRoleV1`。原 `PresetRoleV1` 保留为历史角色名枚举，只用于解析历史成员修订与历史授权快照，新写入不再接受。
- 系统级授予是账号行上的 `business.local_accounts.system_administrator`，不是工程角色。票据 07 口径的「最高系统管理员」在规格中仍称「系统管理员」。
- 角色 → 动作是一张平表，不按对象层级细分：操作员持有动作 1–14 与 27；项目管理员持有动作 1–24 与 27（管理员全量）；系统级授予持有动作 25–26。工程内规则与知识的提交、发布与组装归项目管理员，系统级对象归动作 26。
- 工程成员只允许一个工程角色，项目管理员与操作员互斥。防自批由互斥消解，决定命令不再需要判身份（票据 14）。

## D-03 分支 → 动作映射（过渡期）

- `MODULE_BRANCH_CAPABILITY_V1` 换成 `MODULE_BRANCH_ACTION_V1`，键仍是 84 条分支标识，值是动作数组。分支标识在本 change 保留，路由条目不改；`03` 重排后由路由条目直接声明动作并删除该表。
- 归属取对照表 §2 的「归属」列。归位为动作命令族、动作读侧、读面族、内部步骤的分支直接取该动作。
- 过渡期例外：
  - 系统自动 9 条按 investigation §5.2 归入所属动作。
  - 删除 6 条按 investigation §5.2 归入最近动作；`review-audit.decide-review` 声明四个审批动作（15、16、18、19）。
  - 骨架保留 7 条声明空动作数组。
- 42 条系统路由在 `apps/api/src/http.ts` 的路由条目上声明动作；系统管理入口不要求工程成员资格。
- 修正一处对照表记录：`riskflow_workflow-management-command` 归动作 25「系统管理」而非「发布、停用与回滚（兼系统管理）」，依据是票据 11「系统管理五项只在最高系统管理员下出现」与既有规格「通过当前有效的系统管理员资格限制全部工作流管理读写」。`03` 重排时确认。

## D-04 判权规则

- 路由条目声明一个或多个动作；调用者必须持有全部声明动作，缺一即拒绝。不引入「任一命中」，也不在本 change 引入按请求种类选择动作的机制。
- 判权顺序不变：账号有效 → 工程 active → 成员 active → 角色持有动作 → 成员空间范围非空 → 请求范围被覆盖 → 来源授权。
- 判权失败仍统一映射为 404，与目标不存在同形；读面失败关闭。
- 边缘复查从「`grantedCapabilities` 含 `requiredCapability`」改为「`grantedActions` 含路由声明的全部动作」。

## D-05 授权上下文 V2

- 新增 `AuthorizationContextV2Schema`，`grantedCapabilities` 改为 `grantedActions`（去重数组，长度上限 27）。V1 schema 保留，只用于解析历史快照。
- 每次签发只放本次请求所需的动作；复验校验请求动作属于已签发集合，原「单元素」约束改为「非空且不超过 27」。
- 摘要函数同时接受 V1 与 V2，只取 `projectId`、空间范围与来源授权引用。
- `business.authorization_contexts` 与 `security_audit_events` 的 jsonb 列不需要结构迁移；实施前核对是否存在 `schemaVersion` 约束。

## D-06 策略版本与历史兼容

- `ACCESS_POLICY_VERSION` 升 `access-policy/v8`，`ACCESS_POLICY_HISTORY_VERSIONS` 追加 `v8`，v1–v7 全部保留。
- 历史策略身份与历史授权快照只用于恢复登记主体与范围，当前动作一律按 v8 判权；旧行、既有成员修订与会话元数据不改写。
- `isRegisteredAccessPolicyVersion` 仍只接受显式登记的版本号。

## D-07 存量成员修订迁移

- 迁移对象：含至少一个工程角色的当前成员修订。映射规则：含 `project-risk-manager` → `project-administrator`；否则（`reviewer`／`field-responder`／`business-viewer` 任一）→ `operator`；混合 `system-administrator` 与工程角色时丢弃成员角色里的 `system-administrator`（系统级授予在账号行上）。
- 仅含 `system-administrator` 的当前成员修订不改写，新平表对历史角色名 `system-administrator` 返回空动作集，语义与现状一致（零业务能力）。
- 迁移为每个当前成员修订追加一条新修订（`revision_no + 1`），复制空间范围关联，写入新角色名，并追加一条安全审计事件（策略引用 v8）。历史修订原样保留。
- 数据库约束：`project_membership_revision_roles` 的 CHECK 扩展为「旧五名 + 新两名」；新增唯一索引 `(revision_id) WHERE role IN ('project-administrator','operator')`，保证一个修订至多一个工程角色，同时容纳历史行。
- 迁移必须幂等：已存在新角色名的当前修订不再追加。
- 迁移在数据库迁移内完成还是作为受控部署动作执行，取决于成员修订表与安全审计表的必填列，实施前核对（investigation §9.1）。

## D-08 入口呈现与前端能力来源

- `ProjectAccessPresentationV1Schema` 升为 V2：`capabilities` 改为 `actions`（去重升序，长度上限 27），仍只含工程身份与策略引用。
- 服务端由「角色 → 分支 → 能力」两级派生改为「角色 → 动作」一级派生。
- 前端 11 个按能力字面量分支的文件改为按动作判断；`apps/web/src/api/http.ts` 的「分支 → 能力必须一致」客户端校验改为「分支 → 动作必须一致」。
- 入口可见性由读动作推导：待办与决定队列按动作 23，助手按动作 10，资料与监测按动作 10 与 11。助手会话读面按动作 10，会话写命令按动作 27，契约与路由条目由 `05` 登记。
- 会话自省形状不变；业务路由的 `requiredViewCapability` 仍为 `null`。

## D-09 权限态分离

- 契约四态不变。`ActionGate` 与同类门控必须把 `denied`（无权，说明所需动作）与 `business-unavailable`（业务前置不满足，显示 `reasonCode`）分开呈现，不再合并为同一文案。
- `hidden` 仍由前端「不在清单」降级，服务端不生产。

## D-10 助手写命令判权

- `TODO_COMMAND_CONFIRM_CAPABILITY` 等硬编码能力字面量改为动作引用：确认命令用动作 14，恢复与取消用动作 13。
- 判权不再双重表达（分支 + 能力），统一为「路由声明的动作」。
- 「确认者必须是任务发起人」保留；审计继续以 `actor_ref` 记提交人并附授权上下文引用。
- 自由对话的形态、免确认写命令与预算口径属 `05-rework-assistant-workspace`，本 change 只改判权单位。

## D-11 授权范围摘要

- `authorizationScopeDigest` 去掉 `authorizationPolicyRef`，回到注释写的「只取资源范围」口径；入参同时接受 V1 与 V2 上下文。
- 后果：切换时已登记的投影与查询对账键与新算法重算值不一致，触发一次性全量失效；此后策略升版不再使对账键失效。读侧可见性仍由 `workspaceVisibility` 与逐次授权保证。
- worker 与部署脚本只消费摘要函数，无代码改动。

## D-12 记录读与目录读授权覆盖口径统一

- 评估记录目录读改用 `workspaceSpatialScopeRefs`（工作区覆盖闭包），与 `#recordReadScopes` 一致。
- 验收：`assessment-warning-response.spec.ts:2331` 转为通过；同一授权上下文下 `record-catalog` 与 `record-read` 对同一记录给出一致结论。

## D-13 规格修订归属

- 本 change 拥有「能力位与五角色退场」引起的全部规格修订：28 份规格的 delta（7 新增、98 改写、5 移除）。
- `03` 拥有路由清单、端点存废与新增命令；`04` 拥有单元与绑定；`05` 拥有助手对话形态；`06` 拥有页面形态；`07` 拥有验收。后续 change 只写自身增量，不再重复改写判权单位与角色名。
- 第 27 个动作「助手会话」的枚举、平表与授权上下文上限由本 change 承担；助手会话的契约、路由条目、读面与对话形态由 `05` 承接，本 change 不新增命令。
- 用户 2026-12-11 决定：`web/agent-audit-and-operations-ui` 的 SD-A1 整条修订由 `05-rework-assistant-workspace` 接管（含本 change 原先承担的「空动作清单」措辞），本 change 撤回该条 delta，避免两份 delta 命中同一条 Requirement；SD-A1 归档后暂留旧措辞，直到 `05` 归档。
- MODIFIED 保留原 Requirement 名称。名称或场景名里残留旧词的 9 条登记为「名称残留」，由拥有该 Requirement 的后续 change 在重写时更正：`identification/risk-candidate-validation-merge-and-acceptance`「合并嵌入使用正式收口能力」、`platform/review-and-audit-runtime` 两个 `reviewer` 场景名、`platform/http-command-query-sse-shell`「SD-H1 搜索与待办…」、`domain/module-interfaces-events-workflows`「C33 复核队列…」「Agent 与人工复核…」、`identification/human-review`「识别复核…」、`identification/process-model-mechanism-and-evidence-governance`「编制失败必须进入人工复核…」、`web/identification-and-review-ui`「复核队列…」、`web/agent-audit-and-operations-ui`「统一复核详情…」。
- 动作合并带来的语义收窄：`risk-identification.finalize` 与 `risk-identification.run` 在新模型下同属动作 3，`identification/risk-candidate-validation-merge-and-acceptance` 的「合并嵌入必须用 finalize 能力」改写为「合并嵌入使用运行内部收口签发的授权，外部调用方不得直接取得」。`03` 把 `merge-run-candidates` 转系统自动时确认。

## D-14 契约镜像与演示

- `demo/v2/src/app/contract-mirror.ts` 的能力位、分支表与角色表镜像改为动作、分支到动作表与新角色表；`demo/v2/tools/check-contract-mirror.check.mjs` 同步。

## 文件所有权

| 区域 | 本 change 拥有 | 后续 change 拥有 |
| --- | --- | --- |
| `packages/contracts/src/ports/index.ts` | 能力位枚举、分支到动作表、授权上下文、入口呈现、读动作四态的分支字段 | 03：路由与读面契约增删 |
| `packages/contracts/src/vocabulary/index.ts` | 角色枚举与动作枚举 | — |
| `packages/core/src/access/**` | 策略、平表、判权、来源裁剪、成员模型 | — |
| `packages/core/src/retrieval/service.ts` | 摘要组成 | — |
| `packages/adapters/src/auth/**` | 判权、复验、入口呈现、迁移 | — |
| `packages/adapters/src/agent-runtime/**` | 写命令判权的动作表达 | 05：对话与确认形态 |
| `packages/adapters/src/risk-assessment/**` | 记录读与目录读覆盖口径 | 04：单元绑定 |
| `packages/adapters/src/postgres/migrations/**` | 角色迁移与单角色约束 | 04：单元与绑定表 |
| `apps/api/src/app.ts`、`apps/api/src/http.ts` | 判权机制与动作派生 | 03：路由条目增删改 |
| `apps/web/src/**` | 动作清单来源与权限态呈现 | 06：页面形态 |
| `demo/v2/**` | 契约镜像 | — |

## 待办边界

- 分支到动作表是过渡期产物，`03` 归档后不得再出现在生产代码里。
- 本 change 不新增命令、不删除端点、不改页面形态、不改助手对话形态；动作枚举与平表扩到 27 是唯一例外，助手会话的命令、读面与对话形态由 `05` 承接。
- 未决项：迁移执行方式（investigation §9.1）、历史上下文 `schemaVersion` 分布（§9.2）、`review-audit.decide-review` 多动作声明与复验路径的兼容（§9.3）、前端操作描述符缓存（§9.4）、`workflow-management-command` 的动作归属确认（D-03）。
