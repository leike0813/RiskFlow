# 广白功能验收 · 2026 年 12 月 16 日

**业务实测 17/17，本人重放一致，签核通过（PASS）。** 按 [D-10、D-14、D-18、D-19](design.md) 合并原批和副本的真实业务回执。合成样本，待甲方复核。

## 本人核对

1. 查看[逐项结果](../../../../artifacts/acceptance-2026-12-14/results.json)和[证据索引](../../../../artifacts/acceptance-2026-12-14/evidence/副本合并.md)。本次抽取下穿段盾体扩径的装配连接风险 83eb4d6d，核对[八段追溯](../../../../artifacts/acceptance-2026-12-14/evidence/trace-af234ccb-fdb3-41f3-b05e-d1fb171c7996.json)与[同窗反馈](../../../../artifacts/acceptance-2026-12-14/evidence/W7-同窗反馈.json)。
2. 2026 年 12 月 16 日，用户本人在本机运行以下只读命令并返回输出。它读取该副本保留的快照和配置，调用本仓库生产引擎，逐项比对贡献、矩阵和原评估记录。无需登录或调用模型。

```sh
node ~/.local/state/riskflow/acceptance/gb07run-XkFrViOx/replay-review.mjs
```

3. 对照[冻结版本与重放结果](../../../../artifacts/acceptance-2026-12-14/evidence/装配风险重放.json)。舱压 172 kPa 得 1 分，地层项缺取值，按原规则排除。沉降 5.4 mm 得 8 分。本人重放输出为 P=1、C=8，矩阵档位 p-band-2、c-band-2，等级 level-2（二级），与评估 3744dfe7 一致。
4. 用户本人明确回复“签核通过”。签核代号为“用户本人”，按收到答复后首次读取的本机时间登记为 2026-12-16 14:20:55 +08:00。核验范围为本批 17 项业务功能，抽查记录见[取证矩阵](../../../../artifacts/acceptance-2026-12-14/取证矩阵.csv)。

## 证据与边界

- IP-01～10 的环境、工具和脚本完成情况见 [tasks](tasks.md)。原批为 PostgreSQL 000079、Chrome 156、生产构建与真实会话，副本迁至 000080。合成样本，待甲方复核。
- IP-05、09、11「广白案例包端到端验收必须覆盖全部必需项」按「原批与隔离副本按必需项合并」核对。[判定表](../../../../artifacts/acceptance-2026-12-14/results.json)保留 17 个唯一编号。[逐项索引](../../../../artifacts/acceptance-2026-12-14/evidence/副本合并.md)列出版本、操作者与原始失败。独立测试和开发走查不计分。
- IP-10、12 已逐段核对同一事件，助手重算及用户本人重放均与冻结结果一致。IP-13 [引导缺口](../../../../artifacts/acceptance-2026-12-14/引导缺口清单.md)随批提供。[六项网页抽查](../../../../artifacts/acceptance-2026-12-14/README.md#界面抽查)保留 1 项 PASS、1 项 FAIL、4 项 BLOCKED。IP-14 已在[交付与验收](../../../../docs/delivery/acceptance.md)登记，未作现场交付或旧形态退役决定。

## 重启后

原批备份位置见本机 `~/.local/state/riskflow/acceptance/gb07-reboot-20261216-SMuM45fv/恢复说明.md`。数据库试恢复核到 15 份快照、12141 条审计、1169 条工件登记。已恢复 000080 副本的数据库、四个向量集合、正式 API、Worker 和生产 Web，Chrome 复核两个账号会话。工作区当前判定优先于备份时的批次副本。

1. [W3](../../../../artifacts/acceptance-2026-12-14/evidence/W3-主线终态.json) 按原 v1 继续刀盘扩径，识别与父流程完成，入库两条。副本通用依据的空间和账号已恢复。
2. W7 在原采纳版本核对操作员变更和管理员关闭。另在装配风险同一预测时窗内核对漏测、补录和反馈，末点偏差 2.4 mm。原 S04 缺口保留。
3. A1 已取得[同账号对照](../../../../artifacts/acceptance-2026-12-14/evidence/A1-待归类对照.json)。待归类记录未生成评估快照，已归类记录生成快照。

## 实际验证与审查

按 [design](design.md) 的流程图核对原批、分角色操作、合并判定和签核。按 [施工图](implementation-plan.md) 的 IP-ID 复核 7 条要求、24 个场景。业务实测与脚本自检分别记录。

| 要求及场景 | 操作与证据 | 结果 |
| --- | --- | --- |
| 空白环境登录与恢复，IP-01～02 | 官方初始化、Chrome 156、[空白断言](../../../../artifacts/acceptance-2026-12-14/environment.json)与副本恢复 | PASS，原批 152 张业务表为空，仅初始管理员 |
| 11 步覆盖与映射，IP-03～08 | [工具包](../../../../references/acceptance/guangbai-acceptance-kit/README.md)、本批任务卡、七个观测时刻和矩阵副本 | PASS，9 个写入动作、4 个审批点、4 项后端能力 |
| 判定、失败保留与合并，IP-09、11 | `node scripts/acceptance/guangbai/check-record.mjs --selfcheck` 及 `--batch artifacts/acceptance-2026-12-14` | PASS，自检 24 例，签核后 17/17，问题数为零。原判 6/17 保留 |
| 八段链、重放与签核，IP-10、12 | 用管理员会话按风险和评估精确版本导出，用户本人运行上方命令 | PASS，八段引用见追溯文件，P/C 与等级一致 |
| 求助汇总和网页未覆盖项，IP-13 | 对照原批浏览器回执、引导缺口和六项网页抽查 | 已登记，网页分项结论见上文 |
| 交付与案例包，IP-14 | `uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .`，归档前对本变更和主规格运行 `openspec validate` 严格校验 | PASS，72 个工况、8 个时间版本、7 个评分边界、36 个矩阵点。案例包无修改 |

核对脚本与实测回执时发现，完整风险标识用作文件名会超长。导出文件改用 UUID，正文保留完整风险版本，再次导出成功。原始截图未逐张完成人工脱敏审查，保留在验收主机，提交[索引](../../../../artifacts/acceptance-2026-12-14/evidence/截图索引.md)和结构化证据。复用原生产入口，未修改产品契约或新增依赖。未复跑不受影响的历史业务项。
