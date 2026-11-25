# 资料读取与工程资料命令 HTTP 契约补充

状态：2026-11-13 用户已批准方案 A。适用当前 change 的 D-15、IP-01/IP-04/IP-05/IP-11/IP-12、任务11.1/11.3/12.1/12.4；批准不代表已实现。

现有规划已经批准以下业务及路径，但没有闭合 HTTP 查询载荷，工程导入命令也尚未包含已存在的 placement/纠错动作。本补案建议方案 A，复用现有实体、权限和事务，不新增依赖、表、迁移、能力或审批。其余已批准补案保持有效。

## 1. 工程采用读取

`GET /api/v1/projects/:projectId/material-adoptions` 由路径固定工程，Cookie 固定当前主体。唯一 `ProjectMaterialAdoptionQueryV1` 与结果联合声明于 `contracts/materials`：

- `kind=list`：可选 `cursor`，`limit` 默认50、最大50；按 adoptionId 稳定排序，仅列各采用关系的当前修订，含 active/withdrawn 状态。
- `kind=adoption`：必含 `adoptionId`，可选正整数 `revision`；有 revision 时精确读取历史，缺席时读取该关系当前修订。
- 结果为 `{kind:"adoptions",items:ProjectMaterialAdoptionV1[],nextCursor?}` 或 `{kind:"adoption",adoption:ProjectMaterialAdoptionV1}`。采用关系不含公共正文；来源正文另走当前资料权限。

读取沿 `knowledge-modeling.governance-read`，按采用关系实际空间做当前资格过滤。单项无权/不存在统一拒绝；列表排序和页大小有界，游标绑定工程与查询分支。撤回记录和历史继续可追溯，不要求重新拥有已撤销的原件读取资格才能查看本工程采用事实。原 POST 不变。

## 2. 公共原件与精确解析读取

使用既有 `GET /api/v1/material-library/materials/:id/originals/:versionId`。`:id` 对应登记的 materialId/原件 entityId，`:versionId` 对应精确原件版本；服务端核对系统归属，不允许通过该路径读取工程原件。

唯一查询/结果声明于现有 `contracts/engineering-workspace/document-workspace.ts`，该模块可引用 materials 与既有 `SourceDocumentBlockV1`，避免 materials 反向导入 engineering-workspace 形成循环。查询为严格联合：

- `kind=metadata`：无其它参数；返回精确原件、资料项、当前信息修订、可选当前成功解析与该原件公共发布。沿唯一实体 Schema，不返回授权上下文。
- `kind=original`：无其它参数；返回获权原始字节，复用原文件流响应、超时及安全文件名逻辑。
- `kind=parses`：可选 cursor，limit 默认50、最大50；返回该精确原件的解析历史页（`MaterialParseResultV1[]`），包括真实 queued/failed/succeeded 状态，不返回内部诊断正文。
- `kind=content`：必含 `parseResultId`、`parseResultVersionId`，可选 cursor、limit（默认50、最大50）、sourceSegmentId、tableId、非负 rowOffset。返回 `{kind:"content",originalRef,parseResultRef,blocks,totalBlocks,nextCursor?}`，blocks 复用现有 `SourceDocumentBlockV1[]`，单页最多50块；表格沿现有行窗口上限。解析必须成功并属于该精确原件，否则拒绝。

所有模式沿同一 MaterialReader/C04/C06 当前资格。公共维护权不开放指定范围或工程原文；普通读者只能读当前获权已发布原件及其真实解析。V1/V2 正文共用块映射及分页，页游标固定原件、精确解析与过滤参数；历史不追随 current。信息模式可指出当前解析，正文读取始终显式选择精确成果。

## 3. 工程 placement 与解析纠错

继续使用 `POST /api/v1/projects/:projectId/source-imports/commands`，在唯一 `SourceImportCommandV1.payload` 联合复用 `MaterialCatalogMutationCommandV1.action` 中的 `revise-placement` 与 `record-parse-correction` 分支，不复制字段。原 create/stage/update/commit/retry/revise-source 分支保持。

新增结果分支 `{kind:"material-revision",resultRef}`，resultRef 仅为既有 material-placement 或 material-parse-correction 精确引用。身份沿原 schemaVersion/commandId/idempotencyKey/issuedAt；服务端固定工程 owner 后调用同一 MaterialCatalogService。领域服务复验旧/新实际空间、expectedRevision、同原件不同成功解析及理由，沿原 C03 事务返回结果；HTTP 不预先发成功回执，也不以原件重解析冒充纠错。

## 4. 文件与验收

- contracts：既有 materials、engineering-workspace/document-workspace；core：既有 materials ports/service/index；adapter：既有 materials store/reader 与工程 SourceImportService；HTTP：既有 app/http；deployment：既有 materials/start；Web 继续使用 IP-11 的现有资料页面/阅读器。
- 复用现有 core materials、PG materials、HTTP shell、source-document-reader、deployment material-domain/entrypoints 和 Web 文档测试，不新增测试文件。
- 验证无工程公共读取、普通读者与维护者边界、指定范围/工程私有隔离、精确历史/多解析/表格分页、采用分页/历史/撤回读取、陈旧与同键重投、空间移动及显式纠错事务回滚。真实浏览器与多格式实机验收仍按 D-19 逐步记录。

本补案不包含公共批量上传和工程编制查询的新载荷；它们继续沿原任务调查闭合，不能以本次读取接线记为全部任务完成。

## 5. 实施记录（2026-11-13）

已接通唯一查询/结果 Schema、materials 读取端口、真实 PG reader、API/OpenAPI 和正式宿主。工程 source-import 命令复用同一 MaterialCatalogService，返回实际 placement/纠错引用；批次、上传、编制接口不由本补案代替。

- 工程采用按最新修订投影后过滤当前空间资格，再分页；精确历史读取不重新要求公共正文资格。
- 公共原件始终核对系统归属，经 MaterialReader/C04 当前资格读取；正文显式指定成功解析，复用原 V1/V2 块映射、表格窗口与字节上限。游标固定完整选择，解析历史按 ID/版本复合键续页；工程 reader 对转换器仅依赖实际使用的两个读取方法，依赖图无循环。
- 空白安装真实 HTTP 场景已通过：信息修订后原件不变，工程重解析走原 source-processing，placement/显式纠错走原 import 命令；同键重投和无工程资格拒绝均验证。解析前置与资料修订按真实登记状态执行，不降低权限来准备测试。
- 核心/契约/API/原 reader/import 五文件137项、资料 PG 16项通过；其中 PG 包含同一解析 ID 两个版本的续页回归。HTTP shell 单独81项通过。完整资料宿主7项通过，追加普通公共读者摘要隔离及独立采用分页、撤回后精确旧修订。全仓类型构建、lint、相关格式、依赖检查及 OpenSpec strict 已通过；各测试组合有重叠，不相加计总数。

以上证据使用真实隔离 PostgreSQL、C03/C04/C06/C07/C16 与实际原生解析；业务资料为合成输入，模型为合成或本场景不调用。未执行真实浏览器、真实 MinerU 或 LLM 验收，不把自动化成功填写为 D-19 实机成功。
