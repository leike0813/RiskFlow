## Context

基线 335aa025。父游标已有 reassessmentEntry，子入口身份派生需要该事实。

## Decisions

IP-01 在 apps/worker/src/risk-flow/runtime.ts 的 resume 恢复上下文沿用 cursorBefore.reassessmentEntry，保留原身份比对。扩展 apps/worker/test/risk-flow/runtime.test.ts 的 D131 完成通知场景。用真实新重评核对同一子运行推进。

## Risks

不重开已失败的旧运行。历史入口缺失不推测前驱。
