## Why

工程负责人能列出子区段处置任务和建议，打开正式建议时却无法定位或读取正文。两条入口都需要按当前授权覆盖读取同一份已登记建议。

## What Changes

- 正式建议定位和正文读取按当前账号获准的区段覆盖判定。
- 通过已有任务和建议的精确版本核验归属，并验证超出授权覆盖的目标仍被拒绝。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/response-recommendation`：明确正式建议在当前区段覆盖内的定位和精确读取。

## Impact

- C26 工作区定位和精确读、C27 正式建议读、对应 PostgreSQL 回归。
- 复用 C06 区段覆盖计算、现有浏览器入口和公共契约。依赖与数据库模型沿用当前版本。
