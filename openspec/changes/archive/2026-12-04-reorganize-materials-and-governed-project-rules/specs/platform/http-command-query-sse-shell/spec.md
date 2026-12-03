## ADDED Requirements

### Requirement: API-R01 公共资料和工程规则具有类型化入口

系统 MUST 从当前会话取得主体，提供公共资料、工程采用、规则编制及标准监测交付的有界命令查询与OpenAPI。公共读取不要求工程；工程命令仍绑定工程，不接收客户端授权决定、自由路径或通用补丁。

#### Scenario: API-S01 目录与采用分开

- **WHEN** 用户查询公共目录后对工程采用规范
- **THEN** 目录按公共资格分页，采用另检工程权限；无权不披露正文，正式客户端可调用全部入口

### Requirement: API-R02 工程运行事实查询与人工修订具有类型化入口

工程运行事实 MUST 提供有界查询与修订入口，当前用户、工程、时间和授权由服务端注入，请求主体只含领域载荷。查询 MUST 只接受精确复核任务或精确事实任务引用，候选、校验、manifest、等待、部分结果与完成结果只取该目标登记的真实引用；事实 MUST 按同一不可变 manifest 的 requirements 顺序分页，单页最多50项，未报告的要求仍以 missing 行呈现；来源 MUST 沿该要求冻结来源的目录读取并复验当前阅读者权限，正文或登记值按真实对象返回，失败返回结构化原因码。修订 MUST 使用既有命令身份字段，只替换同一原候选内请求明确列出的操作，其余保留原候选，manifest 引用与候选版本不变；合并后 MUST 沿同一校验器与同一真实来源重新校验，并在同一事务登记修订记录、审计与回执。查询与修订 MUST NOT 改变 C07 决定状态、RI/RA 接纳事务、冻结来源、任务预算或已有工件。

#### Scenario: API-S02 事实与来源按精确目标分页读取

- **WHEN** 用户读取某精确复核任务或事实任务的运行事实、其要求的冻结来源目录或单个来源
- **THEN** 按该目标登记的 manifest 顺序分页返回事实行与 `totalCount/nextOffset`，每行含原要求、候选操作、已接纳事实与 issue 及校验状态和代码，未报告要求以 missing 行呈现；来源按要求分页返回至多50项，单来源返回真实证据与正文或登记值，不可用时返回结构化原因码；跨工程、撤权或错候选/错manifest/错任务的请求被拒绝，读取不按任务发起者的授权放行

#### Scenario: API-S03 同候选批量修订只替换列出的操作

- **WHEN** 用户对同一复核任务的原候选提交多项事实替换
- **THEN** 服务端确认任务仍待决定、类型为 rule-facts 且原候选、校验与 manifest 精确匹配，只替换请求列出的操作并保留其余，重复要求项被拒绝；合并后沿同一校验器与真实来源重新校验，越界、错来源、登记观测改值与单位时空错误被拒绝并明确报告的缺项保留；成功后返回修订、修订后候选与校验的精确引用，回执失败不返回成功，同键重投返回原结果而异载荷冲突

#### Scenario: API-S04 修订读取不改变决定与接纳事务

- **WHEN** 用户读取某复核任务的决定状态，或某识别/评估运行消费已接纳事实集合
- **THEN** 决定状态仍由原 C07 分支给出，修订记录只是原候选的后继候选与登记记录，不构成决定也不构成接纳；RI/RA 仍按各自事务接纳事实，修订与读取都不改变冻结来源、任务预算或已有工件

### Requirement: API-R06 事实复核决定后可调用原恢复命令

事实复核续办 MUST 沿原 `agent-task.resume-task` 增加严格载荷 `{agentTaskRef,resumeReason:"user-confirmed",ruleFactReview:{expectedTaskVersion,reviewTaskRef}}`。当前主体、工程及授权仍由服务端固定，只有真实 C07 已决定及原 C08 精确等待匹配才在原事务排队，客户端不提交决定正文或恢复凭据；原 resumeEvidenceRef 与 ruleFactInput 分支保持。

#### Scenario: API-S15 续办只接收精确复核和任务版本

- **WHEN** 用户通过原恢复入口提交 ruleFactReview 分支
- **THEN** 服务端按真实决定与原等待返回同任务排队或已登记结果；未决定、无权、错引用及陈旧版本拒绝，原C07决定和父运行接纳状态不被该动作改写

### Requirement: API-R03 资料读取与工程资料命令具有类型化契约

工程采用读取 MUST 由路径固定工程并只使用唯一 `ProjectMaterialAdoptionQueryV1`；公共原件读取 MUST 由路径固定精确原件并只使用唯一 `MaterialDocumentQueryV1`，两者分页上限均为50项，游标绑定查询分支与固定对象。工程资料命令 MUST 复用唯一 `MaterialCatalogMutationCommandV1.action` 的 placement 与解析纠错动作，不复制字段，并只在同一 C03 事务返回精确已登记修订引用。相关 DTO MUST 只有唯一声明位置，core、adapter、HTTP 与 Web 不得复制近似 Schema。本 Requirement 的读取与命令与上传、编制入口分开登记，不因读取接线记为上传或编制任务完成。

#### Scenario: API-S05 工程采用按当前修订与精确历史读取

- **WHEN** 用户分页查询某工程的采用关系，或按 adoptionId 读取指定采用关系
- **THEN** 列表按 adoptionId 稳定排序、每页最多50项，只列各采用关系的当前修订并含 active/withdrawn 状态；单项读取带 revision 时精确返回该历史修订，缺席时返回当前修订；无权与不存在统一拒绝，撤回记录与历史继续可追溯，采用关系不含公共正文

#### Scenario: API-S06 公共原件按精确解析分页读取

- **WHEN** 用户读取某公共原件的 metadata、原始字节、解析历史或指定解析正文
- **THEN** metadata 返回精确原件、资料项、当前信息修订、可选当前成功解析与该原件公共发布；original 返回获权原始字节；parses 返回该精确原件的真实状态历史且不含内部诊断正文；content 必含 parseResultId 与 parseResultVersionId，按块分页每页最多50块并可按 sourceSegmentId、tableId、rowOffset 过滤，游标固定原件、精确解析与过滤参数；解析未成功或不属于该精确原件时拒绝，历史不追随当前解析

#### Scenario: API-S07 工程资料命令复用目录动作并回精确修订引用

- **WHEN** 维护者通过工程资料命令提交 placement 调整或解析纠错
- **THEN** 请求复用唯一目录动作分支而不复制字段；服务端固定工程 owner 后复验旧/新实际空间、expectedRevision、同原件不同成功解析及理由，在同一事务返回 material-placement 或 material-parse-correction 的精确已登记引用，原件重解析不冒充纠错

### Requirement: API-R04 公共批量上传具有闭合契约

公共批量上传 MUST 使用 `/api/v1/material-library/source-imports` 的 GET/POST，由 Cookie 固定当前主体并固定服务端 `ownerScope={kind:"system"}`；请求 MUST NOT 接受 projectId、工程修订、空间、actorId、授权上下文或客户端工件正文引用。唯一 DTO MUST 放在 `contracts/engineering-workspace/document-workspace.ts`，工程 SourceImport 原协议保持，公共批次 MUST NOT 产生 sourceVersion、ingestionRef 或虚构工程对象。批次 MUST 只对创建者的当前公共维护资格开放，资料草稿继续按既有 MaterialReader 规则读取；已撤权账号 MUST NOT 借旧批次或旧回执继续上传、解析或读草稿，原件授权及公共指定范围 MUST NOT 因批次所有权扩大。

#### Scenario: API-S08 公共批次登记草稿并自动解析

- **WHEN** 当前公共维护者创建含 1～50 个文件的公共批次，并为其中一项提交真实原件字节
- **THEN** POST 使用既有 `schemaVersion/commandId/idempotencyKey/issuedAt` 的 `MaterialImportCommandV1`，payload 为严格联合：`create-batch {batchId,files}` 为1～50项，每项为现有 `{itemId,fileName,mediaType,byteLength}` 加 `category:"standard"|"reference"`（默认 reference）及可选 `MaterialMetadataInputV1`，名称缺省取原文件名、documentType 缺省 other，文件大小、类型、批次总量和上传并发沿现有 SOURCE_IMPORT_LIMITS，分类随创建确定、后续沿原资料信息修订且不新增分类转换动作；`stage-file {batchId,itemId,contentBase64}` 沿既有编码、真实字节数和文件类型验证，成功登记未发布公共资料草稿及真实原件并自动安排技术解析，无需先提供业务来源信息或模型配置，返回已登记批次状态而不把排队回执说成解析完成
- **AND** 请求不接受工程、空间或主体自报字段，服务端固定系统归属并沿既有大小、类型和批次限制校验；返回已登记批次状态及实际 materialId/originalRef，排队回执不表示解析完成，公共批次不产生 sourceVersion、ingestionRef 或工程对象，正式公共发布仍由用户沿既有 C07/C16 确认，不增加第二个上传提交或审批步骤

#### Scenario: API-S09 批次查询、失败重试与显式重解析

- **WHEN** 用户分页读取公共批次，重试该批次失败项，或对当前有维护资格的精确公共原件显式发起重解析
- **THEN** GET 使用 `MaterialImportQueryV1` 的 `kind=list`（cursor、limit 默认50最大50）或 `kind=batch`（batchId），结果为 `{kind:"batches",items,nextCursor?}` 或 `{kind:"batch",batch}`；POST 复用上述批次结果，parse-original 返回 `{kind:"parse",parseResult}`，parseResult 使用唯一 `MaterialParseResultV1`；`MaterialImportBatchV1` 复用 batchId/revision/createdAt/updatedAt，items 复用原文件与状态字段并携 category、信息输入、uploaded、error 及实际成立后才出现的 materialId/originalRef/parseResultRef，公共 item 不包含工程来源、空间或整理任务字段，解析历史/正文复用已批准的原件 GET，不增加并行状态真相
- **AND** `retry-items {batchId,expectedRevision,itemIds}` 只重试该批次失败项，已登记原件、成功解析和同键事实保持，不因重试新建资料版次；`parse-original {originalRef}` 从当前部署解析并冻结解析器与策略，返回实际登记的精确 parseResultRef 及真实状态，客户端不能自选模型、解析器或预算

#### Scenario: API-S10 批次失败、重启与撤权不产生伪成功

- **WHEN** 批次登记、原件写入、解析完成、审计或 Outbox 任一步失败，作业重启或租约重领，或创建者公共维护资格被撤销
- **THEN** 批次、原件、解析请求和最终结果分别沿既有事务阶段登记，C04 可留下尚未接纳的预写工件；失败阶段不登记成功状态也不返回该阶段成功回执；同键同载荷读回原事实、异载荷冲突，重启或重领不重复上传或解析
- **AND** 失败解析保留旧成功成果，普通重解析不自动登记纠错或改动工程采用；撤权后不得借旧批次或旧回执继续上传、解析或读草稿，批次所有权不扩大原件授权或公共指定范围

### Requirement: API-R05 工程编制命令与查询具有闭合契约

工程编制 MUST 使用 `POST/GET /api/v1/projects/:projectId/rule-compilation`：POST 复用既有 `RuleCompilationCommandV1` 的原 action 与命令身份字段，并增加两个来源准备分支；GET 以单一 JSON query 传递唯一 `RuleCompilationQueryV1`。当前主体来自 Cookie，工程来自路径，服务端 MUST 按原 action 所需资格、实际 manifest 空间和来源逐项授权。唯一 `RuleCompilationCommandResultV1` MUST 为严格联合 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)`，两者直接复用 contracts/ports 唯一 Schema。列表与单项 MUST 在分页前按真实 manifest 范围检查当前资格，来源正文另复验资料资格；无权与不存在统一隐藏，MUST NOT 返回授权上下文、模型内部思考或整个数据库投影。

#### Scenario: API-S11 编制命令复用原动作并登记真实运行

- **WHEN** 用户提交编制会话、反馈、来源修订、编译、确认发布或人工核查命令，或以选择输入发起准备
- **THEN** create-session、submit-feedback、request-source-revision 先保存实际 manifest/反馈 C04 工件再调用原 store.mutate，不接受客户端代写 artifactRef；prepare-session 以命令 ID 为新会话 ID，prepare-source-revision 要求真实会话、预期修订与理由，两者均由服务端按选择完整形成清单后再走同一原事务；compile-revision 按 sessionId/expectedRevision 调用原 readPreparation，冻结实际 session/manifest/baseDraft/feedback/previousTask，并以命令稳定身份经同一个 WorkflowPort 启动 `project-rule-compilation`，真实 C30 run 作为 C08 parent；confirm-and-publish 调用原 confirmAndPublish 并固定用户选中的精确草稿/条款/评分候选和范围，继续原 C07/C19/C16 原子发布，不新增审批；record-manual-check 复用已接通的真实核查 writer 与证据验证
- **AND** 结果为 `commit(AtomicCommitReceiptV1)` 或 `workflow(StartWorkflowRunResultV1)` 严格联合，成功提交引用会话、发布或核查的真实事实，排队不投影为草稿完成；独立编制策略未配置时编制 action 明确未就绪，基础资料维护、会话/已发布规则读取和既有人工核查继续可用，不注册空任务或合成草稿

#### Scenario: API-S12 编制会话与草稿按精确修订分页

- **WHEN** 用户列出当前获权编制会话，读取精确会话，或按 sessionId/draftRef/section 分页读取草稿
- **THEN** `list` 返回当前获权会话页并按 sessionId 排序；`read-session` 返回唯一 `RuleCompilationSessionV1` 及已登记时才出现的最新 `RuleCompilationRevisionV1`、实际 workflowRunRef/agentTaskRef，失败尝试与有效 currentDraft 分别呈现；`read-draft` 的 section 只取 header/members/clauses/sources/issues/scopes/configuration/findings/changes，header 只含文档身份及各数组计数、不批量返回正文，各页固定 draftRef/section/过滤且不跨修订续页
- **AND** 单页默认50、最大50，cursor 绑定完整选择条件；无权与不存在统一隐藏

#### Scenario: API-S13 来源、差异、覆盖与影响沿精确版本读取

- **WHEN** 用户读取某精确编制修订的来源正文、与冻结基线的差异、条款覆盖或来源影响
- **THEN** `read-source` 从该精确修订 manifest/正文定位来源并以当前读者资格读精确原件/解析，文件返回既有 `SourceDocumentBlockV1` 页，user-supplement 返回原有确认文本；`read-diff` 只对比该修订的精确 baseRevision 或冻结 publicationBase，均缺席才以空基线比较且不读取 current/latest，每条按 kind 区分为成员/条款/来源/覆盖/范围变更，键使用原对象稳定标识并携 change=added/removed/changed、对应唯一 Schema 的 before?/after? 及原已记录理由，不使用任意 JSON Patch 或自由 object
- **AND** `read-coverage` 返回既有 `RuleCoverageV1` 页并保留 unsupported/needs-input/not-applicable 等真实状态；`read-impact` 复用实际 readImpacts 和 `ProjectRuleSourceImpactV1`，保留三级严重性、未解决与历史解决引用；各分支复用会话、修订、规则成员、条款、来源、问题、范围、发布引用、校验和覆盖的唯一 Schema，工程维护权不开放全部公共指定来源，分页前过滤，不返回授权上下文、模型内部思考或全库投影

#### Scenario: API-S14 准备请求不接受内部事实并保持幂等

- **WHEN** 用户提交新会话或来源修订的选择，或同一命令因响应丢失被重投
- **THEN** 唯一选择 Schema MUST 只含 `scopes:ProjectRuleScopeV1[]`、`selectedReferenceMaterialIds:string[]` 与可选 `userSupplements:{sourceId,content}[]`；服务端按实际工程、工序、资料、当前适用性/发布/部署事实形成冻结清单；请求中的目录修订、授权、工件引用或部署策略被拒绝；必需事实或采用规范不完整、来源失效、跨工程/撤权/错空间或目录变化返回稳定业务错误
- **AND** 同键重投返回首次会话与冻结清单，不重新采集覆盖；成功只在 commit 回执后成立，随后由原 compile-revision 启动真实 run
