## Why

现行规格将工程实例的指标判断一并限制为确定性映射，不能表达定性指标与准则允许的数值估计。真实模型验收暴露了该规格偏移：规则编制、API 可用与处置建议调用均不能证明模型参与了实例评分。

## What Changes

- 按已发布逐指标准则配置 Agent 辅助判断，支持档位、固定分数或有界分数区间及明确允许的数值估计。
- 冻结正文证据、准则和模型策略；合规自动接受，疑义进入人工复核，改判须有可追溯依据。
- 完整评分接受后才确定性计算 P/C、矩阵、预警与正式评估；历史重放消费已冻结评分。
- 扩展统一 Agent/人工复核契约、评估执行与界面，使用 MiniMax-M3.1-Flash 做真实验收。

## Capabilities

### New Capabilities
- `risk-assessment/agent-assisted-scoring`: 工程实例单项判断、证据、接受、改判及可重放评分事实。

### Modified Capabilities
- `risk-assessment/engine`: 将 Agent 判断与确定性聚合分开，禁止未接受候选进入正式记录。
- `domain/module-interfaces-events-workflows`: 增加评分任务、复核与 A3 等待/恢复契约。
- `platform/unified-bounded-agent-runtime`: 登记 assessment-scoring 任务及冻结策略。
- `platform/review-and-audit-runtime`: 支持评分接受、改判和退回。
- `knowledge/structured-scoring-rules-and-applicable-rule-sets`: 发布版本化判断准则。
- `knowledge/assessment-configuration-and-measure-governance`: 对需要判断的指标解除客观字段映射必填。
- `web/assessment-warning-and-response-ui`: 评分依据选择、候选与正式评分、复核及追溯展示。

## Impact

RA-S1～RA-S6 的取值、单项评分与结果追溯；复用 C04 工件、C07 复核、C08 有界运行时、C19 发布规则及现有 LangGraph。直接依赖均为已归档契约，不依赖尚未闭合的 Flash 复验 change。无新增第三方依赖，不改历史评估或归档记录，不提交 Git；保留当前工作树差异。
