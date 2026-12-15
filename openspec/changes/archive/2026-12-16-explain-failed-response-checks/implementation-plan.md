# 施工范围

基线 198a4bd9。两项均覆盖「处置任务显示未形成正式建议的校验结果」的失败和无结果情形。

- IP-01 D-01/D-02。在 packages/contracts/src/ports/index.ts 的 WarningResponseRelationRefsV1Schema 增加可选摘要。packages/adapters/src 下的 recommendation/postgres-recommendation-adapter.ts 和 warning/postgres-warning-lifecycle-adapter.ts 通过 readRecommendationRefsForTask 返回有权读取的最新校验，扩展 postgres-recommendation-adapter.test.ts 的映射缺失场景。
- IP-02 D-02。apps/web/src/api/operations.ts 使用共享 Schema，pages/WarningTaskPage.tsx 在建议关系区显示未通过项。复用 apps/web/test/assessment-scope.test.tsx 的静态渲染验证。
