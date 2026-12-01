# Verification

## 验收对象

- Change 为 `add-priority-pooled-retrieval`。
- Git 基线为 `72375f293bee54a059a2139cc71aa4d300ca01b9`。消费版实现保存在工作区，核验时 `git diff --binary HEAD -- apps packages scripts` 的 SHA-256 为 `c1b76afd6bfe1c94c39eb435c24ffbf6025e022fa23ba5a39245a8ca8b7a3`。
- 验收由当前 Codex 会话执行。

## 结论

**PASS（修订基准 `b01-a10-answerability-2` 的隔离 B01 部署质量门）。** 四道规范专题题的 BM25 Recall@2 为 1.000，机理及参考池均通过。消费版原六题的规范池 BM25 Recall@2 为 0.583，原失分记录继续保留。当前核验覆盖合成样本与精确 B01 发布。实机 A10 仍保留 `retrieval-index-not-ready`。

## 核验与修复证据

| 场景或 IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| IP-01 采用版本、规范与机理优先、零命中和越界 | `packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts` | 采用旧版先于高相似新版，分池候选独立，区分无适用来源与零命中，拒绝跨池结果和提交前撤权 |
| IP-02 正式冻结与原读取 | `scripts/deployment/material-domain.test.mjs` 的同库 C15 至 I1 用例及识别上下文、图运行时回归 | 真实 PostgreSQL/Qdrant 冻结精确采用与可见成员，原图路径继续通过 |
| IP-03 质量门共用分池执行 | `scripts/deployment/quality-gate.test.mjs` 及隔离运维入口 | 部署回归通过，实际六题质量门拒绝激活 |
| IP-01～03 回归与静态检查 | 四个检索、质量门、识别上下文及图运行时测试文件共 124 项，含正式 I1 用例的专项运行 16 项 | 通过 |
| IP-01～03 交付检查 | `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、Web 构建、改动代码的 ESLint / Prettier、OpenSpec strict、`git diff --check` | 通过。全仓类型检查在较低堆上限重跑曾内存不足 |

隔离配置 `material-rules-b01-a10-priority-pools-1` 使用原六题、原阈值、`qwen3-embedding:4b` 及 2560 维。隔离运维捕获位于实例的 `A10-b01-priority-pools-7X1MjX/basis-priority-ranks.json`，正式报告为 `A10-b01-i1-replay-JddYOz/logs/retrieval-quality/a88df993-20a4-4fe5-80d7-311013110c99.json`。

| 指标 | 上轮 | 分池 | 门槛 |
| --- | ---: | ---: | ---: |
| 向量 Recall@5 | 0.639 | 0.708 | 0.80 |
| BM25 Recall@5 | 0.583 | 0.597 | 0.80 |
| RRF Recall@5 | 0.583 | 0.708 | 0.90 |
| RRF nDCG@5 | 0.870 | 0.544 | 0.80 |

双索引对账为 1，授权泄露为 0，分池查询 p95 为 68.68 ms，门槛 2000 ms。六题的对应案例在参考池都排第 1，融合前五由 3 条规范和 2 条机理占满。规范召回提高，同时标注为最高相关性的对应案例掉出前五。原六题的固定混合语料包含 3 条规范、6 条机理和 6 条案例，实际风险识别还会按工作项筛选适用规范和相关机理。验收实例 API 与 Worker 仍健康，隔离容器已停止。

### 按来源复算

| 原标注来源 | 上轮融合前五 | 分池后融合前五 | 分池后池内首位 |
| --- | ---: | ---: | ---: |
| 规范 | 0/9 | 9/9 | 4/9 |
| 主机理 | 6/6 | 6/6 | 6/6 |
| 对应案例 | 6/6 | 0/6 | 6/6 |

复算沿用两次冻结排名与原标注。旧 nDCG 的理想顺序按全局相关等级排列，六题均把机理和案例标为最高等级。分池后的前五遵循核心优先，因此旧指标可以描述全局结果的取舍。要单独验收分池的业务效果，还需逐题标注必需规范、主机理和参考用途，验证必需证据的最终覆盖、引用的适用性，以及有参考需求时案例是否可达。这里的规范池只有 3 条候选，前五覆盖率需要在包含更多干扰条款的样本上复验。

核验中将采用时点转换为数据库列期望的 Date，再以同一输入复跑。

### 消费版复验（IP-04、IP-05）

- `pnpm exec vitest run packages/core/test/identification/context.test.ts packages/core/test/retrieval/retrieval.test.ts packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts scripts/deployment/quality-gate.test.mjs apps/worker/test/identification/context/runtime.test.ts apps/worker/test/identification/context/composition.test.ts` 共 223 项通过。验证首轮独立核心额度、单池参考补查、按池读取、候选保存、审阅和最终生成输入，以及参考必需证据缺失时单独阻断。补搜意图保留到候选证据回读完成。
- `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、改动代码 Prettier 和 ESLint、OpenSpec strict 与 `git diff --check` 均通过。
- 版本化合成基准用 B01 原六题派生 3 条核心题与 3 条明确要求类比案例的题，沿用原索引、模型和数值阈值。原机理和中等相关规范标为必需，参考题的对应案例标为必需。每池额度为 2。正式运维复验位于实例的 `A10-b01-pool-consumption-zr7a3n/`，数据集为 `b01-consumption-dataset.json`，报告为 `retrieval-quality/e0165391-f97c-4cb8-9a9f-4bab3198630c.json`。

| 池 | 题数 | 向量 Recall@2 | BM25 Recall@2 | RRF Recall@2 | RRF nDCG@2 | 必需覆盖 |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 规范 | 6 | 0.917 | 0.583 | 1.000 | 0.877 | 6/6 |
| 机理 | 6 | 1.000 | 1.000 | 1.000 | 1.000 | 6/6 |
| 参考 | 3 | 1.000 | 1.000 | 1.000 | 1.000 | 3/3 |

双索引对账为 1，授权泄露为 0，查询 p95 为 108.19 ms，门槛为 2000 ms。唯一未通过的门槛为规范池 BM25。参考端到端证据来自确定性工具和上下文回归，隔离运维测的是正式检索路径。

### 按条款可回答性复验（IP-06）

- [修订基准 `b01-a10-answerability-2`](evidence/b01-answerability-dataset.json) 保留原六道机理与类比题及其对应标签。移除机理题中的九项规范标签。其中八项已有 D-50 复核记录。开挖面稳定原保留的历史参照改由已废止气压条款的专题题评价。四道规范题分别定位风险分级依据与接受准则、常规盾构监测项目及控制值条款、警情报送条件和历史气压确定方式。当前 B01 发布只有条款摘要，题目据此限定所问深度。
- `pnpm exec vitest run scripts/deployment/quality-gate.test.mjs packages/core/test/retrieval/retrieval.test.ts` 通过 145 项。新数据集通过 V2 Schema、部署绑定检查及 Prettier。OpenSpec strict 和 `git diff --check` 通过。工作区源代码沿用消费版实现。
- 在数据库副本 `riskflow_b01_i1_jddyoz` 和独立 Qdrant 1.19.0 中，通过 `reproject-retrieval.mjs` 使用原发布事件重建，沿用原门槛、每池额度 2 与 `qwen3-embedding:4b`（2560 维）。三池的向量、BM25 和融合 Recall@2 及融合 nDCG@2 均为 1.000。必需覆盖分别为规范 4/4、机理 6/6、参考 3/3。双索引对账 1、授权泄露 0、查询 p95 为 105.76 ms。实例证据位于 `A10-b01-answerability-2-6OtMf8/`，逐题排名为 `basis-priority-ranks.json`，正式报告为 `retrieval-quality/b1d444c8-1173-4452-b61c-e3a177233786.json`。
- 正文对照使用 D-50 已批准的四道原始规范题，冻结同样三个候选及 BM25 参数。核对 B01 和历史标准的条目 ID、标准身份、版本及条款定位一致后，将历史批准发布 `knowledge-release-04a20112-b67d-42e3-9556-312ccdcfbfae@1` 的三份精确 `retrievalText` 通过既有投影写入独立对照索引。三条的不同索引词项从 23、30、47 增至 154、99、185。标题与正文两组均为四题第 1，未观察到这四题的排名提升。实例证据为 `A10-b01-answerability-4yOGWo/standard-bm25-comparison.json`，复跑脚本为同目录 `compare-standard-bm25.mjs`。两套标题基准口径不同，0.583 和 1.000 不可用于估计同口径排序提升。
- 历史文本只在独立对照索引中使用。B01 当前采用事实、项目规范库发布和实机 A10 的输入未重新绑定。对照结束后隔离 Qdrant 已停止。

## 限定审计

检查了默认策略的兼容、当前授权与冻结发布叠加、池内越界、结果状态和精确历史策略回读。核验范围为本 change 的实现、受控对照和隔离部署。

## 后续注意事项

合成样本待甲方复核。实机启用须以对应版本质量门实测通过为前提。
