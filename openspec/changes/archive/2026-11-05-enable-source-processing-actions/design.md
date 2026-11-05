## Context

Base `9f7bb7fe791bac5b6c5565268e3f46748d358280`。可见复现命令 `/tmp/riskflow-processing-start-repro.mjs` 已返回控件0并失败。IngestionFacts只读；基础foundation已有documentConverter，HTTP无转换入口；MD尚无输入类型。基础实例无C15，原接入关系强制依赖它而500。清洗是原C15 freeze→C08任务→Worker→complete-preparation，不是Agent提案确认。

## Goals / Non-Goals

处理当前已登记D01，给出连续可执行入口和真实清洗准备边界。此次不部署模型/Worker、加载旧策略、不变更角色或新建通用任务状态机，不扩展监测导入和知识发布。CW-UI-0008/0013等不顺带修复；处理状态独立于未装配清洗读依赖属于本步骤必需修复。

## Decisions

### D-01 纯文本输入及唯一类型

contracts `StructuredDocumentInputV1Schema`追加text-plain，core DocumentInputKind从它推导单一枚举；adapter ConversionRow同步。parsers对text/plain严格UTF-8解码，按换行保留每条非空白行原文（不trim正文），record locator `{dataset:"text-plain",stableRecordKey:"line:N"}`、chapterId=document、segmentId=line_N。标题/管道表只作为原文，不假装Markdown语义解析或构造PDF页码。空文本失败，仍复用原块数、输入字节和合规限制，超长行按原512码点分块；单行超过已有NormalizedBlock文字上限时明确资源失败。无需新依赖。

### D-02 处理接缝与冻结确认

新增contracts engineering-workspace `source-processing.ts` 与core窄session port。`POST /api/v1/projects/:projectId/source-processing/queries`请求`{queryId,requestedAt,payload:{sourceVersionRef}}`；结果`{kind:"succeeded",result:{sourceVersionRef,sourceName,projectRevisionRef,spatialScopeRefs,conversionPolicyRef,qualityPolicyRef,converterDeploymentRef,conversion:record|null,parse:{available:boolean,reason:enum},cleaning:{available:boolean,reason:enum,policyRef?:VersionReference}}}`。reason封闭为ready/unsupported-format/mineru-not-configured/already-parsed/parse-required/cleaning-not-configured。视图只返回已授权资料元数据/精确转换，不内联正文或开放工件接口。

命令同路径`/commands`请求`{schemaVersion:"1",commandId,idempotencyKey,issuedAt,payload}`，payload联合：`{kind:"parse",sourceVersionRef,conversionPolicyRef,qualityPolicyRef,converterDeploymentRef}`、`{kind:"clean",sourceVersionRef,conversionRef,policyRef}`、`{kind:"complete-cleaning",sourceVersionRef,agentTaskRef}`。响应直接复用StructuredDocumentConversionResult或EngineeringFreezeResult（同既有kind）；浏览器按动作校验结果。可选 `sourceProcessing` port及唯一系统目录/OpenAPI同步。

### D-03 服务组合及权限

adapter服务先按session+路径工程授权原 `engineering-data.register-source-delivery`（parse写）或 `engineering-data.identification-preparation`/`complete-identification-preparation`（clean freeze）；来源由精确sourceVersionRef读取，未找到/越权安全拒绝。读视图使用source-catalog，当前源范围随C06核对。内部工件媒体类型从登记manifest解析，非客户端猜测。parse映射text/plain→text-plain、text/csv→csv、XLSX→xlsx、PDF→text-pdf、DOCX→docx、PNG/JPEG→ocr-layout（现有MinerU适配）；缺MinerU返回就绪缺项，不回退。

转换请求使用当前部署resource/quality/converter refs、确认三项版本相等；conversionId/run/thread从工程与幂等键稳定派生，deadline按issuedAt加120秒。复用原convert、工件/事务/审计/同键冲突，不重读原件计算摘要。转换幂等内容只移除每次当前授权产生的新审计快照，保留主体、全部确认输入、版本和时间；旧完整命令摘要仍可按原等值重放，新动作权限照常重查。清洗配置仅来自完整宿主原resolveProject(projectId).policies.cleaning；基础返回未配置。clean核对成功conversionRef和策略，用原source工程/空间及单资料freeze；原BUSINESS_BLOCKED含data-cleaning-task-incomplete时客户端把精确任务引用显示为已发起，不当完成。complete只调用原冻结完成分支，仍复验任务、当前权限及预算，并核对任务拥有当前source授权，不能把其它资料任务认领到本资料。单资料模式不携带监测截止点。

来源中的空间引用是业务修订，不能直接用作C06授权版本。入口复用文件接入的readCurrentSpatialScopeRef，按空间实体解析当前授权引用，再按所选来源及其空间范围签发实际操作上下文；空间缺席或不在当前有效范围即拒绝。业务修订不变更权限版本。

### D-04 Web复用确认与当前事实

新SourceProcessingActions在资料详情和目录已选择来源的接入任务前呈现，独立读处理视图，不以旧关系卡片500阻止解析。读取当前入口能力以隐藏无write/freeze的写按钮。ConfirmButton冻结来源及策略/转换引用，取消零请求，成功刷新目录/详情/处理事实。解析成功显示结果并可重读资料段；清洗未配置明确“联系系统管理员配置清洗策略、模型和任务运行服务”，不得把开发细节或内部ID当操作步骤。任务已发起保留精确链接并提供确认“完成清洗准备”；未完成时显示原错误，不轮询大范围来源、不自动运行下一阶段。

### D-05 部署、读取和迁移

基础/完整API注入同一sourceProcessing，已有documentConverter复用。基础宿主另以 `engineeringDataRead: Pick<EngineeringDataPortV1,"read">` 装配原registry.read；原工程数据query路由支持该可选读口或完整engineeringData激活，调用同一read逻辑，不因读取资料段开放apply/freeze写端点。清洗store缺席时workspace仍读取conversion/segments/monitoring，只有清洗/准备部分按装配读取，不用空C15 store伪造清洗成功；缺席由处理视图明确说明。仅新增000062扩展`structured_document_conversions_input_ck`为追加text-plain，down在存在text-plain记录时自然拒绝，不删除记录。更新发布示例及相关测试finalMigrationVersion；正式迁移使用原migrator角色，保留数据及旧清单。

### D-06 所有权与验收

主Agent负责契约、服务、HTTP、部署、公开语义及最终安全核对；辅助implementer可负责纯文本parser/迁移或Web的互不重叠范围。固定实现提交后更新同一本轮实例，沿可见Chrome在原D01确认解析，读真实资料段/原件及清洗缺项后暂停；不先后台解析。工程测试隔离PG/浏览器与本轮数据，不用模型替身冒充真实功能。完成真实重验后verify、sync/archive和最终记录提交。

## Risks / Trade-offs

同步转换沿原120秒预算，无新队列；纯文本只保留原文行，不声称Markdown表格识别。当前实例能证明解析及清洗缺项呈现，实际清洗终态仍取决于另行准备的模型/策略/Worker。既有策略V2需显式包含text-plain规则才允许该类型清洗，不自动继承其它类型。

## Migration Plan

000062只扩展类型约束；同版API/Web部署及清单固定迁移版本，旧实例新配置文件，不覆盖历史清单/证据。无依赖安装、无数据重建。

## Open Questions

无阻塞决策。
