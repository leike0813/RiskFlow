# 自动结束事实提取失败后的识别等待
## Why
事实提取已失败，识别预检仍要求等待完成，用户无法再启动。
## What Changes
Worker 将已核实的事实提取终态失败通知原识别。
## 完成判据
旧任务及预算不变，原等待退出，用户可重新预检。
## Capabilities
### Modified Capabilities
- domain/module-interfaces-events-workflows
## 依赖与范围外
不替用户提交新运行，不改成功路径和人工决定。
## RI / RA 追踪
RI-S5。评估评分恢复保持原行为。
## 决策与授权依据
用户要求继续修复实机缺口。
