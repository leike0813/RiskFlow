# 工程编制界面的服务端来源准备补充

状态：2026-11-13 用户已批准方案 A。属于当前 change 的 D-09/D-15/D-16、IP-08/IP-11/IP-12，补齐任务12.2的新会话和来源修订入口。

## 已确认的缺口

2026-11-13批准的 HTTP 补案已为原六类命令及精确读取提供接口。`create-session`、`request-source-revision` 仍要求完整 `RuleCompilationManifestV1`。它包含服务端生成的 `selection.catalogRevision`、精确资料/采用/发布/元数据关系，以及当前工程、适用性和评分配置引用。

当前 Web 的公开目录、工程资料及采用查询没有返回完整准备清单，特别是服务端目录修订。`PostgresProjectRuleStoreV1.readCatalogRevision` 是内部接缝；`readPreparation` 只能读取已经存在的会话。页面不能填入0、拼造内部引用，或要求用户粘贴实现 JSON 来创建首个会话。仅完成原六命令 HTTP 不足以使普通用户从 UI 发起首次编制。

## 方案 A：选择输入，服务端准备同一清单

在同一 `RuleCompilationCommandV1.action` 增加两个严格分支：

- `prepare-session {selection}`：新会话 ID 继续为命令 ID。
- `prepare-source-revision {sessionId,expectedRevision,reason,selection}`：为原会话准备新的精确来源输入，继续原来源修订语义。

唯一选择 Schema 包含 `scopes:ProjectRuleScopeV1[]`、`selectedReferenceMaterialIds:string[]` 和可选 `userSupplements:{sourceId,content}[]`。空间及工序节点沿现有工程/工序读取选择；必需的工程事实和已采用规范由服务端按实际选中空间完整收集，参考资料只取用户明确选择的资料。用户只提交选择与补充正文，不提交目录修订、授权、工件引用或部署策略。补充正文沿原 `user-supplement` 来源，不伪装文件。

服务端复验当前会话、工程、实际空间、工序节点和资料资格，使用当前工程/适用性快照、C19部署及已发布配置、C16发布基线、真实采用/placement/原件/成功解析/元数据，准备唯一 `RuleCompilationManifestV1`。当前必需工程事实和采用规范必须完整；有歧义、缺前置事实、来源失效或超出既有限额时明确返回业务未就绪，不能截断后假称准备完整。来源遍历沿原分页及数量上限，不在页面全库扫描。

准备后沿原 C04 保存清单，并调用原 store 的 create-session/request-source-revision 事务，不增加会话表或第二套编制器。来源目录在准备过程中变化时按既有目录修订检查拒绝陈旧提交；同键重投返回首次登记的会话和冻结清单，不能重新采集后覆盖。返回仍为 `RuleCompilationCommandResultV1` 的 commit 分支，页面随后用原 compile-revision 启动真实 run/task。

原六命令和查询保留；新分支只是普通界面的准备入口，不增加上传确认、知识审批、模型、预算、依赖或迁移。不配置编制策略时仍保持既有读取/人工核查能力，准备或编制对缺失的实际配置明确未就绪。

## 文件与验收

复用 IP-08/IP-11/IP-12 既有 contracts/project-rules、core/project-rules、adapters/project-rules 与 materials、deployment/composition/project-rules、API app/http、Web projectRules/ProjectRuleCompilationPage 和既有测试。界面新会话和来源修订均由选择表单驱动；实际规则正文、反馈、确认与 RightDock 共用已批准接口。

扩展现有契约/API/规则PG/部署/Web测试：无客户端目录修订和授权字段、实际来源完整准备、跨工程/撤权/错空间拒绝、当前目录变化拒绝、响应丢失后原键重放不更换清单、来源修订预期版本、未配置明确未就绪，以及新会话至真实编制任务。真实模型和浏览器分步验收保持 D-19，不以合成场景替代。

此补充只覆盖 UI 来源准备，不隐含批准任务10.4的处置、校准或报告新增公开字段。
