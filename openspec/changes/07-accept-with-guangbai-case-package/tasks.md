# 执行任务

```mermaid
flowchart TD
  G1["1 验收环境<br/>IP-01、IP-02"] --> G3["3 批次与记录脚本<br/>IP-08、IP-09、IP-10"]
  G2["2 验收工具包<br/>IP-03～IP-07"] --> G3
  G2 --> G4["4 真人执行与核验（需用户执行）<br/>IP-11、IP-12、IP-13"]
  G1 --> G4
  G3 --> G4
  G4 --> G5["5 整合与交付<br/>IP-14"]
```

## 1. 验收环境

- [ ] 1.1 新增 `scripts/acceptance/guangbai/environment.mjs`：起独立 PostgreSQL 容器，写本批部署配置与发布清单，调用官方 `initializeDeploymentV1` 只建初始系统管理员，按 `loadDeploymentFoundationInputV1` 起官方 `start.mjs` 的 api 与 worker 角色，前置 `startLoopbackTlsTermination`，页面接入用兜底回落（IP-01）。验证：`node scripts/acceptance/guangbai/environment.mjs --batch artifacts/acceptance-2026-12-11 --selfcheck`。
- [ ] 1.2 在同一脚本内实现空白断言与 `environment.json`：断言 `business` 下除迁移台账外的业务表行数为零且 `business.local_accounts` 只有初始系统管理员；`--selfcheck` 时登录初始管理员并完成强制改密后退出；断言失败即非零退出且不写成功回执（IP-02）。验证：`node scripts/acceptance/guangbai/environment.mjs --batch artifacts/acceptance-2026-12-11 --selfcheck`。

## 2. 验收工具包

- [ ] 2.1 新增 `references/acceptance/guangbai-acceptance-kit/README.md` 与 `证据目录约定.md`：工具包用途、批次目录结构、执行顺序、证据三级与命名约定、禁入项（IP-03）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [ ] 2.2 新增 `references/acceptance/guangbai-acceptance-kit/任务卡.md`：按 design 的 11 步改写表写每步业务目标、角色与可观察判据，写明原型偏离①～⑤，不写操作路径与页面地址（IP-04）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [ ] 2.3 新增 `references/acceptance/guangbai-acceptance-kit/必需项与步骤映射.md`：九个写入动作、四个审批点、四项后端能力到步骤的唯一映射与判据，写明读类动作与预警确认不计入必需项（IP-05）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [ ] 2.4 新增 `references/acceptance/guangbai-acceptance-kit/步骤与观测时刻映射.md`：11 步到七个观测时刻、取证矩阵条目与负例的映射，无对应物如实登记（IP-06）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [ ] 2.5 新增 `references/acceptance/guangbai-acceptance-kit/记录模板.md` 与 `判定表结构.json`：记录正文模板、`results.json` 字段结构、结论四词、分母保留与签核分离字段（IP-07）。验证：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。

## 3. 批次与记录脚本

- [ ] 3.1 新增 `scripts/acceptance/guangbai/create-batch.mjs`：按 `--date` 创建 `artifacts/acceptance-<日期>/` 骨架，从案例包复制 `取证矩阵.csv` 与 `场景与来源绑定表.csv`，从工具包复制任务卡与记录模板，写 `host.json`（IP-08）。验证：`node scripts/acceptance/guangbai/create-batch.mjs --date 2026-12-11`。
- [ ] 3.2 新增 `scripts/acceptance/guangbai/check-record.mjs`：读取必需项映射与判定表结构，校验必需项全覆盖、结论词、分母保留、证据引用存在、执行人与核验人不同、禁入项扫描，并给出整体判定建议（IP-09）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-2026-12-11`。
- [ ] 3.3 新增 `scripts/acceptance/guangbai/collect-trace.mjs`：用当前会话读取指定风险记录的八段追溯与冻结版本引用并落盘到 `evidence/`（IP-10）。验证：`node scripts/acceptance/guangbai/collect-trace.mjs --batch artifacts/acceptance-2026-12-11 --record <风险记录引用>`。

## 4. 真人执行与核验（需用户执行）

- [ ] 4.1 **需用户执行**：操作员与项目管理员各一位未参与设计的内部同事各跑一遍 11 步；记录人旁观、只指路到页面或区域并逐次登记求助；每步留存操作时刻、角色、输入版本、原始回执、运行终态、审计行与证据位置（IP-11）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-2026-12-11`。
- [ ] 4.2 **需用户执行**：独立核验人逐项核对证据，依据代码、schema、配置版本与输入快照重放 P/C 与风险等级并签核；核验人不得是本批执行人（IP-12）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-2026-12-11`。
- [ ] 4.3 **需用户执行**：汇总全部求助为 `引导缺口清单.md` 并随结论交付；求助不改结论、不扣分（IP-13）。验证：`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-2026-12-11`。

## 5. 整合与交付

- [ ] 5.1 更新 `docs/delivery/acceptance.md`，登记本批功能验收结论、批次目录与仍未取证项，不写成现场交付；并按影响核对整体行为：必需项全覆盖、判定与分母、证据分级、案例包未被改动（IP-14）。验证：`uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo . && openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`。
- [ ] 5.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 共享文件与串行点

- `scripts/acceptance/guangbai/environment.mjs` 由任务 1.1 与 1.2 串行修改，1.1 先落地初始化与启动，1.2 再补断言与回执。
- 工具包七份文件由任务组 2 独占；`必需项与步骤映射.md` 是任务 2.2、2.5 与 3.2 的共同输入，2.3 必须先于 2.5 与 3.2 定稿。
- 批次目录由任务 3.1 创建，任务组 4 只写入其中的记录、证据与清单，不改工具包与脚本。
- 任务组 4 的三项均为真人执行，主代理不得代操作；未完成不得进入 5.2。
- `docs/delivery/acceptance.md` 由任务 5.1 独占，任务组 4 不改写交付文档。

## 续做入口

- 当前下一步：任务 1.1（新增空库验收环境装配）。前置是 `01`–`06` 已归档、`01` 的 `tasks.md` 全勾选且 `检查交付.py` 通过。
- 相关文件：`openspec/changes/07-accept-with-guangbai-case-package/`（proposal、investigation、specs、design、implementation-plan、tasks）。
- 相关命令：`openspec validate 07-accept-with-guangbai-case-package --strict --no-interactive`、`node scripts/acceptance/guangbai/environment.mjs --batch artifacts/acceptance-<日期> --selfcheck`、`node scripts/acceptance/guangbai/check-record.mjs --batch artifacts/acceptance-<日期>`。
- 执行后的结果与交接背景写入本 change 的 `delivery.md`。

