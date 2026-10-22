# Verification

## 验收对象

- Change：`redesign-governance-workspace`（schema `orchestrated-delivery`，工件目录 `openspec/changes/redesign-governance-workspace/`；施工基线 `94ff443b1a74845d0345dc89bc6513bbb04c53db`）
- 输入实现 HEAD：`44e4802384c4f9f20f642922d1cbc63e44747e25`（`plan: 完成redesign-governance-workspace的规划及change起草`）＋未提交工作区叠加（实现 Agent 交付的 32 个已跟踪改动 + 8 个新增源文件 + 30 张原生缩放证据 + `evidence/native-zoom.json`）
- 最终验收 HEAD：`44e4802384c4f9f20f642922d1cbc63e44747e25` ＋**未提交工作树**（本轮共 34 个已跟踪文件改动、+4432/−941；9 个新增未跟踪路径：`apps/web/src/pages/{CaseLibraryPage,GovernanceWorkspacePage,IndicatorConfigurationPage,ProcessModelContent,ProcessModelGovernancePage,StandardLibraryPage}.tsx`、`apps/web/src/pages/governance.css`、`packages/adapters/src/identification-knowledge/purposes.ts`、`openspec/changes/redesign-governance-workspace/evidence/`（含 `native-zoom.json` 与 30 张 PNG））。**本轮不创建提交、分支、合并或归档**：最终验收对象是「该 HEAD ＋ 未提交工作树」，不是任何 Git 检查点。
- 验收 Agent：Finalizer（`ChangeFinalizer`）；本轮限定审计由独立会话 Targeted Auditor（`ChangeFinalizer.GovernanceTargetedAudit`）执行，结论并入本工件。

## 结论

**PASS**（工程验收结论，非甲方验收、非正式部署取证）。

边界：本结论只覆盖本 change 在已批准范围（design D-01～D-10、IP-01～IP-06）内的实现与工程验收——8 条 Requirement、22 个 Scenario、14 项实施任务的证据齐备，限定审计已闭合且无待执行审计。它**不**等于：

- 甲方（中铁建华南建设有限公司）对业务规则、指标体系、量化标准、风险矩阵与处置口径的审核或验收；
- 正式部署取证（正式跨 VM 宿主、签名/多平台安装、禁网、本地介质、4090 实机与真实甲方资料）——这些归 C38 路线；
- 功能终局验收（真实业务终态、权限、预算、审计与追溯的现场证据）。

全部治理与风险/报告数据均为**合成样本，待甲方复核**（`evidence/native-zoom.json` 的 `qualification` 字段同此声明）。知识治理全程只读：无知识写命令、无导入/编辑器/送审/发布/停用/回滚 UI、无独立量化标准发布流程；未新增 npm 依赖、锁文件、权限、数据库迁移；CH-9 六导航/搜索/停靠组合未启用，七项一级入口与旧复核入口保持原状。

## 核验与修复证据

### 静态与构建门（最终树重跑）

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 全部 IP-ID（静态门禁） | `pnpm typecheck` | exit 0（**须** `NODE_OPTIONS=--max-old-space-size=16384`；默认 4 GB 堆下 `tsc -b` 触发 `FATAL ERROR: Ineffective mark-compacts near heap limit`，属本机堆上限，非类型错误；`pnpm build` 内同一 `tsc -b` 在 16 GB 堆下通过） |
| 全部 IP-ID（静态门禁） | `pnpm lint` | exit 0，无输出 |
| 全部 IP-ID（静态门禁） | `pnpm format:check` | `All matched files use Prettier code style!` |
| 全部 IP-ID（静态门禁） | `pnpm deps:check` | `✔ no dependency violations found (737 modules, 2684 dependencies cruised)` |
| 全部 IP-ID（静态门禁） | `pnpm deps:policy` | `dependency policy: OK` |
| 全部 IP-ID（工件门禁） | `openspec validate redesign-governance-workspace --strict --no-interactive` | `Change 'redesign-governance-workspace' is valid` |
| 全部 IP-ID（生产构建） | `NODE_OPTIONS=--max-old-space-size=16384 pnpm build` | exit 0（`tsc -b` + `vite build apps/web`），`apps/web/dist` 重建并用于全部浏览器取证 |

### Requirement / Scenario 核验

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| **C32 知识治理只读必须覆盖列表、精确读取与当前发布集合** — 按类型与状态筛选定义列表 | `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts`：`governanceCatalogStateSql`/`governanceCatalogFilteredSql`（SQL 内限定工程/类型/筛选，`updatedAt DESC, definition_id ASC` 稳定序，`LIMIT/OFFSET` 有界页，count 由数据库计算）；`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts`（含 `list-definitions 按类型返回生命周期状态与版本摘要（无正文）`、`list-definitions 支持生命周期筛选与关键字`、`目录总量由数据库计算，跨筛选游标被拒绝，历史详情不依赖目录`） | 通过：目录只返回标识/版本/审核状态摘要，不含正文、不累计全库；关键字只匹配既有定义身份 |
| **C32** — 精确版本读取可重放 | 同上 PG 用例 `read-definition-release 返回矩阵正文且可重放`；审计新增第二个矩阵修订/发布（`rev-matrix-2`/`rel-matrix-2`）证明读到的始终是所选版本；`apps/web/test/browser/read-only.spec.ts` 用例 `工序模型：显式发布版本与节点定位不被当前集合替换` | 通过：同一引用重放同一内容，发布后不回退旧版本也不混入新修订 |
| **C32** — 越权或不存在同形失败 | PG 用例 `越权、跨工程与不存在同形失败`；审计新增 `manifest 必须同工程同精确工件，否则同形拒绝`；`classifyArtifactReadError` 将 `ARTIFACT_ACCESS_DENIED`/`ARTIFACT_REFERENCE_NOT_FOUND` 映射同形 `denied` | 通过：列表与精确读取均不泄露目标存在性 |
| **C32 / GV-C-S01 新知识正文沿同一精确读取 | `packages/contracts/src/ports/index.ts` 九个新 `definitionType` 分支（`standard-library`、`case-library`、`indicator-system`、`indicator-field-mapping`、`weight-set`、`scoring-strategy`、`risk-acceptance-threshold`、`monitoring-warning-threshold`、`joint-trigger-policy`）；`pnpm exec vitest run packages/contracts/test/c32-read-surface.test.ts` → 19 passed（含 `规范与案例正文保留原条目字段与来源`、`指标体系三种值种类与量化区间实体保真`、`字段映射保留来源与换算判别联合`、`权重两侧与评分策略两形态保真`、`两类阈值分别可读且联合规则三种 operator`、`拒绝类型不符、额外字段与超限`）；PG 用例 `九类新增正文按正式 Schema 解析并保全原字段与版本`；`apps/api/test/http-shell.test.ts` 用例 `carries the new knowledge body branches through the same result schema` | 通过：九分支沿同一精确读取与同一结果 Schema 承载，无第二套正文 Schema、无不透明字段袋、无跨类型正文 |
| **C32 / GV-C-S02 规则量化身份不被弱化** | `packages/contracts/src/ports/index.ts:3929-3944` `ruleVersion: VersionReferenceSchema`（完整实体＋版本，未压成 versionId）；`apps/web/src/api/operations.ts` `asScoringRuleMember`/`asRuleSetMember`/`asRuleSetDecision` 改用 `asVersionRef`；`apps/web/src/pages/IndicatorConfigurationPage.tsx` 保留 `quantizationIntervalRef` 实体/版本并标注「无已登记关联的量化区间正文」；browser 用例 `治理根与新增四个承载呈现真实目录、量化配置与只读事实` 断言 `demo-indicator-settlement` 与无关联标注 | 通过：规则阈值/区间/例外与量化引用均按原实体与版本呈现；无独立量化标准定义/发布流程，未按名称或当前发布替换 |
| **C32 / GV-C-S03 撤权与技术失败各自收口 | 审计修复后的 `PostgresKnowledgeGovernanceReadAdapter.read`（授权复核失败→`AUTHORIZATION_DENIED`；操作内异常→`TRANSIENT_FAILURE`）与 `classifyArtifactReadError`；PG 用例 `正文内容问题不可重试收口，基础设施故障保留可重试分类`（JSON 解析失败/Schema 不符/超 4 MiB→`UNSUPPORTED_CONTRACT`+`retryable:false`；存储 I/O、未知错误、缺失完成回执、manifest 异常、真实 DB 故障→`TRANSIENT_FAILURE`+`retryable:true`）与 `来源当前授权交集：无关新增来源不失效，撤一必需来源同形拒绝` | 通过：撤权在披露正文前同形拒绝；技术故障保留可重试性，绝不改写为权限拒绝；合法正文不因无关来源新增而失效 |
| **GV-A1 治理内审计与报告必须保持独立授权和原能力 / GV-A-S01 无知识权限访问审计报告** | `apps/web/src/app/business-routes.ts`（`/review-audit/audit`、`/report/export` 的 `section: "knowledge"`、`requiredViewCapability: null`）；`apps/web/src/app/routes.ts`（治理根 `requiredViewCapability: null`，`/review`→`/review-audit` 段边界别名保留）；`apps/web/src/shell/navigation.ts` 仍为七项一级入口；`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts` → 16 passed（含 `三条业务窄读对工程成员成立…`、`纯系统管理员在三条业务窄读口同形失败，在运维面照常可用`、`reviewer 无 Agent 权时仍能打开精确复核和原决定确认`） | 通过：无知识/Agent 权仍可用获准的审计与报告；无权区域不披露内容与数量；旧复核入口未被切断 |
| **GV-A-S02 审计真实筛选与续页** | `apps/web/src/api/agentAuditOperations.ts` `readReviewActivities`（透传 `subjectRef`/`targetRef`/`reviewTaskRef`/`reviewDecisionRef`/`waitingRunRef`/`commandId` 与 `occurredAt`/`recordedAt`/`persistedAt` 三类时间、`asOfRecordedAt`）；`apps/web/src/pages/AuditLogPage.tsx`（固定 `asOfRecordedAt` 续页、筛选/工程切换清空游标与已追加页、审计修复后的迟到续页序列守卫）；`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` → 29 passed | 通过：仅按支持的筛选读有界活动；改变筛选或工程清空旧游标与旧活动；刷新保留合法精确主体；失败显示安全原因并可重试，不变成空流水 |
| **GV-A-S03 报告确认取消与真实下载** | 新增 browser 用例 `报告生成经统一确认：取消零生成命令，确认按冻结查询信封生成，重试复用同一身份`（取消后 `projection.export` 请求数 0；确认后请求体为冻结查询信封 `schemaVersion:"1"`＋`queryId`＋`requestedAt`＋`payload{sourceRef,exportPolicyRef}`，无 `commandId`/`issuedAt`；响应丢失后「重试」复用逐字节相同的信封）；`apps/web/src/api/agentAuditOperations.ts` `prepareReportExport`/`sendReportExport`（复用既有 `projection.export` 查询分支，非命令）；`apps/web/src/shared/confirmation.ts` 重试复用同一 `plan`；`pnpm exec vitest run packages/adapters/test/workflow/postgres-report-export.test.ts` → 9 passed（含 `同源同策略重放返回同一引用，且不产生第二份逻辑报告或重复审计`、`并发重放同一导出身份时不重复写收据、审计与工件`）；原生缩放证据 `reportConfirmationCancelled: true`、`writeCommandsSent: 0` | 通过：取消零生成命令；确认沿原冻结身份生成完整工件；同键重试不重复副作用；下载内容可与工件核对；不输出资料原文、模型响应或思维链 |
| **GV-A-S04 撤权超限与上下文变化** | `packages/adapters/test/workflow/postgres-report-export.test.ts` 用例 `绑定与尾之间撤销导出权限时按失败收口，撤权后读取也不放行`、`策略的页数、条目与字节上限是硬边界，超限不返回部分报告`、`C04 工件失败不发布成功引用，原身份重试后生成同一工件`；`apps/web/src/pages/ReportExportPage.tsx` 与 `AuditLogPage.tsx` 的审计修复（预览/下载/续页序列守卫：切换工程、来源、策略、筛选即作废在途请求与旧状态，迟到对象 URL 被撤销而非保留） | 通过：服务端拒绝如实呈现，不下载伪完整内容，不自动改用新版本/新身份，迟到结果不覆盖新上下文 |
| **知识治理四页必须呈现列表、详情与版本事实** — 按审核状态筛选列表 | `governanceCatalogStateSql` 派生 `published/deactivated/in-review/draft` 生命周期（来自发布/停用/复核事实，不采信候选自述）；`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts` 用例 `目录总量由数据库计算，跨筛选游标被拒绝，历史详情不依赖目录`；`apps/web/src/pages/knowledgeShared.tsx` `useGovernanceCatalog`/`GovernanceCatalogSection`（`共 N 条` 取服务端 `totalCount`） | 通过：同工程同筛选的真实服务端页；不把当前页条数标为全工程总数 |
| **知识治理四页** — 详情呈现精确版本正文 | `readExactSelection`＋`readExactGovernanceBody`（成套参数直读目标，类型不符即 `NOT_FOUND`）；browser 用例 `工序模型：显式发布版本与节点定位不被当前集合替换`、`工序模型从缺省选择切到空发布参数时拒绝旧成功态`；PG 用例 `…历史详情不依赖目录` | 通过：直接读取所选精确版本，刷新不混入当前发布，详情不依赖目录首页包含目标 |
| **GV-S01 规则和配置正文不丢业务字段** | `apps/web/src/pages/RuleSetsPage.tsx`（`definitionType` 二选一＋精确选择；表格列 `阈值·区间·例外` 呈现 `scoringThresholds`/`gradeIntervals`/`exceptionClauses`）；`apps/web/src/api/operations.ts` `asScoringRuleMember`（补 `scoringThresholds`/`gradeIntervals`/`exceptionClauses`/`evidenceLocator`）；browser 用例 `知识治理四页呈现真实发布事实且无写入口`；contracts 19 passed | 通过：规则阈值/区间/例外、成员精确版本与筛选原因可核对；候选审核标记不把已发布版本降为待审 |
| **GV-R1 治理根与二级承载必须真实可达 / GV-S02 根页和四新增承载** | `apps/web/src/pages/GovernanceWorkspacePage.tsx`（九入口＋`readCurrentReleaseSet` 概览，不加载全工程正文）；`apps/web/src/pages/{ProcessModelGovernancePage,StandardLibraryPage,CaseLibraryPage,IndicatorConfigurationPage}.tsx`；browser 用例 `治理根与新增四个承载呈现真实目录、量化配置与只读事实`（九入口链接、根页标题、当前发布概览、七配置区域标题、`demo-indicator-settlement`、标准/案例真实空态、`PN-EXPAND-02`、无写按钮） | 通过：各入口可达真实目录/精确正文与合法空态；根页不再停留在未交付贡献状态；未加载全工程正文计算概况 |
| **GV-S03 权限独立且不提前组合** | `apps/web/src/shell/navigation.ts` 七项一级入口（无 dock/搜索/助手）；`apps/web/src/app/business-routes.ts` 审计/报告保留各自权限与原 URL；agent-audit-operations 16 passed | 通过：已授权承载独立可用，无权区域不披露内容，旧复核队列仍可达，未提前发布 CH-9 组合 |
| **GV-R2 工序规范与案例必须呈现各自正式正文 / GV-S04 工序模型治理与业务视图分工** | `apps/web/src/pages/ProcessModelContent.tsx`（从原 `ProcessModelBody` 提取的真实内容，被 `ProcessModelPage.tsx` 与 `ProcessModelGovernancePage.tsx` 共同消费，不复制第二份模型事实）；browser 用例 `工序模型页呈现已发布模型的节点、监测指标与依赖关系` 与 `治理根与新增四个承载…`（`PN-EXPAND-02`） | 通过：真实节点、关系、版本与五工序覆盖可核对；治理选择不改写识别业务模型，草稿不冒充生效版本 |
| **GV-S05 标准与案例来源可核对** | `apps/web/src/pages/StandardLibraryPage.tsx`（标准身份/精确版本/条款定位/已登记条文/适用性/证据；`retrievalText` 缺席即如实标注「该条目未登记条文正文」，不从资料原文补足）、`CaseLibraryPage.tsx`；PG 用例 `九类新增正文按正式 Schema 解析…`（标准/案例按 C17 正式 Schema 解析，案例以真实 `IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1` 登记）；browser 用例断言标准/案例真实空态 | 通过（有边界，见「后续注意事项」）：正式宿主/浏览器种子未播种 C17 规范标准库与类比案例库发布，浏览器证据只覆盖真实空态；正文解析与真实用途读取由 PG 用例证明 |
| **GV-R3 指标量化权重及两类阈值必须分别追溯 / GV-S06 指标量化和字段权重版本保真** | `apps/web/src/pages/IndicatorConfigurationPage.tsx`（七类配置各自 `GovernanceCatalogSection` 独立读取；量化区间显示 `entityId@versionId`＋「无已登记关联的量化区间正文」，无假跳转）；contracts 用例 `指标体系三种值种类与量化区间实体保真` | 通过：原指标与量化区间实体/版本保持不变；其它配置明确各自版本；不按名称或新版补齐，不重算 P/C 或风险等级 |
| **GV-S07 阈值分离与局部缺席** | `IndicatorConfigurationPage.tsx` 七个独立配置区（各自 `usePageQuery` 与独立七态，失败互不清除）；browser 用例断言七个配置区域标题同时可见 | 通过：两类阈值分别呈现，风险接受阈值不变成监测默认值；其它成功正文保持可用，不显示伪完整配置集合 |
| **GV-R4 精确治理选择与附加来源必须独立收口 / GV-S08 历史精确深链与目录失败** | `readExactSelection`（`release/releaseVersion` 与 `knowledgeRevision/knowledgeRevisionVersion` 两套互斥成套参数）+ `readExactGovernanceBody`（直读目标，类型不符即拒绝）；`MechanismLibraryPage.tsx` 保留 CH-5 `release/releaseVersion/entry` 深链；browser 用例 `工序模型：显式发布版本与节点定位不被当前集合替换`；PG 用例 `…历史详情不依赖目录` | 通过：目录为空/失败或当前发布改变时仍直读同一获准目标；附加来源失败不替换或抹除正文 |
| **GV-S09 非法选择失败闭合** | `pnpm exec vitest run apps/web/test/business-routes.test.ts` 新增 `describe("治理精确选择参数")`：发布/修订互斥与成套、缺项/重复/空值拒绝、`entry` 无版本拒绝、`readEntryParam` 重复/空值拒绝、三键成套与 `kind !== "query-result"` 拒绝（该文件 10 passed；`apps/web/test` 全量 107 passed） | 通过：安全拒绝定位，不显示目录首条或另一个版本，不把查询参数当授权 |
| **GV-S10 翻页切换和迟到响应** | `decodeCatalogCursor`＋请求侧游标绑定（工程/类型/状态/关键字任一变化即 `denied`，跨筛选游标不串）；`apps/web/src/api/engineering.ts` `usePageQuery`（AbortController＋序列号双重守卫，过时结果不写回）；`GovernanceCatalogSection` 的 `selectionKey`/游标清空；PG 用例 `跨筛选游标被拒绝` | 通过：清空不匹配的游标/选择和旧内容，后续页不串工程或筛选，迟到结果不覆盖新页面，失败重试仍指原合法查询 |
| **GV-R5 治理发布必须保全入口与桌面可访问性 / GV-S11 地址切换和真实运行证据** | `apps/web/src/app/{routes,business-routes}.ts`＋`knowledgeShared.tsx` 的 `KNOWLEDGE_ROUTE_TITLES_V1` 单一标题源；`apps/web/test/business-routes.test.ts` 29 passed（永久旧地址与 `/review/audit` 别名解析）；browser read-only 32 passed（含硬刷新恢复与历史深链）；报告原命令未丢（`projection.export` 查询分支复用） | 通过：同一规范承载保全工程/修订/来源与精确版本，硬刷新和返回可重建；知识页无假写入 |
| **GV-S12 原生缩放和独立错误** | `DISPLAY=:98 node apps/web/test/browser/native-zoom.mjs` → exit 0；`evidence/native-zoom.json` 6 组（1280×720／1440×900／1920×1080 × 100%／200%）：`dpr` 100%=1／200%=2，CSS 视口按 200% 真实减半（1280→640、1440→720、1920→960），`pageOverflow:false`、`mainHorizontalOverflow:false`，有二维溢出处 `scrolled:true`（1280×720 两档目录＋200% 矩阵；1440×900 200% 矩阵），`focusRingVisible:true`，错误态可见且 `errorRetryable:true`，`reportConfirmationCancelled:true`、`writeCommandsSent:0`；30 张 PNG（`evidence/native-zoom/`）；本轮恢复了「整轮取证必须实际发生二维滚动」的全局断言 | 通过：真实外窗口＋原生 Ctrl+plus（非 CSS zoom/非 deviceScaleFactor）；错误与报告确认独立可达；二维区域实际局部滚动 |

### IP-ID 任务核验

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| IP-01 / 1.1 公共只读正文九分支与配置头 | `pnpm exec vitest run packages/contracts/test/c32-read-surface.test.ts` → 19 passed（含审计新增的 standard-library 513 条/17 条证据上界拒绝） | 通过：原六分支载荷不变，规则完整字段与版本保真，无新类型枚举/权限 |
| IP-01 / 1.2 结果 Schema/OpenAPI 消费者与拒绝边界同步 | `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/web/test/api-client-openapi.test.ts` → 80 passed；`scripts/deployment/api-ports.test.mjs`＋`entrypoints.test.mjs` 在 PG 组内通过 | 通过：扩展同一结果 Schema，未注入 `readManifest` 明确失败，新增正文不被剥掉或视为 unsupported |
| IP-02 / 2.1 正式 Schema 解析九类正文与一次用途选择 | PG 组 138 passed（含 `九类新增正文按正式 Schema 解析并保全原字段与版本`、`C17 正式候选用途与旧已登记用途都按精确登记读取`）；`packages/adapters/src/identification-knowledge/purposes.ts` 为两侧共用的用途常量 | 通过：正式 C17 候选用途不再因用途错配被拒；旧已登记用途仍精确只读；无 manifest/用途越界同形拒绝 |
| IP-02 / 2.2 有界目录、游标绑定与不依赖目录的历史详情 | 同 PG 组（`目录总量由数据库计算，跨筛选游标被拒绝，历史详情不依赖目录`） | 通过：元数据/状态/总量正确；不伪造多定义制造翻页 |
| IP-03 / 3.1 完整解码与统一 release/knowledgeRevision 选择 | `apps/web/src/api/operations.ts` 九分支解码器；`knowledgeShared.tsx` `readExactSelection`；`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` → 29 passed | 通过：`ruleVersion` 未降为字符串；量化 ref 未被猜为 release；目录与正文独立 |
| IP-03 / 3.2 工序正文共享 | `ProcessModelContent.tsx` 被两个承载共同消费；browser `工序模型页呈现已发布模型的节点、监测指标与依赖关系` | 通过：不建第二份模型事实 |
| IP-04 / 4.1 治理根、工序治理、规范库、案例库 | browser read-only 新增用例 `治理根与新增四个承载呈现真实目录、量化配置与只读事实`；`pnpm build` 通过 | 通过：真实承载、知识只读、独立失败 |
| IP-04 / 4.2 指标七配置区域 | 同上用例（七配置区域标题、量化实体/版本、单位与权重呈现） | 通过：保全量化实体/版本、字段单位、权重与两阈值/联合规则，不猜关联、不新建发布 |
| IP-04 / 4.3 旧四知识页与检索结果就地迁移 | browser read-only 32 passed＋identification-review 22 passed；`RetrievalResultPage.tsx` 未改动（已满足「仅原已登记检索结果、无自由检索框」，无需变更） | 通过：规则阈值/区间/例外、成员精确引用、矩阵/措施与历史机理深链无损 |
| IP-05 / 5.1 根与四新路由、标题、二级导航，审计报告归 knowledge | `apps/web/src/app/{routes,business-routes}.ts`、`apps/web/src/shell/navigation.ts`；business-routes 29 passed | 通过：保留原 URL 与 `/review/audit` 别名；当前复核入口与 CH-9 未启用状态不变 |
| IP-05 / 5.2 审计三类时间/主体/命令与报告生成确认 | agent-audit-operations 16 passed（含新增报告生成确认用例）；PG report-export 9 passed | 通过：报告来源由总览 `queryResultRef` 给出，不要求手拼 ID；冻结信封＋统一确认；预览/历史真实续页；取消/撤权如实收口 |
| IP-06 / 6.1 fixture 与 consumer 行为回归、全部门禁 | 静态门禁 6 项全通过；vitest 组 A/B/C/D/E/F 分别为 19／80／138／29／9／107 passed；browser 四 spec 见上 | 通过：契约与穷尽 switch 不漏、无反向依赖与新锁文件 |
| IP-06 / 6.2 原生缩放三窗口×两缩放实跑 | `DISPLAY=:98 node apps/web/test/browser/native-zoom.mjs` → exit 0；6 组结果＋30 张 PNG 写入本 change 的 `evidence/`；已归档 `2026-10-22-redesign-warning-response-workspace/evidence/` 未被覆盖 | 通过：真实运行证据，已归档记录不动 |
| IP-06 / 6.3 Finalizer 核验/修复/回归与最多一次限定审计 | 本工件；限定审计结论见下节 | 通过：已核验并填写本工件，未改写 proposal/specs/design/implementation-plan/tasks |

### 验收阶段完成的修复

**限定审计修复（独立会话 `ChangeFinalizer.GovernanceTargetedAudit`，已批准范围内普通缺陷）**

1. `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts` —— 原 `read()` 用一个大 `try/catch` 同时包住授权复核与全部 DB 操作，DB/I/O/未知技术故障被改写为 `AUTHORIZATION_DENIED`（违反 D-06）。拆分为：仅授权复核失败→同形拒绝；操作内异常→`TRANSIENT_FAILURE`（可重试）。回归：`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts` → 通过（新增 `q-database-failure` 等用例）。
2. `apps/web/src/pages/AuditLogPage.tsx` —— 审计主体三键（`subjectKind/subjectId/subjectVersion`）原本用 `params.get` 且缺项即回落为「全工程活动」，构成范围放宽。新增 `readReferenceTriple`（缺项/重复/空值/种类不符即 `invalid`），页面据此整体拒绝且**不发起任何请求**。回归：business-routes 10 passed、`apps/web/test` 107 passed。
3. `apps/web/src/pages/ReportExportPage.tsx` —— 报告来源三键原本接受非 `query-result` 种类、重复与缺项，并静默改用导出历史里的另一个来源。改为按 `readReferenceTriple(..., "query-result")` 判定，不合法即整页拒绝、不读不替换。回归同上。
4. `apps/web/src/pages/{AuditLogPage,ReportExportPage}.tsx` —— 预览/下载/续页的迟到响应会覆盖新上下文。新增请求序列号与失效清理：切换工程/来源/策略/筛选即作废在途请求与旧状态，迟到对象 URL 被撤销而非保留。回归：agent-audit-operations 16 passed、browser read-only/identification-review 54 passed、assessment-warning-response 48 passed。

**审计补齐的测试缺口**（同一会话，均为在范围内的 fixture/断言补齐）

5. `packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts`：以真实 `IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1` 登记案例包（C17 正式写入/发布实际使用的同一常量），保留旧已登记用途；补来源当前授权交集（无关新增来源不失效／撤一必需来源同形拒绝）、跨工程与工件不匹配 manifest 同形拒绝、第二个矩阵修订/发布证明精确版本读取、故障分类（内容问题不可重试 vs 基础设施可重试）——PG 组 138 passed。
6. `packages/contracts/test/c32-read-surface.test.ts`：补 standard-library 的 513 条目/17 条证据上界拒绝——c32 19 passed。
7. `apps/web/test/business-routes.test.ts`：补精确选择断言（发布/修订互斥与成套、缺项/重复/空值拒绝、`entry` 无版本拒绝、`readEntryParam` 重复/空值拒绝、三键成套与种类不符拒绝）——该文件 10 passed。

**Finalizer 本人修复**

8. `apps/web/test/browser/agent-audit-operations.spec.ts` —— 限定审计 Finding 7 指出：IP-05/5.2 点名的 `agent-audit-operations.spec.ts` 从未点击页面的「生成报告」确认控件（它用测试脚本直接发 `projection.export`），因此「确认→取消零生成／冻结信封重试同身份」没有浏览器证据。新增用例 `报告生成经统一确认：取消零生成命令，确认按冻结查询信封生成，重试复用同一身份`：首条生成请求被传输层中断 → 页面按可重试失败收口 → 「重试」复用逐字节相同的冻结信封（同一 `queryId`/`requestedAt`/`payload`）→ 请求体不含 `commandId`/`issuedAt` → 取消路径实测 0 次生成请求。回归：该 spec 16 passed（首次运行因定位器命中 2 个元素失败，已把断言收敛到「目标对象」region 后重跑通过）。
9. `apps/web/test/browser/native-zoom.mjs` —— 证据支架在改作本 change 场景时删掉了「整轮取证必须至少发生一次真实二维滚动」的全局断言，逐组合条件断言（仅当存在二维溢出才要求滚动）无法保证施工图 GV-S12 的「scrollLeft 实际变化」取证义务非空。已恢复该全局断言（取目录或矩阵任一真实滚动）。回归：`DISPLAY=:98 node apps/web/test/browser/native-zoom.mjs` → exit 0，6 组结果中 1280×720 两档目录滚动、1280×720 与 1440×900 的 200% 矩阵滚动均为实测 `scrolled: true`。
10. `.scratch/riskflow-master-plan/prototypes/ui-redesign-spec.md` 与 `.scratch/ui-redesign-spec/issues/07-change-slicing-and-spec-landing.md`（IP-06 回灌落点）—— CH-8 条目仍写「verification 留给 Finalizer」且 PG 组计数仍为旧值 124。已更新为 verification 已由 Finalizer 生成、一次限定审计已闭合（含四类修复与补齐的证据），并把 PG 组计数更正为实测 138。

**未修复但已记录的审计观察（不改变本结论）**

- 游标非法/跨筛选在 adapter 中归类为 `AUTHORIZATION_DENIED`（内容问题按同形拒绝收口），与 D-05 意图及既有已批准测试一致；改动会改变已批准期望，故不改。
- `shared/confirmation.ts` 对冻结请求做 `structuredClone`，保留副本可变但取值一致，重试仍保持同一 `queryId`/`requestedAt`；不构成身份漂移。

## 限定审计

**触发与执行**：本轮按 `IMPLEMENTATION-ORCHESTRATION-HANDBOOK.md` §5 与 implementation-plan §8 执行**一次**限定审计，由独立 Agent 会话 `ChangeFinalizer.GovernanceTargetedAudit` 完成（与 Finalizer 会话分离，Finalizer 只做审阅与最终回归）。

**审计范围（四个获准领域，实际读取范围见审计报告 AUDIT SCOPE）**

1. 来源当前授权交集：manifest 取用与身份核对、`purposeCode` 必须取自登记 manifest（不自造）、C17 正式候选用途与旧已登记用途的真实登记、来源当前授权的交集与撤权同形拒绝。
2. 历史精确版本/类型身份：`#readRevision`/`#readRelease` 的工件解析、Web 层类型校验、成套 URL 参数互斥与拒绝。
3. 九分支安全 DTO 与故障分类：字段种类/上界/领域身份保真、权限缺失→同形拒绝、内容问题→不可重试、基础设施故障→可重试、句柄按原契约释放、缺失完成回执不得当作成功。
4. 审计/报告独立授权与确认/撤权：治理入口不要求知识或 Agent 权、报告生成走既有查询信封且冻结身份、取消零生成、撤权与超限如实呈现、迟到响应不覆盖新上下文。

**审计结论**：四个领域全部核验；发现并修复 4 个在范围内缺陷（见「验收阶段完成的修复」1–4）与 3 个测试缺口（5–7）；**无升级项**——未触及公共契约、权限、持久化、事务、迁移、依赖或已批准范围；未改动 proposal/specs/design/implementation-plan/tasks，未创建 Git 提交、分支、合并或归档。

**审计证据**：`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts packages/contracts/test/c32-read-surface.test.ts` → 33 passed（审计期间）；`pnpm exec vitest run apps/web/test/business-routes.test.ts` → 10 passed；`pnpm exec vitest run apps/web/test` → 107 passed；审计后的最终回归由 Finalizer 重跑（PG 组 138、c32 19、web 全量 107、browser read-only/identification-review 54、agent-audit-operations 16、assessment-warning-response 48）。

**审计遗留项（已由 Finalizer 闭合）**：审计 Finding 7（报告生成确认/取消/重试路径缺浏览器证据）→ 已由本轮新增 browser 用例闭合并重跑通过。

## 后续注意事项

以下事项**不影响**上述 PASS 结论，但须随本包一并知悉：

1. **未覆盖边界（真实存在，不是遗漏）**
   - 规范标准库与类比案例库在正式宿主/浏览器种子中**没有 C17 发布内容**：浏览器证据只覆盖真实空态（`当前工程尚无已发布规范标准库`／`当前工程尚无已发布类比案例库`）；两类的正文解析与真实候选用途读取由 PG 用例证明，但**没有**真实正文出现在正式 Web 宿主中的截图证据。指标页七配置区域由 C18 正式发布播种，已覆盖真实正文。
   - 范围预览载荷在原契约下**没有游标位**，预览只取首屏；导出**历史**已按原游标真实续页。
   - 报告生成的确认可用性由本域读面成功推导（`projection.report-read` 与 `projection.export` 同属 `projection.export` 能力位），`projection.export` 权限位在确认面只作展示，**服务端仍为判定权**。
   - 量化区间引用没有独立登记正文，界面只保留实体/版本并标注「无已登记关联」，不提供跳转；这不是把引用弱化为名称或当前版本。
2. **工程环境**：`pnpm typecheck`（`tsc -b`）在本机默认 4 GB Node 堆下会 `FATAL ERROR: heap out of memory`；须用 `NODE_OPTIONS=--max-old-space-size=16384`（`pnpm build` 同样）。这是本机堆上限，不是类型错误，也未改动任何构建脚本。
3. **工件状态**：`tasks.md` 的 6.3（Finalizer 核验项）在本轮结束时仍为**未勾选**——Finalizer 按约定不改写 proposal/specs/design/implementation-plan/tasks，该勾选与归档由主调度在集成门禁通过后处理。本工件已生成且结论对应最终对象。
4. **工作树边界**：实现与本轮修复**全部未提交**（HEAD 仍为 `44e4802`）。本包不得被当作已提交的交接检查点；提交、合并与归档由主调度按受控流程执行。
5. **甲方与部署边界**：合成样本、待甲方复核；甲方业务规则审核与正式部署取证（跨 VM 宿主、签名/多平台安装、禁网、本地介质、4090 实机、真实甲方资料）不在本包范围。
6. **审计修复的行为变化**：审计后，畸形/缺项的审计主体三键与报告来源三键会**整页拒绝**（不再回落为全工程活动或改用历史里的另一个来源）；若外部运维书签依赖残缺 `subject*`/`source*` 参数，界面将从「宽范围视图」变为未找到/无权态。
