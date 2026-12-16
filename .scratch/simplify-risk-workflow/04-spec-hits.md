# change 04 精确标识命中

共 217 条（总 Requirement 924 条）

data/agent-cleaning-and-partial-availability | 清洗准备冻结精确文档与监测输入 | 7-28 | segment:段集合
data/agent-cleaning-and-partial-availability | data-cleaning 任务只使用版本化只读领域工具 | 29-66 | agentTask:data-cleaning
data/agent-cleaning-and-partial-availability | Agent 增量只能排除既有引用 | 67-88 | segment:段集合 ; agentTask:任务类型
data/agent-cleaning-and-partial-availability | 清洗结果经确定性收口自动生效并完整留痕 | 121-136 | agentTask:data-cleaning
data/agent-cleaning-and-partial-availability | 必经 Agent 失败不得静默跳过 | 137-158 | prepSnapshot:准备快照 ; agentTask:data-cleaning
data/agent-cleaning-and-partial-availability | 识别准备只冻结已收口的可用输入 | 159-192 | segment:includedSourceSegmentSetRefs|段集合 ; prepSnapshot:准备快照
data/agent-cleaning-and-partial-availability | 准备快照、审计和输入就绪事件原子提交 | 193-208 | prepSnapshot:准备快照
data/agent-cleaning-and-partial-availability | 已完成清洗任务支持当前授权下独立完成准备 | 223-237 | prepSnapshot:准备快照
data/scanned-document-ocr | OCR 结果保留页码版面阅读顺序与表格坐标 | 30-63 | segment:段集合
domain/calibration-suggestion-and-governance-loop | 校准入口只接受精确且已越限的偏差事实 | 8-42 | prepSnapshot:输入快照
domain/contract-kernel | 固定领域词汇只有一个导出来源 | 7-22 | process:工序节点
domain/contract-kernel | 通用契约保留身份、版本、双时间、证据与审计语义 | 23-39 | segment:sourceSegmentId
domain/contract-kernel | 识别输出与标准化风险记录保持唯一字段契约 | 58-81 | process:processNodeId|工序节点
domain/contract-kernel | MC-R02 监测交付固定精确序列与逐条来源 | 191-204 | monitoring:monitoringSeries|监测序列
domain/contract-kernel | MC-R03 条款清单、覆盖与人工核查具有唯一精确契约 | 205-245 | prepSnapshot:输入快照 ; workItem:工作计划
domain/contract-kernel | MC-R04 评分来源与编制定位具有唯一契约 | 246-259 | segment:sourceSegmentId
domain/contract-kernel | MC-R07 正式规则运行快照由唯一契约声明 | 295-308 | process:工序模型 ; monitoring:监测序列|测点 ; contractKernel:不制造独立测点实体|唯一类型联合引用
domain/contract-kernel | MC-R08 运行事实投影具有唯一契约 | 309-317 | workItem:工作项
domain/engineering-context-source-registry | 工程与空间区段业务上下文只通过不可变修订演进 | 8-35 | spatial:空间区段
domain/engineering-context-source-registry | 资料段标识具有确定格式和单一归属 | 65-88 | segment:段集合
domain/engineering-context-source-registry | 适用性元数据快照冻结三个必含维度 | 117-138 | spatial:空间区段
domain/engineering-context-source-registry | C11 保持既有工程数据公共端口边界 | 173-194 | segment:段集合
domain/engineering-context-source-registry | 资料段与证据读取形成受权且脱敏的查询结果 | 195-240 | spatial:空间区段 ; segment:段集合
domain/engineering-context-source-registry | 外部风险事件通过既有工程数据分支登记为不可变输入事实 | 241-282 | spatial:空间区段
domain/engineering-context-source-registry | 工程上下文与资料操作绑定 C06 已验证主体 | 283-310 | segment:段集合
domain/engineering-context-source-registry | 外部事件所有者提供有证据的结构化风险事实 | 345-370 | prepSnapshot:准备快照
domain/engineering-context-source-registry | 评估准备向风险事实读取传递当前获准来源范围 | 371-384 | prepSnapshot:准备快照
domain/engineering-context-source-registry | PJ-D-R2 接入读取必须从登记来源解析真实处理关系 | 443-461 | monitoring:监测序列
domain/engineering-context-source-registry | SR-MR02 公共资料解析与段集合按真实绑定收口 | 480-493 | segment:段集合
domain/execution-forecast-feedback-and-deviation | 效果预测冻结建议、监测和评估依据 | 25-40 | prepSnapshot:输入快照
domain/execution-forecast-feedback-and-deviation | 三类生产预测执行器消费精确参数模型与正式措施 | 136-153 | monitoring:监测序列
domain/execution-forecast-feedback-and-deviation | 执行后评估依据按冻结评分成员判断相容 | 246-259 | prepSnapshot:准备快照
domain/human-decision-and-feedback-command-wiring | 反馈命令必须由真实执行后输入和实际评估组成 | 67-87 | prepSnapshot:输入快照
domain/module-interfaces-events-workflows | 六个领域模块只暴露用例级 interface | 8-36 | process:工序模型
domain/module-interfaces-events-workflows | 应用模块只能组合领域 interface | 37-55 | agentTask:任务类型
domain/module-interfaces-events-workflows | 已入库事实通过事务领域事件衔接 | 88-113 | process:process-model
domain/module-interfaces-events-workflows | 识别工作流具有 I0 至 I9 的版本化阶段契约 | 114-165 | segment:includedSourceSegmentSetRefs|段集合 ; prepSnapshot:准备快照|preparationSnapshotRef ; workItem:工作项
domain/module-interfaces-events-workflows | 图状态只保存小型版本化引用 | 196-213 | monitoring:监测序列
domain/module-interfaces-events-workflows | 暂停、恢复、重试和取消保持业务事实完整 | 214-232 | workItem:工作项
domain/module-interfaces-events-workflows | Agent 与人工复核使用不同引用和决定边界 | 233-251 | agentTask:任务类型
domain/module-interfaces-events-workflows | 评估准备入口显式冻结入口语义与多序列监测引用 | 271-335 | monitoring:monitoringSeries|监测序列 ; prepSnapshot:准备快照
domain/module-interfaces-events-workflows | C25 通过加法式窄读端口证明冻结评估输入 | 418-431 | prepSnapshot:输入快照
domain/module-interfaces-events-workflows | 工作流生命周期以耐久业务事实和冻结身份收口 | 478-523 | prepSnapshot:输入快照
domain/module-interfaces-events-workflows | 端到端链路可以按精确引用重放 | 543-558 | process:工序节点
domain/module-interfaces-events-workflows | C32 工程上下文与资料监测目录只读必须有界 | 648-666 | spatial:空间区段 ; monitoring:监测序列
domain/module-interfaces-events-workflows | C32 知识治理只读必须覆盖列表、精确读取与当前发布集合 | 667-700 | process:工序模型
domain/module-interfaces-events-workflows | C32 检索结果再读取必须限于已登记检索事实 | 701-714 | process:工序节点
domain/module-interfaces-events-workflows | C33 识别运行与风险记录只读必须有界且复验当前授权 | 729-774 | prepSnapshot:输入快照 ; workItem:工作项|工作计划
domain/module-interfaces-events-workflows | 风险输入事实接缝由各所有者实现并保持统一投影 | 811-830 | prepSnapshot:准备快照
domain/module-interfaces-events-workflows | C34 重评入口事实必须原样保存并可恢复 | 876-901 | prepSnapshot:准备快照
domain/module-interfaces-events-workflows | 识别规划接口返回正式已登记计划 | 983-994 | prepSnapshot:输入快照 ; workItem:工作计划|workPlan
domain/module-interfaces-events-workflows | 评估与后续阶段分别冻结所需配置 | 1050-1063 | prepSnapshot:输入快照
domain/module-interfaces-events-workflows | 评估入口绑定精确独立准备 | 1203-1221 | pending:未绑定
domain/module-interfaces-events-workflows | 确定性评估按真实输入权限执行 | 1222-1235 | prepSnapshot:输入快照
domain/monitoring-batches-snapshots-features | 监测序列使用稳定身份和不可变修订 | 8-24 | spatial:空间区段 ; monitoring:监测序列
domain/monitoring-batches-snapshots-features | 精确监测序列修订可按当前授权狭窄读取 | 190-219 | spatial:spatialScopeRef|空间区段 ; segment:段集合 ; monitoring:monitoringSeries|监测序列
domain/monitoring-batches-snapshots-features | 累计量保留原始观测及有依据的基准计算 | 262-276 | monitoring:测点
domain/monitoring-batches-snapshots-features | 冻结历史观测可支持缺测评分 | 322-336 | monitoring:测点
domain/response-recommendation | 候选与命令引用必须精确对应 | 47-59 | agentTask:任务类型
domain/warning-tasks-and-in-app-notification | 处置任务按工程风险与空间归集持续预警 | 50-77 | warning:归集键|处置空间范围
domain/warning-tasks-and-in-app-notification | WR-D-R1 任务关闭必须形成可重放的独立人工事实 | 166-191 | warning:归集键
engineering-data/monitoring-workspace | MW-I01 监测导入消费精确整理结果 | 48-54 | monitoring:测点
engineering-data/monitoring-workspace | MW-MR01 文件手工接口共用观测登记 | 55-65 | monitoring:monitoringSeries|监测序列
engineering-data/monitoring-workspace | 已累计的来源观测保留基准依据 | 66-74 | monitoring:测点
engineering-data/monitoring-workspace | GBV3-05 测点查看跨批次实际观测 | 75-83 | monitoring:监测序列|测点
engineering-data/source-ingestion | SI-R01 草稿解析不依赖业务元数据 | 9-19 | segment:段集合
engineering-data/source-ingestion | SI-R03 整理方案具有有限操作和原始证据 | 31-41 | monitoring:测点
engineering-data/source-ingestion | 显式排除测点的阻断作用范围 | 82-90 | monitoring:测点
engineering-data/structured-document-conversion | 统一转换契约只传递精确引用 | 8-26 | segment:段集合
engineering-data/structured-document-conversion | 转换保留源文件可证明的结构与坐标 | 27-49 | segment:段集合
engineering-data/structured-document-conversion | 合规校验按失败资料段原子收口 | 78-91 | segment:段集合
engineering-data/structured-document-conversion | 转换结果具备可重放审计 | 143-156 | segment:段集合
engineering-data/structured-document-conversion | DC-I01 草稿与正式转换共用解析正文结构 | 227-237 | segment:段集合
engineering-data/structured-document-conversion | DC-MR02 公共转换绑定真实资料解析身份 | 245-257 | segment:段集合
identification/graph | I0 至 I2 冻结单一输入快照和完整工序工作计划 | 8-31 | process:工序节点|工序模型 ; prepSnapshot:准备快照|输入快照 ; workItem:工作项|工作计划
identification/graph | I3 为每个工作项完成必经检索审阅和五项上下文 | 32-50 | workItem:工作项|工作计划
identification/graph | I4 与 I5 只从正式五项上下文生成并校验候选 | 51-74 | workItem:工作项|工作计划 ; binding:工序绑定
identification/graph | I6 至 I8 逐组完成合并、验收路由和原子入库 | 75-118 | workItem:工作项
identification/graph | I9 汇总明确区分每个工作项和分组终态 | 119-147 | workItem:工作项|工作计划
identification/graph | 图节点只组合公开接口且失败路由保持类型化 | 239-257 | workItem:工作项
identification/graph | 终态检索审阅由所属任务事实收口 | 301-319 | workItem:工作项
identification/graph | 检索审阅模型获得受权候选及前轮观察 | 375-383 | prepSnapshot:输入快照 ; workItem:工作项 ; agentTask:任务类型
identification/graph | 识别阶段登记幂等键按精确运行分区 | 402-412 | workItem:工作项|工作计划
identification/graph | I5 失败阶段保留原始原因 | 436-445 | workItem:工作项
identification/graph | IDG-MR05 运行事实在原图事务中接纳 | 455-468 | workItem:工作项|工作计划
identification/graph | RI-MR03 多空间识别固定实际工作项规则依据 | 469-487 | process:工序模型 ; prepSnapshot:输入快照 ; workItem:工作项|工作计划
identification/graph | 上下文业务缺项按工作项收口 | 502-510 | workItem:工作项
identification/graph | 风险候选调用复验正式上下文的来源 | 511-524 | workItem:工作项
identification/graph | 按已发布模型核对区段的冻结工序节点 | 534-547 | process:工序节点
identification/graph | 读取工作计划时区分业务修订与授权修订 | 571-584 | prepSnapshot:输入快照 ; workItem:工作项|工作计划
identification/human-review | 修正并通过必须先形成不可变候选新版本并重新校验 | 24-45 | process:工序节点 ; binding:工序绑定
identification/process-model-mechanism-and-evidence-governance | 识别知识包使用独立稳定定义身份 | 8-18 | process:process-model
identification/process-model-mechanism-and-evidence-governance | 工序模型覆盖必含工序与可执行关系 | 19-33 | process:工序节点|工序模型
identification/process-model-mechanism-and-evidence-governance | 风险机理库覆盖六类机理并连接工序证据 | 34-48 | process:工序节点|工序模型
identification/process-model-mechanism-and-evidence-governance | 证据可达性和关键工序覆盖由确定性策略收口 | 63-73 | prepSnapshot:准备快照
identification/process-model-mechanism-and-evidence-governance | 非结构化知识编制使用统一有界 Agent 任务 | 116-141 | segment:段集合 ; prepSnapshot:准备快照
identification/process-model-mechanism-and-evidence-governance | 识别基础按准备快照和双时间精确解析 | 191-210 | process:process-model|工序模型 ; prepSnapshot:准备快照
identification/relationship-context-and-retrieval-agent-review | 关系检索只读取同一识别输入的精确发布事实 | 8-19 | process:工序节点|工序模型 ; prepSnapshot:输入快照 ; workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 关系查询结果具有不可变身份和幂等审计 | 20-31 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 混合检索基线与有限补搜严格绑定 | 32-55 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | RI-S56 上下文恰好保留五项依据与版本 | 68-79 | process:工序节点 ; workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 必经审阅失败和恢复不产生伪正式结果 | 80-91 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 已登记五项上下文直接按引用读取 | 92-100 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 失败通知不替代正式检索上下文 | 101-109 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 上下文结果登记与实际工件使用同一审计身份 | 110-119 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | 新上下文携带已发布语义正文 | 134-147 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | CTX-MR03 识别上下文固定已接纳事实与确定性求值 | 162-172 | workItem:工作项
identification/relationship-context-and-retrieval-agent-review | CTX-SE01 状态参数项保留当次工程证据 | 173-186 | prepSnapshot:准备快照 ; workItem:工作项
identification/risk-candidate-validation-merge-and-acceptance | 风险候选只从冻结五项上下文生成 | 8-29 | process:工序节点 ; workItem:工作项
identification/risk-candidate-validation-merge-and-acceptance | 候选确定性校验逐项收口且修正有界 | 30-57 | process:工序节点 ; workItem:工作项
identification/risk-candidate-validation-merge-and-acceptance | 全运行重复检测和合并由冻结策略决定 | 58-79 | workItem:工作计划
identification/risk-candidate-validation-merge-and-acceptance | 标准化风险记录与评估事件原子成立 | 134-161 | prepSnapshot:输入快照
identification/risk-candidate-validation-merge-and-acceptance | 零结果作为可重放且受授权约束的识别终态事实 | 178-199 | workItem:工作项
identification/versioned-dual-index-hybrid-retrieval | 知识代际与查询可见范围分离 | 198-216 | workItem:工作项
identification/versioned-dual-index-hybrid-retrieval | 正式依据分池召回 | 265-283 | workItem:工作项
identification/versioned-dual-index-hybrid-retrieval | 分池轨迹可审计且验证复用实际查询 | 284-297 | workItem:工作项
identification/versioned-dual-index-hybrid-retrieval | 按池消费正式检索证据 | 298-311 | workItem:工作项
identification/versioned-dual-index-hybrid-retrieval | RET-MR02 公共原文使用独立来源联合和共享V2代际 | 335-353 | monitoring:pointId
identification/versioned-dual-index-hybrid-retrieval | GBV3-02 冻结可见集合上的共享检索 | 373-406 | workItem:工作项
knowledge/project-rule-compilation | PR-R05 条款覆盖及人工核查有去向 | 77-122 | process:工序模型
knowledge/project-rule-compilation | PR-R13 运行事实按精确绑定与来源性质接纳 | 230-248 | monitoring:测点 ; workItem:工作项|工作计划
knowledge/project-rule-compilation | 新编制冻结精确工序模型发布 | 336-354 | process:工序模型
knowledge/structured-scoring-rules-and-applicable-rule-sets | 公共评估依据解析 | 202-235 | prepSnapshot:准备快照
knowledge/structured-scoring-rules-and-applicable-rule-sets | 评估依据准备投影由所属域提供 | 336-365 | segment:段集合 ; prepSnapshot:准备快照|preparationSnapshotRef
operations/orchestration-controlled-actions | Finalizer 必须持有收尾责任 | 9-43 | workItem:工作项
operations/orchestration-controlled-actions | 受控操作必须执行状态前置校验 | 44-97 | workItem:工作项
operations/orchestration-controlled-actions | 状态转换必须防止重复执行 | 98-116 | workItem:工作项
operations/orchestration-controlled-actions | 高风险最终产物必须限定独立复核 | 117-130 | workItem:工作项
operations/orchestration-controlled-actions | 可复用操作经验必须与动态状态分离 | 131-144 | workItem:工作项
operations/orchestration-controlled-actions | 当前尝试必须由控制器自持台账登记 | 145-169 | workItem:工作项
operations/orchestration-controlled-actions | 长外部步骤必须让出运行时锁并事后重新校验 | 170-198 | workItem:工作项
operations/orchestration-controlled-actions | 尝试编号必须按目标尝试组的历史递增 | 289-305 | workItem:工作项
operations/orchestration-controlled-actions | 同一收尾轮次禁止重复派发 | 306-333 | workItem:工作项
operations/orchestration-controlled-actions | 工作树供给必须能从无法确认的外部副作用中恢复 | 356-389 | workItem:工作项
operations/orchestration-controlled-actions | 复用已排队尝试必须保持尝试自身的角色身份 | 390-407 | workItem:工作项
operations/orchestration-controlled-actions | 协调者可以受控回复当前 Run 消息 | 415-425 | workItem:工作项
operations/orchestration-controlled-actions | reconcile 只豁免可恢复漂移 | 462-472 | workItem:工作项
operations/orchestration-controlled-actions | stale 终态残留只能经重验后回收 | 473-494 | workItem:工作项
operations/orchestration-execution-status | 执行图与任务身份必须结构化 | 32-75 | workItem:工作项|workItem
operations/orchestration-execution-status | 集成状态必须以 main 为准 | 76-107 | workItem:工作项
operations/orchestration-execution-status | 状态冲突必须 fail-closed | 108-141 | workItem:工作项
operations/orchestration-execution-status | 状态输出必须可供协调 Agent消费 | 156-184 | workItem:工作项
operations/orchestration-execution-status | 状态视图必须用自持台账补齐被覆盖的当前尝试 | 185-203 | workItem:工作项
operations/orchestration-execution-status | 获批重开规划边界必须界定活动写者 | 204-225 | workItem:工作项
operations/orchestration-execution-status | 辅助 change 的合并证据必须与路线 change 同口径 | 226-244 | workItem:工作项
operations/orchestration-execution-status | 同组内被取代的较早尝试不构成活动写者 | 245-268 | workItem:工作项
operations/orchestration-execution-status | 同一收尾轮次最多一次限定审计 | 323-343 | workItem:工作项
operations/orchestration-execution-status | 冷启动上下文直接给出调度关注项 | 344-358 | workItem:工作项
operations/orchestration-execution-status | 阻塞状态返回可执行下一动作 | 367-381 | workItem:工作项
operations/orchestration-execution-status | 辅助 change 采纳必须有工作树归属证据 | 382-403 | workItem:工作项
orchestration/trust-recovery | 信任阻断按可恢复状态呈现 | 9-24 | workItem:工作项
orchestration/trust-recovery | 未完成规划不得派发实现或收尾 | 25-38 | workItem:工作项
platform/http-command-query-sse-shell | 授权上下文必须由服务端逐请求签发 | 65-92 | segment:段集合
platform/http-command-query-sse-shell | 复核、审计与有界 Agent 不得通过 HTTP 旁路 | 205-232 | agentTask:任务类型
platform/http-command-query-sse-shell | C32 只读查询分支必须登记在闭合路由清单 | 321-335 | monitoring:monitoring-catalog
platform/http-command-query-sse-shell | API-R03 资料读取与工程资料命令具有类型化契约 | 667-685 | segment:sourceSegmentId
platform/mineru-service-integration | 新转换版本与分层验收保留历史证据 | 37-50 | segment:段集合
platform/mineru-service-integration | 官网图表结构按共享惰性语义映射并保留历史版本 | 79-96 | segment:段集合
platform/offline-private-deployment-and-operations | 受控预置登记监测前置配置 | 331-344 | monitoring:监测序列
platform/offline-private-deployment-and-operations | 当前功能验收与最终部署交付必须分开收口 | 345-364 | prepSnapshot:准备快照
platform/offline-private-deployment-and-operations | RAB-D03 基础实例可先正式准备治理发布 | 623-638 | process:process-model ; prepSnapshot:准备快照 ; agentTask:任务类型
platform/review-and-audit-runtime | 系统必须维护可验证的复核任务状态 | 32-47 | prepSnapshot:输入快照
platform/review-and-audit-runtime | 系统必须拒绝过期、错配和越界决定 | 72-94 | agentTask:任务类型
platform/review-and-audit-runtime | 人工复核运行时不得越界承担 Agent 或交付界面职责 | 185-206 | agentTask:任务类型
platform/unified-bounded-agent-runtime | 统一版本化 Agent 任务信封 | 33-49 | agentTask:data-cleaning
platform/unified-bounded-agent-runtime | 类型化任务定义与领域工具白名单 | 50-79 | agentTask:任务类型
platform/unified-bounded-agent-runtime | 下游只通过稳定公共引用接入 | 291-308 | agentTask:任务类型|data-cleaning
platform/unified-bounded-agent-runtime | 失败任务证据按当前权限直接读取 | 347-360 | agentTask:任务类型
platform/unified-bounded-agent-runtime | 统一运行时登记指标评分任务 | 430-437 | agentTask:任务类型
platform/unified-bounded-agent-runtime | AG-MR02 工程编制使用独立入口与任务类型 | 530-555 | agentTask:任务类型
platform/web-shell-interaction-primitives | 工程空间工序上下文必须原子切换 | 80-101 | spatial:空间区段 ; process:工序节点
platform/web-shell-interaction-primitives | UI-SH1 外壳必须使用批准的图标导航和中央搜索 | 371-379 | ribbon:范围条
platform/web-shell-interaction-primitives | 范围条必须是界面上下文的唯一常驻入口 | 445-478 | spatial:空间区段 ; process:工序节点 ; unit:评估单元|本次工序 ; ribbon:范围条
platform/web-shell-interaction-primitives | 范围条的评估单元与本次工序选项必须来自既有读面 | 501-521 | process:工序模型 ; unit:评估单元|本次工序 ; ribbon:范围条
quality/evaluation-and-browser-acceptance | C22 正式零结果必须提供独立只读组合入口 | 56-64 | workItem:工作项
quality/evaluation-and-browser-acceptance | 可重放与可审计结论必须引用耐久证据 | 65-88 | prepSnapshot:输入快照
quality/evaluation-and-browser-acceptance | C36 页面查询投影必须有界且只追加 | 89-123 | segment:段集合
quality/evaluation-and-browser-acceptance | 简化操作流前端验收必须覆盖视口、原生缩放与资源边界 | 160-181 | ribbon:范围条
risk-assessment/agent-assisted-scoring | 保守评分引用相关依据并限定不利档位 | 74-88 | monitoring:测点
risk-assessment/engine | 风险输入与评估准备快照保持正式 XOR 和来源完整 | 8-41 | monitoring:监测序列 ; prepSnapshot:准备快照
risk-assessment/engine | 指标实际取值使用唯一映射和精确单位 | 42-87 | monitoring:监测序列
risk-assessment/engine | 评估记录、决策工件、审计和事件原子成立 | 169-187 | prepSnapshot:准备快照
risk-assessment/engine | 幂等、并发与重放只由冻结输入决定 | 188-206 | prepSnapshot:输入快照
risk-assessment/engine | 早期纵向验收使用正式契约与测试夹具 | 246-259 | prepSnapshot:输入快照
risk-assessment/engine | 预测风险状态使用冻结评分依据进行纯计算 | 260-286 | prepSnapshot:准备快照|输入快照
risk-assessment/engine | 评分快照只包含本阶段正式依据 | 287-305 | prepSnapshot:准备快照
risk-assessment/engine | RA-MR01 工程规则复用原评分和冻结依据 | 389-427 | prepSnapshot:输入快照 ; workItem:工作计划
web/agent-audit-and-operations-ui | GV-A3 完整模式必须提供同屏全链路追溯检查器 | 314-342 | process:工序节点
web/assessment-warning-and-response-ui | 运行与重评历史必须保持已成立事实 | 83-113 | prepSnapshot:准备快照
web/engineering-and-knowledge-ui | 页面必须只经既有 HTTP 只读面取得业务事实 | 9-27 | process:工序模型
web/engineering-and-knowledge-ui | 工程概览页必须呈现当前上下文与发布集合 | 70-88 | spatial:空间区段
web/engineering-and-knowledge-ui | 资料目录与资料详情必须呈现登记、解析与清洗事实 | 89-102 | segment:段集合
web/engineering-and-knowledge-ui | 监测序列详情必须呈现快照与越限事实 | 103-121 | monitoring:监测序列
web/engineering-and-knowledge-ui | 工序模型页必须呈现已发布模型与证据定位 | 122-135 | process:工序节点|工序模型
web/engineering-and-knowledge-ui | GV-R1 治理根与二级承载必须真实可达 | 155-168 | process:工序模型
web/engineering-and-knowledge-ui | GV-R2 工序规范与案例必须呈现各自正式正文 | 169-182 | process:工序模型
web/engineering-and-knowledge-ui | PJ-R1 工程上下文维护必须追加原领域修订 | 300-318 | spatial:空间区段
web/engineering-and-knowledge-ui | 资料整理方案可编辑基线和来源列 | 605-618 | monitoring:测点
web/engineering-and-knowledge-ui | PJ-R5 工程准备必须按业务分组组织二级入口 | 619-637 | unit:评估单元
web/engineering-and-knowledge-ui | PJ-R6 评估单元必须以文字字段辨认并可直接设为当前范围 | 638-661 | spatial:空间区段 ; unit:评估单元
web/engineering-and-knowledge-ui | GV-R6 治理三组必须按各自入口归组呈现 | 681-699 | process:工序模型
web/identification-and-review-ui | 识别与复核页面必须只经既有 HTTP 面取得业务事实 | 9-27 | process:工序模型
web/identification-and-review-ui | 识别运行列表与详情必须呈现真实运行事实 | 47-70 | workItem:工作项
web/identification-and-review-ui | 风险记录列表与详情必须呈现识别侧记录事实 | 71-95 | process:工序节点 ; ribbon:范围条
web/identification-and-review-ui | 证据追溯页必须呈现固定追溯链并可穿透 | 110-138 | process:工序节点
web/identification-and-review-ui | 跨页深链必须使用领域标识 | 183-196 | process:工序模型
web/identification-and-review-ui | 浏览器验收必须使用真实浏览器与正式接缝 | 197-215 | process:工序模型
web/identification-and-review-ui | ID-R1 识别工作区必须使用单一业务标题与只读工序模型 | 216-229 | process:工序模型
web/identification-and-review-ui | UI-ID1 识别页面必须按业务事实阅读 | 242-254 | process:工序模型
web/identification-and-review-ui | SV-R6 识别结果优先 | 301-314 | unit:评估单元|本次工序
web/identification-and-review-ui | ID-R2 工序模型必须只读呈现且不提供工序维护入口 | 324-337 | process:工序节点|工序模型
web/identification-and-review-ui | 识别读面必须以当前范围为唯一范围来源 | 338-359 | process:工序节点 ; unit:评估单元|本次工序
web/identification-and-review-ui | 识别批次必须可按本次与历史回看 | 360-380 | unit:评估单元|本次工序 ; ribbon:范围条
web/risk-overview-dashboard | OV-R5 接入概况和投料动作必须连接现有真实能力 | 66-77 | monitoring:监测序列
web/risk-overview-dashboard | UI-OV2 总览呈现真实监测曲线与冻结P/C汇总 | 111-118 | monitoring:监测序列
web/risk-overview-dashboard | SV-R4 简洁总览优先待处理 | 119-133 | unit:评估单元|本次工序
web/risk-overview-dashboard | OV-R8 工作台首屏必须按当前范围、待办与最近结论组织 | 134-162 | unit:评估单元|本次工序
