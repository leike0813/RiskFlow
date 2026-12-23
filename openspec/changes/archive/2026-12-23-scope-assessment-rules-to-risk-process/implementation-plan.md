# Implementation Plan

## 1. 实施基线与权威来源

b0bb077d67317ae93f9593d139f9f13394d41fb5，risk-assessment/engine RA-MR01 及本次增量。

## 2. 复用与接缝

复用部署原 readRiskMechanisms 的 record-read，原 prepareRuntimeSnapshot 按 releaseRef 核权。

## 3. 代码变更映射

IP-01 评估以风险节点限定工程规则的三个场景，D-01、D-02。scripts/deployment/composition/assessment.mjs 的 createAssessmentGovernedInputProviderV1.prepare 筛选当前发布，组装处共用精确风险读取。scripts/deployment/assessment-composition.test.mjs 扩展已有评估准备样本。

## 4. 调用与副作用顺序

A2 未冻结 → 核权读风险 → 当前候选按区段、节点和范围匹配 → 唯一才创建原清单 → 原事务冻结。冲突与拒绝不写清单。

## 5. Schema、状态与持久化落实

无变更，沿用 A2 knowledge 等待和原恢复命令。

## 6. 验收证据矩阵

IP-01 用 pnpm exec vitest run scripts/deployment/assessment-composition.test.mjs 验证相邻节点、真冲突、错版、外部事件。IP-02 用 Chrome 对原等待续办，若失败终态已落库，保留失败并以相同风险重现等待后在该运行恢复。

## 7. 文件清单与升级条件

范围包括 §3、下列 IP-02 接线及 change 文档。需要新接口时单列决策。

IP-02 原评估等待续办。apps/api/src/http.ts 仅开放 D-03 的准备原因，scripts/deployment/composition/api-ports.mjs 注入原 workflow，apps/web/src/api/operations.ts 使用命名路径。apps/api/test/http-shell.test.ts 验证合法等待、其他原因与通用控制隔离，apps/web/test/browser/assessment-warning-response.spec.ts 同步请求。apps/api/src/assistant-read.ts 与 apps/web/src/{pages/assessmentShared.tsx,agent/AssistantDialog.tsx} 复用 packages/contracts/src/assistant.ts 缺项标签，apps/api/test/assistant-read.test.ts 复核。

IP-02 apps/api/src/app.ts 在授权前从 api-ports.mjs 按原运行登记单元解析当前区段。scripts/deployment/composition/assistant-read.mjs 与 scripts/deployment/assistant.test.mjs 核对运行末态，避免过期等待。

IP-02 apps/web/src/pages/AssessmentRunPage.tsx 按确认窗口生命周期暂停和恢复轮询，避免慢请求期间卸载提交中的窗口。
