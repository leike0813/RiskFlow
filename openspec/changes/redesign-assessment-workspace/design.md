## Context

- CH-6，base commit `c3089727e1b22b16d51ccfab9689899cab08dfd5`，规划前工作区 clean。CLI 创建结果与 status 均为 `orchestrated-delivery`，apply 前置为 proposal、specs、design、implementation-plan、tasks；本轮不创建 verification。
- 评估域七页面独立，三份重复 tabs；启动与重评选择在组件 state，旧 `riskInput` 链接只有实体标识且启动页未消费。`AssessmentRecordPage` 目前只显示矩阵文字，矩阵页才按冻结发布分组画图。
- 公共 `AssessmentRecordViewV1Schema` 已有 `record`、`applicability`、逐指标证据、轴贡献和冻结矩阵。Web 将 record 作为 unknown 且遗漏 applicability；这些不是新增后端字段。矩阵发布引用不是发布正文内的 matrixId/matrixVersion。
- 继承 shell、design-system、risk-assessment/engine、C34 读面和 HTTP、质量主规格，以及两项已归档减负设计：业务入口检查当前权限、内部消费登记事实；不重建逐层授权、全权限摘要全等、只读命令收据或文件摘要复验。LSP 返回无配置，以 CodeGraph 和实际源码/调用方/测试为依据。

## Goals / Non-Goals

**Goals:**
- 一个评估工作区、三个二级入口，候选旁就地初评／重评、真实续页、明确缺项和原统一确认。
- 一个记录列表承载风险输入分组和重评历史，一个详情承载完整冻结解释与矩阵；精确旧书签和非首页对象可读。
- 保留全部原合法重评引用、运行与待准备续办、质量、历史矩阵及已有下游事实；明确文件所有权和可运行验收。

**Non-Goals:**
- 不实现 CH-7～CH-9、六导航、搜索、待办或复核覆盖层；不新造配置治理、监测冻结或通用引用目录。
- 不改评分、阈值、领域记录、Agent 决定、预算、工作流状态机或业务事务；不增加依赖、HTTP 分支、角色/能力、DDL、索引、迁移、历史回填或事实缓存。
- 不操作现场、Electron 宿主、移动端、原型、研究资料、Git 提交/分支或编排台账。

## Decisions

### D-01 行为所有权与切换单元

给 `web/assessment-warning-and-response-ui` 作界面 delta，并给 `domain/module-interfaces-events-workflows` 的既有 C34 只读 Requirement 作运行裸身份解析与错误边界 delta。shell 已允许所属域在目标就绪后转换旧地址，不再重定义其公共匹配算法或新增 capability。HTTP/engine 的公开字段、分支和能力保持；内部 C30 窄读选择依 D-07 闭合。CH-6 同版交付本域新承载、原命令、所有生产链接迁移与旧正文删除；旧 URL 永久保留。原七导航、复核入口、CH-3～CH-5 和未改处置页面仍可用，最终组合由 CH-9 负责。

沿识别域 `identificationShared.tsx` 模式新增 `pages/assessmentShared.tsx`，集中本域标题、三个 tabs、仅本域 URL 选择解析/构造，不建全站页面配置、路由转换框架或泛型状态层。`routes.ts`、business seeds 与质量 contribution 共同消费标题源；页面只保留一个 h1，不再画另一份可见技术标题。

### D-02 公开读取与 Web 解码复用

所有输入继续通过 C09 同源 Cookie；Web 不导入 API/数据库实现。`operations.ts` 原 helpers 和所属权限如下，页大小沿原上限50，游标不透明原样回传。

| 用途 | 原 helper / operation | 约束 |
|---|---|---|
| 工程/空间 | `readEngineeringContext` | 未选工程/未就绪时不构造空引用 |
| 候选 | `readPendingRiskCatalog` / pending-catalog | 风险记录空间可选；外部事件空间必选；不传工程修订 |
| 适用性/外部事件/运行策略 | `readAssessmentEntryContext` / entry-context | 工程修订和空间均为完整精确引用；两个目录独立游标 |
| 记录/重评 | `readAssessmentRecordCatalog`、`readReassessmentHistory` | 支持完整 riskInput/entryMode/matrix 选择；不扫描全库或首页定位详情 |
| 精确记录 | `readAssessmentResolve` → `readAssessmentRecord` | 显式版本直接 read；裸ID先 resolve，成功后replace写回版本再read，禁止先发 versionId 为空的查询 |
| 运行 | `readAssessmentResolve`、`readAssessmentRun` | 依 D-07 取得稳定启动身份、单独读取当前状态，保留原子运行/结果/复核分页 |
| 监测选项 | `listMonitoringSeries` → `readMonitoringSeriesDetail` | 一次一页序列，选中序列才读取一页 snapshots，用户显式选截止点；不自动选 latestSnapshotRef |
| 配置选择/矩阵 | `readCurrentReleaseSet`、`readKnowledgeRelease` | 当前集合仅供显式选择或无历史落点时的合法空网格；历史一律读其精确发布 |

`AssessmentRecordView.record` 改用唯一 `RiskAssessmentRecordSchema` 解码/类型，不另写字段镜像；补解码既有 `applicability`，复用 `asApplicabilityMetadata`。依据引用取原 record.applicableRuleSetVersion、weightVersion、riskMatrixVersion 与现有 configurationRefs/matrixPlot；不扩公共响应，不补默认字段。保留原 indicators≤512、triggerFacts≤1024、evidence≤256 上限与动作可用性。`WarningDetailPage` 是同 helper 的实际消费者，须回归但不复制评估正文。

### D-03 URL、精确选择与两个永久旧入口

URL 表达选择，不缓存领域正文。工程选择器沿 `useProjectPath/projectPathWithSelector` 保留 `project/revision/assessmentSources`。业务身份键使用单值，空值、重复值、缺对、错 kind 或相互矛盾均安全失败，不任选其一；纯导航型未知 tab 允许回到默认区，不修改精确对象。

| 规范承载 | 选择键 / 行为 |
|---|---|
| `/assessment` | `mode=start` 展开就地表单；`entryMode=assess|reassess`；`riskKind/riskId/riskVersion` 成套表达原 RiskInputVersionRef；`scope/scopeVersion`、`applicability/applicabilityVersion`、`previous/previousVersion` 各成套。未选项可缺省，由用户从当前获准目录选择；参数不自动提交 |
| `/assessment/records` | `entryMode` 缺省全部，保留原 assess/reassess/historical-backfill；`riskKind/riskId/riskVersion` 成套筛选与定位该风险输入历史，`tab=records|history` 选择区。无 riskInput 的 history 先提示选择，不默认首项 |
| `/assessment/records/:recordId` | `version` 固定记录；`tab=details|matrix`，matrix 定位同页共享矩阵区；默认 details 也在同页呈现推导摘要及矩阵，不为矩阵另读另一记录 |
| `/assessment/runs/:runId` | `version` 是稳定运行登记摘要，不是状态快照；缺省先所属解析写回完整引用。子运行保持原 `assessmentRun/assessmentRunVersion`，两项成套；状态版本不写入这三项 |
| `/assessment/matrix` | `record/recordVersion` 成套时 replace 到该记录 `version=recordVersion&tab=matrix`；`matrix/matrixVersion` 成套为知识发布的 entityId/versionId，`riskKind/riskId/riskVersion` 为精确风险输入。无 record 的选择依 D-06 保留原只读能力 |
| `/assessment/quality` | 保留 C36 的参数、查询、来源标注和决定；仅统一评估入口/标题，不要求额外评估或Agent读权 |

矩阵地址的 record 与 riskInput 是两种互斥主体选择；同时给出则安全拒绝，不扫描目录证明两者是否属于同一对象。精确 record 与附加 matrix 同时出现时，先按原 record-read 核对 matrixPlot.riskMatrixRef，矛盾拒绝，不丢弃冲突后重定向。矩阵目标只有 record ID 没有版本属于缺对，不当作裸记录书签；裸记录解析仅在既有 records/:recordId 上发生。

在 `applyWebPathAliasV1` 现有明确特例接缝内，仅完整匹配 `/assessment/start` 和 `/assessment/reassessments`；不加入可过匹配后缀的前缀别名，不改变通用别名表类型。前者到 `/assessment?mode=start`，保留合法 entryMode/选择；后者到 `/assessment/records`，缺省 `entryMode=reassess`，原显式合法筛选保留，history 与风险选择按同表重建。已知质量别名不变，未知后缀仍未找到。由 App 既有 redirect→replace 完成，不开新解析页面。

旧 `riskInput=<entityId>` 是旧候选链接留下的非完整提示，保留但不猜 kind/version，不凭首页匹配自动提交。用户从当前已获权且明确类型/空间的候选中显式确认后才替换为完整三键；与完整三键冲突时拒绝。它不成为新的无版本跨类型 resolver。

### D-04 就地表单、结构化选择与原命令

从 `StartAssessmentPage` 搬活表单到新增 `AssessmentStartSection.tsx`，由 PendingAssessmentPage 显式展开；删除旧独立页面正文。不把大型表单全部塞进目录文件，也不同时维护两套表单。目录中的操作带完整风险 ref 到同页表单；风险输入 kind 与 entryMode 完全分开。空间变化清空风险、适用性、前驱、监测、变化项及各游标；初评/重评切换清不适用字段。前驱目录必须按所选精确风险输入查询，不能从全工程首页凑一个前驱。

- 空间、适用性、风险和前驱沿原目录；监测目录懒读，按序列进入快照页，以监测对象/指标、截止点和真实可用性为选项名，引用为辅助复制内容。每序列显式选一个快照，无监测表示省略字段，不提交空数组。没有目录权时只限制该可选区，不挡住不使用监测的合法输入。
- 重评原因直接引用 `@riskflow/contracts/vocabulary` 的 `WORKFLOW_REASSESSMENT_REASONS_V1` 与 `WorkflowReassessmentReasonV1`，删除 operations 同名手抄常量/类型并迁移原唯一页面消费者，不保留转导出。常用变化选项来自用户已选监测/适用性、当前可见发布和前驱/历史已登记引用；各来源独立七态、按需一页，不预读全部目录。选择只说明用户声明的变化，真正变化继续由原引擎按前驱比对，不以界面比较代替领域规则。
- `changedInputRefs` 原契约是任意 `ContractReferenceV1` 的1～64项，不能缩为五类原因或常用选项类型。保留完整输入能力的最小方式是在同一结构化多选清单提供“粘贴已复制的业务引用”：用原生 paste 事件接收完整单引用或引用数组，使用唯一 `ContractReferenceV1Schema` 校验后加入可见选择清单；不显示原始数据文本、不要求手输标识、不新增剪贴板权限。非法输入只给安全字段错误，不回显原文。未带引用种类/精确版本的普通编号不被猜测补齐；重评任务等复合引用保留完整对象，不能通过 Web KindRef 转换丢掉附加字段。明确来源为当前所选工程的输入上下文，服务端仍按原规则复验；粘贴不是授权/登记证明。
- 选择清单和粘贴共用总量64及完整引用去重，同实体不同版本不合并。保留 ContractReference 对象原样交给原 `prepareStartAssessment`；原可选精确输入和变化集合的业务含义、Schema、授权和服务端校验不变。不建90类通用目录，不将“无法从某个目录列出”误报为引用非法。
- 复用 CH-1 已安装表单/选择控件、PageStateView、ActionGate、ConfirmButton、useProjectConfirmationScope；无新 UI 库。createPlan 冻结原完整信封、identity、精确输入及 runPolicy；intentRevision 纳入所有选择。取消、收起、编辑、工程/认证/路由变化使旧确认失效。响应丢失只按原身份同载荷重试，成功后去原返回完整 runRef 的运行地址，不将状态版本替换为运行身份。

选择上述方案而非新增通用引用读面：原能力可完整保留，常用路径无需手填数据，且不新增跨领域授权与持久化。纯文本字段换名仍要求用户手拼数据，不能作为本包完成。

### D-05 唯一记录列表与同页解释

将 ReassessmentsPage 的所属历史读取和表格移入 AssessmentRecordsPage，然后删除旧页面。原 record-catalog 是目录 SSOT；entryMode 与精确 riskInput 写入 URL，页内按 `[kind,entityId,versionId]` 分组，不跨页假装合并完整事件。用户选择某风险输入才调用原 reassessment-history，两个读区状态/游标独立；历史中前驱、原因、变化引用与结果版本完整呈现，缺元数据沿原失败，不猜“改了什么”。保留 historical-backfill 筛选，不只留下初评/重评两种结果。

详情首段按冻结结果组织“取值/规则→轴贡献→发生可能性P/后果严重性C→矩阵落点→等级”；展示原字符串精度分数与策略，不在客户端求和/重新分带，maximum 不伪造权重。后续区域承载适用性三维、适用规则/权重/评分/矩阵版本、全部指标及取值来源/证据、触发、前驱/变化与审计引用。record.kind 不是入口类别；精确风险版本只从已返回 ContractReference/实际来源中取得，不从公共风险标识猜版本。可读业务名缺席时用对象类型/时间及辅助编号，不造名称或标准号。

`RiskDetailPage` 只新增导航到同工程就地评估的链接，携其已读到的完整标准化风险引用，不在识别页发启动命令；`RiskTraceSection` 的 risk-assessment 节点改用原链中精确评估记录引用链接到本包详情，其他处置节点不借本包猜目标。现有 WarningDetailPage/总览的精确评估链接保留原版本，回归同一个 reader。

证据入口复用 EvidenceLink/Drawer 的当前来源定位与脱敏，不把 evidence 数量当作正文已展示；无法跳转的正式引用保持辅助复制，不伪造目标。二维表局部滚动、正文折行，所有≤512指标可读，不以首屏裁切。依设计系统复用 RiskBadge、受控等级、Card/Descriptions、PageRegions，去除解释开发机制的副标题，普通业务面不额外装饰合成标签；质量及所有验收证据仍标“合成样本，待甲方复核”。

### D-06 共享冻结矩阵与无导航读面

从原 AssessmentMatrixPage 的 definitionOf、冻结发布读取和 RiskMatrixVersionChart 组合中提取新增 `AssessmentMatrixSection.tsx`，供详情和保留的矩阵路径共用；不复制图表实现或新建矩阵浏览器。定义和配色从精确发布正文取得，核对 definitionType=risk-matrix；P/C格子和等级来自原 matrixPlot，与发布内容一致才高亮。读取错误/拒权/错类型/错配仅使矩阵区失败，不使合法详情消失，不退回当前版。

- 详情直接取其 matrixPlot.riskMatrixRef，映射已有 KnowledgeReleaseRef 并读发布；不查当前集合，不读取记录目录来寻找目标。
- 矩阵只有显式 matrix ref 时直接读该精确发布，可显示零落点空网格；若带风险输入，原 record-catalog 使用 riskInput/riskMatrixVersion 精确筛选，取一页真实落点。只有风险输入则该输入的记录按各冻结发布分组；不把某页没有记录当所给输入不存在，不自动切首条记录。
- 无选择时保留原当前一页目录的冻结矩阵分组与续页，零记录才读取当前获准 risk-matrix 发布画合法空网格。不是新列表矩阵产品：只保原当前页矩阵及必要精确记录链接，不新增全工程统计/矩阵目录、第二套业务表格或导航项。
- 复用原发布引用去重和并发上限4；各组独立失败/重试，有效组不被另组故障抹去；最多50个当前页引用，不自动续读/全库扫描。矩阵使用真实轴档、单元格和等级，支持3×2/5×5/非连续档号，不画可接受阈值边界（原读面未给其解释），不新增固定等级。

### D-07 运行身份解析、原实时语义与七态

`workflowRunRef.versionId` 是 `workflowRunIdentityFor` 等入口生成的稳定登记摘要；`runVersionId/stateVersion` 是推进中的状态版本。归档 `complete-private-deployment-functional-acceptance` D-168/D-171 和主规格“功能观察使用所属运行DTO并保持身份版本分离”已明确此契约。不能将 C31/识别状态快照语义套到 C34，不能让本包改写功能观察器或 Electron 的原 runRef 比较。

真实缺口是 `resolve(run)` 缺版本时向内部传空版本，再由 C30 回显，导致 Schema 失败。保留原 C34 HTTP 八个 operation 与请求/结果形状，只调整内部 `AssessmentRunReadPortV1.readAssessmentRun` 的选择为 strict TypeScript 互斥联合：`{workflowRunRef:WorkflowRunRefV1;workflowRunId?:never}` 或 `{workflowRunId:string;workflowRunRef?:never}`；共同保留 projectId/actorId/requestedAt/authorization、可选 assessmentRunRef/resultCursor/reviewTaskCursor。不新增 method、端口或任意 resolver 框架；现有完整引用调用方保持原形。

裸ID分支先在 C30 `WorkflowGraphPersistence.readAssessmentRun` 当前权限下读取该运行的原状态，再从同工程、该run_id的既有 `run-stage.from_ref` 定向读取稳定 WorkflowRunRef。若原状态含 parentRunRef，另只查询该精确父run_id登记的 `parent-child.to_ref`，限定from_ref等于该parentRunRef且to_ref为本运行，不扫描工程全部关系。每来源先在 SQL 中限定 relation、kind、entityId，再对完整引用 DISTINCT，最多2项；合并去重后恰好一个才使用。多个阶段的同一稳定引用不算多义。没有正式链接或存在不同版本的多义关联则沿原 BUSINESS_BLOCKED/同形拒绝边界，不从状态版本、ID前缀、摘要重算、当前配置或目录首页制造身份。使用同一原 `#latestRunStateWith/#selectedAssessmentRun/#runStages/#runReferences` 返回当前状态及原完整引用；C25 `#readResolve` 缺 version 时传 workflowRunId，返回 canonical runRef。显式完整引用沿既有读取语义，不新增历史快照选择；原关联来源的授权与子运行校验不删。

`#readRunProjection` 不再把上游所有 failed 一律改成 AUTHORIZATION_DENIED：实际授权拒绝仍同形；其余原安全 ModuleError 保留 code/category/retryable/关联引用，不新增错误码或原始诊断。C30 的显式数据缺项继续原 BUSINESS_BLOCKED；抛出式 SQL/I/O 异常在 `readAssessmentRun` catch 使用已有 ModuleError（若已类型化）或原 TRANSIENT_FAILURE/technical/retryable=true 安全形态，不再变成业务缺项。`bindingProofError` 仅补该已有错误分支及原安全诊断构造，不能回显异常。无新业务事务、表或快照登记，真实 C04 读取审计沿原路径。

Web 显式 version 直接读原完整运行引用；缺版本先 resolve，replace 写回完整身份后才 read，不发空版本请求。保留原五秒节奏、单一在途轮询，状态继续变化但 runRef不变；终态/隐藏/离开/上下文变化停止，前台恢复仅继续当前非终态。不添加“查看历史快照”入口或把普通实时页面称为历史状态。子运行选择和结果/复核游标绑定工程、完整父/子运行与所属查询，不把一次状态更新误当另一运行；用户切换子运行时重置游标。

保留父 status/stage/R 阶段、子 A0～A9、结构化等待/错误及已成立结果；多子运行不自行选首项。原 `workflow.resume-run` 待准备续办沿原精确 waitingRef/stateVersion 与统一确认，原失败不变成自动恢复/跳过Agent/扩预算。所有页面/局部区域沿七态，usePageQuery 的 abort/revision guard 继续生效；query key 必含精确kind/id/version、筛选、游标，区分未给与空值。引用、确认、游标和错误只保当前短生命周期，不写浏览器持久存储。矩阵/历史/监测/配置失败不抹已成功的候选或正文。

### D-08 权限、事务、审计与依赖

不增加权限授予或用界面组合替代所属授权。评估正文沿 risk-assessment.read 的当前空间和全部真实来源；运行仍沿原运行投影权限，知识/监测/质量各自拥有授权，缺少这些附加权限不挡其他获准正文或不使用该输入的命令。来源权限不能被 URL 的 assessmentSources 缩小冻结上界而绕过。

原工作流和评估事务继续负责命令回执、幂等、事实、审计与 Outbox，客户端没有第二套业务状态机。单纯解析/读取不新增业务收据、审计表或外部副作用，实际工件访问沿原 C04；审计失败必须如实失败。无新表/迁移/数据重写，已有引用与正文保持。依赖全部复用已安装锁定版本，不改 package/lock；无模型调用或资源预算变化。

### D-09 文件所有权、验证与发布

implementation-plan 是固定文件/符号/IP/验证命令清单，同一 owner 串行整合 operations、route seeds 和共享内容，不安排重叠 writer。扩现有行为测试与真实夹具，不新增文案/snapshot/静态源码断言，不为每个条款堆重复测试。发现锁定完整文案/标题字面量/CSS/路由数量的既有测试，删除对应脆弱断言，改验精确对象、可用命令、权限与状态，而非重新pin新文字。

实施后复用既有生产构建、HTTPS Cookie、PostgreSQL/迁移/工件、Chromium和native-zoom harness；三窗口×100/200%原生缩放验证可操作性，不用CSS zoom/deviceScaleFactor替代。Finalizer 基于实际最终检查点完成范围内核验修复与回归后写 verification；一次限定审计聚焦跨来源当前授权、永久精确选择/矩阵绑定、原启动确认/幂等与运行续办，不作第二轮全量审计。未跑关键路径或必需审计未闭合不得PASS。

## Risks / Trade-offs

- 变化引用的候选目录无法覆盖任意 ContractReference；保留结构化粘贴输入而不新增通用后端目录，输入 Schema 和现有服务端复验仍是唯一准入，不能把粘贴成功当已登记或有权。
- 原无完整版本的 riskInput 提示无法凭自身证明类型和版本，需要用户从真实候选确认；不新增跨类型猜测解析。新内部链接全部携完整引用。
- 记录正文、运行投影、知识和监测权限仍独立，部分区域不可用是正式结果，不能为视觉完整扩权。历史版本解释不受当前发布影响。
- 无导航矩阵保留原有限读取成本；新详情只读取自身精确发布，不全量预读。桌面可能增加局部滚动，不承诺移动端或所有指标一屏显示。

## Migration Plan

1. IP-01 固定本域标题/URL及原 Web 解码；IP-02 搬活就地表单，保留原全部输入和命令身份。
2. IP-03 合并记录/重评历史；IP-04 同页完整解释及共享矩阵；IP-05 运行状态、质量接入、精确旧地址及全部调用方同版切换，删除两个旧页面正文。
3. IP-06 完成相关静态/真实浏览器/原生缩放、限定审计及UI地图状态更新，Finalizer 写实际 verification。
4. 沿既有发布流程同版交付 Web。无数据库迁移或历史改写，回退兼容旧数据的前一构建；永久旧URL不删除，六导航不在本包启用。

## Open Questions

无需要 Implementation 决定的产品、公开接口、输入类型、权限、事务、依赖或范围问题。功能、原生缩放、模型/现场和甲方结论必须由实施后的真实证据给出，不以本轮规划替代。
