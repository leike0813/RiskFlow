## D-01 使用待替换数量组装模型输入

`apps/worker/src/identification/candidate-finalization/runtime.ts` 在同一次调用中读取现有返修反馈的精确替换数量。模型上下文的 `maxCandidates` 使用该值，输出 Schema 继续使用它校验精确长度，并维持冻结上限。初次生成与无父候选的格式重试读取原冻结上限。调用方、提示模板、模型、总预算与数据契约继续沿用现有版本。

`apps/worker/test/identification/candidate-finalization/runtime.test.ts` 复用一条和两条待修候选的参数化场景，验证模型可见上限、返修数量与响应 Schema 一致。已有初次生成场景继续覆盖冻结上限。

## D-02 实机验证

构建并加载到现有局域网验收实例，用原 S03 模拟补证和发布依据启动独立运行。核对返修是否按数量通过、候选及业务结果能否继续前进，并记录每个工序的实际结果。旧运行和发布历史保留原状态。没有数据迁移或新增依赖。
