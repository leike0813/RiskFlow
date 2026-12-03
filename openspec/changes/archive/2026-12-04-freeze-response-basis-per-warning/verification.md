# 逐预警处置依据验收

## 验收对象

变更为 `freeze-response-basis-per-warning`，实现与最终核验 HEAD 均为 `efd2458`，核验者为本轮 Codex 主会话。

## 结论

PASS。合并任务按每条预警引用的评估版本解析触发条件。措施不足的 B01 实例与可完成采纳反馈的独立合成正例均已核对。

## 核验与修复证据

| 范围 | 可观察结果 |
|---|---|
| IP-01，合并处置任务按预警保存评估依据 | `RecommendationFrozenWarningV1Schema` 保留可选的逐警依据，支持历史记录。适配器按依据分组读取并保存每条预警自己的依据与适用规则。 |
| IP-02，评估依据换版后再次预警 | PostgreSQL 用例覆盖同一任务的两次评估分别使用自己的字段映射，以及缺一份依据时拒绝整组。处置核心、适配器和部署模型步骤三份测试共 79 项通过。 |
| IP-03，三组原预警及合成正例 | 原 B01 三组共 18 条逐条核对，两组缺措施，一组覆盖 4/6。独立正例中模型生成的建议通过三项校验，正式登记、采纳、执行、执行后复评、反馈登记和反馈读回均有成功回执。 |

复验命令为 `pnpm exec vitest run packages/core/test/recommendation packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts scripts/deployment/response-model-step.test.mjs`。实机回执位置及遇到的失败见[验收清单](../../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md)。核验期间将合成复评请求对齐副本绑定的流程版本。

## 限定审计

无。

## 后续注意事项

逐预警依据由当前工作区及 B01 数据验证。同规则完整正例使用与独立数据库配套的验收发行包，采用合成监测和人工决定。
