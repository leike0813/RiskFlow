# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`94ff443b1a74845d0345dc89bc6513bbb04c53db`；规划开始clean。本轮只交付规划，不把未提交工件当作Git交接检查点。
- 权威输入：proposal、三份delta、design D-01～D-10；票07、UI主文档及业务页面映射、用语、路由、设计系统、后端清单附件。规格所有权不随菜单重命名。
- 前置复用：已归档CH-1/CH-2公共设计/壳层，CH-5机理精确穿透，CH-6共享矩阵和CH-7新业务承载；两项可信流程减负的design/implementation-plan及减负handoff约束当前权限、登记资源与普通读取，不恢复逐层签发/哈希验证。
- 源码/调用者由CodeGraph和精确范围读取核实；LSP references返回 `No language server found for this action`，未取得LSP引用结果。实施时如LSP可用，先查公开契约references再修改；否则继续CodeGraph完整影响面。
- 次序：IP-01 → IP-02 → IP-03 → IP-04 → IP-05 → IP-06。可独立做局部验证，但contracts、operations、reader、routes、样式由一个集成owner串行修改。Implementation完整读取 `openspec instructions apply --change redesign-governance-workspace --json` 的contextFiles。
- 当前39-change状态无violations、doctor ok，但resumeQueue仍为C38；本包不修编排执行图，不按旧队列冒称CH-8已获派发或已实现。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | contracts ports `KnowledgeGovernanceReadBodyV1Schema/ReadPayloadV1Schema/ReadSuccessV1Schema`；`StructuredScoringRuleSchema`、VersionReference和EvidenceReference | 原联合加九正文分支；旧请求、分支、信封不改，公用strict DTO派生Web类型 | 不新增类型枚举/权限/通用正文或contracts→core依赖 |
| IP-02 | `PostgresKnowledgeGovernanceReadAdapter.read/#listDefinitions/#readRevision/#readRelease/#readBody/#readArtifactText/#bodyReadAuthorization`、`governanceArtifactPurposeCodeV1`；C17/C18/C19正式包Schema；原C04 readManifest | 所属解析后映射；SQL有界元数据；按精确登记manifest一次选合法purpose并当前读取；故障分类 | 不改生命周期/发布事务，不从全历史JS切页/目录推断正文，不尝试多用途回退 |
| IP-03 | Web operations `GovernanceBodyView/asGovernanceBody/readKnowledgeRevision/readKnowledgeRelease/listKnowledgeDefinitions`；`knowledgeShared`；`usePageQuery/useProjectPath`；ProcessModelBody | 同一API层解码；strict URL和真实页；复用工序、矩阵、证据/关联内容 | 不手写业务字段镜像、第二套模型或矩阵计算 |
| IP-04 | `MechanismLibraryPage/RuleSetsPage/RiskMatrixPage/MeasureLibraryPage/RetrievalResultPage`；新根/四页 | 真实治理目录及所选正文、业务字段、独立状态 | 不建假编辑/发布/检索，不丢CH-5机理深链 |
| IP-05 | routes/business-routes/navigation；AuditLogPage/ReportExportPage；原activities/report API；OverviewRunsSection/readRiskOverviewRunPage；SectionTabs/ConfirmButton | 统一标题和入口；审计补齐已有元数据；报告通过冻结query信封接原projection.export、真实续页/原URL和当前权限 | 不切六导航/复核，不把sourceType变业务类型，不扩B-7，不谎称当前Web已有生成 |
| IP-06 | C32 contracts/PG/HTTP、Web routes/browser、deployment composition、native-zoom现有支架 | consumer行为回归、正式宿主/真实HTTPS运行、文档与一次限定审计 | 不测静态文案/源码、用假后端/关键skip代替证据 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 1.1/1.2 | C32治理读面全部，GV-C-S01/02/03 | contracts ports正文联合及原C32契约测试 | D-03九分支、配置header、原完整规则字段/版本；strict结构及原上界；原分支映射沿原目录自动传播 | 不新route/capability/schemaVersion，不改变原六分支载荷 |
| IP-02 | 2.1/2.2 | C32三原场景、GV-C-S01/03、GV-S08/10 | governance-read adapter；原deployment与browser构造 | D-05/06 SQL限定、稳定页/总量、游标绑定；原C17/C18包映射与用途；原范围当前读取；技术错误/失败不变空 | 不扫描全历史/跨工程，不物化新结果/回执，不绕来源权限 |
| IP-03 | 3.1/3.2 | GV-S01/06/08/09/10、GV-C-S02 | operations、knowledgeShared、ProcessModelPage/共享内容 | D-03/04/07完整解码与统一引用；成套URL、类型与entry校验；目录/正文独立；工序内容共享 | 不将ruleVersion降为字符串，不把量化ref猜为release |
| IP-04 | 4.1/4.2/4.3 | 知识四页原两场景与GV-S01、GV-R2/3/4全部 | 四旧页、检索页及五新增页面、同域样式 | D-02～09真实根和四页、七配置独立区域、原规则/矩阵/措施全字段，证据/关联安全穿透；只读 | 不删精确URL，不改业务计算/导出/知识决定 |
| IP-05 | 5.1/5.2 | GV-R1/5、GV-A1全部 | routes/business-routes/navigation、AuditLogPage/ReportExportPage及API、OverviewRunsSection | D-02/04/08/09统一标题/归属/别名；原精确subject和三类时间、冻结asOf；报告来源入口、现成export生成/确认和两组真实续页 | 不切CH-9、不扩HTTP/审计查询，不以knowledge/Agent门禁阻断；不在重试生成新queryId |
| IP-06 | 6.1/6.2/6.3 | 全部delta及继承七态/证据/确认/原生缩放 | 第6/7节测试、fixtures、native-zoom、两处路线文档 | D-10真实reader分支/历史/撤权/故障、HTTPS/browser/zoom及原域回归；实现后才verification | 不预勾task或写PASS、不覆盖历史证据或现场事实 |

## 4. 调用与副作用顺序

1. 当前会话/工程门禁 → 解析URL选择器（含重复/空值）→ 清除旧对象、分页与确认并取消在途。无精确选择才查当前类型目录；精确引用直接读目标，不等目录/当前发布集合。
2. HTTP原治理读分支 → 当前工程/能力 → 拥有方精确登记 → 原工件用途、真实来源与当前可见性 → C17/C18/C19包Schema → D-03安全DTO → Web正文。C04原访问/完成及安全审计保持，失败不新增业务事实。无权/错版同形；基础设施失败保留技术分类。
3. 目录在SQL内限定project/type/filter、当前元数据与totalCount，取≤50条；返回opaque cursor，用户续一页。客户端不遍历目录补全正文或自制统计。
4. 主体、目录、可选关联/证据/配置分别状态。查看已有条目不启动模型/检索或治理命令；量化ref只呈现真实身份，精确规则链接有依据才穿透。
5. 审计原activities按原scope/subject/source/asOf分页；报告原受支持输入→预览→统一确认→原export服务完整分页/工件/审计→重新授权下载。取消零命令、失败同身份重试，已受理事实不因UI取消被谎称回滚。
6. 全部新承载和原行为取证后同版切换路由标题/调用者，保留永久旧URL。删除重复tabs、旧全历史/弱化解码和无消费者代码，不保留两份页面；CH-9仍未启用。

## 5. Schema、状态与持久化落实

- DTO和URL字段由design D-03/04固定；新增知识配置safe projection不是第二套可编辑领域Schema，不向contracts反向导入core。各完整领域校验在原拥有方；Web只解码/显示。
- 规则完整 `VersionReference`、适用规则集成员release/revision和机理CH-5引用不变。七配置保留 `projectRevisionRef/configurationSetRef`，量化ref不换最新，不新造独立内容存储/reader。
- 无DB/权限/依赖迁移；不改C16稳定定义一类型一个身份、C17/C18/C19发布/复核、C03事务、Outbox及原历史工件。只读沿原访问审计，不插业务command_receipts。报告原有事务与幂等保持。
- 原游标是短生命周期UI状态，D-05同版清空旧offset页；新游标绑定project/type/filter/offset，不维持第二套编码。当前元数据及目录总量与旧生命周期口径一致。
- 独立请求/七态/错误与取消沿原组件，不做常驻轮询或自动全库读取；错误重试保持目标。无权或缺主体引用不查询其它工程找名称。

## 6. 验收证据矩阵

本表是实施/验收的运行义务，不声称本轮规划已跑产品测试。命令从根package脚本、playwright配置及现有测试文件核实。PG用原Testcontainers及正式迁移；browser由现有测试宿主启动生产dist与真实HTTPS Cookie/PG/C04，不启动开发服务器。所有合成数据标明“合成样本，待甲方复核”。永久测试只扩行为/边界，复用fixture，不静态断言工件文本、标题字面量或内部调用顺序。

### Requirement/Scenario 全量归属

| Requirement | 全部Scenario（原名称或稳定ID） | D-ID | IP-ID |
|---|---|---|---|
| 知识治理四页必须呈现列表、详情与版本事实 | 按审核状态筛选列表；详情呈现精确版本正文；GV-S01 | D-03/04/05/07 | IP-01/02/03/04/06 |
| GV-R1 | GV-S02/03 | D-01/02/08/09 | IP-04/05/06 |
| GV-R2 | GV-S04/05 | D-03/04/06/09 | IP-01/02/03/04/06 |
| GV-R3 | GV-S06/07 | D-03/04/06/07 | IP-01/02/03/04/06 |
| GV-R4 | GV-S08/09/10 | D-04/05/06 | IP-02/03/04/06 |
| GV-R5 | GV-S11/12 | D-02/08/09/10 | IP-04/05/06 |
| GV-A1 | GV-A-S01/02/03/04 | D-02/08/09/10 | IP-05/06 |
| C32知识治理只读必须覆盖列表、精确读取与当前发布集合 | 按类型与状态筛选定义列表；精确版本读取可重放；越权或不存在同形失败；GV-C-S01/02/03 | D-03/05/06/07 | IP-01/02/03/06 |

### 可运行证据

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| C32全部；GV-C-S01/02、GV-S01/06 | IP-01/06 | `packages/contracts/test/c32-read-surface.test.ts` | 原6+新9正文，真实完整ruleVersion，C18header、数值/ordinal/boolean、两阈值/三联合operator | 合法多形态decode保真；类型不符/额外字段/超限拒；原请求/结果仍成立，不pin字段顺序 | `pnpm exec vitest run packages/contracts/test/c32-read-surface.test.ts` |
| C32原三场景、GV-C-S01/03、GV-S04/05/06/08 | IP-02/06 | `packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts`、`packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts`及两域原fixture | 经C16/C17/C18正式提交/审核/发布的9分支；C17真实candidate用途与旧登记package用途；历史deactivated、当前不同版、撤一必需来源、无关来源新增、技术故障 | 正式C17发布不是因purpose错配拒绝；旧已登记用途仍精确只读，无manifest/越界用途拒绝；来源当前交集及必要字段；无关授权不失效；错工程/版同形；真实I/O/DB失败保留技术错误/重试 | `pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts` |
| 目录筛选/边界、GV-S10 | IP-02/06 | 同PG governance-read；`packages/adapters/test/knowledge-governance/fixture.ts` | 同类型真实多历史修订/发布与停用，合法单稳定定义、小页和offset边界；不同project/type/filter | 元数据/状态/总量正确；正文不靠首页；跨筛选游标拒绝；不伪造多定义来制造翻页。查询范围用少量额外诊断记录，不写源码断言 | 同上PG命令 |
| GV-C-S01/03与正式分支、原6类型 | IP-01/02/06 | `apps/api/test/http-shell.test.ts`、`scripts/deployment/{api-ports,entrypoints}.test.mjs` | 原governance-read唯一route、port注入/缺失、正式composition和readManifest回调；真实reader断言归PG/browser | 路由/OpenAPI使用扩展同一结果Schema；未注入明确失败；新增body不被C09剥掉或视为unsupported；正式C17用途实际读取不以mock echo证明 | `pnpm exec vitest run apps/api/test/http-shell.test.ts scripts/deployment/api-ports.test.mjs scripts/deployment/entrypoints.test.mjs` |
| GV-S08/09/10/11；GV-A-S02 | IP-03/05/06 | `apps/web/test/business-routes.test.ts`、`routing-context-actions.test.ts` | 原机理release/entry；新四路由、knowledgeRevision、definitionType，审计旧别名及subject | 精确成套选择/重复空值拒；工程revision不混知识修订；未知路径仍未找到，原CH5/6/7地址不变；行为而非标题文案 | `pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` |
| GV-S01～11、GV-C-S01/02/03、原证据两态 | IP-03/04/06 | `apps/web/test/browser/read-only.spec.ts`、`identification-review.spec.ts`；真实business-server | 正式build；规范/案例/七配置已正式登记；历史机理/模型/指标；目录和附加源独立故障/慢读；knowledge-only与无Agent账号 | 根/四新增页面真实正文；规则完整区间/版本；阈值分离；量化ref不猜release；旧CH5穿透；非法选择不默认；工程切换旧内容不闪、故障不清合法主体；不发送知识命令/模型请求 | `pnpm build && pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts` |
| GV-A-S01～04、GV-S03/11 | IP-05/06 | `apps/web/test/browser/agent-audit-operations.spec.ts`；`api-client-openapi.test.ts`/`confirmation.test.ts` | 审计/报告-only无知识/Agent、精确subject、分页活动、原报告策略/query/历史；首次来源来自总览原queryResultRef；撤权/超限/取消/迟到响应 | 从治理/旧URL可达；三类时间/命令/主体保真；取消零生成，真实新增工件/审计及下载；重试queryId/requestedAt/payload不变；错误输入不回落最新；预览/历史实际续页 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts`；`pnpm exec vitest run apps/web/test/api-client-openapi.test.ts apps/web/test/confirmation.test.ts` |
| GV-S11与原矩阵/报告行为 | IP-03/04/05/06 | `assessment-warning-response.spec.ts`、`read-only.spec.ts`及PG report原测试 | 同一历史matrixRef/评估冻结矩阵；原报告查询工件 | 新治理矩阵/业务落点均由所给版本显示，原评估/处置深链无回归；报告完整有界且下载前当前判权 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/read-only.spec.ts`；`pnpm exec vitest run packages/adapters/test/workflow/postgres-report-export.test.ts` |
| GV-S12；七态/确认继承 | IP-04/05/06 | `apps/web/test/browser/native-zoom.mjs` | DISPLAY或独立Xvfb、Chromium与xdotool、正式业务host；三外窗口×100%/200%原生缩放 | 九入口/长正文/二维表格/矩阵/错误/证据/报告确认可键盘使用，scrollLeft实际变化；不以CSS zoom/截图非空代替 | `node apps/web/test/browser/native-zoom.mjs`（本IP改为本包场景/新证据目录，保留已归档证据） |
| 类型/SSOT/公共调用者、全场景整合 | IP-01～06 | 原脚本、Web确认/SSR用例 | 已安装锁定依赖，零安装；全部同版消费者 | 契约和穷尽switch不漏、无反向依赖/新锁文件；原七态/确认/安全错误无回归 | `pnpm typecheck`；`pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`pnpm deps:policy`；`pnpm exec vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx`；`openspec validate redesign-governance-workspace --strict --no-interactive` |

## 7. 文件清单与升级条件

### 修改（既有）

| IP-ID | 精确路径集合 | 范围 |
|---|---|---|
| IP-01 | `packages/contracts/src/ports/index.ts`；`packages/contracts/test/c32-read-surface.test.ts` | D-03九正文safe DTO、原规则/版本字段、原C32边界测试；现有ports子路径自动导出，不加近义re-export |
| IP-02 | `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-read.ts`；`packages/adapters/test/knowledge-governance/{fixture.ts,postgres-knowledge-governance-read.test.ts}` | D-03/05/06类型映射、原purpose、有界目录、当前范围/错误/句柄；真实生命周期fixture |
| IP-02/06 | `scripts/deployment/{start.mjs,composition/api-ports.mjs,api-ports.test.mjs,entrypoints.test.mjs}`；`apps/web/test/browser/business-server.mjs`；`demo/test/browser/server.mjs` | foundation现有readArtifactManifest传入正式reader；两个host的governanceRead及measureReleaseReader全部同步必需readManifest回调。原PG读测试构造同样同步；不得只改新页面构造或增加无manifest默认fallback |
| IP-02/06 | `packages/adapters/test/identification-knowledge/{fixture.ts,postgres-identification-knowledge-adapter.test.ts}` | 复用真实C17导入/发布及C04登记工件，证明治理reader能读正式candidate用途，旧package用途用既有登记保留；仅测试/fixture，不改C17生产生命周期 |
| IP-03 | `apps/web/src/api/operations.ts`；`apps/web/src/pages/knowledgeShared.tsx`；`apps/web/src/pages/ProcessModelPage.tsx` | 原body/type/decoder、完整rule字段/version、游标、strict选择/标题/tabs；抽出活工序正文共享 |
| IP-04 | `apps/web/src/pages/{MechanismLibraryPage,RuleSetsPage,RiskMatrixPage,MeasureLibraryPage,RetrievalResultPage}.tsx` | 真实目录及精确详情、独立错误和业务字段；机理历史URL原样保留；检索仅原结果 |
| IP-04 | `apps/web/src/pages/{MechanismLibraryPage,RuleSetsPage,RiskMatrixPage,MeasureLibraryPage,RetrievalResultPage}.css` | 现有五份样式仅调整本域长正文、局部滚动与单标题；四新增页面共享新governance.css，不创建重复主题 |
| IP-05 | `apps/web/src/app/{routes,business-routes}.ts`；`apps/web/src/shell/navigation.ts`；`apps/web/src/pages/{AuditLogPage,ReportExportPage,OverviewRunsSection}.tsx`；`apps/web/src/pages/ReportExportPage.css`；`apps/web/src/api/agentAuditOperations.ts` | 根与四新增路由/标题源；审计报告section/activeNav、subject元数据/asOf/分页；原总览结果报告链接、prepareReportExport/sendReportExport冻结query信封、原preview/history游标和取消；HTTP仅增加D-08批准的preview可选游标，不改client通用传输 |
| IP-05/06（用户批准的预览接缝修正） | `packages/core/src/workflow/report.ts`；`packages/adapters/src/workflow/postgres-report-export.ts`；`packages/adapters/test/workflow/postgres-report-export.test.ts`；原 Web 报告 API/页面 | D-08 原 preview 增加可选 C31 游标并固定有界续页；当前授权与精确来源绑定由原 reader 校验，覆盖长游标、终页和串来源拒绝；此三文件是 §7 保护范围的明确例外，不改变其它 core 领域规则 |
| IP-05/06（审计续页根因修复） | `packages/adapters/src/review-audit/postgres-review-audit-read.ts`；`packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts` | 将原业务审计来源纳入现有 `(recordedAt, sourceType, activityId)` 游标边界，避免后页重复首页；不改审计查询、权限或记录语义，新增同时间边界与终页回归 |
| IP-06 | `apps/api/test/http-shell.test.ts`；`apps/web/test/{business-routes,routing-context-actions,api-client-openapi,confirmation}.test.ts`；`apps/web/test/ssr-shells.test.tsx` | 实际consumer行为与原确认；不重pin文案/静态拷贝 |
| IP-06 | `apps/web/test/browser/{read-only,identification-review,agent-audit-operations,assessment-warning-response}.spec.ts`；`apps/web/test/browser/{server,business-server,native-zoom}.mjs` | 原真实宿主/HTTPS、跨页权限/历史/失败和native-zoom；新证据目录，不覆旧证据 |
| IP-06 | `.scratch/ui-redesign-spec/issues/07-change-slicing-and-spec-landing.md`；`.scratch/riskflow-master-plan/prototypes/ui-redesign-spec.md`；本change工件 | 本轮planning/apply-ready落点，实施后再回灌真实命令/证据/未覆盖边界 |

### 新增

- IP-04：`apps/web/src/pages/GovernanceWorkspacePage.tsx`、`ProcessModelGovernancePage.tsx`、`StandardLibraryPage.tsx`、`CaseLibraryPage.tsx`、`IndicatorConfigurationPage.tsx`。五文件分别为真实根和四已决议页面，不是占位包装。
- IP-03/04：`apps/web/src/pages/ProcessModelContent.tsx`，从原 `ProcessModelBody` 提取的真实内容供两承载共享；`apps/web/src/pages/governance.css` 只承载本域新布局，不新建主题令牌。
- IP-06：实现后本change `evidence/` 实际运行工件；Finalizer在实现/审阅检查点后才创建 `verification.md`。默认不新建永久测试文件，按上表扩既有consumer边界。

### 删除与保护

删除被替代的重复tabs/解码/全历史JS切片及无消费者私有代码；不删除原精确URL、共享模型/矩阵逻辑或原错误处理。旧知识页面就地修改，无整文件删除计划。demo原型、研究原件、已归档文档/证据、数据库/工件历史、生产评分/治理写模块、Worker图、Electron、部署配置与编排台账保护；`packages/core/src/{identification-knowledge,assessment-config,scoring-rules}` 只作为读取事实源，本包不修改其业务Schema/规则。

所有公开联合消费者必须同版兼容。现有原六分支仍不变，demo只消费原六分支可保持不改；如类型检查发现原同语义consumer穷尽处理受影响，先列精确路径升级施工图，不用全仓同名替换扩大允许集合。

### 升级条件

基线漂移使符号/接缝失效；需变更design DTO/URL、知识写语义、权限/角色、持久化/事务/迁移/依赖/预算；需独立量化标准reader或新投影/跨工程/审计时间窗；必须改白名单外文件或读取研究原件；必需命令不存在或环境不可达——升级，不默认latest、不造引用/样例/假fallback、不静默缩范围。普通范围内实现/fixture/测试失败由当前Implementation/Finalizer修复，不回派已结束角色。

## 8. 验收 Agent 授权与限定审计

Finalizer按三份delta、D-01～D-10、IP-01～IP-06核验—范围内修复—回归；完整读取apply contextFiles，记录输入/最终HEAD、未提交叠加边界、实际命令/失败修复及未执行项。最多一次限定审计：来源当前授权交集、历史精确版本/类型、九分支安全DTO及故障分类、审计报告独立授权与确认/撤权。Auditor在自身活动Task闭合已批准普通缺陷并更新同一verification；真实reader/browser/原生缩放或必要审计缺失不得PASS。不以工件齐备、已勾tasks或技术合成验收冒称甲方/正式部署完成。
