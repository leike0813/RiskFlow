## Why

工程负责人已采纳子区段建议，预测执行却只收到上级区段授权，风险状态重算因此终止。已有采纳和预测输入需要沿原版本补算并形成正式结果。

## What Changes

- 预测子图根据已核验的绑定为建议所在区段签发当前授权。
- 在本轮验收实例沿已生效的采纳及原冻结输入调用现有预测服务，记录正式结果与补算审计，并保留原工作流终态。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/human-decision-and-feedback-command-wiring`：采纳后的预测使用已验证的区段授权。

## Impact

涉及评估子图的授权签发、预测回归和广白 v3 局域网验收。本次补算使用既有内部预测接口。
