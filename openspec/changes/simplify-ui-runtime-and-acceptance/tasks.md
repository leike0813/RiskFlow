## 1. 运行与验收减负

- [x] 1.1 IP-01 复用 systemAdministrator，删除重复身份读取及卡片，保留重试与拒权。运行 `pnpm test:browser agent-audit-operations.spec.ts`。
- [x] 1.2 IP-02 单元范围驱动候选、版本和重置，取消页面空间选择。运行 `pnpm test:browser assessment-warning-response.spec.ts`。
- [x] 1.3 IP-03 统一 resolveConfigurationSet 权限及拒绝分类。运行 `pnpm exec vitest run packages/core/test/assessment-config/assessment-config.test.ts`。
- [x] 1.4 IP-04 主动退出无回跳，被动失效恢复深链。运行 `pnpm test:browser read-only.spec.ts`。
- [x] 1.5 IP-05 openTask 选中任务不可被默认项替代。运行 `pnpm test:browser page-migration.spec.ts`。
- [x] 1.6 IP-06 复用 scopeLabel，保全精确空间引用。运行 `pnpm test:browser engineering-workspace.spec.ts`。
- [x] 1.7 IP-07 按 prepareCandidateWait 区分修订与缺项，原任务续办。运行 `pnpm test:browser engineering-workspace.spec.ts`。
- [x] 1.8 IP-08 定向对象与行为断言，保留零写、撤权与历史证据。运行 `pnpm verify && pnpm test:browser`。 见 unit58、full48、retry52 与 rest53。
- [x] 1.9 IP-09 复用 startAssessment 与 unitParams，拆除全局无关准备。运行 `pnpm test:browser search-dock.spec.ts`。验证历史复核精确活动与资料正式版本正文，补跑 engineering-workspace.spec.ts。
- [x] 1.10 IP-10 分页与详情重试分离，保留真实页外对象。运行 `pnpm test:browser assessment-warning-response.spec.ts`。
- [x] 1.11 IP-11 去除 acceptanceSuffixFor，核验并发一次插入及重放。运行 `pnpm exec vitest run apps/worker/test/identification/graph/runtime.test.ts packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts`。
- [x] 1.12 IP-12 按用例去重记录实际结果，独立保存证据。运行 `pnpm verify && pnpm test:browser`。 见根目录验收报告及 evidence/zoom56-*/native-zoom.json。
