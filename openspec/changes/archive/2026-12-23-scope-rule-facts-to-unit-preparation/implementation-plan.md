# Implementation Plan
## 1. 实施基线与权威来源
9d96cb169caf1b7f20fc671b2c47f4fdd867af98 加当前工作区。D-01 与单元事实规格。
## 2. 复用与接缝
复用 inspectUnit 写入的 unitSelection、#readPreparation 与读取审计。
## 3. 代码变更映射
IP-01 packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts 提供单元窄读。scripts/deployment/composition/project-rules.mjs 在 createDeploymentIdentificationRuleFactSourcesV1 取单元选择，scripts/deployment/start.mjs 接任务和人员读取。
## 4. 调用与副作用顺序
父输入核对、精确准备授权、单元资料读取、来源复验。
## 5. Schema、状态与持久化落实
使用已有快照和监测输入契约，原审计，终态不动。
## 6. 验收证据矩阵
IP-01 整批清洗跨区段，scripts/deployment/composition.test.mjs 与 packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts。IP-02 构建及真实失败样本核对。
## 7. 文件清单与升级条件
见 §3、§6。不得改写历史。
