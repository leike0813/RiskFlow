## Why

广白合成监测表确认后建立了 12 条序列，却未登记任何样本。文件带有整工程及所选子区段范围，样本事务只持有序列范围。填写和失败时界面还会展示内部字段、校验原文及错误码。

## What Changes

- 按已读取的样本工件范围复验访问权，保留逐序列事务和原任务重试。
- 测点设置及导入结果以可操作的中文描述未完成项。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `engineering-data/monitoring-workspace` 明确继承范围、失败恢复及界面提示。

## Impact

监测持久化、工作区界面与既有测试。无新依赖、迁移或接口。保留 RI 和 RA 的监测取值、单位、证据及快照规则。
