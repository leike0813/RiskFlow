# 实际交付与交接

## 当前状态与成果

- **当前状态**：`ui-03-documents-monitoring-and-identification` 全部代码实现（`IP-01`～`IP-10`，任务 `1.1`～`4.1`）及全套本地单元回归、复合类型检查、ESLint、Prettier 格式检查、生产构建、依赖边界检查、OpenSpec 严格校验与源码/产物 10 项演示逻辑防漂移扫描均已通过；未执行 Git 提交，未引入新外部依赖，未触碰任何受保护文件（`packages/contracts/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/theme/tokens.css`、`apps/web/src/shell/**`、`pageAddressTable.ts`、`routes.ts`、`confirmation.ts` 及 AUTH/F3/F6/F2/S4/S5/F1/F4/F7/S8/S9 页面）。因当前 Windows 宿主机未安装 Docker、PostgreSQL 及 Linux X11 环境，真实 Chromium/PostgreSQL 浏览器验收（`pnpm test:browser`）与桌面三窗口 100%/200% 原生缩放检查未运行，任务 `4.2` 保持待续状态。
- **已实现行为与成果入口**：
  1. **S2 单页分区统一与受权绑定复用（`IP-01` / `D-01`）**：
     - 升级 [DocumentListPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/DocumentListPage.tsx)、[projectNavigation.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/projectNavigation.ts)、[ProjectNavigationGroups.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/ProjectNavigationGroups.tsx) 与 [ScopeBindings.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/scope/ScopeBindings.tsx)。
     - `/projects/documents` 保持单一规范入口及既有子路由不变，新增受权 `tab=binding` 入口并导出 `projectIngestionNavigationItemsV1`，仅具 `manage-project` 权限者可见；管理员绑定视图以 `mode="materials-and-monitoring"` 直接复用 `ScopeBindings` 承接资料段与监测序列绑定，无权访问显示只读提示且不渲染写入口或硬编码人员姓名。
  2. **S2 工程资料双栏、共同清洗准备条、只读缺项提示与接入任务（`IP-02` / `D-02`）**：
     - 升级 [DocumentWorkspace.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/DocumentWorkspace.tsx)、[DocumentWorkspace.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/DocumentWorkspace.css)、[DocumentReaderPane.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/documents/DocumentReaderPane.tsx)、[SourceProcessingActions.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/SourceProcessingActions.tsx) 与 [IngestionPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/project/IngestionPage.tsx)。
     - 新增只读缺项汇总 `collectMissingMaterialsV1`（唯一数据源取自 `EngineeringContextView.spatialScopes[].processes[].missingMaterials`，不虚构缺失资料实体或前端自动消缺）、顶部多选共同清洗条 `.rf-batch-bar`（直连 `SourceProcessingActions` 真实联合清洗确认与待完成任务恢复，切换选集按 key 隔离）、原件/解析并排对照粘性栏头及 `StatusTag` 语义状态对齐；`IngestionPage` 统一复用 `ProjectNavigationGroups`。
  3. **S2 监测双口径栏、默认真实单序列趋势与可选手动并排对比（`IP-03` / `D-03`）**：
     - 升级 [MonitoringDetailPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MonitoringDetailPage.tsx) 与 [MonitoringDetailPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MonitoringDetailPage.css)。
     - 新增 `monitoringScopeCaliberV1` 双口径切换栏（「当前范围已绑定」与「全工程可见序列（含未绑定）」）及 `filterComparableMonitoringSeriesV1`；默认展示单条精确序列实测趋势、批次/更正/补录与冻结快照（与当前知识阈值独立），可选由用户手动选择目录中另一条真实获权序列并排呈现两条独立趋势图，切工程/关闭对比自动中止在途请求，无 `dualPairId` 与 `S05` 初报切换。
  4. **S2 4 步监测整理导入向导、工作表诊断卡与同类测点共享设置（`IP-04` / `D-04`）**：
     - 升级 [SourceIngestionReview.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/SourceIngestionReview.tsx)、[SourceIngestionReview.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/SourceIngestionReview.css)、[MonitoringImport.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MonitoringImport.tsx) 与 [MonitoringImport.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/MonitoringImport.css)。
     - 新增 `.rf-stepper--4` 四步进度导航、`.rf-sheet-card` 工作表分类诊断卡片、`.rf-bulk-bar` 同类测点顶部共享设置栏（导出 `applyMonitoringSharedSettingsV1` 仅更新选中测点、应用后仍可逐点微调）及 `.rf-bulk-table-wrap` 右侧固定状态列（导出 `monitoringGroupMissingFieldsV1` 按中文字段反馈缺项）；入库回执严格消费真实 `MonitoringDeliveryReceiptView`，无 `DBC-09` 必败演练。
  5. **S3 风险识别一体化分区与按单元预检卡片阵列（`IP-05` / `D-05`）**：
     - 升级 [IdentificationRunsPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/IdentificationRunsPage.tsx)、[IdentificationRunsPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/IdentificationRunsPage.css) 与 [UnitIdentificationControls.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/identification/UnitIdentificationControls.tsx)。
     - 保持唯一 `<h1>` 主标题与 `WebContextV1` 只读范围源（页面内无工程/单元/工序选择器），升级按单元双列预检卡片阵列 `.rf-precheck-grid` / `.rf-precheck-card` 及 `summarizeUnitPreflightsV1`，逐单元独立预检与独立/按序确认启动（单单元缺项不阻塞其余单元，剔除模拟受限资料勾选框与单命令批启动）。
  6. **S3 `StageBar` 升级、真实阶段检查器、惰性融合检索对比条与 F1 审批交接（`IP-06`、`IP-07` / `D-06`、`D-07`、`D-08`）**：
     - 向后兼容升级 [StageBar.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/StageBar.tsx) 与 [StageBar.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/StageBar.css)（无 `onSelect` 时保留原 `<ol>` 只读渲染，传入 `onSelect` 时呈现 5×2 按钮网格）。
     - 升级 [IdentificationRunPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/IdentificationRunPage.tsx) / `.css`、[RetrievalResultPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RetrievalResultPage.tsx) / `.css`、[ManualChecks.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/identification/ManualChecks.tsx) 与 [IdentificationCandidateCorrection.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/identification/IdentificationCandidateCorrection.tsx)。
     - 阶段检查器（`inspectStageEntryV1`）仅展示真实 `stage`/`status`/`failureCode`/`retryable`（无假时间戳/备注）；等待卡片严格映射 `waitingRef`（无三原因演示切换器）；融合检索对比条（`HybridRetrievalRankList`）在运行页按需点击惰性调用 `readRetrievalResult` 展示真实三得分，缺失中文名如实回退；候选修正严格限定契约允许字段（无 `fieldNote`、无假加分）并直链 F1 审批提交与决定队列，不绕过 F1 直接入库。
  7. **S6 风险详情结论头隔离、三段因果链、独立下游读区、4×2 八段追溯网格与可证明图谱（`IP-08`、`IP-09` / `D-09`、`D-10`、`D-11`）**：
     - 升级 [RiskDetailPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskDetailPage.tsx) / `.css`、[RiskDetailDrawer.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/components/RiskDetailDrawer.tsx) 与 [RiskRecordActivities.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskRecordActivities.tsx)：识别结论头与四格识别指标带严守零评估等级/P/C/处置混入与零就地补证，识别正文新增三段因果链 `.rf-causal-chain`，独立下游读区（`RiskAssessments` / `RiskDownstream` / `RiskRecordActivities` / `AssociatedObjects`）显式分区隔离并保留精确 `riskInput` 筛选与失败隔离。
     - 升级 [traceChain.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/traceChain.tsx)、[RiskTraceSection.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskTraceSection.css)、[AssociationGraphPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AssociationGraphPage.tsx) / `.css` 与 [GraphView.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/charts/GraphView.tsx)：固定八段追溯链升级为 `.rf-trace-grid` 4×2 卡片网格（同屏检查器内自动单列），关联图谱包裹于 `.rf-topo-wrap` 并支持节点聚焦穿透，仅呈现可证明投影边、不可证明时失败闭合（严禁 7 节点补图）；`EvidenceDrawer` 延续 `ui-02` 480px 脱敏两态零段正文红线。
  8. **稳定行为回归测试补充（`IP-10`）**：
     - 在 [document-workspace.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/document-workspace.test.tsx)、[source-ingestion.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/source-ingestion.test.tsx)、[identification-scope.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/identification-scope.test.tsx) 与 [trace-inspector.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/trace-inspector.test.tsx) 新增 9 项稳定可观察行为回归用例，覆盖只读缺项汇总、监测双口径与手动并排对比过滤、受权绑定入口门禁、同类测点共享设置隔离与中文字段缺项反馈、多单元预检缺项不阻塞、阶段检查器无假字段与 `StageBar` 双模式兼容、融合检索三得分与回退、S6 三段因果链与识别正文隔离评估域、八段追溯卡片网格顺序。
- **架构图核对**：已对照 `design.md` 的变更总览流程图与 S3 逐单元预检/启动/阶段检查/惰性检索/F1 审批交接时序图逐项落实；全部令牌与基础组件直接消费 `ui-01` 公共契约 `D-01`～`D-12`，无契约漂移。
- **与 `proposal.md` 完成判据对应**：
  - 全仓静态检查/构建/依赖边界/12 套单元测试、S2/S3/S6 界面与真实读面/写命令接线、10 项原型演示逻辑彻底剔除与无原型目录引用：均已通过核实。
  - 三种桌面窗口（1280×720 / 1440×900 / 1920×1080）与 100%/200% 原生缩放下的真实 Chromium/PostgreSQL 浏览器验收（`pnpm test:browser`）：因宿主机缺少 Docker/PostgreSQL 及 Linux X11 未运行，详见下节。

## 验收结论

- **结论**：`BLOCKED`（全部代码实现、12 个单元回归套件 170 项测试、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm build`、`pnpm deps:check`（0 违例）、`pnpm openspec:validate`（56/56）及源码/构建产物 10 项演示逻辑与外链残留扫描均已 **PASS**；仅因当前 Windows 宿主机未安装 Docker、PostgreSQL 及 Linux X11 环境，未能执行 `pnpm test:browser` 与桌面三窗口 100%/200% 原生缩放实机验收，按真实记录原则不标注为 `PASS`）。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| S2/S3/S6 全部修改 Requirement 单元回归（`IP-01`～`IP-10`） | `pnpm vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx apps/web/test/source-ingestion.test.tsx apps/web/test/engineering-bindings.test.tsx apps/web/test/identification-scope.test.tsx apps/web/test/sse.test.ts apps/web/test/trace-inspector.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/focus.test.ts apps/web/test/business-routes.test.ts apps/web/test/scope-units.test.tsx` | Windows / Node 24 / Vitest 4.1.11 / 12 suites, 170 tests（含 9 项新增 `ui-03` 行为用例，合成夹具） | **通过**（12/12 套件，170/170 用例） |
| 全仓复合类型检查（`IP-10`） | `pnpm typecheck`（`tsc -b --pretty false`） | Windows / Node 24 / TypeScript 5.9.3 / 全仓 | **通过**（0 错误） |
| 全仓 ESLint（`IP-10`） | `pnpm lint`（`eslint .`） | ESLint 10.9.1 / 全仓 | **通过**（0 错误） |
| 全仓 Prettier 格式检查（`IP-10`） | `pnpm format:check`（`prettier --check .`） | Prettier 3.9.6 / 全仓 | **通过**（All matched files use Prettier code style!） |
| 全仓生产构建（`IP-10`） | `pnpm build`（`tsc -b && vite build apps/web`） | Windows / Node 24 / Vite 8.2.2 / 2409 modules | **通过**（exit 0，Vite 构建耗时 4.95s） |
| 全仓依赖边界检查（`IP-10`） | `pnpm deps:check`（`depcruise --config dependency-cruiser.config.cjs apps packages`） | dependency-cruiser 17.1.0 / 983 modules, 3939 dependencies | **通过**（0 violations） |
| OpenSpec 全仓严格校验 | `pnpm openspec:validate`（`openspec validate --all --strict --no-interactive`） | 53 份主规格 + 3 个变更（56 items） | **通过**（56/56 passed，0 failed） |
| 源码与生产产物 10 项演示逻辑/原型路径/外链扫描（`IP-10`） | `rg -n "99a1626e-6b13-4974-8628-f88d94edd7d6\|RF_DATA\|R-GB-002\|DBC-09\|GB-MON-S-01\|GB-MON-P-01\|GB-EU-02\|sim-restricted\|waitDiagPreview\|wait-diag\|fieldNote\|陈工\|林工\|dualPairId\|open-evidence-modal" apps/web/src` 与 `apps/web/dist` | `apps/web/src` 与 `apps/web/dist` 最新构建产物 | **通过**（均为 0 匹配） |
| 实机浏览器与桌面三窗口 100%/200% 原生缩放验收 | `pnpm test:browser`（S2/S3/S6 实机链路与 1280×720 / 1440×900 / 1920×1080 × 100%/200% 原生缩放） | Windows 宿主机未安装 Docker / PostgreSQL / X11（`docker=False`, `psql=False`） | **未运行**（按 `AGENTS.md` 严禁以 Mock 后端或视口/CSS 缩放冒充实机终态与原生缩放） |

## 审查与问题处理

- **自查发现与处理**：
  1. 初轮 `tsc -b` 检出 3 处严格类型问题：`DocumentListPage.tsx` 将宽泛 `KindRef` 直接传入要求 `SpatialScopeRefV1` 的 `ScopeBindings`、`MonitoringDetailPage.tsx` 的 `titlePrefix` 在 `exactOptionalPropertyTypes: true` 下未声明 `| undefined` 以及对比序列 `monitoringSeriesRef` 为宽泛 `KindRef`；已全部收窄为精确领域引用类型并复跑 `pnpm typecheck` 0 错误通过。
  2. 初轮 `prettier --check .` 检出 10 个改动文件折行/缩进差异，同时暴露 `MonitoringImport.css` 在 `@media (max-width: 48rem)` 块内误插一行重复 `@import`；已通过内置文件编辑工具逐一修正并将 4 步锚点改为无包裹 `<span id="mjimp-step-N" />`，复跑 `pnpm format:check` 0 差异通过。
- **独立审查适用性**：本次改动严格限定于 `apps/web` 前端表现层与对应单元测试，未修改任何后端端口、数据库迁移、契约 Schema、权限判定逻辑或确定性领域计算；所有写操作仍唯一经 `ConfirmButton` / `CommandConfirmationDialog`、冻结版本与服务端权限校验提交，经全套单元测试、类型检查与依赖边界检查无回归。

## 未完成事项与下一步

- **剩余未勾选任务（详见 [tasks.md](file:///D:/Workspace/Code/JavaScript/RiskFlow/openspec/changes/ui-03-documents-monitoring-and-identification/tasks.md)）**：
  - `4.2`：待在具备 Docker/PostgreSQL 及 Linux X11/Chromium 的环境中补跑 `pnpm test:browser` 覆盖 S2/S3/S6 链路及三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放验收，补齐实机证据后将本文件结论更新为 `PASS` 并勾选 `4.2`。
- **后续操作建议**：
  1. 当前全部实现、12 套单元回归（170 项）、静态检查、格式检查、生产构建与依赖边界校验均已通过，可审阅工作区改动并决定是否提交（本次严格遵守规则，未执行 `git commit`）。
  2. 补齐实机浏览器与原生缩放验收后即可执行 `ui-03-documents-monitoring-and-identification` 归档，并继续按序推进 `ui-04` 与 `ui-05`。
