## Why

广白 S03 的四条候选中三条通过校验。唯一待修候选触发返修时，模型上下文仍显示初次生成的四条上限，返修反馈与输出 Schema 则要求一条。模型再次返回四条，耗尽原策略的一次返修机会。

## What Changes

- 让返修上下文中的候选数量上限与输出 Schema 同用待替换候选数量。初次生成和无父候选的格式重试继续使用冻结上限。
- 用现有 Worker 运行时测试验证同一请求中的数量约束，并在局域网独立重跑 S03。

## Capabilities

### Modified Capabilities

- `identification/risk-candidate-validation-merge-and-acceptance` 明确 RI-S59 返修数量反馈与 Schema 的一致性。

## Impact

涉及候选生成 Worker 的模型请求和对应测试。复用现有返修反馈、冻结预算及确定性校验，公共接口、数据迁移和外部依赖保持原契约。
