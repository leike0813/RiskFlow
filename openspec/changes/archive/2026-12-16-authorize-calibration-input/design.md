## Context

基线 1dd3512c。操作员可提交校准但不能修订知识。prepareInput 提前申请治理授权，且工件写入固定要求治理动作。

## Decisions

IP-01 在 packages/adapters/src/calibration/postgres-calibration-adapter.ts 复用已核验的命令上下文。两个工件调用方分别传入现有分支要求的动作。偏差、基准及评估读取按原分支执行，不改角色表和审批。IP-02 扩展 packages/adapters/test/calibration/postgres-calibration-adapter.test.ts 的输入重放用例，拒绝下游知识修订后仍可冻结并保留实际依据。

## Risks

不改变已批准建议生成草案的权限。原失败保留，隔离副本按修复版本复测。
