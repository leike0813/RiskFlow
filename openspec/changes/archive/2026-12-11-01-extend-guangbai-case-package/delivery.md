# 实际交付与交接

## 当前状态与成果

已在 `references/acceptance/芳白城际广白区间-v3/` 内完成扩充，不改生产代码：

- 新增 `02-工程资料与监测/评估单元/` 分区：`空间单元清单.json`（3 个空间单元）、`工程侧工序清单.json`（4 个工程侧工序）、`工序与泛化工序绑定.json`（3 条绑定 + 1 条未绑定登记）、`评估单元清单.json`（8 个单元，5 个已具备条件、2 个缺资料、1 个缺绑定）、`README.md`（分区口径、日期口径与拟真声明）。
- 新增包根 `扩充说明.md`：扩充对象、走查件与案例包的标识对应、仍无对应物。
- `manifest.json` 的 `files` 登记全部 6 个新增文件。
- `检查交付.py` 新增 `evaluation_units()` 断言并接入 `verify()` 返回值。

与 proposal 完成判据的对应：

| 完成判据 | 结论 | 依据 |
| --- | --- | --- |
| 包内存在评估单元对象，且覆盖「其他单元缺资料、另一单元已具备条件」 | 满足 | `GB-EU-01` 已具备条件与 `GB-EU-02` 缺资料并存；`GB-EU-06` 缺资料与机理 |
| 走查件三段 11 步在案例包上可逐步取证 | 部分满足，边界见下 | 标识对应登记在 `扩充说明.md`；逐步取证的任务卡与映射表由 `07-accept-with-guangbai-case-package` 承接 |
| 指标与规则版本标识覆盖验收必需项 | 按设计口径满足 | 按 D-04／D-06 不新增指标与机理，缺证与暂评由单元缺资料与 GB-LINE 补录／更正承载；规则版本沿用包内标识 |
| `检查交付.py --repo .` 通过 | 满足 | 见「实际验证」 |
| 扩充说明记录扩充对象、标识对应与仍无对应物 | 满足 | `扩充说明.md` 第 1—3 节 |
| 既有拟真声明、取证矩阵、验收执行手册、负例与全链业务用例结构未被改动 | 满足 | `03-知识与评估规则/**`、`02-工程资料与监测/GB-LINE/**`、`04-验收用例与取证/**` 未改；仅 `manifest.json` 与 `检查交付.py` 按 D-08 修改 |

## 验收结论

**PASS**，范围限于本 change 的完成判据。边界：

- 本 change 只扩充验收数据资产，不做实机验收；端到端验收归 `07`。
- 走查件 11 步与案例包对象的逐步映射不在本 change 内定稿，`07` 的映射表以 `扩充说明.md` 与本分区清单为输入。
- 公共风险机理、匹配建议对象、单份资料归属待确认与全部运行产物在包内仍无对应物，已在 `扩充说明.md` 如实登记。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-01～IP-04 清单可解析与字段齐备 | `uv run --project "/home/joshua/.ar" --locked -- python` 载入 `检查交付.py` 调用 `evaluation_units()` | 当前工作区（HEAD `198c501` + 本次改动） | 通过：3 空间单元、4 工程侧工序、8 单元、5 就绪、2 缺资料 |
| IP-05、IP-06 Markdown 相对链接有效 | 同上，调用 `containers()` | 同上 | 通过：链接目标全部存在 |
| IP-07 清单与实际文件集合一致 | 同上，`containers()` 的集合断言 | 同上 | 通过：234 个文件与 `manifest.files` 完全相等 |
| IP-08 全量自校验 | `pnpm build` 后 `uv run --project "/home/joshua/.ar" --locked -- python references/acceptance/芳白城际广白区间-v3/检查交付.py --repo .` | 生产构建 + `packages/*/dist` + `pdfinfo`/Pillow/Node | 通过（EXIT=0）：`caseCount` 72、监测 32／160、`evaluationUnits` 3/4/8/5/2、`productionSchemaAndArithmetic.status` passed |
| 绑定引用真实 `nodeId` | `evaluation_units()` 逐条比对 `process-model.json` 的 `nodes[].nodeId` | 同上 | 通过：三条绑定全部命中真实节点 |
| 机理覆盖按绑定节点计算 | `evaluation_units()` 按 `risk-mechanism.json` 的 `nodeIds` 计算并比对 `mechanismRefs` | 同上 | 通过：单元机理引用与计算结果一致 |

未运行项：无。本 change 未运行实机浏览器验收（不在范围内）。

## 审查与问题处理

- 自查：新增断言覆盖 design D-08 的五项要求（四份清单可解析、单元引用存在、绑定 `nodeId` 真实、缺资料与就绪单元并存、Markdown 相对链接有效）；`cases()` 的 72 例与每 split 5 个 `processNode`、`check_materials()` 的 32／160 计数与 `验证契约.mjs` 均未改动，离线复算与生产契约结果与扩充前一致。
- 无独立审查：本 change 只新增数据资产与自校验断言，不改生产代码、权限、事务与迁移。
- 实施中的偏差：无。施工图 IP-01—IP-08 全部按原计划落地，未出现计划外公共契约或范围变化。

## 未完成事项与下一步

- `tasks.md` 的 3.1 即本记录；勾选后本 change 可归档。
- 后续承接：`07-accept-with-guangbai-case-package` 以本分区的清单与 `扩充说明.md` 为输入，产出 11 步任务卡、必需项映射与步骤—观测时刻映射。
- 已知限制：公共机理、匹配建议对象与单份资料归属待确认在包内无对应物，承接位置在系统侧资料与 `07` 的登记，不在本 change 补造。
- **产物不入 Git**：`references/acceptance/芳白城际广白区间-v3/` 整目录被本地排除规则（`.git/info/exclude`）屏蔽，库内 0 个文件被跟踪；用户 2026-12-11 决定保持本地不入库，本次只提交 OpenSpec 工件。因此本 change 的 6 个新增文件与 `manifest.json`、`检查交付.py` 的修改只存在于本机，克隆仓库无法复现扩充后的案例包。

