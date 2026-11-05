## Context

实施基线c17c6f7；D01～D04及本轮DB/Chrome/evidence保留。用户已批准完整方案和依赖、提交及原实例迁移。完整UI仍由apps/web提供，Electron为HTTPS薄壳。

## Goals / Non-Goals

闭合待整理→批量登记/解析→阅读/对照→信息修订。未纳入文件夹同步、Office固定版式服务、知识助手或正式监测映射，不以解析替代清洗。

## Decisions

### D-01 唯一类型化专用接缝

在contracts/engineering-workspace新增document-workspace.ts，core/context-source新增document-workspace.ts公共端口。source-imports使用POST commands/queries；source-documents使用POST queries。HTTP仅注入path工程和Cookie会话，严格Schema；无通用JSON Patch、文件路径或任意工件读。旧source-files和source-processing继续可用，复用服务内部登记/转换。

导入命令kind为create-batch、stage-file、update-items、discard-items、commit-batch、retry-items、revise-source；stage-file每次一份字节，其他批命令只传引用和信息。查询为list、batch。文档查询为library、versions、metadata、content、original-structure。返回succeeded/result，错误沿既有类型化HTTP。公开Schema是唯一字段源。

### D-02 草稿、限额与审计

business.source_import_batches按batch_id、project_id、owner_id保存类型化批次状态JSON、revision及时间。items有itemId、fileName、mediaType、byteLength、metadata、status、可选sourceVersionRef/result/error；原件仅C04引用，不进入JSON或审计。metadata可选字段name/category/documentType/sourceOrganization/formedAt/externalVersion/occurredAt/projectRevisionRef/spatialScopeRef；提交时必需名称、类型、覆盖区段及交付时点，类别默认engineering-document。允许公共编辑但不猜时间/单位。

每批50文件100MiB，单文件10MiB，上传并发2、解析1；阶段draft/queued/registering/parsing/succeeded/failed/discarded。草稿只允许创建者在仍获准工程内读写，更新预期revision；处理中不编辑。移除仅解除草稿引用。所有写经TransactionUnit耐久幂等和审计，批次内逐文件提交，非整批原子事务。

### D-03 元数据新版本

source_deliveries新增source_name/source_category快照列，迁移从source_items填充既有版本；以后业务显示以版本快照为准，source_items原字段只保留初次登记标签。registry不再把名称/类别当稳定身份约束。sourceItemId、sourceVersionSequence、previousSourceVersionRef投影给新版本查询；旧目录保持原语义。修订仅复用原件字节并生成新元数据工件、新交付和版本/授权，预期当前版本必须匹配。不复制旧JSON-LD到新资料身份，不自动解析。

### D-04 可续办批处理

commit-batch固定metadata及原converter/quality/resource三引用，将engineering.source-import-processing-requested.v1事件与批次提交审计原子写入Outbox。消费者先记录耐久处理项再ack；worker复用WorkerLifecycle按单并发执行，当前120秒预算在单项开始时起算。没有工程模型绑定时允许仅资料处理worker，不能加载模型/checkpointer或启动识别图。

专用资料 Worker 使用 OutboxClaimBatchRequestV1 可选 eventTypes（最多32项）在 SQL 领取前过滤，只领取 engineering.source-import-processing-requested.v1；完整 Worker 仍消费闭合清单。失败沿 Outbox 原冻结退避和租约处理，不确认失败项；停机必须等待已领取资料项收口。

执行授权以已确认命令为causalCommandRef，parentContext保存发起者及有界范围；不得持久化会话Cookie。每项登记和解析都按最新账号/工程/空间/来源权限复验，系统续办不得扩权。成功登记阶段的sourceVersionRef先耐久保存，重投继续解析不重建交付；成功转换回执可重放。失败重试产生显式新attempt，成功项不可重试。Outbox租约只负责投递，处理项租约覆盖120秒执行及收口，过期恢复先查正式回执。

### D-05 原件/结果阅读

新窄读服务仅从服务端解析精确sourceVersionRef和正式conversionRef，复用C04授权读取/JSON-LD Schema，按sequence、段和表格坐标返回结构块，默认50块或50行，上限512KiB响应、既有文档字节预算。有游标与定位跳转，不全库遍历或复制正文进投影表。原件结构预览复用parseDocx/parseXlsx/parseCsv确定性解析，作为只读视图，不登记转换结果；DOCX不生成源页。PDF复用pdfjs，点击段以页/区域定位；无坐标只显示真实段序。

### D-06 分段与依赖

新增markdown-it15.0.3，MIT，官方https://github.com/markdown-it/markdown-it，npm固定锁文件，部署打包依赖不运行时联网；用token及line map读取Markdown，关闭原始HTML，不执行脚本。退出条件为替换成覆盖相同结构和定位契约的解析器。无需@types。TXT自然段保留行范围；来源单元独立于512码点块。新转换保留标题和顺序，旧JSON-LD保持原样可读。PDF真实标题与DOCX真实章节不降为内部page/docx编号；不得猜测缺失层级。

### D-07 工作区

DocumentListPage与DocumentDetailPage共用DocumentWorkspace；左侧列表默认320px，右侧阅读器。明确toolbar、原件/解析结果tabs、并排及最大化，信息编辑/历史/任务通过Drawer或Modal；移除常驻SourceUploadForm/接入任务下拉和原件details。批次一次确认，不每文件弹窗；取消零写、修改重建确认，后台结果显示阶段及数量。URL保留project/version/segment/page及列表选择，旧深链有效。列表/正文/表格有界分页，键盘可操作，两种密度及100%/200%缩放可用。

### D-08 会话、部署与范围

唯一HTTP接缝将401通知会话所有者，清除旧正文并引导正常登录，安全返回本工程位置，不重放写。修复原件下载扩展名及成功后刷新。追加迁移须先备份现有实例；独立source worker不要求LLM。主Agent控制共享接口、公共Schema、API、部署、版本/授权接缝和UI集成；辅助实现者仅写IP分配的局部文件，无交叠writer。收尾验证后再建verification，不提前PASS。

## Risks / Trade-offs

信息修订产生新版本且不自动解析，会保留明确待解析状态；默认历史结果不会被假冒成当前结果。云服务失败按真实状态展示。关闭前未确认/未上传文件不能在后台出现；已暂存且确认的批次可续办。

## Migration Plan

迁移000063新增批次、处理项及版本名称快照；旧来源/段/工件ID不变，快照从现存列回填，不重写工件。部署采用已授权本机synthetic-acceptance，记录实际代码与构建，不重建账号工程。已产生新事实后不破坏性回滚，失败按备份恢复方案处理。

## Open Questions

无阻塞问题；已采用用户五项选择和已批准限额，未授权范围不扩展。
