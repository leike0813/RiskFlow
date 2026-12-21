## Context

基线 910dca5f。原事件重现 WORKFLOW_EVENT_SCOPE_UNPROVEN，I9 读取工作计划失败。相邻投影不从风险记录展开至预警。

## Goals / Non-Goals

保留当前操作者、现有权限复验、原运行和审计。无新接口、迁移或依赖，不重写既有审批和终态。

## Decisions

IP-01 scripts/deployment/start.mjs 在审批与入库事件中按登记状态或输入快照取得原范围，沿当前操作者授权运行。scripts/deployment/entrypoints.test.mjs 验证。IP-02 apps/web/src/pages 下 WarningDetailPage.tsx、InspectorPanel.tsx、traceChain.tsx 按评估精确引用查询并匹配本次预警，AssessmentRecordPage.tsx 无名时显示参与维度与序号。apps/web/test/trace-inspector.test.tsx 核验版本隔离。artifacts/acceptance-2026-12-21/README.md 记录回归。

## Risks / Trade-offs

无权或运行不匹配不推进。历史配置缺名时不借用新版本名称。
