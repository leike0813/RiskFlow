## Context

基线 28400c728c55d9163442399485f4ea30c762d644。用户已批准完整返工并要求全站完成后集中审阅。业务合成验收暂停，工作区原有合成矩阵、材料和报告改动保留。

## Goals / Non-Goals

落实票 05 的 26 个业务页加快捷键面板，以及生产独有辅助页的一致呈现。保留 HTTP/SSE、当前授权、精确历史、七态、脱敏与正式命令。不扩展治理写入、移动端、暗色切换或模型能力，不新增依赖，不提交或切换分支。

## Decisions

### D-01 参考和运行值分离

视觉参考是 `.scratch/ui-redesign-spec/issues/05-main-path-high-fidelity-prototype.md`、原型 `demo/v2/src/pages/prototype/` 及生产边界附件。生产值只在 tokens.css：白导航和顶栏、#f7f7f8 页面、#18181b 正文、#52525b 次文、#e4e4e7 边框；正文13/20、表格12/18、标题19/26、统计30/34。保留工程蓝及已有受控风险色；左152/48、右22rem。原型不进入生产依赖。避免只全局缩字号而保留双重内边距。

### D-02 共享组件和页面结构

外壳只保留不可见的主标题焦点目标；页面拥有唯一 h1。中央搜索保留现有 SearchPanel 及授权；用户菜单承载系统管理与退出。图标复用 icons.tsx。上下文选项使用真实名称；删除手输工程 ID，来源选择用有界 source-catalog 页及多选，保存原 assessmentSources 精确引用格式，翻页保留已选，取消不变更。

共享 Card 改紧凑分区，DataTable 保留服务端分页及行操作；不在共享表格猜测业务列或自动隐藏字段。新增 TechnicalDetails 可复制辅助引用和业务摘要零件，逐页显式消费。删除空壳 components/AppShell 的页面依赖，以 Fragment 保留实际内容，正式壳层继续唯一拥有上下文。

### D-03 名称字段与边界

目录读模型按所属查询增补可选 `processNodeName`、`riskEventSummary`、`spatialScopeName`；缺失留空并显示“名称未登记”，不从 ID、当前版本或模型常识猜测。原引用、分页排序和领域记录 Schema 不变。名称解析限当前页精确引用，由所属域公开读接缝完成，不跨层直接读写别域内部表、不逐行请求或全库扫描。工程选项按当前账号有效成员资格提供名称及引用，每页至多50，游标由服务端拥有；当前业务读仍独立授权。契约、API、查询适配与 Web 解码同步更新。

### D-03a 当前成员目录接线

新增 GET `/api/v1/session/projects?cursor=...`，沿已注入 projectAccessPresentation 的可选 `list` 方法；Cookie会话验证，拒绝受限会话，每页50条按projectId keyset，SQL在LIMIT前限制active成员及active工程。返回schemaVersion、items[{projectId,name?,projectRevisionRef?}]、nextCursor?。工程业务名称由工程数据域公开readCurrentProjectRevision注入的有界批读回调解析，身份适配器不直读工程私表。回调只收到本页授权ID，名称缺失不伪造。审计沿现有安全读事务，失败不返回成功。Web单页按需续页，失效会话清空。API/OpenAPI和部署/浏览器harness接线同步。

### D-03b 精确名称有界批读

冻结工序显示名取工序模型节点的正式 `processKind`。识别读适配器注入治理公开读端口与下游签发函数；本页风险只按自身 input_snapshot_ref 对应的 work-plan 解析 processModelReleaseRef，先按快照/模型版本去重，再以至多4并发精确读取治理发布，nodeId匹配processKind。最多50条风险目录；运行详情复用同一工作计划，风险详情复用已读工作计划。缺失/拒权不补字段，技术故障保留失败；不改角色策略、不使用当前模型、不直读知识私表。Web解码及风险/运行详情消费显示字段，目录不向领域风险记录增加属性。

既有识别record-catalog载荷增补可选recordRefs（1–50条精确风险引用），在SQL分页前限定集合；继续原branch及当前可见性，不改变未给该筛选的目录。评估目录通过原recordCatalog端口、下游授权一次读取本页引用名称；风险输入kind不符时不匹配。预警适配器可注入同一recordCatalog及工程域spatialNameReader（本页至多50精确空间引用），先原目录授权再调用。名称无权或缺失不影响主体，技术故障保留失败；不新建默认名称。空间批读在工程域按projectId及精确revision_id限定，回调只消费所属目录已授权引用。部署composition与真实browser harness同步注入。

### D-04 矩阵呈现

预警目录补充风险摘要与等级顺序时，沿评估公开 record-catalog 增加 `recordRefs` 精确集合筛选（1–50），在分页前限本页评估引用；预警适配器以当前身份下游授权单次读取，不读评估私表。无权不补名称或顺序，技术故障保留失败；等级配色不得从预警标识猜测。生产与浏览器组合根注入已有评估 read 端口。

治理矩阵复用 presentRiskLevel/useChartTheme 与 RiskBadge。已知 ordinal 无名称显示“第 N 级”，原始标识放辅助详情；未知 ordinal 中性并保留真实标识，不映射默认级。轴显示“发生可能性 P／后果严重性 C”、第N档和准确区间，末档闭合。所选精确版本驱动维度、图例、落点；可接受性只取实际匹配阈值，不自行造分类。

### D-05 确认与状态

反馈资料选择新增 `warning-response.read` 的 `feedback-artifact-catalog`（每页50、可续页），只列 C04 已登记且用途为 `warning-response.feedback-artifact` 的内容工件，显示登记时间与媒体类型。C04 registry 自己按当前工程、空间/资料授权在SQL分页前过滤，游标绑定工程及完整授权集合，不开放通用工件浏览。预警适配器沿现有 `knowledge-modeling.measure-candidates` 下游授权获取目录；提交仍走原 record-feedback 并重新验证用途/内容/链路。不新增工件上传或默认工件，不以不可提交占位替代原反馈能力。

唯一确认计划可添加纯展示 `summary`（动作、对象名、工程名和影响），不进入命令请求或幂等身份。主区呈现人能确认的目标与影响，原始引用折叠，幂等键不作为用户字段。保留高影响勾选、取消、原请求重试和焦点恢复。NOT_FOUND 与拒权继续同形，改为“无法查看该内容，请确认访问范围或返回列表”，不宣称当前角色缺某权限；错误码及请求号辅助查看。

### D-06 助手与全站阅读顺序

助手只消费已有任务和正式结果，页内摘要指向真实助手工作，不生成静态分析。任务、资料、风险、评估、预警、处置以真实业务内容作首列和标题；没有正式名称的任务以任务类型和时间作上下文，不生成编号。处置八环与校准整体决定保留。生产独有页同样收敛用语，合成资格保留在质量、报告和验收材料。

### D-07 验证与发布

逐页记录原型键、生产路由、参考区块、允许差异、截图及结果。行为回归扩展既有测试，不用全站字符串黑名单或 CSS 文本门禁，不精确锁整页文案。原型与生产截图逐页人工对照；三窗口两原生缩放检查真实控件。内部测试使用现有正式构建/HTTP harness；不启动开发服务器、不恢复业务验收。部署替换仅应用资源和匹配 API，保留全部业务数据，回退只回退软件。

### D-08 原型剩余读面补齐

按用户“扩展读契约继续补齐”的批准，补足同页所需的正式读事实。指标配置的单一 `indicatorBase` 增加可选 `name`（去首尾空白、1–200字），治理指标 DTO 与评估指标解释同步增加可选 `name`。配置发布后不回填历史正文；历史无名称时显示“名称未登记”。评估名称只按该记录冻结的 `indicatorSystemRef` 读取 C18 `readPublishedConfigurationMember`，沿当前评估主体签发既有 assessment-basis 读授权，不查当前发布。名称读取无权或缺失只缺名称，技术故障按原失败返回；不重算实际值、规则或得分。生产组合根与已有测试夹具同步提供该精确读方法。

总览监测曲线与 P/C 汇总、工程版本及空间业务属性、资料元数据与段级信息、风险下游预警和处置目录沿所属模块有界读接口扩展；范围、精确版本与当前授权在查询前确定，严禁浏览器遍历目录或跨域私表。具体字段及查询上限在对应施工条目闭合后实现。工程成员与授权、资料接入过程、风险统计及真实助手摘要复用现有页面零件同页呈现，各来源状态独立。任何无法由登记事实证明的内容保持缺席。

### D-09 总览图表与风险下游目录

评分规则的指标名沿规则正文固定的 projectRevisionRef/configurationSetRef，经 C18 新增窄读解析到该精确集合的已发布指标体系。C18查询至多两种不同内容身份；唯一内容才调用原精确成员读取，两个不同内容或缺席均不补名，不选当前/最新发布。治理正文可注入此窄读，按本页规则成员的indicatorItem匹配并给每成员可选indicatorName；原规则Schema不增加第二份名称。拒权/缺席仅缺名，技术故障保留。生产与浏览器组合根显式注入，名称仅来自同一不可变配置内容。

总览评估来源增加可选 `scoreCounts`：每项含精确 riskMatrixRef、已存 likelihoodScore/consequenceScore、riskLevelId、count。所属评估 SQL 在原授权关系上按冻结矩阵版本、P/C 规范分值及等级聚合，上限256组；超过边界仅该来源不可用，不截断、不读取全量工件、不重新映射矩阵。Web 按矩阵版本分表显示真实 P/C、等级及记录数，与等级分布保持同一口径。

总览监测复用既有目录（每页至多50、显式续页）、latestSnapshotRef、精确 snapshot-query/read-result 与 TrendLine；默认选择首个获准且有快照的目录条目，选择器显示真实监测对象与指标，可改选；无快照不造曲线，读取状态独立。读取所选快照的已有有界 alignedPoints，不加轮询或默认阈值。

warning-catalog、task-catalog 各增加可选精确 riskInput，所属 SQL 在分页前过滤 kind/entity/version；任务按其当前版本已纳入的真实预警成员匹配该风险版本。原游标已绑定完整筛选，沿用该约束。风险详情分别读取两类目录，每页50、用户触发续页、精确对象深链；读取失败只影响该区，任务不当作单一风险版本对象。风险统计和助手提示复用既有零件。

### D-10 工程与资料同页事实

工程工作区新增只读 `project-revisions`、`spatial-revisions` 两个分页载荷，pageSize 1–50和游标；空间目录固定 projectRevisionRef，工程目录固定projectId。所属 workspace adapter 沿 context 的当前身份资格与工程/空间可见性，读取本域工程修订及空间修订，不枚举其它工程或被拒空间。游标绑定工程、操作、工程修订及当前可见空间，排序采用登记时间和精确修订身份，最大页只多读一行。返回既有 ProjectBusinessRevisionV1/SpatialBusinessRevisionV1，不建第二套领域字段。工程总览同页展示版本/空间表及获准成员表，原维护命令继续原承载。区段未登记工序归属，不从名称或适用性阶段猜关系。

资料目录增补可选 category、accessStatus、occurredAt、spatialScopeRefs，交付时间取 source_deliveries.occurred_at，类别取 source_items.category，覆盖取精确source_versions；沿原 `ready` 与来源授权过滤，不披露pending-access资料。Web透传既有deliveryKind。同页选择一条资料后复用IngestionFacts，翻页不批读所有接入任务。资料详情原件、元数据、资料段与处理过程同页纵向呈现，段覆盖透传已授权段的spatialScopeRefs；摘要从未登记，明确缺项，不读原文冒充摘要，EvidenceDrawer的定位/脱敏边界不变。

记录级审计复用 review-audit.read activities 的精确subjectRef筛选、原安全活动摘要和显式续页；无已登记活动显示空，不用auditTrailRef捏造正文。

## Risks / Trade-offs

历史数据可能缺名称，必须明确缺失而非借原型数据补齐。原型的静态按钮与 Agent 输出不代表生产能力；只连接已存在真实操作。跨域名称接缝若不存在，须先闭合契约再实施，不能前端逐行扫描。截图数量不代表视觉通过。

## Migration Plan

无数据库迁移、新依赖或配置数据改写。新增显示字段可选，历史读结果可解析。先共享层和查询接缝，再页面与证据，验证通过后集中审阅；不回滚已有合成矩阵版本。

## Open Questions

无产品决策待定；具体查询接线在施工图内固定。
