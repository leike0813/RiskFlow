## 1. 实施基线与权威来源

9d96cb169caf1b7f20fc671b2c47f4fdd867af98，保留当前未提交助手接线。两份增量规格与 D-01、D-02。

## 2. 复用与接缝

复用 read-draft、confirm-and-publish 和 prepareProjectRuleDocument。

## 3. 代码变更映射

IP-01 补证后确认、非适用决定。packages/contracts/src/project-rules/index.ts 的 RuleCompilationCommandV1Schema 与 draftSections 增加选择与摘要。packages/adapters/src/project-rules/postgres-project-rule-store.ts 在 header 计算待核对数量并按工程、会话和修订回读已发布范围，confirmAndPublish 校验精确问题，按原范围裁剪并记录理由。扩展 packages/adapters/test/project-rules/postgres-project-rule-store.test.ts。
IP-02 选择与取消。apps/web/src/pages/ProjectRuleCompilationPage.tsx 的问题列表与 compilationConfirmAction 共用选择和范围判断，已发布范围只读。扩展 apps/web/test/project-rule-compilation.test.tsx。

## 4. 调用与副作用顺序

读原稿、勾选、选择发布范围、一次确认，沿既有发布事务记账。

## 5. Schema、状态与持久化落实

仅追加选择标识和只读计数，复用选择工件和正式问题状态。

## 6. 验收证据矩阵

IP-01 真实 PostgreSQL 的失败回滚、重试、拒绝及历史。IP-02 Web 选择、确认和取消。IP-03 类型、构建、生产实机回读与严格校验。

## 7. 文件清单与升级条件

仅以上文件和本 change 工件。若需新权限或新持久化则升级。
