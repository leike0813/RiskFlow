## 基线 e08cfdd

| ID | 文件与行为 | 验证 |
|---|---|---|
| IP-01 | packages/core/src/recommendation/schema.ts 的 RecommendationFrozenWarningV1Schema 与 packages/adapters/src/recommendation/postgres-recommendation-adapter.ts 的 readFrozenContext。按依据分组解析，逐警保留版本，正确绑定配置读取身份。 | 核心、PostgreSQL 及部署处置模型测试，类型检查 |
| IP-02 | packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts 及同目录夹具。归集不同依据后的正向冻结与精确触发映射。 | 原测试入口重放 |
| IP-03 | 独立 B01 配置与 artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md。原预警续办处置，仅记录实际取得的回执。 | 三组措施查询、建议和一组合成采纳反馈，记录真实待补条件 |
