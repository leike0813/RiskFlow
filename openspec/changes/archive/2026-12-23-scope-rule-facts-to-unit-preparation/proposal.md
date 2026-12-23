# 事实提取沿用单元已选资料
## Why
识别已选一个区段，提取时回读两个区段的整批清洗工件，任务越权被拒。
## What Changes
按原准备快照取单元内资料段，复用现有审计。
## 完成判据
单元任务只读取已选资料，保留精确授权与拒绝。
## Capabilities
### Modified Capabilities
- knowledge/project-rule-compilation
## 依赖与范围外
不改权限、模型和预算，不重置失败任务。
## RI / RA 追踪
RI-S5 事实来源。RA 逻辑不变。
## 决策与授权依据
用户批准继续已发现的功能缺口修复。
