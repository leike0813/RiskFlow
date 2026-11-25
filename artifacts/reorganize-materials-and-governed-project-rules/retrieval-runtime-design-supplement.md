# 公共原文检索与正式规则消费补充方案（2026-11-10 已批准）

用户已于2026-11-10采纳本方案，补足 D-12、IP-10 的公共契约及持久化接缝。下列内容同步到施工图和规格后实施，测试证据完成前不勾选任务。

## 已核实的问题

- C20 的 `RetrievalGenerationIdentityInputsV1`、`RetrievalIndexManifestV1` 及 PostgreSQL 代际表固定工程身份和机理/标准/案例三个发布槽位。Qdrant 按工程代际建 collection，查询也只接受一个工程、一个代际。把公共原文填进现有槽位会伪造知识类型；逐工程投影则违反公共索引复用要求。
- 现有 `ModelContextPayloadV1` 是严格的五项上下文。直接追加规则字段会改变旧工件的解释；规则正文与完整必需成员也没有生产读取端口。
- C16 工程规则的 `subjectKey` 是编制会话 ID，通用运行依据解析却查询空 `subject_key`。不能靠“最后一条发布”推定业务运行应使用哪一份规则。
- 来源影响已可登记，但正式 RI/RA 仍缺少冻结规则、人工核查、在途失效和提交门禁的统一消费接线。异步通知不能替代提交时的当前来源检查。

## 已批准的契约

### 1. 分开原文成员与已提炼知识，沿用同一检索实现

在现有 C20 模块增加版本化 V2 代际、成员、冻结查询输入及结果联合；V1 仍按原形状精确读取。新成员按来源分型：既有已发布知识条目，或精确已发布资料原文。原文成员固定 `ownerScope`、资料项、公共发布、原件、解析成果及真实块/段定位，不占用机理/标准/案例三个槽位。

原文索引使用解析器实际登记的正文结构和稳定定位。没有结构定位时使用已登记资料段，不按行数重新发明资料身份；长块可按版本化索引策略切为检索片段，片段保留原块和范围。表格保留表头与行定位。相邻块从同一精确解析成果读取，不能跳到当前解析结果。检索片段仅为可重建投影，不新增资料版本。

### 2. 新查询使用共享物理索引，资料公共版本不逐工程复制

V2 按精确 embedding 部署、向量维度、BM25 与投影兼容策略组织 collection；collection 中保存多个有明确归属的代际。公共代际以精确公共发布及解析成果为根，只建立一次；工程知识代际仍归本工程。不同工程的任务只引用公共代际，不复制公共向量。

任务冻结服务端解析出的公共与工程代际/成员清单。公共默认资格来自当前已发布、库内共享资料；指定可见范围仍按 C06 过滤，公共参考无需逐份工程采用。规范在检索中可作为原文参考，但只有工程已采用并经规则确认的内容才成为正式约束。公共新发布不自动扩张已冻结任务。

双路 prefetch 和融合都使用同一精确可见成员过滤；新模式在同一 collection 中执行 BM25/向量与既有加权 RRF，不跨 collection 比较 BM25 原始分值，也不增加第二层自定义排序。缺任一路或冻结成员尚未准备好时明确未就绪，不返回单路或删减后的正式结果。既有策略的规模、超时、质量与泄露测试继续约束新查询；超限显式报错，不静默截断 manifest。

V2 显式回收仅删除指定代际的点；不能用旧的“删除代际 collection”操作删除共享 collection。旧 V1 collection 与历史查询保持原读取路径，新旧模式分别记录投影版本，升级不改写旧结果。

### 3. 公共发布和索引就绪分别落事实

公共发布原事务追加一个仅引用精确发布的 `materials.material-index-requested.v1` Outbox 事件；解析、可见范围等信息由服务端从发布事实解析，不在事件复制第二份来源。索引消费者使用独立消费回执，复用现有投影 Worker、embedding 与双索引对账流程。

来源影响继续独立消费原公共变动事件。索引失败不能拖延公共撤回对业务行动的约束；资料发布成功也不冒充索引已就绪。基本宿主维护和人工发布不依赖 embedding，只有完整宿主注册真实索引消费者。当前不可读或已撤回发布不参与新查询，历史结果仍保存原精确引用并按当前权限读取正文。

### 4. 正式规则按精确发布和实际范围解析

在 `contracts/project-rules` 声明唯一 `ProjectRuleRuntimeSnapshotV1`，字段为 `schemaVersion`、`projectId`、`projectRevisionRef`、`applicabilitySnapshotRef`、`target`、`observedAt`、`bindings`。每个 binding 固定 `scopeId`、`releaseRef`、`documentRef`、`requiredManifestRef` 及实际消费的 `manualCheckRefs`；同一范围只能绑定一个所选发布，不同范围可引用不同发布。正文继续由 C04 保存，调用者不能提交自报正文或候选评分工件。

在现有 `core/project-rules` / `adapters/project-rules` 增加窄的正式运行读取端口，使用 C16 实际 definition/subject/release 身份。新任务可以明确指定正式发布；自动选择仅在当前目标范围存在唯一有效的规则定义时成立，多个会话定义覆盖同一范围时返回待选择/冲突，不按时间偷偷选一个。每个选定范围须由所选发布实际覆盖。人工确认仍是原一次集中确认，不新增审批。

必需规则按范围/适用条件生成完整 manifest，独立于 Top-K；分页读取固定同一工件/版本，并在同一任务预算内完成。详情工具只读取这些已冻结成员，不能通过“相关性低”排除强制成员。准备、恢复下一受控行动及正式提交共用同一来源门禁：提示不阻断；待新准备影响阻止新任务；明确撤回/解析纠错阻止精确受影响在途。提交同时检查来源登记事实，不能只等待异步 impact 投影。

### 5. 五项上下文放入 V2 信封，评分继续复用 C19

新 RI 模型上下文使用 `schemaVersion: "2"` 信封，包含原 V1 五项上下文及上述工程规则快照；五项内容的原语义保持。输入快照、工序工作项、模型请求和确定性候选收口固定同一快照引用；不新增 Agent 复审任务。旧 V1 运行按其原冻结依据重放，不把缺失字段补成新规则已就绪。

RA 从同一正式规则快照取精确 C19 release/member 与核查结果，所有需要模型判断的指标仍进入同一个评分任务。人工核查按精确规则版本、目标、时点读取，只有依赖它的范围受阻。缺核查时保存等待原因；用户补录后，显式恢复命令可追加包含新核查引用的快照修订，保留旧快照和原任务消耗，不能替换规则发布或重置预算。正式计算/提交保存实际消费的核查引用。P/C、矩阵、阈值、处置三项约束不改。处置、校准和报告保留实际快照；校准候选仍经工程规则修订和原集中确认才生效。

## 持久化与文件范围

新增唯一增量迁移：

`packages/adapters/src/postgres/migrations/knowledge-modeling/reorganize-materials-and-governed-project-rules/000073_shared_material_retrieval.ts`

在现有 C20 事实表追加 V2 的归属和类型化来源投影，放开仅对 V1 有意义的三个槽位非空限制，并以版本化 CHECK 保留 V1/V2 各自的不变量；公共写使用已有系统命名空间事务，不创建伪工程。追加成员分页/精确公共发布 lookup 所需索引；正文和冻结清单仍只在 C04。000068～000072 不修改。升级报告、发现式迁移和当前版本断言随实际集合更新为000073。

除原 IP-01/02/09/10/12/13 已列文件外，补入：

- `packages/core/src/retrieval/index.ts`、`packages/core/test/retrieval/retrieval.test.ts`：导出唯一 V1/V2 联合并复用已有核心检索行为测试。
- `packages/adapters/src/retrieval/qdrant-rest-client.ts` 及现有 `packages/adapters/test/retrieval/{qdrant-retrieval-adapter,postgres-retrieval-adapter,hybrid-retrieval-service,hybrid-retrieval-acceptance}.test.ts`：共享 collection、精确成员过滤、对账和指定代际删除。
- `apps/worker/test/retrieval/{composition,projection-handler}.test.ts`，以及 `packages/adapters/test/retrieval/{fixture,postgres-retrieval-fixture}.ts`：新公共索引事件/系统事务和真实服务夹具；不改历史合成样本预期来掩盖新缺陷。
- 公共发布 writer 已位于允许集内的 `packages/adapters/src/materials/postgres-material-store.ts`；`scripts/deployment/events.mjs`、`scripts/deployment/lifecycle.test.mjs` 继续接公共发布原事务的索引事件和独立消费登记。
- IP-10 中现有 `core/project-rules/{ports,service,index}.ts`、`adapters/project-rules/{postgres-project-rule-store,index}.ts` 为正式规则读取和统一门禁的实现位置；复用原规则及业务集成测试，不创建影子规则运行系统。

采纳后同步 D-12/D-13、IP-01/02/09/10/12/13、对应 delta specs 和 tasks。无新依赖、模型、任务预算或第二套工作流；本补充不代替正式 HTTP/UI 与逐步实机验收。

## 必须取得的证据

1. 两个工程查询同一公共发布时只建一份公共向量，工程私有数据互不泄露；未授权点不能占据任一路候选窗口。
2. 公共原文无需提炼机理包即可召回；冻结原文可读取同一解析成果的相邻块，未采用规范不会被标成正式约束。
3. 公共新发布不扩张旧任务；明确撤回在索引不可用/影响事件尚未消费时仍能阻止受影响正式提交。
4. 公共及工程成员在同一过滤集合双路召回；任一路失败、索引缺失及规模超限均有明确失败，不假装零结果。
5. 低相关性强制规则仍完整进入运行清单；多个覆盖定义不选 latest；人工核查只影响依赖范围；评分候选无法进入正式运行。
6. 历史 V1 结果仍精确重放；回收一个 V2 代际不会破坏其他工程/公共代际；真实 Qdrant p95、授权泄露与既有质量门槛重新取证。
