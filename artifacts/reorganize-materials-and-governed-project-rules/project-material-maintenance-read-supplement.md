# 工程资料维护读取补充

状态：2026-11-13 用户已批准方案 A。限当前 change 的 D-15/D-16、IP-05/IP-11/IP-12、任务12.1；不改变已批准的维护动作。

## 缺口

工程 `SourceDocumentLibraryItemV1` 只返回旧来源身份及业务信息。它的 `revision` 已是服务端实际资料修订，但没有返回资料项、精确原件或 placement。`content` 可以指定精确解析，却没有工程解析历史查询。公共原件读取显式拒绝工程原件，不能借用公共路径取得这些事实。现有 `read-impact` 只读取已经发生的影响，不能在首次登记解析纠错之前说明该解析被哪些规则引用。

因此，已批准的 placement/纠错写命令目前不能由普通用户完整操作。页面不能从旧来源 ID 猜原件 ID、手填解析 ID，或把当前资料空间冒充实际 placement。

## 方案 A

继续使用工程原 `source-documents/queries`，路径固定工程、Cookie 固定当前主体。

1. `metadata` 结果增加可选 `material` 对象，成员为现有唯一 Schema：`item:MaterialItemV1`、`original:MaterialOriginalV1`、可选 `placement:MaterialPlacementV1`。存在唯一登记映射时返回；无映射的历史资料保留原读取，但维护入口显示待核对，不猜绑定。资料、原件、归属及旧来源映射必须一致。页面以 `material.item.revision` 提交预期修订。
2. 查询增加 `parses {sourceVersionRef,cursor?,limit?}`，limit 默认50、最大50。返回 `parses {originalRef,items:MaterialParseResultV1[],nextCursor?}`。先执行当前工程与实际来源权限，按真实旧来源映射定位精确原件，再复用原 `readParseHistory`；游标固定工程、来源、原件及完整解析复合键。queued/failed 只读显示，只有同原件不同成功成果能作为纠错选择。
3. 查询增加 `rule-usage {sourceVersionRef,parseResultRef,cursor?,limit?}`，limit 默认50、最大50；返回 `rule-usage {originalRef,parseResultRef,items:[{releaseRef,scopeId,ruleIds}],nextCursor?}`。同一项的 ruleIds 沿已有每范围10000条上限，超限明确未就绪，不截断为完整结果。解析必须属于该来源的精确原件且成功。按原来源读取资格及 `knowledge-modeling.governance-read` 当前实际规则空间资格复验，使用既有成员及依赖索引，按发布ID、版本及scope稳定分页；不扫描全部规则正文或读取无权范围。该读取通过 project-rules 窄端口提供给工程 reader，不让工程模块直接访问规则私表。结果只说明当前已登记引用，不创建影响事件、预写纠错或承诺提交时目录不变。

页面在原工程阅读器中提供维护 Drawer：展示实际状态、完整空间及修订；用户选择真实空间、active/removed并填写理由，经原确认器发送已有 `revise-placement`。解析历史可读取精确正文；显式选择旧解析和更正解析后，分页展示 `rule-usage`，再由原确认器发送已有 `record-parse-correction`。普通重新解析不自动出现纠错结果。确认器冻结当前资料修订、实际空间/状态/理由和两份精确解析；取消零写，陈旧由原服务拒绝，成功刷新当前对象及影响读取。

## 文件与验证

复用原允许集：contracts/engineering-workspace/document-workspace；adapters/engineering-data/context-source/source-document-reader、project-rules/postgres-project-rule-store 及同模块导出；core/project-rules/ports；deployment/start 与原组合；API app/http；Web documentWorkspace、DocumentWorkspace及现有CSS。API 继续消费唯一查询 Schema，不另开路径。直接构造器和现有 fixture 同步窄读注入。

扩展已有 reader、资料/规则 PG、HTTP shell、document-workspace 与 engineering-workspace 浏览器测试：原件精确映射、多解析分页与旧正文、错工程/错原件/撤权拒绝、规则使用分页及受限范围过滤、缺历史映射明确未就绪、placement 预期修订和跨页空间保留、取消零写、显式纠错与普通重解析区分。业务输入为合成资料，真实模型及逐步人工验收另记。

不新增依赖、表、迁移、权限能力、审批、模型或预算；不包含任务10.4的后继业务规则依据契约。
