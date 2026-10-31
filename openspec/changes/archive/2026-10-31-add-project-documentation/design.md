# Design

## Context

参见 proposal 的动机。本 change 使用 `spec-driven`、`skip_specs: true`：仅组织和补充文档，没有公共接口、Schema、业务状态、权限、事务、持久化或迁移变化。主规格不变；RI/RA 追踪链以既有契约为准。

## Decisions

### D-01：统一入口与事实源

采用中文 UTF-8 Markdown，不增加站点、依赖、CI 或永久文档检查脚本。根 README 只承载项目简介与入口；`docs/README.md` 直接索引全部 14 个内容页。各页返回总目录，用内联相对文件链接；UI URL 写成行内代码。不复制全量路由、DTO、配置字段或历史报告。

术语引用 `CONTEXT.md`；产品契约引用 `openspec/specs/`；实际页面与接口入口引用当前生产代码；启停和恢复步骤引用原部署手册；能力和验收结论引用带日期的归档报告。`artifacts/` 保留为 2026-10-16 阶段快照，不作为当前能力表。

### D-02：文件与实施映射

本 schema 不包含 implementation-plan 工件，因此将纯文档 IP-ID 直接登记于本设计，tasks 按同一 ID 跟踪；不为满足大型 workflow 模板新增无效工件。

| IP-ID | 所有权文件 | 内容与验收 |
| --- | --- | --- |
| IP-DOC-01 | `README.md`、`docs/README.md` | 项目入口与五类读者导航；总目录直接列全量页面，根 README 可进入总目录和开发准备。 |
| IP-DOC-02 | `docs/overview.md`、`docs/getting-started.md`、`docs/user-guide/engineering-data.md`、`knowledge-configuration.md`、`risk-workflow.md`、`review-traceability.md`（后四篇均在同一 user-guide 目录） | 参与者、首次登录与工程上下文、资料/监测、治理配置、风险闭环、复核/助手/追溯；内容按前置、实际入口、步骤、可观察结果和等待失败处理编写。 |
| IP-DOC-03 | `docs/development/setup.md`、`architecture.md`、`interfaces.md`、`testing.md`（均在同一 development 目录） | 固定工具链与冻结安装、四层及包边界、一张真实关系 Mermaid、HTTP/Schema/OpenAPI 入口、验证命令与环境前置。 |
| IP-DOC-04 | `docs/operations/deployment.md`、`docs/operations/maintenance.md`、`docs/delivery/acceptance.md`、`docs/maintenance.md` | 当前宿主与最终交付区别、配置与启动、启停/逻辑副本/隔离恢复、交付材料与验收分层、文档维护方法。 |
| IP-DOC-05 | `deployment/ACCEPTANCE.md`、`deployment/OPERATIONS.md` | 仅修正 D-05 的三处漂移，保留历史记录和其它原文。 |
| IP-DOC-06 | 本 change 的 tasks 验证记录 | 一次性 Node 链接/围栏/导航检查、四类读者内容走查、change strict；归档后复跑链接检查。 |

### D-03：读者阅读链

- 业务：首次使用 → 工程资料 → 知识配置 → 风险闭环 → 复核追溯。
- 开发：环境准备 → 架构 → 接口 → 测试。
- 运维：部署 → 日常维护 → 交付验收。
- 交付：总目录 → 交付验收 → 2026-10-30 MiniMax 默认模型复验的归档 verification。

`docs/README.md` 还链接领域术语、OpenSpec 和现有编排手册。所有内容页有返回入口和相关下一篇；操作正文不要求业务用户掌握内部 C/IP 编号。

### D-04：实现边界必须如实呈现

- 工具链为 Node `>=24.12.0 <25`、pnpm `11.10.0`；只有七个生产 workspace，`demo/` 为独立历史演示，不写成生产启动入口。
- 一级导航由 `WEB_NAVIGATION_V1` 定义，深层路径由 `BUSINESS_ROUTE_SEEDS_V1` 定义；复核待办入口为 `/overview?tab=todo`。服务端逐查询核验权限，系统管理员不自动有工程资料权限。
- 候选不等于正式结果；模型辅助判断与客观实测区分，P/C、矩阵和阈值为确定性计算；预警确认不等于处置结束。人工写入保留确认，等待/失败不允许静默跳过、扩预算或换模型。
- HTTP 接口说明复用 `apps/api/src/http.ts` 两张目录与运行时 `GET /api/v1/openapi.json`；未注入端口的路由不会激活。不维护第二份接口 Schema。
- 根目录没有 `pnpm dev`。API/Worker 分别使用 `node scripts/deployment/start.mjs --role api|worker --config <真实配置> --manifest <同发布清单>`；启动不初始化或迁移。
- 当前宿主只接受 synthetic-acceptance 合置本地 C04；`riskflow-artifacts.service` 指向不存在的 `scripts/serve-artifacts.mjs`，systemd 只能作为交付模板，不能证明三 VM 部署完成。
- `deployment:smoke`/`deployment:benchmark` 只检查配置；合成样本不证明真实工程准确率。C38 的签名、多平台安装、禁网三 VM、介质、本地 GPU 仍需取证。
- 不提供独立备份、HA 或生产 RPO/RTO；Web 备份页未接入，恢复说明链接正式运维流程。LLM 默认网络 MiniMax-M3.1-Flash，Embedding 与 MinerU 独立配置。

### D-05：三处漂移的精确修正

1. ACCEPTANCE 的评分证据链接改为 `../openspec/changes/archive/2026-10-30-enable-agent-assisted-risk-assessment/evidence/acceptance.md`。
2. ACCEPTANCE 的 MinerU 末句改为已归档 PASS，链接 `../openspec/changes/archive/2026-10-12-adopt-mineru-document-ingestion/verification.md`，结论限于转换器与受影响回归；历史服务状态仍为当日记录。
3. OPERATIONS 的部署前迁移提示改为执行到本次发布清单 `finalMigrationVersion` 并检查版本兼容；保留随后 000059 用途解释，不全局替换成 000061。

## Verification

使用 Node 24 从标准输入运行一次性只读脚本，检查 16 个新 Markdown 文件的相对链接目标、围栏闭合、总目录到全部内容页、返回入口和四条读者路径，以及两个纠正的归档证据链接。脚本不提交到仓库。通过实际阅读核对四类读者能找到前置、操作/命令与证据边界；`openspec validate add-project-documentation --strict --no-interactive` 校验 change。结果写 tasks，verify 后以 `--skip-specs` 归档，重跑相同导航检查。

Markdown 已被现有 `.prettierignore` 排除，根 format/lint 或全仓业务测试不是文档已验证的证据。不启动服务、安装依赖、读取真实秘密、调用模型或改动 Git 历史。
