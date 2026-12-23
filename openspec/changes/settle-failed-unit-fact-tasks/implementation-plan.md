# Implementation Plan
## 1. 实施基线与权威来源
9d96cb169caf1b7f20fc671b2c47f4fdd867af98 加工作区。D-01。
## 2. 复用与接缝
复用 #listAgentTaskWaits、readEventParentRun、resumeScoringParentV1。
## 3. 代码变更映射
IP-01 packages/adapters/src/workflow/postgres-workflow-adapter.ts 增加识别事实等待查询。scripts/deployment/start.mjs 共享恢复方法并按原任务类型处理终态。
## 4. 调用与副作用顺序
查候选、核验任务、按原身份查父运行及等待、提交内部恢复。
## 5. Schema、状态与持久化落实
已有 agent-task-failed，沿用 C30 和 C24，无迁移。
## 6. 验收证据矩阵
IP-01 scripts/deployment/entrypoints.test.mjs 验证失败与评分通知、packages/adapters/test/workflow/postgres-workflow-adapter.test.ts 验证目录。IP-02 构建、实机核对、严格校验。
## 7. 文件清单与升级条件
见 §3、§6。不增加公开命令或依赖。
