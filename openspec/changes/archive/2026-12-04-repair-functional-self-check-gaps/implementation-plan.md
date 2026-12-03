# 实施计划

IP-06 / D-21 在 `scripts/deployment/start.mjs` 复用 I4 来源复验，覆盖 I6 合并嵌入请求。在 `scripts/deployment/entrypoints.test.mjs` 对两个父工件的来源合并及拒权作直接回归，并以独立库已登记的两份 I5 候选集复验。

IP-06 / D-20 在 `packages/core/src/identification/context/service.ts` 区分工作项业务缺项，在 `packages/contracts/src/workflows/index.ts` 和 `apps/worker/src/identification/graph/graph.ts` 保存 I3 原因并逐项推进。通过 `packages/core/test/identification/context.test.ts` 核对缺项归属，扩展图的 `fixture.ts`、`runtime.test.ts`，验证失败项与合格项的正式结果。沿原清单记录独立合成案例的运行回执，无新依赖或数据库迁移。

IP-06 / D-19 更新 `scripts/deployment/start.mjs` 的风险识别结构化模型请求及 `scripts/deployment/entrypoints.test.mjs`，从同工程精确父工件清单提取来源，在原权限上下文复验，拒绝时保持零模型调用。以已完成审阅任务复制新库验证 I4，再续办合成父运行。

IP-06 / D-18 修改 `packages/contracts/src/common/index.ts` 中 V2 证据的等类型归一化，并在 `apps/worker/test/identification/context/runtime.test.ts` 的精确动作绑定用例验证 JSON Schema 可导出；在原预算的副本验证和续办。

IP-06 / D-17 更新 `packages/core/src/artifacts/store.ts`、`packages/adapters/src/artifacts/postgres-artifact-registry.ts` 和 `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`，由事务内已读清单驱动资料复验。扩展 `packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts`，覆盖正常登记、撤权和回滚，在刀盘扩径副本实测后续验合成父运行。无新依赖或迁移。

IP-06 / D-16 在 `packages/adapters/src/identification-knowledge/postgres-identification-knowledge-adapter.ts` 增加工序节点归属读取，复用现有发布、校验回执和 C06；在 `scripts/deployment/composition/identification.mjs` 接入运行核查。扩展 C17 适配器测试和 `composition.test.mjs`，用保存的 B01 待执行副本及当前合成父运行复验。无新表、迁移或依赖。

IP-06 / D-15 修改 `packages/core/src/identification/context/{ports,service}.ts` 的 V2 审阅准备、`scripts/deployment/composition/{identification,project-rules}.mjs` 的工件来源汇总及签发、`apps/worker/src/identification/graph/graph.ts` 的任务创建和等待复验。在现有上下文、图夹具及部署组合测试覆盖精确父项、任务冻结和拒绝，并在原隔离库沿工作项运行 Worker。

IP-06 / D-14 在 `scripts/deployment/composition/project-rules.mjs` 的识别事实就绪判断中按规则用途与取值绑定区分检查项，复用现有工序人工核查读取。在 `scripts/deployment/composition.test.mjs` 验证未绑定人工项、已绑定项和其他规则的边界，由原合成运行验证后继状态，回执记入原验收清单。

IP-06 / D-13 修改 `scripts/deployment/composition/project-rules.mjs` 的人工核查 HTTP 授权，并在 `scripts/deployment/material-domain.test.mjs` 覆盖实际登记入口。沿父变更 IP-10 的 `scripts/deployment/composition/identification.mjs` 在核查补充预写与必需清单之间复用 C04 区段访问修订映射。以同一合成运行验证治理人员登记、无权人员拒绝及精确核查补充，进度写入原验收清单。

IP-06 / D-12 修改 `apps/worker/src/agent-runtime/runner.ts` 的工具观察与压缩摘要、`apps/worker/src/project-rules/fact-runtime.ts` 的模型请求 Schema 和候选还原、`apps/worker/test/project-rules/fact-runtime.test.ts` 的同任务候选与恢复用例。在真实 C08/C04/C07 回归中验证来源编号、非法引用和精确证据，再用原预算在独立部署副本续验同案例业务链。

基线 e30cd4667138310c66793a074dad6e9c91f446d9。各 IP 的实机输入、顺序、权限、版本和验收指标采用[批准方案](../../../../artifacts/reorganize-materials-and-governed-project-rules/self-check-repair-plan-2026-12-02.md)。

| IP | 场景和文件 | 变更及验证 |
|---|---|---|
| IP-01 | 02/03/10；identificationShared、IdentificationRunPage、HealthPage、functional.mjs 及直接测试 | 按 typed waitingRef 区分责任，保持预算及桌面报告兼容；组件标签按 componentId。 |
| IP-02 | 05/06；ProjectOverviewPage、ProjectContextPage、ProjectRuleCompilationPage、api 工程/规则读面及相应测试；`packages/contracts/src/project-rules/index.ts`、`scripts/deployment/composition/project-rules.mjs`、直接契约/编制测试 | 选择有效业务修订或读历史；新编制提交用户所选的精确已发布工序模型引用，服务端复验并冻结于 manifest，拒绝已变化或错版本节点；历史清单缺字段保持可读且不回退当前模型；显示冻结模型实际工序；取消零发布、精确范围可辨。 |
| IP-03 | 04/09；shell/navigation、AppShell、DocumentWorkspace、MaterialLibraryPage、api/materials 及工程受权成果选择读端口、契约、测试 | 权限独立、真实派生对象与依据、草稿登记与确认、撤权和取消。 |
| IP-04 | 12；scripts/deployment/{backup,migrate-material-domain}.mjs、既有备份执行工具和直接测试 | 补当前描述的实际生产和清晰错误，真实副本报告、升级、幂等与历史复验。 |
| IP-05 | 13/14；adapters/test/materials/migration 和 project-rules/postgres-project-rule-store；原 IP-13/TX-R04 既有接线 `deployment/release-manifest.example.json`、`packages/adapters/test/deployment/config-operations.test.ts` | 示例清单与 provider 末端一致，初始化测试从清单读取目标，固定资料索引归属。回滚用例独立准备完整会话，单跑及整文件核对。 |
| IP-06 | 01/07/08/11；验收实例配置、正式运维和原 UI、acceptance-checklist；D-06 增补 `packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts` 的 `#readWorkPlanBody` 与 `packages/adapters/test/identification/graph/postgres-identification-graph-adapter.test.ts` | 原运行越过 I1；I3 复验同实体不同修订、其他实体拒绝与冻结正文，先在新副本重放。原 PDF 段、监测三路回执、A11～A17 的真实操作者及权限证据。 |

IP-06 的 D-10 扩展涉及 `apps/web/src/pages/SourceIngestionReview.tsx`、`apps/web/src/pages/SourceIngestionReview.css`、`apps/web/test/source-ingestion.test.tsx` 及本规格的资料整理 UI delta。页面编辑现有基线引用、基线/表头单位 cell.range、表级来源可用时间、明确排除点和逐列语义，使 A08 原 CSV 仅以第 2～4 行、第 10 列测点、第 11/12 列时间和第 17 列累计位移生成观测；基线只保留 A01-DB-01 第 2 行第 15 列及其单位来源，不对累计值二次计算。availableAt 使用用户确认的登记时间及来源凭据；排除仅作用于观测生成，既有 issues 原样保留。直接测试核对方案字段与证据位置。

IP-06 的 D-08 增补涉及 `scripts/deployment/composition/project-rules.mjs`、`start.mjs` 中的 API/Worker 装配和 `composition.test.mjs`、`material-domain.test.mjs`。在新副本以冻结原输入续办，检查新任务授权、首次工具行动与 Worker 实际进度，再切换现役。

IP-06 的 D-09 增补涉及 `apps/worker/src/{project-rules/fact-runtime,agent-runtime/runner}.ts` 与 `apps/worker/test/project-rules/fact-runtime.test.ts`。每次模型调用指明应提交的候选版本，从无已登记候选和人工退回两种状态复验，再在原快照的新副本运行。

IP-06 的 D-11 增补修改 `packages/contracts/src/engineering-workspace/monitoring-workspace.ts`、`apps/web/src/pages/MonitoringImport.tsx`、`packages/adapters/src/engineering-data/monitoring/monitoring-workspace-service.ts`、`packages/core/src/engineering-data/source-ingestion/transform.ts` 及现有直接测试。冻结测点对累计值的选择，沿同一预览、任务和交付保留基线依据，验证显式排除的测点疑点仍可追查。
