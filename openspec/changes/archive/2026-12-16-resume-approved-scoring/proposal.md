## Why

隔离运行 9012938c 的评分已经批准，工作流却以管理员身份重新访问操作员模型任务，因创建人不一致失败。原审批提交及候选已冻结，可直接读取决定。

## What Changes

按原等待的评分提交、候选和上下文读取已接受评分。等待审批后无需再次观察模型任务或重提候选。保留任务启动时的身份核对和现有审批读口。

## Capabilities

### Modified Capabilities

- domain/module-interfaces-events-workflows 补充实机接续场景。

## Impact

仅对应运行路径和现有测试，不改角色、依赖、迁移或公共请求。
