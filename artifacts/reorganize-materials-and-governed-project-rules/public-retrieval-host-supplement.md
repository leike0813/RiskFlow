# 公共检索正式宿主补充方案（2026-11-11 已批准）

用户已于2026-11-11采纳本方案并授权更新施工图和继续实现。本方案补足 IP-10/IP-12 的正式部署接线，不改变资料分类、发布确认、模型选型、预算数值或数据库迁移；端口测试不作为正式宿主就绪证据。

## 已核实的阻塞

1. `scripts/deployment/composition/quality-gate.mjs` 只解析 V1 代际和清单，成员键固定为知识种类、知识发布和条目；公共原文 V2 会在输入校验阶段被拒绝。
2. `DeploymentRetrievalDatasetV1Schema` 的数据集固定工程和知识组合发布，相关性标注只能引用三类知识条目；部署配置还要求数据集必须属于已绑定工程。不能用伪工程或伪知识条目承载公共正文。
3. 公共索引没有独立的部署策略选择入口。任意选择第一个工程的模型/策略，会使公共索引依赖工程初始化，并可能在多个兼容工程之间重复构建。
4. `createDeploymentAuthorizedModelGatewayV1`、`createDeploymentAuthorizedArtifactStoreV1` 和 Outbox 的 `runEvent` 只处理工程 C02 授权来源。真实公共资料决定有独立登记，不能添加工程能力后冒充 C02。
5. 两个模型网关的原始响应和诊断工件没有传递资料访问决定；仅让 Embedding 请求通过，还会在 C04 原始响应持久化时失败。

这些是代码接缝遗漏，现有公共发布、解析台账、共享索引、模型后端和质量计算算法继续复用。

## 已批准的配置与授权

- 在 `DeploymentConfigV1` 新增可选 `publicRetrieval`：`policyRef`、`budgetPolicyRef`。两者均引用既有目录/模型预算，不能内嵌另一份正文或阈值。公共策略用已有 `riskflow-system` 技术命名空间登记 `hybrid-retrieval` 与其引用的 `retrieval-acceptance`；不创建工程或工程成员。
- 公共投影由精确公共发布和该部署策略确定。各工程查询策略只有与其 Embedding、BM25 和投影兼容参数匹配时才能引用它；排名参数仍来自工程自己的冻结查询策略。公共发布不因工程数量增加而重复嵌入。
- 未配置时基础资料维护照常可用；公共检索明确未就绪，不用工程策略或空消费者冒充。配置了缺项、错引用或不兼容策略时报告配置错误。
- C06 提供按精确授权引用读取实际登记的资料决定的窄端口，供公共 Outbox 恢复发起者；随后复用 `verifyMaterialAccessDecision`/`authorizeMaterialBusinessAction` 检查当前账号、资料、发布和维护范围。事件正文不增加发起者、权限或正文副本。
- 模型请求的唯一公共信封增加可选 `materialAccessDecisions`，复用 C06 唯一 Schema。公共 Embedding 只携带真实资料决定及其已有 capability；正式入口按已登记决定复验，两个网关将这些决定原样传给原始响应及诊断的 C04 写入，父工件检查同样使用这些决定。
- 资料决定不能授予工程读取权；工程请求继续原 C02 复验。受限公共资料撤回或账号撤权后，下一受控行动立即失败，不能因消费回执、模型缓存或索引已存在而绕过。

## 质量验证的具体划分

检索质量与每份资料的投影完整性分别取证，不要求用户为每份新导入资料另做相关性标注。

1. **固定基准测量检索质量。** 在部署数据集增加 V2：以真实 `ownerScope` 和精确来源集合代替伪工程/三槽位，相关性标注直接复用 `RetrievalMemberSourceV2`。数据集固定真实公共发布、解析块和工程知识条目；合成业务输入继续显式标记，只适用于合成验收。标注不进入模型输入。
2. **仍跑真实双路与融合。** V2 基准在同一物理 collection、同一冻结成员过滤下测量真实 Embedding、向量/BM25/既有 RRF、权限泄露、预热后的 p95；完全复用原阈值和 `evaluateRetrievalAcceptance`，不添加替代评分算法。
3. **质量证据绑定精确配置。** 正式质量报告的部署信封保存实际数据集、检索策略、模型部署、投影兼容引用、collection、基准代际和服务版本。只有这些引用精确匹配且报告通过时，才可供对应配置使用；不得借用不兼容报告。运行内复用同配置报告，重新部署或相关配置变化后重新测量。
4. **每个资料代际都完整对账。** 公共和工程 V2 实际代际仍逐项校验真实清单、内容摘要、向量/BM25 双路、维度、来源和权限绑定。只有本代对账与配置质量验证同时通过才可 ready/active；缺路、来源变化、质量缺证据或未通过不能成为正式结果。
5. **不宣称逐资料召回率。** 固定基准证明实现及配置达到已批准的质量/性能门槛，实际代际对账证明该代完整索引；报告分别记录这两类证据，不能把结构完整性写成新资料的实际语义召回率。

旧 V1 数据集、逐代际质量读取和历史报告按原格式保留。公共发布本身仍是原人工确认，不增加逐文件的测试标注、审批任务或工程采用要求。

## 文件与验证范围

补入 IP-10/IP-12 的现有文件：

- `scripts/deployment/composition/quality-gate.mjs`、`scripts/deployment/quality-gate.test.mjs`：唯一质量计算的 V2 基准、真实配置绑定、实际代际完整性与缺证据拒绝。
- `packages/adapters/src/deployment/schema.ts`：可选公共检索配置、V2 数据集及 V1/V2 联合，系统数据集不要求伪工程绑定。
- `packages/core/src/model/schema.ts`、`packages/core/test/model.test.ts`：唯一模型信封资料决定字段及绑定边界。
- `packages/adapters/src/model/{llamacpp-model-gateway,network-api-model-gateway}.ts`、既有 `packages/adapters/test/model/{llamacpp-model-gateway,network-api-model-gateway}.test.ts`：原始响应和诊断传递真实资料决定；不改请求算法、协议、模型规格或预算。

已有允许范围内同步：C06 本地授权读取及回归、`deployment/policies.ts` 和现有 `policies-readers.test.ts`、`start.mjs`、`composition/{materials,identification}.mjs`、`entrypoints.test.mjs`、现有 C20/Worker/真实 Qdrant 质量回归。必要的同模块导出随唯一声明同步。

先同步 D-12、IP-10/IP-12、相关 delta specs 与 tasks，再实现；不新增依赖、数据库迁移、模型或预算。验证至少包括：

- 真实公共资料决定通过模型和工件宿主；错主体、错资料、撤权或撤回不能继续，公共维护者不能取得工程私有读取权。
- 公共索引不依赖业务工程身份，不为不同工程重复嵌入；未配置明确未就绪，基础发布不依赖质量基准。
- V1 历史质量行为保持；V2 数据集精确成员和解析可定位，配置漂移、缺路、泄露、p95、报告保存失败均拒绝就绪。
- 固定基准与新资料完整性分别记录；真实 Qdrant/Embedding 证据与端口替身测试分别陈述。

## 实现与验证证据（2026-11-11）

- 已接独立系统策略、V2 部署数据集、实际登记材料决定的精确读取及模型/工件/Outbox 传递。未配置公共检索时不注册空处理器，基础资料维护和发布保持可用。
- V1/V2 共用质量计算。宿主从实际发布及精确解析重建固定基准，在同一 collection 实际 inspect 后复用完整投影；尚未投影的基准由真实 Embedding 构建，不要求基准先在 PG 激活，不产生伪激活事实。实际业务代际仍精确读 PG，逐项对账后才可 ready/active。
- 公共与工程预算分别取精确引用；报告信封保存数据集、策略、模型、投影兼容、collection、基准代际和服务版本。只有耐久报告通过才缓存，缓存命中仍复验本代和当前来源。总超时信号约束后续基准批次，不增加新预算。
- 规定 7 个回归文件共 273 项通过，另 Worker 27 项、正式材料宿主 3 项通过；末次质量门/部署入口/材料宿主合并回归 3 文件、125 项通过。覆盖 V1 保持、错误配置、当前授权、报告失败、完整性、来源撤回、同一公共索引回执及重投不再嵌入。
- 全仓 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、相关 eslint/prettier、`pnpm deps:check`、OpenSpec strict 及 `git diff --check` 通过；未执行全仓最终回归，未创建 verification、提交或归档。

真实模型接线使用单独的本地配置执行 `pnpm exec vitest run --config .scratch/material-domain-redesign/public-host-real-embedding.config.mjs -t '无工程绑定及模型策略'`，1 项通过。该本地取证脚本沿正式宿主用例替换真实网关，不参与默认测试发现；使用隔离 PostgreSQL/C04/C06、Qdrant 1.19.0 和已运行的本机 Ollama 0.34.1，未启动开发服务器或改动原验收库。

实际模型为 `qwen3-embedding:4b`，摘要 `df5bd2e3c74cd8d069d21dc038f1b359fcdc9458fce1c99bd43c9eb1518ff907`，维度 2560。正文嵌入和基准查询共两次真实调用，原始响应工件写入完成，随后事件重投未新增调用。报告保存于 `.scratch/material-domain-redesign/public-host-real-embedding-evidence.json`。该测试仅有 4 个成员、1 条合成查询，预热 5 次后采样 20 次，查询 p95 为约 53.94ms；沿原召回、nDCG、完整性及泄露阈值判定通过。采样参数为独立合成接线配置，未修改生产阈值；它证明真实接线可运行，不代表大规模资料或代表性业务语义质量已验收。

正式 C21 冻结、RI/RA 规则消费和 UI/业务实机仍未完成，不因本子项通过而勾选 10.1/10.2 或整体验收任务。
