## Why

ui-01 至 ui-05 整合验收暴露旧入口、重复身份读取、选中任务被覆盖和主动退出回跳错误。测试夹具保留旧权限和空间修订，阻碍实际业务取证。

## What Changes

统一管理身份、退出语义、任务选择和评估范围。清理重复校验及旧浏览器准备流程，按真实对象、版本和行为验收，修复范围内实际回归。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `web/agent-audit-and-operations-ui` 明确单一管理入口及任务选择在读取期间的优先权。

## Impact

Web、浏览器验收、评估配置与识别幂等测试及必要的并发修复。沿用平台外壳、工程与知识、识别复核、RA-S1～S7、RI-S6 的现行约束与审计，不新增公共 API、依赖或迁移。
