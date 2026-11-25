# 正式规则运行上下文与核查对象补充方案（2026-11-11 已批准）

用户已于2026-11-11采纳本补充，授权同步规划并继续实施。补充闭合 IP-10 正式 I1 接线发现的公共契约缺口，沿用同一 change。提交检查点为 `38401fc`（23/41）；其后已完成精确原文读取子项，当前24/41，后续改动未提交。批准不代表待实现任务完成。

## 已核实的问题

1. C15识别准备保存一个工程修订和多个空间修订；`ProjectRuleRuntimeSnapshotV1`却只有一个根`applicabilitySnapshotRef`。C11的单个适用性快照严格属于一个空间，不能把A区段的地层条件用于B区段。
2. 正式规则快照只有一个根`target`。`projectRuleManualCheckReadiness`把它与每条人工核查规则的`target`逐一作全等比较。两条规则分别核查工作面和支护时，无论根target取哪个，至少一条会永久报`manual-check-target-mismatch`；现有测试仅用单个合成对象，无法证明真实多对象流程成立。
3. `IdentificationGovernedInputProviderV2.prepare`没有实际工序目标或逐空间适用性输入。取第一个规则发布、首个快照、运行ID或准备ID填入这些位置，都不能证明真实业务对象。
4. C11已经有受`engineering-data.read`约束的`applicability-catalog`，可按精确工程/空间修订分页列出已登记快照；它不自动选择或生成快照。原`createApplicabilitySnapshot`是工程写命令，不能让业务运行为了冻结读取而额外要求工程写权限。

直接事实源：

- `packages/contracts/src/workflows/index.ts`：`IdentificationPreparationSnapshotV1Schema`。
- `packages/contracts/src/project-rules/index.ts`：`ProjectRuleScopeV1Schema`、`ProjectRuleRuntimeSnapshotV1Schema`、`ManualRuleCheckV1Schema`。
- `packages/core/src/project-rules/service.ts`：`prepareProjectRuleRuntimeSnapshot`、`projectRuleManualCheckReadiness`。
- `packages/core/src/engineering-data/context-source/schema.ts`：`ApplicabilityMetadataSnapshotV1Schema`。
- `packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts`：`readAssessmentEntryContext`、适用性目录与快照登记。

## 已批准的契约

### 1. 新运行按实际工序／业务对象和空间分别冻结

新增`ProjectRuleRuntimeSnapshotV2`及唯一V1/V2读取联合。V1历史按原形状读取，不补造空间、目标或核查依据。V2根保留工程、工程修订和观测时点；每个binding仍固定一个scopeId及唯一所选release/document，内部按实际业务对象和空间保存context：

```text
ProjectRuleRuntimeSnapshotV2
  projectId / projectRevisionRef / observedAt
  bindings[]
    scopeId / releaseRef / documentRef
    contexts[]
      subject                 实际工序节点或既有风险事件身份
      spatialScopeRef         精确空间修订
      applicabilitySnapshotRef
      requiredManifestRef     该对象、该空间的完整适用成员
      manualChecks[]
        ruleRef / targetRef / checkRefs[]
```

识别的subject来自精确已发布工序模型的实际nodeId，评估的subject复用既有风险事件二选一身份；均不使用运行ID或资料ID代替。相同scopeId不得绑定不同规则发布。准备时固定全部实际context，后继按工作项筛选原清单，不重新选发布或扩大来源。

这只是展开原本需要表达的上下文，不将识别工作项拆成额外Agent任务。原最大turn、累计token、单loop保险丝和工具保护均保持。

### 2. 人工核查逐规则绑定真实对象

新增唯一`RuleRuntimeTargetV1`和新核查记录分支：工序模型对象使用精确模型发布及实际节点/装备/构件身份，测点引用现有测点身份，风险事件复用现有事件身份。空间由context精确固定，不以自由字符串推断对象或位置。

规则中的目标声明通过服务端类型化领域读取解析为实际对象；唯一可解析时自动绑定，缺失或歧义时返回`target-binding-required`及相关规则/范围，用户通过原规则审阅/上下文选择补齐，不增加一道审批。Agent不能凭空登记对象；字符串近似匹配、首项或latest不能代替实际绑定。

核查记录按工程、精确规则发布/规则版本、实际targetRef、精确空间和观测时点匹配。只有该对象的`satisfied`结果放行依赖context，其他对象、空间或时点的结果不能借用。不同规则可以核查不同对象，不再与一个全局target强行全等。旧核查记录按旧契约重放，不改写成V2核查事实。

### 3. 适用性冻结复用C11领域能力

正式宿主从精确工程/空间修订派生适用性，复用现有`buildApplicabilityMetadataSnapshot`算法及来源provenance。在C11增加受当前读取资格约束的内部冻结端口，为实际运行上下文登记可追溯、可幂等复用的快照；它只冻结读取依据，不修改工程或空间业务修订，不授予`engineering-data.write`。

已有入口明确提供精确适用性引用时可直接复用，仍核对工程/空间修订。未提供时按本次运行及实际context登记真实快照，不猜已有目录中的某一条，不伪造引用。继续复用既有适用性表、C03审计与回执，不新增迁移或外部写入口。

### 4. 运行消费者沿同一联合接线

- I1增加实际工序模型引用等内部精确输入，按已发布范围及实际空间准备V2规则依据；检索清单继续由现有`RetrievalFrozenFactReaderV2`冻结。
- C21按工作项和空间消费对应context，完整必需规则保留所约束context，不按Top-K筛减；资料与规则父工件只引用实际消费范围。
- C22确定性校验、人工核查放行和提交门禁按该context处理；缺项不伪装成全通过，不影响无依赖context。
- RA、处置、校准与报告消费同一唯一版本化契约；原C19评分正文、P/C、矩阵、阈值及处置约束保持。所有需模型评分的指标仍共用原任务。
- 显式恢复只追加真实补充核查引用，保留原依据和用量；不换规则发布或重置预算。

## 文件与施工图调整

同步D-07/D-08/D-12、IP-01/IP-05/IP-07/IP-10～IP-12及对应delta specs。实现沿既有允许文件，不新增服务或第二套运行时：

- `packages/contracts/src/{project-rules,workflows,ports}/index.ts`：唯一目标、V2运行/核查及版本联合；必要事件沿原events模块。
- `packages/core/src/project-rules/{ports,service,validation,index}.ts`、`packages/adapters/src/project-rules/postgres-project-rule-store.ts`：逐context选择、完整清单与精确核查。
- `packages/core/src/engineering-data/context-source/{schema,service,index}.ts`、`packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts`：真实读取冻结及当前授权。
- 原IP-10的C24/C21/C22、RA和处置/报告消费者，以及`apps/worker`相应组合、`scripts/deployment/composition/identification.mjs`、`apps/api/src/http.ts`：传递同一契约，不在组合根查询他模块私表。
- 原IP-11的工程规则和监测页面、API层：核查对象和缺项定位沿真实字段读取与提交，不另建UI外壳。
- 扩展既有规则核心/PG、工程上下文PG、识别图/上下文/候选、Worker、部署及前端测试，不新增平行影子测试系统。

## 必须取得的证据

1. A/B区段条件不同时分别固定实际适用性和必需规则，A就绪不能冒充B就绪；B缺项不阻止无依赖A的行动。
2. 同一范围两条规则分别核查工作面和支护，可各自匹配真实对象；错对象、错空间、错时点、未知/冲突/未满足均不能放行。
3. 当前只有工程读取权限的业务运行可以冻结真实上下文，不因此新增工程写权限，也不修改工程/空间修订。
4. 多覆盖定义仍待选择，不选latest；恢复不重选规则或资料、不重置任务消耗；V1历史精确读取。
5. 沿已有真实PG/C04/C06部署组合验证正式I1生成V2、恢复沿同一引用及撤回/纠错阻断；端口替身不代替正式宿主证据。

无新依赖、模型、数值预算、数据库迁移或审批。各任务仍按完整行为和实际证据勾选，不将独立检索回归作为正式I1或整个change完成证据。

## 已完成的独立工作（2026-11-11）

提交后已完成精确解析成果读取与检索成员冻结的独立回归：检索8文件232项、资料/正式部署2文件19项、授权/部署入口2文件134项及C04跨命名空间场景1项通过。正式部署以隔离PostgreSQL/C04/C06和真实Qdrant1.19.0运行，Embedding使用固定向量，仅证明接线与权限，不代表真实模型语义质量或业务实机验收。

真实公共CSV完成解析、发布和双索引激活后，没有公共维护资格的风险管理员可按当前资料权限冻结成员；工件保存真实公共父引用和来源要求。公共解析中尚未完成的派生工件可由当前维护资格精确回读，诊断仍不对普通读者开放。新准备只选active，旧清单不随新增权限扩张；它们不依赖本补案的V2规则上下文，正式I1仍未接入。

## 本补案实施进展（2026-11-11）

V2目标以精确模型发布及节点、该节点已登记装备/构件枚举、既有监测序列或风险事件引用表达，不新增物理设备/测点实体。运行快照和必需清单逐subject/空间固定适用性，核查按逐规则目标、空间和同一观测时点匹配；歧义目标在相关context产生`target-binding-required`，不伪造绑定。核心与真实PG读取已实现，历史V1形状保持。

C11的独立内部冻结端口仅要求当前`engineering-data.read`，精确读取业务修订，复用原builder、active/lifecycle判断和快照写入步骤；不修改原创建入口的写语义。新冻结使用独立事务命令种类，业务幂等载荷不含授权快照，入口仍每次复验当前读取资格。完整C11 PG49项、核心上下文13项通过，覆盖A/B不同适用性、仅读资格、重放/冲突、越权、审计回滚及业务修订计数不变。

契约/核心规则43项、核心识别上下文/图72项、规则PG14项、部署组合/资料2文件20项已通过。规则PG中的工序模型身份为明确合成输入，资料、规则发布、必需清单、权限和事务使用真实PostgreSQL/C04；不把它写成正式I1或真实模型取证。全仓类型检查、相关lint/format、依赖边界、OpenSpec严格校验通过。

正式I1生产者尚未注入；核查结果正式写入、显式恢复、C22最终提交门禁及RA/UI后续任务继续未完成。本补案尚未取得整条业务实机验收，不据基础回归勾选10.2/10.3或归档。

最终合并的契约、核心规则、识别上下文/图与Worker真实检查点5文件166项全部通过；与规则PG14项、C11两文件62项和部署两文件20项合计10文件262项。后续代码未再次提交，未创建verification或归档。
