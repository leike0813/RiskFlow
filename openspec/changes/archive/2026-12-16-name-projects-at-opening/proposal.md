## Why

首次开通要人编辑内部标识，负责人拿到的工程却没有名称。现场首次使用查找困难。

## What Changes

开通时填写名称、选择负责人，原命令保存名称。首次业务登记可沿用，业务修订仍独立确认。

## Capabilities

### Modified Capabilities

- `web/engineering-and-knowledge-ui` 表单、确认与目录
- `platform/local-identity-project-authorization` 开通及名称读取

## Impact

新增可空列，更新部署迁移版本。既有集成可省略名称。没有新依赖或新增权限。
