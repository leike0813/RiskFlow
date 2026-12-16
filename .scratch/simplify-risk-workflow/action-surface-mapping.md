# 26 个动作 → 命令族、读面族与页面落点对照表

本表是[26 个动作下各域命令与读面的接口形态](issues/24-action-command-read-surface-shape.md)的设计资产：把后端现有的 122 个 operationId 逐条归到 26 个动作的命令族、四类读面族、内部步骤、系统自动或删除，并给出页面落点。

## 0. 口径、来源与边界

- **形态口径**：票据 24。动作是命名与判权的唯一单位，写命令收敛成 26 个动作的命令族，读面按四类读权限归并成四族；能力位与分支表退场，角色 → 动作映射取代角色 → 分支白名单。
- **动作清单**：票据 17 的 24 个动作（操作员 13、管理员 11）经票据 16 补两条，为 26 个（操作员 14、管理员 12）。
- **页面落点**：票据 19 的[逐页迁移清单](page-migration-matrix.md)，简洁视图 S1–S9、完整视图 F1–F8。
- **旧功能裁定**：票据 09 的[旧功能裁定表](legacy-adjudication.md)。
- **底稿**：两份静态摸底（命令与读面清单、判权接缝现状）。122 个 operationId 为路由目录层事实：80 条分支路由由 `mode`+`branch` 派生，42 条系统路由中 27 条显式、15 条按 `kind` 派生。
- **边界**：全部结论来自静态代码阅读，未运行测试、未连库、未做实机请求。目录层 122 条不等于运行时注册条数——系统路由按注入位过滤，未注入时端点不激活，本表未逐条验证。页面落点是设计结论，不是实机验证结果。
- **本表不做的事**：不定实施批次与回滚口径，不改规格，不定批次顺序。

## 1. 26 个动作

### 1.1 操作员动作（14 个）

| 动作 | 对外写命令 | 内部步骤或系统自动 | 页面落点 |
| --- | --- | --- | --- |
| 登记资料与监测 | `register-source-delivery`、`register-monitoring-batch`、`register-external-risk-event`、`upload-source-file`、`source-ingestion`、`source-import`、`source-processing-command`、`monitoring-deliveries.submit` | — | S2 |
| 冻结识别与评估输入 | `identification-preparation`、`complete-identification-preparation`、`assessment-preparation`、`monitoring-snapshot`、`monitoring-workspace.execute` | — | S2／S3／S4 |
| 启动识别 | 新增「按单元启动识别」（现状无对外入口，B3）与只读预检命令 | 内部步骤 `plan`、`assemble-and-infer`、`repair-and-validate`；系统自动 `merge-run-candidates`、`route-acceptance` | S3 |
| 发起评估 | `initial`、`reassessment`、`historical-backfill` | 系统自动 `workflow.start-run`（接缝见 W1） | S4 |
| 执行评分 | 新增「提交评分」对外命令 | 内部步骤 `evaluate`、`prepare-scoring` | S4 |
| 提出处置建议 | 新增「提出处置建议」对外命令 | 内部步骤 `open`、`create-candidate`、`validate-and-record` | S5 |
| 登记执行与反馈 | `record-execution`、`record-feedback` | 系统自动 `calculate-deviation` | S5／S7 |
| 提交校准建议 | `create-calibration-suggestion` | — | S5 |
| 补充现场事实与修正 | `rule-facts.revise` ＋新增（回答业务问题、附记录、暂不清楚、识别结果修正） | — | S3／S4 |
| 读工程业务事实 | — | — | S1–S7、F2／F6／F7 读侧 |
| 读资料正文与原件 | — | — | S2、S6 |
| 导出报告 | — | — | S8 |
| 发起、继续与取消助手任务 | `start-task`、`resume-task`、`cancel-task` | 系统自动 `workflow.resume-run`、`workflow.cancel-run` | S9 |
| 确认助手写命令 | `confirm-command` | — | S9 |

### 1.2 管理员动作（12 个：项目管理员 10、最高系统管理员 2）

| 动作 | 归属 | 对外写命令 | 读侧 | 页面落点 |
| --- | --- | --- | --- | --- |
| 验收识别结果 | 项目管理员 | `accept-groups` ＋新增批准、退回 | — | F1 |
| 接受或改判评分 | 项目管理员 | `accept-scoring`、`revise-scoring` ＋新增批准、退回 | — | F1 |
| 确认预警 | 项目管理员 | `acknowledge` | — | F1（单独一组，已读接管） |
| 采纳与关闭处置 | 项目管理员 | `adopt-recommendation`、`close-task` ＋新增批准、退回 | — | F1 |
| 批准校准 | 项目管理员 | `calibration-review-outcome`、`calibration-governance-draft` ＋新增批准、退回 | — | F1／F2 |
| 提交规则与知识修订 | 项目管理员 | `submit-revision`、`rule-compilation.execute` | — | F2／F6 |
| 发布、停用与回滚 | 项目管理员 | `publish-approved-release`、`deactivate-release`、`rollback-by-new-release`、`workflow-management-command`（补停用与回滚） | — | F2／F8 |
| 组装适用规则集 | 项目管理员 | `assemble-applicable-rule-set`、`identification-basis`、`assessment-basis`、`material-adoptions.execute` | — | F6 |
| 读审计与追溯 | 项目管理员 | — | `review-audit.read`、`review-audit.trace`、两条 verify 内部凭据 | F4／F5 |
| 工程管理 | 项目管理员 | `engineering-workspace.revise`（含新增工序分支）、`project-workspace-access.execute` | `project-workspace-access.read` | F3／F6 |
| 系统管理 | 最高系统管理员 | `administration-commands`、`material-imports.execute`、`material-library.execute` | `administration-identity`、`administration-queries`、`operations-queries`、`workflow-management-query`、`material-imports.read` | F8 |
| 系统级知识治理 | 最高系统管理员 | 新增（公共风险机理发布、系统统一指标体系与评估方法的编制发布） | `governance-read`（归属待定） | F2 |

操作员侧另有新增的撤回与重提命令，对应四个审批点的提交对象（票据 14：提交即冻结，可撤回后以新版本重提）。

## 2. 122 个 operationId 逐条归位

归位取值：**动作命令族**（对外保留，归入某动作）、**动作命令族读侧**（动作自身的读面，不进四类读面族）、**读面族**（归入四类读权限之一）、**内部步骤**（不再是对外 operationId）、**系统自动**（由运行时或工作流驱动）、**删除**（本次不迁）、**骨架保留**（认证、入口与文档，不属 26 个动作）。

### 2.1 工程资料与上下文（15 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_engineering-data_register-source-delivery` | 写 | 动作命令族 | 登记资料与监测 | S2 | — |
| `riskflow_command_engineering-data_register-monitoring-batch` | 写 | 动作命令族 | 登记资料与监测 | S2 | 前端零调用，现由工作流内部驱动 |
| `riskflow_command_engineering-data_register-external-risk-event` | 写 | 动作命令族 | 登记资料与监测 | S2 | 前端零调用 |
| `riskflow_command_engineering-data_identification-preparation` | 写 | 动作命令族 | 冻结识别与评估输入 | S3 | 前端零调用；加单元参数 |
| `riskflow_command_engineering-data_complete-identification-preparation` | 写 | 动作命令族 | 冻结识别与评估输入 | S3 | 前端零调用 |
| `riskflow_command_engineering-data_assessment-preparation` | 写 | 动作命令族 | 冻结识别与评估输入 | S4 | 准备快照改单元引用（票据 23） |
| `riskflow_command_engineering-data_monitoring-snapshot` | 写 | 动作命令族 | 冻结识别与评估输入 | S2 | 前端零调用 |
| `riskflow_query_engineering-data_source-segments` | 读 | 读面族 | 读资料正文与原件 | S2 | 需新增「按单元取绑定段落」读路径（票据 22） |
| `riskflow_query_engineering-data_monitoring-snapshot-query` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `riskflow_query_engineering-data_evidence-access` | 读 | 读面族 | 读资料正文与原件 | S2／S6 | — |
| `riskflow_query_engineering-data_source-original-read` | 读 | 读面族 | 读资料正文与原件 | S2 | R1 与 riskflow_source-original 重复，归并后只留一套 |
| `riskflow_query_engineering-data_context-read` | 读 | 读面族 | 读工程业务事实 | S1／F6 | R5 与 engineering-workspace.read 重复 |
| `riskflow_query_engineering-data_source-catalog` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `riskflow_query_engineering-data_monitoring-catalog` | 读 | 读面族 | 读工程业务事实 | S2 | R6 与 monitoring-workspace.read 重复；加单元过滤（票据 23） |
| `riskflow_query_engineering-data_read-result` | 读 | 读面族 | 读工程业务事实 | S1–S5 | R2 与 projection 两段式重复 |

### 2.2 知识治理（13 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_knowledge-modeling_submit-revision` | 写 | 动作命令族 | 提交规则与知识修订 | F2／F6 | 前端零调用 |
| `riskflow_command_knowledge-modeling_request-review` | 写 | 删除 | — | — | 复核任务取消（票据 17） |
| `riskflow_command_knowledge-modeling_publish-approved-release` | 写 | 动作命令族 | 发布、停用与回滚 | F2 | 前端零调用 |
| `riskflow_command_knowledge-modeling_deactivate-release` | 写 | 动作命令族 | 发布、停用与回滚 | F2 | 前端零调用 |
| `riskflow_command_knowledge-modeling_rollback-by-new-release` | 写 | 动作命令族 | 发布、停用与回滚 | F2 | 前端零调用 |
| `riskflow_command_knowledge-modeling_assemble-applicable-rule-set` | 写 | 动作命令族 | 组装适用规则集 | F6 | 前端零调用 |
| `riskflow_command_knowledge-modeling_identification-basis` | 写 | 动作命令族 | 组装适用规则集 | F6 | 票据 16 并入；前端零调用 |
| `riskflow_command_knowledge-modeling_assessment-basis` | 写 | 动作命令族 | 组装适用规则集 | F6 | 票据 16 并入；前端零调用 |
| `riskflow_query_knowledge-modeling_hybrid-evidence` | 读 | 系统自动 | — | — | 运行内部检索（票据 17） |
| `riskflow_query_knowledge-modeling_relationship-context` | 读 | 系统自动 | — | — | 运行内部检索 |
| `riskflow_query_knowledge-modeling_measure-candidates` | 读 | 系统自动 | — | — | 运行内部检索 |
| `riskflow_query_knowledge-modeling_governance-read` | 读 | 读面族 | 读工程业务事实 | F2 | 归属待定：治理对象目录读取是否属系统级知识治理读侧 |
| `riskflow_query_knowledge-modeling_retrieval-result` | 读 | 读面族 | 读工程业务事实 | S3／S6 | R3 与三条内部检索 kind 重复 |

### 2.3 识别（10 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_risk-identification_plan` | 写 | 内部步骤 | 启动识别 | S3 | 识别三段转内部步骤（票据 24） |
| `riskflow_command_risk-identification_assemble-and-infer` | 写 | 内部步骤 | 启动识别 | S3 | 同上 |
| `riskflow_command_risk-identification_repair-and-validate` | 写 | 内部步骤 | 启动识别 | S3 | 同上 |
| `riskflow_command_risk-identification_merge-run-candidates` | 写 | 系统自动 | — | — | 运行内部收口（票据 17） |
| `riskflow_command_risk-identification_route-acceptance` | 写 | 系统自动 | — | — | 运行内部收口 |
| `riskflow_command_risk-identification_accept-groups` | 写 | 动作命令族 | 验收识别结果 | F1 | 前端零调用 |
| `riskflow_query_risk-identification_run-list` | 读 | 读面族 | 读工程业务事实 | S3 | 加单元过滤 |
| `riskflow_query_risk-identification_run-read` | 读 | 读面族 | 读工程业务事实 | S3 | — |
| `riskflow_query_risk-identification_record-catalog` | 读 | 读面族 | 读工程业务事实 | S3／S6 | 按单元收窄（票据 13、22） |
| `riskflow_query_risk-identification_record-read` | 读 | 读面族 | 读工程业务事实 | S6 | — |

### 2.4 评估（8 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_risk-assessment_initial` | 写 | 动作命令族 | 发起评估 | S4 | 前端只用于可用性显示，实际发起走 workflow.start-run |
| `riskflow_command_risk-assessment_reassessment` | 写 | 动作命令族 | 发起评估 | S4 | 同上 |
| `riskflow_command_risk-assessment_historical-backfill` | 写 | 动作命令族 | 发起评估 | S4 | 前端零调用 |
| `riskflow_command_risk-assessment_evaluate` | 写 | 内部步骤 | 执行评分 | S4 | 工作流内部驱动（票据 24） |
| `riskflow_command_risk-assessment_prepare-scoring` | 写 | 内部步骤 | 执行评分 | S4 | 同上 |
| `riskflow_command_risk-assessment_accept-scoring` | 写 | 动作命令族 | 接受或改判评分 | F1 | 前端零调用 |
| `riskflow_command_risk-assessment_revise-scoring` | 写 | 动作命令族 | 接受或改判评分 | F1 | 现状入口在复核详情页，随该页退役改到决定队列 |
| `riskflow_query_risk-assessment_read` | 读 | 读面族 | 读工程业务事实 | S4／F1 | 加单元参数 |

### 2.5 预警与处置（13 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_warning-response_open` | 写 | 内部步骤 | 提出处置建议 | S5 | 处置三段转内部步骤（票据 24） |
| `riskflow_command_warning-response_create-candidate` | 写 | 内部步骤 | 提出处置建议 | S5 | 同上 |
| `riskflow_command_warning-response_validate-and-record` | 写 | 内部步骤 | 提出处置建议 | S5 | 同上 |
| `riskflow_command_warning-response_acknowledge` | 写 | 动作命令族 | 确认预警 | F1 | 已读接管，不进批准与退回 |
| `riskflow_command_warning-response_close-task` | 写 | 动作命令族 | 采纳与关闭处置 | F1 | 关闭只由管理员执行 |
| `riskflow_command_warning-response_calculate-deviation` | 写 | 系统自动 | — | — | 计算偏差转系统自动（票据 17） |
| `riskflow_command_warning-response_create-calibration-suggestion` | 写 | 动作命令族 | 提交校准建议 | S5 | 前端零调用；需补页面入口（R10） |
| `riskflow_command_warning-response_adopt-recommendation` | 写 | 动作命令族 | 采纳与关闭处置 | F1 | — |
| `riskflow_command_warning-response_record-execution` | 写 | 动作命令族 | 登记执行与反馈 | S5／S7 | — |
| `riskflow_command_warning-response_record-feedback` | 写 | 动作命令族 | 登记执行与反馈 | S5／S7 | — |
| `riskflow_command_warning-response_calibration-review-outcome` | 写 | 动作命令族 | 批准校准 | F1 | 载荷的 reviewDecisionRef 前置改由审批点决定记录承载 |
| `riskflow_command_warning-response_calibration-governance-draft` | 写 | 动作命令族 | 批准校准 | F2 | 同上 |
| `riskflow_query_warning-response_read` | 读 | 读面族 | 读工程业务事实 | S5 | 按单元过滤（票据 23） |

### 2.6 复核与审计（5 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_review-audit_request-review` | 写 | 删除 | — | — | 复核任务取消（票据 17） |
| `riskflow_command_review-audit_decide-review` | 写 | 删除 | — | — | 票据 17 裁定删除，四个审批点的批准与退回为新增命令；摸底报告认为该端点不退役，与票据 17 相反，以票据 17 为准 |
| `riskflow_query_review-audit_trace` | 读 | 读面族 | 读审计与追溯 | F5 | 前端零调用；现状实际走 projection.query／result-read |
| `riskflow_query_review-audit_queue-read` | 读 | 删除 | — | — | 复核队列随复核任务取消 |
| `riskflow_query_review-audit_read` | 读 | 读面族 | 读审计与追溯 | F4 | — |

### 2.7 助手（5 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_agent-task_start-task` | 写 | 动作命令族 | 发起、继续与取消助手任务 | S9 | — |
| `riskflow_command_agent-task_resume-task` | 写 | 动作命令族 | 发起、继续与取消助手任务 | S9 | — |
| `riskflow_command_agent-task_cancel-task` | 写 | 动作命令族 | 发起、继续与取消助手任务 | S9 | 前端只有标签常量，需补页面入口（R11） |
| `riskflow_command_agent-task_confirm-command` | 写 | 动作命令族 | 确认助手写命令 | S9 | 判权改动作；确认者必须是发起人 |
| `riskflow_query_agent-task_read` | 读 | 读面族 | 读工程业务事实 | S9 | — |

### 2.8 内嵌工作流（3 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_command_workflow_start-run` | 写 | 系统自动 | — | — | 内嵌工作流转系统自动（票据 17）；与「发起评估」的接缝见 W1 |
| `riskflow_command_workflow_resume-run` | 写 | 系统自动 | — | — | 同上 |
| `riskflow_command_workflow_cancel-run` | 写 | 系统自动 | — | — | 前端零调用 |

### 2.9 投影、检索与报告（7 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_query_projection_query` | 读 | 读面族 | 读工程业务事实 | S1–S7、F4／F5 | 加单元参数；前端现状不传范围 |
| `riskflow_query_projection_subscribe` | 读 | 删除 | — | — | 前端零调用；SSE 由 riskflow_subscribe 承载 |
| `riskflow_query_projection_export` | 读 | 读面族 | 导出报告 | S8 | — |
| `riskflow_query_projection_search` | 读 | 读面族 | 读工程业务事实 | S1 | 入口资格伪动作身份删除，读功能并入读面族（票据 24） |
| `riskflow_query_projection_result-read` | 读 | 读面族 | 读工程业务事实 | S1–S5 | — |
| `riskflow_query_projection_report-read` | 读 | 读面族 | 导出报告 | S8 | — |
| `riskflow_query_projection_dashboard-read` | 读 | 读面族 | 读工程业务事实 | S1 | 伪动作身份删除，功能并入工程全局看板 |

### 2.10 待办入口（1 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_query_review-todo_read` | 读 | 删除 | — | — | 入口资格伪动作删除（票据 17、24） |

### 2.11 系统路由·显式（27 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `rule-compilation.execute` | 写 | 动作命令族 | 提交规则与知识修订 | F6 | — |
| `rule-compilation.read` | 读 | 读面族 | 读工程业务事实 | F6 | — |
| `material-imports.execute` | 写 | 动作命令族 | 系统管理（公共资料维护） | F8 | — |
| `material-imports.read` | 读 | 动作命令族读侧 | 系统管理 | F8 | — |
| `material-adoptions.read` | 读 | 读面族 | 读工程业务事实 | F6 | — |
| `material-library.document` | 读 | 读面族 | 读资料正文与原件 | F2／F6 | 公共材料库原件 |
| `material-library.execute` | 写 | 动作命令族 | 系统管理（公共资料维护） | F8 | — |
| `monitoring-deliveries.submit` | 写 | 动作命令族 | 登记资料与监测 | S2 | — |
| `monitoring-deliveries.read` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `material-library.read` | 读 | 读面族 | 读资料正文与原件 | F2／F6 | 目录读取归属待定 |
| `material-adoptions.execute` | 写 | 动作命令族 | 组装适用规则集 | F6 | 票据 16：采用公共机理与工程适用标准并入 |
| `rule-facts.read` | 读 | 读面族 | 读工程业务事实 | S4／F6 | 票据 24：保留 |
| `rule-facts.revise` | 写 | 动作命令族 | 补充现场事实与修正 | S4 | 提交入口在简洁视图（票据 09 R8） |
| `monitoring-workspace.read` | 读 | 读面族 | 读工程业务事实 | S2 | R6 与 monitoring-catalog 重复 |
| `monitoring-workspace.execute` | 写 | 动作命令族 | 冻结识别与评估输入 | S2 | 按命令 kind 细分：接入类归登记资料与监测 |
| `engineering-data.source-processing-read` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `engineering-data.source-processing-command` | 写 | 动作命令族 | 登记资料与监测 | S2 | 解析与清洗作业 |
| `engineering-workspace.revise` | 写 | 动作命令族 | 工程管理 | F6 | W6 与 project-workspace-access.execute 都能改空间范围；票据 20 在此新增工序分支 |
| `engineering-data.upload-source-file` | 写 | 动作命令族 | 登记资料与监测 | S2 | — |
| `engineering-data.source-ingestion` | 写 | 动作命令族 | 登记资料与监测 | S2 | — |
| `engineering-data.source-ingestion-read` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `engineering-data.source-import` | 写 | 动作命令族 | 登记资料与监测 | S2 | R7 与 material-imports 路径重复 |
| `engineering-data.source-import-read` | 读 | 读面族 | 读工程业务事实 | S2 | — |
| `engineering-data.source-document-read` | 读 | 读面族 | 读资料正文与原件 | S2 | R8 三套正文读取之一 |
| `engineering-workspace.read` | 读 | 读面族 | 读工程业务事实 | F6 | R5 与 context-read 重复 |
| `project-workspace-access.read` | 读 | 动作命令族读侧 | 工程管理 | F3 | — |
| `project-workspace-access.execute` | 写 | 动作命令族 | 工程管理 | F3 | W6 |

### 2.12 系统路由·派生（15 条）

| operationId | 读写 | 归位 | 归属 | 页面 | 备注 |
| --- | --- | --- | --- | --- | --- |
| `riskflow_source-original` | 读 | 读面族 | 读资料正文与原件 | S2 | R1 |
| `riskflow_login` | 骨架 | 骨架保留 | 认证 | 入口页 | 不属 26 个动作 |
| `riskflow_change-password` | 骨架 | 骨架保留 | 认证 | 入口页 | 不属 26 个动作 |
| `riskflow_logout` | 骨架 | 骨架保留 | 认证 | 入口页 | 不属 26 个动作 |
| `riskflow_introspect` | 骨架 | 骨架保留 | 认证 | 入口页 | 不属 26 个动作 |
| `riskflow_subscribe` | 读 | 读面族 | 读工程业务事实 | S3／S4／S9 | 运行进度订阅 |
| `riskflow_administration-identity` | 读 | 动作命令族读侧 | 系统管理 | F8 | — |
| `riskflow_administration-queries` | 读 | 动作命令族读侧 | 系统管理 | F8 | — |
| `riskflow_administration-commands` | 写 | 动作命令族 | 系统管理 | F8 | — |
| `riskflow_operations-queries` | 读 | 动作命令族读侧 | 系统管理 | F8 | 依赖注入位，未注入时端点不激活，界面如实呈现不可用 |
| `riskflow_workflow-management-query` | 读 | 动作命令族读侧 | 系统管理 | F8 | — |
| `riskflow_workflow-management-command` | 写 | 动作命令族 | 发布、停用与回滚（兼系统管理） | F8 | 现状只有发布与恢复默认，需补停用与回滚 |
| `riskflow_project-access` | 骨架 | 骨架保留（改返动作清单） | 入口 | 全局 | 不再返能力位（票据 24） |
| `riskflow_member-projects` | 骨架 | 骨架保留 | 入口 | 全局 | 不属 26 个动作 |
| `riskflow_openapi` | 骨架 | 骨架保留 | 文档 | — | 不属 26 个动作 |

## 3. 四条无 HTTP 路由的分支

这四条只在适配器内部作跨模块凭据，不产生 operationId。按票据 17 与 24 归入既有动作，不新增对外端点。

| 分支 | 归位 | 依据 |
| --- | --- | --- |
| `risk-assessment.read-input-snapshot` | 读工程业务事实 | 票据 17 边界项：评估输入快照读取并入读工程业务事实 |
| `review-audit.verify-knowledge-revision-approval` | 读审计与追溯 | 票据 17：两条 verify 批准验证并入读审计与追溯 |
| `review-audit.verify-calibration-suggestion-approval` | 读审计与追溯 | 同上 |
| `agent-task.read-failure-evidence` | 读工程业务事实 | 票据 17 边界项：助手任务失败证据读取并入读工程业务事实，操作员可读自己任务的失败原因 |

## 4. 新增命令清单

现状不存在、需在实施 change 里新增的命令：

| 新增命令 | 动作 | 依据 |
| --- | --- | --- |
| 四个审批点的批准与退回（识别验收、评分接受、处置采纳与关闭、校准批准） | 对应四个管理员动作 | 票据 24：现状没有对应命令 |
| 四个审批点提交对象的撤回与重提 | 操作员提交侧 | 票据 14、24 |
| 按单元启动识别（含多选单元、每单元一个独立运行） | 启动识别 | 票据 13（B3 缺口） |
| 启动前只读预检（返回每个单元的可启动性、缺什么资料、将读哪些段落） | 启动识别 | 票据 13 |
| 提交评分 | 执行评分 | 票据 24：现状只有内部 `prepare-scoring` 与复核页改判入口 |
| 提出处置建议 | 提出处置建议 | 票据 24：现状三段均由助手或引擎内部产生 |
| 回答业务问题、附记录、表示暂不清楚、提交识别结果修正 | 补充现场事实与修正 | 票据 16 |
| 公共风险机理发布、系统统一指标体系与评估方法的编制发布 | 系统级知识治理 | 票据 16 |
| 单元与工序录入（工程工作区命令族新增工序分支） | 工程管理 | 票据 20 |
| 工程工序与泛化工序的绑定候选采纳、改绑与撤销 | 工程管理 | 票据 21 |
| 段落与单元的绑定候选采纳与撤销 | 登记资料与监测 | 票据 22 |
| 监测序列与单元的绑定 | 登记资料与监测 | 票据 23 |
| 工作流包的停用与回滚 | 发布、停用与回滚 | 票据 09 R6：现状只有发布与恢复默认 |

另有三处只补入口、不新增命令：处置建议与校准建议的页面入口（S5）、助手取消任务的提交入口（S9）、评分与规则事实的提交入口（S4）。

## 5. 重复与形似面的处置

### 5.1 读面（R1–R9）

| 编号 | 重复对 | 处置 |
| --- | --- | --- |
| R1 | 原件读取两套（`source-original-read` 与 `riskflow_source-original`） | 归并为一，同属读资料正文与原件 |
| R2 | 「登记查询 + 取结果」两套（projection 两段式与 `read-result`） | 统一为一套两段式读面，归读工程业务事实 |
| R3 | 检索结果两套（`retrieval-result` 与三条内部检索 kind） | 保留 `retrieval-result`，三条 kind 转系统自动 |
| R4 | 复核任务读取两套（`queue-read` 与 `read`） | 复核任务取消，两条都删；审批对象读取由决定队列的新增读面承载 |
| R5 | 工程上下文两套（`context-read` 与 `engineering-workspace.read`） | 归并为一（空间列表与当前选中修订由同一面按参数区分），归读工程业务事实 |
| R6 | 监测序列读取两套（`monitoring-catalog` 与 `monitoring-workspace.read`） | 归并为一，并加单元过滤（票据 23） |
| R7 | 资料与材料导入两套（`material-imports` 与 `source-import`） | 按对象层级分开：公共库导入归系统管理，工程资料导入归登记资料与监测；路径与命名统一 |
| R8 | 正文读取三套（公共库原件、工程资料正文、读结果 kind） | 归入读资料正文与原件一族，族内保留公共库原件与工程资料正文两个端点 |
| R9 | 风险记录与评估记录读取形似 | 对象不同，不合并；命名统一到后端口径 |

### 5.2 写命令（W1–W6）

| 编号 | 重复对 | 处置 |
| --- | --- | --- |
| W1 | 发起评估两条命令（`workflow.start-run` 与 `assessment-preparation`） | `assessment-preparation` 归冻结识别与评估输入，`workflow.start-run` 转系统自动；「发起评估」由 `initial`／`reassessment`／`historical-backfill` 承载。接缝需在 design 阶段定，见 §7 |
| W2 | 材料写命令三套 | 按对象层级归入系统管理（公共库维护）、组装适用规则集（工程采用）与登记资料与监测（工程导入） |
| W3 | 校准写命令两套 | 同属批准校准；载荷的 `reviewDecisionRef` 前置改由审批点的决定记录承载（票据 09 冲突登记） |
| W4 | 处置建议三段加采纳 | `create-candidate`、`validate-and-record` 转内部步骤，`adopt-recommendation` 留采纳与关闭处置 |
| W5 | 评分三段 | `prepare-scoring` 转内部步骤，`accept-scoring` 与 `revise-scoring` 留接受或改判评分 |
| W6 | 工程工作区修订与空间范围修订都能改空间范围 | 都归工程管理；单元与工序录入在工程工作区命令族新增分支，授权侧空间只决定可见性（票据 20） |

## 6. 单元参数接线

票据 24 定：新增独立的单元参数（业务侧空间 + 工程侧工序），与信封里现有的授权范围 `requestedSpatialScopeRefs` 分开——授权范围继续只做可见性裁剪，单元参数表达业务范围。

| 类别 | 接线要求 |
| --- | --- |
| 写命令按单元落位 | 启动识别、冻结识别与评估输入、发起评估、执行评分、提出处置建议、登记执行与反馈、提交校准建议、补充现场事实与修正，以及四个审批动作 |
| 业务读面按单元过滤 | 识别运行与记录目录、评估读面、预警与处置读面、监测目录、投影查询与看板 |
| 按工程不按单元 | 资料目录与段落、治理对象、规则编制、成员与授权、系统管理 |
| 助手 | 读跨范围，写绑当前范围三元组 |

现状事实：查询侧硬编码空数组（`apps/web/src/api/client.ts:310`），命令侧默认空数组；80 条分支路由统一走带 `requestedSpatialScopeRefs` 的信封，42 条系统路由各自用契约本身、没有这个字段；多数读面契约支持范围但前端没传。重排时一并补齐。

## 7. 待定项的裁定（2026-12-11）

本表原先列出九处待定项，现已全部定论：

1. **`workflow.start-run` 与「发起评估」的接缝**：转为「发起评估」动作命令的内部步骤，不再对外暴露 operationId；对外由 `initial`／`reassessment`／`historical-backfill` 承载。
2. **`governance-read` 归属**：归读工程业务事实；系统级知识治理只管写，否则管理员读不到治理对象。
3. **`material-library.read` 归属**：归读资料正文与原件，与 `material-library.document` 同族。
4. **角色归属是否按对象层级细分**：不细分，角色 → 动作一张平表；系统级对象走「系统级知识治理」动作。
5. **四个审批点的命令形态**：每个审批点两条命令（批准、退回，退回必填理由），评分审批点另加改判（沿用 `revise-scoring`），操作员侧两条（撤回、重提）；载荷最小集为「审批对象引用 + 对象版本 + 理由」，沿用票据 14 的提交即冻结。
6. **`projection.subscribe`**：删除，运行进度订阅统一由 `riskflow_subscribe` 承载。
7. **`monitoring-workspace.execute` 细分**：接入类（导入、交付）归登记资料与监测；序列、快照与计算策略类归冻结识别与评估输入。
8. **39 条前端零调用端点**：按本表已落位的执行；需补页面入口的只有四处——按范围启动识别（S3）、处置建议与校准建议（S5）、评分与规则事实提交（S4）、助手取消任务（S9）。
9. **策略版本与对账键**：把策略版本移出 `authorizationScopeDigest`（摘要回到它自己注释写的「只含资源范围」口径），切换时接受一次性全量对账键失效；实施前取证是否有代码依赖策略版本触发失效。

**影响面更正。** 票据 24 记的是「worker 八处」，实测为 worker 5 个模块 27 处引用（`retrieval/projection-handler.ts` 12、`risk-flow/graph.ts` 3、`assessment/graph.ts` 4、`identification/graph/graph.ts` 3、`identification/graph/runtime.ts` 3、`project-rules/composition.ts` 2），全仓生产代码约 20 个文件、200 余处。摘要定义只有一处（`packages/core/src/retrieval/service.ts:98-114`），其余都是消费方，因此改动只在定义处。
## 8. 计数核对

| 归位 | 条数 |
| --- | --- |
| 动作命令族（写） | 47 |
| 动作命令族读侧 | 6 |
| 读面族 | 39 |
| 内部步骤 | 8 |
| 系统自动 | 9 |
| 删除 | 6 |
| 骨架保留 | 7 |
| **合计** | **122** |

覆盖校验：从摸底报告的路由目录章节程序化提取 122 个 operationId，与本表逐条比对，无遗漏、无多余、无重复。
