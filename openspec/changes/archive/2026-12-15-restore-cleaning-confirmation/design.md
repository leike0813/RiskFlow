## Context

基线 4f91a00b。RI-S13、RI-S14 资料清洗准备，RA 不变。现场已确认 Web 只在组件内存保存任务。

## Goals / Non-Goals

恢复本人待确认任务，免去重复清洗。保持人工确认、原审计与幂等事务，不新增任务历史页、凭据缓存或轮询。

## Decisions

- D-01 IP-01 在 packages/contracts/src/engineering-workspace/source-processing.ts 增加 cleaning.preparationTaskRef 可选精确引用。packages/adapters/src/engineering-data/context-source/source-processing.ts 在既有资料读取授权、最新解析成功且策略已配置后调用 packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts 的单项查询。scripts/deployment/start.mjs 接通治理准备及完整部署已有清洗存储。只读本人、同工程、相同策略与转换、仅当前一份来源的最近完成结果，已形成快照则不返回。沿原查询错误出口，不改命令。
- D-02 IP-02 在 apps/web/src/pages/project/SourceProcessingActions.tsx 按查询结果和冻结权限恢复原确认按钮，启动后可刷新，未读到正式结果不据本地引用宣告可完成。复用现有确认器和完成命令。
- D-03 IP-01 在 packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts 的新命令续办用例核对原任务、主体隔离与快照生成后撤下入口。IP-02 复用资料页测试与当前 Chrome 验证。

## Risks / Trade-offs

客户端与 API 使用同版契约。单份入口不替代多资料任务。只恢复待确认的结果，最终资格由完成命令复验。
