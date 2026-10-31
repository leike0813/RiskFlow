# Tasks

## 1. 导航与业务阅读

- [x] 1.1（IP-DOC-01）建立根 README 和 docs 总目录；验证根入口、五类读者导航与全部 14 个内容页的登记。
- [x] 1.2（IP-DOC-02）完成概览、首次使用、四篇业务指南；核对当前导航/操作能力与权限、确认、候选/正式、等待失败边界，并走通业务阅读链。

## 2. 开发与运维交付

- [x] 2.1（IP-DOC-03）完成四篇开发指南；命令对照根 package.json，接口复用路由目录与运行时 OpenAPI，核对开发阅读链及外部依赖前置。
- [x] 2.2（IP-DOC-04）完成部署、运维、交付与文档维护；核对当前宿主/模板缺口、正式 CLI、迁移目标、证据分层与运维阅读链。
- [x] 2.3（IP-DOC-05）仅修正两份手册的三处漂移；确认两个归档链接存在、迁移提示使用发布清单 finalMigrationVersion，历史内容保留。

## 3. 集成验证

- [x] 3.1（IP-DOC-06）执行一次性 Node 文档检查并走查四类读者内容；运行 openspec validate add-project-documentation --strict --no-interactive，记录实际输出并完成 verify。

## Workflow follow-up

- 使用 openspec-archive-change 归档纯文档 change，跳过主规格同步；归档后重跑链接与阅读路径检查，不进行 Git 提交或分支操作。

## 验证记录（2026-10-31）

| 维度 | 核验结果 |
| --- | --- |
| 完整性 | IP-DOC-01–06 全部完成，6/6 tasks；根入口、docs 总目录及 14 个内容页齐备，三处旧文档漂移已修正；无业务 delta specs（skip_specs）。 |
| 正确性 | 16 页的链接、围栏和四类读者路径检查通过；51 处业务路由匹配当前生产目录，7 个开发命令与工具版本匹配根 package.json；文档维护页的只读检查命令实际执行成功。 |
| 一致性 | 沿用现有术语、公开契约、手册与归档证据；一张 Mermaid 关系图；未增加依赖、站点、生产代码、数据库迁移或永久检查脚本。 |

实际执行证据：

- 一次性 Node 入口检查：`ENTRY_OK: root -> docs index, 14 content pages registered`。
- 业务阅读链及生产路由核对：`BUSINESS_DOCS_OK: 6 pages, business reading chain, 51 route references matched production catalog`。
- 开发命令与图数量：`DEVELOPER_DOCS_OK: 7 root commands, declared toolchain, 1 Mermaid diagram`。
- 现有手册纠正检查：`MANUALS_OK: 2 archived evidence links, migration target follows release manifest`。
- 全部文档检查：`DOCS_OK: 16 pages, 4 reader routes, 2 corrected evidence links`；`LINKS_OK: 189 repository-relative links`。
- 实际执行 `docs/maintenance.md` 中的一次性只读命令：`文档链接与围栏检查通过`。
- `openspec validate add-project-documentation --strict --no-interactive`：`Change 'add-project-documentation' is valid`；CLI 确认 skip_specs，接受零 delta。

内容走查覆盖四类读者：首次使用与业务指南说明账号/工程/资料权限、当前只读和实际写入口、候选与正式结果及等待失败处理；开发链说明冻结安装、构建副作用、公开包与运行时 OpenAPI；运维链说明当前合置宿主、缺失脚本的 systemd 模板、发布清单迁移目标和正式启动前置；交付链区分工程、合成、真实模型与现场证据，并保留 PASS_WITH_QUALITY_LIMITATIONS 和 C38 未取证限制。

结论：**PASS（纯文档范围）**。无未完成任务、无阻塞问题。未运行全仓 build/typecheck/lint/test、部署、真实模型或浏览器业务验收；这些不用于证明本次 Markdown 文档交付，现场能力限制已在文档中明确标注。验证命令只读，未进行 Git 提交或分支操作。

归档收口：已执行 `openspec archive add-project-documentation --skip-specs --yes --json`，归档为 `2026-10-31-add-project-documentation`，CLI 返回 `specsUpdated: false`。归档后相同文档检查再次返回 `DOCS_OK: 16 pages, 4 reader routes, 2 corrected evidence links` 与 `LINKS_OK: 189 repository-relative links`；`openspec list --json` 返回空活动 change 集合。
