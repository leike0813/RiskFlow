# Implementation Plan
## 1. 实施基线与权威来源
9d96cb16，根目录 业务可用性复审-2026-12-23.md，编号一一映射。
## 2. 复用与接缝
沿设计 D-01 至 D-05 依次对应 IP-01 至 IP-05。
## 3. 代码变更映射
### IP-01 助手按实际运行回答并区分来源
web/agent-audit-and-operations-ui 场景 01、07、08。readAssistantFacts、runAssistantTurn、AssistantDialog 复用识别目录和任务详情，标明会话及资料，去重结果。
apps/api/src/assistant{,-read}.ts packages/core/src/model/assistant.ts apps/api/test/assistant{,-read}.test.ts packages/core/test/model/assistant.test.ts apps/web/src/agent/AssistantDialog.tsx apps/web/test/assistant-dialog.test.tsx
### IP-02 全工程待决定数量与现行队列一致
web/risk-overview-dashboard 场景 02。readDashboard、RiskOverviewPage 统计当前待决状态并验证历史任务隔离。
packages/adapters/src/review-audit/postgres-review-queue-read.ts packages/adapters/test/review-audit/postgres-review-{queue-read,audit-adapter}.test.ts apps/web/src/pages/RiskOverviewPage.tsx apps/web/test/browser/agent-audit-operations.spec.ts
### IP-03 明确区分待办对象、审批与证据
web/agent-audit-and-operations-ui 场景 04、05、06、13。TodoPanel、ApprovalBody、ReviewOverlay 从当前页取得对象摘要，优先业务说明与证据入口，复用技术详情。
apps/web/src/{shell/dock/TodoPanel,shell/ReviewOverlay,pages/ReviewDetailPage,pages/ReviewQueueSection,pages/AuditLogPage}.tsx packages/adapters/src/review-audit/postgres-review-audit-read.ts packages/contracts/src/ports/index.ts packages/core/src/review-audit/ui-read.ts apps/web/src/api/agentAuditOperations.ts apps/web/test/browser/{identification-review,search-dock,page-migration}.spec.ts
补充实际接线。apps/web/src/app/App.tsx、shell/AppShell.css（同一 src 下）处理独立地址返回与待办预览。pages/{responseShared,ResponseCalibrationSection,IndicatorConfigurationPage,knowledgeShared}.tsx 复用单元名称、监测指标名。packages/adapters/src/identification/read/postgres-risk-identification-read.ts、packages/adapters/test/identification/postgres-risk-identification-read.test.ts 依照当前组的已登记修订及原组证据投影，apps/web/src/api/operations.ts 现有 schema 自动解析。apps/web/test/ssr-shells.test.tsx 检查字段差异和简洁视图。
scripts/deployment/composition/api-ports.mjs 将当前识别读端口提供给审批读适配器，复用同页摘要，完整部署和只读宿主缺失能力时保留按需读取。
packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts 复用预警目录的当页评估摘要，packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts 验证待办分页和授权。
### IP-04 办理范围与可读布局
web/engineering-and-knowledge-ui 场景 03、09、10、11、12。ManualChecks、DocumentWorkspace、ProjectMembersPage 和既有表格按可用宽度适配，复用原件返回。
apps/web/src/pages/{project/ProjectMembershipForm,ResponseExecutionSection,project/ProjectMembersPage,DocumentWorkspace,IdentificationRunPage,identification/ManualChecks,OverviewUnitDrawer,WarningCenterPage}.tsx apps/web/src/pages/{DocumentWorkspace,ReviewQueueSection,ReviewDetailPage,WarningCenterPage}.css apps/web/src/pages/documents/DocumentLibraryPane.tsx apps/web/test/{document-workspace,identification-scope,ssr-shells}.test.tsx
apps/web/src/pages/SourceDocumentContent.css 移除高亮段向外伸出的负边距，避免窄栏阅读产生横向滚动。
### IP-05 精简页面说明并保留可恢复动作
web/assessment-warning-and-response-ui 场景 14、15、16。LoginPage、PendingAssessmentPage、QualityPage 与报告保留业务结果和下一步，移除读取细节。
apps/web/src/pages/LoginPage.css apps/web/src/pages/{LoginPage,PendingAssessmentPage,IdentificationRunsPage,ReportExportPage}.tsx apps/web/src/quality/QualityPage.tsx apps/web/test/{quality,assessment-scope}.test.tsx apps/web/test/report-preview.test.ts
## 4. 调用与副作用顺序
授权后取精确范围、业务记录再显示。IP-02 看板同时承载 03、16，IP-04 预警承载 16。
## 5. Schema、状态与持久化落实
设计中的有界只读接线，不改存量事实。
## 6. 验收证据矩阵
各 IP 按同号场景用 pnpm exec vitest run 执行对应测试，浏览器走查按复审报告同号步骤执行。pnpm typecheck 和严格校验整合验证。
## 7. 文件清单与升级条件
上列花括号为同目录展开。权限与写命令变化另定。
