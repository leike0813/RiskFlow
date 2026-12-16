# 动作清单精简：把 84 条分支压成一份两栏动作清单

Type: grilling
Status: resolved
Blocked by: 07

## Question

旧模型有 32 个能力位、84 条分支：两个能力没有任何分支，入口资格（待办、仪表盘、搜索）伪装成动作，四个角色里三个的独有分支只有两三条。用户要求按奥卡姆剃刀大幅重做具体操作，权限模型已由票据 07 定为管理员全量加操作员禁令。

需要决定：目标动作清单的规模与形态；哪些动作整体删除（复核任务相关、入口资格、内嵌工作流与运行内部检索）；哪些动作合并（识别收口三条、评估准备三条、处置记录十条、读面八条）；读权限是否合并为读工程业务事实、读资料正文与原件、导出报告三类；每个动作归属管理员还是操作员。

硬约束不能砍：端到端追溯链、审计日志、识别专利 RI-S1～RI-S6 与评估专利 RA-S1～RA-S7 的可识别对应、P/C 与风险矩阵的确定性计算。

产出是一份两栏动作清单（管理员与操作员），足以支撑后续 OpenSpec change 改写授权规格与各域命令。

## Answer

**形态。** 84 条分支压成 24 个动作；取消 32 个能力位与「能力 → 分支」两层，服务端按动作直接判权。

**操作员动作（13 个）**

| 动作 | 合并自 |
| --- | --- |
| 登记资料与监测 | register-source-delivery、register-monitoring-batch、register-external-risk-event |
| 冻结识别与评估输入 | identification-preparation、complete-identification-preparation、assessment-preparation、monitoring-snapshot |
| 启动识别 | plan、assemble-and-infer、repair-and-validate |
| 发起评估 | initial、reassessment、historical-backfill |
| 执行评分 | evaluate、prepare-scoring |
| 提出处置建议 | open、create-candidate、validate-and-record |
| 登记执行与反馈 | record-execution、record-feedback |
| 提交校准建议 | create-calibration-suggestion |
| 读工程业务事实 | 工程上下文与目录、识别运行与记录、评估、预警、知识与检索结果、投影与助手任务等约 20 条读分支 |
| 读资料正文与原件 | source-original-read、source-segments、evidence-access（仍受来源授权约束） |
| 导出报告 | export、report-read |
| 发起、继续与取消助手任务 | start-task、resume-task、cancel-task |
| 确认助手写命令 | confirm-command |

**管理员动作（11 个）**

| 动作 | 合并自 |
| --- | --- |
| 验收识别结果 | accept-groups |
| 接受或改判评分 | accept-scoring、revise-scoring |
| 确认预警 | acknowledge |
| 采纳与关闭处置 | adopt-recommendation、close-task |
| 批准校准 | calibration-review-outcome、calibration-governance-draft |
| 提交规则与知识修订 | submit-revision、request-review |
| 发布、停用与回滚 | publish-approved-release、deactivate-release、rollback-by-new-release |
| 组装适用规则集 | assemble-applicable-rule-set |
| 读审计与追溯 | trace、review-audit.read、两条 verify 批准验证 |
| 工程管理 | 成员修订、空间范围创建与修订、来源授权（现属项目经理动作表） |
| 系统管理 | 账号创建与停用、密码重置、工程开通与暂停、公共资料维护（现属系统动作表，含两个悬空能力位） |

**删除或转为系统自动**

- 入口资格伪动作 3 条删除：review-todo.read、projection.dashboard-read、projection.search。入口是否呈现改由读权限推导。
- 复核任务 3 条删除：request-review、decide-review、queue-read，由操作员提交与管理员审批取代。
- 内嵌工作流 3 条转系统自动：workflow 的 start、resume、cancel。
- 运行内部检索 3 条转系统自动：hybrid-evidence、relationship-context、measure-candidates。
- 运行内部收口 2 条转系统自动：merge-run-candidates、route-acceptance。
- 计算偏差 1 条转系统自动：calculate-deviation。

**读权限三类。** 读工程业务事实、读资料正文与原件、导出报告。读审计与追溯是第四个读动作，管理员专属。

**边界项。** 评估输入快照读取并入读工程业务事实；助手任务失败证据读取并入读工程业务事实，操作员可读自己任务的失败原因，实施时如需收紧再调整。

**后续。** 审批的对象版本与状态机归票据 14。各域命令与读面在 24 个动作下的具体接口形态、判权接缝从分支改为动作的改造，都属于后续 OpenSpec change。本结论改动已归档规格中的授权模型、能力枚举、分支表与复核任务相关 Requirement。

**票据 09 注记。** 本清单经票据 16 补充后为 26 个动作（操作员 14、管理员 12）；票据 09 的必要标准按 26 个动作口径判定。

**票据 24 补充注记（2026-12-11）。**本票留下的「各域命令与读面在动作下的接口形态」已由[26 个动作下各域命令与读面的接口形态](24-action-command-read-surface-shape.md)定：动作是命名与判权的唯一单位，写命令收敛成 26 个动作的命令族，读面按四类读权限归并成四族，能力位与分支表退场。

