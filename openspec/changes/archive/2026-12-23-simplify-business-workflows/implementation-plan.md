# 施工图

基线 d89c06969d8226c7d23e75aead0a37f465fbbdb9，已有助手工作树修改，增量接入不覆盖。各组列出允许调整的生产入口与验证范围，已有能力直接复用。主实施者管理共享契约、验收宿主和有交叉的文件，各辅助任务仅改明确分配的独占文件。进度同步根目录《业务可用性修复方案》。统一 pnpm typecheck 和 pnpm test:browser，审查真实接线及恢复。

## IP-01 核查前辨认适用依据并按原任务续办

web/identification-and-review-ui，场景 01 02。从 ManualChecks、SourceEvidencePicker、createDeploymentManualRuleCheckValidatorV2 按 D-01 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） pages/identification/ManualChecks.tsx pages/IdentificationRunPage.css pages/IdentificationRunPage.tsx pages/ResponseExecutionSection.tsx api/operations.ts api/errors.ts api/projectRules.ts components/ConfirmButton.tsx
关联文件 packages/contracts/src/ports/index.ts packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts packages/adapters/src/materials/postgres-material-store.ts packages/adapters/src/project-rules/postgres-project-rule-store.ts scripts/deployment/composition/project-rules.mjs scripts/deployment/composition.test.mjs apps/api/src/http.ts apps/web/src/api/client.ts apps/web/src/api/http.ts apps/web/src/pages/identificationShared.tsx apps/web/src/pages/responseShared.tsx apps/web/src/pages/WarningTaskPage.tsx apps/web/src/pages/ResponseTasksPage.tsx packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts packages/adapters/test/project-rules/postgres-project-rule-store.test.ts apps/web/test/browser/business-server.mjs
回归范围（apps/web/test/） identification-scope.test.tsx browser/identification-review.spec.ts
验证 pnpm exec vitest run apps/web/test/identification-scope.test.tsx，浏览器按关联 spec 执行。

## IP-02 在风险与措施范围内办理评估与处置

web/assessment-warning-and-response-ui，场景 03 04 05 09 10 13 19。从 PendingAssessmentPage、AssessmentStartSection、WarningCenterPage、ExecutionContent 按 D-02 和根目录《业务可用性修复方案》同号条目的修复与验收执行。05 共用选择器由 IP-01 负责。
Web 范围（apps/web/src/） pages/PendingAssessmentPage.tsx pages/AssessmentStartSection.tsx pages/WarningCenterPage.tsx pages/WarningTaskPage.tsx pages/ResponseFeedbackSection.tsx pages/assessmentShared.tsx pages/assessmentResponseShared.tsx pages/responseShared.tsx
关联文件 apps/web/src/api/operations.ts  apps/web/src/pages/AssessmentRunPage.tsx apps/web/src/pages/AssessmentRecordPage.tsx
回归范围（apps/web/test/） assessment-scope.test.tsx response-mainline-paging.test.tsx browser/assessment-warning-response.spec.ts
验证 pnpm exec vitest run apps/web/test/assessment-scope.test.tsx apps/web/test/response-mainline-paging.test.tsx，浏览器按关联 spec 执行。

## IP-03 资料与工序按动作准备并保留逐份差异

web/engineering-and-knowledge-ui，场景 07 08 20 21 25。从 DocumentWorkspace、MonitoringImport、ProjectRuleCompilationPage、pageAddressTable 按 D-02 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） pages/DocumentWorkspace.tsx api/documentWorkspace.ts api/engineeringWorkspace.ts pages/MaterialLibraryPage.tsx pages/MonitoringImport.tsx pages/ProjectRuleCompilationPage.tsx app/pageAddressTable.ts app/App.tsx api/sourceUpload.ts pages/documents/DocumentLibraryPane.tsx pages/project/SourceProcessingActions.tsx
关联文件 apps/web/src/api/monitoringWorkspace.ts apps/web/src/api/projectRules.ts apps/web/src/api/materials.ts apps/web/src/app/business-routes.ts apps/web/src/pages/documents/DocumentReaderPane.tsx
回归范围（apps/web/test/） document-workspace.test.tsx project-rule-compilation.test.tsx business-routes.test.ts browser/engineering-workspace.spec.ts browser/page-migration.spec.ts browser/read-only.spec.ts
验证 pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/project-rule-compilation.test.tsx apps/web/test/business-routes.test.ts，浏览器按关联 spec 执行。

## IP-04 按授权办理成员和决定并恢复工作

web/agent-audit-and-operations-ui，场景 14 15 22 23。从 scopeLabel、MembershipForm、ReviewQueueSection、LoginPage、HealthPage 按 D-03 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） pages/ops/AccessPage.tsx pages/ops/HealthPage.tsx pages/LoginPage.tsx pages/project/ProjectOpeningForm.tsx pages/ReviewQueueSection.tsx pages/ReviewDetailPage.tsx api/agentAuditOperations.ts
关联文件 packages/adapters/src/evaluation-units/unit-placement.ts packages/contracts/src/ports/index.ts packages/core/src/access/administration.ts packages/adapters/src/review-audit/postgres-review-audit-read.ts packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts packages/contracts/src/engineering-workspace/index.ts packages/adapters/src/auth/postgres-local-identity-access.ts packages/adapters/src/review-audit/postgres-review-queue-read.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/adapters/test/review-audit/postgres-review-queue-read.test.ts apps/web/src/api/operations.ts apps/web/src/pages/ops/opsShared.tsx
回归范围（apps/web/test/） ssr-shells.test.tsx browser/agent-audit-operations.spec.ts browser/identification-review.spec.ts browser/page-migration.spec.ts
验证 pnpm exec vitest run apps/web/test/ssr-shells.test.tsx，浏览器按关联 spec 执行。

## IP-05 助手按真实事项定位与比较

web/agent-audit-and-operations-ui，场景 06 17。从 AgentWorkbenchPage、readAssistantWaiting 按 D-04 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） main.tsx pages/AgentWorkbenchPage.tsx pages/AgentWorkbenchPage.css agent/AssistantDialog.tsx
登录深链首读按工程稳定挂载，授权就绪再开放助手。核对慢请求单在途及切工程取消。
关联文件 apps/web/src/shell/dock/TodoPanel.tsx apps/web/test/response-risk-mainline.test.ts apps/api/src/assistant-read.ts apps/api/src/assistant.ts scripts/deployment/composition/assistant-read.mjs packages/contracts/src/assistant.ts apps/web/src/api/assistant.ts apps/web/src/agent/AgentDock.tsx scripts/deployment/assistant.test.mjs
回归范围（apps/web/test/） assistant-dialog.test.tsx assistant-session.test.tsx browser/search-dock.spec.ts browser/search-dock-native-zoom.mjs browser/page-migration.spec.ts browser/business-server.mjs（返回已有编制任务引用，按精确版本核对取消结果）
验证 pnpm exec vitest run apps/web/test/assistant-dialog.test.tsx apps/web/test/assistant-session.test.tsx，浏览器按关联 spec 执行。

## IP-06 按明确对象打开知识和工程记录

web/engineering-and-knowledge-ui，场景 16 18 26。从 GovernanceGroupNav、GovernanceWorkspacePage、ProjectContextPage、knowledgeShared 按 D-03 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） pages/governanceGroups.ts pages/GovernanceGroupNav.tsx pages/GovernanceWorkspacePage.tsx pages/project/ProjectContextPage.tsx pages/knowledgeShared.tsx pages/RetrievalResultPage.tsx
关联文件 packages/contracts/src/ports/index.ts apps/web/src/api/operations.ts packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts
回归范围（apps/web/test/） governance-groups.test.ts scope-units.test.tsx browser/read-only.spec.ts
验证 pnpm exec vitest run apps/web/test/governance-groups.test.ts apps/web/test/scope-units.test.tsx，浏览器按关联 spec 执行。

## IP-07 看板和结果页面区分业务范围与空态

web/risk-overview-dashboard，场景 24。从 RiskOverviewPage、QualityPage 按 D-03 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） shared/page-shells/PageFrame.tsx pages/RiskOverviewPage.tsx quality/QualityPage.tsx pages/ResponseTasksPage.tsx components/PageStateView.tsx
关联文件 apps/web/src/pages/ResponseTasksPage.tsx
回归范围（apps/web/test/） quality.test.tsx view-mode.test.tsx
验证 pnpm exec vitest run apps/web/test/quality.test.tsx apps/web/test/view-mode.test.tsx，浏览器按关联 spec 执行。

## IP-08 按业务对象导出和追溯

web/agent-audit-and-operations-ui，场景 11 12。从 ReportExportPage、AuditLogPage 按 D-03 和根目录《业务可用性修复方案》同号条目的修复与验收执行。
Web 范围（apps/web/src/） pages/ReportExportPage.tsx pages/AuditLogPage.tsx pages/ReportExportPage.css
关联文件 apps/web/src/api/agentAuditOperations.ts packages/core/src/review-audit/ui-read.ts packages/adapters/src/review-audit/postgres-review-audit-read.ts packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts
回归范围（apps/web/test/） report-preview.test.ts trace-inspector.test.tsx
验证 pnpm exec vitest run apps/web/test/report-preview.test.ts apps/web/test/trace-inspector.test.tsx，浏览器按关联 spec 执行。
