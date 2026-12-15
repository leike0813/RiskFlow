## Why

空工程先发布四类识别知识，完整部署需引用检索依据建立质量数据集。当前准备模式禁用解析，组合却只在正式解析时产生，导致首次启动互相等待。

## What Changes

- 在原识别依据命令增加按当前风险源清单提前组合的载荷和独立结果。复用原派生事务，不触发推理。
- 允许治理准备阶段执行这一操作，工程网页提供确认和回执。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `identification/process-model-mechanism-and-evidence-governance` 提前组合已批准内容。
- `platform/offline-private-deployment-and-operations` 准备宿主开放组合。
- `web/engineering-and-knowledge-ui` 受权用户按发布版本准备检索依据。

## Impact

现有 HTTP 分支扩充请求与回执。识别运行仍要求完整策略。无迁移或新增依赖。
