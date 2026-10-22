## Context

固定 base commit：`94ff443b1a74845d0345dc89bc6513bbb04c53db`，规划开始 clean。CH-1～CH-7 已归档，`openspec list --json` 初始无活动 change。CH-8 依据票07、UI重做主文档及附件、当前主规格与生产代码；39-change 编排队列仍把 C38 列为 ready，与本轮 UI 路线不同，本轮不修改该队列或冒称其已同步。

现有 `KnowledgeGovernanceReadBodyV1Schema` 只有六类正文，`GovernanceBodyView` 亦只解码六类；`#readBody` 没有规范、案例和指标配置分支。`#listDefinitions` 在应用中取全类型历史再切片，不能作为新页面全库读取的依据。机理页已有 `release/releaseVersion/entry` 精确入口，其它目录选择多在组件状态内；规则 Web 投影把 `ruleVersion` 弱化成字符串且丢弃阈值等字段。知识正文的 catch-all 会把技术失败吞成缺席。`/knowledge` base contribution 仍 `render: null`。这些是本包要闭合的实现 drift，而非新建知识系统的理由。

审计Web解码未传出已存在的完整主体/命令/persistedAt，报告页目前只有策略、范围预览、历史及下载，没有生成/确认入口且只展示首页。已归档主规格要求的报告生成在后端 `ProjectionExportRequestV1Schema`、HTTP `projection.export` 与 `ReportExportService.exportReport` 已存在；本包接通此现成能力并修正界面drift，不把它写成“已有Web命令”。

## Goals / Non-Goals

**Goals:** 一个可用治理根、九个知识二级位置及独立审计/报告入口；八类知识页面使用原正式定义和完整必要业务字段；精确深链、真实有界目录、来源权限、局部错误及桌面缩放闭合。

**Non-Goals:** 知识写命令、导入/编辑器/送审/发布/停用/回滚 UI、知识编制启动、独立量化标准发布；评分/矩阵/阈值/预算/人工决定变化；新增依赖/权限/迁移；自由检索、跨工程查询、B-7 时间窗扩展；CH-9 六导航、待办、助手、复核覆盖层；原型迁移、移动适配、现场部署及 Git 提交。

## Decisions

### D-01 所有权与只读边界

保留三个既有 capability：知识页面属于 `web/engineering-and-knowledge-ui`，审计报告属于 `web/agent-audit-and-operations-ui`，公共读 DTO 属于 `domain/module-interfaces-events-workflows`。shell/design-system 作为继承契约，不复制导航数量要求。旧全产品表的治理写操作不覆盖当前已归档 Web 只读要求；本包新增的是正式版本浏览，不用假按钮或部署脚本冒充 Web 写能力。报告是已有例外写动作，仍走原 `projection.export` 与确认。

不选择按导航新建 governance capability：会拆散行为所有权；也不顺带接入全部治理写命令：会超出 UI 切片和现有输入选择能力。

### D-02 地址、标题与根页

标题常量与二级导航集中在已有 `knowledgeShared.tsx`，由 business/base 路由和页面共同消费，不再维护各页 tabs 副本。保留七项一级入口的数量与现有 reviews 根；本域标签可改为“治理”，不提前启用 CH-9 组合。

| 地址 | 主标题/承载 | 领域类型 |
|---|---|---|
| `/knowledge` | 治理；可操作入口及当前有权的知识版本概览 | 原 `current-release-set` 可选概览，独立于入口 |
| `/knowledge/mechanisms` | 风险源清单 | `risk-mechanism` |
| `/knowledge/rules` | 评分规则 | `structured-scoring-rule`、`applicable-rule-set` |
| `/knowledge/indicators`（新增） | 指标体系与量化标准 | D-03 七类配置 |
| `/knowledge/measures` | 措施库 | `measure-library` |
| `/knowledge/matrix` | 风险矩阵 | `risk-matrix` |
| `/knowledge/process-model`（新增） | 工序模型治理 | `process-model` |
| `/knowledge/standards`（新增） | 规范标准库 | `standard-library` |
| `/knowledge/cases`（新增） | 类比工程案例库 | `case-library` |
| `/knowledge/retrieval-result` | 检索结果 | 仅原已登记检索结果 |
| `/review-audit/audit` | 版本与操作审计 | 原活动读面，section=knowledge |
| `/report/export` | 报告导出 | 原报告端口，section=knowledge |

根页 contribution 与 base 必须使用相同 routeId/path 替换规则，`requiredViewCapability: null`，仅保持工程上下文门禁；知识概览按自身服务端权限读取，失败不阻断有权审计/报告导航。具体来源权限仍在所属端口。九个知识入口可见不等于有对象权限，无权内容不披露数量或名称。检索结果无引用时给真实选择/说明空态，不加自由检索框。审计和报告不是第三层知识页签，也不复制页面。

### D-03 闭合的安全正文投影

沿原 `POST /api/v1/projects/:projectId/queries/knowledge-modeling.governance-read` 和四种 operation，不新增 HTTP 路由。在 contracts 原 `KnowledgeGovernanceReadBodyV1Schema` 加以下九个 `definitionType` 分支；外层 revision/release/result 信封保持。下表是只读 DTO 白名单，不是第二份业务校验/定义 Schema。contracts 不得 import core；primitive、版本、证据及领域枚举复用 contracts 原模块。adapter 先用拥有方现有 Schema 解析正式包，再映射到此 DTO；Web 消费同一公共联合/派生类型，不另建松散字符串字段袋。

| 新分支 | 正文白名单（沿原字段名） | 所属解析/上限 |
|---|---|---|
| `standard-library` | `entries[{entryId,level,standardIdentity,standardVersion,clauseRefs,retrievalText?,applicability,evidence}]` | C17 `StandardLibraryPackageV1Schema`；≤512条、每条证据≤16；retrievalText只在原包存在时展示，不读取资料原文补足 |
| `case-library` | `entries[{entryId,constructionMethod,engineeringConditions,process,events,outcomes,treatments,applicability,evidence}]` | C17 `CaseLibraryPackageV1Schema`；≤512条、证据≤16 |
| `indicator-system` | `indicators`：原 `indicatorId/indicatorType/group/applicabilityConditions/quantizationIntervalRef/valueKind`，numeric 分支有 `canonicalUnit` | C18 `IndicatorSystemDocumentV1Schema`；≤256项 |
| `indicator-field-mapping` | `mappings`：`mappingId/targetIndicatorId/origin/sourceUnit/targetUnit/conversion` | C18对应document；≤1024项；origin/conversion保留判别联合 |
| `weight-set` | `weightSetId/weightSetVersion/sourceRef/possibilityWeights/consequenceWeights`，成员 `indicatorId/basisPoints` | C18对应document；两侧各≤256项，不在UI重新归一化 |
| `scoring-strategy` | `possibility/consequence` 各为原 `weighted-average{weightSetRef,rounding}` 或 `maximum` | C18对应document；不开放公式 |
| `risk-acceptance-threshold` | `riskMatrixRef/thresholds[{thresholdId,applicabilityConditions,maximumAcceptedLevelId}]` | C18对应document；≤64项 |
| `monitoring-warning-threshold` | `riskMatrixRef/thresholds[{thresholdId,monitoringIndicator,parameterCode,metric,unit,comparison,warningLevelId}]` | C18对应document；≤512项；comparison保留原十进制与operator联合 |
| `joint-trigger-policy` | `rules[{ruleId,applicabilityConditions,monitoringThresholdIds,operator,count?}]` | C18对应document；≤64规则、每规则≤64阈值；count只对at-least |

七类配置正文还返回原包 `projectRevisionRef` 与 `configurationSetRef`，用于显示原配置适用工程状态和配置兼容集合身份；不在UI凭相同名称组装正式依据。原机理/工序/规则/矩阵/措施字段不删，规则继续复用 `StructuredScoringRuleSchema` 的阈值/区间/例外/证据；规则集 includedMembers 与 decisions 的 `ruleVersion` 始终为完整 VersionReference，不压成 versionId。

读 DTO 只验证结构、字段种类和现有上界；权重合计、边界连续、引用兼容及专业校验仍由原领域 Schema/治理负责，不搬到前端。C18本次不新增 forecast/deviation 专用页面或正文类型。正文继续原4MiB读取上限，C18包仍受原1MiB约束；超限明确失败，不截断。

### D-04 精确选择与 URL 状态

复用既有 `usePageQuery`、`useProjectPath/withEngineeringSelector` 和机理选择规则。选定正文使用 `release/releaseVersion` 或 `knowledgeRevision/knowledgeRevisionVersion` 两个互斥成套参数；这里用 knowledgeRevision 避免与工程选择器 `revision` 冲突。可选 `entry` 只定位本正文中实际存在的条目（机理ID、标准/案例entryId、节点nodeId、指标indicatorId、规则ruleId、措施measureId或阈值thresholdId），不能变成读取另一对象的线索。

规则页新增 `definitionType` 选择 `structured-scoring-rule` 或 `applicable-rule-set`，默认前者；每次精确选择使用同一 release 或 knowledgeRevision 成套参数，不同时拼两套正文身份。指标页 `definitionType` 只允许D-03七类，默认 indicator-system；其余单类型页不靠客户端type改变读取种类。显式空值、重复、缺项、冲突及错误type拒绝，不修为默认；无精确选择时才浏览目录。目录点击写入服务端返回的完整引用，不手输ID，不以缺version推断最新。

矩阵和规则原地址均保留；其既有实现没有精确选择参数，本包按上述统一成套参数补齐，不把组件内部变量误称为已有URL契约。识别业务工序模型原参数及检索结果原定位键保持；新治理工序页与识别页共享已解析模型内容组件，但分别拥有选择和状态，不嵌第二个AppShell/h1。机理CH-5历史链接无须改变。单条精确读取与目录/关联读取独立，不能先查目录证明目标存在。刷新及返回由URL重建，不缓存业务正文。

### D-05 目录有界、状态与分页

保留原 list-definitions 请求/结果、最大页50、keyword仅按既有定义身份匹配和生命周期口径。重写 #listDefinitions 的查询组织：先按工程/类型限定稳定定义；通过拥有方SQL内的排序/limit或等价有界查询取得各定义当前修订、发布/停用及复核摘要，不在JS取全历史再筛选。保留现有生命周期选择含义，不顺带重设计未来发布或业务有效性。项目/类型/状态/keyword限定后的 count 在数据库计算，不能以目录当前页替代总量。禁止逐条打开所有正文作列表名称。

游标改为原base64url JSON惯例，固定 `{projectId,definitionType,lifecycleStatus?,keyword?,offset}`，验证结构、筛选绑定及非负安全整数，不加签名、摘要/随机长度限制或全授权等值。SQL明确 `updatedAt DESC, definitionId ASC` 稳定顺序，返回一页和继续位置。旧offset游标只属短生命周期界面状态：发布时清除客户端页，不迁移数据库或保留第二解码路径；并发新修订可能改变下一页位置，不承诺跨变更快照或无重复，但不串筛选/工程。定义类型在工程内单稳定身份，不能为测试分页伪造不合法多定义；用真实多历史事实与小页/合法空续页验证边界。

UI选择和查询key包含工程选择器、类型、筛选、完整精确引用及游标。切换后同步清空旧内容与游标、取消请求；`usePageQuery`处理新上下文，过时结果不能导航或覆盖。每次用户续一页，不自动循环全库；独立区域分别使用七态。

目录的 `lifecycleStatus` 使用原四种生命周期值写入 URL，刷新保留筛选；切换筛选清空当前精确选择与游标。多配置页面由 `definitionType` 标识该筛选/精确选择所属区域，其它配置继续各自目录读取，不把同一发布引用发给七个区域。目录和正文分别读取、分别呈现错误；正文头展示所选修订/发布的完整引用、治理状态及已登记的生效/停用时间。

### D-06 当前授权、正式宿主及错误

会话确定actor，入口检查当前工程/knowledge-modeling.read；读面按登记修订/发布解析真实工件和来源范围，沿原 C04 purpose 及当前来源授权披露正文。C17正式写入用 `IDENTIFICATION_KNOWLEDGE_CANDIDATE_PURPOSE_V1`，当前治理reader却固定 `identification-knowledge-package`；不能仅用fixture旧用途通过读面来证明真实C17可读。在原reader options增加必需内部 `readManifest(projectId, artifactRef)` 回调，类型复用C04 ArtifactManifest/ArtifactRef；当前知识入口通过后，仅对该精确登记工件取得manifest，验证工程/精确引用和所属类型用途，再用manifest原purpose一次open。C17四类允许原已登记 `identification-knowledge-package` 与正式 `identification-knowledge-candidate-package`，C18七配置沿assessment-configuration、C19沿各自原常量；允许集合由原拥有方常量和已存在历史用途决定，不接受客户端用途，不失败后逐码试读。不重写旧清单、不新增工件通用读取或二次哈希证明；来源范围仍由C04实际访问检查。正式组合复用原授权接缝，不创建逐层queryId签发、影子授权表或全授权摘要相等门禁。错工程/错版/撤权不泄露存在性，额外获得无关来源不使历史正文失效。

必须修复 read/#readBody/#readArtifactText 的catch-all：真正权限/目标缺失映射原同形拒绝；JSON/Schema与工程/类型不匹配、超限及不可重试内容问题用原terminal/unsupported语义；数据库连接/I/O/读取中断按既有transient分类，未知技术错误不改为AUTHORIZATION_DENIED。沿原安全ModuleError与C09；流句柄按原取消/完成契约释放，不把审计失败当成功。

正式 `scripts/deployment/start.mjs` 将现有foundation.readArtifactManifest传入 `createDeploymentApiPortsV1`，后者注入governanceRead；浏览器业务host、原PG fixture及仍运行相同reader的demo真实host同步内部回调。所有新增分支必须实际执行正式reader，真实C17候选用途包和旧已登记用途都核对，不只在fixture返回假正文。无manifest/用途越界安全失败，manifest读取技术异常保留分类。无需改C16/C17/C18/C19发布事务、原有数据、Outbox或事件；读取仅沿既有访问/安全审计，不创建业务回执或发布事实。

### D-07 量化标准只保留可证明的关系

当前指标 `quantizationIntervalRef` 是VersionReference，并无独立量化标准治理类型。本包在指标正文完整展示原实体/版本和证据，不把引用改为名称或新版，不造量化表/新发布/全库反查。评分规则阈值、gradeIntervals、exceptions在评分规则原精确发布中展示；只有已有精确规则链接才可穿透，不能按indicatorId或区间entityId假定它等于某个C16 release。缺少可证明的链接时保留原引用及实际“无已登记关联”状态，不提供假跳转。此取舍保全版本追溯，不承诺仓库不存在的独立正文读取器。

### D-08 审计、报告与关联来源

B-7不触发：审计只做当前工程流水，复用 sourceType（business-audit/review-task/review-rejection/security-audit）、subjectRef、resultCode和asOfRecordedAt；没有from/to、新对象分类或跨工程查询。`readReviewActivities` 补透传已有asOfRecordedAt，并从现有 `ReviewActivityEntryV1Schema` 保留subjectRef、targetRef、reviewTaskRef、reviewDecisionRef、waitingRunRef、commandId及persistedAt，显示业务/记录/持久化三类时间与精确主体，不改所属查询契约。已有subjectKind/subjectId/subjectVersion深链保持完整kind/entity/version，非法成套参数拒绝，不需要用户手输原对象ID。活动按固定asOf及自己的游标续页，筛选/工程改变清空。审计section与activeNav改为knowledge，原reviewTabs引用只在此页移除，复核页继续原入口。

报告section/activeNav同上，补齐Web缺失的生成和真实续页。原 `sourceKind/sourceId/sourceVersion` 必须成套、无重复且为query-result，合法时直接预览；未给来源时可从原报告历史的真实sourceRef选择，空历史给总览任务记录入口。`OverviewRunsSection` 在已有 `readRiskOverviewRunPage` 返回的queryResultRef旁提供报告链接，传入同工程/修订和完整source三参数；不新增结果目录、不扫描全库、不要求用户拼ID。策略仍从readReportPolicies选，原范围/版本/预览/产物/历史都保留；预览与历史分别传递原游标，下一页复用原精确查询与策略，不能只写“有后续页”。

在 `agentAuditOperations.ts` 增加本域 `prepareReportExport/sendReportExport`，不修改通用client：prepare冻结 `{projectId,envelope: QueryEnvelope}`，envelope含schemaVersion="1"、新UUID queryId、requestedAt、空requestedSpatialScopeRefs/requestedSourceVersionRefs及payload=`{sourceRef,exportPolicyRef}`。来源资源仍由服务端按登记source解析；send用原postRaw POST `/api/v1/projects/:projectId/queries/projection.export`，经unwrapQueryResult取得并校验exportArtifactRef。该效应接口在既有HTTP上使用query信封，不能误发commandId/issuedAt或在重试时再调用submitQuery生成新queryId。prepare/send模式复用现有管理准备函数惯例，只有两个本域helper，不增加通用请求框架。

2026-10-22 用户批准补齐原预览接口的有界续页：`ProjectionReportReadPayloadV1Schema` 的 `preview` 增加可选 `cursor`，复用原 C31 投影游标（`IdentifierSchema`，不套用历史目录的 512 字符上限）。原报告 reader 按当前来源授权，将游标交给原 `authorizedResultRead.readPage`，每次仍固定最多 25 项；游标由原 reader 校验精确来源及范围绑定，不新增端口、权限、存储或游标协议。Web 保留当前来源、策略与返回游标，用户每次续一页；切换上下文清空旧预览。此修正解决原设计要求续页、原 preview 入参却未提供游标的冲突。

生成用唯一ConfirmButton/确认控制器，显示工程、精确输入/策略和报告生成副作用，冻结身份；取消零生成，重试原载荷，工程/输入/策略/路由/认证变化失效；成功显示原工件并通过原downloadReportArtifact下载。下载仍完整有界且当前复验，不改格式/章节允许值；清理迟到预览/下载和对象URL，失败不清除其它合法区域。合成来源及待甲方复核标记保留。AssociatedObjects、EvidenceLink/Drawer及原精确URL构造按原公共接缝复用；附加失败有局部错误，不抹正文或编造链接。

### D-09 视觉、切换和文件所有权

沿生产令牌、PageFrame/GovernancePageShell、SectionTabs、DataTable、StatusTag、共享矩阵内容和证据控件。只抽取工序正文给两承载共同用；其余复用原knowledgeShared，不建通用知识引擎或每类型一套空包装。规范标准、案例、指标页在独立新文件承载各自正文；旧四页修改现有文件，不保留重复新版/旧版页面或兼容导出。

路由标题和h1单一源，技术ID辅助可复制；原字段没有业务名称时用真实领域类型/条目分类，不杜撰名称。九知识入口及审计/报告可折行/局部导航滚动，不建立第三层路由导航。矩阵沿数据驱动，不计算P/C或重新分色。三外窗口×两原生缩放验证正文、表格、证据、失败和报告确认，不能CSS zoom或deviceScaleFactor替代。API/contracts/Web同版切换后保留永久旧URL，CH-9组合不启用。

生产/测试/fixtures/文档所有权由implementation-plan精确列出，共享contracts、operations、reader、routes与CSS同一集成owner串行整合。需要新增计划外公共契约、权限、迁移、依赖或文件必须升级，不允许实现者自行补设计。

### D-10 验证与角色交接

优先扩现有contracts C32、PG governance-read、Web routes/read-only/agent-audit与部署composition用例，不测试文案、复制或源码文本，不为每个Scenario复制一个测试。数据须经真实领域登记，标准文本只用合成样本并明确待甲方复核，不读取研究原件。HTTP读取和browser必须实际执行新增reader分支、历史精确版本及拒权/故障。

Implementation只按IP实施及自修，不预建verification；形成已审阅检查点后Finalizer负责核验、已批准范围修复和回归，之后最多一次限定审计覆盖新增安全投影、来源交集、历史精确身份及报告确认/撤权。Auditor在自己活动Task内闭合普通缺陷并写同一verification，不重复派发Finalizer/审计。缺数据库/浏览器/原生缩放环境明确失败或阻塞，不以关键skip、编译或原型计PASS。

## Risks / Trade-offs

- 知识保持只读；本包不把底层已有治理API宣传为可用Web编辑/发布。量化区间没有独立公开reader，保留原引用，不伪造读取能力。
- 扩充正文联合需同版发布API/Web并同步穷尽消费者；不改变持久正文，不重写历史。
- 目录offset分页遇到并发修订可位移；采用现有低复杂度语义，不额外造长期快照/签名游标。
- 治理根混合入口必须分区独立授权；仅页面可见性不足以证明服务端权限。技术异常分类调整需覆盖真实拒权与基础设施故障，避免反向泄露。
- 初始编排status无violations、doctor ok，但其C38队列与UI资料归档叙述不同。本轮只按用户指定UI路线规划CH-8，不修编排路线，不把apply-ready等同可直接受控派发或交接提交。

## Migration Plan

无数据库迁移、数据搬迁、新依赖、锁文件或权限策略变更。先契约/reader与API解码，再新正文及精确选择、治理入口和审计报告归位，最后同版行为/浏览器/原生缩放验收后发布；短生命周期目录游标重置。历史知识/报告/识别/评估对象与已归档证据不改。正式HTTPS及Electron仍加载同一Web，不改桌面壳/发布工具。Planning只写本change工件及两处UI路线落点，不提交/切分支/部署。

## Open Questions

无阻塞实施的公共语义未决项。甲方配置和正式部署硬件取证不属于本包；实施前若实际基线或批准范围变化，先升级重新固定施工图。
