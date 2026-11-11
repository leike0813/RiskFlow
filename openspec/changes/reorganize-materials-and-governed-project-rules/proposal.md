## Why

现有资料、工件和知识主要依附工程，无法独立维护可复用规范与参考；解析、规则编制、识别约束和工程采用之间也缺少明确的版本关系。将已确认的四类资料与工程规则闭环落到现有 UI 和业务链，避免重复上传、重解析生成“新版资料”、规则遗漏及历史证据错指。

## What Changes

- 建立系统公共规范／参考目录及工程采用关系；公共原件共享明确版本，工程资料与监测事实继续归属工程。公共维护为独立系统级业务权限，工程风险管理员保持本工程完整职责。
- **BREAKING**：分离原件、元数据修订和解析成果。解析成果绑定原文件 SHA-256；同一原件重复解析不创建新版资料。资料段、索引、规则与历史运行固定实际解析成果，旧引用保留。
- 工程初始化后，Agent 基于明确来源编制统一规则候选；用户在现有工作区集中审阅、对话修订及确认发布。统一目录按识别约束、客观评分、定性准则和人工核查分型；复用既有指标、评分、权重、矩阵与审核发布，不维护第二套评分事实或任意脚本引擎。
- 明确规则输入口径、条款覆盖、来源依赖和按范围发布；资料变化触发影响分析与修订。必需规则按适用范围完整消费，参考证据按权限检索；普通版本升级不覆盖在途与历史依据，撤回或失效暂停受影响在途任务。
- 文件、手工和通用接口共用规范化监测观测与既有批次／快照，提供可调用、可测试的通用交付入口和回执，不虚构非文件资料段或厂商实时连接器。
- 基于现有 `apps/web` 页面、Ant Design 控件、资料阅读器和 RightDock 完成资料中心、工程采用和规则审阅。保留拖放、多选、默认文件名、一级固定分类、自动技术解析、原件／正文对照及导航位置。
- 增量迁移既有私有资料和历史版本，保留原 ID、权限、批准与证据引用；有记录的既有批准可复用，缺失的新关系显式补齐。已审核预置包可批量登记，工程采用与规则确认分别进行。

## Capabilities

### New Capabilities

- `domain/material-catalog-and-project-adoption`：公共／工程资料归属、原件身份、规范采用、共享及更新影响。
- `knowledge/project-rule-compilation`：规范化工程规则、编制会话、条款覆盖、审阅发布、适用范围与来源修订。

### Modified Capabilities

- `domain/contract-kernel`：原件／解析引用和真实文件、手工、接口证据的唯一契约。
- `platform/local-identity-project-authorization`：公共库维护、公共资料读取及工程采用的独立权限。
- `platform/content-addressed-artifact-store`：系统公共工件与工程工件的明确归属及派生权限。
- `platform/postgresql-outbox-checkpoint-foundation`：无工程公共动作的事务、回执与审计范围。
- `platform/http-command-query-sse-shell`：公共资料、工程采用、规则编制及标准监测交付入口。
- `domain/engineering-context-source-registry`：稳定原件、独立解析与历史段定位。
- `engineering-data/structured-document-conversion`：解析成果绑定原件 Hash，重解析不登记新资料版本。
- `engineering-data/document-workspace`：原件／解析历史、公共与工程入口及信息修订。
- `engineering-data/source-ingestion`：多归属来源与解析成果冻结，复用已有有界整理。
- `engineering-data/monitoring-workspace`：文件、手工及标准交付的统一观测预览和登记。
- `domain/monitoring-batches-snapshots-features`：真实非文件来源、更正与交付幂等，不改变特征算法。
- `knowledge/governed-definition-lifecycle`：公共资料／派生内容及工程规则的审核、发布和撤回。
- `knowledge/structured-scoring-rules-and-applicable-rule-sets`：工程规则编制输入与评分成员引用，不复制评分实现。
- `identification/process-model-mechanism-and-evidence-governance`：公共参考与工程知识归属、共享和来源限制。
- `identification/versioned-dual-index-hybrid-retrieval`：公共与工程证据的统一受权范围及精确版本查询。
- `identification/relationship-context-and-retrieval-agent-review`：必需规则独立于 Top-K，按范围完整处理。
- `identification/graph`：冻结工程规则依据，输入不足等待与撤回处理。
- `risk-assessment/engine`：消费规则集的评分成员和输入口径，保留原 P/C、矩阵计算。
- `domain/response-recommendation`：消费同一工程规则与原三项处置约束。
- `domain/calibration-suggestion-and-governance-loop`：评分成员变化进入工程规则影响与修订，不从校准入口绕过确认。
- `platform/unified-bounded-agent-runtime`：编制会话的跨任务输入续接及多归属只读工具；预算语义保持。
- `platform/offline-private-deployment-and-operations`：基础宿主公共资料能力、模块接线、预置及升级迁移。
- `web/engineering-and-knowledge-ui`：现有外壳内的资料中心、工程采用和规则文档审阅。

## Impact

- 所有权：C04 管工件；C06 管账号与权限；C11/C12 管资料与解析；C14 管观测；C16 管发布；C17/C19 管知识／规则业务校验；C08 管有界执行；RI/RA 与处置消费已发布依据。四层通过类型化端口连接，LangGraph 继续负责既有业务流程。
- 基线：`7e63ec374f5de4859e6fa01ca7355845bd1befa5`。已确认决策来自 `.scratch/material-domain-redesign/issues/` 与现有 UI 对照稿；change 工件是后续开发事实源，原型不是生产依赖。
- 涉及 `packages/contracts`、`core`、`adapters`、API、Worker、`apps/web` 及部署接线、迁移、测试；不新增依赖或改锁文件，不修改 Electron 薄壳通信、不重设视觉体系。
- RI-S11～S14、S2、S3～S4、S51～S57、S6 与 RA-S1～S7 的输入、依据和追溯接缝受影响；评分、矩阵和监测特征算法不重新设计。
- 用户已批准按本change开始实施；apply阶段保留原验收业务数据，不创建verification、提交或归档。不调整已归档turn／累计token／单loop／重复工具保护；真实功能验收仍逐步等待用户核验。
