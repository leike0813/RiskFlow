# RiskFlow 文档

按你要完成的工作选择阅读路径。这里说明当前使用和工程入口；精确字段、规则与验收数据链接到各自事实源，不在文档中另建副本。

## 首次了解

- [项目概览](overview.md)：系统用途、参与者、确定性计算与智能 Agent 的分工。
- [首次使用](getting-started.md)：已有实例的访问、账号、工程上下文和业务导航。

## 业务使用

按以下顺序阅读，可以从工程资料走到正式风险、评估和后续处置：

1. [工程资料与监测](user-guide/engineering-data.md)：资料版本、原件、转换清洗、监测批次与快照。
2. [知识与评估配置](user-guide/knowledge-configuration.md)：工序、机理、规则、矩阵和发布版本准备。
3. [风险识别、评估与处置](user-guide/risk-workflow.md)：候选、人审、P/C、预警与反馈闭环。
4. [复核、助手与结果追溯](user-guide/review-traceability.md)：待办、运行状态、审计和报告。

## 开发

1. [开发准备](development/setup.md)：固定工具链、workspace、构建和完整实例的区别。
2. [技术架构](development/architecture.md)：四层职责、包边界、应用与外部服务。
3. [接口与契约](development/interfaces.md)：HTTP、SSE、运行时 OpenAPI 和唯一 Schema 入口。
4. [测试与验证](development/testing.md)：命令、环境前置及各类验证能证明什么。
5. [广白验收下一步计划](development/guangbai-recovery-plan.md)从两笔现有运行定位识别与处置阻塞，列出后续验收顺序。

## 运维

1. [部署准备与启动](operations/deployment.md)：配置、秘密、迁移、HTTPS 与实际启动命令。
2. [日常运维与恢复](operations/maintenance.md)：启停、健康、逻辑副本、隔离恢复和回退。

## 交付与文档维护

- [交付与验收](delivery/acceptance.md)：交付材料、当前验收证据、合成样本与最终现场取证边界。
- [维护本文档](maintenance.md)：文档归属、事实源、链接检查和更新方法。

## 原始依据

| 需要核对的问题 | 入口 |
| --- | --- |
| 统一业务术语 | [领域语境](../CONTEXT.md) |
| 能力、接口和领域契约 | [OpenSpec 主规格](../openspec/specs/)与[变更归档](../openspec/changes/archive/) |
| 正式运维步骤 | [原运维手册](../deployment/OPERATIONS.md) |
| 当前与历史功能验收 | [原功能验收手册](../deployment/ACCEPTANCE.md) |
| 大型实现的责任与编排操作 | [实现编排手册](../IMPLEMENTATION-ORCHESTRATION-HANDBOOK.md)、[编排操作手册](../IMPLEMENTATION-ORCHESTRATION-RUNBOOK.md) |
| 2026-10-16 阶段成果快照 | [阶段成果与试用情况](../artifacts/README.md)，仅作为当时记录 |

源码用于核实实际入口和实现现状，OpenSpec 描述能力契约。发生差异时应明确记录差异，不能仅凭任一历史报告推断当前服务状态。正式三 VM、签名安装包、禁网介质和本地 GPU 的交付范围见交付与验收说明。

[返回项目入口](../README.md)
