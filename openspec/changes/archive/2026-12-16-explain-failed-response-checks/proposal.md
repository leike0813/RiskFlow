# Proposal

## Why

广白 S03 已有失败校验，操作员在处置任务中却只能看到空列表，无法判断能否送审或需要核对什么。

## What Changes

- 在原建议关系页附带本任务版本最近一次可见的失败校验摘要，直接给出核对方向。
- 失败候选仍不可送审。保留正式建议、分页和现有授权。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/assessment-warning-and-response-ui` 处置任务明确区分没有建议与已校验未通过。

## Impact

RA-S7 涉及处置查询响应、建议与预警适配器、Web 页面和原有测试。RI、写命令、数据库与依赖无变化。
