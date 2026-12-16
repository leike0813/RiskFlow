## Context

隔离验收触发运行漂移。

## Decisions

IP-01 在 apps/worker/src/assessment/graph.ts 落实以下行为。按原等待的评分提交、候选和上下文读取已接受评分。等待审批后无需再次观察模型任务或重提候选。保留任务启动时的身份核对和现有审批读口。

IP-02 扩展 apps/worker/test/assessment/runtime.test.ts 原有场景，并在副本复核。

## Risks

保留原始失败与既有权限边界，未成立的决定不得当作通过。
