# Implementation Plan

## 1. 实施基线与权威来源

基线 220d486b7ba25c6786b7586e1501357a411f07ad，保留 ui-01～05 未提交验收改动。依据本变更 SD-A1、主规格、ui-05、减负归档及本次设计。

## 2. 复用与接缝

Web 路径相对 apps/web/src，浏览器文件相对 apps/web/test/browser。沿用服务端授权、正式目录、现有确认和审计。表中顺序对应 tasks 同号条目。

## 3. 代码变更映射

| IP-ID | 决策与场景 | 文件 | 动作与验收 |
|---|---|---|---|
| IP-01 | D-01 SD-A-S03 | `main.tsx、app/App.tsx、shell/AppShell.tsx、pages/ops/{opsShared,HealthPage,AccessPage,ModelVersionsPage,WorkflowManagementPage}.tsx` | 复用 systemAdministrator，删除重复身份读取及卡片，保留重试与拒权 |
| IP-02 | D-02 RA-S1 | `pages/{PendingAssessmentPage,AssessmentStartSection,assessmentShared}.tsx、api/context.ts、app/App.tsx` | 单元范围驱动候选、版本和重置，取消页面空间选择 |
| IP-03 | D-04 RA-S1 | `packages/core/{src/assessment-config/{schema,service},test/assessment-config/assessment-config.test}.ts` | 统一 resolveConfigurationSet 权限及拒绝分类 |
| IP-04 | D-01 IF-S11/12 | `api/http.ts、main.tsx、app/App.tsx` | 主动退出无回跳，被动失效恢复深链 |
| IP-05 | D-03 SD-A-S04 | `agent/AgentTaskProvider.tsx、pages/AgentWorkbenchPage.tsx` | openTask 选中任务不可被默认项替代 |
| IP-06 | D-02 工程成员 | `pages/project/{ProjectMembershipForm,ProjectMembersPage}.tsx` | 复用 scopeLabel，保全精确空间引用 |
| IP-07 | D-03 运行事实 | `agent/AgentTaskContent.tsx、pages/RuleFactsReview.tsx、business-server.mjs`、`packages/adapters/{src/agent-runtime/postgres-agent-task-adapter.ts,test/agent-runtime/postgres-agent-task-adapter.test.ts}` | 按 prepareCandidateWait 区分修订与缺项，按父工件来源重新授权，撤权不推进，原任务沿用原预算续办 |
| IP-08 | D-05 SD-A-S02/03/04 与 RI/RA | `全部浏览器 *.spec.ts、business-login.ts、关联 apps/web/test 单测与 ui-refactor-native-zoom.mjs、packages/adapters/test/{engineering-data/engineering-workspace,materials/material-domain-benchmark,warning/postgres-warning-lifecycle-adapter}.test.ts` | 定向对象与行为断言，保留零写、撤权与历史证据 |
| IP-09 | D-05 RA-S1 | `apps/web/src/pages/{AuditLogPage,DocumentWorkspace}.tsx、apps/web/test/document-workspace.test.tsx、business-server.mjs、新增 business-assessment.ts、评估及搜索、UI 恢复、风险等级 spec` | 复用 startAssessment 与 unitParams，拆除全局无关准备，复核搜索按原版本补全活动引用，登记复用草稿正文并读回正式版本 |
| IP-10 | D-05 RA-S2 | `assessment-warning-response.spec.ts、business-server.mjs、既有风险评估目录集成测试` | 分页与详情重试分离，保留真实页外对象 |
| IP-11 | D-04 RI-S6 | `apps/worker/test/identification/graph/{fixture,runtime.test}.ts、packages/adapters/{src,test}/identification/candidate-finalization/postgres-risk-candidate-adapter*.ts` | 去除 acceptanceSuffixFor，核验并发一次插入及重放 |
| IP-12 | D-05 整合 | `ui-refactor-acceptance-report.md、ui-01 至 ui-05 delivery.md、ui-05 tasks.md、本变更 tasks.md` | 按用例去重记录实际结果，独立保存证据 |

## 4. 调用与副作用顺序

恢复会话后读取身份及范围，再按对象读取原事实。取消与失效零写，确认后同身份重试。事务失败回滚，权限拒绝只影响所属动作。

## 5. Schema、状态与持久化落实

D-01～04 沿用现有分支权限、任务等待联合类型和命令回执。无迁移或新增持久状态。

## 6. 验收证据矩阵

IP-09 验收扩展（2026-12-21）。依照 `platform/http-command-query-sse-shell` 的“合法长游标续页”和已归档 `simplify-trusted-business-flows` D-05，在 `packages/core/src/review-audit/ui-read.ts` 和 `packages/contracts/src/ports/index.ts` 去掉复核审计请求、活动页和决定队列页多余的游标长度限制。保留非空、页大小、HTTP 体积、授权、时点和筛选绑定。用 `packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts` 的长标识活动验证结果序列化和续页，按原 HTTP 请求复测。

各行使用 tasks 所列命令。合成样本，待甲方复核。浏览器使用正式迁移、Cookie 和生产构建。IP-12 另跑既有原生缩放脚本，三窗两档，核对缺陷及业务状态。

## 7. 文件清单与升级条件

上表限定各模块所有权。超出范围的公共接口、数据迁移或依赖变动须升级。保持原始日志和取证。

## 8. 验收 Agent 授权与限定审计

范围内回归按上表修复，重点检查管理撤权、注销、事务重放和任务切换。不以静态证据代替实机。
