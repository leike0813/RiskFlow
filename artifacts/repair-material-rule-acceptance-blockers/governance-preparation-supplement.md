# A08 治理准备启动补案

状态：用户已明确批准“A，按补案实施”。归属当前修复change的IP-04，不另开change；服务切换仍按D-10审阅实际候选。

用户随后已批准[资料清洗前置调整A](governance-cleaning-precondition-supplement.md)：准备绑定默认纯治理；显式开启 `enableSourcePreparation` 后先运行原C15清洗生成真实快照，再导入工序模型。下文“无模型调用导入”指治理导入和发布本身，首次工序准备须遵循该调整。

## 已确认的阻断

当前UI工程没有正式基础配置发布。基础API没有 `knowledgeModeling.govern`，因此现有提交、申请复核和确认发布HTTP路由未装配。完整宿主则要求：

- `businessPolicyBinding` 必填预测与校准发布引用、site context工件；
- `loadDeploymentRetrievalDatasetsV1` 对每个完整工程绑定强制匹配检索数据集；V1数据集必含证据库发布引用，V2必含真实来源及成员发布引用。

当前实例不能先经基础API发布这些事实，也不能借另一工程的发布或自造尚不存在的引用启动完整宿主。这是已批准design D-04所列“启动与治理存在循环”的升级条件，单独复用旧配置不能解除。

## 推荐方案 A：在基础实例装配明确的治理准备能力

沿当前 `--role api/worker` 和原数据库、账号、工程、工件根继续；不新增进程角色、服务端口、业务HTTP路径、数据库迁移或依赖。基础维护继续可用。增加独立的部署输入 `governancePreparationBindings`，默认空数组，每项为：

```json
{
  "projectId": "project-673f38601b74",
  "policyCatalogRef": { "entityId": "本实例策略目录", "versionId": "审核版本" },
  "policyRefs": {
    "cleaning": { "entityId": "原清洗策略", "versionId": "批准版本" },
    "knowledge-validation": { "entityId": "原知识验证策略", "versionId": "批准版本" },
    "scoring-rules": { "entityId": "原评分治理策略", "versionId": "批准版本" }
  }
}
```

示意中的中文值不是运行配置。实际候选以找回的批准策略正文在当前工程登记新目录版本，保留来源及本次批准引用。条目按工程唯一，同一工程不得同时登记完整绑定与治理准备绑定；错工程、目录或策略版本继续拒绝。

准备组合复用真实foundation、C07、C16及C17治理校验、C18配置治理、C19评分治理和已有清洗准备存储。复用 `createPostgresIdentificationKnowledgeComposition` 与 `createDeploymentScoringGovernanceV1` 的窄依赖；共同的治理装配集中在一个组合中供准备和完整宿主调用，避免复制审批、发布、事务或授权逻辑。领域存储和解析器仍为原生产实现，不注入测试替身。

默认准备阶段启用已有提交修订、申请复核、按真实决定发布的治理操作及其读取；按已批准清洗调整显式开启时，另复用原C15生成准备快照。识别/评估启动、Agent编制和检索构建不能因准备绑定被受理，未启用动作不得登记任务。治理导入和发布的确定性校验不依赖模型可用性，需要语义编制时仍在完整宿主按独立任务执行。

发布使用已有 `knowledge-modeling.submit-revision` → `request-review` → 当前获权用户的真实C07决定 → `publish-approved-release`。候选正文沿现有受控 `artifact-put` 登记，操作回执、审核来源和工件引用逐项保存；不新增provision操作，不直接写业务表或自动批准。

基础包及所需预测/校准配置、检索证据库在该工程正式发布后，按真实回执建立完整绑定、site context工件和质量数据集，再切换原完整宿主。完整 `projectBindings`、模型/维度、检索质量输入及发布引用要求保持，准备阶段不宣称完整业务就绪。

## 独立编制策略的具体准备

旧catalog没有独立编制预算或harness成员。完整宿主候选继续复用此前MiniMax-M3.1-Flash及embedding部署；独立编制策略按原已批准补案登记，不能把 `knowledge-authoring` 身份拼成编制任务。

建议本次合成验收编制采用已归档预算设计的知识编制起始档位：`maxTurns=4`、`maxWeightedTokens=2097152`、`outputTokenWeight=4`；继承旧知识编制的 `maxCandidates=8`、`maxObjects=512`、`maxTransientRetries=2`、`maxConcurrentActions=1`、`maxWallClockMs=1800000`。以独立V2预算身份登记，模型引用原Flash版本，prompt/tool使用本任务独立身份。harness采用既有完整schema，具体候选逐字段呈现后按D-10审阅；预算示例不会自动激活。

## 文件与验证范围

在IP-04原允许集追加：

| 文件 | 变化 |
| --- | --- |
| `packages/adapters/src/deployment/schema.ts` | 新准备绑定Schema及工程唯一/互斥约束，完整绑定字段不放宽 |
| `scripts/deployment/composition/governance-preparation.mjs`（新） | 共享真实治理准备组合，集中原C16/C17/C18/C19接线 |
| `scripts/deployment/start.mjs` | 按准备绑定加载所需策略、秘密及治理组合；原API/Worker角色接续 |
| `scripts/deployment/composition/identification.mjs`、`apps/worker/src/identification-knowledge/composition.ts` | 仅按需抽取复用治理装配，不改领域校验或任务语义 |
| `scripts/deployment/entrypoints.test.mjs`、`material-domain.test.mjs`、`packages/adapters/test/deployment/config-operations.test.ts`、`policies-readers.test.ts` | 原测试内扩展空完整绑定的治理发布、权限及缺策略行为 |
| 当前change design、implementation-plan、tasks、部署delta spec及原部署文档 | 纳入本决定与实际接续证据 |

先以真实PostgreSQL证明无完整绑定时，现有账号可以经原治理提交、真实复核发布一份评估基础配置；process-model先沿原C15形成真实快照，其导入与发布不调用模型。错工程、拒权、缺策略、未批准不能发布，事务失败不留半个发布。再验证准备阶段只创建显式开启的C15任务，完整宿主缺质量输入仍拒绝；最后在当前隔离实例按相同入口办理，回可见Chrome补验A08。若仍有公共依赖缺口，记录具体缺口再闭合，禁止用stub绕过。

候选配置与恢复步骤完成后仍按D-10审阅切换；本补案批准不替代每项真实C07发布决定和D-19用户核验。

方案B是先停止A08，只保留已完成的界面和解析修复，待另行提供正式治理准备入口；这不能满足本次修复A08的目标，因此推荐A。
