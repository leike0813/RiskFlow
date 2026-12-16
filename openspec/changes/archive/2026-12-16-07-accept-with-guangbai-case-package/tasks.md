# 执行任务

```mermaid
flowchart TD
  G1["1 验收环境<br/>IP-01、IP-02"] --> G3["3 批次与记录脚本<br/>IP-08、IP-09、IP-10"]
  G2["2 验收工具包<br/>IP-03～IP-07"] --> G3
  G2 --> G4["4 分角色执行与本人签核<br/>IP-11、IP-12、IP-13"]
  G1 --> G4
  G3 --> G4
  G4 --> G5["5 整合与交付<br/>IP-14"]
```

先做 2.3 → 2.4 → 2.2，沿用案例包清单，步骤 1～4、5～7、8～11 分别给对应页面和业务动作做开发走查。只记录已经执行的部分，开发证据不进入正式判定。1.1～1.2 可独立准备，3.1～3.3 的脚本开发与实际取证分开。命令变量及正式执行顺序见 implementation-plan §4。

## 1. 验收环境

- [x] 1.1 新增 `scripts/acceptance/guangbai/environment.mjs`：起独立 PostgreSQL 容器，写本批部署配置与发布清单，调用官方 `initializeDeploymentV1` 只建初始系统管理员，按 `loadDeploymentFoundationInputV1` 起官方 `start.mjs` 的 api 与 worker 角色，前置 `startLoopbackTlsTermination`，页面接入用兜底回落（IP-01）。验证：`node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck`。
- [x] 1.2 在同一脚本内实现空白断言与 `environment.json`：断言 `business` 下工程、成员、资料、知识、运行、任务与结果均为空，且 `business.local_accounts` 只有初始系统管理员；`--selfcheck` 时登录初始管理员并完成强制改密后退出；断言失败即非零退出且不写成功回执（IP-02）。验证：`node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck`。

## 2. 验收工具包

- [x] 2.1 新增 `references/acceptance/guangbai-acceptance-kit/README.md` 与 `证据目录约定.md`：工具包用途、批次目录结构、执行顺序、证据三级与命名约定、禁入项（IP-03）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [x] 2.2 新增 `references/acceptance/guangbai-acceptance-kit/任务卡.md`：按 design 的 11 步改写表写每步业务目标、角色与可观察判据，写明原型偏离①～⑤，不写操作路径与页面地址（IP-04）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [x] 2.3 新增 `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md`：九个写入动作、四个审批点、四项后端能力到步骤的唯一映射与判据，注明 GB-EU-02 有资料但缺专项方案，核对操作员上传与项目管理员维护的分工，写明读类动作与预警确认不计入必需项（IP-05）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [x] 2.4 新增 `references/acceptance/guangbai-acceptance-kit/步骤与观测时刻映射.md`：11 步到七个观测时刻、取证矩阵条目与负例的映射（按 D-18 逐段核对），无对应物如实登记（IP-06）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [x] 2.5 新增 `references/acceptance/guangbai-acceptance-kit/记录模板.md` 与 `判定表结构.json`：记录正文模板、`results.json` 字段结构、结论四词、分母保留与本人签核字段（IP-07）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。

## 3. 批次与记录脚本

- [x] 3.1 新增 `scripts/acceptance/guangbai/create-batch.mjs`：按 `--date` 创建 `artifacts/acceptance-<日期>/` 骨架，从案例包复制 `取证矩阵.csv` 与 `场景与来源绑定表.csv`，从工具包复制任务卡与记录模板，按实际浏览器（`RISKFLOW_BROWSER_EXECUTABLE`，默认 Playwright Chromium）写 `host.json`（IP-08）。验证：`node scripts/acceptance/guangbai/create-batch.mjs --date "$DAY"`。
- [x] 3.2 新增 `scripts/acceptance/guangbai/check-record.mjs`：读取必需项映射与判定表结构，校验必需项全覆盖、结论词、分母保留、证据引用存在、执行人代号与本人签核信息完整、禁入项扫描，并给出整体判定建议（IP-09）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"`。
- [x] 3.3 新增 `scripts/acceptance/guangbai/collect-trace.mjs`：用当前会话读取指定风险记录的八段追溯与冻结版本引用并落盘到 `evidence/`（IP-10）。验证：`node scripts/acceptance/guangbai/collect-trace.mjs --batch "$BATCH" --project "$PROJECT" --record "$RECORD" --version "$VERSION"`。

## 4. 分角色执行与本人签核

- [x] 4.1 用户或获授权助手按互斥账号执行。按 D-18、D-19 合并原批和副本证据，保留原判与失败，只补验受影响项。逐次登记求助。每步留存操作时刻、角色、输入版本、脱敏回执或安全引用、运行终态、审计行与证据位置（IP-11）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"`。
- [x] 4.2 按冻结版本、代码、schema 与输入快照重放 P/C 和等级。**最终签核需用户本人执行**，核对判定与重放结果后签核（IP-12）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"`。
- [x] 4.3 汇总全部求助为 `引导缺口清单.md` 并随结论交付；求助不改结论、不扣分（IP-13）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"`。

## 5. 整合与交付

- [x] 5.1 更新 `docs/delivery/acceptance.md`，登记本批功能验收结论、批次目录与仍未取证项，不写成现场交付；并按影响核对整体行为：必需项全覆盖、判定与分母、证据分级、案例包未被改动（IP-14）。验证：`uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo . && openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [x] 5.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 共享文件与串行点

- `scripts/acceptance/guangbai/environment.mjs` 由任务 1.1 与 1.2 串行修改，1.1 先落地初始化与启动，1.2 再补断言与回执。
- 工具包七份文件由任务组 2 独占；`必需项与步骤映射.md` 是任务 2.2、2.5 与 3.2 的共同输入，2.3 必须先于 2.2、2.5 与 3.2 定稿。3.1 复制任务卡和记录模板，依赖 2.2 和 2.5，正式建批次前执行 §4 的前置校验。
- 批次目录由任务 3.1 创建，任务组 4 只写入其中的记录、证据与清单，不改工具包与脚本。
- 任务组 4 等 01～06 全部归档、当前生产构建和案例包检查通过后在全新批次开始。按 D-10 登记本人确认与助手代办，未完成不得进入 5.2。
- `docs/delivery/acceptance.md` 由任务 5.1 独占，任务组 4 不改写交付文档。

## 执行与核验记录

- 2026-12-16 [IP-11 证据索引](../../../../artifacts/acceptance-2026-12-14/evidence/副本合并.md)按唯一编号记录原判 6/17、重启前 14/17 及补验 A1、W7、W3 后的 17/17。4.1 业务取证完成。4.3 [引导缺口清单](../../../../artifacts/acceptance-2026-12-14/引导缺口清单.md)已随批次提供。4.2 已取得装配连接风险的八段引用，用户本人已运行重放命令并返回输出，与冻结记录一致。[本人签核通过](delivery.md)。签核前的三项提示均由核验人和时间留空引起。签核后检查器报告 17/17，无问题。 5.1、5.2 已登记交付边界并完成验证，见 [交付记录](delivery.md)。

- 2026-12-16 重启后复核 IP-10。真实风险标识长 313 字符，直接拼接文件名触发 ENAMETOOLONG。改用随机 UUID 命名，正文保留完整引用。通过原账号 HTTPS 导出装配风险，另用生产引擎完成[冻结数据重算](../../../../artifacts/acceptance-2026-12-14/evidence/装配风险重放.json)。[最终取证](../../../../artifacts/acceptance-2026-12-14/evidence/trace-af234ccb-fdb3-41f3-b05e-d1fb171c7996.json)已含执行、反馈、偏差和校准建议。

- 2026-12-14 20:49（北京时间）补验 IP-01、IP-03。重载时原先漏传 `policyCatalog`，一旦启用治理绑定就会读取示例路径。独立临时环境 `/tmp/gb07-policy-check-rB7r9R` 用既有演练策略中的三项配置测试，数据根外文件被拒，同一实例改用根内文件后 API 和 Worker 正常重载，治理准备绑定 1 项，模型与完整工程绑定各 0 项。临时环境已退出。正式批次的常驻进程仍运行修复前的脚本，不能靠 SIGHUP 更新脚本本身。切勿退出该进程，按原库原地址续办。此测试未发布知识，不计入真人验收。

- 启动时记录。01～06 已归档，06 提交为 `26d39f24`。工具与开发自检已完成。4.1 已启动，沿用 `artifacts/acceptance-2026-12-14/`。按 D-10 分角色代办并留证，最终由用户本人签核。初始改密、开通工程后按[工具包 README](../../../../references/acceptance/guangbai-acceptance-kit/README.md)接入实际业务配置与模型服务。不要将自检库或开发走查结果并入正式批次。
- 2026-12-14 开发证据。在 `26d39f24` 复跑官方空库自检，PostgreSQL 迁移至 000079，152 张业务表为空，Chromium 153.0.8010.12 登录、强制改密和关闭会话通过，临时回执 `/tmp/empty07.RcOXb5/environment.json`。10 个工作区链接已恢复，默认解析下重建生产包，434 项回归通过，空库自检见 `/tmp/gb07-preflight.DGa9gKt8/environment.json`。正式环境使用桌面 Google Chrome 156.0.8078.79，独立空库断言通过。正式模式临时自检验证同库重载空绑定和退出清理，见 `/tmp/flow-reload07b.log`。尚未验证实际模型、工程配置及真人任务。
- `node scripts/acceptance/guangbai/check-record.mjs --selfcheck` 通过 24 例，临时骨架保留 17 项且 0 PASS。合成样本，待甲方复核。在 06 开发宿主用现有 Cookie 和 TLS 读取，多个评估不指定时拒绝，指定未登记版本返回 404，精确已登记分支导出成功。首轮取到 P/C、等级与 4 条预警，未发生的反馈标明缺席。随后在同一开发场景提交建议、采纳、登记执行与反馈，按精确评估版本导出八段追溯，读到反馈、偏差及校准建议引用（临时记录 `/tmp/gb07diag-YTEXC7/evidence/*3492.json`）。仅验证导出，未作正式重放或签核。
- 相关文件：`openspec/changes/07-accept-with-guangbai-case-package/`（proposal、investigation、specs、design、implementation-plan、tasks）。
- 相关命令：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`、`node scripts/acceptance/guangbai/environment.mjs --batch "$CHECK" --selfcheck`、`node scripts/acceptance/guangbai/check-record.mjs --batch "$BATCH"`。
- 执行后的结果与交接背景写入本 change 的 `delivery.md`。
