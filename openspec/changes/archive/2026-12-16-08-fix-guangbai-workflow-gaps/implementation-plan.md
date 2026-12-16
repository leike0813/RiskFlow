# Implementation Plan

## 1. 实施基线与权威来源

189e76757785a8ca3a9bb8648c531a00844b22bc。以本 change 的五份 delta、D-01～06 与同名主规格为准。行号均指 artifacts/acceptance-2026-12-14/引导缺口清单.md，另含副本 README 和原批网页抽查。无依赖变化。以下 W 为 apps/web/src，P 为 W/pages，T 为 apps/web/test。文件组包括同名现有样式。

## 2. 复用与接缝

| IP-ID | 复用 | 保持唯一的事实 |
|---|---|---|
| IP-01 | ProjectNavigationGroups、ScopeBindings、工程上下文 | 已选对象和权限 |
| IP-02 | SourceProcessingActions、DocumentWorkspace | 解析及清洗任务状态 |
| IP-03 | MonitoringImport、SourceIngestionReview | 导入计划与测点身份 |
| IP-04 | ProjectRuleCompilationPage、RuleSetsPage、knowledgeShared | 发布状态与来源 |
| IP-05 | KnowledgeDraftPayloadSchema、prepareKnowledgeDraft | baseReleaseRef |
| IP-06 | readUnitRun、inspectUnit、unitPreflight、startUnit、prepareRuleCompilation | 核查清单与父运行等待 |
| IP-07 | AssessmentStartSection、prepareStartAssessment、engineering-data 命令 | 已登记外部事实及准备 |
| IP-08 | 处置与审批命令回执、原运行及反馈详情 | 已保存决定及后续错误 |
| IP-09 | 原批界面抽查及历史修复 | 保留 07 原判 |

## 3. 代码变更映射

| IP-ID / Task | Requirement / Scenario | 文件及动作 | 行号与约束 |
|---|---|---|---|
| IP-01 1.1 | 工程准备和绑定显示真实选择 / 从空工程准备到绑定 | P/scope/{ScopeBindings,ScopeUnitsPage,SpatialScopeUnits}.tsx、P/project/{ProjectContextPage,ProjectMembersPage,ProjectNavigationGroups}.tsx 增加导航、缺项、同一选择名称与摘要 | 3、17、33～34、39～42、46、73，D-01 |
| IP-02 1.2 | 登记与清洗区分处理阶段 / 已解析或任务失败 | P/DocumentWorkspace.tsx、P/project/{IngestionFacts,IngestionPage,SourceProcessingActions}.tsx、P/documents/{DocumentReaderPane,DocumentLibraryPane}.tsx 按解析、登记及清洗状态更新操作 | 13～14、25～27、35、67、71，D-01 |
| IP-03 1.3 | 同类测点一次设置并逐项核对 / 一表多点与混合资料、整理确认及导入完成 | P/{MonitoringImport,MonitoringDetailPage,SourceIngestionReview}.tsx、W/api/sourceIngestion.ts，复用组编辑、回读样本和已确认状态 | 3、28～32、53～54、57、74，D-02 |
| IP-04 1.4 | 知识与规则按可用输入和当前修订呈现 / 草稿复核至发布、读取和定位治理依据 | P/{ProjectRuleCompilationPage,RuleSetsPage,knowledgeShared,MechanismLibraryPage}.tsx、W/api/projectRules.ts，按当前修订提供来源、条款、发布入口及终态 | 11～12、15～16、19～24、36、55、77，D-03 |
| IP-05 2.1 | 工程配置修订引用原发布 / 修订已发布配置 | P/AssessmentConfigurationImport.tsx、W/api/operations.ts、apps/api/src/{app,http}.ts，透传已有版本 | 5，D-03 |
| IP-06 2.2 | 识别按实际准备与核查等待继续 / 预检与来源不一致、核查并继续原任务；核查与续办使用授权运行事实 / 提交核查或恢复流程 | packages/contracts/src/{ports,project-rules}/index.ts、packages/adapters/src/{engineering-data/context-source/postgres-engineering-context-source-registry,identification/read/postgres-risk-identification-read,project-rules/postgres-project-rule-store}.ts、apps/worker/src/risk-flow/runtime.ts、scripts/deployment/{start,composition/api-ports,composition/risk-flow,composition/identification}.mjs、apps/api/src/{app,http}.ts、W/api/operations.ts、P/{IdentificationRunPage,identification/UnitIdentificationControls,identification/ManualChecks}.tsx，显示冻结项、登记依据并沿实际等待恢复 | 3、5、18、64、68～70、72、75～76，D-04 |
| IP-07 2.3 | 评估入口保留业务范围及证据 / 登记及选择评估依据 | P/{AssessmentStartSection,AssessmentSourceFields,PendingAssessmentPage,ExternalEventImport}.tsx、W/components/FrozenEvidenceLink.tsx、W/api/operations.ts、apps/api/src/{app,http}.ts、scripts/deployment/composition/api-ports.mjs，导入事实工件并按选择确认启动 | 59～61、65，D-05 |
| IP-08 2.4 | 评估与后续处理分别展示 / 后续步骤受阻 | P/{AssessmentRunPage,AssessmentScoringReview,ResponseRecommendationSection,ResponseFeedbackSection,ResponseExecutionSection,ResponseForecastSection,assessmentResponseShared}.tsx、W/api/operations.ts、apps/api/src/{app,http}.ts、scripts/deployment/{start,composition/api-ports,composition/risk-flow}.mjs、apps/worker/src/risk-flow/runtime.ts，核实回执与后续等待、补齐下一步 | 3、5、56、62～63、66，D-05 |
| IP-09 3.1 | 全部，含首次开通与六项抽查 | 原有页面与测试复验，verification.md 记载既有修复和复验差异 | 7、37～38、43～45、47～52、58 及上列全部，D-06 |

## 4. 调用与副作用顺序

先检查工程、权限和当前选择，预览只读，用户确认后才发送写命令。先存工件再登记业务，业务事实、回执、审计和事件仍在原事务。续办使用原等待版本，过期重新读取。后续执行和界面刷新不覆盖原回执。未提交错误仍走现有错误处理。

## 5. Schema、状态与持久化落实

IP-05 复用已有修订载荷。IP-06 为单元状态及预检扩展可选投影和续办选择，保留原知识等待。IP-07 复用 ExternalRiskEventFactsArtifactV1Schema 与原精确命令。其余沿用原读模型，按关联状态处理，无新增状态表、迁移或权限。

## 6. 验收证据矩阵

执行 pnpm exec vitest run 加下列文件。浏览器按 pnpm test:browser 加 T/browser/ 下相关 spec。场景对应第三节同 ID。

| IP-ID | 测试与条件 | 断言 |
|---|---|---|
| IP-01 | T/{engineering-bindings,scope-units}.test.tsx，空工程和已绑定单元 | 导航、选择、摘要 |
| IP-02 | T/{document-workspace,source-ingestion}.test.tsx，已解析和失败 | 不重复登记或误确认 |
| IP-03 | T/source-ingestion.test.tsx，多点混合 | 复用、排除与独立身份 |
| IP-04 | T/{project-rule-compilation.test.tsx,governance-groups.test.ts}，候选至发布 | 受限来源和发布状态 |
| IP-05 | apps/api/test/http-shell.test.ts、T/governance-groups.test.ts，首版与修订 | 原发布引用不丢 |
| IP-06 | T/identification-scope.test.tsx、apps/worker/test/risk-flow/runtime.test.ts、packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts、packages/contracts/test/module-interfaces-events-workflows.test.ts，原等待与过期选择 | 续办身份及授权 |
| IP-07 | T/assessment-scope.test.tsx、apps/api/test/http-shell.test.ts，外部事实 | 来源切换和确认时点 |
| IP-08 | T/{response-mainline-paging.test.tsx,response-risk-mainline.test.ts,assessment-scope.test.tsx}、apps/api/test/http-shell.test.ts，后续失败 | 保留决定、提示继续 |
| IP-09 | T/{confirmation.test.ts,ssr-shells.test.tsx}、T/browser/{engineering-workspace,assessment-warning-response,identification-review,simplified-workflow-acceptance}.spec.ts，生产构建与隔离数据 | 区分组件、服务及实机结果，按实际证据记录 |

## 7. 文件清单与升级条件

仅限上述文件及其必要同模块直接调用点、契约导出和对应测试夹具。新增 ManualChecks、ExternalEventImport 仅在独立表单需要时使用。保护原始证据、无关改动与锁文件。若需新权限、持久化结构或改变审批规则，先补设计。

直接接线补充如下。IP-02 核对 source-processing.ts 的 readPreparationTask 及其部署实现。IP-05/07 使用 T/api-client-openapi.test.ts 和 scripts/deployment/start.mjs 的现有授权工件写入。IP-06 包括 W/api/unitIdentification.ts、同目录 unit-preparation.ts、packages/core/src/project-rules/service.ts 和 scripts/deployment/composition/project-rules.mjs，复用匹配及证据解析。IP-08 的后续启动实际发生于 packages/core/src/human-decision-feedback/service.ts，复用 packages/contracts/src/ports/index.ts 的 WarningResponseRecordSuccessV1Schema、W/api/operations.ts 的 sendApproval、sendRecommendationSubmission 和 sendResponseFeedback，以及对应审批页。追加 node_modules/.bin/vitest run packages/adapters/test/human-decision-feedback 和受影响调用点的测试。包管理器尝试重装时改用 node_modules/.bin 的本地工具。

IP-01 包括同账号同工程区段的草稿恢复。IP-02/04 的原件与机理定位涉及 W/components/EvidenceDrawer.tsx 和 P/MechanismLibraryPage.tsx。IP-06 复用 P/ResponseExecutionSection.tsx 的资料段选择器，补 packages/adapters/test/project-rules/postgres-project-rule-store.test.ts。IP-07 工程文件证据定位 / 打开评估或监测的文件证据，修改 W/components/EvidenceLink.tsx 的 FrozenEvidenceLink、packages/contracts/src/engineering-workspace/document-workspace.ts 的 SourceDocumentQueryV1Schema 与结果、packages/adapters/src/engineering-data/context-source/source-document-reader.ts 和同路径 test 下的 source-document-reader.test.ts，验证可读、异原件拒绝。IP-08 包括 P/ReviewQueueSection.tsx 的批量回执。IP-09 同步 T/browser/business-server.mjs 与评估测试的生产命令和当前页面入口。

IP-01 补 P/project/ProjectContextPage.tsx 与 projectNavigation.ts 的草稿定位。IP-06 在原预检补列最多 50 份未纳入资料。IP-07 评估候选目录必须按登记事实区分输入作用域，覆盖两类目录采用各自事实范围、候选预览保持零业务写入、工序维护后从同一区段继续评估。由 packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 的 #readEntryDirectory 传单元至原工程登记服务的 #externalEventCatalog，复用 assertCurrentUnit，使用原目录测试及 T/browser/assessment-warning-response.spec.ts 的外部事件启动验证。IP-09 包括 T/browser/agent-audit-operations.spec.ts 和 T/ssr-shells.test.tsx。

IP-01/09 共用 W/shared/page-shells/PageFrame.tsx、W/components/PageStateView.tsx 的不可用原因，T/{design-system,ssr-shells}.test.tsx 核验不展示内部代号。IP-07 在 P/PendingAssessmentPage.tsx 处理全部范围下缺少具体区段的提示。

## 8. 验收 Agent 授权与限定审计

按上述边界进行修复与核验，运行 pnpm typecheck、pnpm build、相关回归及 openspec validate 08-fix-guangbai-workflow-gaps --strict。集中复查授权、原运行及已提交结果。不得以既有签核或旧服务充当本次网页结果。
