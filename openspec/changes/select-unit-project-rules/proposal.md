# 单元识别选择适用规则
## Why
下穿铁路段预检通过后在 I1 等待，没有选择入口。
## What Changes
仅多套适用时在单元卡片选择，沿用启动和继续原识别。
## 完成判据
单套零新增操作，多套不猜，续办原运行且可回读冻结版本。
## Capabilities
### Modified Capabilities
- identification/graph
- web/identification-and-review-ui
## 依赖与范围外
不改审批、评估计算或发布。不新增依赖。
## RI / RA 追踪
RI-S1 输入、RI-S5 机理上下文。RA 仍用原快照。
## 决策与授权依据
用户批准继续，能简则简。
