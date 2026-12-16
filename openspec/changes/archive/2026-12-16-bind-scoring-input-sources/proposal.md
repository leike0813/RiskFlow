## Why

下穿盾体扩径两条已入库风险触发评分时，运行来源只有九份。评分输入还引用原风险的另一份资料，评分任务未带齐来源，模型调用前即被拒。

## What Changes

评分任务按已读的冻结上下文工件清单申请资料授权，由既有入口核验当前权限。保留任务身份和已有终态。

## Capabilities

### Modified Capabilities

- risk-assessment/engine 补充实机接续场景。

## Impact

仅对应运行路径和现有测试，不改角色、依赖、迁移或公共请求。
