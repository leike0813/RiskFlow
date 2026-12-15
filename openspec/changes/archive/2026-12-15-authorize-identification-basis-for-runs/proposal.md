# Proposal

## Why

操作员的首次盾构掘进识别已创建运行，却在 I1 读取已发布依据时被要求持有管理员的组装动作。需要将已有依据的使用和形成新组合的权限分开。

## What Changes

- 按启动识别动作签发运行依据读取授权，沿用当前工程、空间、来源和精确版本校验。
- 单元识别进入工作流后，读取准备快照时继承已签发的单元空间和资料范围。
- 单独准备检索库和生成新组合仍须当前管理员组装授权。沿用现有动作表，角色不变。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `identification/process-model-mechanism-and-evidence-governance` 明确已有识别依据和检索库准备的权限边界。

## Impact

RI-S3～S5 的识别知识契约、适配器、部署与测试。无新依赖、路由、迁移或角色授予，RA 与人工审批不变。
