## Context

基线 `b2f58afdff196558edff20b898a04eeb3dbc93b9`。现场为 `https://localhost:19444`，合成工程 `synthetic-station-tunnel-project`。2026-10-28 验收证据在 `/home/joshua/.local/state/riskflow/acceptance/ui-visible-20261028/`，仅使用安全状态和引用，不将凭据、Cookie 或资料原文纳入仓库。

已复现的根因：

1. `createDeploymentAssessmentV1` 创建 C25 引擎时未注入 `entryRunPolicy`；C25 返回 `entry-run-policy-not-injected`。测试浏览器宿主另行注入，因此没有覆盖生产装配遗漏。
2. `#loadTaskExact` 查询 `predecessor_version_id`，现场 PostgreSQL 实际抛 `column v.predecessor_version_id does not exist`。清单与数据库都停在 000059，仓库已有 000060。上一轮新宿主沿用了旧清单，因此兼容性检查没有识别实际代码要求。
3. 精确风险在 `workflow_graph_links` 中有 3 条关联边，分别处于 3 个历史摘要；当前请求摘要为另一值。`#visibleTargets`/`#linksForSubject` 用完整摘要相等过滤，把有权读取的历史对象当成不存在。Web 将同形 404 显示为已证实角色缺权。
4. C33 `#runRead` 无条件把 `lastWaitingRef` 转成当前等待；C26 `#readWarning` 的动作仅看权限、不看已有确认。
5. `locateSegmentSources` 扫描一页工程资料目录，逐项读段集。一次详情实际产生 31 次 source-segments、31 次 read-result；记录自身已有登记证据引用。

## Goals / Non-Goals

**Goals:** 修复上述根因，按当前工程提供真实策略，恢复合法历史追溯及处置读取，减少与当前风险无关的请求，并在原可见浏览器场景复验。

**Non-Goals:** 不改变 P/C、矩阵、阈值、标准化风险七字段、领域写命令、人工确认或 Agent 预算；不制造缺席链边，不扩大权限，不重置或改写历史事实；不处理 TLS 信任、安装依赖、Git 提交或正式硬件交付。

## Decisions

### D-01 评估策略按工程解析

将 C25 内部构造选项 `entryRunPolicy` 改为可选的同步解析函数，输入 `projectId`，输出现有 `{ graphVersion, retryPolicyRef }` 或 `undefined`。`#readEntryDirectory` 在本次请求中解析一次，响应与动作可用性共用该结果。

生产组合根复用已验证的 `projects` Map，返回该工程 `binding.graphVersions.riskFlow` 和 `binding.policyRefs.retry`。父 workflow.startRun 校验的是 riskFlow 图，不使用 assessment 子图冒充。缺少绑定继续不可启动。同步两个现有浏览器宿主及测试注入点，不保留静态对象和函数两套内部选项。

相比取第一个工程或增加部署配置字段，此方式不复制策略事实源，也覆盖多工程服务。

### D-02 新追溯查询冻结精确边身份

在内部 `WorkflowQueryRegistrationV1Schema` 增加可选 `traceLinkIds`，为至多 200 个非空标识的数组，沿 C30 现有 MAX_SCAN 上限；空数组表示主体已证明但尚无关联边，字段缺席表示原查询语义。HTTP 查询/结果载荷、域记录和其它投影类型不变。

仅新 trace-chain 查询采用此字段：按精确工程和 subjectRef 有界获取相邻已登记边，不按当前完整授权摘要筛选；超过 200 条整查询失败。使用现有 `authorizeResource`，按去重后的每个边的 `authorizationContextRef` 解析登记资源并检查当前权限。任一候选无法证明，整查询沿原同形 NOT_FOUND 失败，不披露半份链。标准化风险主题另用现有 C22 readBatch 证明主体；零边但主体成立可以冻结空集合。其它主题零边且无所属存在性证明时保持同形拒绝。

查询登记只保存精确 linkId，不复制领域正文、来源、权限或评分。已有 `authorizationScopeDigest` 仍用于查询审计及游标绑定，不再用它要求新查询所选历史边具有相同完整授权集合。新查询的派生集合不改变客户端查询身份：同一 queryId、目标及原载荷重试时，registerQuery 保留首次登记的快照，不覆盖它；并发首次登记仍由原事务/唯一键收口。

新查询分页只按该集合和工程读取链边，校验精确主题归属与集合完整，披露前按其登记资源检查当前权限；排序、游标和页大小沿原实现。后续新增边、额外授权不进入原查询。原查询缺少 traceLinkIds 时继续原登记摘要过滤，不批量回填或扩张旧查询；关联图、风险总览、报告输入保持现有行为。

不采用仅移除摘要 SQL 条件的方案，因为它会改变旧查询内容，且不能单独证明每条边的当前资料权限。冻结身份集合是查询自己的最小新增事实，保证新旧查询都可重建。

### D-03 风险来源复用所属登记证据

在 `RiskRecordReadSuccessV1Schema` 增加 `evidenceReferences`，复用 `EvidenceReferenceSchema` 及目录既有 1～256 上限。C33 `#recordRead` 在现有 `#catalogItem` 和 `#recordVisibility` 完成后直接返回 item.evidenceReferences；不新增业务表、来源推断规则或资料查询。

Web `RiskRecordDetailView` 和解码消费该字段，RiskDetailPage 直接建立段标识到精确来源版本的 Map；删除无其它生产调用方的 locateSegmentSources。证据点击仍使用 evidence-access 与原脱敏抽屉。此为所属只读 DTO 的加法字段，标准化风险记录正文不变；严格测试夹具同步，不从列表首页补齐详情。

### D-04 当前等待只对 waiting 成立

修复 C33 `#runRead` 的当前等待投影：仅 `runState.status === "waiting"` 时转换 lastWaitingRef。历史复核/Agent 关联集合保留，结束态及持久状态不改写。Web 消费这个唯一读契约，不在多个页面分别推断等待。

### D-05 预警确认沿所属动作语义关闭

C26 精确 warning-read 复用已读到的 acknowledgement。确认记录存在时，原本 allowed 的 acknowledge 动作改为 business-unavailable；denied/hidden 不被覆盖。目录、概况及任务层泛化动作不据此误判所有预警。Web 继续沿 actionAvailability/ConfirmButton 禁用，不另造按钮状态；写入口已确认拒绝及原幂等路径保持。

### D-06 安全错误呈现

不改变全局 NOT_FOUND 与无权同形收口。RiskTraceSection 的拒绝提示改为涵盖目标不可读和访问范围的表述，不断言已证实角色缺权。AssociatedObjects 已有同形中性提示，保持其独立状态。技术失败不转空数组，已证明的空快照由原空态呈现。

### D-07 追加迁移与制品版本

新增 `workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.ts`，仅向 business.workflow_query_results 添加可空 JSONB `trace_link_ids`；历史行保持 NULL。约束类型为数组、长度不超既有上限，内容由原查询登记 Schema 校验。运行角色仍只获既有读取和受控登记权限；不加旁路或更新历史查询的入口。down 在存在非 NULL 快照时拒绝删除该列，要求使用兼容恢复点，避免损毁已登记查询。

部署清单示例及使用完整生产迁移目录的夹具对齐 000061。不增加新的迁移号自检、哈希或启动门禁；复用现有 assertCompatibleMigrationVersion。000060 原迁移不改，现场按 000059 → 000060 → 000061 补齐。

### D-08 测试与所有权

主 Agent 负责全部实现与集成；辅助 Agent 只读，不用未提交改动做角色交接。优先扩展已有生产装配、C25/C26/C30/C33、迁移及两个浏览器套件，不为提示文案或实现调用顺序新增脆弱断言。

追溯回归覆盖相同事实不同历史授权摘要、撤权拒绝、跨工程、溢出、查询后新边、旧查询范围和同身份重放。证据回归以无关资料不被请求和精确来源身份为可观察契约；waiting 与确认状态验证类型化结果。测试输入继续标注合成样本、待甲方复核。

本 change 全部规划/证据归主 Agent；实现文件和命令逐项在 implementation-plan 的 IP-ID 中列出。无依赖、权限分类、事件或评分规则变更。

### D-09 现场切换和取证

用户确认方案后，先完成代码与隔离测试，再准备真实构建、制品和清单；不得再次继承旧制品目录冒充当前版本。对共享合成数据库先保存备份和迁移前业务数量/关键精确引用；相关 API/Worker 按现有生命周期排空并停止后，使用既有 runPostgresMigrations 的迁移身份显式升级，核对仅应用 000060/000061。

以同一当前代码启动兼容 API/Worker，保留原配置、模型、输入及备份。以当前可见浏览器复验原任务详情与关系、评估启动上下文、追溯及证据、完成态和预警确认状态；任何新业务写入继续通过 UI 的正式确认，不反复产生模型运行。服务故障记录实际失败，不以修改数据库结果收口。新评估启动后必须观察真实终态或合法等待，不能把 run-created 当成功。

## Risks / Trade-offs

### D-10 显式资料字段与一次确认

实机新评估在 A3 以 risk-assessment-indicator-missing 失败。当前映射要求 construction-log.support.facePressureKpa 与 geology-report.strata.layer.grade；Web 未提供 D-112 已有的资料字段冻结入口。资料目录/段集只提供元数据和定位，不提供字段值；不新增自动提取或假冒已登记字段目录。

新增 AssessmentSourceFields.tsx：用户主动展开后读取一页资料目录（50项，显式续页），选中精确已解析资料后只读该资料段集，按当前空间过滤证据段。资料类型取目录；用户输入字段路径、选择标量类型并核对原资料后填写值，明确这是人工声明。展示资料详情链接、证据定位和已选值；不自动读取原文，不扫描其它段集。沿 AssessmentSourceFieldFactsV1Schema 约束唯一键、类型、数量及证据。未完成或无效编辑阻止提交；新增、移除、编辑以及工程/修订/空间/风险/适用性改变均使旧确认失效，范围变化清空字段选择。

有补充字段时，页面从所属精确风险详情（外部事件使用带 riskInput 的现有 entry-context）取得已登记的风险来源，合并人工声明的证据来源，作为 C11 准备的精确来源授权请求；不依赖目录当前页。prepareStartAssessment 在打开确认时构造两份固定信封：先 engineering-data.assessment-preparation，后 workflow.start-run。一次确认明确两项效果；取消无写入。C11 使用精确工程修订/空间/风险/适用性/监测/前驱及声明字段，按现有权限、来源/段/空间资格冻结。准备成功后只将返回引用加入原启动信封，其它身份/时间/输入不重算；失败只沿既有错误模型显式失败。重试重发原准备身份和原工作流身份，原事务幂等，不以本地缓存代替事实。无补充字段保留单个现有启动命令。

公开 reassess 载荷增加可选 assessmentPreparationSnapshotRef，与 assess 同义；C30 把其纳入原 frozenRefs/入口身份。A0 沿现有窄读复验独立准备的全部输入、发起人、无父因果和监测集合，并对重评额外复验前驱。按本运行因果重新冻结准备后送 C25，不改变评分规则、历史准备或重评变化引用。不向 workflow 传任意字段值。旧调用方不带准备引用继续原路径，无迁移、依赖或权限分类变化。

### D-11 正式备份取证边界

正式 C37 备份的 registry.authorization 失败单独保留为未通过；迁移保护副本已实际恢复校验，不冒充正式备份。只按当前合法授权重新构造操作请求，不扩权、不改写历史 manifest 或静态访问判定。若历史 manifest 不能由当前主体合法读取，记录具体原因并保留未通过结论。

### D-12 运行结果页的登记状态与结果入口

新实机运行已完成，但运行页把父图 result-summary 显示为未登记；C30 #runStages 又把 stageCode 复制给 state，令已登记结果显示待核对。阶段行来源限定 stage-result，投影的 state 改为 recorded（现有 Identifier 契约和 UI 已支持），不冒充每阶段业务成功，也不补齐未发生阶段。ASSESSMENT_STAGE_LABELS 补齐父图 preparing/identification/assessment/result-summary 四个既有枚举名称，父运行阶段不改成子运行阶段。保留父子选择和全部分页。

运行页不再向用户显示 allowed 等内部权限码；已结束说明可查看结果，活动或等待说明当前业务状态，原待准备确认续办保持。运行投影返回的是阶段结果引用，正式评估正文继续通过已有“评估记录”目录和精确版本详情查看；不为此增加新的投影读取或字段，不把阶段引用当成评估记录。

冻结链边集合增加一个查询登记字段和一列，换取不扩大旧查询的可重建范围；单次追溯仍沿既有 200 条边上限，超界明确失败。多个历史来源需逐组检查当前权限，但不重复对同一来源上下文验证每条边。

迁移作用于 19443/19444 原本共用的合成库，因此必须同步兼容服务版本，不能继续把旧宿主清单当成可恢复当前结构的发布。备份用于恢复，不能通过 down 删除已成立查询快照。证书过期与正式硬件验收仍不包含在本次功能修复结论中。

## Migration Plan

批准方案 → 修改代码及既有测试 → 隔离库迁移/回归 → 当前生产构建与真实清单 → 备份并停写 → 000060/000061 → 兼容 API/Worker → 当前桌面复验 → 新证据与 verification。实施前不生成 verification；未授权不提交 Git、不切分支。

## Open Questions

无阻塞实施的技术未决项。用户已确认执行并授权继续修复本轮新缺口。
