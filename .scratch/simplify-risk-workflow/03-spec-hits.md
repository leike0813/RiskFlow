# change 03 精确标识命中

共 206 条

data/agent-cleaning-and-partial-availability | 清洗结果经确定性收口自动生效并完整留痕 | 121-136 | approval:批准
data/agent-cleaning-and-partial-availability | 当前清洗配置按输入类型及用途发布 | 307-320 | approval:批准
data/scanned-document-ocr | OCR 与 llama.cpp 的运行资源相互隔离 | 140-155 | approval:批准
domain/calibration-suggestion-and-governance-loop | 校准入口只接受精确且已越限的偏差事实 | 8-42 | reviewTask:复核任务
domain/calibration-suggestion-and-governance-loop | 校准建议与公共偏差记录以真实引用原子成立 | 62-81 | reviewTask:复核任务
domain/calibration-suggestion-and-governance-loop | 人工复核决定只推进对应建议版本 | 82-116 | reviewTask:复核任务|复核决定 ; approval:退回
domain/calibration-suggestion-and-governance-loop | 只有精确批准证明可以创建未发布配置草案 | 117-140 | reviewTask:复核任务 ; approval:批准
domain/calibration-suggestion-and-governance-loop | 校准草案继续受既有知识治理约束 | 141-154 | reviewTask:复核决定 ; approval:批准
domain/calibration-suggestion-and-governance-loop | 校准闭环保持权限、审计和重放边界 | 155-168 | approval:批准
domain/calibration-suggestion-and-governance-loop | 校准公开治理入口必须使用单分支授权和精确决定 | 169-194 | reviewTask:复核决定 ; approval:批准|退回
domain/contract-kernel | MC-R06 工程输入目录、纠错与来源影响具有唯一契约 | 279-294 | approval:批准
domain/material-catalog-and-project-adoption | MAT-R03 规范整版采用与更新分别确认 | 58-72 | approval:撤回
domain/material-catalog-and-project-adoption | MAT-R04 公共发布与工程确认分别成立 | 73-86 | reviewTask:复核任务 ; approval:批准
domain/material-catalog-and-project-adoption | MAT-R05 工程派生内容显式共享 | 87-107 | approval:撤回
domain/material-catalog-and-project-adoption | MAT-R06 迁移保留身份与历史效力 | 108-116 | approval:批准
domain/material-catalog-and-project-adoption | MAT-R08 placement与解析纠错显式登记 | 131-157 | approval:撤回
domain/module-interfaces-events-workflows | 六个领域模块只暴露用例级 interface | 8-36 | reviewTask:复核任务
domain/module-interfaces-events-workflows | 识别工作流具有 I0 至 I9 的版本化阶段契约 | 114-165 | reviewTask:复核任务
domain/module-interfaces-events-workflows | 评估工作流具有 A0 至 A9 的版本化阶段契约 | 166-195 | reviewTask:复核任务
domain/module-interfaces-events-workflows | Agent 与人工复核使用不同引用和决定边界 | 233-251 | reviewTask:复核任务|复核决定 ; approval:批准
domain/module-interfaces-events-workflows | 公共引用必须闭合覆盖规则冲突复核目标 | 336-357 | reviewTask:复核任务
domain/module-interfaces-events-workflows | 专用只读端口加法式暴露校准批准证明 | 399-417 | reviewTask:复核任务 ; approval:批准|退回
domain/module-interfaces-events-workflows | C32 知识治理只读必须覆盖列表、精确读取与当前发布集合 | 667-700 | approval:批准
domain/module-interfaces-events-workflows | C32 检索结果再读取必须限于已登记检索事实 | 701-714 | mergedRead:hybrid-evidence|relationship-context
domain/module-interfaces-events-workflows | C33 复核队列只读必须携带可决定的精确任务引用 | 775-793 | deleted:decide-review ; reviewTask:复核任务|ReviewTaskRef|复核队列
domain/module-interfaces-events-workflows | 适用规则集组装命令返回正式派生发布 | 1013-1021 | approval:批准
domain/module-interfaces-events-workflows | 内嵌任务恢复观察原正式任务 | 1143-1151 | approval:重提
domain/module-interfaces-events-workflows | 原识别等待支持精确Agent失败通知 | 1250-1263 | workflow:resume-run
domain/module-interfaces-events-workflows | 父运行通过显式命令绑定匹配识别准备 | 1287-1310 | workflow:resume-run
domain/module-interfaces-events-workflows | OV-D1 仪表盘读取必须独立于历史报告且只组合所属事实 | 1326-1343 | reviewTask:待办
domain/module-interfaces-events-workflows | SD-I1 搜索与待办必须使用所属来源的闭合只读契约 | 1386-1397 | reviewTask:复核任务|待办
domain/module-interfaces-events-workflows | SD-I2 聚合分页必须保留当前权限与有限结果 | 1398-1409 | reviewTask:待办
domain/module-interfaces-events-workflows | RGR-03 当前运行等待服从运行状态 | 1476-1489 | reviewTask:复核决定
domain/module-interfaces-events-workflows | 评分判断在 A3 先于正式确定性评估完成 | 1490-1497 | reviewTask:复核决定
domain/response-recommendation | 措施候选只来自冻结的已发布依据 | 8-32 | approval:批准
domain/response-recommendation | 候选与命令引用必须精确对应 | 47-59 | internalStep:create-candidate|validate-and-record
domain/response-recommendation | 三项处置约束由确定性模块逐项校验 | 60-111 | approval:批准
domain/response-recommendation | RESP-MR01 处置消费同一工程约束 | 167-178 | approval:撤回
identification/graph | I6 至 I8 逐组完成合并、验收路由和原子入库 | 75-118 | reviewTask:复核任务 ; approval:退回
identification/graph | I9 汇总明确区分每个工作项和分组终态 | 119-147 | reviewTask:复核任务
identification/graph | 父图调用识别子图时保持中断与检查点边界 | 258-286 | reviewTask:复核任务|复核决定
identification/graph | 识别恢复仅作用于识别复核决定 | 287-300 | reviewTask:reviewDecisionRef|复核决定
identification/graph | 公共父恢复保留完成结果并恢复精确识别等待 | 422-435 | reviewTask:复核决定 ; workflow:resume-run
identification/graph | 新到达的复核决定不使合法运行终止 | 446-454 | reviewTask:复核决定
identification/graph | RI-MR01 识别冻结工程规则并响应失效 | 488-501 | approval:撤回
identification/human-review | 识别复核只能作用于精确待处理任务和冻结目标 | 8-23 | deleted:decide-review ; reviewTask:复核任务
identification/human-review | 修正并通过必须先形成不可变候选新版本并重新校验 | 24-45 | reviewTask:复核任务
identification/human-review | 合并、分立和其它决定必须沿用 C07 与 C22 唯一语义 | 62-83 | approval:退回
identification/human-review | 成功决定必须产生唯一恢复信号 | 84-99 | reviewTask:复核任务|复核决定
identification/process-model-mechanism-and-evidence-governance | 检索证据库组合精确冻结三个发布集合 | 74-100 | approval:批准
identification/process-model-mechanism-and-evidence-governance | 编制失败必须进入人工复核而非静默通过 | 157-190 | deleted:request-review ; reviewTask:复核任务 ; approval:批准
identification/process-model-mechanism-and-evidence-governance | KG-MR01 公共参考和工程知识分别治理 | 297-303 | approval:批准
identification/relationship-context-and-retrieval-agent-review | 关系检索只读取同一识别输入的精确发布事实 | 8-19 | mergedRead:relationship-context
identification/relationship-context-and-retrieval-agent-review | 混合检索基线与有限补搜严格绑定 | 32-55 | approval:批准
identification/risk-candidate-validation-merge-and-acceptance | 每个合并组恰好进入一种验收路线 | 96-117 | reviewTask:复核任务
identification/risk-candidate-validation-merge-and-acceptance | 验收决定必须逐组匹配当前路由 | 118-133 | approval:批准|退回
identification/risk-candidate-validation-merge-and-acceptance | 权限与资料可见性在每个阶段重新验证 | 162-177 | reviewTask:复核决定
knowledge/assessment-configuration-and-measure-governance | 发布集合固定完整兼容的精确配置 | 140-161 | approval:批准
knowledge/assessment-configuration-and-measure-governance | 配置治理复用人工发布、原子审计与最小披露 | 162-185 | approval:批准
knowledge/governed-definition-lifecycle | 受治理定义具有稳定身份和不可变修订 | 8-38 | approval:批准
knowledge/governed-definition-lifecycle | 发布版本按生效时间组成不可变发布集合 | 58-112 | approval:批准
knowledge/governed-definition-lifecycle | 停用和历史版本重新启用只追加新决定 | 113-131 | reviewTask:复核决定 ; approval:批准
knowledge/governed-definition-lifecycle | 运行只解析精确且当时有效的发布版本 | 132-150 | approval:批准
knowledge/governed-definition-lifecycle | 治理查询按工程和时间有界 | 175-188 | reviewTask:复核任务
knowledge/governed-definition-lifecycle | 内容审核与确定性派生发布分工 | 189-202 | reviewTask:复核任务 ; approval:批准
knowledge/governed-definition-lifecycle | GV-MR01 工程规则人工确认与确定性组合分工 | 203-209 | approval:批准|撤回
knowledge/governed-definition-lifecycle | GV-MR02 公共资料人工确认与真实来源 | 210-224 | reviewTask:复核任务 ; approval:批准
knowledge/project-rule-compilation | PR-R04 会话草稿跨有界任务保持 | 51-76 | approval:批准
knowledge/project-rule-compilation | PR-R08 在途与历史依据分别处理 | 153-166 | approval:撤回
knowledge/project-rule-compilation | PR-R12 来源影响事务化、幂等并按覆盖解决 | 216-229 | reviewTask:待办
knowledge/project-rule-compilation | PR-R14 事实复核读取与同候选人工修订 | 249-266 | reviewTask:复核任务|复核决定 ; approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 合格且冻结的规范条文输入 | 8-18 | approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 有界规范知识编制 Agent | 43-56 | approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 冲突与重叠确定性检测 | 95-144 | reviewTask:复核决定 ; approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 规则冲突人工审阅 | 145-158 | approval:批准|退回
knowledge/structured-scoring-rules-and-applicable-rule-sets | 结构化规则复用统一定义生命周期 | 159-187 | deleted:request-review ; approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 公共评估依据解析 | 202-235 | approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 适用规则集确定性组装自动生效 | 398-416 | approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 配置包修订冲突复核可达且基线替换身份明确 | 417-430 | reviewTask:复核任务 ; approval:批准
knowledge/structured-scoring-rules-and-applicable-rule-sets | 正式组装入口复用准备与治理事实 | 431-444 | approval:批准
operations/orchestration-controlled-actions | Finalizer 必须持有收尾责任 | 9-43 | approval:批准
operations/orchestration-controlled-actions | 受控操作必须执行状态前置校验 | 44-97 | approval:批准
operations/orchestration-controlled-actions | 高风险最终产物必须限定独立复核 | 117-130 | approval:批准
operations/orchestration-controlled-actions | 重开规划必须把批准范围与触发原因送入规划任务 | 213-236 | approval:批准
operations/orchestration-controlled-actions | 尝试编号必须按目标尝试组的历史递增 | 289-305 | approval:批准
operations/orchestration-controlled-actions | 同一收尾轮次禁止重复派发 | 306-333 | approval:批准
operations/orchestration-controlled-actions | 派发收尾与审计任务时必须写明本轮协议 | 334-355 | approval:批准
operations/orchestration-execution-status | 状态冲突必须 fail-closed | 108-141 | approval:批准
operations/orchestration-execution-status | 获批重开规划边界必须界定活动写者 | 204-225 | approval:批准
operations/orchestration-execution-status | 审计未通过必须保持收尾责任 | 287-303 | approval:批准
platform/electron-https-client | 桌面与浏览器必须共用完整 Web 业务界面 | 9-22 | approval:批准
platform/electron-https-client | 桌面运行必须限制导航与本机能力 | 23-36 | approval:批准
platform/electron-https-client | 桌面验收独立绑定同次运行与导出查询 | 70-90 | workflow:workflow.start-run|start-run
platform/electron-https-client | 桌面验收沿当前正式清单核验兼容 | 100-108 | approval:批准
platform/electron-https-client | 当前桌面原件与Agent行为必须和Web一致 | 109-117 | approval:批准
platform/electron-https-client | 桌面功能验收与正式离线发布分阶段 | 118-138 | approval:批准
platform/engineering-baseline | OpenSpec 后续工件继承项目约束 | 99-145 | approval:批准
platform/http-command-query-sse-shell | HTTP 写命令必须保持 C02 与 C03 幂等语义 | 93-120 | reviewTask:复核任务
platform/http-command-query-sse-shell | SSE 必须从耐久订阅游标恢复 | 143-176 | deleted:projection.subscribe
platform/http-command-query-sse-shell | 复核、审计与有界 Agent 不得通过 HTTP 旁路 | 205-232 | reviewTask:复核任务|复核决定
platform/http-command-query-sse-shell | C32 只读查询分支必须登记在闭合路由清单 | 321-335 | mergedRead:read-result|context-read|monitoring-catalog|retrieval-result
platform/http-command-query-sse-shell | C32 只读分支必须复用既有传输信封与失败形态 | 336-349 | unitParam:requestedSpatialScopeRefs
platform/http-command-query-sse-shell | C33 只读查询分支必须登记在闭合路由清单 | 350-363 | deleted:queue-read
platform/http-command-query-sse-shell | C33 只读分支必须复用既有传输信封与失败形态 | 364-389 | unitParam:requestedSpatialScopeRefs
platform/http-command-query-sse-shell | 恢复命令支持显式识别准备引用 | 487-500 | workflow:resume-run
platform/http-command-query-sse-shell | SD-H1 搜索与待办必须正式接入唯一 HTTP 目录 | 585-596 | deleted:review-todo ; reviewTask:待办
platform/http-command-query-sse-shell | API-R02 工程运行事实查询与人工修订具有类型化入口 | 639-657 | reviewTask:复核任务
platform/http-command-query-sse-shell | API-R06 事实复核决定后可调用原恢复命令 | 658-666 | reviewTask:复核决定
platform/http-command-query-sse-shell | API-R03 资料读取与工程资料命令具有类型化契约 | 667-685 | approval:撤回
platform/http-command-query-sse-shell | API-R04 公共批量上传具有闭合契约 | 686-707 | mergedRead:source-import ; approval:批准
platform/llamacpp-model-gateway | 默认业务 LLM 使用明确批准的 MiniMax Flash 身份 | 352-371 | approval:批准
platform/local-identity-project-authorization | AC-R1 聚合入口授权必须独立于来源对象 | 332-360 | deleted:review-todo ; reviewTask:待办
platform/local-identity-project-authorization | AC-R2 导航能力呈现必须由当前工程服务端事实提供 | 361-379 | reviewTask:待办
platform/mineru-service-integration | 服务协议显式选择且网络边界受限 | 9-22 | approval:批准
platform/offline-private-deployment-and-operations | 部署必须遵循三台虚拟机的集中式边界 | 85-98 | approval:批准
platform/offline-private-deployment-and-operations | 离线发布包必须完整且版本可核验 | 99-117 | approval:批准
platform/offline-private-deployment-and-operations | 部署配置与秘密必须分离并保持原契约 | 118-142 | approval:批准
platform/offline-private-deployment-and-operations | 初始化必须幂等且运行主体使用最小权限 | 143-161 | approval:批准
platform/offline-private-deployment-and-operations | 同机逻辑副本必须绑定同一停写边界及全部耐久事实 | 213-236 | approval:批准
platform/offline-private-deployment-and-operations | 发布回退程序保持精确兼容性与人工确认 | 261-274 | approval:批准
platform/offline-private-deployment-and-operations | 运行清单单向解析阶段配置 | 289-307 | approval:批准
platform/offline-private-deployment-and-operations | 当前功能验收与最终部署交付必须分开收口 | 345-364 | approval:批准
platform/offline-private-deployment-and-operations | 模型与 OCR 必须离线预置并隔离资源 | 365-388 | approval:批准
platform/offline-private-deployment-and-operations | 发布回退与目标环境验收必须有真实证据 | 399-422 | approval:批准
platform/offline-private-deployment-and-operations | RGR-DP-01 生产评估入口使用当前工程的精确部署策略 | 461-472 | workflow:workflow.start-run|start-run
platform/offline-private-deployment-and-operations | 无工程安装先开放真实管理能力 | 485-505 | approval:批准
platform/offline-private-deployment-and-operations | 安装管理不得冒充业务运行就绪 | 506-519 | mergedRead:source-import
platform/offline-private-deployment-and-operations | DEP-MR01 公共资料能力接入基础宿主和增量升级 | 591-597 | approval:批准
platform/offline-private-deployment-and-operations | DEP-MR02 公共检索独立配置和真实宿主授权 | 598-608 | approval:撤回
platform/offline-private-deployment-and-operations | RAB-D01 基础维护实例可接续真实工程的业务启用 | 609-622 | approval:批准
platform/offline-private-deployment-and-operations | RAB-D03 基础实例可先正式准备治理发布 | 623-638 | approval:批准
platform/offline-private-deployment-and-operations | RAB-D02 解析与规则影响消费保留可接续事实 | 639-657 | reviewTask:待办 ; approval:批准
platform/postgresql-outbox-checkpoint-foundation | TX-R04 来源影响使用与过滤排序一致的分页索引 | 232-240 | reviewTask:待办
platform/postgresql-outbox-checkpoint-foundation | TX-R02 来源影响复用消费回执事务 | 248-258 | reviewTask:待办
platform/postgresql-outbox-checkpoint-foundation | TX-R03 公共索引请求与来源影响独立消费 | 259-265 | approval:撤回
platform/review-and-audit-runtime | 系统必须以冻结复核契约创建显式人工复核任务 | 9-31 | deleted:request-review ; reviewTask:复核任务|ReviewTaskRef
platform/review-and-audit-runtime | 系统必须维护可验证的复核任务状态 | 32-47 | reviewTask:复核任务
platform/review-and-audit-runtime | 系统必须拒绝过期、错配和越界决定 | 72-94 | approval:批准
platform/review-and-audit-runtime | 系统必须在每次操作前验证工程授权边界 | 95-117 | deleted:request-review|decide-review
platform/review-and-audit-runtime | 系统必须提供责任可归属的只追加审计链 | 134-149 | reviewTask:复核任务
platform/review-and-audit-runtime | 多项复核决定必须逐项隔离 | 174-184 | reviewTask:复核决定
platform/review-and-audit-runtime | 人工复核运行时不得越界承担 Agent 或交付界面职责 | 185-206 | reviewTask:复核任务 ; approval:批准|退回
platform/review-and-audit-runtime | 系统必须提供知识修订人工批准证明只读接缝 | 207-240 | reviewTask:复核任务|复核决定 ; approval:批准|退回
platform/review-and-audit-runtime | 批准证明查询必须遵守工程授权与只读边界 | 241-268 | reviewTask:复核任务 ; approval:批准
platform/review-and-audit-runtime | 系统必须提供校准建议草案创建批准证明只读接缝 | 269-297 | reviewTask:复核任务|复核决定 ; approval:批准|退回
platform/review-and-audit-runtime | 校准批准证明查询必须遵守既有只读授权 | 298-316 | reviewTask:复核任务 ; approval:批准
platform/review-and-audit-runtime | 复核任务详情接受精确身份引用 | 333-346 | reviewTask:复核任务|ReviewTaskRef
platform/review-and-audit-runtime | 评分复核绑定精确候选及修订 | 347-354 | approval:批准|退回
platform/unified-bounded-agent-runtime | 工作流包供给精确提示和可调预算 | 9-17 | approval:批准
platform/unified-bounded-agent-runtime | AG-MR03 运行事实提取复用统一有界任务 | 497-520 | approval:批准
platform/unified-bounded-agent-runtime | AG-MR02 工程编制使用独立入口与任务类型 | 530-555 | approval:批准
platform/unified-bounded-agent-runtime | AG-MR05 事实复核决定可显式续办原任务 | 570-583 | reviewTask:复核决定 ; approval:批准
platform/web-shell-interaction-primitives | Web shell 必须按承载就绪启用分组导航 | 8-79 | reviewTask:复核队列|待办
platform/web-shell-interaction-primitives | 右侧停靠区必须按独立权限组合所属贡献 | 151-174 | deleted:review-todo ; reviewTask:待办
platform/web-shell-interaction-primitives | SH9-R1 搜索和复核覆盖层必须保全 URL 与焦点生命周期 | 346-370 | reviewTask:待办
platform/web-shell-interaction-primitives | UI-SH1 外壳必须使用批准的图标导航和中央搜索 | 371-379 | approval:批准
platform/web-shell-interaction-primitives | 范围条必须是界面上下文的唯一常驻入口 | 445-478 | unitParam:评估单元
platform/web-shell-interaction-primitives | 范围条的评估单元与本次工序选项必须来自既有读面 | 501-521 | unitParam:评估单元
quality/evaluation-and-browser-acceptance | C22 正式零结果必须提供独立只读组合入口 | 56-64 | internalStep:assemble-and-infer
quality/evaluation-and-browser-acceptance | 简化操作流前端验收必须逐项记录终态、证据与未覆盖项 | 138-159 | reviewTask:待办
quality/synthetic-functional-preacceptance | 运行工具必须通过正式入口保存真实回执 | 21-32 | approval:批准
risk-assessment/engine | 评估按受影响的风险与动作收口 | 358-381 | approval:批准
risk-assessment/engine | RA-MR01 工程规则复用原评分和冻结依据 | 389-427 | approval:批准
web/agent-audit-and-operations-ui | C35 页面必须复用 v2 设计并保持既有应用接线 | 22-38 | reviewTask:待办
web/agent-audit-and-operations-ui | 统一复核详情必须保持五类决定的原语义 | 108-127 | approval:批准|退回
web/agent-audit-and-operations-ui | 运行审计与证据必须按所属事实分别分页 | 128-144 | reviewTask:复核队列|待办
web/agent-audit-and-operations-ui | SD-A1 助手工作与系统菜单必须共享原权限和事实 | 237-248 | reviewTask:待办
web/assessment-warning-and-response-ui | 执行与反馈表单必须登记人工事实 | 193-213 | reviewTask:复核决定
web/assessment-warning-and-response-ui | 预测偏差与校准必须按真实结果只读解释 | 214-234 | reviewTask:复核任务|复核决定 ; approval:批准|退回
web/assessment-warning-and-response-ui | 风险态势必须按有界所属摘要呈现 | 270-288 | reviewTask:待办
web/assessment-warning-and-response-ui | UI-AR1 评估处置必须业务化展示冻结依据和闭环 | 336-343 | approval:批准
web/assessment-warning-and-response-ui | 评估页面展示评分依据与人工裁决 | 381-388 | reviewTask:复核队列
web/assessment-warning-and-response-ui | WR-R3 处置必须以风险为主线聚合呈现 | 437-455 | reviewTask:待办
web/design-system | UI-R1 批准原型必须落实到全站业务呈现 | 90-105 | approval:批准
web/engineering-and-knowledge-ui | GV-R1 治理根与二级承载必须真实可达 | 155-168 | reviewTask:复核队列
web/engineering-and-knowledge-ui | 检索结果查看页必须只呈现已登记检索事实 | 244-257 | mergedRead:retrieval-result
web/engineering-and-knowledge-ui | PJ-R1 工程上下文维护必须追加原领域修订 | 300-318 | approval:重提
web/engineering-and-knowledge-ui | UI-GV1 工程治理必须以业务内容和精确版本组织 | 366-373 | approval:批准
web/engineering-and-knowledge-ui | 工程资料目录能够从空态接入第一份文件 | 428-447 | approval:重提
web/engineering-and-knowledge-ui | 基础事实读取独立于推理运行配置 | 473-479 | reviewTask:待办
web/engineering-and-knowledge-ui | UI-MR02 事实复核沿既有复核页与任务正文完成 | 519-542 | reviewTask:复核任务|复核决定 ; approval:批准
web/engineering-and-knowledge-ui | PJ-R5 工程准备必须按业务分组组织二级入口 | 619-637 | unitParam:评估单元
web/engineering-and-knowledge-ui | PJ-R6 评估单元必须以文字字段辨认并可直接设为当前范围 | 638-661 | unitParam:评估单元
web/identification-and-review-ui | 识别与复核页面必须只经既有 HTTP 面取得业务事实 | 9-27 | reviewTask:复核队列|复核决定|待办
web/identification-and-review-ui | 空、加载、异常、权限四类骨架行为必须逐页一致 | 28-46 | reviewTask:复核队列|待办
web/identification-and-review-ui | 复核队列必须呈现真实任务并支持原样通过与拒绝 | 139-154 | deleted:decide-review ; reviewTask:复核队列|待办 ; approval:批准
web/identification-and-review-ui | 跨页深链必须使用领域标识 | 183-196 | reviewTask:复核队列|待办
web/identification-and-review-ui | 浏览器验收必须使用真实浏览器与正式接缝 | 197-215 | reviewTask:复核队列|复核决定
web/identification-and-review-ui | UI-ID1 识别页面必须按业务事实阅读 | 242-254 | approval:批准
web/identification-and-review-ui | 识别复核展示精确候选正文 | 287-300 | reviewTask:复核任务|复核决定 ; approval:批准
web/identification-and-review-ui | SV-R6 识别结果优先 | 301-314 | unitParam:评估单元
web/identification-and-review-ui | 识别读面必须以当前范围为唯一范围来源 | 338-359 | unitParam:评估单元
web/identification-and-review-ui | 识别批次必须可按本次与历史回看 | 360-380 | unitParam:评估单元
web/risk-overview-dashboard | OV-R1 总览必须组合真实来源且分别呈现状态 | 9-21 | reviewTask:待办
web/risk-overview-dashboard | OV-R4 待办摘要必须区分对象和实际可执行权限 | 54-65 | reviewTask:复核任务|复核队列|待办
web/risk-overview-dashboard | OV-R6 历史运行入口必须原子迁到同一总览承载 | 78-89 | reviewTask:复核队列
web/risk-overview-dashboard | UI-OV1 总览必须保持紧凑四区与真实上下文 | 102-110 | reviewTask:待办 ; approval:批准
web/risk-overview-dashboard | SV-R4 简洁总览优先待处理 | 119-133 | reviewTask:待办 ; unitParam:评估单元
web/risk-overview-dashboard | OV-R8 工作台首屏必须按当前范围、待办与最近结论组织 | 134-162 | reviewTask:复核任务|待办 ; unitParam:评估单元
web/search-and-dock | SD-R1 搜索必须定位当前工程获权的正式对象 | 8-23 | reviewTask:复核任务
web/search-and-dock | SD-R3 待办必须由四类真实未决来源组成 | 36-57 | reviewTask:待办
web/search-and-dock | SD-R4 待办排序必须保持风险事实和独立关联权限 | 58-69 | reviewTask:待办
web/search-and-dock | SD-R5 停靠双页签与总览待办必须复用所属事实 | 70-81 | reviewTask:复核队列|待办
web/search-and-dock | SD-R6 组合验收必须证明主路径和真实授权 | 82-93 | reviewTask:待办
web/search-and-dock | UI-SD1 搜索和停靠区必须以业务对象可读摘要呈现 | 94-101 | reviewTask:待办
web/search-and-dock | SV-R3 简洁停靠默认展开工程助手 | 102-117 | reviewTask:待办
