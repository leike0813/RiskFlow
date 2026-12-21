## Why

运行 abc824d8 的两项预警都在 A7 被拒。单条记录绑定无法覆盖新识别的风险，任务页无法在补齐依据后续办。

## What Changes

支持审核过的机理发布条目到类别的映射，在原处置任务上独立办理建议，保留原评估和预警。

## Capabilities

### New Capabilities

### Modified Capabilities

- `domain/response-recommendation` 处置依据与续办
- `web/assessment-warning-and-response-ui` 处置任务生成建议
- `platform/http-command-query-sse-shell` 专用命令

## Impact

策略、处置端口、部署组合、评估图与 Web。无新依赖或迁移。
