## 1. 唯一契约与导出

- [x] 1.1 实施 IP-01 的归属、原件、解析及真实证据联合与旧引用解码；运行 `pnpm exec vitest run packages/contracts/test/material-domain.test.ts packages/contracts/test/contract-kernel.test.ts`，验证重解析不改变原件身份、非文件证据不伪装文件。（已通过：2个测试文件、35项测试；contracts独立类型构建通过。）
- [x] 1.2 实施 IP-01 的规则文档、编制会话、标准观测、事件及包导出契约；运行 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`，检查调用方均引用唯一Schema及既有评分成员。（2026-11-11全仓类型检查通过；contracts根与子路径统一导出资料、规则、编制、监测和事件，正式规则成员引用原C19评分；契约/核心4文件135项通过。仅完成契约层，不代表正式RI/RA和UI已接完。）
- [x] 1.3 实施 IP-01 的公共转换输入 `MaterialDocumentConversionInputV1` 与 JSON-LD V2 正文联合的唯一声明与导出；运行 `pnpm exec vitest run packages/core/test/engineering-data/document-conversion.test.ts packages/contracts/test/material-domain.test.ts`，验证公共输入不携带工程来源或空间、V1/V2 正文联合可辨且 contracts/API/UI 未复制平行 Schema。（2文件27项通过；V2根绑定真实原件/解析/解析器/策略，公共正文无工程来源或空间；段、块、邻接与表格沿唯一正文联合读取，V1历史形状保留。）

## 2. 增量表结构与历史映射

- [x] 2.1 实施 IP-02 的000068～000071迁移及数据库类型；运行 `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts`，验证自动发现、外键与事务，旧迁移不变。（已通过24项基础测试和全仓typecheck；只在隔离测试库执行。）
- [x] 2.2 实施 IP-02 的历史别名、歧义报告和迁移fixture；运行 `pnpm exec vitest run packages/adapters/test/materials/migration.test.ts`，验证旧ID、段、批准及私有权限保留，无法唯一绑定的解析不选latest代替。（000067合成旧库升级至000071，5项测试通过；保留旧分类及原批准引用，不代表真实业务验收。）

## 3. 公共资格与工件边界

- [x] 3.1 实施 IP-03 的独立公共读/维护资格及系统范围判权；运行 `pnpm exec vitest run packages/adapters/test/auth/local-identity-project-authorization.test.ts`，验证普通业务维护者可维护公共库但不能读取工程私有资料，撤权即时约束后续行动。（账号授权与公共维护相关34项通过；默认读、指定范围、撤销维护、私有隔离及冻结决定复验均覆盖。）
- [x] 3.2 实施 IP-03 的原件工件归属及派生访问；运行 `pnpm exec vitest run packages/adapters/test/artifacts`，验证同Hash不合并业务授权，共享摘要不开放受限原件。（2文件46项通过；C04写入/父证据继承/精确读取/快照/备份校验/远程传输支持V1与真实V2联合，旧证据排序和摘要保持。core工件21项通过；资料发布已用V2文件证据回归，C16修订及读取沿common唯一联合。）
- [x] 3.3 实施 IP-03 的系统命名空间事务、回执与审计；运行 `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts`，验证公共动作回滚和幂等且不创建伪工程。（基础24项通过；materials真实C04登记测试同时验证公共动作幂等、异载荷冲突、审计故障全回滚及工程表保持为空。）

## 4. 资料目录与工程采用

- [x] 4.1 实施 IP-04 的materials目录、原件/信息修订和精确读取端口；运行 `pnpm exec vitest run packages/core/test/materials.test.ts packages/adapters/test/materials/postgres-material-store.test.ts`，验证公共资料独立于工程且同资料项相同文件不新增原件版次。（12项通过；分页绑定归属/过滤、逐项权限过滤、默认文件名、同Hash复用、元数据独立修订、幂等及审计回滚均覆盖；全仓typecheck通过。）
- [x] 4.2 实施 IP-04 的整版采用、预置与显式共享协调；运行 `pnpm exec vitest run packages/adapters/test/materials/postgres-material-store.test.ts`，验证两个工程共用一个公共原件、采用关系独立、新公共版本不自动升级工程；公共资料的无工程人工确认和共享发布事务在9.1/9.2闭合。（2026-11-13资料/监测PG两文件29项、完整资料部署6项通过；真实共享来源及双资格、独立脱敏原件、C07/C16确认、跨天重投、来源撤回与审计失败恢复均取证。资料、发布及权限为真实隔离PG/C04/C06/C03，业务内容及模型为合成；共享UI与真实浏览器验收仍由11/12/14项承担。）

## 5. 登记、解析与历史阅读

- [x] 5.1 实施 IP-05 的来源登记/上传/后台解析身份解耦；运行 `pnpm exec vitest run packages/core/test/engineering-data/context-source.test.ts packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts packages/adapters/test/engineering-data/context-source/source-import-service.test.ts`，验证草稿正式绑定不重解析、重试不新增资料版本。（规定3文件与资料契约合并回归4文件87项通过；新增草稿成功后正式提交/重投复用正文测试，MinerU协议及文档reader/部署整理3文件37项通过。正式revise-source复用materials信息修订，固定expectedRevision，仅编辑名称/固定分类/来源信息；真实HTTP验证只追加信息、同原件/解析/正文、精确信息历史、陈旧拒绝、重投及新名称搜索。部署入口完整98项、HTTP/契约/前端3文件96项、工程工作台10项通过。公共上传入口按11.1/11.2交付，不以本项替代实机验收。）
- [x] 5.2 实施 IP-05 的精确成果reader、多格式转换绑定与当前投影；运行 `pnpm exec vitest run packages/core/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/context-source/source-document-reader.test.ts`，验证历史段定位、旧请求晚完成不覆盖新成果、失败仍能读原件及原成功成果。（上述3文件55项通过；真实PostgreSQL工程登记48项、工程工作台10项通过，另覆盖同原件二次解析/失败保留、精确旧成果/旧段、重解析后旧评估证据、当前段数；materials晚完成排序7项通过；全仓typecheck通过。）
- [x] 5.3 实施 IP-05 的公共转换输入、JSON-LD V2 正文与段清单、共用解析/规范化及既有解析台账复用；运行 `pnpm exec vitest run packages/core/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/document-conversion.test.ts packages/adapters/test/materials/postgres-material-store.test.ts`，验证空工程下原生 CSV/XLSX 真实解析且工程、空间与成员登记保持为空，同原件两次解析成果独立、晚完成与失败不覆盖当前成功投影，同 Hash 重解析不产生新版资料，历史 V1 工件与旧段链接仍可读，合成简略结果不得冒充正式正文。（规定路径并入9文件174项回归通过；空库TXT/CSV/XLSX经真实C04/C06/C03，旧请求受控晚完成、新请求失败、完成审计故障回滚及原键重试均取证。共用原生及MinerU算法，MinerU公共请求使用真实绑定并经合成协议回归；正式宿主解析后发布使用实际V2段证据，不以合成简略JSON冒充正文。旧reader另4项通过。未调用真实MinerU或执行UI验收。）

## 6. 三类监测交付共用登记链

- [x] 6.1 实施 IP-06 的文件理解结果向标准观测转换，冻结实际解析成果；运行 `pnpm exec vitest run packages/core/test/engineering-data/source-ingestion.test.ts packages/adapters/test/engineering-data/source-ingestion/service.test.ts`，验证服务端按已确认方案读取文件，不接收替代性的客户端完整表。（整理service与core回归通过；prepared文件工作台20项通过，保存原始值、修正、基准及精确解析，调用统一交付入口。）
- [x] 6.2 实施 IP-06 的手工/接口/文件统一批次入口及来源回执；运行 `pnpm exec vitest run packages/core/test/engineering-data/monitoring.test.ts packages/adapters/test/engineering-data/monitoring`，验证同值规范量一致、非文件真实来源、序列幂等、冲突保留及追加更正。（C14真实PostgreSQL13项通过；同值三来源、上游键重投、异载荷、跨旧批次更正、序列部分成功、审计回滚/重试、撤权、冲突阻断及旧快照均已取证。正式HTTP/宿主与手工页面分别归11/12，不代表实机完成。）

## 7. 规则结构、求值与覆盖

- [x] 7.1 实施 IP-07 的分型规则目录、受限AST、量纲及既有评分引用；运行 `pnpm exec vitest run packages/core/test/project-rules.test.ts packages/core/test/scoring-rules/scoring-rules.test.ts`，验证端点唯一评分、除零/未知方法显式返回问题且不复制评分算法。（2文件62项通过；C19评分正文、阈值和等级校验复用原模块。草稿评分候选使用真实条款定位，正式文档只含发布引用；C19精确读取与集中发布的真实PostgreSQL回归通过。编制Worker/正式宿主和业务消费分别归IP-08～IP-12，不以此代替实机验收。）
- [x] 7.2 实施 IP-07 的条款覆盖、人工核查及范围就绪；运行 `pnpm exec vitest run packages/core/test/project-rules.test.ts`，验证缺值不等于不适用、A可发布时B仍明确待准备，适用强制条款不能任意排除。（核心19项通过，与C19评分及资料契约合并3文件64项通过；清单精确引用、基线修订理由、逐条覆盖及范围隔离、定义可发布和精确运行核查分别验证。数据库/工作流/HTTP/UI接线仍归IP-08～IP-12，不以此代替实机验收。）

## 8. 编制会话与有界Agent

- [x] 8.1 实施 IP-08 的不可变草稿、反馈、预期修订及来源清单持久化；运行 `pnpm exec vitest run packages/adapters/test/project-rules/postgres-project-rule-store.test.ts`，验证并发意见不丢失、陈旧确认拒绝及失败保留有效草稿。（真实PostgreSQL11项通过，包含实际C04/C06/C03、C08完成/失败任务和C30登记运行；冻结清单/反馈/草稿/条款与评分候选工件均精确保存，失败保留currentDraft，审计失败回滚，原键重投幂等。编制图失败收口、跨任务上下文和正式宿主仍按8.2/8.3/11.2实施。）
- [x] 8.2 实施 IP-08 的真实编制workflow run、薄LangGraph及C08组合；运行 `pnpm exec vitest run apps/worker/test/project-rules/runtime.test.ts packages/adapters/test/deployment/policies-readers.test.ts`，验证parentRunRef可查询真实run、恢复不重复已成立动作，Agent只产候选及领域增量，目录策略只引用唯一Schema且图版本来自该策略、预算只按已批准成员解析。（Worker 22项与策略目录40项通过；真实PostgreSQL部署组合2项验证实际C08启动、C30等待登记、原PostgresSaver持久化、终止失败续办及重投不重建任务/预算；基础checkpoint聚焦2项验证run/thread/图版本及非法写拒绝。未配置编制时不注册空任务，正式页面与模型验收仍归11/12/14。）
- [x] 8.3 实施 IP-08 的跨任务上下文及只读资料工具；运行 `pnpm exec vitest run packages/core/test/agent-runtime packages/adapters/test/agent-runtime apps/worker/test/project-rules`，验证用户新修订续接草稿/反馈，原任务消耗不重置，既有turn、累计token和loop保护保持。（4文件68项通过；统一runner与编制组合2文件64项通过，覆盖旧消息顺序、长历史经原projectAgentContext压缩及预算保护。服务端按会话精确冻结前一次任务，独立保留有效草稿；正式部署组合真实PostgreSQL2项验证失败后用户新请求携前任务并读回持久历史，旧任务消耗不变。文件工具复用受权材料读取器和精确解析，仅按冻结来源分页读取；正式HTTP/UI与真实模型验收仍归后续任务。）

## 9. 确认发布与来源影响

- [x] 9.1 实施 IP-09 的OwnerScope/type/subjectKey及公共发布/预置批准；运行 `pnpm exec vitest run packages/adapters/test/review-audit packages/adapters/test/knowledge-governance packages/adapters/test/materials/postgres-material-store.test.ts`，验证空工程/无workflow公共维护者确认、精确人工决定、预置与人工来源分离、多份公共资料可分别发布，且工程采用不被预置代替。（5文件102项通过；公共确认/可见范围修订/撤回及外部批准均实际经过C03/C04/C06/C07/C16，解析输入明确为合成登记成果；发布、审计和Outbox故障全回滚。全仓typecheck通过；批量预置包导入仍归13.1。）
- [x] 9.2 实施 IP-09 的精确批次确认与原子发布；运行 `pnpm exec vitest run packages/adapters/test/project-rules packages/adapters/test/scoring-rules packages/adapters/test/review-audit packages/adapters/test/knowledge-governance`，验证取消零写入、陈旧拒绝、C07/C16共享PostgreSQL事务故障全回滚，同一工程负责人可编制并确认而不强制双人审批。（6文件138项通过；正式基线在请求时冻结、确认事务锁内重验，C07/C19/C16及依赖/审计/Outbox共享原事务。真实PostgreSQL覆盖首次、连续两次评分修订、保留其他成员与原来源、仅改工程规则不重发评分、陈旧确认不变原任务/预算、晚期故障无半发布及原键重投；用户仅在一次集中确认中发布，未选草稿不能直接运行。正式页面取消行为仍在IP-11逐步核验，不以工程测试代替实机验收。）
- [x] 9.3 实施 IP-01/IP-02/IP-04/IP-09 的来源契约与000072增量：加入placement、精确解析纠错、服务端`catalogRevision`、实际输入成员索引及幂等影响事项；运行 `pnpm exec vitest run packages/adapters/test/project-rules packages/adapters/test/materials/postgres-material-store.test.ts apps/worker/test/project-rules packages/adapters/test/deployment/config-operations.test.ts`，验证无非直接依赖成员遗漏，选中但无规则引用成员移除、空间移入/移出、同Hash普通重解析不阻断而显式纠错只影响精确旧解析、无关参考不暂停，三级严重性、事务失败回滚、分页/重复/晚到事件及新发布按覆盖解决均成立。（规定回归与唯一契约合并5文件92项通过；规则PostgreSQL14项含实际非空选中成员精确索引、无规则引用的移除/纠错、A/B→B/C移动，以及A发布后B待办保持。多范围投影种子明确为合成索引，维护、权限及消费事务真实；不代表最终UI或模型验收。该子项迁移为000072，后续IP-10经批准继续000073。）

## 10. 检索与业务消费者

2026-11-11已批准`../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-context-binding-supplement.md`，10.1～10.4及11/12相关调用方沿V2真实subject/空间context、逐规则targetRef核查及V1/V2联合实现；1.2/5/7原任务已完成证据保留，新契约与C11读取冻结的追加验收归10.2/10.3。复用原contracts/core/project-rules、PG规则/工程上下文和识别/Worker/部署测试，必须证明A/B适用性独立、不同对象核查、错空间/时点拒绝、只读资格冻结、恢复不换依据或重置预算与V1历史，批准不代表任务完成。

2026-11-11补案基础实施：contracts已唯一声明真实subject/target、V2运行上下文/必需清单/核查与V1/V2联合；核心按实际对象和空间分别选择全部适用成员及核查，缺失/歧义目标只在该context报告`target-binding-required`，保留真实清单，不构造假target。Postgres准备/读取沿同一联合，V2清单核对实际context；C21及宿主来源门禁按当前工作项的节点/模型发布/精确空间筛选，父工件仅带消费context清单，I1窄端口已传实际工序模型引用。C11新增内部`freezeApplicabilitySnapshot`，以当前读取资格冻结精确修订，复用原派生、快照表、事务和审计；新授权下同业务键可重放，工程/空间修订不变。已取得契约/规则43项、核心识别上下文/图72项、规则PG14项、C11 PG49项与核心上下文13项、部署2文件20项证据。正式I1宿主生产者仍未注入，人工核查写入/显式恢复、C22最终门禁、RA与UI仍待接线；10.1～10.4不勾选。

2026-11-11已批准补案的阶段回归：C21完整必需规则、C22真实证据及C04父引用传递、C24 V2往返、Worker与正式部署合并10文件373项通过（串行、隔离测试库）；前端API映射26项、契约/核心4文件135项另通过。V2模型请求与嵌入/向量工件使用真实上下文或已校验候选工件，撤权/工程根拒绝均在调用前收口，公共证据经生成→校验→分组合并仍保留原件/解析/定位。模型完整规则投影使用原一次调用及原预算；缺真实上下文工件的V2请求生成前拒绝。当前23/41，10.1/10.2仍缺正式I1冻结宿主、规则断言确定性消费及最终提交门禁，不据本组回归提前勾选。

2026-11-11已批准候选真实证据消费清单补入10.2：新增验证`pnpm exec vitest run packages/core/test/identification/candidate-finalization.test.ts packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts apps/worker/test/identification/candidate-finalization/runtime.test.ts`，核对V2原件/解析/定位完整进入原候选收口，旧V1和预算保持；清单采纳不代表功能验收完成。

2026-11-11已批准的正式识别输入冻结清单补入10.1/10.2：在原验证外运行`pnpm exec vitest run packages/core/test/identification/graph.test.ts packages/adapters/test/identification/graph/postgres-identification-graph-adapter.test.ts packages/core/test/identification/context.test.ts apps/worker/test/identification/graph/runtime.test.ts`，确认准备/恢复固定同一检索成员与正式规则，公共新版不扩张旧运行，V1历史保持；仅清单批准不代表本节完成。

- [x] 10.1 实施 IP-01/IP-02/IP-09/IP-10 的V2公共/工程知识和原文成员、共享collection及000073、独立索引事件与同范围双路召回；运行 `pnpm exec vitest run packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval apps/worker/test/retrieval packages/core/test/identification-knowledge.test.ts packages/adapters/test/identification-knowledge apps/worker/test/identification-knowledge packages/adapters/test/identification/context/postgres-knowledge-retrieval-read.test.ts`，验证公共向量不逐工程复制、同一可见集合过滤两路及原RRF、原文无需提炼或采用、撤回不等索引消费、V2只删指定代际点和V1历史重放；真实Qdrant质量/性能不以mock替代。（2026-11-13规定13文件324项中323项首轮通过；C17组合的旧DB替身缺innerJoin已修复，补业务错误码断言并移除内部SQL表名断言后该文件14项通过，其余12文件310项结果有效。真实Qdrant固定向量质量及共享集合回收包含在规定回归；实际embedding的公共发布/双索引宿主证据沿11.4保留。固定合成语料与质量基准不代表甲方语义质量或真实业务LLM验收；正式RI/RA和事实整链继续由10.2/10.3/10.6承担。）
- [x] 10.2 实施 IP-10 的唯一正式规则快照/读取、V2 RI上下文信封、完整必需规则与候选约束；运行 `pnpm exec vitest run packages/core/test/identification/context.test.ts packages/adapters/test/identification/context/postgres-identification-context-adapter.test.ts apps/worker/test/identification/graph/runtime.test.ts packages/adapters/test/project-rules`，验证逐范围精确发布、多覆盖定义不猜latest、低排名强制要求完整参与、五项语义及旧V1保持，撤回/纠错登记后即使impact延迟仍阻断受影响正式提交。（2026-11-13规定路径与10.3合并7文件145项通过；V2完整规则/真实subject空间、原核查与事实等待恢复、候选约束和登记来源失效沿唯一模块消费。正式资料宿主6文件158项另通过，含真实PG/C04/C06/C30与I1冻结；后继终态窄读和候选正式提交的来源门禁沿10.4及既有C22证据保留。模型与业务输入为合成，不把自动化组件证据记为D-19人工实机。）
- [x] 10.3 实施 IP-10 的评估规则、人工核查及冻结评分接线；运行 `pnpm exec vitest run packages/adapters/test/risk-assessment/production-assessment-basis.test.ts apps/worker/test/assessment/runtime.test.ts`，验证所有需模型判断指标同任务、原P/C/矩阵计算不变、缺核查结果只阻断依赖范围。（2026-11-13与10.2规定组合7文件145项、完整C25 PostgreSQL53项及宿主6文件158项通过；V3固定自身规则及原评分依据，真实风险事件不伪造工序节点，核查与事实分别接纳，失败/检查点恢复不消费预写，原P/C/矩阵及同一评分任务保持。组合存在重叠，不累计总数；真实LLM和逐步实机由14.2另验。）
- [x] 10.4 实施 IP-10 的处置/校准/报告及跨阶段历史链；运行 `pnpm exec vitest run packages/adapters/test/recommendation packages/adapters/test/calibration apps/worker/test/risk-flow/runtime.test.ts`，验证原三项处置约束、校准不绕过工程规则修订，历史报告保留实际依据且不泄露受限正文。（2026-11-13规定路径合并报告投影、RI终态读取、C19与工程规则PG共7文件196项通过；C25完整53项、部署/核心/契约/Web7文件241项另通过。多预警保留各自评估终态的精确依据，未接纳预写不消费；处置冲突进入原复核、撤权不产正式建议。校准保留原依据，评分发布/回滚与审计/Outbox同事务，精确旧依赖产生待修订影响，新准备直接核对生效发布，普通新版不改在途。报告六类事实只沿自身上游链读取并标记原依据状态，不输出受限正文。业务与模型输入、部分窄读为明确合成，真实PG/C04/C07/C03；不替代D-19真实模型和人工实机验收。16GiB全仓构建/类型、lint、依赖边界与OpenSpec strict通过。）
- [x] 10.5 实施 IP-10 的公共原文索引成员按唯一 V1/V2 正文联合精确读取；运行 `pnpm exec vitest run packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval apps/worker/test/retrieval`，验证公开正文、资料段、表格与邻块均来自同一精确解析成果，不以 current/latest 替代历史，也不跨成果或跨权限读取。（2026-11-11规定8文件232项通过；实际资料/部署2文件19项通过，公共CSV经真实C04解析、发布、双索引激活后，由无公共维护资格的风险管理员冻结清单。V1/V2共用精确正文读取，表格原文及定位沿原解析；不代表正式I1/RI/RA接线或UI验收完成。）

2026-11-11提交`38401fc`后继续10.1/10.2：`RetrievalFrozenFactReaderV2.freezeVisibleMembers`按当前active代际和实际读取资格保存有界清单，后续重读不因新获权扩大范围，撤回、撤权和缺成员仍拒绝。真实宿主回归发现并修复C04系统公共清单的工程侧读取和公共解析派生工件回读：当前维护资格可使用实际登记派生物，普通读取仅接受由可读成功解析派生的内容，诊断不进入公共集合；全部来源要求继续由C04校验。相关C04场景1项、权限/部署入口2文件134项通过。全仓16GiB类型检查、相关lint/format、依赖边界及OpenSpec strict通过。多空间适用性与逐规则核查对象缺口已写入`../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-context-binding-supplement.md`待确认，正式I1尚未注入，10.1/10.2保持未完成；本段不增加新的审批、预算或迁移。

最终合并回归：契约、核心规则、识别上下文/图及Worker真实LangGraph/PostgreSQL检查点5文件166项通过；加上规则PG14项、C11两文件62项与部署两文件20项，本阶段10文件262项通过。全仓16GiB类型检查、相关lint/format、依赖边界、OpenSpec strict与diff检查通过；未再次提交、未创建verification或归档，未进行本轮实机UI验收。

- [x] 10.5 实施 IP-15 唯一运行输入绑定、事实来源/候选/确认及确定性接纳/求值；运行 `pnpm exec vitest run packages/contracts/test/material-domain.test.ts packages/core/test/project-rules-runtime-facts.test.ts packages/core/test/project-rules.test.ts`，验证实测/原文陈述/估计分别标识，类型/单位/时空和冲突封闭失败，未知不等于不适用，安全条件不满足形成风险证据而不误阻识别。（2026-11-12规定3文件55项通过，纳入7文件95项合并回归；接纳绑定实际任务、候选、校验和C07决定，人工修订保留原候选且登记观测不能改值。安全断言与候选合法性分开求值，缺项/冲突/旧声明缺语义保持pending。仅完成唯一契约和核心确定性组件，正式RI/RA运行消费、宿主及UI仍由10.6/10.7和10.2/10.3承担。）
- [x] 10.6 实施 IP-15 的 C08 `rule-fact-extraction`、真实来源工具与 C07 确认、C24/RA 等待恢复；运行 `pnpm exec vitest run packages/adapters/test/project-rules/runtime-facts.test.ts apps/worker/test/project-rules/fact-runtime.test.ts apps/worker/test/identification/graph/runtime.test.ts apps/worker/test/assessment/runtime.test.ts`，验证同任务/原上下文/原预算、精确事实接纳、缺项只阻相关范围、审计/确认失败无部分成功且残留预写不消费，不逐输入创建任务。（2026-11-13规定4文件97项通过；真实C08/C04/C07处理批准、打回和部分事实补充，原任务保留已耗预算；C24/RA参数化回归覆盖正常、接纳事务失败、提交后checkpoint失败及原键恢复，只消费已提交游标引用。来源工具的真实解析正文、正式部署冻结来源与缺配置证据沿完整material-domain8项保留。模型/部分授权和业务输入使用明确合成夹具，真实LLM、完整UI及D-19人工验收分别由10.7/12/14.2承担。）
- [x] 10.7 实施 IP-15 独立部署策略、正式 HTTP 和原业务 UI 的事实提取/原文联动/批量复核；扩展 `scripts/deployment/composition.test.mjs`、`scripts/deployment/material-domain.test.mjs`、`apps/api/test/http-shell.test.ts`、`apps/web/test/project-rule-compilation.test.tsx` 与原运行/审阅页面测试，验证未配置明确未就绪、当前权限、取消不写成功及完整追溯；真实 LLM 与合成候选分别记录。（2026-11-14 已批准事实复核续办补案 A 实施：原恢复命令由服务端读取真实 C07 决定并保存凭据，在原 C03 事务比较版本与精确等待、原子排队；凭据按真实父工件重新取得当前工程/资料资格。事实 Worker/C08 PG 30项、Web/HTTP/core组合195项、规定宿主6文件158项通过；三个真实浏览器聚焦场景零重试通过，覆盖原文批量修订、取消零写、批准零新增模型用量、打回及缺项沿同任务/预算续办。模型候选及部分业务输入为明确合成，不替代14.2真实模型和逐步人工验收。）

2026-11-12续办10.6/10.7（补案§10～12）：部分事实保存真实C04集合并在原C08任务等待补充，显式恢复凭据与pending同C03事务登记；Worker追加原上下文、沿原预算下一turn形成后继集合，不把缺项任务提前completed。恢复命令成功排队返回原agentTaskRef，保留已有结果响应。C08 PG adapter26项通过，含等待/补充凭据/租约/预算的审计故障回滚与同键重放；事实Worker/adapter、通用runner、core C08和HTTP共6文件156项通过（该次事实核心为11项，后续新增绑定场景另记，不叠加重计）。类型化runtimeBinding与唯一manifest准备新增5个场景后，规定契约/事实核心/工程规则3文件60项通过；正式来源目录按同一来源选择规则过滤，部署composition30项通过。图、任务和正式宿主仍须后续接纳/恢复与RA/UI证据，10.6/10.7不勾选。

## 11. 正式HTTP与宿主组合

- [x] 11.4 实施2026-11-11已批准公共检索宿主补案（IP-10/IP-12）：独立公共策略、V2部署数据集/质量报告、精确材料授权读取及模型/工件/Outbox传递；运行`pnpm exec vitest run packages/core/test/model.test.ts packages/adapters/test/model/llamacpp-model-gateway.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/adapters/test/deployment/policies-readers.test.ts scripts/deployment/quality-gate.test.mjs scripts/deployment/entrypoints.test.mjs`，验证无工程公共权限、独立索引回执、真实固定基准/本代完整性、错配置/撤权/报告失败不就绪，V1保持；不改阈值、模型或预算、不要求逐文件标注。（规定7文件273项、Worker27项通过；正式材料宿主3项通过，末次与quality/entrypoints合并3文件125项通过。另在隔离库以真实C03/C04/C06、Qdrant1.19.0及本机qwen3-embedding:4b完成公共发布事件→双索引→质量报告→active→重投回执，正文仅嵌入一次、两个真实模型响应均写C04；4成员/1条合成查询、预热5次后20次查询p95约53.94ms，不代表代表性业务语义质量。全仓typecheck、相关lint/format、deps和OpenSpec strict通过。实际证据见../../../artifacts/reorganize-materials-and-governed-project-rules/public-retrieval-host-supplement.md；C21冻结、正式RI/RA消费及UI仍由10/12/14后续任务承担。）

- [x] 11.1 实施 IP-12 的D-15正式路由、OpenAPI及类型化命令查询；运行 `pnpm exec vitest run apps/api/test/http-shell.test.ts`，验证无工程公共入口、当前会话权限、placement/解析纠错的预期修订与实际范围、影响分页、标准监测提交/查询回执及同id异载荷冲突。（2026-11-13 HTTP shell 与宿主组合6文件225项通过；空白安装真实HTTP聚焦1项通过/107项跳过，完整资料宿主8项通过。公共/工程路径和当前主体服务端解析，维护写入复用原事务，前端单次确认后取得真实回执；工程解析/纠错浏览器1项及手工/接口监测浏览器1项另通过。合成业务输入、真实PG/C04/C06，不代表真实模型或D-19人工验收。）
- [x] 11.2 实施 IP-12 的基础/完整宿主、编制Worker与browser fixture接线；运行 `pnpm exec vitest run scripts/deployment/composition.test.mjs scripts/deployment/source-ingestion.test.mjs scripts/deployment/risk-flow-composition.test.mjs scripts/deployment/assessment-composition.test.mjs scripts/deployment/material-domain.test.mjs packages/adapters/test/deployment/policies-readers.test.ts`，验证无模型或编制策略时仍可维护原件、编制能力独立未就绪，完整策略才注册独立任务并校验模型能力/共享定义，配置不完整拒绝且不假fallback，真实PostgreSQL checkpoint绑定实际run/thread/graphVersion。（2026-11-14规定6文件158项通过；正式宿主与浏览器 C08 均注入同一真实 C07，浏览器工件写入复用正式当前资格包装。编制、事实批准/打回/部分输入的真实HTTP/PG/生产Web取证已闭合；合成模型及来源边界沿10.7记录。独立空库 administration-api 已正式初始化至000074，账号维护和无工程原生资料接入实际取证成立；逐步用户验收状态以acceptance-checklist为准，本项不代替14.2。）
- [x] 11.3 实施 IP-12 的公共上传/解析归属解析与 V1/V2 正式读取；运行 `pnpm exec vitest run apps/api/test/http-shell.test.ts scripts/deployment/material-domain.test.mjs`，验证无工程公共入口按路由解析 owner，解析、审计、工件写入或完成登记失败不产生成功业务回执，公共资料段与表格按精确解析分页且不新增审批端点。（2026-11-13上述HTTP与完整资料宿主回归通过；公共上传浏览器1项通过，真实TXT/CSV/XLSX原生解析与PG材料18项补充失败/重试/撤权证据沿原测试保存。系统归属不建伪工程，V1/V2按同一精确正文映射，失败保留旧成功成果且不登记对应成功阶段。真实MinerU及人工实机另验。）

## 12. 现有产品UI内交付

- [x] 12.1 实施 IP-11 的资料列表/阅读器接缝、公共资料中心及工程采用入口；运行 `pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`，验证无工程可进公共库、单击选中阅读、原件/解析历史及返回位置保持；工程资料可显式登记实际范围/状态/理由与精确解析纠错，影响按三级状态分页显示且普通重解析不出现纠错入口结果。（2026-11-13最终规定4文件73项通过，Web合并8文件177项另通过；无工程公共上传/精确原件与正文、规范发布/采用/撤回/历史、工程资料实际范围/理由、精确解析纠错及刷新定位的真实HTTP浏览器证据沿本任务续接记录保留。三级影响沿原编制读取分页展示，普通重解析与显式纠错分开。自动化使用隔离合成业务输入，不替代14.2逐步人工实机；编制与事实复核的浏览器缺口仍由12.2/10.7/11.2承担。）
- [x] 12.2 实施 IP-11 的规则正文/覆盖/来源/差异和RightDock真实对话；运行 `pnpm exec vitest run apps/web/test/project-rule-compilation.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/api-client-openapi.test.ts`，验证反馈绑定精确会话、陈旧草稿可定位、确认显示范围且取消不写入。（2026-11-14规定3文件91项及真实HTTP/PG/生产Web浏览器1项通过。C08真实执行合成模型形成ready草稿；来源/覆盖/差异、RightDock反馈精确会话、取消保存保留输入、续编、历史草稿禁发与发布确认取消零写均验证。修复编制启动的基线输入资格冻结和成功提示提前消失；宿主6文件158项通过。事实复核浏览器仍由10.7/11.2承担，真实LLM与逐步人工实机仍待14.2。）
- [x] 12.3 完成 IP-11 的三类监测及端到端浏览器交互；运行 `pnpm exec vitest run apps/web/test/source-ingestion.test.tsx` 和 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts`，验证拖放/批量/默认名称/一级分类、当前权限和真实HTTP导航；不以快照稿代替正式UI。（2026-11-13最终Web13项、上述两个浏览器文件加`--retries=0`全部32项通过，生产构建/真实HTTP/PG/C04/C06与合成业务/模型输入。整组首轮暴露并已修复：资料页先等真实导入入口再开启filechooser；文件与基准复用资料版本时，C14共用复验入口按精确引用去重，不触发C06唯一性校验失败，也不删除不同来源。现有PG标准交付用例加入同一文件的不同来源键，先红后绿；监测PG与工作台2文件33项通过，完整浏览器验证整理、真实原件、单位/基准、样本和快照终态。最终全仓16GiB类型检查、相关lint/format、依赖边界与diff通过。此项不代表编制/事实复核的浏览器接线或D-19人工实机完成。）
- [x] 12.4 实施 IP-11 的公共资料阅读器消费唯一 V1/V2 正文联合；运行 `pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx`，验证按精确解析显示真实段 ID、坐标、表格与邻块并保留解析历史，不出现伪工程/空间与占位正文。（2026-11-13两文件纳入资料UI4文件73项通过；公共无工程上传/原件/精确正文/刷新定位浏览器1项通过。正式reader同一V1/V2映射与API精确历史/表格证据沿11.3；未使用占位正文，MinerU真实输出与D-19仍未验。）

## 13. 升级、预置与有界性能

- [x] 13.1 实施 IP-13 的报告优先升级工具、预置包导入和初始化适配；将现有`config-operations.test.ts`最终迁移版本断言同步到000073，运行 `pnpm exec vitest run packages/adapters/test/deployment/config-operations.test.ts packages/adapters/test/materials/migration.test.ts scripts/deployment/material-domain.test.mjs`，验证隔离旧库副本、备份前置、旧目录/成员索引回填或待核对报告、再次升级及真实批准记录，000068～000072不被改写，原验收库不改动。（2026-11-13最终规定3文件44项通过，完整资料宿主9项含两项新资料/真实工件字节/精确V2解析/共用外部批准工件/原键重投，错字节或登记人先拒绝；升级默认报告、明确目标和耐久备份前置、旧000067副本、歧义保留及重复升级至000073均验证。预置解析正文为显式合成批准输入，权限/C03/C04/C16真实；CLI本地文件表与固定登记时间说明在acceptance-checklist，不以发布已有item代替导入，不宣称整包跨阶段原子或实机验收。历史迁移及原验收库未改动。）
- [x] 13.2 实施 IP-13 的混合资料/多解析历史基准及2026-11-13已批准有界补案A；追加仅索引000074，目录搜索与编制来源先限候选窗口再筛选，空页沿真实游标继续；运行 `pnpm exec vitest run packages/adapters/test/materials/material-domain-benchmark.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts`，记录p50/p95、查询/检查行，验证稀疏命中、空窗后有效来源、各影响过滤/pending/all及积压增长时工作量有界；复用迁移/升级、HTTP/Web/browser回归验证最终版本及空页翻页，不改旧迁移、原验收库或依赖。（2026-11-14：真实PG18基准5项、材料/规则/授权/Web5文件92项、迁移/初始化3文件59项、部署9项及空窗口浏览器1项通过。公共180→360项稀疏搜索检查103→103行；工程120→2120项成员223→154行，5000条placement历史后空窗155行且后窗有效；影响2700→7700含5000条已解决积压，四过滤待办均11行、全部均22行，10项页12次授权。首窗50条移除资料不截断正式prepare-session收集；最终迁移000074，旧迁移未改。全部为隔离合成数据，不代表真实模型或生产SLA。）

## 14. 文档、实机与最终核验

- [x] 14.1 实施 IP-14 的当前领域文档及逐步实机清单；运行 `git diff --check` 和 `openspec validate reorganize-materials-and-governed-project-rules --strict --no-interactive`；可观察检查：AGENTS/CONTEXT只描述当前实现事实，验收清单包含页面、动作、实际结果、用户核验、问题及证据。（2026-11-13已更新四类资料、原件/解析、采用/规则确认、共享与运行事实的当前约束及词汇；清单含隔离空库、旧库副本、真实/合成输入、共享隔离与逐步用户核验。所有实机步骤仍未执行；本项只完成文档和待填写清单，不代表14.2或verification完成。strict、diff及相关格式检查通过。）
- [ ] 14.2 执行 IP-14/D-19 的隔离空库逐步实机验收和旧库副本重放；可观察检查：公共维护→建工程→采用→多格式导入→原件/解析→编制/反馈/确认→识别/评估→手工/接口监测逐步真实操作，每一步汇报后等待用户核验，分别记录真实模型/解析与合成业务输入，不后台预填或自动记成功。
- [ ] 14.3 完成 IP-14 的最终回归与范围核验；依次运行 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`、`openspec validate reorganize-materials-and-governed-project-rules --strict --no-interactive`；最终角色核对各IP证据与实机未决事项后按CLI生成verification，未通过项如实保留，提交/归档仍依用户授权。

## 续接记录（2026-11-09）

### 2026-11-14 事实复核续办补案 A 实施及 A01

- 用户批准事实复核续办补案 A 后，已闭合 AG-MR05/AG-MS11～12、API-R06/API-S15 与 UI-MS07：类型化恢复只提交精确复核和任务版本，由服务端解析真实 C07 决定，沿原 C04/C03 保存凭据、核对等待并原子排队，当前工程/资料资格按实际父工件重取。原凭据和缺项补充分支保持；批准零新增模型，打回和补充保留同任务、上下文与预算。
- 最终 Worker/C08 PG 30项、Web/HTTP/core组合195项、11.2规定宿主6文件158项，以及三个事实续办浏览器聚焦场景零重试通过。共享任务界面保持成功提示直至关闭；精确引用、未决定/无权/陈旧/错复核拒绝、审计故障整体回滚及完成后原键重投已验证。详见[补案实施与证据](../../../artifacts/reorganize-materials-and-governed-project-rules/rule-fact-review-resume-supplement.md)。
- 浏览器整组暴露公共采用范围下拉框过窄，修复 MaterialLibraryPage 的控件宽度；监测测试助手移除自动收起假设，选中后显式 Escape，保留最终登记断言。两条原用例分别零重试通过，未扩大超时或依赖重试。最终类型、全仓lint、依赖及strict通过；全仓format仍为4个未改动旧问题。
- 10.7、11.2已勾选，整体42/44。14.2新建独立PG/工件根并正式初始化至000074，以无工程绑定 administration-api 和生产Web实际执行账号维护、公共TXT/CSV上传及原生解析、原件与解析正文/表格/历史读取；资料保留草稿。用户已核验的步骤及后续未决事项统一见[逐步验收记录](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)，不由自动化结果代替。监测同修订读取重复导航已修复，原用例连续三次零重试通过；最近全量仍为修正前36/37，最终全量归14.3。14.2/14.3保持未完成，未创建verification、提交、归档或操作原验收库。

### 2026-11-14 事实复核浏览器接线与续办缺口

- 事实浏览器夹具复用正式编制/发布、C17 精确准备读取器、C15 冻结资料、C04、C06、C08 与 C07，合成网关只生成明确标记的候选，原始响应实际保存为诊断工件。候选时间沿 Worker 实时时钟，业务观测保留原冻结时点；共用 runner 按任务类型路由，未增加抢同一队列的独立 runner。检索及部分父运行输入为显式合成，不将该用例称为完整 RI/RA 或真实 LLM 验收。
- 聚焦生产 Web/真实 HTTP 浏览器用例通过：冻结原文读取、两项批量修订、取消零写、成功提示关闭后切换修订、刷新后精确修订读取、取消决定及实际 C07 决定登记。发现并修复 ReviewDetailPage 将页面定位对象当作完整复核引用解析造成的白屏，改用服务端详情中的完整引用。证据：`/tmp/riskflow-facts-browser-canonical.log`；规定宿主/HTTP 7文件240项、Web 2文件48项通过，构建、类型检查、相关lint、依赖边界及strict通过。全仓format仍仅4个未改动文件的既有问题。
- 最终浏览器两文件零重试35项通过（6.2分钟，`/tmp/riskflow-facts-browser-full-final.log`），覆盖本轮事实复核及已有资料、编制、授权和审计流程。首轮34通过/1失败保留在`/tmp/riskflow-facts-browser-full.log`：采用用例命中隐藏的Ant Design下拉项而超时，改为当前可见下拉框后聚焦1项12秒通过，再完成最终整组；未扩大超时或依赖重试。当前C07决定后读回同一事实任务仍等待显式恢复，未误计为任务完成。
- C07 决定后 C08 仍为真实 waiting-user-confirmation；现有 Worker 用例由测试程序创建恢复凭据，尚不能证明普通用户界面可续办。已形成[事实复核续办补案](../../../artifacts/reorganize-materials-and-governed-project-rules/rule-fact-review-resume-supplement.md)，方案A新增原恢复命令的类型化复核引用及预期版本，由服务端沿实际决定创建凭据并沿原事务排队，待用户批准。未以夹具直接恢复冒充正式接线，10.7/11.2保持未完成，总进度40/44；14.2/14.3仍待后续。未提交、归档、创建verification或操作原验收库。

### 2026-11-13 维护读取补案收口与后继依据实施

- 本轮最终进度38/44：收口10.2/10.3/10.4/12.1/12.3。最后浏览器两文件零重试32项通过（5.2分钟），替代此前首轮1失败/1重试通过/30通过的结果。监测失败根因为文件来源与基准来源重叠时，内部拼接的requestedSourceVersionRefs重复；在原C14共用复验入口按精确版本去重，当前权限与全部来源仍复验。现有真实PG用例先红后绿、PG/工作台33项及最终浏览器均通过，临时诊断已移除；最终全仓类型检查、增量adapter编译和相关lint/format、依赖、strict、diff通过。全仓format仍只有下述4个未改动文件的既有问题。
- 剩余10.7/11.2/12.2还需工程编制与事实复核的真实浏览器fixture接线和交互证据，不能仅凭现有宿主158项、Web177项通过勾选。13.2的新迁移/窗口行为补案待批准；14.2真实模型/解析与逐步用户核验、14.3最终verification保持未完成。未提交、归档、修改旧迁移或操作原验收库。

- 本轮最终规定回归：后继依据7文件196项、RI/RA7文件145项、宿主6文件158项、Web8文件177项通过；C25完整53项及部署/核心/契约/Web7文件241项另通过，组合有重叠。10.2/10.3/10.4按已实现行为和证据收口。15个本change文件已用内置补丁工具统一格式；全仓format仍仅有4个未改动文件的既有问题：response-lifecycle adapter、context-source/source-processing、scoring-rules fixture、response-model-step测试，未顺手改动。
- 工程成员读取改用逐资料最新placement及逐分类keyset合并；最终真实PG基准4项通过，120→320项时检查行153→153、1次SQL往返，另覆盖最新移除/移出/恢复不借旧修订。此前材料/授权3文件52项通过；新增placement断言初次因夹具数组未按JSONB写入失败，已修复后完整4项通过。13.2仍不勾选：同范围影响积压仍扫描525行，精确发布过滤540行，稀疏名称搜索尚未有界。拟新增迁移和窗口行为见[资料查询有界补案A](../../../artifacts/reorganize-materials-and-governed-project-rules/material-query-bounds-supplement.md)，待用户批准；未改旧迁移或原验收库。
- 浏览器整组32项执行中发现资料页标题先于权限/空间加载完成，原用例在导入入口出现前即开启15秒filechooser等待；已改为先等待真实入口可见，再启动文件选择，待最终复跑结果。不得将重试通过自动记为首轮全部通过。

- 后继依据补案A已获用户批准并同步design、implementation-plan及MC/RESP/CAL规格，唯一依据、评分发布影响与后继读取已按10.4回归收口。公共资料浏览器新增发布→业务账号采用→撤回→精确旧修订整链1项通过，账号维护资格浏览器1项通过；MaterialLibrary成功回执关闭后再刷新/关闭弹窗，参考资料不提供规范采用。Web全14文件236项通过。
- IP-13预置包工具及共用批准工件资格已完成，最终16GiB构建、规定升级3文件44项、发布示例15项及聚焦加载1项通过；仅隔离合成输入。无分类目录改为已有分类索引逐类keyset/limit再合并，辅助基准4项及materials PG18项通过；修正扫描计量后公共180→360的实际检查行保持52，p95约494.6→478.0ms，单页仍351次SQL。成员扫描221→421、同范围积压525和稀疏搜索尚未闭合，13.2保持未勾。先前扫描数据漏计过滤丢弃行，不用于前后性能改善结论。

- 已批准的维护读取补案完成三个文件的唯一Schema、精确来源映射、解析历史和规则引用窄读；真实PG reader11项通过。统一构建发现漏导入 MaterialOriginalV1 类型并已修复，16GiB全仓构建最终通过，相关lint/format、strict及diff通过。
- 工程重解析使用原source-processing命令：已解析事实保留，格式/服务满足时允许重新解析，缺服务仍阻断。真实空库HTTP聚焦1项通过/107跳过；工程资料浏览器完整1项通过，包含原件、表格、精确历史刷新、范围取消零写/确认、同原件重新解析和显式旧解析→更正解析纠错。浏览器按实际解析ID选择，不假设历史顺序。
- 宿主/API6文件225项、资料UI4文件73项、规定评估2文件34项通过；与前文组合存在重叠，不叠加总数。来源准备与资料正式宿主完整8项最终通过，前文“完整重跑中”已闭合。上述均隔离合成业务输入，未登记为D-19人工实机成功。
- 评估输入PG51项及事实/RI/RA规定4文件97项另通过，10.6据实际运行与恢复证据收口。发布示例清单由000065同步000073，现有加载测试聚焦1项通过/122项跳过；旧迁移与旧版本拒绝用例保持。
- 资料基准3项及原授权30项通过；公共180→360、工程120→320、每原件4解析、影响200→2200的实测已完成。公共目录页50条351次SQL往返、p95约405.9→458.8ms；影响页10条11次SQL及12次授权复验、无关范围增长时扫描25行保持。小表公共扫描180→360、同范围积压扫描25→525仍有待核对，13.2不勾选，正在既有索引/分类分页接缝修复；不把这些合成测量当生产SLA。
- 后继处置/校准/报告缺精确规则与终态核查/事实引用，评分发布缺来源影响事件，已落稿[后继规则依据补案A](../../../artifacts/reorganize-materials-and-governed-project-rules/downstream-rule-basis-supplement.md)并请求用户批准。批准前不增加这些公开载荷。预置包CLI、完整编制浏览器接线、真实模型/人工实机与最终verification仍未完成；未提交或归档。

### 2026-11-13 来源准备、工程维护读取与监测 UI 续接

- 用户已批准[工程编制来源准备补案 A](../../../artifacts/reorganize-materials-and-governed-project-rules/rule-compilation-selection-input-supplement.md)及[工程资料维护读取补案 A](../../../artifacts/reorganize-materials-and-governed-project-rules/project-material-maintenance-read-supplement.md)，后者已同步 design、IP-05/IP-11/IP-12 和 DW-MR02/DW-MS02。工程 metadata 返回真实资料/原件/placement，parses 与 rule-usage 固定精确来源分页；规则引用由独立窄读消费原成员/依赖索引并复验实际空间，未配置及缺映射返回业务未就绪。原阅读器接实际范围/状态/理由、精确解析历史和纠错前引用预览，不要求用户输入内部引用。
- 公共维护资格账号 UI、工程采用列表/历史/撤回、手工/接口监测入口已落盘；公共资料浏览器验证无工程上传取消零写、确认后真实原生解析、原件及精确正文与刷新定位。工程资料浏览器验证取消导入、批量自动解析、原件/表格、信息修订不新增原件版本、精确解析刷新定位及范围修订确认。监测浏览器验证手工/接口、高影响确认、取消零写、真实记录人/逐序列回执和相同输入重投复用。以上均为隔离合成输入及生产 Web/HTTP/PG/C04/C06，非 D-19 人工验收；显式纠错浏览器扩展与其它完整回归仍进行。
- 来源准备真实部署回归发现并修复：适用性请求多传未声明 schemaVersion；准备审计授权引用与原事务不一致；准备和会话写命令复用相同 commandId 导致 C03 唯一身份冲突。准备回执使用独立 `:selection` 身份，原会话身份和冻结输入保持。新增错空间/工序、陈旧目录、来源修订预期版本及原键重投验证；工程事实与采用仍按范围收集，只有用户明确点选的参考资料进入 selectedMaterialIds。此前辅助报告把此字段误读为全体冻结成员，按 D-09/原成员索引语义核对后未扩大其含义。
- 编制候选完成与工作流收口重复写相同工件键时，已改用原冻结输入时间，避免新授权决定时间改变 C04 幂等载荷。真实同库 C15→编制→规则发布→公共/工程双索引→I1/C30/C21/C08 聚焦用例通过；公共发布新增后夹具同步真实原生解析/采用、公共质量门索引及 C04 权限包装，不用未就绪跳过。完整 material-domain 首轮7通过/1因后续夹具目录修订过期失败，夹具已修，完整重跑中。
- IP-13 新增 migrate-material-domain.mjs，默认只报告；显式 apply 要求实例/数据库确认、既有耐久备份描述符与全部工程覆盖，沿原迁移器升级。真实000067旧库报告、缺备份/错目标拒绝、歧义保持和幂等升级至000073共7项通过；与规则PG合并22项通过。预置包CLI尚未实现，13.1不勾选。
- 工程reader11项、Web/API资料相关99项、Web5文件107项、Worker编制23项通过；各组有重叠，不相加。16GiB完整构建及后续Vite构建通过，Web无emit检查通过，deps无违规（882模块/3385依赖），相关ESLint、OpenSpec strict、diff检查通过。默认4GiB构建OOM已通过16GiB配置解决。当前仍28/44，尚未完成的完整范围/浏览器/模型/人工验收不提前勾选；未提交、切分支、归档、创建verification或操作原验收库。

### 2026-11-13 资料 HTTP 补案 A

- 用户已批准资料读取与工程资料命令 HTTP 补案 A，规范性契约已同步 D-15、IP-01/IP-04/IP-05/IP-12 和 API-R03/MAT-S17～S19。唯一工程采用分页/历史查询、公共原件 metadata/original/parses/content 及工程 placement/解析纠错已进入正式 API/OpenAPI/宿主；当前资格、系统归属、精确原件/解析、表格窗口和业务事务沿原模块。
- 公共 reader 复用原 V1/V2 块映射及分页；修复类型依赖循环后依赖检查通过。解析历史游标按 ID/版本复合键续页，真实 PG 覆盖同 ID 不同版本；采用读取按最新关系修订过滤当前空间资格后再 limit，不要求原件资格来读本工程历史采用事实。
- 五文件137项、资料 PG16项和独立 HTTP shell81项通过（有重叠，不叠加计数）；空白安装真实 HTTP 1项通过/107项跳过，验证工程 source-processing 重解析、原 import placement/显式纠错及重投/无权拒绝。完整资料宿主最终7项通过，包含真实普通公共读者只能读摘要、原件字节/精确解析/表格/历史续页及独立采用分页/撤回后旧修订。全仓类型构建、lint、相关格式、依赖、strict与diff通过；共享夹具目录变更造成的陈旧基线已通过隔离场景消除，不放宽正式来源检查。测试宿主内使用同一dist事务单元，避免src/dist上下文身份混用。
- 13.2规模基准的辅助委派未形成可用文件或测量结果，已结束该辅助会话；未新增基准文件，也未勾选任务。后续需在明确的混合规模夹具上继续真实PG计量，不能以本轮功能测试耗时代替p50/p95或有界扫描证据。
- 公共上传/解析触发和工程编制 HTTP 的具体载荷尚未闭合，已形成待批准的 `../../../artifacts/reorganize-materials-and-governed-project-rules/remaining-material-rule-http-supplement.md`；其未获批准前不扩展公开接口。11.1/11.3、12与14.2仍未完成，本补案没有真实 UI、LLM 或 MinerU 验收结论。当前28/44，未提交、归档或生成verification。

### 2026-11-13 C24 事实接纳、RA 方案 A 与 RI 宿主阶段记录

- C24 已提交游标恢复规则补充、事实集合和事实任务引用；检查点只承认同一已提交状态的引用组合，运行工件父引用不混入 Agent 任务。事实恢复核对实际 C08 部分/完成结果，在原事务接纳；失败回滚、提交后检查点恢复及同键重放沿既有运行处理。上一轮 C24/适配器/core/contracts 四文件143项通过。
- 用户批准 RA 方案 A 后，C25 在原登记事务之前冻结 V3 工程规则，V1/V2 历史保持原形状；规则读取支持真实 risk-event subject。RA 核查补录沿独立补充引用原子接纳，恢复请求回执不冒充业务成功。有输入的 RA 事实任务已按下述原任务接续实现，完整验收仍未完成。
- RI 正式宿主按原输入和真实登记父工件准备一次事实任务，独立策略缺失明确未就绪；按工作项消费已接纳集合。事实适配器接纳前复验原候选、校验、C07 及来源，提交后精确回读原集合；无输入规则不创建空任务。本轮事实核心/适配器/部署组合三文件53项、RA引擎/规则适配器两文件65项、C24完整图57项和评估部署组合49项通过；相关 ESLint/Prettier、依赖边界及 OpenSpec strict 通过。
- 真实部署同库场景补充 C08 任务登记、原输入/规则 manifest、两工序输入绑定和同输入重投证据。该场景发现事实宿主把能力名当授权分支，已改用既有 `agent-task.start-task` 分支；部署组合31项及完整material-domain文件6项通过。任务与预算只登记一份；候选及业务资料为合成输入，没有调用真实LLM，也没有完成C24→C08→C07→C03事实接纳整链验收。
- 合并运行暴露 A1 业务领先检查点时沿旧阶段重复执行并形成幂等冲突。已扩展原故障用例固定检查点仍在A1，修前失败、修后通过；恢复状态改用已提交游标的阶段/状态/阶段结果，完整评估图28项通过。父运行同类恢复分支同步修正，既有提交后检查点恢复用例1项通过。修复后全仓16GiB类型检查及Worker增量构建通过，初次失败及确定性复现记录保留在本轮验证日志。
- 用户批准 C21/C22 字段补案后已实施唯一事实投影、候选/审阅引用及模型上下文父引用。C21真实服务组件覆盖创建审阅→收口→组装，固定原已接纳集合，后续新事实不扩张旧审阅，pending不登记模型上下文、撤回来源拒绝读取；C22原rule-consistency区分安全条件和候选合法性，Worker实际结构化请求含事实及来源。契约/核心上下文42项、C22与模型节点100项、事实核心/部署组合48项、部署同库完整6项通过；对应CTX-MR03、MC-R08及其Scenario。组件输入及模型输出仍为合成，不代表真实LLM验收。
- RA接续方案A：原C25窄端口准备/读取同一事实任务，来源仅取自身输入、C11证据和原监测快照；部分事实沿rule-facts-available显式接纳，完成恢复核对完整真实结果。C30原事务登记事实/游标/业务成功回执，失败回滚；提交后检查点恢复取已提交事实，重投不重置预算。三组事务/检查点聚焦与完整评估图31项、部署与来源组合81项、完整父图65项、PG评估与部署同库57项通过；组件场景仍使用合成事实端口，不替代正式整链验收。
- 最终组件回归：C21/C22、契约、事实核心及部署组合7文件240项，事实适配器与Worker2文件8项通过；现有HTTP契约74项通过，但未新增事实HTTP/UI行为证据。全仓类型检查及最后Worker增量类型检查、相关ESLint/Prettier、依赖边界、OpenSpec严格校验与diff检查通过。10.6/10.7继续保留未完成，后续补齐正式HTTP/UI及整链证据。
- 10.7只读核对确认缺少事实正文读取、人工修订保存和页面输入补充；原C07决定已存在，通用revisedCandidateRefs仍为识别专用，无需扩大它。已形成[HTTP/UI补案](../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-fact-http-ui-supplement.md)，列明查询/修订载荷、原恢复联合、安全等待投影、文件边界与验证；该补案已于2026-11-13获用户批准，公开接口的规范性决定随之写入design D-07/D-15、IP-11/IP-12/IP-15与四份delta spec。对应实现与组件证据见下一项。D-17和施工图的最终迁移集合已按此前批准的公共检索补案统一至000073，未修改迁移代码。
- 已实施事实复核 HTTP/UI：唯一候选 operation、校验与来源读取联合和精确修订记录由 contracts 声明；core/adapter 沿原 manifest 分页，逐项读取真实来源，C07 原事务窄接口锁定待决定任务，C04 后继候选/校验与 C03 修订审计/回执分开保存，保存不冒充复核决定或 RI/RA 接纳。C08 文字补充核对真实任务版本、等待及部分集合，恢复沿原任务、预算和事务。Web 原任务正文与 C07 页面共用事实表，来源按需读取，批量修订复用确认控件，URL 固定精确修订，已保存修订只读批准；RI/RA 运行页由用户选择真实结果后沿 C30 原状态版本恢复。事实核心19项、PG事实/HTTP两文件81项、核心/PG/API/Web五文件162项通过；后续新增安全等待 SSR 与部署当前阅读者身份断言两文件64项通过。C08文字补充聚焦4项通过，部署三文件87项通过；全仓16GiB类型检查、相关ESLint/Prettier、deps与OpenSpec strict通过。上述组合存在重叠，不累加计数；尚未完成真实浏览器交互、真实LLM或完整C24→C08→C07→C03同链验收，10.6/10.7仍未勾选。
- 已建立 IP-14 实机清单模板，所有步骤未执行、未核验；未提交、未归档、未创建 verification，也未操作原验收库。10.2/10.3/10.6/10.7及14项继续保持未完成。

### 2026-11-10 来源影响核对与基础资料宿主

- IP-10基础已实施：contracts新增唯一正式规则快照/完整成员清单；C20新增V2知识/公共原文来源、代际/清单/结果及共享集合投影，旧V1按原形状读取。公共代际登记使用系统归属，旧三类槽位为null；现有C20事务路径同时处理V1/V2登记、激活及查询结果，原V1激活命令载荷保持。V2按来源和profile查激活，查询登记固定代际列表并拒绝缺失或跨工程代际，不依赖查询排序策略等于投影构建策略。
- 000073扩展原C20表和索引，旧迁移不改。首次迁移因同一ALTER中先改主键列可空而失败，已拆为先撤约束再改列；Foundation装载清单和旧C20 down/up夹具同步。基础/部署52项、C20 PostgreSQL11项通过；有V2事实时降级明确拒绝。临时诊断已移除，未改原验收库。
- 真实Qdrant新增公共+双工程共集合用例：公共重投不复制点，dense/BM25/融合均隔离另一工程私有点，对账只读指定代际，精确回收保留其它点。检索/core/Worker/迁移/部署合并10文件257项通过，之后V2激活/查询回归11项通过。公共索引事件、Worker及正式检索入口尚未接V2，10.1不勾选，不把这些工程证据记为完整共享检索交付。
- MaterialArtifactReader补有界`readParsedDocument`，沿原C04/C06按精确原件/解析读取并解码真实StructuredDocumentJsonLdV1，复用已有16MiB限制；真实CSV正文读取和公共合成简略结果拒绝的聚焦1项通过。公共原文索引将复用此入口与既有阅读块映射，不造sourceVersion或工程。暂无真实模型/MinerU/正式UI新验收，未提交、归档或创建verification。
- 公共原文检索与正式规则消费补充已获用户明确采纳：已同步D-12/D-13、IP-02/IP-10/§7、六份delta specs和10.1/10.2/13.1，计划000073、共享collection的V2联合、独立索引事件与精确规则快照/信封；尚未据此勾选实现任务。9.3范围回归已补非空选中成员的精确索引/纠错/移除和A/B→B/C差集，首轮14项通过，追加未覆盖范围待办保留后正在复跑。
- 用户确认后已将`events.mjs`及`lifecycle.test.mjs`补入IP-09/IP-12，闭合23类领域事件登记；四类来源影响绑定真实消费者，普通解析/规则通知/标准监测交付按实际消费状态显式登记。分发表从唯一消费者映射导出，并回归与领域事件Schema集合一致。评分恢复的合成host fixture同步注入材料端口；部署入口、生命周期、资料组合及完整组合4文件148项全部通过，包含真实PostgreSQL完整宿主和空白安装HTTP。
- 核对9.3发现部分空间变更误伤保留范围及空引用选中成员问题：资料placement/目录事件使用前后有效范围，scope-only变化只匹配差集；准备时目录检查沿同一语义。选中项必须在冻结来源中保存精确原件/解析等，发布不再补写null占位成员。现有资料/规则PostgreSQL2文件24项及全仓typecheck通过；新增多范围/无规则引用成员回归正在补充，9.3仍未勾选。采用修订具有新采用版本，其影响仍按实际版本变化处理。
- IP-10已形成[公共原文检索与正式规则消费补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/retrieval-runtime-design-supplement.md)，待确认V2成员/共享collection、精确运行快照/五项上下文信封和000073增量；未据此改生产契约。原验收库、真实模型/MinerU及UI未操作，未提交、归档或创建verification。
- 用户采纳来源影响补充方案后已同步D-13/D-15/D-17、IP-01/02/04/09/11/12/13及四份delta。新增000072目录修订/变更账、placement、明确解析纠错、输入成员索引及影响投影；旧68～71迁移保持。迁移6项与PostgreSQL基础24项通过，config-operations当前版本更新为000072。
- 资料服务已接revise-placement/record-parse-correction，范围取登记事实，C06判旧/新范围并对集合去重；同Hash普通重解析不影响规则，显式纠错登记精确旧/新成功成果，原件不新增。真实PostgreSQL资料12项通过，包括移除/恢复、陈旧/幂等、错原件/相同解析拒绝、审计故障全回滚。
- 规则发布在原事务写实际输入成员及范围修订；确认检查目录相关变化和精确解析纠错，并与资料写共用锁保护。来源消费者使用原consumer receipt事务，按范围/成员/精确依赖分页登记影响及后继Outbox；普通新发布提示、相关新增待核对、明确撤回/纠错影响在途分别标注。已确认修订按范围解决影响，晚到事件关联解决版本。消费能力从资料宿主装配，不依赖编制模型策略。
- 本阶段规则/资料/C11/Worker整合4文件95项、资料/迁移/配置/编制与部署组合6文件84项、权限与规则42项通过；后续新增检查仍需最终收口。未覆盖的选择成员/空间隔离及HTTP/UI、IP-10业务消费继续实施；9.3保持未勾选，整体18/35。
- 正式部署回归发现`events.mjs`闭合分发表仍无新事件，完整宿主报UnknownOutboxEventError；已于implementation-plan §7列明拟补文件和现有lifecycle.test.mjs并请求确认，未修改未授权文件或绕过未知事件门禁。另一个资料信息修订HTTP回归正在修复。未启动服务、改原验收库、提交、归档或创建verification。
- 资料信息修订HTTP回归已修复：登记空间引用保留C11业务版本，C06按已登记空间ID投影至当前授权修订后复验，避免把两种版本直接比较；同时去重旧/新范围集合。权限/资料/规则3文件54项及空白安装实际HTTP聚焦回归1项通过（其余97项未在聚焦命令中执行）；最终全仓typecheck和相关ESLint通过。临时诊断已移除。完整宿主仍因闭合事件分发表缺项未通过，9.3保持未勾选；后续IP-10的公共索引/正式规则读取与运行门禁尚未实现，不把来源影响持久化等同于业务消费者交付。

- 来源影响任务9.3的补充方案已于2026-11-10获用户批准并同步design、implementation-plan、四份delta specs与本任务：唯一000072增量、placement/精确纠错、服务端目录修订/实际成员索引、三级影响及幂等/晚到/按覆盖解决已纳入施工图；本轮未改生产代码或勾选任务。普通重解析仍不能凭次数或正文变化直接推定旧解析失效，9.3待实施。
- IP-12新增正式`composition/materials.mjs`：无工程绑定、模型或编制策略也能组合真实目录、原件读取、C07/C16人工发布及工程采用；完整编制复用该组合的同一材料读取器/采用store。真实PostgreSQL部署回归3项通过，覆盖公共目录登记与幂等、真实原件读取、无新增工程/工作流的人工发布，以及原编制checkpoint和失败恢复。这里使用既有合成fixture，不等同于空库UI验收。正式HTTP、公共上传、影响及UI仍待完成，11.2不勾选。
- 上轮遗留的workflow/父运行回归2文件94项通过；本轮宿主抽取后source-ingestion回归4项、部署入口与组合完整回归2文件115项通过。宿主抽取后的全仓typecheck、修改文件ESLint/Prettier、依赖边界、OpenSpec严格校验已通过。单件预置服务入口补齐后的最终检查另行记录；未启动服务、操作原验收库、提交、归档或创建verification。
- 单件预置正式服务入口已补齐：`MaterialPublicationWriteStoreV1`暴露既有预置写能力，`MaterialPublicationServiceV1.executePreapproved`与普通入口共用当前维护授权及精确来源校验，只接受发布，核对真实登记人并保留外部批准。原PostgreSQL预置回归改走服务入口，仍不新增人工复核；构建更新后core资料/真实PostgreSQL目录及部署组合3文件26项全部通过。全仓typecheck、相关ESLint/Prettier再次通过。显式共享、批量包及HTTP/UI未完成，4.2/11.2/13.1不勾选，整体18/35。

### 2026-11-10 编制接线进展

- 用户已批准 `../../../artifacts/reorganize-materials-and-governed-project-rules/scoring-provenance-design-supplement.md` 的真实评分条款来源与独立 `project-rule-compilation` entryMode/taskType。已同步设计、施工图和 delta specs；评分沿原 C19 正文/算法，文本依据使用精确条款引用，不伪造资料段。
- 已实现唯一来源联合、评分 schemaVersion 2 编制来源分支、来源/条款内容校验与关系比较；治理 DTO/评分页面区分历史文件来源及编制条款。前端 API/SSR 2 文件56项通过，C19/治理读取2文件58项通过。正式编制来源发布链尚未闭合，7.1/9.2不勾选。
- C08 新类型及结果族、workflow冻结输入和阶段已接入；核心增量应用逐项保存接受/拒绝与原因，冻结来源/范围，保护人工裁决，来源变化可以从旧草稿继续修订。核心、评估图及父运行3文件109项通过；来源/评分与契约3文件71项通过。原六类评估入口保持，新编制入口不进入评估子图。
- 新编制模型步复用同一 C08，固定任务/运行/actor、回放真实工具观察、检查候选序号，并保存候选与增量工件。模型步和薄 LangGraph 等待恢复10项通过；恢复不重建任务。Worker组合仍在实施，未接入生产宿主、不作为完整运行取证，8.2/8.3不勾选。
- `PostgresProjectRuleStoreV1` 已加入真实 C04 正文匹配、当前授权、任务终态/真实C30运行、冻结输入/反馈及预期修订检查；真实PostgreSQL 9项通过，覆盖完成草稿、失败保留有效草稿、审计故障全回滚、重投幂等及工件/版本错配。编制准备只读授权误要求维护资格的问题已修复，回归直接调用真实 `readPreparation`。该证据不替代9.2的正式确认入口或8.2的完整Worker链。
- 本轮发现首次评分编制的公共契约循环依赖：草稿仅能引用已发布评分，新的C19评分又要求完成草稿，Agent也无提交评分正文的类型化操作。可审阅补充方案见 `../../../artifacts/reorganize-materials-and-governed-project-rules/scoring-candidate-publication-supplement.md`，已请求用户确认；待批准后同步候选引用与集中事务发布契约，禁止用伪发布、自动预发布或跳过C19校验绕过。依赖该决定的任务保持未勾。
- 以上测试使用合成业务输入；未启动开发服务器、未操作原验收库、未提交或归档。正式UI及真实模型逐步验收仍待后续任务。
- 收口检查：本轮全仓 `pnpm typecheck` 已通过；修改文件 ESLint/Prettier、`pnpm deps:check`、OpenSpec严格校验及 `git diff --check` 已通过。追加数据库授权修复后9项再次通过；工程编制/核心/评分聚焦3文件69项通过。未将这些工程证据记为真实模型、完整宿主或实机验收完成。

- 已完成1.1、2.1、2.2、3.1、3.2、3.3、4.1、5.1、5.2、6.1、6.2、7.2、9.1，当前13/35；1.2、4.2、7.1和9.2有部分实现但不勾选。现有工作区未提交，仅供同一实施工作连续推进，不作为跨writer交接检查点。
- 公共C06判权已接精确资料/工件集合、指定范围与当前复验；C04支持公共工件及多来源派生访问继承，C04与治理持久化已消费V2证据，监测/检索/评分等业务生产和消费仍按各自IP接线。materials已有目录分页/过滤、原件/信息修订、精确读取及真实事务；工程C11登记已同事务建立资料/原件/旧来源映射和目录事件，解析请求先登记序号，完成后绑定不可变成果/段集合。C16已有subject身份、公共发布/撤回及预置批准写入和读取；工程采用命令、精确发布lookup和追加修订事务已验证。批量预置、显式脱敏共享及工程规则批次确认尚未闭合，宿主/API/正式资料UI未接线。重解析不新增原件身份或审批门槛。
- 验证：账号授权/基础事务/远程工件3文件66项通过；资料契约、core/materials、PostgreSQL目录/采用及C16读取最新5文件82项通过；core知识治理9项、迁移/基础29项、原件33项通过。工程资料与解析相关3文件55项、工程登记48项、工作台10项通过。测试中的迁移down/up使用各自独立旧库fixture，主suite保持当前迁移。采用服务最终调整为先判公共读取资格再校验业务条件，core/materials重跑13项通过；最终全仓typecheck、改动TS ESLint、改动包文件Prettier、依赖边界、OpenSpec严格校验与diff空白检查通过。
- 工程采用服务、真实追加修订事务及精确发布/采用lookup已验证；支持两工程共享同一原件、显式替换、旧采用不随公共新版变动、撤回后精确历史读取、幂等重投当前复验及审计失败回滚。4.2保留未完成：批量预置协调、显式脱敏共享仍待实现。
- 公共资料由PostgresMaterialPublicationWriterV1持有C03事务，C07在同一context写真实任务/决定并读取批准，C16同事务写修订/发布/撤回；确认不创建工程或工作流。独立C04候选固定原件/解析/可见范围并继承父工件权限。预置路径固定真实外部批准及当前登记人，不生成虚假在线决定。旧通用知识复核入口及工程规则批次的事务接线仍分别按自身任务推进；C16登记读取不能作为绕过C06的HTTP正文入口。
- 公共资料人工确认补充已于2026-11-09获用户批准并纳入D-05/D-11、IP-03/IP-09及两份delta spec；9.1已完成，4.2和9.2保留未完成。复核/治理/资料规定回归5文件102项通过，core/资料/前端及治理7文件135项通过；无运行事件省略可选字段，前端不为其构造运行链接，助手与恢复消费者只处理真实运行。全仓typecheck、改动TS ESLint、依赖边界通过；最终实机验收尚未执行。
- 迁移仅在隔离Testcontainers库执行。原验收库、原件、已归档预算、模型配置、锁文件和Git HEAD未改；尚无真实模型、MinerU、浏览器或人工业务验收证据，不创建verification。
- 5.1已闭合工程资料身份链：SourceImportService成功草稿提交及重投保留parsedBodyRef，SourceProcessing.parseAuthorized复用正文，MinerU协议回归验证不再调用解析器。部署revise-source改走MaterialCatalogServiceV1/原目录事务，HTTP与客户端固定expectedRevision，信息输入复用materials唯一Schema且不接受工程/空间或交付时间修改；目录、版本及详情读取当前信息，metadata查询可指定metadataRevision读历史。旧原件/解析/正文引用不变，保存后沿原目标刷新。公共上传及正式全流程仍按11～14推进。
- C04证据续接：common/PersistedEvidenceReferenceSchema复用旧V1与文件/手工/接口V2；旧V1不转换、不重排，V2保留实际原件/解析/段或交付/记录键。新公共发布测试使用V2证据，未以伪造sourceVersion适配。工件46项和core工件21项通过，资料/治理等其余回归通过；一次远程测试参数错误已修正并通过完整工件复跑。改动ESLint、Prettier、依赖边界及OpenSpec严格校验通过；实机验收未执行。
- 本段补入scripts/deployment/entrypoints.test.mjs的文件清单已获用户确认；两项真实数据库夹具从迁移文件发现版本，不再固定000065。资料HTTP入口新增MaterialError与持久化幂等冲突的安全状态映射，4项HTTP回归验证404/409/422，不披露内部诊断正文。部署完整98项通过；全仓typecheck、改动TS/MJS ESLint、Prettier、依赖边界、OpenSpec严格校验与diff空白检查通过。下一项按依赖推进IP-06；IP-07只读核对确认当前仅有AST求值，覆盖/范围/人工核查/评分成员接线仍未实现，表达式与既有评分2文件41项通过不代表7.1/7.2完成。
- IP-06解析冻结子项已接线：新整理分析按资料目录当前成功成果固定conversionRef，旧工作区、prepared及监测登记精确读取该成果；后来失败或成功的重解析均不替换既有输入。草稿保留原件身份校验，旧工作区可继续读取旧正文，新分析必须使用当前成功正文；正式绑定返回实际转换引用。缺少历史绑定时返回BUSINESS_BLOCKED/needs-source-review，不猜latest。真实工件父证据登记范围由C06按当前主体复验，Agent任务仍受冻结范围约束。
- 本子项验证：core整理、adapter整理及监测工作台3文件39项通过；实际PostgreSQL工程来源登记及整理2文件62项通过。增强草稿回归使用内容不同的A/B两份有效正文，最终单独重跑整理service的14项通过；部署整理与前端整理2文件11项通过。全仓typecheck、改动7文件ESLint/Prettier及依赖边界通过。以上不代表三类统一交付或实机验收完成，6.1/6.2保持未勾选，整体仍10/35。
- 统一监测交付存在公共契约缺口，已形成[待确认补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/monitoring-delivery-design-supplement.md)：现有系统没有pointRef/indicatorRef对应的独立实体，建议改为精确monitoringSeriesRef、逐条真实证据及V4来源联合，并明确序列事务、更正和冲突选择。方案尚未获确认，不替代D-14、不据此修改标准交付契约；确认后同步design/specs/implementation-plan再继续。原验收库、模型配置及Git HEAD未改，未创建verification。
- 用户已于2026-11-09确认上述补充方案，已同步D-14、IP清单及三份delta spec。IP-06现以精确序列归一文件/手工/接口观测，手工主体与时间由服务端确定；接口保留声明的来源版本与上游键，同键重投即使更换本地deliveryId仍复用原交付，异载荷拒绝。文件逐条证据由真实登记段批量解析为原件/解析/定位，prepared路径保留原始输入、更正及基准依据。新V4使用原C14批次写入器，通用旧批次入口不能绕过交付登记插入V4。
- 交付按精确序列收口，每序列中的多个旧批次更正、样本、回执和审计同C03事务；失败有独立审计，已成功序列不因其它失败重复或回滚。显式更正只替代被引用的样本，同值多来源保留；不同有效值没有可适用裁决时返回BUSINESS_BLOCKED/monitoring-observation-conflict及精确序列，不按到达顺序选值。旧快照不改写。000071补齐上游唯一键、序列批次引用列表和快照来源授权投影，旧投影从原证据回填；目录/工作台不伪造非文件来源，不截断授权事实。旧C14测试夹具不再将当前监测表降级重建。
- 直接证据消费者已同步common唯一V1/V2联合：监测快照、实际值、触发事实、评估/预警记录、处置冻结依据及只读展示保留真实来源。新增两种非文件证据的确定性评估回归，P/C、矩阵和风险等级与原合成输入一致；评分算法、任务预算及模型配置未改。IP-07仍未勾选：已核对现有AST及D-06～D-08，评分成员接线、静态校验、覆盖和范围就绪尚待实施。
- 本轮验证：监测/工作台、评估取值及规则契约集中5文件90项通过；工程目录和工程工作台2文件25项通过；C14与PostgreSQL基础2文件37项通过；预警/处置及C14另3文件43项通过。补充错序列更正、跨两旧批次的审计失败回滚及撤权重投后，C14、确定性评估、资料契约及整理service最终4文件66项通过。最终全仓typecheck、改动TS/TSX的ESLint/Prettier、依赖边界、OpenSpec严格校验及diff空白检查均通过。仅使用隔离测试库和合成业务输入；文件测试使用真实原生解析，prepared工作台的合成证据已明确标记。未启动服务、未操作原验收库、未提交或创建verification，正式HTTP/部署接线及逐步实机验收仍未完成。
- IP-07继续实施：contracts/project-rules新增唯一结构校验结果，core/project-rules新增静态表达式校验、冻结来源/范围/成员/覆盖引用一致性校验与准备服务，包导出同步。静态校验检查全树类型、输入声明、量纲及精确方法签名，不执行方法；运行时继续使用原AST求值，评分继续使用C19的evaluateScoringRule。直接字面量除零静态拒绝，动态除零由运行时拒绝；未知方法不回退。
- 评分准备服务先检查工程边界，再按精确release/member去重读取正文，缺失形成结构化问题，不改取当前版本；现阶段仅有core读取端口，生产C19 reader、新编制来源绑定和宿主接线尚未完成。冻结manifest的来源与范围不能被候选改写，例外依赖环、伪覆盖引用及未确认用户补充均被拒绝。validation.valid只表示结构及引用一致性，不表示覆盖完整、可发布或语义正确。7.1/7.2保持未勾选，整体仍12/35。
- 条款覆盖补充方案已于2026-11-09获用户批准（[rule-coverage-design-supplement.md](../../../artifacts/reorganize-materials-and-governed-project-rules/rule-coverage-design-supplement.md)）：同一有界编制任务整理独立版本化条款清单，随规则草稿一并确认，逐条核对强制性、适用性和范围；人工核查结果按精确发布/规则/目标/时点消费。已同步D-06～D-09、IP-01/IP-07/IP-08/IP-09及两份delta spec，不新增服务、任务或前置审批；7.1/7.2等保持未勾选。
- IP-07阶段验证：规则目录、C19评分及资料契约3文件61项通过，使用合成业务规则；contracts独立类型构建及全仓typecheck通过，改动TS的ESLint/Prettier、依赖边界、OpenSpec严格校验及diff空白检查通过。未执行生产宿主、真实模型、MinerU或浏览器验收，未提交、归档或创建verification。
- IP-07条款覆盖补充现已落实到contracts唯一契约及core校验/服务：清单独立固定来源和解析，草稿/确认固定clauseInventoryRef，manifest可冻结baselineRef，不可变修订另存清单工件；类型化增量支持带理由的条款增改/删除。文件条款必须绑定真实原件与解析定位，用户补充直接引用已确认文本，不为其伪造文件或监测交付。基线变化保留理由及新版本；来源不变时不能删去、降级或排除已适用强制要求。
- 发布就绪逐条检查所列条款的覆盖，缺失、重复去向、待核对、未支持及未决事项按范围返回；A完备而B缺失时A可单独就绪。定义就绪与运行核查分开：精确工程/发布/规则版本/对象/观测时点的satisfied结果才解除所依赖范围，未知、未满足、缺失或冲突不放行，不选latest；同一时点的不同ISO表示保持等价。不声称代码证明条款发现或语义完整性，最终人工确认不变。
- 本轮合并回归3文件64项通过；补充合法不适用、核查跨范围隔离与时间等价后，规则核心19项再次通过。contracts/core独立构建、全仓typecheck、改动TS的ESLint、依赖边界及OpenSpec严格校验通过。7.2已勾选，整体13/35；7.1仍有生产精确评分读取/新来源绑定未闭合。会话持久化、C08编制、发布事务、业务消费者和正式HTTP/UI均待各自任务接线；未启动服务、未访问原验收库、未提交、归档或创建verification。

- 条款覆盖补充已同步文档：supplement标记2026-11-09已批准；design D-06～D-09、IP-01/IP-07/IP-08/IP-09及`knowledge/project-rule-compilation`、`domain/contract-kernel`两份delta spec纳入独立条款清单、精确基线差异、按范围覆盖、两类readiness（`scopes[{scopeId,ready,findings}]`）与精确人工核查放行。contracts DTO与core校验/就绪已落地；生产C19 reader、编制工作流与持久化接线仍未完成，复选框保持原状，未创建verification。
- IP-07精确评分读取已接生产PostgresScoringRulesAdapter.readScoringMember：当前C06复验后按工程、发布及成员精确版本读取实际C04正文，检查生效与明确停用，不以最新发布或正文reviewStatus替代发布资格。未来生效、错发布/成员、跨工程、撤权及存储故障均覆盖；停用后新编制不可读，既有basis历史快照保持。C19真实PostgreSQL完整32项通过；期间定位并修正测试时钟早于发布生效时刻的夹具问题，保留未来生效拒绝用例。
- IP-08会话基础持久化已落到新PostgresProjectRuleStoreV1：C06当前复验、C04精确manifest/反馈正文核对，C03事务内登记会话、预期修订、追加意见及审计；会话锁和幂等回执共同防止并发覆盖。只把工件引用写入协作表，正文仍在C04。contracts/ports唯一登记会话/草稿引用并纳入ContractReference，project-rules重导出同一session Schema，adapter子路径和包导出同步。真实C04/C06/C03及隔离PostgreSQL的5项回归通过：幂等、并发陈旧、正文失配、跨工程、审计失败回滚/原键重试，以及没有真实任务时不登记自报草稿/run。
- 不可变草稿登记已加实际任务、冻结编制快照、当前workflow读取及C04引用检查；运行身份使用原workflowRunIdentityFor，不把持续变化的run-state版本当成不变的run引用。requestedAt/completedAt保留实际请求/完成时点，recordedAt由持久化端确定；失败不推进currentDraftRef。该路径尚未完成真实编制任务/run成功与失败保留草稿的整链回归，不据此勾选8.1。C19新来源绑定、C08编制任务和正式workflow仍未接线，7.1/8.1保持未完成，整体13/35。
- [评分来源与编制运行契约补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/scoring-provenance-design-supplement.md)已获用户批准并同步规划：评分支持真实条款定位及文本依据，工程编制使用独立project-rule-compilation入口/任务类型，复用原WorkflowPort/LangGraph/C08及知识编制预算档位。不得使用伪资料段、伪run或重复注册绕过。
- 前轮验证：contracts工作流/资料与规则核心3文件76项、会话/资料/规则核心3文件36项通过；随后会话增加缺真实任务拒绝后5项通过，C19补充撤权及停用后完整32项再次通过。全仓typecheck、最终adapter增量类型构建、依赖边界、改动ESLint/Prettier、OpenSpec严格校验及diff空白检查均通过；最初单包tsc默认4GB堆不足，按既有16GB命令重新构建通过，非业务预算问题。未启动服务器、未调用模型/MinerU、未操作原验收库、未提交、归档或创建verification。上述公开契约决定现已批准，继续按施工图实施。
- 2026-11-10评分候选集中发布补充已获“采纳”，见[补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/scoring-candidate-publication-supplement.md)。同一编制任务提交评分正文，服务端绑定真实条款定位和C19候选工件；草稿候选与正式评分引用分型，正式文档拒绝候选。编制读取冻结scoringConfiguration；发布按编制时点解析C18并核对配置和指标，仍使用当前权限。评分阈值/等级错误复用C19原分类返回同一任务修正，不调整预算。
- C07/C16集中确认已接ambient C03事务，真实决定和发布使用外层命令/审计身份；C19与工程规则共享事务，来源依赖/输入范围索引和工程规则发布事件也在同一事务。单独C16/C07真实PostgreSQL25项、评分/审阅59项、原父运行60项通过；合成候选/内存组合和规则核心3文件80项通过，不将这些证据等同于真实模型或最终UI验收。评分候选两发布的真实PostgreSQL11项回归已通过，覆盖晚阶段故障全回滚和重投；来源为明确标注的结构化合成输入，不作为真实资料资格或甲方规则验收。9.2仍需后续修订、选择范围和当前来源门禁，保持未勾选。7.1/8.1按各自行为和证据闭合，整体15/35。
- 编制图登记真实prepare/authoring等待/finalize状态和入口命令工件，恢复读取原入口；同任务重复启动不重建任务，草稿登记后run-state失败的恢复只补状态。生产PostgreSQL检查点上下文已传入。公开WorkflowPort分发与正式宿主接线正在实施；risk-flow/composition.ts直接调用方未在原清单列出，已请求补入IP-08/IP-12，其余清单内工作继续。
- 公开运行控制继续收口：start命令经原C03绑定后分发编制；恢复从精确entry工件重建输入、核对状态与任务；取消协作式取消同一C08任务，不新增任务。终态登记保存控制命令身份及载荷摘要，重复恢复/取消返回既有结果，同键异载荷冲突；终态不能重新推进。新增父分发用例验证真实命令绑定、异载荷和撤权；Worker组合20项通过，原父运行与组合此前2文件80项通过，核心规则/评分/资料3文件75项通过，Agent预算/契约3文件56项通过。原预算和模型配置保持。
- C08终止失败现形成独立failed修订，保存失败码/任务引用及原输入，原成功草稿保持；失败收口后状态登记故障可由精确失败修订续补，不二次追加。来源门禁已接精确MaterialReader、当前采用与精确公共发布；缺可复验来源不能确认，历史metadata修订按精确版本保留，纯名称变动不自动判来源失效。真实资料/采用回归最终12项通过：公共标准原件/成功解析登记、真实C16发布和工程采用、工程CSV实际原生解析均沿现有组件；确认前改名称仍通过，明确撤回规范后没有新工程规则发布。公共解析为标注的合成登记，不代表真实模型/MinerU解析质量。
- 后续发布缺正式基线，已形成[发布基线补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/revision-publication-baseline-supplement.md)待用户确认；不以草稿baseRevisionRef冒充C16 baseReleaseRef，不猜确认时latest或跳过原基线校验。首次集中发布已取证，后续修订路径仍未闭合；在等待公开字段决定期间继续来源和运行控制的已授权工作。
- 本轮补充验证：C16/C07/C19完整3文件84项、C08真实PostgreSQL23项、规则核心/评分/契约/编制组合4文件95项通过；公开编制分发新增用例在真实C03命令绑定上验证异载荷冲突和撤权拒绝。编制组合最终20项包含公开恢复精确结果核对、取消重投及终态保护、失败修订唯一Schema和恢复只补状态。最终增量全仓typecheck、相关ESLint/Prettier、依赖边界、OpenSpec严格校验与diff检查通过；同工件正文与guard按实际工件引用去重，候选登记映射边界与草稿成员上界一致，不误套128个可选工件的数量。未调用真实模型/MinerU、未启动服务、未改原验收库，未提交、归档或生成verification。
- 当前交接：7.1/8.1完成、15/35；8.2/8.3/9.2仍有正式宿主、跨任务历史与后续发布取证，不提前勾选。两项公开规划已闭合：`apps/worker/src/risk-flow/composition.ts`已补入IP-08/IP-12允许集并将同一个`projectRuleCompilation` WorkflowPort传入runtime；`publicationBase`契约于2026-11-10获批准并同步design、implementation-plan及对应delta specs。后续按IP-08/IP-12接线与9.2后续修订取证；其它HTTP/UI、来源影响、迁移预置与最终验收仍按既有施工图待实施；本轮规划同步不作为完整change验收，不创建verification。
- 2026-11-10 编制宿主配置补充已获用户批准并同步：`../../../artifacts/reorganize-materials-and-governed-project-rules/compilation-deployment-policy-supplement.md`标记已批准；design D-10、IP-08/IP-12文件允许集、AG-MR02与DEP-MR01纳入唯一`ProjectRuleCompilationPolicyV1Schema`、目录预算引用、策略图版本、配置不完整拒绝及真实checkpoint身份。仅补入`packages/adapters/src/deployment/policies.ts`和现有`packages/adapters/test/deployment/policies-readers.test.ts`，未新增其它文件。8.2/8.3/11.2仍按待实施处理，复选框未改，未创建verification。

### 2026-11-10 公共解析正文绑定补充

- 用户已批准`../../../artifacts/reorganize-materials-and-governed-project-rules/public-parsing-binding-supplement.md`并标记为2026-11-10已批准。本轮只同步规划工件：design D-03/D-04、implementation-plan IP-01/IP-05/IP-10/IP-11/IP-12及§6/§7、structured-document-conversion、engineering-context-source-registry、material-catalog-and-project-adoption三份delta specs，以及1.3/5.3/10.5/11.3/12.4任务；未改生产代码、未勾选任何任务、未创建verification。
- 补案明确内容已落入需求：`MaterialDocumentConversionInputV1`真实资料绑定（`ownerScope`、`materialId`、精确`originalRef`、已登记`parseResultRef`、真实工件、解析器/策略引用，公共调用不携带工程来源或空间）；JSON-LD V2正文根元数据保存资料绑定与精确段集合引用、系统资料无空间数组、旧V1不改写不补造字段；MinerU与原生CSV/XLSX仍先产既有`DraftParsedDocumentBodyV1`、布局分块实体关系与质量校验逻辑共用、V1/V2只分别装配身份与根元数据；V2正文保存段清单并固定段集合到已登记解析成果、公共段不写入需工程归属的C11表；复用既有`material_parse_results`台账与原事务且无新增迁移；正式读取按唯一V1/V2正文联合按精确解析读取，失败明确失败不产出伪段或占位正文。
- 对应场景：DC-MS02公共资料真实解析、DC-MS03公共正文独立于工程、DC-MS04同原件多次解析与失败、DC-MS05合成结果不得冒充正式正文、SR-MS04公共段集合固定到实际解析、SR-MS05公共解析复用既有登记台账、MAT-S14公共资料解析绑定真实原件。
- 公共解析补充实施：1.3/5.3现已闭合，整体21/40。公共TXT/CSV/XLSX在只有管理员与公共资料的隔离库中，经实际C04/C06/C03完成原生解析和精确读取；工程、空间、工程成员及C11段集合表保持为空。请求顺序由原台账登记，较早请求受控晚完成不挤掉新成功，后续失败保留旧成功，完成阶段审计失败回滚且原键可重试。公共正文固定真实原件/解析/段集合及坐标，JSON-LD V1/V2共用分块、布局、表格、邻接和质量校验；质量结果和解析诊断另存C04关联工件，解析完成命令保存精确引用；公共正文不继承内部诊断的读取资格。MinerU新增真实material绑定请求与operationId，复用原execute和原始响应耐久化，合成协议回归通过；未调用真实服务。
- 正式宿主的materials组合已登记公共转换能力，解析配置按原部署配置冻结，公共原件维护仍不依赖模型或解析就绪；编制只读资料工具改用同一精确V1/V2正文reader。公共成功正文登记真实V2资料段证据，实际解析后可沿原一次人工确认发布；9文件174项回归覆盖该链路，旧文档reader与解析路径另4文件72项通过。HTTP/UI入口和公共索引服务仍归10.1/10.5/11/12，不以这些工程测试代替实机验收。
- IP-10.2推进：C16窄读取端口逐定义分页选择当前有效发布，指定精确发布不被新版替换，明确停用不放行；core逐范围解析全部适用规则，多个定义覆盖不猜latest。PG来源读取门禁按实际输入成员检查当前资格、精确公共撤回与解析纠错，即使impact尚未消费也能阻断；新增资料阻止新准备，普通升级/重解析不阻断在途。已扩展原14项真实PostgreSQL回归及核心规则用例。运行快照准备固定release/document/requiredManifest及实际人工核查引用，核查只按精确发布、目标、观测时点读取；缺核查保留等待快照，冲突或来源失效不写入必需清单。RI V2信封、RA、处置/校准/报告接线、人工核查登记/显式恢复及提交事务内的最终门禁仍待实施，10.2～10.4保持未勾选。
- 本次最终增量回归10文件178项全部通过，包含公共解析/发布正式宿主、真实PostgreSQL资料与规则、旧正文reader、MinerU合成协议、核心规则及资料契约。全仓`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、相关ESLint/Prettier、依赖边界、OpenSpec严格校验与diff空白检查均通过；未启动开发服务器、未修改原验收库、未调用真实LLM/MinerU、未提交或归档。当前21/40，其余待办仍按施工图实施，不将工程测试记作实机验收。

### 2026-11-11 公共检索推进与正式宿主阻塞

- IP-10.1：公共发布在原事务追加精确`materials.material-index-requested.v1`，只保存发布引用；撤回不追加索引请求，原来源影响事件独立保留。真实PostgreSQL验证发布、审计和Outbox故障整笔回滚。Worker使用独立消费回执，公共原文与工程知识V2共用批次Embedding、双索引对账和质量计算入口；C04保存实际V2 manifest，公共重复投递不重复嵌入，重试保持pending，永久拒绝与消费回执同事务。旧V1读取、重建与重放路径保留。V2工程知识直接复用已授权精确读取的三个发布包，不再追加一次可见条目查询来截取投影。
- IP-10.1/10.5：同一查询服务支持冻结V2代际及实际成员清单，精确旧代际允许superseded但不接受building；公共/工程成员在同一collection按同一可见集合双路召回和原RRF。`RetrievalFrozenFactReaderV2`从C04读取冻结清单和实际manifest，再从精确公共发布/解析或工程知识回查当前资格及正文；不能加新版本、放入外国工程点、重复成员，或在部分成员撤权后静默返回剩余集合。正式登记前再次复验来源，查询途中撤回不生成正式结果。清单与读取字节按原策略有界，逐成员查找使用Map。
- 已通过的增量行为回归共9个文件266项：核心检索/查询服务/生命周期3文件190项，Worker检索2文件30项，真实PG资料发布及PG/Qdrant检索3文件38项，真实Qdrant V1/V2质量1文件8项。质量用例沿相同固定中文合成语料、固定向量、原阈值和统计方式参数化两种布局，覆盖两路/RRF、来源隔离、p95、V2精确回收和重建；固定向量替代Embedding，不作为真实模型验收。
- 正式`entrypoints.test.mjs`98项中96项通过，2项因新增公共索引事件尚无正式宿主绑定而拒绝就绪。继续调查确认：正式部署质量门和数据集只接受V1工程三槽位；公共模型/工件入口也尚未消费真实材料授权决定，不能借工程能力绕过。这与独立组合/端口测试不同，不能据前述测试宣称完整公共宿主可用。
- 已形成待确认的[公共检索正式宿主补充方案](../../../artifacts/reorganize-materials-and-governed-project-rules/public-retrieval-host-supplement.md)：独立公共策略、模型/工件资料授权传递、V2部署数据集与质量门。方案建议固定基准检验检索配置，每个新资料代际单独完整对账，沿用阈值且不要求用户逐文件标注相关性。涉及新增公共配置/模型信封及清单外质量门文件，按施工图§7向用户升级，批准前不修改新增范围。
- 10.1/10.5及正式HTTP/UI仍未勾选，整体保持21/40；尚需生产输入冻结、正式查询入口、质量宿主及逐步实机验收。不启动开发服务器、不改原验收库、不调用真实LLM/MinerU、不提交、归档或创建verification。
- 最终增量全仓`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`通过；相关源文件/测试ESLint与Prettier、`pnpm deps:check`、OpenSpec严格校验及`git diff --check`通过。类型检查发现的可选事务上下文与工件引用联合问题已在本轮修正；正式宿主2项失败按上述待确认补案保留，不写为通过。

### 2026-11-11 运行核查补录与纠正补充批准

- 用户已答复“采纳，更新施工图并继续实现”，[运行核查补录与纠正方案](../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-manual-check-recovery-supplement.md)标记为2026-11-11已批准。已同步design D-07/D-08/D-12、implementation-plan IP-01/IP-07/IP-10～IP-12及§7，以及`domain/contract-kernel`、`identification/graph`、`knowledge/project-rule-compilation`、`risk-assessment/engine`四份delta spec。
- 规划事实为：原输入快照与工作计划保持，补充工件沿C04及运行状态`projectRuleSupplementRef`精确消费；缺核查形成真实等待，恢复保留任务、检查点及已耗用预算；V2核查用带理由的`supersedesCheckRefs`显式纠正同工程/规则/真实对象/空间/观测时点记录，历史不改写且不按最新自动覆盖。正式writer证据核验、HTTP/UI和同一C03事务仍待实施，不新增迁移、依赖、模型、数值预算或审批。
- 本轮只同步规划工件；10.1～10.4、11/12等对应复选框保持原状，现有任务计数不因本案采纳而改变。未创建verification，未运行typecheck，未提交或启动服务；实现与行为回归须在后续获得宿主证据后另行记录。

### 2026-11-11 I1、核查写入与补录恢复阶段实现

- IP-10/IP-12：部署模块已实现并测试`createDeploymentGovernedIdentificationInputV2`，组合精确准备/工序模型、C11读取冻结、逐context正式规则和公共资料分页后冻结检索清单；多个覆盖定义返回选择等待，索引未就绪返回真实未就绪，权限异常不转换成空结果。正式宿主尚未注册该生产者，不能把合成端口与真实规则核心的组合测试记为正式I1全链证据。
- IP-01/IP-07：唯一契约新增运行补充、核查纠正及精确核查回执引用；核心补录只展开原清单内的manual-check成员，保持原快照不变，拒绝错工程/输入/范围/既有目标变更。纠正按显式旧记录关系处理，缺失、跨身份、重复与循环不成立；独立矛盾结果继续阻断，未被选中的新记录不改变旧运行。
- IP-07：Postgres store已增加`recordManualCheck`与冻结核查就绪读取。新写入只接受人工V2事实，当前空间资格在幂等回放前检查；规则发布/成员、空间及纠正链均精确核对，原表JSON保存真实目标、理由和审计。真实PG覆盖原键重投、异载荷冲突、未知结果后显式纠正、冻结清单不自动吸收新记录及审计失败回滚。对象/证据验证器在这些事务用例中是明确的合成窄端口，正式file/manual/interface验证和HTTP接线仍待完成。
- IP-10：C24已增加规则核查等待与精确补充恢复门禁，先推进已就绪工作项，未就绪项不启动Agent；补充引用随游标、LangGraph通道/检查点和C04父引用保留。真实LangGraph/PostgreSQL用例证明另一工作项先完成，补录后原运行完成，原输入快照/工作计划和已完成任务不重建；知识准备等待不能用核查补录恢复。该用例的规则、C21与C08仍为合成窄端口，不代表正式宿主或真实C08用量取证。
- IP-10：C21候选/审阅/模型上下文沿同一可选精确补充引用传递。模型上下文重读使用任务冻结引用，后续补录不扩张旧上下文；引用与正文不符返回依据漂移，缺解析端口不静默忽略。C24精确上下文读取从原运行游标提供补充引用，不改内嵌原快照及工作计划的一致性检查。C21核心22项及C24/C21的PG读取接缝合并3文件48项通过；真实补充解析器/正式宿主仍待组合，不以这些回归代替端到端证据。
- 本阶段合并证据为9文件229项通过：契约、规则核心、识别图核心、规则PG、Worker图、部署组合6文件181项，以及C21核心/C24与C21的PG读取3文件48项。最新全仓16GiB类型检查、相关ESLint、依赖边界、OpenSpec严格校验、最终改动清单格式与diff检查通过。10.1～10.4及11/12相关任务仍不勾选，整体24/41；未启动开发服务、改原验收库、提交、归档或创建verification。
- 下一接续点：为C24 `governedRules`及C21 `resolveRuleSnapshot`提供真实补充工件/核查读取与目标校验组合，完成file/manual/interface证据核验、补充形成及命令入口；取得正式I1冻结→等待→补录→原运行恢复的宿主证据后再注册完整路径。现有I1生产者和已通过的核心/C24行为应直接接续，不删除后重写，也不重新申请本补案已批准的契约。

### 2026-11-11 真实核查证据与运行解析组合

- IP-07/IP-10：规则store新增按工程及精确checkRef批量读取、当前空间资格复验，以及C04补充工件精确读取；冻结就绪与补录共用同一核查解码。`createDeploymentGovernedRuleRuntimeV2`逐个读取原补充链，核对原输入、操作者、前一补充、真实核查的规则/对象/空间/时点，并调用唯一核心补充算法；不重选规则或资料，不改原快照。C24与C21已注入同一解析器。缺工作项空间context返回`BUSINESS_BLOCKED/project-rule-context-missing`，不把空集合当成核查通过或可补录等待。
- IP-05/IP-06/IP-10：`MaterialArtifactReaderV1.readFileEvidence`按原件和精确解析验证真实段及定位，复用原检索块定位映射，保留V1/V2。监测store的`readDeliveryRecordEvidence`按精确交付与recordKey读取真实V4样本；原契约要求交付内recordKey唯一，查询最多两条，非法重复拒绝。复用原样本mapper和当前空间/来源复验，不扫整批、不新增迁移。C11补既有外部事件的精确登记空间窄读，正文仍由风险事实reader验证。
- IP-10/IP-12：真实目标reader按精确已发布工序模型核对节点/装备/构件，按既有序列或风险事件核对测点/事件及空间。`createDeploymentManualRuleCheckValidatorV2`组合file/manual/interface证据核验，拒绝错工程、范围、序列与接口来源；宿主提供`recordManualCheck`端口并传真实知识reader。规则读取store与可选编制策略解耦，无编制策略时保留读取/人工核查端口且不登记空Agent任务。HTTP命令入口和完整正式业务流程尚未完成。
- 本阶段按最终用例去重为7文件223项：materials PG16项、C11 PG49项、部署composition23项、部署material-domain4项、监测PG13项、规则PG14项、部署entrypoints104项。命令为`pnpm exec vitest run`上述既有测试路径、`--maxWorkers=1`，分组执行且全部通过；组合里的对象/证据端口用例明确为合成端口，文件、监测、规则与权限持久化分别有真实PG证据，不能把它们合称正式I1全链或真实模型验收。最新全仓`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、相关ESLint、格式检查、`pnpm deps:check`及OpenSpec严格校验通过。
- 已发现并向用户提出事务阻塞：[runtime-supplement-transaction-boundary.md](../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-supplement-transaction-boundary.md)。C04 `put`独立提交清单/审计/回执，现有C24在随后C03事务登记业务；不能直接实现原补案的所有登记整体回滚，原恢复入口还会提前登记接收回执。建议A明确沿既有C04预写、业务接纳/游标/业务审计/成功回执原子提交，失败可保留无接纳引用的预写工件；另一选项需先设计C04准备/事务登记公共接口。施工图§7要求事务语义改变先确认；当前只创建待确认补充文件，未更改已批准事务语义，也未实现依赖该选择的补充形成与成功恢复接线。
- 正式I1生产者继续保留且尚未注入：同一真实PG/C04/C06下的C15准备、C17工序/机理/标准/案例/证据组合发布及工程知识active代际仍须在原fixture中连接，之后取得冻结→等待→补录→原运行恢复证据，再注册完整路径。不得另起fixture数据库冒充同一链路、使用合成published reader或只建公共资料代际便宣称prepared。
- 整体仍24/41，10.1～10.4、11/12相关任务不勾选。未启动开发服务、修改原验收库、操作UI、调用真实模型/MinerU、提交或推送，未创建verification或归档。

### 2026-11-12 核查补录事务边界与公开恢复接缝

- 用户已采纳[runtime-supplement-transaction-boundary.md](../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-supplement-transaction-boundary.md) A方案，并授权普通缺口在既有边界内自主推进；§7已同步。已批准事务为C04独立预写正文与清单，同一C03事务原子接纳补充、更新游标、登记业务审计和恢复成功回执；提前提交的恢复请求回执不表示成功，checkpoint在业务提交后恢复，失败按已提交游标续接。原历史“待确认”保留，本记录作为2026-11-12接续事实。
- 本轮实现公开ports唯一`ProjectRuleRuntimeCheckSelectionV1`（原必需清单、规则、checkRefs）；部署`prepareSupplement`读取真实核查并生成补充工件；C24 checkpoint在补充业务已提交时从wait恢复且不跳过I3；C30将公开selection原样传给原识别子运行。I1/I2共用core `processNodeFactsOf`，仅在实际适用节点×空间全部覆盖后继续；C17 fixture可复用同一C15 DB世界。
- 确凿验证：Worker `identification/graph/runtime.test.ts`与PG规则store两文件67项通过（旧53＋14）；增加checkpoint场景后聚焦“核查补录原子”3通过、51跳过（当前Worker54）。C30 `risk-flow/runtime.test.ts`聚焦“核查补录选择”1通过、61跳过。`composition.test.mjs`、core `identification/graph.test.ts`、contracts `material-domain.test.ts`三文件91项通过；补I1/I2同适用性聚焦1通过、23跳过（composition当前24）。
- `scripts/deployment/material-domain.test.mjs`完整5项通过，包括同库C15准备→C17五包真实审阅发布→C08合成模型候选真实登记→工程规则确认发布→正式I1在索引未就绪时明确waiting。父任务正继续扩展真实Qdrant成功冻结，尚未验证，不得记作成功。
- 最新16GiB全仓typecheck、此前相关ESLint、`deps:check`与OpenSpec严格校验通过；父任务新改mjs尚未最终lint，不能写最终全通过。真实目标/证据writer、成功I1→等待→补录→原运行恢复的正式整链、C22/RA/HTTP/UI仍未闭合，不宣称完成。整体24/41，未勾选任务、未生成verification、未提交，任务历史原地保留。

### 2026-11-12 真实双索引与原父子运行恢复

- IP-10/IP-12：同库 C15 准备、C17 五包实际审阅发布、C08 合成候选真实登记和工程规则集中确认后，实际 Qdrant 1.19 双索引通过部署质量门并激活。正式 I1 先缺规则等待、再缺索引等待、最后成功冻结 V2；两个适用工序缺核查均明确等待。
- 真实 CSV 文件证据经正式 `recordManualCheck` 登记，工序对象来自实际 C17 发布。新登记不自动改变旧快照；C30 公开恢复把选择送到原 C24 子运行，接纳补充后进入实际 C21 基线查询和 C08 检索审阅任务。精确任务模型输入可读且保留原补充，旧版本父恢复返回 `STALE_VERSION`，任务身份、预算台账、原输入和工作计划保持；未触达的 C22/RA 端口明确断言未调用。
- 修复三处真实接缝：Qdrant weighted RRF 与项目公式不同，改为两路实际召回后复用唯一公式确定性融合；同代际质量基准沿原登记来源范围摘要投影，防止测量者摘要覆盖正式索引；C21 共享事实读取按查询身份重新签发读取凭据，不沿用任务启动凭据。完整决定见 `../../../artifacts/reorganize-materials-and-governed-project-rules/retrieval-fusion-consistency-supplement.md`。
- 正式宿主已注入 I1 producer；缺规则或共享检索能力明确等待，新业务不退回 V1。规则不足仍优先返回规则未就绪，再检查检索依赖。旧 V1 运行保持原读取路径。
- 证据：检索 core/真实混合基准 131 项及三距离 Qdrant adapter 13 项通过；部署质量/组合 45 项通过；清理后 materials/组合 32 项通过，核心 C21/C22 98 项通过；完整部署宿主聚焦 1 项通过、103 跳过。最后一次类型构建与相关 ESLint/format、deps、OpenSpec strict 已通过；随后 C22 提交前规则检查仍在实施并需重新构建回归。
- 旧 V1 CSV 文件证据定位已改为按服务端解析 alias 和段 ID 读取登记 locator，不从文本块猜定位；原 adapter 16 项通过。部署整链使用真实 PG/C04/C06/Qdrant/LangGraph，但模型与 embedding 为合成输入，不替代真实 LLM、MinerU 或用户实机验收。
- 后续继续 C22 提交前规则门禁与逐规则确定性消费、RA、处置/报告及 HTTP/UI。任务整体仍 24/41，不提前勾选 10.2 或生成 verification；未提交、推送、归档或改原验收库。

### 2026-11-12 C22 正式提交前规则资格检查

- 按 `../../../artifacts/reorganize-materials-and-governed-project-rules/candidate-closing-rule-gate-supplement.md` 扩展现有 C21 窄读输入联合，可按候选已冻结的完整模型上下文集合引用读取；按既有 resultId 定位后检查精确版本、工作项及正文，继续使用该上下文原补充。陈旧版本、跨工作项及补充错配拒绝，旧检索工件定位保持。
- C22 仅对实际接纳的 V2 组读取成员候选，按精确上下文去重，在最终权限复验后、正式记录事务前重新调用同一 C21 来源与核查检查。来源不就绪时不写正式记录、回执或事件，不调用模型，原候选/校验保持。V1 的既有收口路径不增加该读取。
- 核心 C21/C22 先合并 98 项通过；新增来源撤回/解析纠错阻断的表格用例并复用原自动路线 fixture 后，C22 完整 78 项通过。C21 与 C22 Worker/PostgreSQL adapter 合并 3 文件 57 项通过；同库部署与组合最终 32 项通过。上述撤回用例通过窄读失败模拟来源门禁，不冒充真实模型或现场验收。
- 生产改动与新增测试的全仓 typecheck、相关 ESLint/format、deps 和 OpenSpec strict 通过。辅助测试委派未产出文件已关闭，测试由主任务完成，无活跃写入 Agent。
- 输入声明缺少实际数据绑定，唯一表达式求值器尚未接入生产调用；不把模型收到规则视为确定性验证。用户已选择本期同时增加 Agent 运行事实提取，决定记录见 `../../../artifacts/reorganize-materials-and-governed-project-rules/rule-input-execution-decision.md`，后续按 `../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-fact-extraction-supplement.md` 补充规格与施工图。逐规则约束、RA 及后续业务/UI仍未完成，10.2 不勾选；新增事实提取任务前整体为 24/41。

### 2026-11-12 IP-15 运行事实提取起步

- 用户明确选择本期同时增加 Agent 辅助提取运行事实；已同步 D-07、IP-15、PR-R13/AG-MR03 和 10.5～10.7，当前 24/44。规划保留当前模型精确引用，独立任务 profile 4 turns/累计加权 2M/输出权重4，继续统一 harness，不在业务代码硬编码预算。
- contracts/project-rules 新增唯一时空要求、实际来源联合、清单、类型化候选/缺项、接纳证明与事实集合；Agent 不能自报人工确认或 human-statement。输入声明新增可选估计许可和 assertion 执行语义，旧正文解码保持。监测特征枚举移至唯一 contracts/vocabulary，core 原出口重导出，样本引用复用 engineering-workspace；首次未构建便跑监测测试导致旧 dist 出口缺失，已按先构建后测试纠正，原三文件62项通过。
- 新 core/project-rules/runtime-facts 模块的接纳前校验复用唯一表达式求值器检查类型/单位/值域；必需输入绑定原规则 context/required manifest，登记值由 reader 返回，错对象/时点、来源失效、越界及重复拒绝；语义陈述和获准估计只能进入待复核，报告缺项不视为就绪。6项核心用例通过，尚未形成正式接纳或实际 Agent 任务取证。
- 已追加 C08 rule-fact-extraction taskType、content-artifact 结果族、独立定义/策略及两个类型化只读工具，以及现有助手类型标签；新增原 C08 注册/白名单用例后正在全仓构建。注册定义不等于正式宿主能力就绪，不提前勾选10.5/10.6。
- 下一步必须接 C04 实际来源/候选、C07 领域复核提案及原 C08 waiting-user-confirmation 续接：不能先完成任务再新建模型任务重置预算，批准不额外调用模型/消耗新turn，打回才在原上下文下一turn。随后接唯一规则求值、安全条件违反作为风险证据、C24/RA等待恢复、部署/HTTP/UI。尚无新依赖或迁移；所有 Agent 已关闭，原验收库/研究资料/未提交改动保持，未提交推送归档。

### 2026-11-12 IP-15 领域复核等待与独立策略目录

- C08 复用原 execution JSON、租约事务及 waiting-user-confirmation，增加类型化领域复核引用和任务定义的请求/解析端口。候选需复核时先保存原行动用量，再登记实际等待；未决定不调用模型，批准沿同任务收口，打回将反馈追加原 transcript 并在原预算进入下一 turn。原命令确认保持。Worker 合成回归覆盖等待重入、批准零新增模型/turn/token、打回保留上下文与累计用量；不代表正式事实提取模型已运行。
- C07 新增 rule-facts 类型、精确原候选/修订候选批准与打回联合。事实与评分窄读复用同一内部实现，分别校验类型，返回真实决定与原因；原审阅页沿唯一选项构造器和中文类型标签消费。真实 PostgreSQL 验证 pending、批准/打回、错候选版本及类型不可借用，原评分全部回归保持。
- 独立持久策略改为唯一 budgetPolicyRef，部署目录按同工程已批准 V2 预算和精确 harness 解析，拒绝错版/缺失/V1/内嵌预算；不在业务代码复制数值预算。补齐唯一 AgentTaskResult 完成联合中的事实提取分支，原 C08 注册和实际完成结果解码回归通过。尚未在正式宿主注册提取任务，不显示能力已就绪。
- 真实 PostgreSQL C08 测试验证已登记接受候选/校验、原输入及父运行绑定、幂等等待、租约释放；隔离库注入审计失败后，等待状态、执行引用及回执整体回滚，用量保持，同键恢复后可以成功。全文件24项通过，不修改旧 migration 或原验收库。
- 本轮相关回归合计10文件267项通过：contracts资料/接口工作流、core事实/C08/C07、Worker runner、PG C08/C07、部署目录及Web SSR；随后两个受影响文件85项重跑通过，不重复计数。最终全仓typecheck、相关ESLint/Prettier、deps及OpenSpec严格校验已通过。无新依赖、迁移、开发服务或实际模型调用。
- C04 实际来源/事实集合与必要修订候选收口、事实任务正式组合、唯一表达式生产消费、C24/RA等待恢复及HTTP/UI整链仍未完成；10.5～10.7不勾选，整体24/44。只读scout已关闭，未提交/推送/归档或创建verification，现有未提交改动保留。

### 2026-11-12 辅助工件整理与事实接纳组件

- 按用户要求，将19份非正式change文档移至根 `artifacts/reorganize-materials-and-governed-project-rules/`，正式工件和辅助文档的引用同步更新；change目录仅保留元数据、proposal、design、implementation-plan、tasks和specs。后续验收清单也规划在artifacts下；未创建verification。旧辅助路径搜索及相对链接检查无遗漏。
- IP-15核心接纳与求值已完成。C04保存实际manifest/候选/校验、来源工具观察和不可变事实集合，写读同限16MiB；C07原候选批准、精确人工修订及打回走真实决定。原文陈述/估计须人工确认，修改后的语义事实标为human-statement；缺项保留，不伪造观测。接纳按requirement索引，避免逐项扫描候选。
- Worker fact-composition/fact-runtime复用C08执行目录→来源分页→原文读取→候选→复核等待。真实PG打回续接发现待写游标未清空：新turn预算已经递增，候选却携带旧turn；在反馈耐久后清除临时游标，保留原版本/预算校验。真实C08/C04/C07测试验证4次模型调用后等待，打回后同任务第2turn修订，原文和反馈仍在上下文，批准零新增模型/turn/token。授权、来源reader和模型响应仍为合成输入。
- 正式来源组合reader已具备冻结集合身份检查、真实文件正文、登记观测、快照样本与特征读取。旧文件证据沿已登记原件/解析alias和真实定位转换；监测值/单位/时空由服务器返回，插值不作为实测。人工规则核查的登记观测读取同步修正当前授权branch，与原monitoring store一致，未改变能力或审批。
- 来源组合的单元回归使用合成快照/观测；另在隔离PG经原生转换器生成真实JSON-LD，再由真实materials/C04/C06读取正文，并拒绝冻结集合外的解析引用。该项冻结来源投影为合成输入，不冒充C24/RA生产者或真实LLM。完整部署material-domain 6项通过，包含原有Qdrant与父子运行回归。
- 证据：规定核心3文件55项，连同C04适配器、事实Worker和部署两文件合并7文件95项通过；C08通用runner/PG适配器与事实Worker3文件69项另通过，二者含重叠Worker用例不相加。Worker测试改用公开adapters入口及同一事务/引用检查器。最后索引优化后核心事实11项重跑通过，全仓typecheck、相关ESLint、依赖边界、OpenSpec strict、diff检查及19份辅助工件相对链接检查通过；相关生产/测试文件格式检查通过。
- 已勾选IP-15核心10.5，整体25/44；10.6/10.7保持未完成。正式RI/RA冻结来源生产、同一任务引用接纳/等待恢复、独立宿主注册、HTTP/UI与实机仍需继续；未提交、推送、归档、启动开发服务或操作原验收库。所有辅助Agent已关闭，既有未提交改动保留。

### 2026-11-12 RI正式冻结来源与独立事实宿主

- IP-15按补案§9接入`createDeploymentIdentificationRuleFactSourcesV1`：从C24原登记输入读取真实识别父运行/工程规则快照，再经原C15/C17准备窄读取得保留集合；按原件、精确解析及冻结段集合展开真实locator，只列保留段，不取current目录或重解析。真实PG测试发现materials解析成果的segmentSetRef是VersionReference，已与冻结SourceSegmentSetRef.reference正确比对；不同解析仍拒绝，不降低校验。
- C15保留样本集合传入同一来源reader；排除样本不能再被候选使用，含排除样本的原特征不冒充有效特征，也不隐含重算。原快照自身证据只供已选监测值的资格核对，不自动扩成可选择的原文来源。一次来源操作按实际context读取正式规则输入，50个并发输入共享一次读取；回归先复现50次重复查询，修正Promise在首次await前登记后通过，后续操作仍重新读取。
- C04事实端口支持异步`sources(task, manifest)`，传刚读取的实际清单；原Worker真实PG批准/打回/恢复用例已改为异步来源，并核对原输入仍在。没有新增任务、预算、模型/工具次数限制或依赖。
- 正式宿主增加独立rule-fact-extraction策略的模型能力/共享策略检查，按原C08注册定义并接入现有模型分发链；配置缺失不注册，来源缺失拒绝构造。该任务与project-rule-compilation配置独立，未启用完整模型时原件维护照常。当前实际来源生产分支为RI；RA不借用RI快照或当前规则冒充依据。
- 同库部署测试在真实C15准备→C24冻结及C30父子运行场景中，调用新生产者读取真实原件/解析/正文；该来源探测的任务身份为合成输入，不冒充真实C08与C24整链已经接纳事实。原C08/C04/C07任务预算与等待另由真实PG、合成来源/模型用例取证。本轮未调用真实业务LLM或MinerU，也未进行UI验收。
- 证据：部署入口/组合2文件134项通过；组合、material-domain、事实adapter/Worker及策略目录5文件84项通过，包含完整原部署6项，二者有重叠不相加。并发读取修复后组合30项重跑通过。全仓typecheck、相关ESLint/Prettier、deps、OpenSpec strict与diff检查通过，辅助工件继续在根artifacts。
- 只读scout确认RA输入当前没有projectRuleSnapshot；后续须按已批准RA-MR01在原准备阶段冻结，并独立保存核查补充与事实集合引用。C24/C03事实集合接纳、按依赖范围等待/恢复、RA及HTTP/UI尚未实现，不勾选10.6/10.7，整体仍25/44。未提交、推送、归档、启动开发服务、操作原验收库或创建verification；辅助Agent已关闭。

### 2026-11-13 运行事实 HTTP 与复核界面补案批准

- 用户明确批准[运行事实 HTTP 与复核界面接线补案](../../../artifacts/reorganize-materials-and-governed-project-rules/runtime-fact-http-ui-supplement.md)，补案状态行已改为已批准。本次只同步规范性决定，未写生产代码：design D-07 记事实复核读取与同候选批量修订的约束（只替换列出操作、保留原候选与 manifest、沿同一校验器与真实来源 reader 重校验、只保存修订不写 C07 决定），D-15 记两条工程事实路由与 `domainReview` 安全投影、`agent-task.resume-task` 用户补充分支；implementation-plan IP-11 记 `RuleFactsReview.tsx` 与既有复核页/运行页复用，IP-12 记两条路由载荷、权限分支与 C04/C03 事务，IP-15 记唯一 Schema 声明位置与恢复联合。
- 四份 delta spec 新增稳定 Requirement/Scenario：HTTP 侧承载 facts/sources/source 分页读取与同候选批量修订命令，Web 侧承载事实表、批量编辑、原文按需读取与缺项定位，Agent 运行时侧承载 `domainReview` 安全投影与用户补充输入的 typed 恢复，规则编制侧承载事实读取、来源复验与修订后重校验。C07 三分支决定与 RI/RA 接纳事务的表述未变。
- 10.6/10.7 保持未勾选：补案只落规范，未实现任何 HTTP 路由、UI 页面、恢复分支或验证证据。验证只跑 `openspec validate reorganize-materials-and-governed-project-rules --strict --no-interactive` 与 `git diff --check`。未提交、未推送、未切分支、未归档、未创建 verification、未启动开发服务、未操作原验收库、未新增依赖，既有未提交改动全部保留。

### 2026-11-13 派生共享契约补充与实施

- 用户明确批准[工程派生摘要共享契约补充](../../../artifacts/reorganize-materials-and-governed-project-rules/derived-sharing-contract-supplement.md)方案 A。design D-05/D-15、implementation-plan IP-01/IP-04/IP-12 与 MAT-R05/MAT-S06/MAT-S15/MAT-S16 已同步并实施。
- 唯一 `share-derived` 接入来源工程与用户明确正文，按 UTF-8 字节限256KiB且保留原文本。原 core 服务检查两类当前资格，同一材料 store 经 C16 窄读核验真实有效发布，经 C04 当前资格读取正文并逐项核验文件/交付证据。工程共享依据与公共文本/解析分开保存，公共原件无私有父引用或证据；现有 C03 prepare/ready 审计和回执关联来源，无新表或迁移。部分失败草稿不能发布，同键重试沿原冻结依据恢复。原 publish 在预写前及原事务内复验来源，沿 C07/C16 真正确认；已发布摘要不随工程来源撤回静默改变。
- 正式 `material-library/commands` 仅在真实端口注入时注册并出 OpenAPI，基础/完整宿主复用同一命令服务。当前资料资格包装沿已复验的 C06 context 使用其实际派生能力；系统与工程归属、主体和 context 引用仍匹配。共享工程判权使用本次公共会话上下文定位，修复跨天重投错误复用过期授权；业务命令及回执仍按原幂等键。
- 证据：核心/契约/HTTP三文件116项通过；资料/监测PG两文件29项通过，完整资料部署6项通过；空白安装真实HTTP聚焦1项及工件当前资料资格4项通过。后续正文保留/空白拒绝补充后核心19项通过。以上组合有重叠不累加。部署共享使用实际权限包装，普通无工程读者可读取已发布摘要，但不能读取工程原件或维护者来源关联；未发布/跨工程来源、撤权重投、审计故障无成功回执、部分草稿发布、跨天重投及来源撤回均验证。合成业务来源与模型不代表真实LLM或实机验收。
- 全仓16GiB类型构建及修复后的全仓增量构建、相关ESLint/Prettier、deps、OpenSpec strict与diff检查通过。AGENTS补共享约束与规格入口。4.2已勾选，整体26/44；11.1和10.6/10.7等未完成项保持。未创建verification、未归档、未提交、未切分支、未启动开发服务或操作原验收库，既有未提交改动保留。

### 2026-11-13 后续资料 HTTP 载荷缺口

- 只读核对确认采用GET、公共原件/解析GET尚无唯一公开查询/结果，工程导入命令也未接入既有placement/纠错动作；路径批准不能代替载荷闭合。已形成[资料读取与工程资料命令补案](../../../artifacts/reorganize-materials-and-governed-project-rules/material-http-read-contract-supplement.md)，等待用户确认；未据此修改生产契约。
- 公共批量上传、编制GET/POST及UI仍沿原任务推进；本次补案不宣称完成这些入口，也不勾选11.1/11.3或12项。

### 2026-11-13 检索任务与当前文档核验

- IP-10规定检索/知识13文件回归首轮323项通过、1项失败。失败仅为C17组合替身未支持当前C16按subject读取所需的innerJoin，导致返回技术错误而非预期业务缺项；已在原fixture补接缝，并将断言收紧到BUSINESS_BLOCKED/required-release-unavailable，去除内部SQL表名断言，完整C17组合14项通过。其它12文件310项通过，包含真实Qdrant双路质量、共享集合隔离与指定代际回收。公共正式宿主及实际embedding证据仍引用11.4，不将合成向量或语料当作甲方质量结论。10.1已勾选。
- IP-14当前文档与实机清单完成，14.1已勾选；CONTEXT明确共享摘要、运行事实与核查补充，AGENTS保留规格入口，清单所有实机步骤保持未执行。整体28/44，14.2、10.6/10.7及其它未完成项不据此勾选。评估规定两文件34项通过，其完整交付仍待对应场景核验。
- IP-10.4只读核对：处置候选保留实际assessmentInputSnapshotRef，但尚未投影V3工程规则及运行补充/事实；校准的评估窄读仅返回原评分依据，评分发布也尚无对应source-impact事件；报告只投影原六类业务事实，缺规则依据/旧依据状态的明确输出契约。已核对recommendation唯一context/候选Schema、C25窄读、report-fact Schema及评分发布/影响事件路径；不能仅凭原处置/校准/报告测试通过勾选10.4。后续须先闭合精确依据传递和输出字段，沿原三项校验、评分发布与C31/C35，不复制评分或直接切换旧运行。只读Agent已关闭，未擅增公共字段/事件或权限。

### 2026-11-14 A04 公共发布与指定范围实机续办

- A03 已获用户核验，A04 沿原隔离空库实际完成普通无维护读者创建及首次改密、共享规范发布、指定读者参考发布。取消零发布请求；真实 C07 决定、C16 发布和审计引用逐一对应。普通读者原件/正文可读，未列入范围的维护者读取指定参考元数据和原件均404，目录省略该资料。当前3账号、0工程、0 Agent任务；实际工程私有对象隔离留后续取证。
- 发布页补齐已批准的可见范围：复用唯一 visibility Schema 与原命令，指定空账号禁发，范围进入确认意图及摘要；没有新增目录读取权限、公开契约、迁移或依赖。原浏览器测试扩一项指定范围与取消行为，原共享发布/采用回归保留。
- 相关 Web 三文件92项、两项聚焦浏览器零重试通过；全仓类型构建、Web生产构建及相关ESLint/Prettier通过。全组浏览器仍待最终回归，不将历史36/37或本轮2项写成全量通过。
- A04 首次发布后的登录页空白未复现，原因未确定，日志保留；续办按保存回执跳过既有发布，取证SQL按真实列名修正。截图必须等会话检查及目录读取结束后捕获，避免把加载期无条目当作权限省略证据。
- 实机精确引用、截图和用户状态见 [acceptance-checklist.md](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。A04待用户核验；14.2、14.3不勾选，整体仍42/44，未进入A05、未创建verification、未提交或归档。

### 2026-11-16 A05 可见 Chrome 实机续办

- A04 已获用户核验通过。A05 在当前可见 Chrome 沿正式 UI 开通工程、指定负责人、登记工程及空间业务修订并采用已发布规范；采用精确原件、发布、授权范围、时点及审计均已只读核对，全库仍两份公共原件，无工程副本。当前3账号、1工程、0 Agent任务；未调用LLM、MinerU或embedding。
- 用户发现“采用到当前工程”的范围选项只显示内部ID、无法辨认实际区段，要求先记录。已记 A05-UI-01 并保留截图，未改界面或扩展契约；A05待用户核验且问题待修复，未进入A06。详见 [acceptance-checklist.md](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。14.2、14.3保持未完成，整体仍42/44，未创建verification、提交或归档。

### 2026-11-16 A06 多格式工程资料实机续办

- 用户同意保留 A05-UI-01/02 继续核验。A06 在当前可见 Chrome 批量上传四份现有C12合成样例，保留文件名为名称，保存类型/提供单位/交付时间/真实业务区段后确认登记。CSV/XLSX真实原生解析成功、表格可读；PDF/DOCX缺MinerU部署，来源及原件保留，解析失败按实际记录，没有模型替身或回退。
- 只读下载四份原件均200且字节等于上传输入，两份原生正文/表格/精确解析断言通过；PDF页面内原件预览失败但可下载，真实MinerU和PDF预览保持未决。当前可见Chrome停在XLSX正文，A06待用户核验，未进入A07。证据及精确引用见 [acceptance-checklist.md](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。14.2/14.3仍未完成，整体42/44，未修改业务代码、创建verification、提交或归档。

### 2026-11-16 A07 工程资料维护与显式纠错实机续办

- A06 已获用户核验，真实 MinerU 与 PDF 预览问题保留。A07 在当前可见 Chrome 对同一 XLSX 完成移除/恢复、原生重解析、旧解析精确读取与刷新、取消后确认显式纠错。资料修订最终4，placement修订3有效，成功解析2条、纠错1条；原件字节不变，重解析和纠错均未新增目录变更。
- 显式纠错是两份内容相同的合成成果引用更替演练，不代表真实解析错误修复。只读核对唯一纠错事件与原件/新旧解析/理由/审计一致，但事件仍pending、影响表为空，实际规则引用查询亦为空；下游消费、已发布规则及在途运行影响保持待补验。旧标签页实际返回IDEMPOTENCY_CONFLICT，不能替代STALE_VERSION证据；陈旧版本分支与跨区段更换尚未取证。
- 当前可见 Chrome 保留解析历史、资料修订4及两条成功成果，A07待用户核验，未进入A08。证据与限制见 [acceptance-checklist.md](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。无业务代码改动或真实模型调用；14.2/14.3保持未完成，整体42/44，未创建verification、提交或归档。

### 2026-11-16 A08 编制入口与缺部署前置取证

- A07 已获用户核验，先前未决项继续保留。当前可见 Chrome 进入工程规则页，列表通用加载失败，详情为TERMINAL_FAILURE；辅助只读查询取得404 NOT_FOUND。新建窗口空间可按名称选择，工序暂无数据、确认禁用，未提交准备/编制命令。
- 当前administration-api配置无projectBindings，基础宿主未注入ruleCompilation端口；编制会话/修订/反馈/Agent任务只读计数均0。需补齐完整业务宿主、工程绑定、已发布工序/配置及独立策略后继续真实编制。记录A08-UI-01：缺前置显示通用失败，不能算业务未就绪提示已通过；窗口字段拥挤亦留证，未擅改界面或配置。
- A08受阻、未通过，未进入A09。精确读回、截图及边界见 [acceptance-checklist.md](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。未调用模型、启动服务、后台预填业务结果或改代码；14.2/14.3保持未完成、整体42/44，未创建verification、提交或归档。
