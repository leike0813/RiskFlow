## Context

基线HEAD为7dadf884aba5acbf63352bc75b745864f6b6eb27，上一轮已归档修复的65文件工作树覆盖保存在/tmp/riskflow-source-ingestion-baseline-TRJWxS。当前资料解析依赖已登记SourceVersion，source-import先登记再解析；monitoring-workspace只接受单表列号映射；C08已提供统一任务、工件、预算及确定性候选收口。

## Goals / Non-Goals

Goals：完整实施已批准方案，覆盖CW-UI-0026～0029及SI/DW/DC/MW/MI/UI场景；维护历史和权限；真实模型和真实UI分开取证。

Non-Goals：新依赖、通用ETL/脚本、公式求值、无依据更正、阈值/评估规则改动、全工程资料搜索、C38。既有data-cleaning结果不可由导入任务代替。

## Decisions

### D-01 契约与模块所有权

新增contracts/engineering-workspace/source-ingestion.ts，公共元数据提取到source-metadata.ts并从旧路径重导出；固定分类及语义常量由contracts/vocabulary唯一导出。core/engineering-data/source-ingestion拥有类型化整理执行、任务定义及预算；adapters同名模块拥有来源解析、C04工件、C03事务及workspace持久化；worker同名模块拥有模型render/interpret。通过现有工程工作区exports公开，不跨应用导入源码。

source-ingestion任务类型及完成结果在ports唯一枚举扩展，使用incrementRef=content-artifact。来源定位和基准结果与公共资料元数据同在source-metadata.ts唯一导出，避免监测与整理契约循环引用；旧路径重导出。新增部署source-ingestion策略类型、resolver、示例和独立sourceIngestionBindings；无配置允许资料解析/阅读，分析显示configuration-missing，不伪造Agent任务。配置后经真实统一Runner执行；不增加自研模型循环。已有全任务注册组合和测试同步纳入第七类。

### D-02 草稿解析正文与正式绑定

core/document-conversion导出DraftParsedDocumentBodyV1（schemaVersion、inputKind、blocks、可选pageExtents、inputBytes及mediaType），其内容没有正式资料版本。adapters提供parseDraftDocument(input)和bindParsedDocumentBody(body, source)；草稿入口固定真实import batch/item及原件引用、工程和解析配置，不以占位SourceVersion调用旧解析器。原生与MinerU解析内部共用正文构造；旧正式parser出口继续返回ParsedDocumentV1。

StructuredDocumentConversionAdapter新增可信调用的已解析正文绑定入口，复用原权限、JSON-LD、段登记、事务、诊断；校验草稿原件/配置一致。登记后不再次向MinerU或原生parser提交原件，不复制旧正式JSON-LD冒充新身份。

source-import保持旧状态字段兼容，增加独立parseStatus、parsedBodyRef及可选ingestionRef；metadata.name在create-batch默认为fileName。stage-file成功后耐久排队draft-parse工作，编辑业务信息不取消技术解析。旧job payload缺mode按register处理，新mode=draft-parse不登记资料。批次全部已上传项解析均进入终态后，以batch及解析修订形成唯一自动分析身份；失败项保留。正式commit-batch复用成功正文，历史旧任务按原语义继续。

### D-03 类型化来源和方案

SourceIngestionInputV1接受精确来源联合：draft-item（batchId/itemId/解析结果引用）或registered-source（sourceVersionRef/成功conversionRef）；另有用户显式relatedSources，最多50份，总输入沿现有批次上限。模型使用任务内短source选项，宿主还原引用。来源定位联合为cell（tableId/row/column）、text（blockId/start/end）与table-range；任何候选引用必须属于冻结输入和真实位置。

SourceIngestionPlanV1固定每份资料的分类建议、表格方案、issues及corrections。表格方案含source、tableId、headerRows、dataRows、layout=long|wide、源列语义（含ignore）、可选wideValueColumns（测点编号及原列）、日期/时间组合及单位来源、可选基准规则。基准为显式单值或确定行集合mean，包含方向；不得自动选中间观测或生成专业规则。

列语义统一为sample-key/point-id/observed-at/date/time/value/unit/available-at/recorded-at/quality/instrument/operator/note/ignore。缺sample-key时可用真实source+table+row+value-column构成确定性来源键，不伪造外部id；重复键、缺关键语义、非法时间、未知单位、冲突列明确报错。多行/合并表头仅解释真实合并范围；不跨空白区域任意补值。

整理执行器只支持上述有限操作，逐输出字段保存原始值和真实位置；原文数字只截取经位置核验的字面值。日期解析必须核验日历有效性及明确时区，不允许Date自动纠正非法日期。转换先应用已确认来源值，再执行显式单位换算和基准差；缺失/不可解析项返回issues，不补零。结果分页50行、512KiB；最多50序列及100000样本，不重存完整源表。

### D-04 更正与人工决定

correction候选含稳定id、目标位置、原值、替代来源位置、简短原因。替代值由服务端从来源读取，不接受模型无来源数值。review用accept/reject逐项决定；未决定不生效，关键疑点未闭合阻止相关项导入。决定保存操作者、时间、精确方案修订、来源及审计。新派生结果保持原始文本、原始可解析值、有效值和更正引用；原件/原解析不变。人工修改只能保存类型化字段、范围和选择，不接受通用JSON Patch。

### D-05 workspace持久化及HTTP

新增000065迁移创建business.source_ingestion_workspaces，按id/project/owner保存revision、status、inputArtifactRef、agentTaskRef、planArtifactRef、reviewArtifactRef、preparedArtifactRef、当前配置/错误及时间；内容都通过C04引用，不将正文或完整表复制进数据库。每次方案/决定/结果为新不可变工件，旧版本由父引用和审计保留。down在存在工作数据时拒绝，禁止删除新业务事实。

项目下source-ingestion使用POST commands/queries，HTTP只注入path工程和Cookie会话。command kinds为analyze（来源及关联）、save-review（workspaceId/expectedRevision/类型化plan及决定/必要元数据）、confirm（同预期修订，正式登记并固定结果）；query kinds为workspace、list、preview、source-slice及source-original。原件页每次256KiB、整件10MiB上限，以workspace/sourceKey解析受权原件；不接受任意工件路径。只返回有界数据及精确引用，不接受客户端整表回传。分析本身保存候选不产生业务资料/监测事实。

确认后先通过旧source-import/registerFromArtifact完成必要资料登记与正文绑定，后固定prepared-result；注销、崩溃和同键重投从已成立步骤续办。监测preview-prepared与commit-prepared-import引用该精确workspace修订及测点设置，前者复用同一确定性准备逻辑展示基准差及单位换算，后者沿既有逐序列工作队列处理；二者不再调用Agent，不新建工作流引擎。预览/提交均复验所有来源（包括基准、更正），并校验方案未过期。

### D-06 Agent工具与模型

定义工具read-source-ingestion-catalog和read-source-ingestion-slice：仅分页读取冻结资料的目录、表格或正文，单页最多50位置且512KiB；宿主管理累计已读位置，错误不作为已读。工具输出C04观察引用，完整读取后才进入模型上下文。模型输出读工具行动或submit-ingestion-plan，strict Schema拒绝未知操作。候选通过结构、来源、位置、分类和数量校验后持久化为content-artifact结果；只有用户后续确认才能成为正式导入。

CW-UI-0030修复：宿主先用同一C08工具行动读取各冻结来源目录和表格/正文首个切片，再调用模型作语义判断；这些机械读取计入工具预算、租约和审计，重启从已完成行动重建，不重置额度。表格单元格只在模型上下文中编码为[row,column,text,rowSpan?,columnSpan?]，保留原文本、位置和合并范围；原始工具工件及UI契约不变。已登记资料的表格cell不再次作为正文块送入上下文。重复定位Schema通过共享定义引用，字段/校验契约不变。保留当前网络部署、估算策略和全部硬预算；真实网关序列化检查纳入隔离组合回归，不再由fake gateway绕开该边界。

新任务使用资料整理策略、任务定义及预算的v3版本，提示模板沿v2。面向本地LLM交付，累计上下文上限为1048576 tokens、累计输出131072 tokens、累计输入8MiB、累计输出工件2MiB；模型16次、工具256次、对象65536、候选3、修正2、瞬态重试1、并发1、墙钟1800000ms。该额度是任务累计兜底，不预分配显存，也不扩大单次部署窗口。策略新增可选maxOutputTokensPerInvocation，示例为16384；旧策略缺省4096，任务仍沿冻结版本恢复。

单次输入、输出和上下文保持受C05实际部署上限约束；累计token用于审计与宽松兜底，GPU占用由部署并发/排队、任务时限、调用次数和取消控制。当前功能验收仍使用MiniMax-M3.1-Flash，升级其部署配置版本以容纳单次输出16384及512KiB请求，不更换模型；本地窗口、显存和吞吐另按目标设备实测。旧任务、预算与目录保留，不重置终态或运行中扩容。

### D-07 监测来源版本

保留V1/V2读写含义；新增V3派生来源，包含每个观测的原始字面值/时间/单位、来源位置、已确认更正和有效输入。规范值由既有监测计算确定；展示原始、更正后及规范值。旧批次/快照不修改，V3 cutoff使用有效观测时间和真实availableAt，不能提前使用后到资料。基准可引用独立资料的多行均值，所有输入必须有证据。

### D-08 界面与固定分类

复用Ant Design和现有列表/阅读器，不新增依赖。DocumentWorkspace显示草稿原件/正文和解析/理解状态，资料信息仅一层Select：engineering-context=工程与空间条件、geotechnical-environment=地质与环境调查、equipment-components=设备与构件、construction-handover=施工组织与交接、monitoring-layout=监测布置与测点、monitoring-baseline=初始观测、monitoring-observations=监测原始记录、inspection=检查与巡检、personnel-operations=人员与作业、resources-logistics=资源与物流、technical-reference=技术标准与管理文件、other=其他。旧类型只读保留，修订新选择采用固定代码。category内部缺省engineering-document，界面不展示。

MonitoringImport改为资料选择/智能整理、原件与结果对照、源列校正/疑点、测点设置和最终确认；不常驻11个目标字段表单。方案修改显式保存（不逐字段确认），更正逐项决定，最终统一确认业务写入。原始计量单位与资料提供单位明确区分。return参数通过统一URL构造保留，登录恢复复用原safe return机制。200%上下排版，局部表格滚动，键盘操作具备名称与当前项状态。

### D-09 权限、事务与失败

所有workspace入口使用当前engineering-data.write/source-catalog权限；草稿严格创建者和工程隔离，正式资料检查当前资料授权。Agent task.start由服务端签发同发起者/工程/实际来源范围的专用授权，不扩大原权限。写入以TransactionUnit原子保存记录、命令收据、事实审计及必要Outbox；工件先耐久，旧引用不覆盖。错误沿既有CONTRACT_INVALID/STALE_VERSION/授权同形/Agent预算和技术错误，不把失败解释成空资料。没有模型配置不影响原件及确定性解析，界面如实说明；关键失败不隐式基线回退。

工件写入与业务方案登记使用独立命令身份；候选校验工件使用共享C08的agent-validation用途。编辑资料信息时暂停自动刷新，查询暂态不清除文件选择。提交前重新读取批次，只有所选草稿仍存在且业务元数据与用户核对的基线一致时，才采用技术解析推进后的批次修订提交；他人已修改业务元数据时拒绝覆盖。后续登记命令使用信息保存回执的实际修订。

资料整理确认摘要列出文件名，关闭成功回执后再进入测点设置。监测所属区段在导入页从本次资料关联区段中显式选择，读取当前业务修订；区段查询失败时提供重试，变更区段使旧预览失效。监测工件读取沿当前操作实际取得的能力校验，不额外向授权上下文补加权限。

CW-UI-0033：任务启动/绑定的固定C03命令先取得收据锁，再创建C08任务与保存引用，API即时启动和Worker恢复共用此接缝。若C08已创建而绑定未提交，当前来源授权通过后复用同身份、同输入和策略的原任务，不重新构造带新时间的启动信封。错误仍如实返回，前端保留workspace URL并支持重读；已建立工作不能因启动响应失败而被丢弃。导入页使用既有有界list查询提供整理任务恢复入口；刷新后从workspace冻结来源展示文件名和关联资料，当前工作区与新选择分别呈现。基础宿主也装配已有C08受权任务读取端口，助手停靠区不依赖完整识别图。

### D-10 文件边界与验证

主Agent拥有contracts、source-ingestion适配器、source-import、HTTP/部署、迁移、文档及最终验收。辅助解析实现只拥有core/adapters/document-conversion及其测试；辅助整理实现只拥有core/source-ingestion执行器和测试；辅助UI只拥有DocumentWorkspace/MonitoringImport/新整理视图及相关Web测试。新辅助任务启动前固定接口，不允许相互修改共享文件；必要出口由主Agent串行处理。

最小验证覆盖Schema、解析正文复用、确定性布局/更正/基准、真实PG事务/权限/幂等及Worker恢复、共享Agent接线、HTTP、Web和真实浏览器。构建、改动代码lint/格式、deps与change严格校验通过后，安排一次权限/事务限定审查；verification由验收阶段生成，自动测试不代签用户核验。

## Risks / Trade-offs

处理任意损坏文件不是承诺；源结构或关键依据不足须明确报疑。宽表可展开大量样本，执行前核算并限制，不把全文塞入模型。更正可能改变业务判断，必须保留原值且逐项确认。现有未提交修复保持，不用HEAD冒充包含这些修改的产品版本。

## Migration Plan

迁移只增加新状态/引用和workspace表，不重写旧资料或样本。部署前备份原实例并记录计数/版本，配置新任务及MiniMax凭据引用；已存在11份资料不自动调用模型。原两份监测资料由用户经可见智能整理入口发起，复用原解析；每业务子步骤暂停核验。C38和后续识别评估继续保持原边界。

## Open Questions

无影响实施的未决产品决定。真实服务凭据按现有受权配置检查，缺失时明确报告实际验证限制，不使用模拟数据冒充真实Agent验收。
