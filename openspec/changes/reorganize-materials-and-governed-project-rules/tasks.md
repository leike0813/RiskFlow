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
- [ ] 4.2 实施 IP-04 的整版采用、预置与显式共享协调；运行 `pnpm exec vitest run packages/adapters/test/materials/postgres-material-store.test.ts`，验证两个工程共用一个公共原件、采用关系独立、新公共版本不自动升级工程；公共资料的无工程人工确认和共享发布事务在9.1/9.2闭合。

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

2026-11-11已批准补案的阶段回归：C21完整必需规则、C22真实证据及C04父引用传递、C24 V2往返、Worker与正式部署合并10文件373项通过（串行、隔离测试库）；前端API映射26项、契约/核心4文件135项另通过。V2模型请求与嵌入/向量工件使用真实上下文或已校验候选工件，撤权/工程根拒绝均在调用前收口，公共证据经生成→校验→分组合并仍保留原件/解析/定位。模型完整规则投影使用原一次调用及原预算；缺真实上下文工件的V2请求生成前拒绝。当前23/41，10.1/10.2仍缺正式I1冻结宿主、规则断言确定性消费及最终提交门禁，不据本组回归提前勾选。

2026-11-11已批准候选真实证据消费清单补入10.2：新增验证`pnpm exec vitest run packages/core/test/identification/candidate-finalization.test.ts packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts apps/worker/test/identification/candidate-finalization/runtime.test.ts`，核对V2原件/解析/定位完整进入原候选收口，旧V1和预算保持；清单采纳不代表功能验收完成。

2026-11-11已批准的正式识别输入冻结清单补入10.1/10.2：在原验证外运行`pnpm exec vitest run packages/core/test/identification/graph.test.ts packages/adapters/test/identification/graph/postgres-identification-graph-adapter.test.ts packages/core/test/identification/context.test.ts apps/worker/test/identification/graph/runtime.test.ts`，确认准备/恢复固定同一检索成员与正式规则，公共新版不扩张旧运行，V1历史保持；仅清单批准不代表本节完成。

- [ ] 10.1 实施 IP-01/IP-02/IP-09/IP-10 的V2公共/工程知识和原文成员、共享collection及000073、独立索引事件与同范围双路召回；运行 `pnpm exec vitest run packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval apps/worker/test/retrieval packages/core/test/identification-knowledge.test.ts packages/adapters/test/identification-knowledge apps/worker/test/identification-knowledge packages/adapters/test/identification/context/postgres-knowledge-retrieval-read.test.ts`，验证公共向量不逐工程复制、同一可见集合过滤两路及原RRF、原文无需提炼或采用、撤回不等索引消费、V2只删指定代际点和V1历史重放；真实Qdrant质量/性能不以mock替代。
- [ ] 10.2 实施 IP-10 的唯一正式规则快照/读取、V2 RI上下文信封、完整必需规则与候选约束；运行 `pnpm exec vitest run packages/core/test/identification/context.test.ts packages/adapters/test/identification/context/postgres-identification-context-adapter.test.ts apps/worker/test/identification/graph/runtime.test.ts packages/adapters/test/project-rules`，验证逐范围精确发布、多覆盖定义不猜latest、低排名强制要求完整参与、五项语义及旧V1保持，撤回/纠错登记后即使impact延迟仍阻断受影响正式提交。
- [ ] 10.3 实施 IP-10 的评估规则、人工核查及冻结评分接线；运行 `pnpm exec vitest run packages/adapters/test/risk-assessment/production-assessment-basis.test.ts apps/worker/test/assessment/runtime.test.ts`，验证所有需模型判断指标同任务、原P/C/矩阵计算不变、缺核查结果只阻断依赖范围。
- [ ] 10.4 实施 IP-10 的处置/校准/报告及跨阶段历史链；运行 `pnpm exec vitest run packages/adapters/test/recommendation packages/adapters/test/calibration apps/worker/test/risk-flow/runtime.test.ts`，验证原三项处置约束、校准不绕过工程规则修订，历史报告保留实际依据且不泄露受限正文。
- [ ] 10.5 实施 IP-10 的公共原文索引成员按唯一 V1/V2 正文联合精确读取；运行 `pnpm exec vitest run packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval apps/worker/test/retrieval`，验证公开正文、资料段、表格与邻块均来自同一精确解析成果，不以 current/latest 替代历史，也不跨成果或跨权限读取。

## 11. 正式HTTP与宿主组合

- [x] 11.4 实施2026-11-11已批准公共检索宿主补案（IP-10/IP-12）：独立公共策略、V2部署数据集/质量报告、精确材料授权读取及模型/工件/Outbox传递；运行`pnpm exec vitest run packages/core/test/model.test.ts packages/adapters/test/model/llamacpp-model-gateway.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/adapters/test/deployment/policies-readers.test.ts scripts/deployment/quality-gate.test.mjs scripts/deployment/entrypoints.test.mjs`，验证无工程公共权限、独立索引回执、真实固定基准/本代完整性、错配置/撤权/报告失败不就绪，V1保持；不改阈值、模型或预算、不要求逐文件标注。（规定7文件273项、Worker27项通过；正式材料宿主3项通过，末次与quality/entrypoints合并3文件125项通过。另在隔离库以真实C03/C04/C06、Qdrant1.19.0及本机qwen3-embedding:4b完成公共发布事件→双索引→质量报告→active→重投回执，正文仅嵌入一次、两个真实模型响应均写C04；4成员/1条合成查询、预热5次后20次查询p95约53.94ms，不代表代表性业务语义质量。全仓typecheck、相关lint/format、deps和OpenSpec strict通过。实际证据见public-retrieval-host-supplement.md；C21冻结、正式RI/RA消费及UI仍由10/12/14后续任务承担。）

- [ ] 11.1 实施 IP-12 的D-15正式路由、OpenAPI及类型化命令查询；运行 `pnpm exec vitest run apps/api/test/http-shell.test.ts`，验证无工程公共入口、当前会话权限、placement/解析纠错的预期修订与实际范围、影响分页、标准监测提交/查询回执及同id异载荷冲突。
- [ ] 11.2 实施 IP-12 的基础/完整宿主、编制Worker与browser fixture接线；运行 `pnpm exec vitest run scripts/deployment/composition.test.mjs scripts/deployment/source-ingestion.test.mjs scripts/deployment/risk-flow-composition.test.mjs scripts/deployment/assessment-composition.test.mjs scripts/deployment/material-domain.test.mjs packages/adapters/test/deployment/policies-readers.test.ts`，验证无模型或编制策略时仍可维护原件、编制能力独立未就绪，完整策略才注册独立任务并校验模型能力/共享定义，配置不完整拒绝且不假fallback，真实PostgreSQL checkpoint绑定实际run/thread/graphVersion。
- [ ] 11.3 实施 IP-12 的公共上传/解析归属解析与 V1/V2 正式读取；运行 `pnpm exec vitest run apps/api/test/http-shell.test.ts scripts/deployment/material-domain.test.mjs`，验证无工程公共入口按路由解析 owner，解析、审计、工件写入或完成登记失败不产生成功业务回执，公共资料段与表格按精确解析分页且不新增审批端点。

## 12. 现有产品UI内交付

- [ ] 12.1 实施 IP-11 的资料列表/阅读器接缝、公共资料中心及工程采用入口；运行 `pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`，验证无工程可进公共库、单击选中阅读、原件/解析历史及返回位置保持；工程资料可显式登记实际范围/状态/理由与精确解析纠错，影响按三级状态分页显示且普通重解析不出现纠错入口结果。
- [ ] 12.2 实施 IP-11 的规则正文/覆盖/来源/差异和RightDock真实对话；运行 `pnpm exec vitest run apps/web/test/project-rule-compilation.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/api-client-openapi.test.ts`，验证反馈绑定精确会话、陈旧草稿可定位、确认显示范围且取消不写入。
- [ ] 12.3 完成 IP-11 的三类监测及端到端浏览器交互；运行 `pnpm exec vitest run apps/web/test/source-ingestion.test.tsx` 和 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts`，验证拖放/批量/默认名称/一级分类、当前权限和真实HTTP导航；不以快照稿代替正式UI。
- [ ] 12.4 实施 IP-11 的公共资料阅读器消费唯一 V1/V2 正文联合；运行 `pnpm exec vitest run apps/web/test/document-workspace.test.tsx apps/web/test/source-document-content.test.tsx`，验证按精确解析显示真实段 ID、坐标、表格与邻块并保留解析历史，不出现伪工程/空间与占位正文。

## 13. 升级、预置与有界性能

- [ ] 13.1 实施 IP-13 的报告优先升级工具、预置包导入和初始化适配；将现有`config-operations.test.ts`最终迁移版本断言同步到000073，运行 `pnpm exec vitest run packages/adapters/test/deployment/config-operations.test.ts packages/adapters/test/materials/migration.test.ts scripts/deployment/material-domain.test.mjs`，验证隔离旧库副本、备份前置、旧目录/成员索引回填或待核对报告、再次升级及真实批准记录，000068～000072不被改写，原验收库不改动。
- [ ] 13.2 实施 IP-13 的混合资料/多解析历史基准；运行 `pnpm exec vitest run packages/adapters/test/materials/material-domain-benchmark.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts`，记录p50/p95、查询/扫描，验证既有授权门槛及分页/依赖影响工作量有界。

## 14. 文档、实机与最终核验

- [ ] 14.1 实施 IP-14 的当前领域文档及逐步实机清单；运行 `git diff --check` 和 `openspec validate reorganize-materials-and-governed-project-rules --strict --no-interactive`；可观察检查：AGENTS/CONTEXT只描述当前实现事实，验收清单包含页面、动作、实际结果、用户核验、问题及证据。
- [ ] 14.2 执行 IP-14/D-19 的隔离空库逐步实机验收和旧库副本重放；可观察检查：公共维护→建工程→采用→多格式导入→原件/解析→编制/反馈/确认→识别/评估→手工/接口监测逐步真实操作，每一步汇报后等待用户核验，分别记录真实模型/解析与合成业务输入，不后台预填或自动记成功。
- [ ] 14.3 完成 IP-14 的最终回归与范围核验；依次运行 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`、`openspec validate reorganize-materials-and-governed-project-rules --strict --no-interactive`；最终角色核对各IP证据与实机未决事项后按CLI生成verification，未通过项如实保留，提交/归档仍依用户授权。

## 续接记录（2026-11-09）

### 2026-11-10 来源影响核对与基础资料宿主

- IP-10基础已实施：contracts新增唯一正式规则快照/完整成员清单；C20新增V2知识/公共原文来源、代际/清单/结果及共享集合投影，旧V1按原形状读取。公共代际登记使用系统归属，旧三类槽位为null；现有C20事务路径同时处理V1/V2登记、激活及查询结果，原V1激活命令载荷保持。V2按来源和profile查激活，查询登记固定代际列表并拒绝缺失或跨工程代际，不依赖查询排序策略等于投影构建策略。
- 000073扩展原C20表和索引，旧迁移不改。首次迁移因同一ALTER中先改主键列可空而失败，已拆为先撤约束再改列；Foundation装载清单和旧C20 down/up夹具同步。基础/部署52项、C20 PostgreSQL11项通过；有V2事实时降级明确拒绝。临时诊断已移除，未改原验收库。
- 真实Qdrant新增公共+双工程共集合用例：公共重投不复制点，dense/BM25/融合均隔离另一工程私有点，对账只读指定代际，精确回收保留其它点。检索/core/Worker/迁移/部署合并10文件257项通过，之后V2激活/查询回归11项通过。公共索引事件、Worker及正式检索入口尚未接V2，10.1不勾选，不把这些工程证据记为完整共享检索交付。
- MaterialArtifactReader补有界`readParsedDocument`，沿原C04/C06按精确原件/解析读取并解码真实StructuredDocumentJsonLdV1，复用已有16MiB限制；真实CSV正文读取和公共合成简略结果拒绝的聚焦1项通过。公共原文索引将复用此入口与既有阅读块映射，不造sourceVersion或工程。暂无真实模型/MinerU/正式UI新验收，未提交、归档或创建verification。
- 公共原文检索与正式规则消费补充已获用户明确采纳：已同步D-12/D-13、IP-02/IP-10/§7、六份delta specs和10.1/10.2/13.1，计划000073、共享collection的V2联合、独立索引事件与精确规则快照/信封；尚未据此勾选实现任务。9.3范围回归已补非空选中成员的精确索引/纠错/移除和A/B→B/C差集，首轮14项通过，追加未覆盖范围待办保留后正在复跑。
- 用户确认后已将`events.mjs`及`lifecycle.test.mjs`补入IP-09/IP-12，闭合23类领域事件登记；四类来源影响绑定真实消费者，普通解析/规则通知/标准监测交付按实际消费状态显式登记。分发表从唯一消费者映射导出，并回归与领域事件Schema集合一致。评分恢复的合成host fixture同步注入材料端口；部署入口、生命周期、资料组合及完整组合4文件148项全部通过，包含真实PostgreSQL完整宿主和空白安装HTTP。
- 核对9.3发现部分空间变更误伤保留范围及空引用选中成员问题：资料placement/目录事件使用前后有效范围，scope-only变化只匹配差集；准备时目录检查沿同一语义。选中项必须在冻结来源中保存精确原件/解析等，发布不再补写null占位成员。现有资料/规则PostgreSQL2文件24项及全仓typecheck通过；新增多范围/无规则引用成员回归正在补充，9.3仍未勾选。采用修订具有新采用版本，其影响仍按实际版本变化处理。
- IP-10已形成[公共原文检索与正式规则消费补充方案](retrieval-runtime-design-supplement.md)，待确认V2成员/共享collection、精确运行快照/五项上下文信封和000073增量；未据此改生产契约。原验收库、真实模型/MinerU及UI未操作，未提交、归档或创建verification。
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

- 用户已批准 `scoring-provenance-design-supplement.md` 的真实评分条款来源与独立 `project-rule-compilation` entryMode/taskType。已同步设计、施工图和 delta specs；评分沿原 C19 正文/算法，文本依据使用精确条款引用，不伪造资料段。
- 已实现唯一来源联合、评分 schemaVersion 2 编制来源分支、来源/条款内容校验与关系比较；治理 DTO/评分页面区分历史文件来源及编制条款。前端 API/SSR 2 文件56项通过，C19/治理读取2文件58项通过。正式编制来源发布链尚未闭合，7.1/9.2不勾选。
- C08 新类型及结果族、workflow冻结输入和阶段已接入；核心增量应用逐项保存接受/拒绝与原因，冻结来源/范围，保护人工裁决，来源变化可以从旧草稿继续修订。核心、评估图及父运行3文件109项通过；来源/评分与契约3文件71项通过。原六类评估入口保持，新编制入口不进入评估子图。
- 新编制模型步复用同一 C08，固定任务/运行/actor、回放真实工具观察、检查候选序号，并保存候选与增量工件。模型步和薄 LangGraph 等待恢复10项通过；恢复不重建任务。Worker组合仍在实施，未接入生产宿主、不作为完整运行取证，8.2/8.3不勾选。
- `PostgresProjectRuleStoreV1` 已加入真实 C04 正文匹配、当前授权、任务终态/真实C30运行、冻结输入/反馈及预期修订检查；真实PostgreSQL 9项通过，覆盖完成草稿、失败保留有效草稿、审计故障全回滚、重投幂等及工件/版本错配。编制准备只读授权误要求维护资格的问题已修复，回归直接调用真实 `readPreparation`。该证据不替代9.2的正式确认入口或8.2的完整Worker链。
- 本轮发现首次评分编制的公共契约循环依赖：草稿仅能引用已发布评分，新的C19评分又要求完成草稿，Agent也无提交评分正文的类型化操作。可审阅补充方案见 `scoring-candidate-publication-supplement.md`，已请求用户确认；待批准后同步候选引用与集中事务发布契约，禁止用伪发布、自动预发布或跳过C19校验绕过。依赖该决定的任务保持未勾。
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
- 统一监测交付存在公共契约缺口，已形成[待确认补充方案](monitoring-delivery-design-supplement.md)：现有系统没有pointRef/indicatorRef对应的独立实体，建议改为精确monitoringSeriesRef、逐条真实证据及V4来源联合，并明确序列事务、更正和冲突选择。方案尚未获确认，不替代D-14、不据此修改标准交付契约；确认后同步design/specs/implementation-plan再继续。原验收库、模型配置及Git HEAD未改，未创建verification。
- 用户已于2026-11-09确认上述补充方案，已同步D-14、IP清单及三份delta spec。IP-06现以精确序列归一文件/手工/接口观测，手工主体与时间由服务端确定；接口保留声明的来源版本与上游键，同键重投即使更换本地deliveryId仍复用原交付，异载荷拒绝。文件逐条证据由真实登记段批量解析为原件/解析/定位，prepared路径保留原始输入、更正及基准依据。新V4使用原C14批次写入器，通用旧批次入口不能绕过交付登记插入V4。
- 交付按精确序列收口，每序列中的多个旧批次更正、样本、回执和审计同C03事务；失败有独立审计，已成功序列不因其它失败重复或回滚。显式更正只替代被引用的样本，同值多来源保留；不同有效值没有可适用裁决时返回BUSINESS_BLOCKED/monitoring-observation-conflict及精确序列，不按到达顺序选值。旧快照不改写。000071补齐上游唯一键、序列批次引用列表和快照来源授权投影，旧投影从原证据回填；目录/工作台不伪造非文件来源，不截断授权事实。旧C14测试夹具不再将当前监测表降级重建。
- 直接证据消费者已同步common唯一V1/V2联合：监测快照、实际值、触发事实、评估/预警记录、处置冻结依据及只读展示保留真实来源。新增两种非文件证据的确定性评估回归，P/C、矩阵和风险等级与原合成输入一致；评分算法、任务预算及模型配置未改。IP-07仍未勾选：已核对现有AST及D-06～D-08，评分成员接线、静态校验、覆盖和范围就绪尚待实施。
- 本轮验证：监测/工作台、评估取值及规则契约集中5文件90项通过；工程目录和工程工作台2文件25项通过；C14与PostgreSQL基础2文件37项通过；预警/处置及C14另3文件43项通过。补充错序列更正、跨两旧批次的审计失败回滚及撤权重投后，C14、确定性评估、资料契约及整理service最终4文件66项通过。最终全仓typecheck、改动TS/TSX的ESLint/Prettier、依赖边界、OpenSpec严格校验及diff空白检查均通过。仅使用隔离测试库和合成业务输入；文件测试使用真实原生解析，prepared工作台的合成证据已明确标记。未启动服务、未操作原验收库、未提交或创建verification，正式HTTP/部署接线及逐步实机验收仍未完成。
- IP-07继续实施：contracts/project-rules新增唯一结构校验结果，core/project-rules新增静态表达式校验、冻结来源/范围/成员/覆盖引用一致性校验与准备服务，包导出同步。静态校验检查全树类型、输入声明、量纲及精确方法签名，不执行方法；运行时继续使用原AST求值，评分继续使用C19的evaluateScoringRule。直接字面量除零静态拒绝，动态除零由运行时拒绝；未知方法不回退。
- 评分准备服务先检查工程边界，再按精确release/member去重读取正文，缺失形成结构化问题，不改取当前版本；现阶段仅有core读取端口，生产C19 reader、新编制来源绑定和宿主接线尚未完成。冻结manifest的来源与范围不能被候选改写，例外依赖环、伪覆盖引用及未确认用户补充均被拒绝。validation.valid只表示结构及引用一致性，不表示覆盖完整、可发布或语义正确。7.1/7.2保持未勾选，整体仍12/35。
- 条款覆盖补充方案已于2026-11-09获用户批准（[rule-coverage-design-supplement.md](rule-coverage-design-supplement.md)）：同一有界编制任务整理独立版本化条款清单，随规则草稿一并确认，逐条核对强制性、适用性和范围；人工核查结果按精确发布/规则/目标/时点消费。已同步D-06～D-09、IP-01/IP-07/IP-08/IP-09及两份delta spec，不新增服务、任务或前置审批；7.1/7.2等保持未勾选。
- IP-07阶段验证：规则目录、C19评分及资料契约3文件61项通过，使用合成业务规则；contracts独立类型构建及全仓typecheck通过，改动TS的ESLint/Prettier、依赖边界、OpenSpec严格校验及diff空白检查通过。未执行生产宿主、真实模型、MinerU或浏览器验收，未提交、归档或创建verification。
- IP-07条款覆盖补充现已落实到contracts唯一契约及core校验/服务：清单独立固定来源和解析，草稿/确认固定clauseInventoryRef，manifest可冻结baselineRef，不可变修订另存清单工件；类型化增量支持带理由的条款增改/删除。文件条款必须绑定真实原件与解析定位，用户补充直接引用已确认文本，不为其伪造文件或监测交付。基线变化保留理由及新版本；来源不变时不能删去、降级或排除已适用强制要求。
- 发布就绪逐条检查所列条款的覆盖，缺失、重复去向、待核对、未支持及未决事项按范围返回；A完备而B缺失时A可单独就绪。定义就绪与运行核查分开：精确工程/发布/规则版本/对象/观测时点的satisfied结果才解除所依赖范围，未知、未满足、缺失或冲突不放行，不选latest；同一时点的不同ISO表示保持等价。不声称代码证明条款发现或语义完整性，最终人工确认不变。
- 本轮合并回归3文件64项通过；补充合法不适用、核查跨范围隔离与时间等价后，规则核心19项再次通过。contracts/core独立构建、全仓typecheck、改动TS的ESLint、依赖边界及OpenSpec严格校验通过。7.2已勾选，整体13/35；7.1仍有生产精确评分读取/新来源绑定未闭合。会话持久化、C08编制、发布事务、业务消费者和正式HTTP/UI均待各自任务接线；未启动服务、未访问原验收库、未提交、归档或创建verification。

- 条款覆盖补充已同步文档：supplement标记2026-11-09已批准；design D-06～D-09、IP-01/IP-07/IP-08/IP-09及`knowledge/project-rule-compilation`、`domain/contract-kernel`两份delta spec纳入独立条款清单、精确基线差异、按范围覆盖、两类readiness（`scopes[{scopeId,ready,findings}]`）与精确人工核查放行。contracts DTO与core校验/就绪已落地；生产C19 reader、编制工作流与持久化接线仍未完成，复选框保持原状，未创建verification。
- IP-07精确评分读取已接生产PostgresScoringRulesAdapter.readScoringMember：当前C06复验后按工程、发布及成员精确版本读取实际C04正文，检查生效与明确停用，不以最新发布或正文reviewStatus替代发布资格。未来生效、错发布/成员、跨工程、撤权及存储故障均覆盖；停用后新编制不可读，既有basis历史快照保持。C19真实PostgreSQL完整32项通过；期间定位并修正测试时钟早于发布生效时刻的夹具问题，保留未来生效拒绝用例。
- IP-08会话基础持久化已落到新PostgresProjectRuleStoreV1：C06当前复验、C04精确manifest/反馈正文核对，C03事务内登记会话、预期修订、追加意见及审计；会话锁和幂等回执共同防止并发覆盖。只把工件引用写入协作表，正文仍在C04。contracts/ports唯一登记会话/草稿引用并纳入ContractReference，project-rules重导出同一session Schema，adapter子路径和包导出同步。真实C04/C06/C03及隔离PostgreSQL的5项回归通过：幂等、并发陈旧、正文失配、跨工程、审计失败回滚/原键重试，以及没有真实任务时不登记自报草稿/run。
- 不可变草稿登记已加实际任务、冻结编制快照、当前workflow读取及C04引用检查；运行身份使用原workflowRunIdentityFor，不把持续变化的run-state版本当成不变的run引用。requestedAt/completedAt保留实际请求/完成时点，recordedAt由持久化端确定；失败不推进currentDraftRef。该路径尚未完成真实编制任务/run成功与失败保留草稿的整链回归，不据此勾选8.1。C19新来源绑定、C08编制任务和正式workflow仍未接线，7.1/8.1保持未完成，整体13/35。
- [评分来源与编制运行契约补充方案](scoring-provenance-design-supplement.md)已获用户批准并同步规划：评分支持真实条款定位及文本依据，工程编制使用独立project-rule-compilation入口/任务类型，复用原WorkflowPort/LangGraph/C08及知识编制预算档位。不得使用伪资料段、伪run或重复注册绕过。
- 前轮验证：contracts工作流/资料与规则核心3文件76项、会话/资料/规则核心3文件36项通过；随后会话增加缺真实任务拒绝后5项通过，C19补充撤权及停用后完整32项再次通过。全仓typecheck、最终adapter增量类型构建、依赖边界、改动ESLint/Prettier、OpenSpec严格校验及diff空白检查均通过；最初单包tsc默认4GB堆不足，按既有16GB命令重新构建通过，非业务预算问题。未启动服务器、未调用模型/MinerU、未操作原验收库、未提交、归档或创建verification。上述公开契约决定现已批准，继续按施工图实施。
- 2026-11-10评分候选集中发布补充已获“采纳”，见[补充方案](scoring-candidate-publication-supplement.md)。同一编制任务提交评分正文，服务端绑定真实条款定位和C19候选工件；草稿候选与正式评分引用分型，正式文档拒绝候选。编制读取冻结scoringConfiguration；发布按编制时点解析C18并核对配置和指标，仍使用当前权限。评分阈值/等级错误复用C19原分类返回同一任务修正，不调整预算。
- C07/C16集中确认已接ambient C03事务，真实决定和发布使用外层命令/审计身份；C19与工程规则共享事务，来源依赖/输入范围索引和工程规则发布事件也在同一事务。单独C16/C07真实PostgreSQL25项、评分/审阅59项、原父运行60项通过；合成候选/内存组合和规则核心3文件80项通过，不将这些证据等同于真实模型或最终UI验收。评分候选两发布的真实PostgreSQL11项回归已通过，覆盖晚阶段故障全回滚和重投；来源为明确标注的结构化合成输入，不作为真实资料资格或甲方规则验收。9.2仍需后续修订、选择范围和当前来源门禁，保持未勾选。7.1/8.1按各自行为和证据闭合，整体15/35。
- 编制图登记真实prepare/authoring等待/finalize状态和入口命令工件，恢复读取原入口；同任务重复启动不重建任务，草稿登记后run-state失败的恢复只补状态。生产PostgreSQL检查点上下文已传入。公开WorkflowPort分发与正式宿主接线正在实施；risk-flow/composition.ts直接调用方未在原清单列出，已请求补入IP-08/IP-12，其余清单内工作继续。
- 公开运行控制继续收口：start命令经原C03绑定后分发编制；恢复从精确entry工件重建输入、核对状态与任务；取消协作式取消同一C08任务，不新增任务。终态登记保存控制命令身份及载荷摘要，重复恢复/取消返回既有结果，同键异载荷冲突；终态不能重新推进。新增父分发用例验证真实命令绑定、异载荷和撤权；Worker组合20项通过，原父运行与组合此前2文件80项通过，核心规则/评分/资料3文件75项通过，Agent预算/契约3文件56项通过。原预算和模型配置保持。
- C08终止失败现形成独立failed修订，保存失败码/任务引用及原输入，原成功草稿保持；失败收口后状态登记故障可由精确失败修订续补，不二次追加。来源门禁已接精确MaterialReader、当前采用与精确公共发布；缺可复验来源不能确认，历史metadata修订按精确版本保留，纯名称变动不自动判来源失效。真实资料/采用回归最终12项通过：公共标准原件/成功解析登记、真实C16发布和工程采用、工程CSV实际原生解析均沿现有组件；确认前改名称仍通过，明确撤回规范后没有新工程规则发布。公共解析为标注的合成登记，不代表真实模型/MinerU解析质量。
- 后续发布缺正式基线，已形成[发布基线补充方案](revision-publication-baseline-supplement.md)待用户确认；不以草稿baseRevisionRef冒充C16 baseReleaseRef，不猜确认时latest或跳过原基线校验。首次集中发布已取证，后续修订路径仍未闭合；在等待公开字段决定期间继续来源和运行控制的已授权工作。
- 本轮补充验证：C16/C07/C19完整3文件84项、C08真实PostgreSQL23项、规则核心/评分/契约/编制组合4文件95项通过；公开编制分发新增用例在真实C03命令绑定上验证异载荷冲突和撤权拒绝。编制组合最终20项包含公开恢复精确结果核对、取消重投及终态保护、失败修订唯一Schema和恢复只补状态。最终增量全仓typecheck、相关ESLint/Prettier、依赖边界、OpenSpec严格校验与diff检查通过；同工件正文与guard按实际工件引用去重，候选登记映射边界与草稿成员上界一致，不误套128个可选工件的数量。未调用真实模型/MinerU、未启动服务、未改原验收库，未提交、归档或生成verification。
- 当前交接：7.1/8.1完成、15/35；8.2/8.3/9.2仍有正式宿主、跨任务历史与后续发布取证，不提前勾选。两项公开规划已闭合：`apps/worker/src/risk-flow/composition.ts`已补入IP-08/IP-12允许集并将同一个`projectRuleCompilation` WorkflowPort传入runtime；`publicationBase`契约于2026-11-10获批准并同步design、implementation-plan及对应delta specs。后续按IP-08/IP-12接线与9.2后续修订取证；其它HTTP/UI、来源影响、迁移预置与最终验收仍按既有施工图待实施；本轮规划同步不作为完整change验收，不创建verification。
- 2026-11-10 编制宿主配置补充已获用户批准并同步：`compilation-deployment-policy-supplement.md`标记已批准；design D-10、IP-08/IP-12文件允许集、AG-MR02与DEP-MR01纳入唯一`ProjectRuleCompilationPolicyV1Schema`、目录预算引用、策略图版本、配置不完整拒绝及真实checkpoint身份。仅补入`packages/adapters/src/deployment/policies.ts`和现有`packages/adapters/test/deployment/policies-readers.test.ts`，未新增其它文件。8.2/8.3/11.2仍按待实施处理，复选框未改，未创建verification。

### 2026-11-10 公共解析正文绑定补充

- 用户已批准`public-parsing-binding-supplement.md`并标记为2026-11-10已批准。本轮只同步规划工件：design D-03/D-04、implementation-plan IP-01/IP-05/IP-10/IP-11/IP-12及§6/§7、structured-document-conversion、engineering-context-source-registry、material-catalog-and-project-adoption三份delta specs，以及1.3/5.3/10.5/11.3/12.4任务；未改生产代码、未勾选任何任务、未创建verification。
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
- 已形成待确认的[公共检索正式宿主补充方案](public-retrieval-host-supplement.md)：独立公共策略、模型/工件资料授权传递、V2部署数据集与质量门。方案建议固定基准检验检索配置，每个新资料代际单独完整对账，沿用阈值且不要求用户逐文件标注相关性。涉及新增公共配置/模型信封及清单外质量门文件，按施工图§7向用户升级，批准前不修改新增范围。
- 10.1/10.5及正式HTTP/UI仍未勾选，整体保持21/40；尚需生产输入冻结、正式查询入口、质量宿主及逐步实机验收。不启动开发服务器、不改原验收库、不调用真实LLM/MinerU、不提交、归档或创建verification。
- 最终增量全仓`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`通过；相关源文件/测试ESLint与Prettier、`pnpm deps:check`、OpenSpec严格校验及`git diff --check`通过。类型检查发现的可选事务上下文与工件引用联合问题已在本轮修正；正式宿主2项失败按上述待确认补案保留，不写为通过。
