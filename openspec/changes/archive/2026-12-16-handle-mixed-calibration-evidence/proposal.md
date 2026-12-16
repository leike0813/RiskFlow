## Why

隔离运行 270bd426 的校准输入含资料段和手工沉降记录。部署入口读取每项的 sourceVersion.entityId，遇到手工记录即在创建任务前抛错。

## What Changes

只有带 sourceVersion 的证据参与资料版本授权，沿用原清单、来源授权及证据校验。

## Capabilities

### Modified Capabilities

- domain/execution-forecast-feedback-and-deviation 补充实机接续场景。

## Impact

仅对应运行路径和现有测试，不改角色、依赖、迁移或公共请求。
