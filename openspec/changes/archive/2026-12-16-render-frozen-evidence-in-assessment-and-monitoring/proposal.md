## Why

广白两份监测快照和一份正式评估已入库，详情读取仍假定所有证据都有 sourceVersion，遇到文件定位时整页失败。截止时间显示比输入少八小时。

## What Changes

统一读取监测、评估的冻结依据，按类型呈现。明确监测网格状态和本地截止时间。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/assessment-warning-and-response-ui`：评估及关联监测按实际证据类型读取。

## Impact

仅 Web 和验收规格。无需数据转换、接口改动或新增依赖。
