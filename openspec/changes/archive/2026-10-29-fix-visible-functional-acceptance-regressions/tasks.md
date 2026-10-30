## 1. 生产装配与查询契约

- [x] 1.1 IP-01：按工程注入评估启动策略并同步宿主；运行 `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts scripts/deployment/entrypoints.test.mjs`。
- [x] 1.2 IP-02：实现冻结链边查询、000061迁移及原查询兼容读取；运行 `pnpm exec vitest run packages/core/test/workflow/service.test.ts packages/adapters/test/workflow/postgres-workflow-adapter.test.ts packages/adapters/test/workflow/postgres-workflow-projection.test.ts packages/adapters/test/postgres/postgres-foundation.test.ts`。

## 2. 精确详情与状态

- [x] 2.1 IP-03/IP-04：精确风险详情返回登记证据、删除浏览器扫描、当前等待只对应 waiting；运行 `pnpm exec vitest run packages/contracts/test/c33-identification-review-read.test.ts packages/adapters/test/identification/postgres-risk-identification-read.test.ts apps/web/test/api-client-openapi.test.ts`。
- [x] 2.2 IP-05/IP-06：修复已确认动作可用性及追溯安全说明；运行 `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`，并核对原统一确认通路保持。

## 3. 集成与现场复验

- [x] 3.1 IP-07：对齐制品迁移版本；运行 `pnpm exec vitest run packages/adapters/test/deployment/config-operations.test.ts scripts/deployment/entrypoints.test.mjs`，随后执行 implementation-plan §6 的构建、lint、格式、依赖边界和严格规格命令。
- [x] 3.2 IP-03～IP-07：运行 `pnpm test:browser apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts --workers=1 --retries=0 --output=test-results/visible-functional-regressions`；保存真实失败或通过证据，不以截图存在替代行为结论。
- [x] 3.3 IP-07：经用户确认的备份/停写边界升级合成库并启动兼容 API/Worker，在当前可见 Chrome 复验原四个失败场景、证据读取与已确认按钮；正式命令只经唯一确认提交。实现和现场证据完成，最终核验工件由 verification 阶段生成。

## 4. 接续新评估资料输入缺口

- [x] 4.1 IP-08：按 D-10 补齐资料字段选择、同次确认冻结/启动、初评/重评准备引用与 A0 前驱匹配，扩展相关既有测试并完成最小回归。
- [x] 4.2 IP-08：构建并更新合成宿主，在当前可见 Chrome 核对原资料、正式确认新评估，记录真实终态；核对 D-11 正式备份失败原因和实际结果，完成对应工程检查，最终核验工件随 3.3 收口。

- [x] 4.3 IP-09：修复父图阶段标签、已登记阶段状态与结果目录入口，回归并在可见 Chrome 复读本次已完成运行及评分，不新增评估运行。
