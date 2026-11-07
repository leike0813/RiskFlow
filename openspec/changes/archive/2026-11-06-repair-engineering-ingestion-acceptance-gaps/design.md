## Context

基线7dadf88，继承验收记录未提交改动。已用原D03及T01 XLSX复现原件400：cellsFromParsed的tableId随cells展开进入公开strict Schema；去掉这一内部字段后原件分别可投影13及1块。C14已有序列/批次/快照，但缺文件映射与用户创建序列/策略的入口。基础宿主按projectBindings装配，缺推理配置也缺部分独立读面。

## Goals / Non-Goals

Goals：按用户批准的完整计划修复全部未闭合项，并走通数值型监测文件、基准累计量、批次和快照。Non-Goals：清洗/模型配置、实时设备、MCP、评分/阈值改造、C38；不改写旧资料和冻结结果，不新增依赖。

## Decisions

### D-01 UI修复和状态边界

原件投影显式生成公开cell字段，保持严格Schema；DOCX/XLSX结构页始终提供原件下载。资料/任务条目主体是可键盘操作的阅读动作，aria-current及边框/背景表示当前阅读；复选框单独处理，不因阅读追加selection。早期引导复用页面间距。里程接受数字米及K公里+米格式，统一发送数值米。工程保存通过既有上下文reload与定向目录失效同步名称；导航用统一projectPath合并工程/修订，不携带无关详情选择。

模块能力先按真实OpenAPI装配判断；缺路由不可用，401通知会话所有者，无权/对象不存在继续同形；成功空结果才显示零。基础宿主增加已有确定性读面，投影读取与报告/推理配置解耦，沿当前权限读取真实事实。缺席来源明确不可用，不伪造成功。清洗缺项显示业务说明，内部能力码放辅助信息。

### D-02 唯一监测工作区公共契约

新增contracts/engineering-workspace/monitoring-workspace.ts及barrel，纯值定义映射、基准、计算设置、导入请求/结果，core监测从该处引用共享纯值。新增同源POST /api/v1/projects/:projectId/monitoring-workspace/queries与/commands，strict envelope只接受queryId/requestedAt/payload或schemaVersion/commandId/idempotencyKey/issuedAt/payload。服务端注入projectId/sessionToken、当前actor和授权，不接受客户端计算结果、审计或任意路径。

query kinds为preview、jobs、job、policies、samples；command kinds为commit-import、retry-import、revise-series、register-policy、freeze-snapshot。samples按精确批次及sampledAt/sampleVersionId游标有界返回50条原始值、规范值、来源时间、质量和证据，不跨批次读取。preview读取已解析sourceVersionRef/tableId及用户column映射，返回前50行、分组计数与逐行错误；不保存业务事实。commit固定相同映射、转换工件和精确版本，重新校验后耐久登记任务。单次最多50序列、100000样本，沿原10MiB文件/16KiB样本上限；结果读取50项及512KiB，超限明确拒绝。任务按序列串行，不新增识别/评估状态机。

### D-03 监测文件映射与来源

导入请求固定sourceVersionRef、tableId、headerRow及列号：样本键、分组测点、观测时间、数值、单位为必需；sourceRecordedAt、availableAt、instrument、operator、reportedQuality、note按源列选择。availableAt对新导入必须明确，缺列时用户显式选择交付时间；不把系统入库时间冒充来源时间。每组由用户确定seriesId/expectedVersion、工程修订、空间、指标、parameterCode、canonicalUnit、unitConversions及可选基准。旧序列可选，新的稳定身份由确认请求固定。

表格数值从服务端已登记JSON-LD/C04读取，原件来源、段集合与行列由服务端解析；UI预览值不能作为提交事实。每个样本保留原表格行列证据，同点按采样时间排序，重复时间/键、非法单位/日期/非有限数拒绝整个对应序列；不得静默删行。文本/布尔业务事件不转成监测数值。基准引用独立已登记表格cell，服务端读取真实值，冻结精确版本、单位和证据；输入和基准全部来源均当前受权。

### D-04 基准及时间的领域扩展

现有序列增加可选measurementTransform：kind=baseline-difference，baselineValue、baselineUnit、direction=baseline-minus-reading|reading-minus-baseline、evidenceReferences。单位换算先应用到原值和基准，再按方向求差；无该字段保持既有原值单位换算。原始value/unit保持，canonicalValue表达该修订定义的规范量；参数码明确区分原始量与累计量。领域唯一枚举保留六项并增加管线沉降、建构筑物沉降。

新增V2样本封套，样本sourceMetadata含明确availableAt和可选sourceRecordedAt、reportedQuality、instrument、operator、note；V1保持可读。新样本版本持久保留该信息。快照选择对新样本同时要求sampledAt<=cutoff、availableAt<=cutoff、系统recordedAt<=冻结记录时间；旧无metadata样本按原语义读取。质量标签不是清洗决定，不删改原值。快照证据/授权包括基准来源；来源撤权拒绝派生结果。新注册或冻结不改旧行/快照。

### D-05 耐久导入和权限

新增正式000064迁移：series_revisions的measurement_transform、sample_versions的source_metadata可空列和monitoring_import_jobs（工程、actor、固定payload、逐序列结果、状态及租约/时间）。C03登记任务/审计/Outbox，基础资料Worker串行执行监测工作项，复用既有生命周期、当前后台业务授权和租约；注销不取消，停用/撤权下一动作生效。每组复用C14原事务及幂等键，已完成组不重做，失败组显式retry。工件通过C04耐久写入，样本封套和证据严格验证；不在数据库存第二份全表或原件。

### D-06 序列、策略、批次和快照界面

工程导航拆为资料和监测，保留旧路由。监测复用已有目录/详情；导入选择已解析CSV/XLSX或通过同一资料导入流程导入新文件，保存原返回目标。步骤为表格与映射→测点/基准→校验预览→一次确认→逐项结果。复用Ant Design表格、抽屉和确认器，不堆叠常驻表单。策略界面编辑既有AvailabilityPolicy的技术字段，不提供伪装为批准值的专业默认配置；算法版本由系统固定。用户显式选择策略和截止点才冻结快照；缺策略只阻止冻结，批次仍可读。

### D-07 迁移、所有权与验证

主Agent拥有contracts/core/迁移/监测服务、HTTP/部署集成、OpenSpec和最终验收；辅助A只改原件投影、资料条目与相关测试；辅助B只改早期工程UI/导航和相关测试；后续监测UI辅助仅按已闭合契约实现。任何共享exports、main.tsx及组合根由主Agent串行整合。保留用户未提交验收记录。执行期不安装依赖、不启动开发服务器、不自行提交Git。

## Risks / Trade-offs

原件预览不保证Word分页。稀疏表、宽表与预览必须有界。多序列导入允许逐项成功，只有每个批次原子，结果须明确显示；原件/映射固定可恢复。缺清洗时快照仅表示确定性可计算性，不能冒充正式业务可用。旧数据不补造来源时间。

## Migration Plan

先隔离测试迁移及旧V1重放；兼容构建后备份原实例，按正式发布升级000064并核对9份资料及旧结果。真实UI先复验原件/导航，再停在监测入口，用户逐步核验。verification只在实现与集成证据完成后创建。

## Open Questions

无影响施工的未决事项。实际业务策略数值仍由用户通过界面输入/确认，不硬编码案例参数。
