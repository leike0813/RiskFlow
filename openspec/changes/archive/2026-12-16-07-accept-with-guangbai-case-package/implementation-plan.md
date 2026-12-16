# Implementation Plan

## 1. 实施基线与权威来源

- **Base commit**：`060151f36dbe7d8d8ffc90455ea00b811e2965d9`。原定位行号来自 `13685b2`，以符号复核。保护 `.scratch/**`、案例包和 03 在途成果。
- **开发依赖**：01、02 已归档，先编制 IP-05、IP-06 与 IP-04，按 D-18 供开发验证。IP-01～02 和 IP-08～10 依赖各自实际入口，生产构建与取证读面就绪后再验。只有正式执行与签核等 03～06 归档。
- **权威规格**：本 change 的 1 份 delta（7 条 Requirement）与 `design.md` 的 D-01～D-20；原型与决议依据 `.scratch/simplify-risk-workflow/walkthrough-04/`、`.scratch/simplify-risk-workflow/prototype-shots/walk-04-01.png` 至 `walk-04-11.png`、`.scratch/simplify-risk-workflow/design-paths.md`、`.scratch/simplify-risk-workflow/issues/05-acceptance.md`。
- **就绪判断**：规划工件齐备，`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive` 通过。正式批次的前置是 `01`–`06` 已归档，且 `01` 的 `tasks.md` 全部勾选、`uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` 通过；任一前置不成立时按 §7 升级条件上报，不以未扩充的案例包执行验收。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `packages/adapters/src/deployment/initialization.ts:112`（`initializeDeploymentV1`）、`:35-49`（`DeploymentInitializationInputV1`）、`:52-58`（`DeploymentInitializationResultV1`）、`:59-65`（`LOGIN_ROLE_KEYS_V1`）、`:86-110`（`assertCompatibleMigrationVersion`）；`scripts/deployment/start.mjs:2091`（`loadDeploymentFoundationInputV1`）与其后的 `createDeploymentFoundationV1`；`packages/adapters/dist/deployment/schema.js`（`DeploymentConfigV1Schema`、`ReleaseManifestV1Schema`）；`packages/adapters/dist/deployment/secrets.js`（`createDeploymentSecretFileLoaderV1`） | 新增装配只调用官方初始化与官方角色入口，不自行 `CREATE ROLE`、不自行跑迁移、不重装进程内 API | 初始化顺序、角色归属、迁移版本校验与秘密加载只有官方实现一份，装配不得复制其逻辑 |
| IP-02 | `packages/adapters/src/auth/postgres-local-identity-access.ts:1103-1170`（`bootstrapInitialSystemAdministrator`，账号库非空抛 `bootstrap.exists`、`password_change_required: true`）；`packages/adapters/src/postgres/migrations/run.ts:23-48`（`runPostgresMigrations`，台账 `business._riskflow_migration`）；`packages/adapters/dist/postgres/migrations/provider.js`（`createPostgresMigrationProvider(...).getDescriptors()`，末项 `sequenceText`） | 空白断言直接查 `business` 下业务表行数与 `business.local_accounts`；迁移版本按 provider 末项得出后写进本批发布清单 | 迁移版本不得钉死历史编号，也不得跳过清单核对 |
| IP-03 | `references/acceptance/芳白城际广白区间-v3/04-验收用例与取证/README.md:26-35`（执行顺序 8 条）、`:54-67`（8 个状态词）、`:79`（证据三级与填写责任）；`manifest.json:34`（04 分区 `reviewOnly`） | 工具包 README 引用既有执行顺序与证据分级，并写明本批与案例包的边界 | 状态词与证据分级只在案例包定义一次，工具包引用不改写 |
| IP-04 | `.scratch/simplify-risk-workflow/walkthrough-04/app.js:609-732`（`STEPS`）、`app.js:16`（`SEGMENTS`）、`data.js:11-15`（人物与角色）、`prototype-shots/walk-04-01.png` 至 `walk-04-11.png` | 任务卡沿用三段划分、11 步顺序与角色分工，只改写每步内容并登记偏离 | 走查件本体不改；步序与段名不重新编号 |
| IP-05 | `.scratch/simplify-risk-workflow/issues/05-acceptance.md`（九个写入动作、四个审批点、B3／B5／B6／B7）、`issues/14-b5-b6-response-approval.md`（四审批点与提交冻结）、`issues/17-action-list-simplification.md` 与 `issues/16-recheck-closed-decisions.md`（26 个动作） | 必需项清单只在映射表定义一次，任务卡、记录模板、判定表与自检脚本引用它 | 必需项不得在任务卡与判定表各写一份 |
| IP-06 | `references/acceptance/芳白城际广白区间-v3/04-验收用例与取证/全链业务用例.md:7-13`（七个观测时刻与判据）、`取证矩阵.csv`（15 列 26 行）、`负例与边界用例.md`（N01–N13）、`02-工程资料与监测/GB-LINE/时段数据.csv`（S01–S07）；`01` 计划新增的 `02-工程资料与监测/评估单元/` 与 `扩充说明.md`（来源 change `01`） | 映射表把 11 步挂到观测时刻与取证矩阵条目，无对应物如实登记 | 观测时刻与取证矩阵编号不改写；`01` 的标识对应只在 `扩充说明.md` 定义一次 |
| IP-07 | `artifacts/acceptance-2026-12-10/results.json`（`conclusion`、`verifiedParts`、`notReachedParts`、`evidence`）；`references/acceptance/synthetic-v1/reports/evidence-record-template.md`（状态四词与禁入项）；`references/acceptance/cw-v2-ui-20261104/验收记录.md`（每步记录字段） | 判定表结构与记录模板沿用两件先例的字段，并收敛结论词为四词 | 结论词表只在本 change 定义一次，不沿用 `acceptance-2026-12-10` 的混合词表 |
| IP-08 | `references/acceptance/芳白城际广白区间-v3/04-验收用例与取证/验收执行手册.md:3`（复制取证矩阵与绑定表作本批记录）、`场景与来源绑定表.csv`、`取证矩阵.csv`；`artifacts/acceptance-2026-12-10/host.json` | 批次脚本按手册复制两份 CSV，并写宿主信息 | 案例包原件只读，副本不反向写回案例包 |
| IP-09 | `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md`（IP-05 产出）、`判定表结构.json`（IP-07 产出） | 自检脚本读取同一份必需项清单与判定表结构做覆盖与词表校验 | 必需项与结论词不在脚本内再写一份常量 |
| IP-10 | `03` 归并后的正式读面与 `06` 的十七页地址（来源 change `03`、`06`）；`apps/api/src/http.ts:331`（`HTTP_COOKIE_NAME_V1`）、`apps/api/src/app.ts:264-272`（Cookie 属性） | 取证脚本用当前会话读取八段追溯与冻结版本引用并落盘 | 不新增读面、不重算链边、不跨权限拼接 |
| IP-11 | IP-01、IP-04、IP-07 的产出 | 按 D-10 由用户或授权助手分角色办理 | 如实登记角色和操作者 |
| IP-12 | IP-09、IP-10 的产出 | 用户本人依据判定表、证据与冻结版本引用签核 | 同一人可执行并签核 |
| IP-13 | IP-11 的求助登记 | 汇总为引导缺口清单 | 求助不改结论、不扣分 |
| IP-14 | `docs/delivery/acceptance.md`（四类交付物、证据分层、尚未取证范围） | 登记本批功能验收结论与仍未取证项 | 不把本批写成现场交付，不改 F-01–F-05 的未取证状态 |

## 3. 代码变更映射

| IP-ID | Task | Requirement/Scenario | 文件与符号 | 精确变化 | 不得改变 |
| --- | --- | --- | --- | --- | --- |
| IP-01 | 1.1 | 原批从官方初始化的独立空库起步，副本可续验／空白环境经官方初始化后可登录、从原批备份恢复后继续取证 | 新增 `scripts/acceptance/guangbai/environment.mjs` | 起独立 PostgreSQL 容器；写本批部署配置与发布清单；调用 `initializeDeploymentV1` 只传一个 `initialAdministrator`；按 `loadDeploymentFoundationInputV1` 起官方 `start.mjs` 的 api 与 worker 角色；前置 `startLoopbackTlsTermination`；页面接入用兜底回落；按 D-20 允许同库重载策略目录，独立环境核对目录引用和拒绝越界路径 | 不自行建角色、不自行跑迁移、不重装进程内 API、不播种任何业务事实 |
| IP-02 | 1.2 | 原批从官方初始化的独立空库起步，副本可续验／预置事实或初始化缺失时环境不成立 | `scripts/acceptance/guangbai/environment.mjs` | 初始化后、启动前断言 `business` 下工程、成员、资料、知识、运行、任务与结果均为空，且 `business.local_accounts` 只有初始系统管理员；写 `environment.json`（origin、构建标识、迁移版本、镜像、初始化回执、断言结果）；`--selfcheck` 时登录初始管理员并完成强制改密后退出 | 不写任何口令与 Cookie；断言失败不得继续执行 |
| IP-03 | 2.1 | 验收记录、证据与判定必须可核验并由用户确认／记录不含凭据与敏感正文 | 新增 `references/acceptance/guangbai-acceptance-kit/README.md`、`证据目录约定.md` | 写工具包用途、批次目录结构、执行顺序、证据三级与命名约定、禁入项 | 不改案例包；不复制案例包的状态词定义 |
| IP-04 | 2.2 | 验收任务脚本必须以走查件三段 11 步为骨架并覆盖必需项／必需项全部落在 11 步内 | 新增 `references/acceptance/guangbai-acceptance-kit/任务卡.md` | 按 design 的 11 步改写表写每步的业务目标、角色与可观察判据；写明原型偏离①～⑤ | 不写操作路径与页面地址；不改走查件；不改步序与段划分 |
| IP-05 | 2.3 | 广白案例包端到端验收必须覆盖全部必需项／原批与隔离副本按必需项合并、修复后定向复验、必需项齐备时给出整体结论、任一必需项缺失即整体不通过、读类动作与预警确认不计入必需项 | 新增 `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md` | 逐项列出九个写入动作、四个审批点、四项后端能力到步骤的映射与判据；写明读类动作与预警确认不计入必需项 | 必需项只在此处定义一次 |
| IP-06 | 2.4 | 验收任务脚本必须以走查件三段 11 步为骨架并覆盖必需项／步骤与观测时刻及取证矩阵可映射 | 新增 `references/acceptance/guangbai-acceptance-kit/步骤与观测时刻映射.md` | 11 步到七个观测时刻、取证矩阵条目与负例的映射；无对应物项如实登记 | 不改观测时刻与取证矩阵编号；不补造对象 |
| IP-07 | 2.5 | 验收记录、证据与判定必须可核验并由用户确认／逐项结论附证据且失败项留在分母、用户分角色执行并核验 | 新增 `references/acceptance/guangbai-acceptance-kit/记录模板.md`、`判定表结构.json` | 记录正文模板与 `results.json` 字段结构；结论词四词；分母保留规则；本人签核字段 | 不引入第二套结论词；不把未执行项记为通过 |
| IP-08 | 3.1 | 验收记录、证据与判定必须可核验并由用户确认／逐项结论附证据且失败项留在分母 | 新增 `scripts/acceptance/guangbai/create-batch.mjs` | 按 `--date` 创建 `artifacts/acceptance-<日期>/` 骨架；从案例包复制 `取证矩阵.csv` 与 `场景与来源绑定表.csv`；从工具包复制任务卡与记录模板；按实际浏览器（`RISKFLOW_BROWSER_EXECUTABLE`，默认 Playwright Chromium）写 `host.json` | 不改案例包原件；不预填结论 |
| IP-09 | 3.2 | 广白案例包端到端验收必须覆盖全部必需项／任一必需项缺失即整体不通过；验收记录、证据与判定必须可核验并由用户确认／逐项结论附证据且失败项留在分母 | 新增 `scripts/acceptance/guangbai/check-record.mjs` | 读取必需项映射与判定表结构；校验必需项全覆盖、结论词、分母保留、证据引用存在、执行人代号与本人签核信息完整、禁入项扫描；输出整体判定建议 | 不改写记录；不把缺失项补成通过 |
| IP-10 | 3.3 | 业务结论必须按八段追溯与冻结版本可重放／八段链逐边可核对、冻结版本可重放同一结论、缺边或版本漂移时判定不通过 | 新增 `scripts/acceptance/guangbai/collect-trace.mjs` | 用当前会话读取指定风险记录的八段追溯与冻结版本引用（适用规则集、风险矩阵、权重、适用性元数据快照），落盘到 `evidence/` | 不新增读面；不重算链边；不跨权限拼接；不保存思维链与敏感正文 |
| IP-11 | 4.1 | 广白案例包端到端验收必须覆盖全部必需项／必需项齐备时给出整体结论；求助必须登记并汇总为引导缺口清单／求助记入记录且不影响结论 | 批次目录 `README.md`、`取证矩阵.csv` 副本、`evidence/` | 按 D-10、D-18、D-19 合并原批和副本证据，逐次登记求助及代办 | 不得用走查件演示捷径代替操作员提交 |
| IP-12 | 4.2 | 业务结论必须按八段追溯与冻结版本可重放／冻结版本可重放同一结论、缺边或版本漂移时判定不通过；验收记录、证据与判定必须可核验并由用户确认／用户分角色执行并核验 | 批次目录 `results.json`、`取证矩阵.csv` 副本 | 重放 P/C 与风险等级，用户核对证据并亲自签核 | 同一人可执行并签核；不得改写执行人记录 |
| IP-13 | 4.3 | 求助必须登记并汇总为引导缺口清单／引导缺口清单随结论交付 | 批次目录 `引导缺口清单.md` | 汇总全部求助为引导缺口清单并随结论交付 | 求助不改结论、不扣分；清单不代替产品修复 |
| IP-14 | 5.1 | 广白案例包端到端验收必须覆盖全部必需项／任一必需项缺失即整体不通过 | `docs/delivery/acceptance.md` | 登记本批功能验收结论、批次目录与仍未取证项 | 不写成现场交付；不改 F-01–F-05 状态 |

## 4. 调用与副作用顺序

开发时只取当前可用业务段，使用 01 的清单和 IP-05～06 的映射，结果记在对应实施 change，不能当作本批业务终态。IP-05/11 对应“开发走查不计入正式批次”“排队任务保留身份并可取消”两个场景，按 design 的开发核对表和步 6 取证。未接通段记录缺口，不另做假数据。

命令中的 `CHECK` 是由 `CHECK=$(mktemp -d)` 取得的临时自检目录，使用独立空库。正式执行当日设 `DAY=$(date +%F)`、`BATCH="artifacts/acceptance-$DAY"`。只有建批次时才创建该目录，中断续办显式沿用原路径。`PROJECT`、`RECORD`、`VERSION` 从本批真实结果取得，多个评估按链边另传 `--assessment 标识@版本`。会话、证书与同库重载见工具包 README。退出会清理临时库。重启前备份，按 D-18、D-19 核对恢复来源和版本；不能恢复的环节记为阻塞。按下列顺序正式执行。


1. **前置校验**：`01`–`06` 已归档；`01` 的 `tasks.md` 全勾选；`pnpm build` 产出生产 Web 构建与 `packages/*/dist`；`uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` 通过。
2. **建批次**：`create-batch.mjs --date "$DAY"` 创建 `artifacts/acceptance-<日期>/` 并复制取证矩阵、场景绑定表、任务卡与记录模板，按实际浏览器（`RISKFLOW_BROWSER_EXECUTABLE`，默认 Playwright Chromium）写 `host.json`。
3. **起环境**：`environment.mjs --batch "$BATCH"` 起容器 → 官方初始化（只建初始系统管理员）→ 空白断言 → 起 api 与 worker → TLS 终止 → 写 `environment.json`。断言失败即终止，不进入执行。
4. **分角色执行**：用户或授权助手按任务卡切换账号；初始系统管理员先改密，经界面开通工程与账号，分别登录操作员和项目管理员账号改密，按 11 步顺序交替执行；每步留存操作时刻、角色、输入版本、脱敏回执或安全引用、运行终态、审计行与证据位置；求助逐次登记。
5. **取证**：执行结束后 `collect-trace.mjs` 读取八段追溯与冻结版本引用并落盘。
6. **核验**：`check-record.mjs` 给出覆盖与词表校验；按编号合并证据并核对冻结版本的 P/C 与等级重放，用户本人签核。
7. **判定**：任一必需项缺失、失败或阻塞即整体不通过；失败、阻塞与未执行保留在分母。
8. **失败与重试**：环境不可用时相关步骤记为阻塞，不改用替身；中断后可在原批或其副本续办，只复验变更影响项；`check-record.mjs` 只读不改写记录。

## 5. Schema、状态与持久化落实

- 不涉及业务 Schema、数据库迁移、权限模型与事务；本 change 不改生产代码，不新增后端命令与读面。
- 本 change 的持久化契约是批次目录与判定表结构：`artifacts/acceptance-<日期>/` 的固定文件集合（`design.md` 跨阶段公共契约）与 `判定表结构.json` 的字段集合。
- 判定表结论词固定为 PASS、FAIL、BLOCKED、未执行；取证矩阵副本的「初始状态」列沿用案例包八个状态词，两套词不互相改写。
- 记录与证据不含凭据、Cookie、原始模型响应与含敏感正文的完整响应，只保留安全引用；证据按普通、受限、现场三级受控保存。

## 6. 验收证据矩阵

批次目录名在执行时定为 `artifacts/acceptance-<执行日期>`，由 IP-08 创建。变量按 §4 设置。

| Requirement/Scenario | IP-ID | 测试文件或工件 | Fixture／前置条件 | 关键断言 | 可运行命令 |
| --- | --- | --- | --- | --- | --- |
| 原批从官方初始化的独立空库起步，副本可续验／空白环境经官方初始化后可登录、从原批备份恢复后继续取证 | IP-01、IP-02 | `scripts/acceptance/guangbai/environment.mjs`、`$CHECK/environment.json` | 独立 PostgreSQL 容器、已构建工作区、秘密文件 | 初始化回执显示只建一个初始管理员；初始管理员可登录并强制改密；`environment.json` 不含口令 | `node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck` |
| 原批从官方初始化的独立空库起步，副本可续验／预置事实或初始化缺失时环境不成立 | IP-02 | 同上 | 同上 | 空白断言通过；断言失败时脚本非零退出且不写成功回执 | `node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck` |
| 广白案例包端到端验收必须覆盖全部必需项／原批与隔离副本按必需项合并、修复后定向复验、必需项齐备时给出整体结论、任一必需项缺失即整体不通过 | IP-05、IP-09、IP-11、IP-12 | `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md`、`$BATCH/results.json` | 原批与其副本按角色留存证据 | 必需项全覆盖；任一缺失、失败或阻塞时整体结论为不通过 | `node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"` |
| 广白案例包端到端验收必须覆盖全部必需项／读类动作与预警确认不计入必需项 | IP-05、IP-09 | 同上 | 原批与其副本按角色留存证据 | 读类动作与预警确认的缺失不触发整体不通过；读审计与追溯、读资料正文与原件不可用时对应抽查项记为阻塞 | `node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"` |
| 验收任务脚本必须以走查件三段 11 步为骨架并覆盖必需项／必需项全部落在 11 步内 | IP-04、IP-05 | `references/acceptance/guangbai-acceptance-kit/任务卡.md`、`必需项与步骤映射.md` | `01` 已归档 | 每个必需项都能指到具体步骤与判据；步序、段划分与角色分工与走查件一致 | `openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive` |
| 验收任务脚本必须以走查件三段 11 步为骨架并覆盖必需项／步骤与观测时刻及取证矩阵可映射 | IP-06 | `references/acceptance/guangbai-acceptance-kit/步骤与观测时刻映射.md` | `01` 已归档并提供 `扩充说明.md` | 映射覆盖 11 步、七个观测时刻与取证矩阵已登记条目；无对应物项如实登记 | `openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive` |
| 验收记录、证据与判定必须可核验并由用户确认／逐项结论附证据且失败项留在分母、用户分角色执行并核验、记录不含凭据与敏感正文 | IP-03、IP-07、IP-08、IP-09、IP-12 | `references/acceptance/guangbai-acceptance-kit/记录模板.md`、`判定表结构.json`、`证据目录约定.md`、`$BATCH/results.json` | 批次目录已创建 | 结论词四词；失败、阻塞、未执行仍在分母；执行人代号与本人签核信息完整；记录与证据无凭据、Cookie 与敏感正文 | `node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"` |
| 业务结论必须按八段追溯与冻结版本可重放／八段链逐边可核对、冻结版本可重放同一结论、缺边或版本漂移时判定不通过 | IP-10、IP-12 | `scripts/acceptance/guangbai/collect-trace.mjs`、`$BATCH/evidence/` | 已成立的风险记录与评估记录 | 八段每段可解析到精确对象与版本引用；重放得到同一 P/C 与风险等级；缺边或漂移判不通过 | `node scripts/acceptance/guangbai/collect-trace.mjs --batch "$BATCH" --project "$PROJECT" --record "$RECORD" --version "$VERSION"` |
| 求助必须登记并汇总为引导缺口清单／求助记入记录且不影响结论、引导缺口清单随结论交付 | IP-11、IP-13 | `$BATCH/引导缺口清单.md` | 原批与其副本按角色留存证据 | 每次求助有步骤与内容；结论不因求助改变；清单随结论交付 | `node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"` |
| 简化操作流前端验收必须逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态、依赖后端的环节标注未覆盖、宿主不可用时检查保持未完成 | IP-07、IP-09、IP-11 | `$BATCH/README.md`、`results.json` | 原批与其副本按角色留存证据 | 六情形逐项有结论与证据；未执行或阻塞环节连同原因与承接位置登记；宿主不可用项保持未完成 | `node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"` |
| 案例包未被本 change 改动 | IP-08 | `references/acceptance/芳白城际广白区间-v3/` | 已构建工作区、`pdfinfo`、Pillow、Node | 清单、容器、候选隔离、离线复算与生产契约校验通过 | `uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` |
| 交付文档登记 | IP-14 | `docs/delivery/acceptance.md` | 本批结论已签核 | 本批结论与仍未取证项如实登记，未写成现场交付 | `openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive` |

## 7. 文件清单与升级条件

**新增**：`scripts/acceptance/guangbai/environment.mjs`、`scripts/acceptance/guangbai/create-batch.mjs`、`scripts/acceptance/guangbai/check-record.mjs`、`scripts/acceptance/guangbai/collect-trace.mjs`；`references/acceptance/guangbai-acceptance-kit/README.md`、`任务卡.md`、`必需项与步骤映射.md`、`步骤与观测时刻映射.md`、`记录模板.md`、`判定表结构.json`、`证据目录约定.md`；执行时的 `artifacts/acceptance-<日期>/`。

**修改**：`docs/delivery/acceptance.md`。

**删除**：无。

**受保护文件**：`references/acceptance/芳白城际广白区间-v3/**`（只读）、`openspec/specs/**`（只由归档同步）、`.scratch/simplify-risk-workflow/**`（会话前既有未提交改动，不触碰）、`openspec/changes/01`–`06`（只读，不回改）。

**升级条件**：

- 正式批次开跑前 `01`–`06` 未全部归档，或 `01` 的 `tasks.md` 未全勾选、`检查交付.py` 未通过。
- 官方 `start.mjs` 角色入口在验收宿主上不可用，或其所需部署配置、秘密、模型与检索服务无法就绪；不得改用进程内夹具或替身服务继续。
- `03` 归并后的读面无法按风险记录取得八段追溯或冻结版本引用，需要新增读面。
- `02`–`05` 提供的动作命令形态与本 change 的必需项映射不一致，或某必需项在系统中不存在对应动作。
- 实施中出现计划外的公共契约、权限、事务、持久化、迁移、依赖或范围变更。
- 规格与实现出现计划外漂移，或验证命令在当前基线下不可运行。

