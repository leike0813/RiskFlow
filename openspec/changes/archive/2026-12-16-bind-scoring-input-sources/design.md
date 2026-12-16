## Context

隔离验收触发运行漂移。

## Decisions

IP-01 在 scripts/deployment/composition/assessment.mjs 落实以下行为。评分任务按已读的冻结上下文工件清单申请资料授权，由既有入口核验当前权限。保留任务身份和已有终态。

IP-02 复跑 scripts/deployment/assessment-composition.test.mjs 等部署测试。在副本以同一组九份启动资料断言评分任务覆盖工件来源，不为测试单独导出内部对象。

## Risks

保留原始失败与既有权限边界，未成立的决定不得当作通过。
