## Why

广白隔离续验中，同一候选先在缺员和读数存疑现场失败，再于齐备现场生成正式建议。送审任取一次校验导致合格建议仍被拒。

## What Changes

送审沿用采纳对正式建议的精确定位。保留失败记录。

## Capabilities

### Modified Capabilities

- `domain/response-recommendation` 处置送审与采纳使用相同的正式建议。

## Impact

仅 PostgreSQL 处置适配器和原送审用例。无接口、迁移或依赖变化。
