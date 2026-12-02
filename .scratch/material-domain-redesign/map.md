# 资料组织与利用领域重构

Labels: wayfinder:map
Status: open

## Destination

形成经用户确认的资料与工程规则领域方案，并规划为 OpenSpec change。讨论决定和现有 UI 对照稿已移交 [reorganize-materials-and-governed-project-rules](../../openspec/changes/reorganize-materials-and-governed-project-rules/proposal.md)；后续开发以该 change 为准，当前未实施产品变更。

## Notes

- 用户提出四类资料：规范可独立于工程预置并由项目采用；参考资料可独立预置供 Agent 查询；工程资料关联工程并可修订；监测数据关联工程和测点，支持文件、手工更新及未来实时来源，本次先明确通用接入规范。
- 前轮预算实现已归档并提交推送：`7e63ec374f5de4859e6fa01ca7355845bd1befa5`。原实机仍保留前轮验收发布，不在本次讨论中操作业务数据。
- 每轮使用本地 wayfinder、grilling、domain-modeling。明确的产品决定必须由用户作答；助手的推荐不等于已确认决定。每轮聚焦一个决策票，保留相关疑点供后续展开。
- 跟踪器采用项目本地 Markdown 约定：地图在本文件，问题在 issues/，状态及依赖在各问题头部。以标题引用问题，不以编号代替标题。
- OpenSpec 主规格与后续批准 change 继续作为开发事实源；本地图是讨论索引。CONTEXT.md 仅在术语经确认后更新，不能用规划假设改写当前术语。
- 领域定义已确认系统公共资料与工程业务归属分开，CONTEXT.md 已记录相应术语；现有实现的资料版本、规范/案例知识包仍绑定工程，具体迁移须在后续批准 change 中落实。现有监测批次、样本更正及快照能力可以复用。
- 公共库指系统内跨工程共享的资料范围，公共参考按已发布状态和资料权限供查询，工程内部参考默认私有；不解释为互联网公开或所有账号无条件可读。
- 界面评审以现有运行页面为底稿，保留真实导航、布局、组件样式与内容密度，只展示领域变更涉及的局部调整；先在规划目录做现状/拟议对照，不使用脱离当前 UI 的独立演示替代判断。
- 关键事实入口：CONTEXT.md；openspec/specs/domain/engineering-context-source-registry/spec.md；openspec/specs/identification/process-model-mechanism-and-evidence-governance/spec.md；openspec/specs/knowledge/structured-scoring-rules-and-applicable-rule-sets/spec.md；openspec/specs/domain/monitoring-batches-snapshots-features/spec.md。

## Decisions so far

- [确定资料体系的对象与归属边界](issues/01-material-domain-boundaries.md)：共享原件与工程采用分开、资料主分类与内容作用分开、监测观测独立于文件；用户已确认。
- [确定规范采用与约束生效方式](issues/02-norm-adoption-and-authority.md)：规范整版采用、规则经 Agent 编制与用户确认成版、来源变动触发修订及受影响新运行边界；用户已确认。
- [确定参考资料的可用范围与知识复用](issues/03-reference-scope-and-reuse.md)：公共参考可按权限直接检索原文、工程内部参考保持私有并显式共享，正式规则仍确认成版；用户已确认。
- [确定监测事实与通用接入边界](issues/04-monitoring-facts-and-ingress.md)：标准观测确定性登记、原始值与更正留存、真实来源追溯，后续交付可调用通用入口并用测试来源验证；用户已确认。
- [确定公共库维护与工程使用权限](issues/06-library-and-project-permissions.md)：独立公共库维护权限、已审核预置包批量登记、派生共享不自动开放原件，保留工程管理员完整职责；用户已确认。
- [确定规范化规则文档与表达能力边界](issues/10-normalized-rule-contract.md)：统一分型规则、明确输入口径与运行证据、条款覆盖及人工核查，按明确范围确认发布；用户已确认。
- [确定 Agent 加工与正式依据形成流程](issues/05-agent-processing-and-official-evidence.md)：统一编制与集中审阅、来源变化显式修订、跨任务保留草稿和反馈，失败不冒充正式结果；用户已确认。
- [确定 Agent 的资料访问与约束组织](issues/07-agent-access-to-materials.md)：必需规则按适用范围完整处理、资料细节按权限检索、权威依据疑点进入核对修订；用户已确认。
- [确定版本演进与历史迁移边界](issues/08-versioning-and-migration.md)：解析成果绑定原件 Hash、重解析不建新版资料，运行按冻结依据切换，迁移保留身份、权限和历史链；用户已确认。
- [确定用户工作流与资料界面](issues/09-user-workflow-and-ui.md)：用户授权以现有 UI 对照稿规划 change，复用真实页面和组件；正式交互及功能留待实施后逐步验收。

## Handoff

- [设计](../../openspec/changes/reorganize-materials-and-governed-project-rules/design.md)明确资料归属/身份、规则结构与治理、监测交付、权限、事务及向识别/评分/处置/校准的传播。
- [施工图](../../openspec/changes/reorganize-materials-and-governed-project-rules/implementation-plan.md)固定基线、IP-ID、文件集合、四个追加迁移及验证依据；[任务](../../openspec/changes/reorganize-materials-and-governed-project-rules/tasks.md)跟踪实施次序与完成状态。
- 已获用户授权并进入实施，当前进度和可运行证据以change任务记录为准；真实服务与逐步实机核验尚未完成，对照稿方向接受不等于产品验收通过。原预算与C38边界保持。

## Out of scope

- 本讨论阶段不实施代码、数据库迁移或部署，不推进原案例后续业务验收。
- 不实现尚无目标设备与协议的实时连接器；后续领域变更交付通用可调用入口与测试来源验证，不将其等同于真实设备联通。
- 不重新设计刚收口的 Agent turn、累计 token 和 loop 保护机制。
- 不构建替代 OpenSpec 的第二套开发规格或替代既有领域模块的并行流程引擎。
