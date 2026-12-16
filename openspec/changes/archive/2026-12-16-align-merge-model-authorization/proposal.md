## Why

隔离实测中候选已通过校验，合并嵌入却因部署网关仍按人工验收动作复验父工件而被拒。运行契约和生产调用均已使用启动识别。

## What Changes

统一生成和合并在部署网关的动作判断。

## Capabilities

### Modified Capabilities

- `identification/risk-candidate-validation-merge-and-acceptance` 合并嵌入来源复验。

## Impact

仅部署入口和既有网关测试。无迁移、依赖或新增权限。
