## Context

基线 015880d7。审批记录按候选版本冻结，候选可回查处置任务。预警归集可推进任务版本。

## Decisions

IP-01 在 packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts 共用有界查询，按工程、候选精确版本和任务实体查找待审建议。详情沿现有动作状态展示，关闭在原事务锁定任务后再查。扩展 packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts 的真实送审用例，复用原关闭测试。

## Risks

只检查已提交待审的建议，历史决定不阻断关闭。沿用关闭后可登记既有事实的语义。
