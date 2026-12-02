# 2026-12-02 功能验收自查

**结论：本轮未通过。** 在原工程上续办 A10，正式接口受理了命令，但原识别运行仍停在 I1。当前没有工作项、待人工复核项或正式风险记录，A11～A14 缺少可供验收的业务对象。监测导入另有独立的部署阻塞。

## 实例和证据

沿用 11 月 19 日新建的合成验收实例 `material-rules-20261119-wEG6ZR`，工程 `project-c1b10cf49f20`、区段 Synthetic-Scope-B01。12 月 2 日北京时间约 06:04 起，分别用公共维护者兼工程负责人、普通公共读者、系统管理员登录正式 HTTPS，在可见 Chrome 中操作。匿名会话查询返回 401。操作沿用现有账号、原件、发布和运行。

API 和 Worker 均使用 `material-rules-b01-a10-table-corpus-1`。发布清单 `A08-workflow-main-Dr4deq/manifest.json` 的 `codeCommit` 是 `38401fc`。本次工程回归使用工作区 `e30cd46` 加已有的 20 个已修改跟踪文件。浏览器结果按实际部署归属，工程回归按当前工作区归属。

下表中的截图、同名页面文本、正式 HTTP 回执和只读数据库输出保存在[本机自查证据目录](/home/joshua/.local/share/riskflow/acceptance/self-check-20261202-oQGE8w)。历次问题、用户核验和原件历史可查[逐步验收清单](acceptance-checklist.md)。

## 问题记录

| 编号 | 如何复现 | 实际结果及影响 | 证据 |
| --- | --- | --- | --- |
| 01 · A10 检索质量阻断识别 | 对原运行 `…2511363697d34830b66ffd2266bd8796`，携带上次真实等待引用、版本和新命令号提交 `workflow.resume-run`，再读识别详情 | HTTP 202，原运行、原等待版本均相同。I0 已完成，I1 等知识准备，工作项和风险记录均为 0。实机绑定的六题合成报告中，向量、BM25、融合 Recall@5 分别为 0.639、0.583、0.583，低于 0.80、0.80、0.90。此次指标取自实机原报告，本轮重新执行了续办。另一个分池配置的隔离报告 18 项门均达标，但运行进程仍加载原配置。 | `resume.json`、`run-read.json`、`db-readback.txt`。实例 `logs/retrieval-quality/4e73661d-c5e2-4fea-b607-9b5ec39f43ce.json` 和 `A10-b01-answerability-2-6OtMf8/retrieval-quality/b1d444c8-1173-4452-b61c-e3a177233786.json` |
| 02 · A10 列表误报人工复核 | 工程负责人打开识别任务，进入原运行并展开“编号与版本” | 列表和详情标签均为“等待复核”，展开后只给出知识准备任务标识。正式查询返回 `knowledge-preparation`，人工复核引用为 0。用户按页面提示去复核队列找不到可办事项。 | `maintainer-identification.json`、`detail-wait-expanded.png`、`run-read.json` |
| 03 · 验收工具也误判等待原因 | 用 `functional.mjs` 的 `existing-formal-references` 模式查询上述识别子运行，要求完成并返回正式风险引用 | 一次正式查询后退出 1，报告 `awaiting-human / FORMAL_RESULT_WAITING_FOR_HUMAN`。工具把通用 `waiting` 归入人工等待，未读取本次等待对象。该结论会把续办交给错误的人。 | `observer-config.json`、`formal-observation/functional.json`，对照 `run-read.json` |
| 04 · A02/A04 公共资料入口误禁用 | 管理页确认负责人已获公共维护资格，以该账号选中工程，再走左侧“公共资料”和同账号的规范页直达地址 | 侧栏元素为 `role=link`、`aria-disabled=true`，辅助说明为“当前账号无法进入公共资料”。直达 `/materials?category=standard` 可列出三份规范并读到 GB 55033-2022 的解析正文。影响从主导航进入资料库。 | `administrator-ops-access.json`、`detail-documents.png`、`detail-standard-ready.json` |
| 05 · A05 区段版本难以区分 | 打开工程概况，查看空间区段表 | 两行均显示 Synthetic-Scope-B01、同一父区段、0–100 米、有效，表内无法判断哪行是当前业务修订。历次清单也记录了编制选择器的同名范围问题。 | `maintainer-projects.png`、`maintainer-projects.json` |
| 06 · A09 无法按工序选择发布范围 | 在工程规则页选择修订 10，打开“确认发布工程规则” | 五个选项均显示“Synthetic-Scope-B01 · 工序名称暂不可读”。该修订覆盖五道不同工序，发布人无法根据名称辨认要选择哪项。关闭窗口后，数据库中发布批次仍为 2。 | `detail-release-preview.png`、`detail-release-closed.png`、`publication-count-after-close.txt` |
| 07 · A06 原 PDF 仍无解析正文 | 在工程资料中选择 `synthetic-A06-20261116.pdf`，打开“并排对照”并读取原件 | 原件 HTTP 200，590 字节与输入逐字节相等。解析侧仍提示失败。该实例上次正式解析和重试均以 `MINERU_TIMEOUT` 结束，本轮读回该状态。其他发布规范的 PDF 正文可读，影响限于此样本的当前成果。 | `originals.json`、`detail-compare-pdf.png`；历次清单 11 月 25 日 A06 |
| 08 · A15 监测导入缺少资料理解配置 | 选取已解析的“04-地表沉降监测原始记录.csv”，分别打开已有整理任务和从文件启动整理，然后重新打开新工作区 | 新工作区 `source-ingestion-fb4d9002-658a-4fe9-93ef-c8dc7a3b873a` 显示“未配置智能理解”，没有可确认结果。实际配置 `sourceIngestionBindings=[]`。工程有 0 条监测序列，手工录入和标准接口均要求已有精确序列，三种交付均未产生本轮业务回执。 | `detail-monitor-history.json`、`detail-monitor-interface.png`、`detail-monitor-readback.png`、`monitor-new-responses.json` |
| 09 · A17 工程摘要共享缺少可操作入口 | 负责人兼公共维护者在完整视图打开工程资料、公共参考资料，再查看已发布规则对应的编制会话 | 在受查页面未找到填写脱敏正文、预览可见范围和登记公共草稿的操作。在 Web 源码中也未找到 `share-derived` 命令调用。验收规定的取消、创建和普通读者复核均无法沿这一入口执行。后端已有共享命令。 | `detail-project-material-actions.json`、`detail-reference-actions.json`、`detail-sharing-entries.json`；[共享操作约定](derived-sharing-contract-supplement.md) |
| 10 · 运维健康页不能辨认组件 | 管理员打开“运行健康”，查看组件状态表 | 四行名称均为“运行组件”，状态均为“可用”，说明均为“—”。表格不能回答哪一行对应哪个服务。 | `administrator-ops-health.png`、`apps/web/src/pages/ops/HealthPage.tsx` |
| 11 · 验收清单首页进度过期 | 将清单首页摘要与 12 月 1 日续办记录、当前发布和运行对照 | 原首页仍写“A09 尚未执行”，实机已有两批发布、两个识别子运行。按原摘要接手会回到已经执行的步骤。本次已在首页增加最新自查入口并标明历史摘要日期。 | [逐步验收清单](acceptance-checklist.md)、`db-readback.txt`、`maintainer-identification.json` |
| 12 · B02/B03 历史备份无法直接用于升级 | 在独立 PostgreSQL 18.6 容器中恢复 10 月 29 日 000061 备份，对副本先运行正式报告模式，再用同一备份的 `descriptor.json` 运行 `--apply` | 报告成功列出待执行迁移。应用退出 1，仅打印 `MATERIAL_UPGRADE_FAILED`。单独用当前 `LogicalBackupDescriptorV1Schema` 核对同一文件，有 16 项结构校验错误；历史描述文件使用 `migrationVersion`，不含当前契约要求的 `finalMigrationVersion`、`sourceInstanceId`、`projectAuthorizations` 等字段。再次报告仍为 000061。本次输入不能闭合升级后重放。 | `old-copy/report-000061.json`、`old-copy/apply.log`、`old-copy/descriptor-check.json`、`old-copy/report-after-rejection.json` |
| 13 · B02 迁移回归写死旧版本 | 运行 `pnpm exec vitest run packages/adapters/test/materials/migration.test.ts` | 7 项中 6 项通过，幂等升级场景在第一次预检即抛出 `MATERIAL_UPGRADE_RELEASE_MISMATCH`。用例指定最终版本 000074，而生产迁移链已是 000075，后续幂等断言没有执行。 | `packages/adapters/test/materials/migration.test.ts` 的“升级工具默认只报告”用例 |
| 14 · B04 发布回滚用例依赖同套件前序数据 | 对 `postgres-project-rule-store.test.ts` 仅选“审计失败整体回滚”，再运行整个文件 | 单项在注入故障前就因 `project-rule session is missing` 失败。用例读取前序用例创建的编制会话。运行整个文件 15/15 通过，按套件顺序可以核验发布回滚。 | `fact-budget-and-rollback.log`、`rule-store-full.log` |

识别列表中的第二条历史运行仍为“终止失败”。12 月 1 日的启动回执曾返回 500，原记录定位到业务空间修订与权限修订的混用。本轮在列表确认该失败终态仍保留，复验使用的是第一条原等待运行。

## 清单逐项核对

| 步骤 | 本轮实测及边界 |
| --- | --- |
| A01～A02 登录与上传 | 三类账号均完成登录。管理员可读账号和维护资格，维护者可从规范页打开导入入口。沿用已登记原件，未重做初始改密或重复上传。 |
| A03～A04 阅读与权限 | 维护者、普通读者均从规范页读到 GB 55033-2022 的带页码正文。普通读者对同一工程 CSV 原件返回 404，工程目录提示访问受限，维护者读取同一原件返回 200。 |
| A05～A07 工程与资料历史 | 工程显示 18 份资料。CSV、XLSX、PDF、DOCX 原件四份均返回 200，与各自输入逐字节相等。XLSX 的解析历史显示资料修订 6 和两条不同的成功解析，可分别阅读。区段和 PDF 问题见 05、07。 |
| A08～A09 编制与发布 | 打开原会话修订 10，页面显示 9 条规则、17 条款、9 份来源、0 缺项。打开并关闭正式发布预览，核对批次数。未再次批准同一草稿。 |
| A10～A14 识别到处置 | 原运行续办、终态观察均已实跑。工程任务表只有资料清洗、工程规则编制两类。原运行无事实或复核任务，风险记录、评估记录和生效预警为空，开放处置任务为 0。A11 的事实补充、A12 的识别追溯、A13 的 P/C 和矩阵、A14 的处置反馈均受 01 阻塞。 |
| A15 监测 | 文件可选、整理工作区可恢复；本轮新建了一项整理工作区。手工和接口表单可打开。正式导入、逐序列幂等和冲突检查受 08 阻塞。 |
| A16 权限与审计 | 工程负责人可读取带时间、结果和来源的审计活动；普通读者读取工程审计和私有原件均被拒。未撤销当前工程负责人的资格。历史运行结果与来源影响的完整追溯缺 A12～A14 结果。 |
| A17 脱敏共享 | 界面检查见 09，本轮未产生公共摘要或发布。 |
| B01 旧库副本 | 来源为 `~/.local/state/riskflow/acceptance/run-20261014-physical/visible-source-fields-formal-backup-20261029/`。数据库 dump 和工件归档的 SHA-256 与历史描述一致。数据库恢复到独立的 `riskflow_selfcheck_o`，工件解包到独立目录。副本读回 60 个资料版本、6 条风险、13 条评估，抽查历史评估版本 1 的 P=3.6、C=2、level-3 与备份事实相同。见 `old-copy/sha256.txt`、`old-copy/restored-facts.txt`。 |
| B02～B03 升级与重放 | 对上述副本运行 `node scripts/deployment/migrate-material-domain.mjs` 的报告及应用模式。升级受 12 阻塞。恢复前后抽查事实相同；升级后的身份、权限、报告及再执行幂等仍待实证。 |
| B04 提交失败与回滚 | 隔离用例覆盖事实修订审计写失败、阶段正文预写后登记回滚、核查补录和事实补录原子接纳。单独运行规则发布回滚用例遇到 14。 |
| B05 提交后恢复 | 定向识别与评估用例覆盖业务提交领先于检查点、按原游标恢复。事实提取三种人工决定的隔离用例全部通过，覆盖同任务和预算续办。另查同键重投，以及冻结报告按原引用重建。升级后旧实例仍受 12 阻塞。 |

## 工程验证与取证说明

- `pnpm acceptance:synthetic check --pack references/acceptance/synthetic-v1` 返回 `ok=true`、问题 0。样本标记为合成，待甲方复核。
- `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck` 退出 0。定向 Vitest 六个文件、274 项全部通过，覆盖识别上下文、混合检索、部署资料域、合成验收和正式观察器。命令为 `pnpm exec vitest run packages/core/test/identification/context.test.ts packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts scripts/deployment/material-domain.test.mjs scripts/acceptance/functional.test.mjs scripts/acceptance/synthetic.test.mjs`。
- 故障注入与重放分批运行，以下有重复覆盖。识别图按“事实补录原子接纳／核查补录原子接纳／阶段正文已存而登记回滚／检查点写入失败”筛选，17 项通过；按启动幂等和阶段结果回读筛选，2 项通过。评估图“业务提交领先检查点”1 项通过，评估 PostgreSQL 重放 3 项通过，报告导出重放 3 项通过，部署层同任务及预算重投 1 项通过。`recovery-focused.log` 另记录 13 项通过、53 项因筛选跳过。`fact-budget-and-rollback.log` 记录 3 项通过、1 项独立运行失败、14 项因筛选跳过。
- 管理员备份页显示“未提供备份策略”且没有可执行恢复点。本轮 B01 使用磁盘上的实际备份。11 月 19 日实例的 `backups/A08-R3-after-20261201T085843+0800-wsakRQBu/` 六份文件校验均通过，但该备份也没有现行升级工具要求的描述文件。
- 首次用独立 HTTP 客户端下载原件时，自签证书校验失败，工具诊断回显了本轮测试会话 Cookie。已对该会话单独执行正式退出，HTTP 204。随后通过固定证书公钥的浏览器连接完成四份原件核对。报告不含凭据。
- 旧库副本首次预检返回 PostgreSQL `28P01`。临时客户端口令文件比容器初始化使用的值多一个换行。按相同字节重新生成临时文件后报告成功，随后取得 12 的业务工具错误。副本容器在核对完毕后停止。
- 此次为自查。此前人工核验仍按原记录，正式用户签收、Electron 同次业务终态和 C38 现场交付均未取证。
