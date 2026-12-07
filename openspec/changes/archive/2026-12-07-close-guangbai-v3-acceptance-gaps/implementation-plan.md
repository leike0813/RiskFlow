## 基线与接缝

基线 `8e7dcdf5e3c3994dbf40201da1f2ccff8ef17e3a` 与已有验收叠加改动。对应本 change 的 delta 及 D-01 至 D-06。

| IP-ID | 场景 | 文件与复用点 | 可运行证据 |
|---|---|---|---|
| IP-01 | GBV3-01-A | `packages/adapters/src/workflow/postgres-workflow-adapter.ts` 的登记事实和事件父运行窄读，`scripts/deployment/composition/risk-flow.mjs` 的受权风险事件，`apps/worker/src/risk-flow/{runtime,graph}.ts` 的接纳和续办 | Vitest `scripts/deployment/risk-flow-composition.test.mjs`、`packages/adapters/test/workflow/postgres-workflow-adapter.test.ts`、`apps/worker/test/risk-flow/runtime.test.ts`，真实 S03 评估与预警 |
| IP-02 | GBV3-02-A/B | `packages/core/src/{retrieval,identification/context}/service.ts`、`packages/adapters/src/retrieval/postgres-retrieval-adapter.ts`、`scripts/deployment/composition/identification.mjs`；现有代际及基线审阅 | Vitest 检索、识别上下文与部署组合测试，真实 S03/N13 |
| IP-03 | GBV3-03-A/B | `packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts` 现有精确快照读写，`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 记录授权查询与工件读取 | Vitest 对应 registry、engine PostgreSQL 套件，N08/N12/N13 回执 |
| IP-04 | GBV3-04-A/B | `apps/web/src/pages/Document{Workspace,OriginalView}.tsx`、`apps/web/src/pages/DocumentOriginalView.css`、`apps/web/src/pages/SourceDocumentContent.tsx` 和 `scripts/deployment/composition/source-ingestion.mjs`；原定位协议和已有响应序号 | Vitest `scripts/deployment/source-ingestion.test.mjs`，Playwright `read-only.spec.ts` |
| IP-05 | GBV3-05-A | `packages/contracts/src/engineering-workspace/monitoring-workspace.ts`、`packages/adapters/src/engineering-data/monitoring/{monitoring-workspace-service,postgres-monitoring-store}.ts`、`apps/web/src/api/monitoringWorkspace.ts`、`apps/web/src/pages/MonitoringDetailPage.tsx`、`apps/web/src/charts/TrendLine.tsx`/图表挂钩 | Vitest 监测工作区和 store；真实 S01/S02/S05 |
| IP-06 | GBV3-01-B | `apps/web/src/api/{engineering,operations}.ts` 和 `apps/web/src/pages/{IdentificationRunPage,ReviewDetailPage,ReviewQueueSection,IndicatorConfigurationPage,RuleSetsPage,knowledgeShared,MechanismLibraryPage,RiskMatrixPage,MeasureLibraryPage}.tsx` 与样式；`packages/contracts/src/ports/index.ts` 及 `packages/adapters/src/identification/read/postgres-risk-identification-read.ts` 复用已授权阶段正文，投影工作项失败原因 | Playwright `identification-review.spec.ts`、`assessment-warning-response.spec.ts`、`read-only.spec.ts` |
| IP-07 | GBV3-07-A | `scripts/deployment/composition/project-rules.mjs` 的来源选择沿现有会话写事务提交 | `scripts/deployment/material-domain.test.mjs` 的发布后来源刷新及广白 N13 实机回执 |
| IP-08 | GBV3-08-A | `apps/web/src/shared/randomId.ts` 供现有 Web 登录、API 与页面入口生成 UUID，复用 Web Crypto | 普通 HTTP Chrome 登录，打开预测、反馈、校准详情并核对正文 |

GBV3-08-B 在 `packages/adapters/src/{warning,response-lifecycle,calibration}` 的处置定位与正文读取复用 `workspaceSpatialScopeRefs`。以既有精确读取、缺失及跨区段测试和广白 N11/N12 浏览器深链核对。

对应测试或夹具在上述模块既有测试路径调整。已有 API 沿原当前权限和事务语义，监测新查询保持有界，跨工程及撤权无正文披露。旧事实、风险及审批不重写，不重复批准。构建、lint、格式、`git diff --check`、OpenSpec strict 校验通过后同版部署到原局域网，然后逐项记录实机终态。收到需要改变数据或审批语义的证据才扩大范围。

IP-06 的预测与偏差策略正文继续走 `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts` 的登记用途和配置 Schema，读面由 `packages/contracts/src/ports/index.ts` 校验，Web 复用配置正文与草案复核。
复核队列在 `packages/adapters/src/review-audit/postgres-review-queue-read.ts` 按精确任务目标读取当前页草案的定义类型。
工序模型复核沿用 `apps/web/src/pages/ProcessModelContent.tsx` 和既有表格样式。
GBV3-01-C 由 `apps/web/src/pages/RuleFactsReview.tsx` 与局部样式完成；`packages/contracts/src/project-rules/index.ts` 增加可选文件名投影，`packages/core/src/project-rules/fact-review.ts` 和 `scripts/deployment/composition/project-rules.mjs` 仅按复核目录当前页、经既有材料 reader 取名。扩展 `apps/web/test/browser/engineering-workspace.spec.ts`，并用真实 N13 复核的 12 条来源检查来回切换。部署组合回归中的检索审阅夹具同步既有工件空间字段。

IP-02 通过 `packages/core/src/identification/context/ports.ts` 的工作项精确读取和 `packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts` 区分创建时定位运行补充与执行时读取冻结工作项。审阅与补搜沿候选登记的补充引用，并保留原成员权限复验。
IP-02 在 `packages/core/src/retrieval/schema.ts` 声明任务检索的可见集合模式，仍读取登记代际。任务创建显式授权基线证据来源，任务内按当前可读集合检索，并逐个复验已经冻结的候选成员。
`apps/worker/src/identification/graph/graph.ts` 在当前检索任务收口后接纳新到的核查事实，使原任务沿冻结候选完成。
`apps/worker/src/identification/context/runtime.ts` 的模型动作 Schema 按冻结策略约束补搜的资料池字段。

IP-02 的 GBV3-02-C 在 `packages/core/src/identification/graph/ports.ts` 定义识别子运行内部窄读，由 `apps/worker/src/identification/graph/runtime.ts` 读取当前等待的冻结清单，`apps/worker/src/risk-flow/runtime.ts` 在恢复前检查结果。父运行的重试动作沿用原等待事实，由 `apps/worker/src/risk-flow/graph.ts` 区分本次恢复状态。现有部署集成测试 `scripts/deployment/material-domain.test.mjs` 验证陈旧请求被拒、技术故障后回到同一等待及其后正常续办。
GBV3-02-B 的终止原因沿 `apps/worker/src/identification/graph/graph.ts` 现有 I3 结果登记，`packages/core/src/identification/context/service.ts` 赋予资料池与未选中证据明确原因码，`apps/web/src/pages/IdentificationRunPage.tsx` 展示。复用 `apps/worker/test/identification/graph/runtime.test.ts` 的单工序终止回归。
GBV3-02-D 由识别运行时在授权及等待复验后把本次恢复值传给等待节点；LangGraph 的中断回放只用于流程调度。复用同一模块的事务失败测试，验证更正后的精确核查引用实际用于原运行。
GBV3-02-E 由 `packages/core/src/identification/context/service.ts` 在工具入口使用冻结候选解析补搜锚点，继续使用现有来源编号登记及查询。扩展 `packages/core/test/identification/context.test.ts` 验证两类有效编号与未知编号。
GBV3-02-F 由 `apps/worker/src/identification/candidate-finalization/runtime.ts` 复用工件引用的排序去重，供向量网关和向量工件共同使用。扩展向量请求的现有回归，用 S03 两组已校验候选复验。

IP-03 的正式详情和记录编号解析复用 `PostgresLocalIdentityAccess.workspaceSpatialScopeRefs`。查询先限定记录目标，再根据已登记的准备快照复验该条记录的区段与来源。旧链接解析和精确版本读取沿用同一检查。
