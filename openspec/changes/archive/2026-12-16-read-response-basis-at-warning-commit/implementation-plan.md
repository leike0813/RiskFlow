# 施工范围

基线 4b7b4d1c，RESP-MR01，RA-S7。

- IP-01 对应 D-01、RESP-MS03。在 packages/core/src/workflow/service.ts 的 WorkflowGraphRegistrationStoreV1 和 packages/adapters/src/workflow/postgres-workflow-adapter.ts 中复用授权及状态正文读取，按预警关联定位登记版本。postgres-workflow-adapter.test.ts 核对运行推进、错误版本和撤权。
- IP-02 对应 D-02、D-03、RESP-MS01～03。packages/core/src/risk-assessment/engine/service.ts 的 AssessmentProjectRuleBasisReaderV1、packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 的 #readProjectRuleBasisContext 和 packages/adapters/src/recommendation/postgres-recommendation-adapter.ts 传递预警，约束复核使用冻结版本。沿用 postgres-risk-assessment-engine.test.ts 与 postgres-recommendation-adapter.test.ts 覆盖运行中、错误引用、多预警与原约束。
