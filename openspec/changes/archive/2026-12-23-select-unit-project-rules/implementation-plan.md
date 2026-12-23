# Implementation Plan
## 1. 实施基线与权威来源
9d96cb169caf1b7f20fc671b2c47f4fdd867af98 加当前未提交工作区。两份规格与 D-01、D-02。
## 2. 复用与接缝
readPublishedDocuments、unitPreflight、startUnit、knowledge-ready、createDeploymentGovernedIdentificationInputV2。
## 3. 代码变更映射
IP-01 单元多套规则、精确续办。契约和只读目录 packages/contracts/src/ports/index.ts、packages/contracts/src/workflows/index.ts、packages/adapters/src/knowledge-governance/postgres-knowledge-governance-adapter.ts、packages/core/src/project-rules/ports.ts。预检与启动 packages/adapters/src/engineering-data/context-source/unit-preparation.ts 的 inspectUnit 只读分支直接复用已查绑定，packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts、scripts/deployment/start.mjs、scripts/deployment/composition/api-ports.mjs。恢复与 I1 packages/core/src/identification/graph/ports.ts、apps/worker/src/risk-flow/graph.ts、apps/worker/src/risk-flow/runtime.ts、apps/worker/src/identification/graph/graph.ts、scripts/deployment/composition/identification.mjs。
IP-02 选择后确认。apps/web/src/api/unitIdentification.ts 传参，apps/web/src/pages/identification/UnitIdentificationControls.tsx 逐单元选择。
## 4. 调用与副作用顺序
预检只读，启动冻结，恢复核对原等待，I1 复验，沿原事务形成快照。
## 5. Schema、状态与持久化落实
只增加可选字段，选择按原输入和发布引用存留。
## 6. 验收证据矩阵
IP-01 scripts/deployment/composition.test.mjs、packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts。IP-02 apps/web/test/identification-scope.test.tsx、Chrome。IP-03 构建和原任务回读。
## 7. 文件清单与升级条件
见 §3、§6。新增迁移或改写冻结依据须另议。
