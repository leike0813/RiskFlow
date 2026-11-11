# IP-07 评分来源契约补充方案（2026-11-10 已批准）

用户已于 2026-11-10 同意下列两项方案，以下内容作为当前 change 的实施约束。

## 已核实缺口

`StructuredScoringRule.evidenceLocator` 必填 `sourceSegmentId`；C19 的来源绑定也只接受带 `sourceVersionRef` 的文件清洗结果或配置包。当前设计要求支持已确认用户补充依据，但这类输入只有真实用户文本和编制修订，不能伪造文件、资料段或监测交付。冲突关系、发布正文读取和治理读 DTO 也消费旧文件字段，仅增加一个可选字段不能完整解决。

## 已批准决定

- C19 评分正文继续使用唯一 `StructuredScoringRule`、阈值、判断准则和原求值函数。证据定位使用明确联合：已有资料段定位原样读取；新的工程编制定位使用 `kind: project-rule-clause`、精确条款清单版本和 `clauseId`。同一评分正文不同时填两套定位。
- C19 新增工程编制来源绑定，保存精确编制会话/草稿、条款清单、来源 ID、真实来源联合和实际 Agent 任务。文件分支固定原件/解析/定位；用户补充分支固定提出人、已确认文本和记录时间，不生成伪资料段。C19 发布正文增加对应编制工件引用，旧文件及配置包分支保持原结构。
- 编制、审阅与发布验证来源绑定及条款定位一致，工程规则发布仍复用 C19 的完整性与冲突收口。冲突关系优先级的来源键改用真实版本化来源联合，证据沿已有持久化证据联合或条款清单精确引用传递，不强制改造成 sourceVersionRef。
- 评分读取及治理读 DTO/页面同步新联合，只展示真实来源；现有文件、预置包和历史结果继续按原身份读取。消费者不能猜 latest 或自行补造来源。

## 文件与验证范围

在当前 change 内同步 D-06/D-07、IP-01/IP-07/IP-09/IP-10/IP-11 与评分 delta spec。修改既定 `packages/contracts/src/{records,ports}/index.ts`、`packages/core/src/scoring-rules/{schema,service,validation}.ts`、C19 adapter、治理读取及其现有测试；仅当具体调用方核实需要时补入施工图。新增代表性回归覆盖文件与已确认文本两种来源、精确条款/任务/版本、冲突收口、发布原子性与历史读取。不新增依赖，不改变预算档位、turn/token/loop 机制或评分算法。

## IP-08 运行与任务类型补充（2026-11-10 已批准）

只读接线调查确认：`WorkflowEntryModeV1` 和 `StartWorkflowPayloadV1` 的闭合联合没有工程编制入口，C30 的阶段也只含识别/评估/处置阶段。C08 registry 以 taskType 为唯一键；再次注册一个 knowledge-authoring 定义会冲突。不能借用另一种业务运行或复用一个没有登记的 run ID 表示工程编制。

将已批准的 `project-rule-compilation` 明确为独立 workflow entryMode 和 C08 taskType，仍由同一 WorkflowPort/C30 登记、同一 LangGraph 和同一 C08 harness 执行。编制入口固定 session、expectedRevision、inputManifestRef 和已有反馈/草稿；编制阶段为准备、编制、草稿收口，结果族为 `project-rule-draft`。原有 knowledge-authoring 定义与任务不改变，不扩展 registry 为另一套分发器。

新任务沿用现有知识编制任务的预算档位、turn/token双控和loop保护；预算策略保持独立版本引用，新增类型不重置旧任务台账。已有会话在用户显式请求新修订时创建后续任务，旧任务失败及资源消耗不改写。

对应同步 D-09/D-10、IP-01/IP-08/IP-11/IP-12，补齐 contracts、core workflow/C08、worker注册、部署组合及枚举显示映射；将 `scripts/deployment/runtime.mjs`、`scripts/deployment/composition.test.mjs`、`apps/web/src/agent/agentShared.tsx` 纳入施工图，写死任务种类的回归改为检查正式注册集合。无需新依赖或数据库枚举迁移；正式运行与任务仍按原事务、权限和审计写入。
