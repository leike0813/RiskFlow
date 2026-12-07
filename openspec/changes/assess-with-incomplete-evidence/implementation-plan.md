# 实施施工图

## 1. 实施基线与权威来源

Git 基线为 `8e7dcdf`。实施依赖当前主工作区先前已完成但未提交的 `2026-12-06-use-current-frozen-monitoring-observations`，不得覆盖同工作区其他已有改动。范围由本变更三份 delta specs 与 D-01 至 D-04 约束。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 单一事实源 |
|---|---|---|---|
| IP-01 | `packages/core/src/engineering-data/monitoring/schema.ts` 的 `MonitoringSnapshotQueryV1Schema`；`packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts` 的 `resolveSnapshotQuery` | 在授权后读冻结成员，区分仍可测量值与历史来源 | 样本、时效及快照成员 |
| IP-02 | `packages/core/src/risk-assessment/engine/{engine,schema,decimal}.ts` 的 `collectIndicatorActualValues`、`scoreAssessmentAxes` 和 `evaluateAssessmentTriggers` | 事实裁决后以存续权重聚合；判断监测阈值时复用当前实测 | 工程规则、发布权重、矩阵和阈值 |
| IP-03 | `packages/core/src/risk-assessment/scoring/{schema,service}.ts` 的评分上下文、校验和接受；`packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts` 的 `#scoringContext`、`#score`、`evaluate`；`apps/worker/src/assessment/graph.ts` 的 A2、A3 | 同一任务复用，按精确规则派生允许档位并核验来源 | Agent 候选、已发布评分档位和原运行预算 |
| IP-04 | `packages/contracts/src/{records,ports,workflows}/index.ts`；`packages/core/src/workflow/schema.ts`；`packages/adapters/src/{risk-assessment/engine/postgres-risk-assessment-engine,workflow/postgres-workflow-adapter}.ts`；`apps/web/src/{api/operations.ts,pages/AssessmentRecordPage.tsx,pages/AssessmentRunPage.tsx,pages/assessmentResponseShared.tsx}` | 正式记录保留两轴，部分结果沿决策工件和运行引用读回 | 评估记录和过程工件的精确引用 |

## 3. 代码变更映射

| IP-ID | Requirement/Scenario | 精确变化与约束 |
|---|---|---|
| IP-01 | 冻结历史观测可支持缺测评分及两场景 | 快照查询在原授权后返回历史成员的观测值、真实采样和可用时间、样本及证据引用；原快照正文不重写，授权拒绝不包装为普通缺测。 |
| IP-02 | 指标实际取值、完全无证据时排除、确定性计算、监测四类触发、风险与动作收口 | 投影每个缺项的原因和证据情况。无证据项退出，以现有精确除法按剩余分母归一。客观测量阈值缺值为未判定，联合规则按可证实真值边界判定；不使用暂评分数作实测。 |
| IP-03 | AS-R1、AS-R2、AS-R3 及保守评分场景 | A2 冻结输入不因普通缺证据停等。A3 只提交有指标相关证据的缺项；Agent 的语义仅在评分档位内。合法结果正常冻结，无有效结果的有证据缺项由发布档位上界暂评；独立原必经 Agent 的失败保持原终态。 |
| IP-04 | 双轴暂评、一整轴缺少可评分指标、补齐证据重评 | 双轴有值仍通过原正式记录事务增加覆盖说明。无矩阵时保存过程结果，不发正式评估及风险等级事件。运行详情从原评估读通路展示部分评分、排除与监测未判定。补证以新输入评估，旧结果精确可读。 |

## 4. 调用顺序及事务

当前授权 → 读取冻结输入、观测、规则 → 明确可用、保守或排除 → 原有界评分任务与复核（适用时） → Decimal 评分及阈值计算 → 原评估提交事务保存确定性结果、审计和适用事件 → 当前权限下投影。空轴路径保存专用过程工件并由运行结果引用，保存失败不得返回业务成功；对同命令重复请求返回原结果。

## 5. 验收证据矩阵

| IP-ID | 前置与关键断言 | 可运行验证 |
|---|---|---|
| IP-01 | 过时但在截止前可用的历史可以读，截止后可用、撤权和纠正后对旧快照结果不变 | `pnpm exec vitest run packages/adapters/test/engineering-data/monitoring/postgres-monitoring-store.test.ts` |
| IP-02 | 正常完整评估兼容；移除部分指标正权重重新归一；缺测阈值不可判定；错误单位、重复快照仍失败 | `pnpm exec vitest run packages/core/test/risk-assessment/engine.test.ts` |
| IP-03 | 有证据的保守档位、不可越界、有证据失败兜底及必经任务失败区别；无证据不启动对应判断 | `pnpm exec vitest run packages/core/test/risk-assessment/scoring.test.ts apps/worker/test/assessment/runtime.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts` |
| IP-04 | 完整与部分结果读回、历史重放、空轴无等级和模拟资料可追溯 | `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts apps/web/test/api-client-openapi.test.ts`；原局域网独立冻结缺项场景 |

## 6. 文件与验收约束

复用第 2 节生产文件及第 5 节测试。若现有运行结果文件名不同，以共享读端和原路由实际符号确定同一所有权，范围包含相应路由页面、共享契约及适配器。不得修改既有正式记录、权限边界、警情定义或模型预算。验证 Agent 按第 5 节查双轴、空轴和历史重放；权限及事务按 D-01、D-04 独立核对。

IP-03 的既有模型输入投影位于 `scripts/deployment/composition/response-model-step.mjs`。评分复核通过 `apps/web/src/api/assessmentScoring.ts` 和 `pages/AssessmentScoringReview.tsx` 读取历史观测的持久化证据引用。原评分任务类型、模型、提示和预算引用继续使用。
