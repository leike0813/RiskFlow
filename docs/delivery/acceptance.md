# 交付与验收

返回 [文档总目录](../README.md)。

本页把交付物、现有证据和尚未取证的范围分开说明。所有数字与结论以原始报告为准，这里只摘录必要结论并标注日期与适用范围。

## 1. 四类交付物

甲方最终接收的是"软件/源代码 + 模型 + 知识库原型 + 测试报告"（[AGENTS.md 交付物对齐](../../AGENTS.md)）。每一类都必须能回答：是否覆盖识别 RI-S1–RI-S6 与评估 RA-S1–RA-S7 全步骤；是否保留资料段 → 工序 → 机理 → 风险 → 评估 → 预警 → 处置反馈的链路；是否可解释 P/C、等级和预警所用的指标、规则、权重、矩阵与适用性版本；是否带审计与版本；第三方能否仅凭代码、Schema、配置版本与输入快照重放。

| 类别 | 包含 | 当前事实源 | 尚未闭合 |
| --- | --- | --- | --- |
| 软件/源代码 | 源码、精确锁文件、数据库迁移、构建脚本、配置模板、版本说明 | 本仓库、[package.json](../../package.json)、[部署配置示例](../../deployment/config.example.json)、[OpenSpec 主规格](../../openspec/specs/) | 正式签名包与三平台安装（C38 F-01/F-02） |
| 模型 | 业务 LLM、Embedding、文档解析模型及其版本、哈希、来源、许可证 | 默认业务 LLM 为网络 `MiniMax-M3.1-Flash`；当前功能实例的 Embedding 为独立 Ollama `qwen3-embedding:4b`；MinerU 使用专用解析模型；[模型网关配置示例](../../deployment/model-gateway-config.example.json) | 离线模型介质、许可与目标硬件实测（F-03/F-04）；本地 LLM 型号须另行批准 |
| 知识库原型 | 工序模型、机理、规范、案例、指标/规则/矩阵/阈值/措施的已发布版本及证据来源 | `openspec/specs/` 中的业务契约与各工程已发布策略版本 | 真实甲方资料的复核与适用性确认 |
| 测试报告 | 工程回归、合成功能验收、真实模型与可见浏览器、审计与追溯报告 | [当前功能验收](../../deployment/ACCEPTANCE.md)及其链接的归档证据 | 现场交付验收与最终合同材料（F-05） |

软件与介质交付物需要版本、摘要、来源和许可；验收证据按访问级别受控。受限证据不复制到普通报告，模型内部思维链不保存、不展示。

## 2. 证据分层

### 广白功能验收 · 2026 年 12 月 16 日

[广白批次](../../artifacts/acceptance-2026-12-14/README.md)已由用户本人重放并签核通过。[17 项判定](../../artifacts/acceptance-2026-12-14/results.json)覆盖 9 个写入动作、4 个审批点和 4 项后端能力。原批从空库启动，按编号合并[隔离副本的实际回执](../../artifacts/acceptance-2026-12-14/evidence/副本合并.md)。使用 DeepSeek-Flash 和合成样本，待甲方复核。抽查装配连接风险，重放得到 P=1、C=8、二级，与冻结评估一致。

[网页抽查](../../artifacts/acceptance-2026-12-14/README.md#界面抽查)单独记录。按风险查看处置与待办通过，首次准备与范围选择保留首次失败。评估缺项续办、监测新旧对比与重评、管理员网页决定、页面与助手接续均未取得完整网页终态，见[引导缺口清单](../../artifacts/acceptance-2026-12-14/引导缺口清单.md)。原 S04 缺同窗预测，同窗反馈另用合成演练核对。本批未验证现场交付、预测准确率或措施效果。

### 证据适用范围

| 层级 | 能证明 | 不能证明 | 入口 |
| --- | --- | --- | --- |
| 工程回归 | 契约、装配、权限、幂等、失败闭合 | 真实业务终态、真实模型质量、现场性能 | 各归档 change 的 verification 与测试记录 |
| 合成预验收 | 材料契约完整、合成场景可走通 | 真实工程准确率、甲方验收 | [当前功能验收](../../deployment/ACCEPTANCE.md)中的合成样本说明 |
| 真实模型、功能与可见浏览器 | 指定配置下的真实调用、人工复核、确定性 P/C、预警与追溯 | 目标硬件、禁网、多平台安装、合同交付 | [2026-10-30 Flash 复验归档](../../openspec/changes/archive/2026-10-30-adopt-minimax-flash-default-and-revalidate/verification.md) |
| 现场交付 | 正式介质、正式证书、真实禁网环境与甲方见证 | 仍未取证 | C38 F-01–F-05 |

带日期的关键记录：

- **2026-10-17**：当前平台合成功能验收记录为 PASS，由完整批次 13 项与 SSE 定向结果分别闭合；当时未声称单次完整 14 项或最终 monolithic verify 以 exit 0 收口。该记录是历史平台结果，不是现场交付。见[批量收口](../../openspec/changes/archive/2026-10-18-complete-private-deployment-functional-acceptance/evidence/batch-closeout-d189-d190-2026-10-17.md)。
- **2026-10-29**：Agent 辅助评分经真实 MiniMax-M3.1-Flash、C08/A3、可见 Chrome 与正式评估复验；合成样本仍待甲方复核。见[评分验收证据](../../openspec/changes/archive/2026-10-30-enable-agent-assisted-risk-assessment/evidence/acceptance.md)。
- **2026-10-30**：默认模型切换为 Flash 后的 r10/r11 验收为 **PASS_WITH_QUALITY_LIMITATIONS**；真实识别、补资料后的真实评分、确定性 P/C、矩阵和预警均有证据，原失败与父运行失败终态保留。见[归档 verification](../../openspec/changes/archive/2026-10-30-adopt-minimax-flash-default-and-revalidate/verification.md)。
- **2026-10-12**：MinerU 转换器验收为 PASS，范围仅限该转换器与受影响回归；本机 CPU/P4 Vulkan 基准是补充报告。见[归档 verification](../../openspec/changes/archive/2026-10-12-adopt-mineru-document-ingestion/verification.md)与[本机基准报告](../../references/acceptance/mineru-v2/local-benchmark-report.md)。
- [阶段成果与试用情况](../../artifacts/README.md)截至 2026-10-16，只反映当时批次，不能作为当前能力清单。

`pnpm deployment:smoke` 与 `pnpm deployment:benchmark` 只校验配置，不能计作场景通过或性能证明。

## 3. PASS_WITH_QUALITY_LIMITATIONS 的含义

2026-10-30 的结论限定在本次 change 范围：12/12 任务完成，模型、策略与数值预算保持冻结值，重放不重复调用或新增记录。质量警告同样明确：

- 现场证据不足时，模型仍可能把适用性分类和静态机理当作现场依据。
- 当前自动接受只校验结构、引用和已声明的覆盖，不能证明语义充分。
- 正式工程启用前需甲方复核样本与准则，并单独批准是否对这类评分强制人工复核。
- 合成小样本不证明真实工程准确率。

该结论不覆盖处置执行反馈、本地 GPU、禁网或跨 VM 部署，也不把历史失败改写成通过。

## 4. 尚未取证的范围

最终离线/平台交付（C38）的 F-01–F-05 均未取证，不能声明最终交付 PASS。条目原文见 [C37 最终交付移交表](../../openspec/changes/archive/2026-10-13-deliver-offline-private-deployment-and-operations/tasks.md)，接续背景见[功能验收交接](../../openspec/changes/archive/2026-10-18-complete-private-deployment-functional-acceptance/handoff.md)。

| 条目 | 范围 | 状态 |
| --- | --- | --- |
| F-01 | 签名、离线缓存与 Windows/Linux/macOS 正式安装包，核验 Electron/Chromium/Node、签名/公证、许可与 SBOM | 未取证 |
| F-02 | 三平台真实安装与全部桌面行为取证；`test:desktop` 单测不构成平台验收 | 未取证 |
| F-03 | 正式证书、真实禁网三 VM、系统/驱动/模型/OCR 介质、完整安装与恢复回退；配置校验不能替代 | 未取证 |
| F-04 | 目标硬件上的本地模型与辅助 GPU 的 MinerU 资源、质量、吞吐与恢复实测 | 未取证 |
| F-05 | 按最终版本核对 F-01–F-04、合同材料与必要审计，生成最终 verification | 未取证 |

补充边界：

- 当前默认业务 LLM 是网络 MiniMax-M3.1-Flash。明确要求本地 LLM 时，型号、权重、许可与主卡资源须另行批准；历史记录中的候选型号不作为当前部署承诺。
- 系统不承诺独立备份、高可用、生产级 RPO/RTO 或 SLA；同机副本只用于逻辑回退。
- 官网 MinerU 功能 PASS 不证明本地质量、资源隔离或离线交付通过。

## 5. 使用这些材料时

- 先看日期与适用范围，再引用结论；不同层级的 PASS 不能互相替代。
- 原始证据可能包含受限资料或会话信息，只引用受控位置，不复制到公开文档或普通报告。
- 不把示例配置、合成数据或历史快照当作当前状态；发现代码与规格不一致时记录差异，不借文档任务修改产品。
- 本页只做索引，完整报告和命令以原手册与归档文件为准。

相关入口：[当前功能验收](../../deployment/ACCEPTANCE.md)、[原运维手册](../../deployment/OPERATIONS.md)、[交付物对齐](../../AGENTS.md)。

下一步：[维护本文档](../maintenance.md)。
