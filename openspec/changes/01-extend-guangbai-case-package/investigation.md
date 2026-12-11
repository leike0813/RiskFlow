# 调查

## 1. 结论

案例包能扩充，但扩充面比「加几个对象」大：它是一个自校验工件，清单、生成器与断言互相咬合。评估单元维度在包内确实缺位；`处置现场上下文.json` 的 15 条上下文已带 `spatialScopeRef` + `processNodeRef`，是现成的载体。工程侧工序在包内没有对象类型，这是本 change 需要在 design 里决定的最大缺口。

## 2. 决议核对

起草前核对了 `.scratch/simplify-risk-workflow/` 的对应决议：

| 票据 | 状态 | 与本 change 相关的结论 |
| --- | --- | --- |
| [扩充广白案例包](.scratch/simplify-risk-workflow/issues/18-extend-case-package.md) | closed（移出地图） | 现状差距五项；需补齐评估单元维度（含其他单元缺资料情形）、与任务脚本对应的工序与机理、覆盖验收必需项的指标与规则版本标识；既有拟真声明、取证矩阵与验收执行手册结构保持不变；完成时记录扩充对象、标识对应与仍无对应物项；必须排在验收之前 |
| [怎样用广白案例验收用户能独立完成工作](.scratch/simplify-risk-workflow/issues/05-acceptance.md) | resolved | 验收必需项为操作员九个写入动作、管理员四个审批点、后端 B3／B5／B6／B7，任一缺失即整体不通过；任务脚本沿用走查件三段 11 步；数据以广白案例包为事实源，走查件自带合成数据不再作验收数据；沿用案例包既有件，每条用例自带的「要留的证据及判据」即行为清单条目 |
| [两类用户能否顺着四步找到下一步](.scratch/simplify-risk-workflow/issues/04-walkthrough.md) | resolved | 走查件是低保真原型，不接后端，动作只在本地记录；广白数据为合成样本、待甲方复核；遗留转给票据 05 |
| [B3 按范围启动识别](.scratch/simplify-risk-workflow/issues/13-b3-scope-start-identification.md) | resolved | 注记：案例包里的评估单元按「空间单元 × 录入工序」构造，工序名称按工程层面录入，不必与泛化工序同名 |

## 3. 案例包结构

来源：`references/acceptance/芳白城际广白区间-v3/manifest.json`、`检查交付.py`、各分区目录。

- 清单：`packageId: gb-station-tunnel-case`、`version: 3`、`simulation: true`、`projectBinding: gb-simulation-project`；`dataSplit` 为 development 12、holdout 60、`longitudinal: GB-LINE（另计）`；`reviewOnly` 含整个 `04-验收用例与取证` 与 `05-论文实验与复现/候选预期.json`。
- 五个分区：`01-工程背景与来源`、`02-工程资料与监测`、`03-知识与评估规则`、`04-验收用例与取证`、`05-论文实验与复现`。
- GB-LINE 不是工程也不是分组，是同一工程下带独立模拟时钟的纵向时段主线；模拟断面 `GB-LINE-SEC01`。时点键 `GB-LINE-S01…S07` 定义在 `02-工程资料与监测/GB-LINE/时段数据.csv`。
- 04 分区四件：`全链业务用例.md`（按 7 个观测时刻组织，无用例编号，两列为「派发或操作」与「要留的证据及判据」）、`负例与边界用例.md`（N01–N13）、`取证矩阵.csv`（26 条数据行，ID 为 RI-S1…S6、RA-S1…S7、X-01…X-08、F-01…F-05，初始状态全为「待取证」）、`验收执行手册.md`（4 节）。

## 4. 自校验约束（决定扩充面）

来源：`检查交付.py`。扩充必须同步满足下列断言，否则交付校验不通过。

| 断言 | 位置 | 对扩充的影响 |
| --- | --- | --- |
| `manifest.files` 必须等于根目录下除 `manifest.json` 外的全部文件 | `containers()` | 新增任何文件都要登记进清单 |
| Markdown 相对链接必须存在；JSON 可解析；zip／docx／xlsx 有效；CSV 各行列数一致；PDF 过 `pdfinfo`；图片可 `verify()`；SVG 可解析 | `containers()` | 新增文件要满足容器校验 |
| `scenarios.json` 与 `候选预期.json` 共 72 例，`candidateLabel` 正负各 36 | `cases()` | 增删用例会破坏计数 |
| 每个 split 恰好 5 个不同 `processNode`（development 12、trial-run 60） | `cases()` | **新增工序会破坏这条断言** |
| development 与 trial-run 的 `sourceFamily`／`templateFamily`／`documentRefs`／`sourceSegmentIds` 必须不相交 | `cases()` | 新增资料不能跨 split 复用 |
| `案例证据映射.csv` 每行必须与 `scenarios.json` 的输入逐字段一致，且覆盖全部 caseId | `check_materials()` | 新增观测值要同步映射表 |
| 监测读数计数固定为 GB-DEV 32、GB-TRIAL 160，`sourceSampleKey` 全局唯一 | `check_materials()` | 新增监测序列要同步计数 |
| `场景与来源绑定表.csv` 必须 72 行且与 caseId 一致；取证矩阵必须含 RI-S1…S6、RA-S1…S7、F-01…F-05 | `verify()` | 扩充不得删改这些编号 |
| `主线复算.py`、`构造场景.py`、`编制配置.py`、`独立复算.py`、`实验/运行实验.py` 的产物必须与包内文件字节一致 | `verify()` | **03 分区与场景文件由生成器决定，不能手改** |
| `按时点取输入.py` 在 16:10 与 16:20 的裁剪结果必须与断言一致 | `verify()` | 时点口径不可随意改 |
| `验证契约.mjs` 返回生产 Schema 与算术契约 | `verify()` | 新增对象要符合生产契约 |

## 5. 知识层标识体系

来源：`03-知识与评估规则/` 下 18 份 JSON。标识统一为 `entityId` + `versionId`。

- 工序模型 `knowledge/process-model.json`：5 个节点 `node-01-扩径准备` … `node-05-缩径转换`，`processKind` 五值；5 条 `dependencyEdges`（`edge-sequence-01…05`，时间先后关系）；节点带 `inputs`、`outputs`、`equipmentRefs`、`structuralComponentRefs`、`stateParameters`、`monitoringIndicators`、`applicability`、`evidence`。
- 风险机理 `knowledge/risk-mechanism.json`：6 条 `mechanism-01…06`，`mechanismType` 为掌子面稳定性失效、支护结构失效、渗流突涌、过挖与地表沉降、施工装备故障、装配连接失效；每条挂 3 个 `nodeIds`。
- 案例库 6 条 `case-entry-01…06`；标准库 3 条（`standard-01-risk-management` 为 GB 50652-2011、`standard-02-monitoring` 为 GB 50911-2013）。
- 配置集引用统一为 `configuration-set-gb-sim-v1` v1：指标体系 3 项、指标字段映射 3 条、风险矩阵 `risk-matrix-gb-sim-v1`（`matrixVersion: 2`，25 格）、权重集 `weight-set-gb-sim-v1` v1、评分策略、风险可接受阈值 2 条、监测预警阈值 2 条、联合触发策略 1 条、偏差策略 3 条、预测策略 2 条、措施库 6 条。
- 评分规则：`rules/scoring-configuration-package.json` 与 `rules/structured-scoring-rules.json` 各 3 个成员，引用 `scoring-rule-compatibility-gb-sim-v1` 与 `scoring-policy-gb-sim-v1`。
- 处置现场上下文 `处置现场上下文.json`：包引用 `site-context-pack-gb-sim-v1` v1，15 条上下文，每条带 `siteContextRef`、`spatialScopeRef`、`processNodeRef`、`processStatus`、`availableResources`、`constraints`、`evidenceReferences`、`observedAt`；`sampleNotice` 为「合成样本、待甲方复核」。

## 6. 评估单元缺位与可复用载体

- 包内不存在「评估单元」字样；`scenarios.json` 无 unit 字段；空间只有单一断面 `GB-LINE-SEC01` 与 `spatial-scope-gb-sim-v1`。
- 主规格把「评估单元」等同于空间区段（`openspec/specs/quality/evaluation-and-browser-acceptance/spec.md`）。
- `处置现场上下文.json` 的 15 条上下文已是「空间 × 工序」形状（`spatialScopeRef` + `processNodeRef` + `processStatus`），是构造单元的现成载体。
- 包内**没有工程侧工序对象类型**：现有 `process-model.json` 是工序模型（`definitionType: process-model`），节点即泛化工序。票据 13 注记要求工序名称按工程层面录入，这是本 change 需要在 design 决定的最大缺口。

## 7. 走查件与案例包的差异

来源：`.scratch/simplify-risk-workflow/walkthrough-04/data.js`、`app.js`。

| 走查件 | 案例包 |
| --- | --- |
| 工程 `p-gb` 广白区间盾构隧道工程 | `gb-simulation-project`，工程名「芳白城际广白区间」 |
| 单元 U1 下穿铁路段／U2 富水砂层段／U3 始发井近接段 | 无对应：只有单一断面 `GB-LINE-SEC01` |
| 工序 PR1 盾构掘进／PR2 同步注浆／PR3 管片拼装／PR4 换刀作业 | 不对应：五工序为扩径准备、变径空间扩挖、刀盘扩径、盾体扩径、缩径转换 |
| 已匹配 6 组、缺项 2 组（U1::PR2 缺资料、U2::PR4 缺资料与机理） | 无对应：包内无单元匹配概念 |
| 机理 M-PUB-01 v1.4／M-PUB-02 v1.1／M-PRJ-01 prj-v0.2 | `mechanism-01…06` 按类型命名，无同名条目 |
| 资料 DOC-01…DOC-04（DOC-04 未上传、归属待确认） | GB-DEV／GB-TRIAL 资料家族与 GB-LINE 上传原件，无对应 ID |
| 风险 R-01…R-03 | 无风险记录对象，只有 `候选预期.json` 的候选标签（reviewOnly） |
| 评估 `ASSESS-20261208-01@v1`、矩阵 `MTX-2026Q1`、方法 `METH-SYS-01 v2.1`、权重 `W-2026Q4`、规则集 `RS-GB-2026` | 全部无对应：包内为 `risk-matrix-gb-sim-v1`、`configuration-set-gb-sim-v1`、`gb-logical-scoring-package` |
| 指标 4 项（地表沉降速率、路基累计沉降、列车通过频次、注浆压力，其中注浆压力暂评） | 指标体系只有 3 项；列车通过频次与沉降速率不在包内 |
| 决定 D-01…D-03、处置 `DPOS-20261208-01@v1`、观测点 DB-01 | `GB-LINE-DEC-01`、`GB-LINE-FB-01`、`measure-03`、处置现场上下文 |
| 日期 2026-12-08 至 12-10 | GB-LINE 为 2026-05-12；工序模型 `generatedAt` 2026-03-01；处置上下文 `observedAt` 2026-03-02 |

## 8. 验收必需项与包内缺口

来源：票据 05 的必需项与走查件 11 步。

```mermaid
flowchart TD
  A[走查件 11 步<br/>seg0 准备 4 步 / seg1 识别到处置 4 步 / seg2 处置两遍 3 步] --> B[案例包可取证对象]
  B --> C[单元维度<br/>缺：无 unit 字段、单一断面]
  B --> D[工程侧工序<br/>缺：无对象类型]
  B --> E[机理标识<br/>缺：按类型命名]
  B --> F[指标与规则版本标识<br/>缺：3 项指标、无评估记录标识]
  B --> G[风险与评估记录<br/>缺：无对象]
  C --> H[可复用载体<br/>处置现场上下文 15 条<br/>spatialScopeRef + processNodeRef]
  D --> I[需 design 决定<br/>新增对象或复用节点]
  F --> J[需同步生成器与断言<br/>编制配置.py / 构造场景.py / 检查交付.py]
```

## 9. 未运行与证据边界

- 本轮只做静态阅读：未运行 `检查交付.py`、未运行任何生成器、未连库、未做实机渲染取证。
- 上一轮广白验收的实操脚本仍在 `~/.local/share/riskflow/acceptance/guangbai-v3-20261204-uHgWBu/`（97 个 `.mjs`，其中 `operate-*` 71 个），但 A 轮记录显示该实例 public schema 已是 0 张表、必须重建；本 change 不依赖它。
- 浏览器测试基线为 `apps/web/test/browser/` 的 11 份 `*.spec.ts` 与 `business-server.mjs`（testcontainers `postgres:18.6-bookworm`、正式迁移、真实 adapters、生产 dist）。
- 走查件数据是合成样本、待甲方复核；案例包 `manifest.simulation` 为 true，`executionEvidence` 写明「离线材料与确定性复算；实机和人工审核均另行取证」。

## 10. 影响方案的未知项

1. **工程侧工序的对象类型**：包内只有工序模型节点（泛化工序），没有工程侧录入工序的对象。需在 design 决定新增对象类型，还是以现有节点的组合表达。
2. **`cases()` 的「每 split 恰好 5 个 processNode」断言**：若扩充引入新工序，断言与 `构造场景.py` 都要同步改。
3. **监测读数计数 32／160**：新增单元若带监测序列，计数与 `展开监测表.py` 都要同步。
4. **日期口径**：走查件、GB-LINE、工序模型与处置上下文用了四套日期。扩充时需在 design 定死各层口径，或明确它们分属不同层。
5. **规格六情形与 04 目录无映射**：六情形在 `openspec/specs/quality/evaluation-and-browser-acceptance/spec.md:140,144`，04 分区没有对应映射表；`design-paths.md:110-117` 的第 5 项是「管理员亲自决定」，规格是「现有权限下的可见性」。该差异按票据 05 留待后续 change 对齐，本 change 不处理。

以上第 1–4 项都会改变 design 的取舍，不属于可以后置的未知项；第 5 项已明确承接位置。
