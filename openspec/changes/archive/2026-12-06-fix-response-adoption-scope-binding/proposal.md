## Why

工程负责人能读取子区段正式建议，但采纳未登记。C28 读取遗漏上级权限覆盖的区段，C41 还把建议的业务区段版本与 C06 当前授权修订直接比较。

## What Changes

- 读出正式建议的精确业务区段及当前获准区段修订，分别用于业务追溯和采纳授权。
- 用当前授权修订建立真实预测等待绑定，按原精确建议与等待状态终局并恢复。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/human-decision-and-feedback-command-wiring`：修复 RA-S7 人工采纳和预测启动的区段校验。

## Impact

C28 持有已登记建议链，C06 持有空间授权覆盖，C41 持有终局决定，C30 持有预测等待与恢复。复用现有区段覆盖和各模块入口。公开请求、表结构及依赖沿用现有契约。
