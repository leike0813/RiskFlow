## Why

B01 三个处置任务的第二版均已归集两次评估的预警，措施查询因两次评分依据引用不同返回 422。

## What Changes

按每条预警自己的依据解释触发并保存其版本。独立副本按已确认类别续验。

## Capabilities

### Modified Capabilities

- domain/response-recommendation：合并任务中的逐预警依据。

## Impact

影响候选冻结读取、候选 JSON 及相应测试。
