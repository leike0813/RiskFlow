## 1. 公共契约与发布准则

- [x] 1.1 IP-01：扩展评分、Agent、复核和评估公共契约；运行 pnpm exec vitest run packages/contracts/test。
- [x] 1.2 IP-02：治理、冲突与兼容校验保留判断准则；运行 pnpm exec vitest run packages/core/test/scoring-rules packages/core/test/assessment-config。

## 2. 评分任务与证据

- [x] 2.1 IP-03：实现冻结上下文、候选、真实任务、复核修订与接受；运行评分及 review-audit 定向测试。
- [x] 2.2 IP-04：实现评估证据有界正文读取和补充资料冻结；运行工程数据及评估来源权限测试。

## 3. 确定性终态与执行

- [x] 3.1 IP-05：仅接受完整评分集后计算及入库，重放和预测保持边界；运行 pnpm exec vitest run packages/core/test/risk-assessment packages/adapters/test/risk-assessment packages/adapters/test/response-lifecycle。
- [x] 3.2 IP-06：生产组合、任务注册、A3 等待和事件恢复；运行 pnpm exec vitest run apps/worker/test/assessment scripts/deployment。

## 4. 业务界面与追溯

- [x] 4.1 IP-07：完成评分证据、复核、改判、正式记录和导出联动；运行评估及复核浏览器测试。

## 5. 验收与说明

- [x] 5.1 IP-08：完成真实 MiniMax/可见浏览器验收、预算耗时、AGENTS 与说明同步；pnpm typecheck、pnpm build、change strict 校验通过，真实语义证据不足不得勾选。
