## 基线与变更文件

基线 e08cfdd。复用已归档 reduce-defensive-design-overhead 的动作边界与等待机制、simplify-trusted-business-flows 的登记引用解析。沿当前图、正式 C06 授权、存储事务和运行读取实施，无新依赖。

| IP | 文件与符号 | 行为与证据 |
|---|---|---|
| IP-01 | packages/core/src/project-rules/service.ts、packages/adapters/src/project-rules/postgres-project-rule-store.ts 的 recordManualCheck、scripts/deployment/composition/{identification,assessment,project-rules}.mjs 及 project-rules.test.ts、部署组合测试 | 统一发现已发布区段、筛选必需成员和工件授权映射。新签认按同一区段匹配发布并精确登记本次版本。用区段新修订、不同实体、跨用途和精确冻结签认验证。 |
| IP-02 | packages/contracts/src/ports/index.ts 的等待与续办、apps/worker/src/assessment/{graph,runtime}.ts、packages/{core,adapters}/src/risk-assessment/engine 及其直接测试 | 缺指标登记具体缺项。business-preparation-ready 可携带精确补充准备引用，复验原风险、阶段与权限后重新准备，原等待引用负责路由；冲突、撤权、范围错误保持原处理。 |
| IP-03 | apps/worker/src/risk-flow 及 apps/worker/test/risk-flow | 按子运行聚合中间和最终回执、等待和失败；十项中一项等待，其余九项完成，续办只更新所选子项。 |
| IP-04 | apps/worker/src/assessment/graph.ts 的 resolveAssessmentEntry、packages/adapters/src/engineering-data/context-source 及直接测试、部署授权入口 | 对预先冻结与自动准备一致复验已登记证据，覆盖撤权。 |
| IP-05 | apps/web/src/pages/AssessmentRunPage.tsx、AssessmentRecordPage.tsx、对应组件与测试；packages/contracts 运行读取契约、packages/core 投影视图、packages/adapters/src/workflow/postgres-workflow-adapter.ts 和 apps/web/src/api/operations.ts | 当前授权运行游标提供正式结果引用，投影有界返回给页面；显示已出结果、待办和预警状态。 |
| IP-06 | artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md、独立 B01 验收副本 | 重用正式发布和风险记录，核对两种入口和真实评分、预警回执。 |
| IP-07 | packages/core/src/scoring-rules/validation.ts、packages/adapters/src/scoring-rules/postgres-scoring-rules-adapter.ts 及直接测试 | 按精确冲突决定选用成员，核对同名新旧版及多条关系。 |
| IP-08 | packages/core/src/risk-assessment/engine/engine.ts、packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts 及直接测试和夹具 | 所有评分调用按同一冻结成员清单取用精确规则，验证被排除规则不参与评分、必需规则缺失无正式结果。 |

授权先于读写，快照先于计算，正式结果与审计沿现有事务。测试入口 pnpm exec vitest run 或 node --test 运行对应已有测试、pnpm exec tsc -b、openspec validate。若验收缺资料，登记合成来源后再算；不得填默认分。
