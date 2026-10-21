# Implementation Plan

## 1. 实施基线与权威来源

- Base commit：`c3089727e1b22b16d51ccfab9689899cab08dfd5`；规划前工作区 clean。本轮只有未提交规划工件，不代表已形成 Git 交接检查点。
- 权威输入：proposal、两份 delta、design D-01～D-09、票07、UI主文档及用语/映射/路由/设计系统/后端清单/演示叙事相关段。直接前置已归档 `2026-10-19-establish-web-design-system`、`2026-10-19-prepare-web-shell-route-and-access-seams`；保留 CH-3～CH-5 承载。
- 继承 `risk-assessment/engine`、shell/design-system、C34 domain/HTTP、quality 主规格；两项已归档减负 design/implementation-plan/handoff；归档 `complete-private-deployment-functional-acceptance` D-168/D-171 和主规格的稳定 runRef/状态版本分离。不得误将 C34 runRef 的版本当状态快照，不能为本包改写 functional/Electron 观察器。
- LSP 无配置，源码、调用方和现有测试依据 CodeGraph/精确搜索。Implementation 读取 `openspec instructions apply --change redesign-assessment-workspace --json` 的全部 contextFiles，再核对本基线及实际变化；不提前写 verification。
- 顺序：IP-01 → IP-02/IP-03 → IP-04 → IP-05 → IP-06；一个 owner 串行整合共享 operations、路由和CSS，不安排重叠 writer。运行所属小修在 IP-05 内先于 Web 无版本路径验收。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
|---|---|---|---|
| IP-01 | `identificationShared`；`business-routes/routes`；operations 的 `AssessmentRecordView/readAssessmentRecord/asApplicabilityMetadata` | 本域单标题/三个入口/精确URL；解码已有适用性和唯一record Schema | 不建新 capability、领域Schema、全站页面引擎或缓存 |
| IP-02 | `StartAssessmentPage` 的候选、输入、identity/createPlan；`prepareStartAssessment/sendStartAssessment`；原监测/知识读面 | 搬活同一表单，目录结构化选择、完整变化引用粘贴导入、原确认/幂等 | 不造外部事件、监测快照、当前默认或通用引用目录，不缩小ContractReference |
| IP-03 | `AssessmentRecordsPage/ReassessmentsPage`；`readAssessmentRecordCatalog/readReassessmentHistory` | 统一目录与按输入历史、服务端筛选和独立续页 | 不从首页证明身份、不自算总量、不猜变化原因 |
| IP-04 | `AssessmentRecordPage`；矩阵 `definitionOf/mapBounded/readEmptyGridReleases`；`RiskMatrixVersionChart/RiskBadge`；EvidenceLink/Drawer | 同页冻结依据/证据、共享精确矩阵、各来源独立状态 | 不重算P/C/分带/等级、不用当前配置或复制图表 |
| IP-05 | `AssessmentRunReadPortV1`；C30 `readAssessmentRun/#latestRunStateWith/#selectedAssessmentRun`；C25 `#readResolve/#readRunProjection`；Web run页、quality contribution、旧别名 | 内部裸ID互斥选择、所属稳定关联定向读、原安全错误；实时runRef/stateVersion分开；同版旧地址切换 | 不把稳定引用当快照、不加HTTP/持久化/权限，不改正常图推进 |
| IP-06 | 既有C34/路由/adapter/HTTP/browser/quality/deployment回归和 native-zoom | 原正式dist+真实Cookie/DB/工件/Chromium与原生缩放、一次限定审计 | 不用Mock/静态成功/关键skip，不新增文案/接线/源码断言 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
|---|---|---|---|---|---|
| IP-01 | 1.1 | 页面真实事实/AS-S01、AS-R1/AS-S09/S10；AS-S06 | 新assessmentShared；routes/business-routes；operations | D-01～04：标题/三个入口、精确选择构造与strict解析；record用唯一Schema解码并补applicability；prepareStartAssessment变化输入用完整ContractReference；移除Web重复重评原因并直接引用contracts/vocabulary | 公开DTO/分支/角色、其余域标题和确认机制不变 |
| IP-02 | 2.1/2.2 | 候选启动全部场景；取消幂等/撤权；AS-S02/S03/S09 | PendingAssessmentPage；StartAssessmentPage→新AssessmentStartSection；operations；assessment-response.css | D-04：同页展开；原空间/适用性/风险/前驱独立分页；监测按序列选快照；变化引用常用候选+粘贴完整引用、不丢复合字段；原信封与identity；移除手填数据框 | 不生成事实、不自动提交、不收窄1～64任意ContractReference，不扩大可选来源权 |
| IP-03 | 3.1 | 历史原显式入口、AS-S05；AS-R1/AS-S09 | AssessmentRecordsPage；ReassessmentsPage移入后删除；assessmentShared | D-03/05：URL entryMode/risk三键/tab；完整输入身份当前页分组；选择后原history独立分页；保留historical-backfill、前驱原因/变化精确引用 | 记录/历史所属排序、游标、原评分及冻结历史不变 |
| IP-04 | 4.1/4.2 | 记录矩阵全部；AS-S06/S07/S10；AS-S08跨页 | AssessmentRecordPage；AssessmentMatrixPage；新AssessmentMatrixSection；RiskDetailPage/RiskTraceSection；operations/CSS | D-02/05/06：合法裸记录先resolve后read；同页全部依据/证据；精确发布画矩阵；matrix参数分支和冲突拒绝；一页组间隔离；风险→就地评估、trace→精确评估 | 不碰CH7处置节点/命令；record风险ID不冒充精确风险版本，内容matrixId不冒充发布引用 |
| IP-05 | 5.1/5.2 | 运行全部/AS-S04；C34读面全部/AS-D-S01/S02；AS-R1/AS-S09/S10；AS-S01 | core/workflow service、workflow adapter、risk-assessment engine；AssessmentRunPage；routes/business-routes；quality/QualityPage | D-07：内部ref或ID选择；先当前授权/状态读，再定向稳定关联去重≤2；保留完整引用路径和stateVersion；C25不传空版本/吞上游错误；Web无版本解析回写、单在途；精确旧地址/未知后缀；质量接共享入口；删旧独立页seed | 不加状态快照、HTTP字段/分支、数据库、图状态机；原完整引用functional/desktop消费者不变 |
| IP-06 | 6.1～6.3 | 全部delta及继承确认/证据/七态/缩放 | 第6/7节既有测试、fixtures、native-zoom、UI地图 | D-09：真实初评重评、版本/来源、无版本运行、独立失败、长期旧地址与原生缩放；只一次限定审计；实施后更新实际状态 | 规划不勾task、不写verification/PASS，不把静态规划当业务证据 |

## 4. 调用与副作用顺序

1. 会话恢复/工程选择完成→解析本域URL→清旧选择/正文/游标并abort旧请求。上下文或表单变化使旧确认失效，不恢复浏览器持久业务缓存。
2. 候选/entry-context/监测目录按用户当前选择独立有界读；未选空间的外部分支、未选修订的entry-context不发空引用。前驱按完整风险输入过滤。粘贴输入经原Schema加入选择清单；它不是服务端授权或正式变化证明。
3. 原统一确认一次冻结完整输入、commandId/idempotencyKey、runPolicy及作用域→原workflow.start-run→原C11/C25/LangGraph业务事务、审计/Outbox；响应丢失复用原计划，编辑后新身份。成功按原稳定runRef导航，原准备缺项/人工等待按服务端状态呈现。
4. 精确记录直接record-read；无版本记录先resolve再replace再read。C25按记录全部空间/来源检查后消费已登记正文；Web从已有record/applicability/axes等呈现，矩阵独立精确knowledge release read。矩阵失败不抹记录，证据走原所属脱敏读取。
5. 完整运行直接原run-read；裸ID经C25既有resolve→C30互斥ID选择→按当前权限读取原状态并在同工程正式链边定位唯一稳定runRef→原投影；Web回写完整身份并按原节奏监控。C30不按状态版本冒充稳定身份，不重新算入口摘要。未授权/不存在同形，缺正式关联或多义明确失败；上游安全业务/技术错误保真。
6. 旧start/reassessments仅完整模板replace到已交付承载，不发写命令；所有内部链接用规范地址。矩阵有record时校对附加选择再去详情，未知旧后缀不被转换为另一对象。新承载/原命令/精确历史通过后同版删除两旧正文，永久地址仍解析。

## 5. Schema、状态与持久化落实

- 公开contracts/ports、RiskAssessmentRecordSchema、ContractReferenceV1Schema、WorkflowReassessmentReason枚举继续SSOT。公共八operation、HTTP strict信封、actor/Cookie、页大小50/请求上限不变；不新增public字段或外部resolver。
- IP-05只改 core `AssessmentRunReadPortV1` 的内部选择联合，显式ref调用仍同形；唯一实际生产消费者为C25，实际实现为C30；通过 `createPostgresWorkflowAdapter.runRead` 传给原组合根，不另建provider或shim。类型/fixture/测试消费者同批迁移，代码修改前有LSP则先references，否则复用已查调用图。
- 裸ID稳定引用来自本run_id的 `run-stage.from_ref`；仅原状态有parentRunRef时，再读取该精确父run_id及from_ref下的 `parent-child.to_ref`。SQL先限定工程/run_id/目标/relation/kind再distinct限2，不扫描工程关系全集。原 `#latestRunStateWith`、父子归属与C04来源当前权限保持；多义/缺关联不用首次状态哈希或任意最新对象补齐。
- 原runRef是启动登记摘要，stateVersion是当前推进版本；不把C31运行摘要的状态引用协议移植到C34，也不修改functional/Electron稳定引用消费。`#readRunProjection`保留上游ModuleError；新增链接查找的抛出式数据库/I/O异常映射原安全技术错误，不被catch成权限或零结果。
- 记录、历史、矩阵、表单辅助目录和运行均独立七态；游标只在所属工程/选择/查询内使用，选择变化重置。矩阵并发沿原上限4，最多当前页50发布引用；不自动续读全库、不增加新上限/签名/摘要门禁。
- 没有DDL、迁移、索引、回填、历史重写、缓存、来源授予或模型调用。原写命令事实/回执/审计/Outbox同事务；只读无新业务写，C04访问审计继续。

## 6. 验收证据矩阵

命令从仓库根执行；本轮只核实脚本、路径及CLI规划，不声称运行下列业务验证。用已有测试扩高价值边界，不逐Scenario造一条重复测试。浏览器 harness 依赖正式 `apps/web/dist`、adapters dist、Docker/Testcontainers PostgreSQL18.6、真实工件、HTTPS Cookie和Chromium，环境缺失非PASS。

### Requirement / Scenario 全量归属

| Requirement | Scenario | D-ID | IP-ID |
|---|---|---|---|
| C34 页面必须复用 v2 设计并只展示真实事实 | 真实数据与页面可达；工程切换与失败；UI-S02 原矩阵与处置历史继续可达；AS-S01 | D-01/02/03/08 | IP-01/02/03/04/05/06 |
| 评估候选与启动向导必须提交有限工作流 | 确认后启动初评或重评；缺失前置或响应丢失；AS-S02；AS-S03 | D-02/03/04/08 | IP-01/02/06 |
| 运行与重评历史必须保持已成立事实 | 运行等待或失败仍可追溯；重评历史保留显式入口事实；AS-S04 | D-03/05/07/08 | IP-03/05/06 |
| 评估记录与矩阵必须解释冻结评分依据 | 历史记录按原矩阵解释；缺失解释不补造；AS-S05；AS-S06；AS-S07 | D-02/03/05/06/08 | IP-01/03/04/06 |
| C34 必须以真实浏览器验收业务接缝 | 真实闭环与失败边界验收；AS-S08 | D-09 | IP-06 |
| AS-R1 评估旧地址必须永久解析至唯一规范承载 | AS-S09；AS-S10 | D-01/03/05/06/07 | IP-01/02/03/04/05/06 |
| C34 评估只读端口必须解释精确版本并提供有界候选 | 有界目录与精确解释；版本权限或解释不完整；预览策略可原样启动；AS-D-S01；AS-D-S02 | D-02/07/08 | IP-01/05/06 |

未修改的“所有写入必须确认并保持授权幂等”两场景由原C34初评重评/续办及下表取消/重试/撤权回归覆盖；其他预警处置、质量和CH3既有行为按原套件回归，不在本包再实现。

### 可运行证据与断言

| Requirement/Scenario | IP-ID | 测试文件 | Fixture/前置条件 | 关键断言 | 可运行命令 |
|---|---|---|---|---|---|
| 页面/AS-S01、AS-R1/AS-S09/S10 | IP-01/05/06 | `apps/web/test/{business-routes,routing-context-actions}.test.ts` | 两旧模板、质量别名、未知后缀、工程选择器、空/重复/缺对/冲突选择 | 仅完整旧模板replace；合法筛选与精确版本保全；未知后缀不能命中records/:id；不发写命令 | `pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts` |
| 有界/精确解释、启动策略、AS-D-S01/S02 | IP-05/06 | `packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`；原fixture | 真实PG；裸ID/完整runRef；上游成功/授权/业务/技术失败；状态推进 | resolve不空版；完整引用原形；安全错误category/retryable保留；记录/历史/矩阵原事实不变 | `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts` |
| AS-D-S01/S02、AS-S04 | IP-05/06 | `packages/adapters/test/workflow/postgres-workflow-projection.test.ts` | 正式run-state/links/C04；同稳定ref多个run-stage、父子关联、另一工程、多义/缺失；两状态 | 裸ID返回已登记稳定ref，stateVersion推进而runRef不变；阶段重复不多义；越权/不存在同形；未登记/多义无假引用；无业务收据 | `pnpm exec vitest run packages/adapters/test/workflow/postgres-workflow-projection.test.ts` |
| 原公开HTTP/安全选择 | IP-05/06 | `apps/api/test/http-shell.test.ts` | 原risk-assessment.read八operation和strict信封；无port；服务端主体 | 原请求/结果仍合法；未知operation/授权字段/超页拒绝；无新HTTP或OpenAPI分支；resolve返回完整版本 | `pnpm exec vitest run apps/api/test/http-shell.test.ts packages/contracts/test/c34-assessment-response-read.test.ts` |
| 候选启动全部、AS-S02/S03、确认两场景 | IP-02/06 | `apps/web/test/browser/assessment-warning-response.spec.ts`；business-server | 真实operator/viewer；两种风险输入/精确空间；>50候选/适用性；两监测序列及非最新快照；变化常用选项+原不在选项的合法引用 | 就地启动初评重评；无原始数据文本域；粘贴完整对象不丢附加字段；64边界/错kind或缺版本拒绝；缺项/取消零写、同身份重试同运行、编辑再确认；重评原因服务端比对 | `pnpm build && pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts` |
| AS-S05、历史显式入口、AS-S09/S10 | IP-03/04/06 | 同一C34 browser | >50记录/历史；同ID不同kind/版本；前驱/恢复重评；页外目标；已知完整深链与裸记录 | 真续页/过滤重置、原history排序与精确前驱/变化可达，硬刷新按URL重建；不把当前页当完整历史；不查首页找详情 | 同上C34 browser命令 |
| 历史矩阵/缺失解释、AS-S06/S07 | IP-04/06 | 同一C34 browser；`read-only.spec.ts` | 原 `publishNextRiskMatrix`、3×2及5×5/非连续band；历史record；explicit matrix/risk；发布/目录独立失败；证据拒正文 | 记录同页实际指标/贡献/适用性/规则引用/证据+正确高亮；当前发布变化不改历史；错类型/错版/冲突不fallback；合法空网格与有效组不被故障组抹去 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/read-only.spec.ts` |
| AS-S04/AS-D-S01/S02与七态 | IP-05/06 | 同一C34 browser与原workflow测试 | 同runRef两stateVersion；裸ID直达；慢请求>5秒、隐藏/终态/换子运行/换工程；真实缺准备续办 | runRef不被状态版本替换；无空版本HTTP；单在途和终态停止；当前权限/安全技术错误；原resume信封与已成立结果保留 | 同上C34 browser；上述workflow命令 |
| AS-S08跨页与原域不回归 | IP-04/05/06 | `identification-review.spec.ts`、`assessment-warning-response.spec.ts`、`quality.spec.ts` | 风险精确ref→就地表单；trace评估ref；viewer/仅本域read无Agent/知识/投影/监测权；原质量合成报告 | 导航精确/不写；其他域缺权不挡合法评估正文；质量保留原权限/来源标注；原预警采纳执行反馈校准不回归 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/quality.spec.ts` |
| 稳定运行消费者不变 | IP-05/06 | `scripts/acceptance/functional.test.mjs`、`apps/worker/test/{risk-flow,assessment}/runtime.test.ts` | 原稳定启动ref与独立状态推进；原正式结果证明 | 现有完整runRef读法保持，状态版本不顶替身份，原图启动/恢复不回归；不为新内部联合补假provider | `pnpm exec vitest run scripts/acceptance/functional.test.mjs apps/worker/test/risk-flow/runtime.test.ts apps/worker/test/assessment/runtime.test.ts` |
| AS-S08与DS/SH继承缩放 | IP-06 | `native-zoom.mjs` | DISPLAY/Xvfb、真实Chromium/xdotool及业务server；三外窗口×两档原生缩放 | 评估表单/记录/历史/矩阵/质量可读可操作；实际横向滚动、错误与确认取消、焦点可达；缺环境非PASS | `node apps/web/test/browser/native-zoom.mjs`（本IP先按D-09替换场景与证据根为本change，不覆盖已归档证据） |
| 工件/静态整合 | IP-01～06 | 原项目脚本、SSR/确认 | 已安装锁定依赖，无安装动作 | 类型/跨层/格式/引用闭合，无新依赖；删除脆弱文案断言不重pin | `pnpm typecheck`；`pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`pnpm exec vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx`；`openspec validate redesign-assessment-workspace --strict --no-interactive` |

## 7. 文件清单与升级条件

### 修改（既有）

- IP-01：`apps/web/src/api/operations.ts` 的 `AssessmentRecordView/readAssessmentRecord/asApplicabilityMetadata`、`StartAssessmentInput/prepareStartAssessment`：changedInputRefs 使用唯一 ContractReference 类型，不另建DTO；删除本地手抄 `WORKFLOW_REASSESSMENT_REASONS_V1/WorkflowReassessmentReasonV1`，新表单直接导入 contracts/vocabulary 原导出；`apps/web/src/app/{routes,business-routes}.ts`；`apps/web/src/pages/assessment-response.css`。
- IP-02：`apps/web/src/pages/PendingAssessmentPage.tsx`，旧 `StartAssessmentPage.tsx` 仅作为搬活来源；同一 `operations.ts`、共享CSS。独立表单的完整原验证、错误、统一确认和提交都迁入新section。
- IP-03：`apps/web/src/pages/AssessmentRecordsPage.tsx`，旧 `ReassessmentsPage.tsx` 仅作为搬活来源；同一共享模块和CSS。
- IP-04：`apps/web/src/pages/{AssessmentRecordPage,AssessmentMatrixPage,RiskDetailPage,RiskTraceSection}.tsx`；同一operations/共享CSS。`RiskDetailPage.css`、`RiskTraceSection.css` 仅容纳新增真实链接/局部滚动所需样式，不改其它识别布局。`WarningDetailPage.tsx` 与 `RiskOverviewPage.tsx` 是原精确链接/helper消费者，行为回归、默认不改源码。
- IP-05：`packages/core/src/workflow/service.ts` 的 `AssessmentRunReadPortV1`；`packages/adapters/src/workflow/postgres-workflow-adapter.ts` 的 `WorkflowGraphPersistence.readAssessmentRun`、`bindingProofError` 及必要私有定向稳定引用读取；`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#readResolve/#readRunProjection`；`apps/web/src/pages/AssessmentRunPage.tsx`；`apps/web/src/quality/QualityPage.tsx`；同一routes/business-routes/operations。原 `createPostgresWorkflowAdapter.runRead` 和正式组合根直接消费同一接口，不另改其装配。
- IP-06：`packages/adapters/test/risk-assessment/{postgres-risk-assessment-engine.test.ts,fixture.ts}`；`packages/adapters/test/workflow/postgres-workflow-projection.test.ts`；`apps/api/test/http-shell.test.ts`；`packages/contracts/test/c34-assessment-response-read.test.ts` 只在原公开行为用例确需同步时修改，不写转发断言。
- IP-06：`apps/web/test/{business-routes,routing-context-actions,api-client-openapi,confirmation}.test.ts`、`apps/web/test/{ssr-shells,design-system}.test.tsx`；`apps/web/test/browser/{assessment-warning-response,identification-review,quality,read-only}.spec.ts`、`{business-server,server}.mjs`、`native-zoom.mjs`。fixture只增加真实数据、单域角色、故障/延迟与精确结果，不添加假端口。既有 `scripts/acceptance/functional.test.mjs`、`scripts/deployment/assessment-composition.test.mjs`、`apps/worker/test/{risk-flow,assessment}/runtime.test.ts` 的同语义类型/夹具同步可在本IP完成，优先保持原样回归。
- IP-06文档：`.scratch/riskflow-master-plan/prototypes/ui-redesign-spec.md`、`.scratch/ui-redesign-spec/issues/07-change-slicing-and-spec-landing.md`，实施后记录真实状态和证据。本轮仅增加规划落点/apply-ready，不标已实施。

### 新增

- IP-01：`apps/web/src/pages/assessmentShared.tsx`（仿现有identificationShared，只有本域标题、tabs和选择解析/构造）。
- IP-02：`apps/web/src/pages/AssessmentStartSection.tsx`（从原Start页面提取活表单及局部候选选择/粘贴交互，不另建通用引用选择框架）。
- IP-04：`apps/web/src/pages/AssessmentMatrixSection.tsx`（从原矩阵页提取同一冻结矩阵内容；无第二份图表实现）。新内容样式复用原assessment-response.css，不为每个局部区另建碎片文件。
- IP-06：实现后的本change `evidence/`；只有Finalizer才创建 `verification.md`。规划不增加永久新测试文件，在已有用例内补消费者可见边界。

### 删除与保护

IP-02/IP-03/IP-05 同版删除 `apps/web/src/pages/StartAssessmentPage.tsx`、`ReassessmentsPage.tsx` 的旧独立实现、相应business seed及重复ASSESSMENT_TABS；保留两旧URL的精确解析，不保留旧页面re-export/shim。删除旧原始引用文本输入及其临时parseRefArray，使用唯一Schema的结构化输入。保护 `components/AppShell.tsx` 活容器、共享确认/权限机制、quality业务语义、CH7页面、所有业务历史/数据库/工件、core评分算法、公开contracts/HTTP形状、依赖/锁文件、Electron/部署产品代码、编排配置台账、demo/研究原件及旧归档证据。

### 升级条件

基线后文件/符号/业务语义漂移；发现设计的稳定运行引用在真实合法登记中无法取得；需要改公开HTTP/Schema字段、权限/事务/评分/持久化/依赖、增加迁移或白名单外文件；需要重写历史或将稳定runRef改为状态引用；指定验证命令不存在或必需环境不可达——升级当前责任方，不以假引用、无限目录扫描、收窄变化类型、跳过关键路径或压缩验收范围解决。普通范围内代码/fixture/测试失败由活动Implementation/Finalizer自修，不回派已结束角色。

## 8. 验收 Agent 授权与限定审计

Finalizer 以本change两份delta、D-01～D-09、IP-01～IP-06及真实最终实现检查点核验—修复—回归，完整读取apply contextFiles后按verification指令落盘。不要求独立全量复验已无实质变化的路径；修改后重跑受影响回归并记录证据/未跑项。一次限定审计覆盖：精确/裸身份的来源与当前授权、风险/矩阵冲突选择、跨来源拒权、结构化完整变化引用、原确认幂等及稳定runRef/stateVersion分离。Auditor 在活动Task内修复批准范围普通缺陷并补同一verification；必要审计未闭合/关键浏览器或原生缩放缺证据不得PASS。
