## Baseline and authority

Base: 28400c728c55d9163442399485f4ea30c762d644。输入：proposal、全部delta、design D-01–D-07、票05与其27页一次性原型、用语/页面/路由/设计系统附件。原型仅参考；生产事实来自既有公开读接口。

## Construction map

| IP-ID | Requirements / Scenarios | Decisions | Files / existing symbols | Implementation / evidence |
|---|---|---|---|---|
| IP-01 | UI-R1/UI-S01 | D-01/02 | apps/web/src/theme/{tokens.css,global.css,DesignSystemProvider.tsx}; components/{Card.css,DataTable.css,KpiCard.css,SectionTabs.css,TechnicalDetails.tsx,TechnicalDetails.css}; shared/page-shells; shell/AppShell.css | 统一密度、弱卡片、语义令牌和辅助引用；无第二分页；vitest design-system/ssr-shells，正式构建截图 |
| IP-02 | UI-SH1/UI-SH-S01, UI-SD1/UI-SD-S01 | D-02/05 | shell/{AppShell.tsx,SearchPanel.tsx,dock/RightDock.tsx,dock/TodoPanel.tsx}; api/{operations.ts,engineering.ts}; main.tsx; components/icons.tsx | 图标导航、搜索条、菜单；结构化来源选择沿source-catalog有界翻页；删除手输ID和重复标题；原始精确URL不变；search-dock与routing-context-actions回归 |
| IP-03 | UI-Q1/UI-Q-S01, UI-AC1/UI-AC-S01 | D-03 | packages/contracts/src/{ports/index.ts,engineering-workspace/index.ts}; packages/adapters/src/auth/postgres-local-identity-access.ts; packages/adapters/src/{identification/read/postgres-risk-identification-read.ts,risk-assessment/engine/postgres-risk-assessment-engine.ts,warning/postgres-warning-lifecycle-adapter.ts}; apps/api/src/{app.ts,http.ts}; apps/web/src/api/{http.ts,operations.ts,engineeringWorkspace.ts}; main.tsx | 目录真实名称字段、当前成员工程选项；复用所属端口和有界查询，Schema同步；相关contracts与adapters测试，typecheck |
| IP-04 | UI-GV1/UI-GV-S01 | D-02/04 | pages/{RiskMatrixPage.tsx,RiskMatrixPage.css,knowledgeShared.tsx,ProjectOverviewPage.tsx,DocumentListPage.tsx,DocumentDetailPage.tsx,MonitoringDetailPage.tsx,ProcessModelPage.tsx,ProcessModelGovernancePage.tsx,MechanismLibraryPage.tsx,RuleSetsPage.tsx,IndicatorConfigurationPage.tsx,MeasureLibraryPage.tsx,StandardLibraryPage.tsx,CaseLibraryPage.tsx,GovernanceWorkspacePage.tsx,RetrievalResultPage.tsx}; theme/riskPresentation.ts; components/RiskBadge.tsx | 工程/资料/治理业务首列、精确版本辅助区、矩阵色与末档区间；保留只读；engineering-workspace/read-only/design-system回归 |
| IP-05 | UI-ID1/UI-ID-S01 | D-02/03/06 | pages/{IdentificationRunsPage.tsx,IdentificationRunPage.tsx,RiskRecordListPage.tsx,RiskDetailPage.tsx,AssociationGraphPage.tsx,RiskTraceSection.tsx,ReviewDetailPage.tsx,ReviewQueueSection.tsx,identificationShared.tsx}; 对应现有CSS | 类型/时间/风险事件优先，工序名称、证据链和纵向区块；移除ID列，详情保留可复制引用；identification-review回归 |
| IP-06 | UI-AR1/UI-AR-S01 | D-03/05/06 | pages/{AssessmentRecordsPage.tsx,AssessmentRecordPage.tsx,AssessmentRunPage.tsx,AssessmentMatrixPage.tsx,AssessmentStartSection.tsx,PendingAssessmentPage.tsx,WarningCenterPage.tsx,WarningDetailPage.tsx,WarningTaskPage.tsx,ResponseTasksPage.tsx,Response*Section.tsx,ResponseRecordEntryPage.tsx,assessment*Shared.tsx}; shared/{CommandConfirmationDialog.tsx,CommandConfirmationDialog.css,confirmation.ts}; 对应现有CSS | 业务首列与同页冻结解释、八环叙事；结构化选择与业务确认，唯一状态机不变；confirmation和assessment-warning-response回归 |
| IP-07 | UI-OV1/UI-OV-S01, UI-AO1/UI-AO-S01 | D-02/05/06 | pages/{RiskOverviewPage.tsx,RiskOverviewPage.css,OverviewRunsSection.tsx,AgentWorkbenchPage.tsx,AgentTaskDetailPage.tsx,AuditLogPage.tsx,ReportExportPage.tsx,LoginPage.tsx,ChangePasswordPage.tsx,ops/*,project/*}; agent/*; components/PageStateView.tsx; shared/page-shells/PageFrame.tsx | 总览四区、真实助手摘要、辅助页技术字段收敛与错误辅助详情；保留合成资格；agent-audit-operations/quality回归 |
| IP-08 | 全部 | D-07 | apps/web/test/{design-system.test.tsx,ssr-shells.test.tsx,confirmation.test.ts,browser/*.spec.ts}; openspec/changes/restore-approved-ui-prototype/{page-comparison.md,evidence/*,tasks.md}; references/acceptance/synthetic-v1/reports/ui-restoration.md | 27页路由与原型对照、六尺寸缩放、真实业务/权限回归；pnpm build/typecheck/lint、受影响vitest及playwright、openspec validate；失败不计通过 |

组件历史透传删除随消费者迁移在 IP-04–07 完成，删除文件 `apps/web/src/components/AppShell.tsx`；每页原DOM属性如有测试消费者同步调整，不新增包装器。上述页面对应CSS、相关contracts/adapters既有测试及必要公开端口实现均归所属IP，写入前核对调用方。不改运行编排配置、Git历史、依赖或合成配置。

### IP-09 指标正式名称贯通（UI-Q3/UI-Q-S03，D-08）

修改 `packages/core/src/assessment-config/schema.ts` 的 indicatorBase、`packages/contracts/src/ports/index.ts` 的 governanceIndicatorBase 与 AssessmentIndicatorExplanationV1Schema；`packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts` 原指标正文投影透传 name；`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 在 record-read 按冻结配置引用调用已注入 C18 精确配置读取，再由 indicatorExplanations 按指标身份附加名称。configuration 依赖复用现有对象并纳入 readPublishedConfigurationMember，不新增通用读取回调。`apps/web/src/api/operations.ts` 的 IndicatorView、AssessmentIndicatorExplanationView 与 decoder 同步，`pages/IndicatorConfigurationPage.tsx`、`pages/AssessmentRecordPage.tsx` 消费名称。评分规则只有可证明的精确指标版本才显示名称，不用当前发布拼接历史。既有 governance、risk-assessment、assessment-config、Web 测试与夹具覆盖有名称、历史无名称及精确版本；不修改合成验收配置。施工允许同步这些既有测试、部署 composition/assessment.mjs 与 browser/business-server.mjs 接线。

IP-09 归任务2.2并复核2.4；全部读面和视觉证据完成前不勾选剩余任务。

IP-09 评分规则名称接缝允许 `packages/adapters/src/assessment-config/postgres-assessment-configuration-adapter.ts` 新增按精确工程修订/配置集合读取唯一指标体系的公开窄方法；C18元数据与发布表查询去重内容身份、LIMIT2，不按时序挑选。治理reader注入该方法，GovernanceScoringRuleMemberV1Schema增加可选indicatorName，Web ScoringRuleMemberView/decoder与RuleSetsPage透传。接线文件 `scripts/deployment/composition/api-ports.mjs`、`apps/web/test/browser/{server,business-server}.mjs`，复用已有assessmentConfiguration实例。相应assessment-config与governance既有测试覆盖唯一配置名和多内容歧义，不新增写契约/迁移/配置数据。

IP-09 的 UI-Q-S04 由 `readIndicatorSystemForConfiguration` 与既有配置/治理读测试覆盖。生产 `scripts/deployment/start.mjs` 将既有 `scoring.configuration` 传入 api-ports；`scripts/deployment/api-ports.test.mjs` 验证原装配契约。`browser/server.mjs` 只承担质量验收，不装配治理读或 C18，名称接缝只在实际拥有该实例的 `business-server.mjs` 注入。发布测试夹具随输入推进命令时点，确保连续发布的基线真实有效。

### IP-10 总览图表（UI-OV2/UI-OV-S02，D-09）

`packages/contracts/src/ports/index.ts` 的 RiskDashboardAssessmentsDataV1Schema 增加可选 scoreCounts（max256，riskMatrixRef、likelihoodScore、consequenceScore、riskLevelId、count）；`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` readDashboard 在原 authorizedRecordBase 上聚合已存 canonical 分数，超过256组返回原business-blocked。`apps/web/src/pages/{RiskOverviewPage.tsx,RiskOverviewCharts.tsx,RiskOverviewPage.css}` 加各矩阵精确P/C汇总和独立监测曲线。监测只复用 operations.ts 现有 listMonitoringSeries/readMonitoringSnapshot，默认本页首个有latestSnapshotRef条目，用户可改选及续页；TrendLine 保留缺测，不造阈值。既有 dashboard adapter 与browser总览测试覆盖数值/计数、独立权限和切工程。

### IP-11 风险同页下游（UI-ID2/UI-ID-S02，D-09）

`packages/contracts/src/ports/index.ts` warning/task-catalog payload 增加 RiskInputVersionRefV1Schema.optional()；`packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts` 两目录在LIMIT前匹配本域warning_records精确三元组，任务用原成员表及当前版本边界EXISTS；游标沿现有filterDigest。`apps/web/src/api/operations.ts` 两查询透传riskInput；`apps/web/src/pages/RiskDetailPage.tsx` 两独立同页目录、单页50/显式续页、精确链接，增加AgentContextNote和已有统计零件。对应warning adapter、identification-review既有测试增加精确风险版本不匹配及分页筛选。

关联预警表直接消费原目录的等级顺序、预警等级与触发类型；关联任务表消费空间名称和已纳入预警数量，不增加字段或读取逐条正文。逐指标计算仍由精确评估详情承载。

### IP-12 工程业务版本与空间目录（UI-GV2/UI-GV-S02，D-10）

允许文件 `packages/contracts/src/engineering-workspace/index.ts`（workspace read载荷/成功联合中增project-revisions及spatial-revisions，复用既有Revision Schema）、`packages/adapters/src/engineering-data/workspace/postgres-engineering-workspace-adapter.ts`（同工程本域分页、有权限先于LIMIT）、`packages/core/src/engineering-data/workspace/*` 如既有类型/switch消费必须同步、`apps/web/src/api/engineeringWorkspace.ts`（只读封装）、`apps/web/src/pages/{ProjectOverviewPage.tsx,ProjectOverviewPage.css}`（同页版本、里程/状态/适用性覆盖、成员角色与授权区段，复用既有成员公开目录）。工程版本选择沿现有revision上下文，显式历史不得被当前覆盖；空间目录固定该工程修订，只读当前有权区段的登记业务修订。每页至多50、手动续页，工程/身份/版本切换清理。复用/扩展 `packages/adapters/test/engineering-data/*workspace*` 及 `apps/web/test/browser/engineering-workspace.spec.ts`，验真实版本与无权空间不泄漏；不增加维护命令/依赖/迁移。

IP-12 工程修订的事实由 `packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts` 拥有。workspace未持有DB时，扩展其 WorkspaceContextSourceReaderV1 的 project/spatial revision分页窄读，由registry实现并接收workspace已裁剪的空间身份/精确工程修订；禁止workspace跨拥有方直读私表。允许同步registry既有context-source测试与组合根结构类型，原context读取资格保持。

### IP-13 资料读面与同页（UI-GV3/UI-GV-S03，D-10）

`packages/contracts/src/ports/index.ts` SourceCatalogItemV1Schema增category（文本）、accessStatus（pending-access|ready）、occurredAt、spatialScopeRefs（沿领域上限128）；EngineeringReadSourceSegmentV1Schema增可选spatialScopeRefs（沿领域上限128）。`packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts` 既有目录在授权页内增补对应列；`packages/adapters/src/engineering-data/context-source/*` 的段结果投影透传范围。`apps/web/src/api/operations.ts`可选解码四字段、deliveryKind及段范围；`pages/{DocumentListPage.tsx,DocumentDetailPage.tsx}`同页接入过程、目录元数据与段覆盖，段无摘要不造摘要。相关catalog、context-source、engineering-workspace浏览器既有测试覆盖；名称不按ID猜测，范围先用已授权精确上下文有界匹配，缺失则明确未登记。

IP-13 共享呈现允许新增 `apps/web/src/pages/documentShared.tsx`，只组合已读上下文中的精确空间名称与交付方式词表，不发查询；列表/详情复用，缺失名称保留技术引用于辅助详情。段目录每屏最多50条，不一次铺满10000条DOM。

### IP-14 风险审计（UI-ID2/UI-ID-S02，D-10）

IP-13 接入事实复用 `apps/web/src/pages/project/IngestionFacts.tsx` 时同步收敛其来源、段集合、策略、清洗结果等技术引用到TechnicalDetails；不让同页组合重新暴露大段内部ID，原排除定位与精确读取不变。

`apps/web/src/pages/RiskDetailPage.tsx`按精确riskRef调用 `apps/web/src/api/agentAuditOperations.ts` readReviewActivities，使用已登记活动安全摘要、原分页；可抽出同目录 `RiskRecordActivities.tsx` 避免详情文件过长。既有identification-review浏览器按本风险登记活动验证，无权/故障独立。

## Sequence / failure / escalation

IP-01→02；IP-03在页面名称消费前完成；IP-04–07分区实施，IP-08在全部真实页面完成后收口。切工程/身份清空旧名称与在途查询，取消不写、原身份重试；名称失败不覆盖已获准主体。规划冲突、超出文件边界或新公共语义先修订设计并升级。禁止以部分截图、测试自洽或原型fixture充当全站完成。

## Commands

IP-07 总览新增施工范围 `pages/RiskOverviewCharts.tsx`：用紧凑分布条与同值表格取代大幅环图，所选矩阵的精确公开发布提供等级顺序，失败不覆盖计数。IP-06 的 `charts/RiskMatrixChart.tsx` 增加独立刻度显示名，原标识继续定位落点；刻度说明保留精确区间。IP-03 的风险评估测试 fixture 接入真实 C33 reader；精确风险筛选测试覆盖版本不符。IP-08 `ui-restoration.spec.ts` 按1440×900并捕获运行错误，不以渲染通过认定视觉通过。

IP-05 共享 `components/{StageBar.tsx,StageBar.css,EvidenceLink.tsx,EvidenceLink.css}`：唯一阶段条消费者改纵向业务名称，证据按钮以名称/业务动作替代资料段编号，精确引用仍交EvidenceDrawer。IP-03 预警目录注入评估 `record-catalog` 单次精确批读，文件包含warning adapter、assessment composition、business-server、contracts与Web decoder。冻结工序名沿识别reader注入治理端口，施工文件增加composition/identification.mjs及对应接线位置，不改角色策略。

IP-05 `charts/GraphView.tsx` 复用现有ECharts，按业务类别固定列布局与矩形节点，二维区域局部滚动，避免力导向布局在刷新时漂移；原精确节点引用与边不改。

IP-05 风险正文补齐同页等级依据：`RiskDetailPage.tsx` 复用现有评估record-catalog，限定当前riskInput精确身份版本、每页50且用户触发续页，独立状态不覆盖识别正文。原型的下游对象区复用AssociatedObjects；该共享组件按返回引用构造带版本的精确深链、业务类型作入口、技术引用辅助复制，不再跳目录冒充对象。RiskTraceSection消费已解析的冻结工序名。相关identification-review与27页取证覆盖。

IP-06 反馈选择闭合文件：`packages/adapters/src/artifacts/{postgres-artifact-registry.ts,index.ts}` 提供仅反馈用途的授权目录；`packages/contracts/src/ports/index.ts` 增加warning read operation/result；warning adapter注入专用回调；`scripts/deployment/{start.mjs,composition/assessment.mjs}` 与browser/business-server接线；Web operations解码及ResponseExecutionSection选择；工件域与处置browser既有测试扩展。无上传能力、无新增依赖或迁移。

IP-06 执行／反馈时间控件保留到毫秒，避免分钟截断使本次执行早于同分钟的采纳决定；服务端原时间顺序校验不变，既有真实风险等级处置闭环回归覆盖。IP-07 审计账号与结果码辅助复制，列表只呈现已登记账号与中文结果；IP-05 图谱类别按业务链排序，保留原节点、边和局部横向滚动。IP-06 评估目录收敛分组引用、矩阵引用与英文入口筛选；不改变精确身份分组、分页和历史读取。

IP-04 `charts/TrendLine.tsx` 末点在没有正式阈值或未越限时沿工程蓝，仅已匹配阈值越限使用风险边界色；监测截图和既有阈值失败独立性回归覆盖，阈值来源与判定不变。

IP-04/06/07 滚动区核对补齐：指标配置阈值等级标识与总览运行启动账号收入TechnicalDetails；无正式等级名不猜名称。assessmentShared统一解释评估与预警页保存的比较／联合判据，等级取同一matrixPlot，原值辅助复制，不从当前配置重算；routing-context-actions中的表格用例验证判据含义与边界值。

IP-03 补充固定接线文件：packages/core/src/access/{service.ts,schema.ts}（既有端口增加可选list），packages/adapters/src/auth/postgres-local-identity-access.ts（当前成员分页及注入名称读取），scripts/deployment/start.mjs、apps/web/test/browser/{server.mjs,business-server.mjs}（注入所属工程读回调），apps/api与Web HTTP沿D-03a。对应auth/API既有测试同步。该接线不修改权限枚举或会话元数据。

`pnpm typecheck`；`pnpm build`；`pnpm exec vitest run apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/confirmation.test.ts apps/web/test/routing-context-actions.test.ts`；`pnpm test:browser`；`pnpm lint`；`pnpm format:check`；`openspec validate restore-approved-ui-prototype --strict --no-interactive`。浏览器沿已有harness，不启动dev server。失败后修复当前范围再重跑受影响项。
