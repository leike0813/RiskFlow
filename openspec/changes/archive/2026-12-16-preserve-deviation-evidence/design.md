## Context

基线 4fca43e6。正式端口复现手工观测无法通过 ResponseDeviationFactV1Schema。证据第一项为预测依据，第二项误取整份评估的首条。

## Decisions

IP-01 在 packages/adapters/src/response-lifecycle/postgres-response-lifecycle-adapter.ts 直接读取 actualIndicator.evidenceReferences。packages/core/src/response-lifecycle/schema.ts、packages/contracts/src/ports/index.ts、packages/contracts/src/records/index.ts 的偏差事实、详情、公共记录复用 PersistedEvidenceReferenceSchema。保持旧记录顺序、权限、阈值、外层字段及原有事务。模型参数和模型生成的校准建议输入限制保持原状。

IP-02 扩展 packages/adapters/test/calibration/postgres-calibration-adapter.test.ts 已有冻结与重放测试，验证混合证据经真实工件登记。用隔离库的多指标评估检查偏差来源，并跑既有处置回归。

## Risks

旧事实保持原样，修复仅改变新计算。手工观测依靠交付引用和记录键定位。
