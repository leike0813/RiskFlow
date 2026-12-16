## Context

基线 c64b73b9。操作员在 I7 成功送审后，I8 请求 review-audit.trace 即被拒绝。单独复验 accept-groups 也被拒绝。

## Decisions

IP-01 在 apps/worker/src/identification/graph/graph.ts、packages/core/src/identification/candidate-finalization/service.ts、packages/adapters/src/review-audit/postgres-review-audit-adapter.ts 使用 risk-identification.run-read 核对单组决定，包括重路由和撤回后重提。完整审计与审批人待处理读取不动。

IP-02 在 packages/contracts/src/ports/index.ts 将 accept-groups 绑定启动识别动作，扩展 packages/contracts/test/approval-contracts.test.ts 的已有动作和决定校验。HTTP 与图共用同一决定核对逻辑。复用现有图、候选、审批 PostgreSQL 回归及合成演练。

IP-03 实机同时复现管理员恢复原上下文被判漂移。packages/core/src/identification/context/service.ts 去掉模型上下文创建人等于调用者的多余条件，保留当前调用者核验、工作项和引用核对、工件授权与规则依据校验。packages/core/test/identification/context.test.ts 在现有读取用例增加获权的另一位读取者。

IP-04 隔离运行 486cd903 的修订产生新路线，但已决集合不变，两个 I8 操作共用标识导致冲突。apps/worker/src/identification/graph/graph.ts 将路线与决定集合一起用于既有命令身份。apps/worker/test/identification/graph/runtime.test.ts 验证修订后仍需等待另一组的场景。

## Risks

操作员能触发既有决定的入库。不得以提交代替决定，不接受缺失、伪造或跨版本决定，不给操作员增加审计、批准、退回能力。失败运行保留。
