# 实际交付与交接

## 当前状态与成果

- **当前状态**：`ui-05-decisions-trace-audit-quality-report-and-agent` 全部代码实现（`IP-01`～`IP-09`，任务 `1.1`～`3.1`）以及 9 套单元测试（127 项用例）、复合类型检查、ESLint、Prettier 格式检查、生产构建、依赖边界检查、OpenSpec 严格校验和源码/生产产物 13 项原型演示逻辑防漂移扫描均已通过；未执行 Git 提交或归档，未新增外部依赖，未触碰任何受保护文件（`packages/contracts/**`、`packages/core/**`、`apps/api/**`、`apps/worker/**`、`apps/web/src/pages/ops/**`、`apps/web/src/theme/**`、`apps/web/src/shell/AppShell.*`、`apps/web/src/shared/commandBatch.ts`、`apps/web/src/shared/confirmation.ts`、`apps/web/src/pages/governanceGroups.ts`）。因当前 Windows 宿主机未安装 Docker、PostgreSQL 与 Linux X11 环境（`docker=False, psql=False`），真实 Chromium/PostgreSQL 浏览器验收（`pnpm test:browser`）及桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放取证未运行，任务 `3.2` 保持未勾选待续。
- **已实现行为与成果入口**：
  1. **F1 决定队列与决定详情（`IP-01` / `D-01`）**：
     - 重构 [ReviewQueueSection.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReviewQueueSection.tsx)、[ReviewQueueSection.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReviewQueueSection.css)、[ReviewDetailPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReviewDetailPage.tsx)、[ReviewDetailPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReviewDetailPage.css) 与 [ReviewOverlay.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/shell/ReviewOverlay.tsx)。
     - 顶部呈现基于当前页真实返回的 4 张派生计数卡、四类审批点分组筛选芯片（保留 `data-rq-filter-value`）与「全部范围（只读）」开关（不改动顶部范围三元组）；勾选同审批点待决项（排除 `response-adoption`、`warning-ack`、`stale` 与只读模式）时出现 `.rf-batch-bar` 顺序批量条，复用 `commandBatch.ts` 逐项顺序发送独立 `sendApproval` 命令并隔离成败；主体升级为 `.rf-dec-layout` 主从双栏，左表确定性渲染目标引用/提交信息/`stale`，右栏按需调用 `readApprovalDetail` 同屏复用 `ApprovalBody` 核对并保留 `/decisions/:submissionId?version=...` 全屏/覆盖层精确深链；预警确认单列沿 `readWarningCatalog` + 按需 `readWarningRecord` 校验权限后经 `ConfirmButton` 登记 `warning-response.acknowledge`（明示不关闭处置任务），开放处置任务卡片化升级并完整保留 `CloseTaskForm` 及全部既有导出与 `data-review-*` DOM 钩子。
  2. **F5 风险详情与全链路追溯（`IP-02` / `D-02`）**：
     - 重构 [traceChain.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/traceChain.tsx)、[RiskTraceSection.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskTraceSection.tsx)、[RiskTraceSection.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskTraceSection.css)、[InspectorPanel.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/InspectorPanel.tsx)、[InspectorPanel.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/InspectorPanel.css)、[RiskDetailPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskDetailPage.tsx)、[RiskDetailPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskDetailPage.css) 与 [RiskRecordActivities.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/RiskRecordActivities.tsx)。
     - 在 `traceChain.tsx` 单一构造点保持 1–8 段固定顺序与名称不变，补齐第 6–8 段（`warning-record`、`response-recommendation`、`deviation-record`、`calibration-suggestion`）带精确引用与版本的详情跳转链接；升级实线已证明与虚线未成立（`et-node--absent` / `data-trace-absent="true"`）节点视觉与检查器内纵向连线；新增默认收起的 `AssessmentFrozenBasisBox`，当第 5 段 `refs.assessment` 已成立时支持用户显式展开按需窄读 `readAssessmentRecord` 只读核对输入快照、评分策略、风险矩阵与权重配置（严禁假重放按钮）；完整视图下宿主正文与 `ViewModeInspector` 并列为 `.rdp-main-split` 同屏双栏（`<= 1240px` 折单列），简洁视图仍不渲染同屏检查器；`RiskRecordActivities` 补充直达 F4 本条记录审计链接。
  3. **F4 审计与追溯（`IP-03` / `D-03`）**：
     - 重构 [AuditLogPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AuditLogPage.tsx) 并在 [ReviewDetailPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReviewDetailPage.css) 追加 `.rf-audit-*` 布局样式（[GovernanceGroupNav.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/GovernanceGroupNav.tsx) 已复用 `ui-01` `.rf-subtabs` 且满足 `governance-groups.test.ts` 不变量，保持原位不变）。
     - 顶部新增 `.rf-audit-clock-bar` 展示首屏固定 `asOfRecordedAt` 读时点、精确主体筛选标签与已加载条数；筛选区补齐后端原生支持的 `resultCode` 筛选芯片组（全部 / `succeeded` / `rejected` / `denied` / `superseded`，同步 URL 并清空旧游标重查首屏）；主体升级为 `.rf-audit-layout` 双栏，左表支持选中行高亮并保留固定读时点游标追加，右侧核对面板完整呈现三类时间（`occurredAt`/`recordedAt`/`persistedAt`）、脱敏账号标识（`actorRef`）、`commandId`、`actionCode`、安全原因码（`reasonCode`）、全部已登记精确引用及 `standardized-risk-record` 主体直达 F5 入口，严禁假关键词检索或假前后文本 diff。
  4. **F7 质量评估摘要（`IP-04` / `D-04`）**：
     - 重构 [QualityPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/quality/QualityPage.tsx) 与 [operation.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/quality/operation.ts)（新增纯统计函数 `summarizeQualityMetrics`），新建 [QualityPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/quality/QualityPage.css)。
     - 实现顶部 `.rf-sample-banner` 样本口径横幅（合成样本固定标明 `QUALITY_EVALUATION_SYNTHETIC_LABEL_V1` 即「合成样本，待甲方复核」）、基于当前选中批次实时派生的 4 项统计卡、按契约七码固定渲染的进度条明细表（已计算绿实心条 vs `not-computable` 45° 斜纹条 + 可折叠 `reasonCode`）与多批次切换台账；严格保留全部 `data-quality-*` DOM 钩子、当前选中批次精确 7 个 `data-quality-metric` 数量不变量与 `safeHttpErrorOf` 导出，绝不硬编码假案例数或提供假直导 S8 入口。
  5. **S8 报告预览三类条目解码与双栏导出页（`IP-05`、`IP-06` / `D-05`）**：
     - 在 [agentAuditOperations.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/api/agentAuditOperations.ts) 导出 `ReportPreviewItemView` 与 `decodeReportPreviewItems`，扩展 `readReportPreview` 经 `ProjectionResultItemV1Schema.safeParse` 严格解码全量三类条目（`run-summary`/`report-fact`/`report-absence`），同时保持 `itemCount` 与 `ruleFacts` 向后兼容。
     - 重构 [ReportExportPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReportExportPage.tsx) 与 [ReportExportPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/ReportExportPage.css) 为 `.rf-export-layout` 双栏：左栏呈现只读报告来源卡片（锚定 URL 三键或从历史报告引用，引导 `/overview?tab=runs`）、策略卡片（`.rf-option-card`，明示 `JSON` 格式与页/条/字节上限）及统一 `ConfirmButton` 触发真实 `projection.export`；右栏呈现 `.rf-preview-paper` 结构化分节预览（支持本页三类分节切换与服务端游标续页，保留 `projectRuleBases` 运行深链）与历史 JSON 工件表（经 `downloadReportArtifact` 与双侧 `URL.revokeObjectURL` 下载服务端真实 JSON），保留非法来源三键整页拒绝与合成样本待甲方复核口径，严禁前端拼装 `.md` 或伪造来源目录。
  6. **S9 助手工作台主从重构与任务详情（`IP-07` / `D-06`）**：
     - 在 [AgentTaskProvider.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/AgentTaskProvider.tsx) 暴露只读 `filters`；重构 [AgentWorkbenchPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AgentWorkbenchPage.tsx)、[AgentWorkbenchPage.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AgentWorkbenchPage.css)、[AgentTaskDetailPage.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/pages/AgentTaskDetailPage.tsx)、[AgentTaskContent.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/AgentTaskContent.tsx)、[AssistantSession.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/AssistantSession.tsx)、[agentShared.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/agentShared.tsx) 与 [AgentDock.css](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/src/agent/AgentDock.css)。
     - 顶部 4 张 KPI 卡仅基于当前页真实任务列表派生；筛选条仅露出后端原生支持的 `status` 筛选芯片（调用 `setFilters` 重置列表游标）；主体升级为 `.rf-agent-layout` 主从双栏，点击左栏任务卡片同步切换右栏共享 `AssistantSession`（与停靠栏及独立详情页共用同一任务与 5s 单在途刷新），并保留 `/agent/tasks/:taskId?taskVersion=...` 独立详情深链；处理步骤升级为 `.rf-step-timeline` 时间轴卡片，V2 预算升级为 `.rf-budget-grid` 原台账三格卡片（轮次、加权 Token 上限、计量质量），排队态明确说明不承诺未登记队位，无空间/工序假过滤、无假全工程 Token 汇总或配额百分比。
  7. **增量稳定单测（`IP-08`）**：
     - 补充 [trace-inspector.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/trace-inspector.test.tsx)（第 5–8 段精确详情链接与只读冻结配置引导）、[quality.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/quality.test.tsx)（`summarizeQualityMetrics`、口径横幅与多批次精确 7 指标不变量）、[assistant-session.test.tsx](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/assistant-session.test.tsx)（工作台真实状态筛选芯片与 V2 预算三格卡片）及新增 [report-preview.test.ts](file:///D:/Workspace/Code/JavaScript/RiskFlow/apps/web/test/report-preview.test.ts)（三类条目严格解码与非法结构契约拒绝）。
- **架构图核对**：已对照 `design.md` 变更总览与 F1 顺序批量审批时序图逐项落实，全部消费 `ui-01` 跨阶段公共契约（`D-01`～`D-12`），未改动后端契约或 F8 系统管理页面，无规划漂移。
- **与 `proposal.md` 完成判据对应**：
  - 9 套单元回归（127 项用例）、全仓类型检查、ESLint、Prettier、生产构建、依赖边界检查、OpenSpec 严格校验、F1/F5/F4/F7/S8/S9 真实契约接线与 13 项原型演示逻辑剔除及零原型残留扫描：均已验证通过。
  - 桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放与真实 Chromium/PostgreSQL 浏览器验收（`pnpm test:browser`）：因当前 Windows 宿主机无 Docker/PostgreSQL 及 Linux X11 环境未运行，详见下节。

## 验收结论

- **结论**：`BLOCKED`（全部代码重构、9 套单元回归 127 项用例、`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm build`、`pnpm deps:check`（0 违例）、`pnpm openspec:validate`（54/54）及源码与生产构建产物 13 项原型假逻辑/外链路径扫描均已 **PASS**；仅因当前 Windows 宿主机缺少 Docker、PostgreSQL 及 Linux X11 环境，未能执行 `pnpm test:browser` 与桌面三窗口 100%/200% 原生缩放实机验收，按真实记录原则暂标为 `BLOCKED`）。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| F1/F5/F4/F7/S8/S9 全部修改与新增 Requirement 单元回归（`IP-01`～`IP-08`） | `pnpm vitest run apps/web/test/trace-inspector.test.tsx apps/web/test/quality.test.tsx apps/web/test/assistant-session.test.tsx apps/web/test/report-preview.test.ts apps/web/test/governance-groups.test.ts apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/view-mode.test.tsx apps/web/test/business-routes.test.ts` | Windows / Node 24 / Vitest 4.1.11 / 9 suites, 127 tests（含新增 4 组稳定契约用例，合成夹具） | **通过**（9/9 套件，127/127 用例） |
| 全仓复合类型检查（`IP-05`, `IP-09`） | `pnpm typecheck`（`tsc -b --pretty false`） | Windows / Node 24 / TypeScript / 全仓 | **通过**（0 错误） |
| 全仓 ESLint（`IP-09`） | `pnpm lint`（`eslint .`） | Windows / Node 24 / ESLint / 全仓 | **通过**（0 错误，0 警告） |
| 全仓 Prettier 格式检查（`IP-09`） | `pnpm format:check`（`prettier --check .`） | Windows / Node 24 / Prettier / 全仓 | **通过**（All matched files use Prettier code style!） |
| 全仓生产构建（`IP-09`） | `pnpm build`（`tsc -b && vite build apps/web`） | Windows / Node 24 / Vite 8.2.2 / 2410 modules | **通过**（exit 0，Vite 构建耗时 3.70s） |
| 全仓依赖边界检查（`IP-09`） | `pnpm deps:check`（`depcruise --config dependency-cruiser.config.cjs apps packages`） | dependency-cruiser / 985 modules, 3970 dependencies | **通过**（0 violations） |
| OpenSpec 全仓严格校验 | `pnpm openspec:validate`（`openspec validate --all --strict --no-interactive`） | 53 份主规格 + 1 个活动变更（54 items） | **通过**（54/54 passed，0 failed） |
| 源码与生产产物 13 项原型演示逻辑及外链路径防漂移扫描（`IP-09` / `D-08`） | PowerShell `Select-String` 扫描 `apps/web/src/**/*.*` 与 `apps/web/dist/assets/*.*`（关键词：`99a1626e-6b13-4974-8628-f88d94edd7d6`、`RF_STATION8`、`RF_DATA`、`appendAuditActivity`、`applyDecisionResult`、`R-GB-007`、`buildLiveTraceData`、`f5-run-replay`、`重新执行冻结重放核对`、`s8-f4-kw`、`beforeSummary`、`afterSummary`、`SRC-EXP-QUAL`、`f7-goto-export`、`RF-Workflow-Engine`、`s9ScopeMode`、`buildExportPayload`） | `apps/web/src` 与 `apps/web/dist/assets` 最新构建产物 | **通过**（源码 `SRC_HITS=0`，构建产物 `DIST_HITS=0`） |
| 实机浏览器主路径与桌面三窗口 100%/200% 原生缩放验收 | `pnpm test:browser`（F1/F5/F4/F7/S8/S9 主从布局、确认弹窗焦点、真实 JSON 下载与 1280×720 / 1440×900 / 1920×1080 × 100%/200% 原生缩放） | Windows 宿主机检测 `docker=False, psql=False`，无 Linux X11/xdotool 原生缩放环境 | **未运行**（严禁以 Mock 后端或 CSS 缩放冒充实机终态与原生缩放） |

## 审查与问题处理

- **自查发现与处理**：
  1. `AssistantSession.tsx` 初次编辑时因两处匹配 `<TechnicalDetails` 缩进，误将排队态说明重复插入了「冻结输入」字段内；已即时移除重复节点，仅保留于任务元信息底部。
  2. 初轮 `tsc -b` 检出 3 处类型细节：`AuditLogPage.tsx` 导入类型名应为 `ReviewActivityView`、`ReportExportPage.tsx` 的 `refValue` 需兼容 `ContractReferenceV1` 的 `domain-event` 分支、`QualityPage.tsx` 需以局部 `metricValue` 收窄 `null`；均已修正并复跑 `pnpm typecheck` 0 错误通过。
  3. 初轮 `eslint .` 检出 `AgentWorkbenchPage.tsx` 解构残留未用变量 `_removed`，已改为显式构造新筛选对象；初轮 `prettier --check .` 检出 7 个改动文件折行差异，已通过内置编辑工具逐项对齐，复跑 `pnpm lint` 与 `pnpm format:check` 均 0 错误通过。
  4. 新增测试初轮检出 `report-preview.test.ts` 中 `tailKind` 使用了非契约值（已修正为契约枚举 `"warning"`）及 `assistant-session.test.tsx` 新用例缺少 `SessionProvider` 外层包裹（已补齐复用文件内既有 `sessionValue`），复跑 9 套 127 项用例全部通过。
- **独立审查适用性**：本次改动严格限定于 `apps/web` 前端表现层、只读预览解码与对应单元测试，未修改后端契约、服务端代码、数据库迁移、权限判定、幂等确认原语或 F8 系统管理模块；所有写命令继续经由 `ConfirmButton` 与既有精确版本契约提交。

## 未完成事项与下一步

- **剩余未勾选任务（详见 [tasks.md](file:///D:/Workspace/Code/JavaScript/RiskFlow/openspec/changes/ui-05-decisions-trace-audit-quality-report-and-agent/tasks.md)）**：
  - `3.2`：待在具备 Docker/PostgreSQL 及 Linux X11/Chromium 的环境中补跑 `pnpm test:browser` 覆盖 F1/F5/F4/F7/S8/S9 及桌面三窗口（1280×720 / 1440×900 / 1920×1080）100%/200% 原生缩放验收，补齐实机证据后将本文件验收结论更新为 `PASS` 并勾选 `3.2`。
- **后续操作建议**：
  1. 当前第五个变更全部代码重构、9 套单元回归（127 项）、静态检查、格式检查、生产构建、依赖边界检查与 OpenSpec 校验均已通过，请审阅工作区改动并决定是否提交（本次严格遵守规则，未执行 Git 提交或归档）。
  2. 补齐实机浏览器与原生缩放验收后即可按 OpenSpec 流程归档 `ui-05-decisions-trace-audit-quality-report-and-agent`，完成全部 5 个 UI 重构变更的闭环。
