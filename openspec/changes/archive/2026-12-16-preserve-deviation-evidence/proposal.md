## Why

隔离演练 b853689d 的目标是沉降。偏差取到首条舱压证据，旧格式校验拒绝手工观测，反馈入库后中断。

## What Changes

按目标指标保留实际证据，偏差与校准读取沿用已登记的证据契约。

## Capabilities

### Modified Capabilities

- `domain/execution-forecast-feedback-and-deviation` 修正偏差依据选择和读取。

## Impact

仅偏差及下游读取，无迁移、依赖或配置改动。
