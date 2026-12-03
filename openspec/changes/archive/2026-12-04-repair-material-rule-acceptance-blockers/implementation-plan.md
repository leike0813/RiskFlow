# Implementation Plan

## 1. 实施基线与权威来源

- 用户已批准治理准备补案A及清洗前置调整A；IP-04按design D-11/D-12与两份补案实施。补充允许 `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 及原同名测试，仅增加内部按任务类型/工程的分页前领取范围，落实准备Worker范围，不改HTTP、持久化Schema或原租约事务。

- HEAD：`38401fcb364aa415a7b41f708febdc228db96aa5`；实际施工输入还包括当前父 change 未提交实现。正式实施前重新核对工作区、计划符号及批准设计；没有已审阅检查点不能派到新 worktree。本文不授权提交。
- 直接依赖：`reorganize-materials-and-governed-project-rules` 的已实现材料目录/采用/编制/影响契约、D-05/D-09/D-15/D-19及相关补案；已归档主规格按本 change 四份 delta 路径读取。原change仍42/44，不转移未完成任务。
- 以本 change `design.md` D-01～D-12及[问题清单](../../../../artifacts/repair-material-rule-acceptance-blockers/issues.md)为修复范围；方案及两份接续补案已批准，按实际证据推进。外部端点、秘密、基础包及固定实现检查点分别列为执行输入，不以工件存在判断业务就绪。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | 原acceptance-checklist；新issues.md | 逐项复现、记录性质与闭合证据 | 不复制成功结论、不删除原失败 |
| IP-02 | MaterialLibraryPage；readMaterialDocument；readEngineeringWorkspaceContext；listEngineeringWorkspaceSpatialRevisions；listWorkspaceSpatialScopes | 当前页名称与业务范围辅助展示，授权引用独立 | 不造历史名称快照/第二套采用 |
| IP-03 | C09RouteUnavailableError；pageStateForQueryErrorV1；useSystemRead；CompilationWorkspace | 同源OpenAPI区分缺路由与对象404，缺工序/配置明确 | 不新建readiness协议或推断权限 |
| IP-04 | createDeploymentFoundationV1；createDeploymentHostV1；HTTP知识治理分支；部署手册 | 真实配置与原治理命令接续同工程 | 不扩provision op，不后台填规则结果 |
| IP-05 | DocumentOriginalView/PdfOriginal；pdfjs资源；createDeploymentMaterialsV1；原解析重试 | 复现预览和资源故障；真实MinerU配置后续办 | 不替换原件、不用转换结果代替预览 |
| IP-06 | nextCommandId；prepareCommand；CommandConfirmationController | UUID独立身份与原确认冻结重试 | 不改服务端幂等或版本算法 |
| IP-07 | createDeploymentDispatchRegistryV1；project-rule-source-impact；PostgresOutboxAdapter；recordProjectRuleSourceImpacts | 原pending事件由完整Worker续办 | 不造事件、不删receipt、不自动发布 |
| IP-08 | main.tsx AppRoot；App；session API；原认证修订guard | 账号切换和过期安全返回复现/修复 | 不延长TTL、不保存凭据或旧确认 |
| IP-09 | 既有Vitest/Playwright；原D-19人工验收 | 聚焦回归后可见Chrome逐项复验 | headless/替身不替代真实终态 |

2026-11-25 A08 复验修订固定基线 `7c061987a0fa6a269426275d85b0460bfd8d8474`。D-14、RAB-U-S08 沿 IP-03 修改 `apps/web/src/pages/ProjectRuleCompilationPage.{tsx,css}` 的 `CompilationWorkspace`、`RuleMemberBody`、`CompilationDiffBody`，复用 `SourceDocumentContent`。扩展 `apps/web/test/project-rule-compilation.test.tsx` 及 `apps/web/test/browser/engineering-workspace.spec.ts` 既有编制用例。IP-09 将四份真实上传的合成原件、人工核验表、回执及备份保存在持久实例，并更新原验收记录。验证沿任务 2.3 和 7.3。

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 全部问题；RAB-D-S05 | artifacts/repair-material-rule-acceptance-blockers/issues.md；原验收记录 | 保存现场引用和基线，补最小复现与实际性质，不预填通过 | A01～A07成立事实及未决项 |
| IP-02 | 2.1 | RAB-U01/S01/S02/S06 | apps/web/src/pages/MaterialLibraryPage.tsx；apps/web/src/pages/DocumentWorkspace.css；apps/web/src/api/engineeringWorkspace.ts、materials.ts | 当前获权页去重读取业务名称；区分授权空间与业务修订；列表/详情/确认同一展示；技术展开、折行 | 采用命令/result Schema、原件/发布、游标与权限 |
| IP-03 | 2.2 | RAB-U02/S03～S06 | apps/web/src/api/{openapi,client,engineering,projectRules}.ts；apps/web/src/pages/ops/opsShared.tsx；ProjectRuleCompilationPage.tsx及.css | OpenAPI按pathname比较；SystemReadState增加既有unavailable呈现并保持安全404；缺前置显示实际步骤；表单纵向有界布局 | 不新增HTTP、不把拒权解释成缺配置 |
| IP-04 | 3.1 | RAB-D01/S01/S02；RAB-U-S05 | docs/operations/deployment.md；deployment/OPERATIONS.md；artifacts/repair-material-rule-acceptance-blockers/deployment-readiness.md（新文档） | 梳理实际工程绑定、策略、工序和评分配置、服务/检索输入；列原命令顺序、真实治理HTTP及需用户审核的基础包；验证缺项/完整路径 | 默认绑定/模型、直接SQL、改变purpose及完整启动严格检查 |
| IP-05 | 4.1/4.2 | RAB-W01/S01/S02；RAB-D02/S03/S05 | apps/web/src/pages/DocumentOriginalView.tsx及.css；apps/web/vite.config.ts；scripts/deployment/composition/materials.mjs；文档/实机证据 | 先证样例有效及资源/渲染路径，修唯一实际故障；配置后原件显式重试；本机/官网协议不混用 | 字节、历史引用、原解析质量/权限/资源预算 |
| IP-06 | 5.1 | RAB-S01/S01；RAB-W02/S03/S04 | apps/web/src/api/client.ts nextCommandId；apps/web/src/shared/confirmation.ts；components/ConfirmButton.tsx；api/documentWorkspace.ts | 共享命令ID标准UUID；确认重试冻结原身份；只在复现证实时修调用方身份复用 | 服务端回执/预期版本/审计，不改queryID |
| IP-07 | 5.2 | RAB-D02/S04/S05；RAB-W-S04 | scripts/deployment/start.mjs；scripts/deployment/events.mjs；packages/adapters/src/project-rules/postgres-project-rule-store.ts | 首先用原完整配置消费pending；仅对已复现注册/调度/事务接线缺陷做范围内修复 | 基础Worker领取边界、影响语义、consumer receipt、原发布/运行依据 |
| IP-08 | 6.1 | RAB-S02/S02/S03 | apps/web/src/{main.tsx,app/App.tsx,api/session.ts,api/sessionEvents.ts}；shell/AppShell.tsx；app/state.ts | 建立认证竞态/过期/账号切换复现，修可证的生命周期缺陷；不复现记录限制 | 原会话权限、主动退出落点、安全返回、不自动重放 |
| IP-09 | 7.1/7.2 | 全部 | 本change工件、新issues.md、原acceptance-checklist及部署文档 | 受影响自动化、可见Chrome与真实模型/解析分别记证；链接回原步骤 | 不勾原未完成任务、不创建提前verification |

每行测试文件在§6明确；没有复现的推测不授予无目标代码改动。仅列入诊断范围的文件允许在实际根因证实时局部修改，不因列表存在就顺手重构。

## 4. 调用与副作用顺序

1. IP-01保存现有现场与原回执，核对基线；IP-02/03/06可在同一writer中独立实施；IP-05/08复现先于修复。
2. 名称读取：原采用有界页与当前授权 → 当前页内去重原件/工程/空间读 → 页面短生命周期展示；切页/切工程/注销取消旧读取。不能因辅助失败清除已获权采用事实。
3. 确认：实际输入 → 独立commandId → 冻结请求/确认摘要 → 当前权限及预期版本 → C03原事务/审计/Outbox；响应丢失以原键重试，改输入重新确认，陈旧不换版重投。
4. 部署准备：实际工程ID和批准输入 → 原schema/发布/策略校验 → 准备可恢复配置 → 明确服务更新审阅门 → 原API/Worker启动 → 当前用户的既有治理提交/申请复核 → 真实C07决定 → 原发布命令 → 可见Chrome原编制选择/来源冻结/编制任务/反馈。
5. MinerU：核对批准真实服务 → 更新现有解析配置 → 原UI确认重试 → 原C04输出及解析登记；没有成功结果不得改历史状态。
6. 影响：原pending事件 → 完整Worker claim → 当前授权/原范围 → consumer receipt同事务登记影响与后继事件 → acknowledge；失败按原队列重试，不能手工重发已成立纠错命令。
7. IP-09只在修复和所需真实前置齐备后复验；每步完成按D-19暂停给用户核验，不擅进A09。

## 5. Schema、状态与持久化落实

- 无新增公开DTO、HTTP路径、数据库表/列、迁移或依赖。`ProjectMaterialAdoptionV1`、`MaterialDocumentResultV1`、`RuleCompilationCommandV1`、错误/确认Schema继续SSOT。
- `SystemReadState` 的内部unavailable分支映射现有七态；同源OpenAPI缺operation才成立。已有操作的隐匿404、401及技术错误分别沿原契约，不扩大权限提示。
- 名称只作附带展示：当前名称明确当前，历史缺记录明确缺项，不回填旧adoption或元数据。授权空间修订与工程业务空间修订按稳定ID关联但提交版本不替换。
- commandId更换生成来源，不改变既有ID读取、存量回执、幂等键等于命令ID、冻结issuedAt或审计事实。
- 原件/成功parse不可变；重解析/显式纠错、影响状态、业务运行冻结引用保持。配置修复不意味着重置旧任务预算或重新审核历史发布。

## 6. 验收证据矩阵

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| RAB-U01/S01/S02/S06 | IP-02 | apps/web/test/document-workspace.test.tsx；browser/engineering-workspace.spec.ts | 当前/历史采用、资料改名、缺名/撤权、分页 | 业务对象可辨认；技术展开；当前名不冒充历史；读取有界、原命令不变 | `pnpm exec vitest run apps/web/test/document-workspace.test.tsx`；`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts` |
| RAB-U02/S03/S04/S05/S06 | IP-03/04 | apps/web/test/api-client-openapi.test.ts；project-rule-compilation.test.tsx；ssr-shells.test.tsx；scripts/deployment/material-domain.test.mjs | 基础host缺端口、已装配对象404、缺工序/策略、正式来源清单 | unavailable/隐匿/缺项与空会话分开；缺项无提交；已有编制/反馈回归 | `pnpm exec vitest run apps/web/test/api-client-openapi.test.ts apps/web/test/project-rule-compilation.test.tsx apps/web/test/ssr-shells.test.tsx scripts/deployment/material-domain.test.mjs` |
| RAB-D01/S01/S02 | IP-04 | scripts/deployment/composition.test.mjs；material-domain.test.mjs；basic-read-ports.test.mjs | 配置为空/错版/真实工程绑定，原正式治理分支 | 基础与完整边界、错工程拒绝、无默认任务、真实接续步骤 | `pnpm exec vitest run scripts/deployment/composition.test.mjs scripts/deployment/material-domain.test.mjs scripts/deployment/basic-read-ports.test.mjs`；实机另按deployment-readiness逐步记录 |
| RAB-W01/S01/S02；RAB-D-S03/S05 | IP-05 | browser/engineering-workspace.spec.ts；apps/web/test/document-workspace.test.tsx；scripts/deployment/material-domain.test.mjs | 原样A06 PDF、有效多页PDF、损坏PDF、真实MinerU另验 | 实际页面/翻页/缩放/下载一致；旧资源不回写；有效/损坏与缺服务分开 | 上述资料Web/浏览器命令；`pnpm exec vitest run scripts/deployment/material-domain.test.mjs` |
| RAB-S01/S01；RAB-W-S03/S04 | IP-06 | api-client-openapi.test.ts；confirmation.test.ts；browser/engineering-workspace.spec.ts；packages/adapters/test/materials/postgres-material-store.test.ts | 固定同毫秒独立标签；原冻结重试；陈旧expectedRevision | 独立身份、不重复写；真正STALE_VERSION；同键异载荷冲突；取消零写 | `pnpm exec vitest run apps/web/test/api-client-openapi.test.ts apps/web/test/confirmation.test.ts packages/adapters/test/materials/postgres-material-store.test.ts`；资料浏览器命令 |
| RAB-D-S04/S05；RAB-W-S04 | IP-07 | scripts/deployment/lifecycle.test.mjs；packages/adapters/test/project-rules/postgres-project-rule-store.test.ts；packages/adapters/test/materials/postgres-material-store.test.ts | pending原事件、真实规则依赖、两个区段、重复/迟到与故障 | 消费后影响/后继/receipt一致，普通重解析无失效，回滚无部分成功 | `pnpm exec vitest run scripts/deployment/lifecycle.test.mjs packages/adapters/test/project-rules/postgres-project-rule-store.test.ts packages/adapters/test/materials/postgres-material-store.test.ts` |
| RAB-S02/S02/S03 | IP-08 | apps/web/test/routing-context-actions.test.ts；confirmation.test.ts；browser/read-only.spec.ts；browser/engineering-workspace.spec.ts | 真实过期、主动切账号、迟到响应 | 安全返回、无旧正文/确认、非白屏或明确故障；不自动重放 | `pnpm exec vitest run apps/web/test/routing-context-actions.test.ts apps/web/test/confirmation.test.ts`；`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/engineering-workspace.spec.ts` |
| 全部Requirement及Scenario | IP-01/09 | issues.md及真实现场记录 | 已批准方案、可见Chrome、真实服务及批准输入 | 每问题独立自动化/现场/用户结论；缺服务不记通过 | `git diff --check`；`openspec validate repair-material-rule-acceptance-blockers --strict --no-interactive`；本表自动化及D-19人工步骤 |

正文/名称仅对业务选择的关键语义与来源字段断言，不锁定完整提示语、CSS数值或snapshot。测试矩阵中的“真实服务”不能由浏览器测试host的合成模型替代。

## 7. 文件清单与升级条件

允许修改§3列出的生产文件与§6完整列出的测试文件；测试fixture仅限原文件中的现有fixture及 `apps/web/test/browser/business-server.mjs`、`packages/adapters/test/{materials,project-rules}/fixture.ts`。PDF样例仅在证实输入无效时追加到现有 `packages/adapters/test/fixtures/structured-document-conversion/`，不得覆盖A06文件；新增样例先在问题清单记名及有效性来源。

新增文档：本change所有规划工件、`artifacts/repair-material-rule-acceptance-blockers/{issues,deployment-readiness}.md`。原acceptance-checklist只追加本次修复/复验链接，不重写原失败。不删除生产文件，不改锁文件/迁移/原库。文档中命令实际不存在或路径漂移时先修施工图；不得让实现者猜CLI或随意扩大allowlist。

升级条件：需要新增公开Schema/运维写API/通用治理UI/预置op、历史名称持久化、改变权限/事务/事件语义、外部部署输入不合法、启动与治理存在循环、或必须写allowlist外文件。先给出具体发现和最小补案，不用临时helper或任意SQL走通。

## 8. 验收 Agent 授权与限定审计

验收责任在同一已批准文件集合内核验并修复普通缺陷、运行受影响回归，形成最终实现检查点后按CLI创建verification。规划阶段不创建verification。命令身份/会话/消费事务改动触发一次限定审计，关注拒权、回滚、重投和迟到；审计不替代真实服务及用户核验。

并行仅在固定检查点且获得Git/编排授权后考虑：采用展示、PDF、认证可作互不重叠辅助实现；共享API状态与commandId串行整合。当前不创建worktree、不提交、不跨writer传未提交文件。

## 9. IP-04 已批准的治理准备补案

2026-11-16用户已批准[治理准备补案A](../../../../artifacts/repair-material-rule-acceptance-blockers/governance-preparation-supplement.md)。将其中部署Schema、共享治理准备组合、start接线、识别组合按需抽取及既有部署测试文件追加到IP-04允许集；按补案字段、调用顺序与验证约束施工。IP-04/实机A08在真实部署与治理/编制前保持未完成。

## 10. IP-03 已批准的编制名称补案

2026-11-17用户在具体补案确认后回复“继续”，按 design D-13 与[编制页面业务名称补案 A](../../../../artifacts/repair-material-rule-acceptance-blockers/compilation-display-labels-supplement.md)施工。该补案列明的 contracts、adapter、部署组合、Web 页面及原测试文件加入 IP-03 允许集；仅 sources 读取结果增加 sourceLabels，按当前页精确来源及当前资格投影原始文件名。补案的字段/范围与验证覆盖 RAB-U-S07，覆盖原文/反馈/取消回归，不扩大写权限或发布范围。完成前任务2.2重新保持待办，任务7.2仍须真实界面及用户核验。

## 11. IP-10 已批准的编制质量修订

基线 `7c061987a0fa6a269426275d85b0460bfd8d8474` 加已保留的 D-14 工作区。D-15 对应 RAB-PR-S01 至 S03、RAB-U-S09。

| Requirement / Scenario | 文件与符号 | 实施与证据 |
| --- | --- | --- |
| RAB-PR-S01 | `apps/worker/src/project-rules/runtime.ts` 的 `render`，`composition.ts` 来源读取，`scripts/deployment/composition/project-rules.mjs`，`packages/adapters/src/materials/material-reader.ts`，`packages/contracts/src/{common,project-rules}/index.ts` | 新版引用选择新版提示；同一来源工具支持有界正文检索及真实段定位；复用材料工件受权读取及精确定位。 |
| RAB-PR-S02/S03 | `apps/worker/src/project-rules/composition.ts` 的 `prepareCandidate`、`validate` 和 finalize，`packages/core/src/project-rules/validation.ts`，`packages/contracts/src/project-rules/index.ts`，`packages/adapters/src/project-rules/postgres-project-rule-store.ts` | 在新任务收口时验证可执行成员及证据，复用 `prepareProjectRuleDocument` 就绪结果生成反馈及缺项；持久化现有校验、可用范围及原工件引用。发布继续走原治理事务。 |
| RAB-U-S09 | `apps/web/src/pages/ProjectRuleCompilationPage.tsx` 的 `CompilationWorkspace`、`compilationConfirmAction` | 使用当前草稿精确就绪范围显示状态并限制确认，校验页查看阻断原因。 |
| RAB-PR-S01 | `apps/api/src/app.ts` 公共文件导入路由 | 公共规范原件 HTTP 上传复用已有文件请求体上限，实机比对官方原件与下载字节。 |
| RAB-PR-S01 | `packages/adapters/src/deployment/schema.ts`、`scripts/deployment/composition/materials.mjs`、`packages/adapters/src/engineering-data/document-conversion/{schema,parsers,structured-document-converter}.ts` | 公共材料适配器沿解析请求传递受控截止时间，生产复验长规范原件；其他入口保留原截止时间。 |
| RAB-PR-S01 | `scripts/deployment/start.mjs` 的 `materialDecisionsForManifests`、`scripts/deployment/entrypoints.test.mjs` | 与现有工件授权检查一致复用已验证维护决定，避免多轮解析把同一资料的响应误作多份独立读取授权。真实长规范解析保留全部原始响应的关联。 |

聚焦回归沿 `apps/worker/test/project-rules/runtime.test.ts`、`packages/core/test/project-rules.test.ts`、`apps/web/test/project-rule-compilation.test.tsx`、`packages/adapters/test/{materials/postgres-material-store,project-rules/postgres-project-rule-store}.test.ts`、`scripts/deployment/material-domain.test.mjs`。使用 `pnpm build`、`openspec validate repair-material-rule-acceptance-blockers --strict --no-interactive` 和 `git diff --check` 验证。生产复验在原持久实例，独立准备新策略工件和复验数据，通过原发布/采用、来源冻结、任务及可见浏览器写读接口，保留原验收记录和备份。
