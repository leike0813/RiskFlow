# 公共上传与工程编制 HTTP 契约补充

状态：2026-11-13 用户已批准方案 A。属于当前 change 的 D-09/D-15、IP-01/IP-05/IP-08/IP-11/IP-12，以及任务11.1/11.3/12；不替代已经批准的资料读取补案 A。

施工图 §7 要求公开 Schema 和归属等决定先闭合。本补案把已批准的公共上传、自动技术解析和工程编制入口落实为明确协议。方案 A 复用现有实体、资料批次/作业表、C03/C04/C06/C07/C08/C19/C30 和解析器，不新增依赖、迁移、审批或预算。

## 1. 公共上传：系统归属的批次入口

路径使用 D-15 已列 `/api/v1/material-library/source-imports`，GET 读取、POST 命令。Cookie 决定当前主体，服务端固定 `ownerScope={kind:"system"}`；请求不接受 projectId、工程修订、空间、actorId、授权上下文或客户端工件正文引用。

唯一 DTO 放在现有 `contracts/engineering-workspace/document-workspace.ts`，共享文件名、媒体类型、大小、状态与命令身份的原 Schema。工程 SourceImport 的原协议保持；公共批次不产生 sourceVersion、ingestionRef 或虚构工程对象。

POST `MaterialImportCommandV1` 使用现有 `schemaVersion/commandId/idempotencyKey/issuedAt`，payload 为严格联合：

- `create-batch {batchId,files}`。1～50项，每项为现有 `{itemId,fileName,mediaType,byteLength}` 加 `category:"standard"|"reference"`（默认 reference）及可选 `MaterialMetadataInputV1`。名称缺省取原文件名、documentType 缺省 other；文件大小、类型、批次总量和上传并发沿现有 SOURCE_IMPORT_LIMITS，不再声明第二组数值。分类随创建确定；后续资料信息修订沿现有资料命令，不新增分类转换动作。
- `stage-file {batchId,itemId,contentBase64}`。沿既有编码、真实字节数、文件类型验证；成功登记一个未发布公共资料草稿及真实原件，自动安排技术解析。无需先提供业务来源信息或模型配置。返回已登记的批次状态，不把排队回执说成解析完成。
- `retry-items {batchId,expectedRevision,itemIds}`。只重试该批次失败项；已登记原件、成功解析和同键事实保持，不因重试新建资料版次。
- `parse-original {originalRef}`。对当前有维护资格的精确公共原件显式发起重解析。解析器及策略从当前部署解析并在作业中冻结；请求不自行选择模型、解析器或预算。返回实际登记的精确 parseResultRef 及其真实状态。

公共上传得到的是未发布草稿，正式公共发布仍由用户沿既有 C07/C16 确认。这里不再设置第二个上传提交/审批步骤。工程的 create/stage/commit 草稿协议不受此决定影响。

GET `MaterialImportQueryV1` 使用 `kind=list`（cursor、limit默认50最大50）或 `kind=batch`（batchId）。结果为 `{kind:"batches",items,nextCursor?}`、`{kind:"batch",batch}`；POST 复用上述批次结果，parse-original 返回 `{kind:"parse",parseResult}`，其中 parseResult 使用唯一 MaterialParseResultV1。

`MaterialImportBatchV1` 复用 batchId/revision/createdAt/updatedAt；items 复用原文件与状态字段，携 category、信息输入、uploaded、error，以及实际成立后才出现的 materialId/originalRef/parseResultRef。公共 item 不包含工程来源、空间或整理任务字段。解析历史/正文读取复用已批准的原件 GET，不增加并行状态真相。

批次只对创建者的当前公共维护资格开放；资料草稿本身继续按既有 MaterialReader 规则读取。已撤权账号不能借旧批次或旧回执继续上传、解析或读草稿。原件授权及公共指定范围不因批次所有权扩大。

## 2. 批次持久化与失败语义

复用 source_import_batches/source_import_jobs 的现有 namespace、owner、state/payload 和作业租约，不创建工程行。这两表的 project_id 是存储命名空间且没有工程外键；系统归属由服务端选用现有系统命名空间，不能接受客户端填入该值。

在现有 SourceImportService 与 Worker 中提取可共用的批次/作业流程，系统分支调用 MaterialCatalog 和 MaterialDocumentConversionAdapter；工程分支继续原登记、草稿解析与正式来源绑定。共用解析、规范化和 V1/V2 正文算法，不复制第二套转换器。现有 source-import-processing 事件仍仅负责唤醒耐久作业；作业归属与输入以服务端登记行为准。

批次、原件、解析请求和最终结果分别沿既有事务阶段登记；C04 可以留下尚未接纳的预写工件。原件/批次完成/审计/Outbox 任一步失败都不能登记对应成功状态或返回该阶段成功回执。同键同载荷读回原事实；异载荷冲突；重启/租约重领不能重复上传或解析。失败解析保留旧成功成果，普通重解析不自动登记解析纠错或改动工程采用。

## 3. 工程编制命令

使用 D-15 已列 `POST /api/v1/projects/:projectId/rule-compilation`。请求直接复用唯一 RuleCompilationCommandV1，六个 action 的字段保持原定义，不接收额外工程/主体/授权字段。当前主体来自 Cookie，工程来自路径；服务端按原 action 所需资格、实际 manifest 空间和来源逐项授权。

- create-session、submit-feedback、request-source-revision：服务端保存实际 manifest/反馈 C04 工件，再调用原 store.mutate；不接受客户端代写 artifactRef。
- compile-revision：服务端按 sessionId/expectedRevision 调用原 readPreparation，冻结实际 session/manifest/baseDraft/feedback/previousTask。使用命令稳定身份经同一个 WorkflowPort 启动 project-rule-compilation；真实 C30 run 是 C08 parent，不把 sessionId 伪装成运行，也不向 store.mutate 塞一个空编制动作。
- confirm-and-publish：调用原 confirmAndPublish，固定用户选中的精确草稿/条款/评分候选和范围；继续原 C07/C19/C16 原子发布，不新增审批。
- record-manual-check：复用已经接通的真实核查 writer 与证据验证。

唯一 RuleCompilationCommandResultV1 为严格联合：`{kind:"commit",receipt:AtomicCommitReceiptV1}` 或 `{kind:"workflow",result:WorkflowResultV1}`。成功提交引用会话/发布/核查真实事实；workflow 分支保留原运行的成功、等待及失败结果，不把任务排队投影为草稿完成。任务、验证和草稿正文沿读取入口取得。

独立编制策略未配置时，编制 action 明确未就绪，基础资料维护、会话/已发布规则读取和既有人工核查继续可用。不得注册空任务或以合成草稿回退。

## 4. 工程编制读取

使用 `GET /api/v1/projects/:projectId/rule-compilation`。唯一 RuleCompilationQueryV1 放在 contracts/project-rules，GET 以单个 JSON query 参数传递该严格联合，OpenAPI 声明同一 Schema；Cookie 和路径仍固定主体与工程。单页默认50、最大50。

查询分支如下，cursor 为绑定完整选择条件的 opaque cursor：

| kind | 字段与结果 |
| --- | --- |
| list | cursor?/limit?；返回当前获权会话页，按 sessionId 排序 |
| read-session | sessionId；返回唯一 RuleCompilationSessionV1，以及已登记时才出现的最新 RuleCompilationRevisionV1 和实际 workflowRunRef/agentTaskRef；失败尝试与有效 currentDraft 分别呈现 |
| read-draft | sessionId、draftRef、section、cursor?/limit?；section 为 header/members/clauses/sources/issues/scopes/configuration/findings/changes，逐页返回对应既有 Schema；header 只含文档身份及各数组计数，不批量返回正文 |
| read-source | sessionId、draftRef、sourceId、cursor?/limit?、tableId?/rowOffset?；从该精确修订 manifest/正文中定位来源，以当前读者资格读精确原件/解析；文件返回现有 SourceDocumentBlockV1 页，user-supplement 返回原有确认文本 |
| read-diff | sessionId、draftRef、cursor?/limit?；对比该修订的精确 baseRevision 或冻结 publicationBase，均缺席才以空基线比较，不读取 current/latest |
| read-coverage | sessionId、draftRef、sourceId?/scopeId?、cursor?/limit?；返回既有 RuleCoverageV1 页，保留 unsupported/needs-input/not-applicable 等真实状态 |
| read-impact | releaseRef?/scopeId?/pendingOnly?（默认 true）、cursor?/limit?；复用实际 readImpacts 和 ProjectRuleSourceImpactV1，保留三级严重性、未解决与历史解决引用 |

RuleCompilationResultV1 各分支复用会话、修订、规则成员、条款、来源、问题、范围、发布引用、校验和覆盖的唯一 Schema。正文页固定 draftRef、section 和过滤，不跨修订续页。read-diff 的条目为按 kind 区分的成员/条款/来源/覆盖/范围变更，键分别使用原对象稳定标识；每条携带 change=added/removed/changed、对应唯一 Schema 的 before?/after? 及原已记录理由（存在时），不使用任意 JSON Patch 或自由 object。

列表与单项都按真实 manifest 范围检查当前资格，过滤在分页之前。来源正文另复验当前资料资格；有工程维护权不等于可读全部公共指定来源。无权/不存在统一隐藏，不返回授权上下文、模型内部思考或整个数据库投影。

## 5. 文件与验收

沿 IP-01/IP-05/IP-08/IP-11/IP-12 已列文件实施：contracts/engineering-workspace/document-workspace、contracts/project-rules，core/materials 与 core/project-rules 的原 ports/service/index，adapters 的原 source-import-service/materials store-reader/document-converter/project-rule-store，现有 API app/http/operations/index、deployment start/runtime/events/composition，以及既定 Web materials/projectRules 客户端、资料与规则页面。

批次/作业的公共与工程共用部分在既有 source-import-service 内闭合；不因为系统归属新建第二套队列。直接类型与导出调用方可同步，但新文件、依赖、表、迁移或公开字段超出本补案时仍须报告。

扩展既有 HTTP、SourceImport、materials PG、project-rules PG/Worker、deployment material-domain/entrypoints 与 Web 测试。验证空工程公共批量上传、真实原生解析、失败/重启/撤权/审计回滚与幂等；编制真实 run/task、精确草稿分页、错修订/来源拒绝、陈旧反馈、实际差异、覆盖/影响分页、确认取消及原子发布。真实模型/MinerU和浏览器操作继续按 D-19 分步取证；组件/合成数据不算实机完成。

本补案不改变10.4处置/校准/报告的公开契约；其缺口需要另外给出具体事实与决定，不由 HTTP 补案隐含授权。
