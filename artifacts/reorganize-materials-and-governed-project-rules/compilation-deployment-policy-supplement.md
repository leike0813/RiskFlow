# 编制宿主配置补充方案（2026-11-10 已批准）

用户已于 2026-11-10 采纳本补充方案继续实现。以下内容作为当前 change 的实施约束；文件授权只补入前述部署策略目录及其现有测试，不增加其它文件。

## 批准时的接线缺口

IP-08 要求编制任务使用独立的 definition、prompt、tool 和 budgetPolicy 版本，IP-12 要求完整宿主实际注册并执行该任务。批准时部署目录的 `DeploymentPolicyTypeV1Schema` 没有工程规则编制类型，`DeploymentPolicyCatalogV1Schema` 严格拒绝新增类型。不能用知识编制的引用临时拼接身份，也不能绕过目录读取未批准配置。

`packages/adapters/src/deployment/policies.ts` 是该目录的唯一事实源，批准时尚未列入本 change 的文件允许集。现已将其及现有 `packages/adapters/test/deployment/policies-readers.test.ts` 补入 IP-08/IP-12。

## 执行契约

1. 在既有目录增加可选策略类型 `project-rule-compilation`。配置正文包含 `policyRef`、`graphVersion`、`definitionRef`、`incrementSchemaRef`、`validationPolicyRef`、`catalogToolRef`、`sourceToolRef`、`budgetPolicyRef`，均复用已有精确版本引用。`budgetPolicyRef` 解析目录中已批准的唯一预算成员，其模型、prompt、tool 和 harness 引用仍来自该预算，不再复制预算数值。规范 Schema 放在已允许的 `core/project-rules/service.ts` 并通过同模块 index 导出，由部署目录引用。
2. 编制沿用知识编制预算档位，使用独立版本身份；部署装配验证模型能力和共享 Agent 定义的一致性。现有未配置编制策略的安装仍可维护原件，其编制能力明确未就绪；不得注册空实现或回退到旧 `knowledge-authoring`。
3. 不扩展 `graphVersions` 的第二套事实源，编制图版本从该精确策略读取。既有父 WorkflowPort 对编制 start 校验该图版本，其他入口继续校验原父图版本。编制图状态携带真实 run/thread/graphVersion，现有 PostgreSQL checkpoint 验证器按对应策略核对；不能仅用 MemorySaver 通过作为宿主证据。该接线同步直接调用方 `packages/adapters/src/postgres/checkpointer.ts` 的严格状态Schema集合，回归复用已列出的PostgreSQL基础测试与资料域部署测试。
4. IP-12 已允许的 `composition/project-rules.mjs` 负责真实工程规则 store、C19/C16/C07、材料读取、C08 定义与模型步骤装配，`start.mjs` 只注入同一组合。模型/工具循环和预算仍由原 C08 执行。
5. 不新增依赖、迁移、审批、模型默认值或自动任务。不修改现有部署数据或启动服务器。

## 验收范围

现有策略目录测试覆盖精确预算引用、未批准或错版本拒绝与不复制预算；现有部署组合测试及已规划 `material-domain.test.mjs` 覆盖未配置不可编制、配置后注册独立任务、模型能力校验、父入口分发和真实 checkpoint 绑定。完整类型、边界及相关格式检查仍需通过。
