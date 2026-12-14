## Context

基线 2f8d114b。系统管理读面已有账号、成员、空间。后端对首次登记接受预期版本 none，Web 只允许传已有版本。全局重置将原生对话框外边距及按钮背景清空，开通表单的样式只由其他路由引入。

## Goals / Non-Goals

补齐实机操作员入组，保留用户手动确认。工程名称登记、首次看板引导和后端不在本次范围。

## Decisions

- IP-01 在 AccessPage 和 agentAuditOperations 使用同一成员表单与 revise-membership。新增从当前有效非成员中选账号，默认为操作员，唯一有效根空间可预选，多个范围时手选；已有成员沿用精确版本和原授权。切工程清空草稿。确认展示账号、工程、角色、范围，成功读回。
- IP-02 在 CommandConfirmationDialog 及其 CSS 恢复居中，使用已有确认按钮样式。ProjectOpeningForm 自行引入 ProjectWorkspace.css。确认、影响与回执共用操作摘要，删除 opsShared 中区分不了新增和修订的冗余文案表。
- IP-03 扩展 agent-audit-operations.spec.ts 的系统管理场景，在独立测试库验证提交、取消和成员回读；原验收库只预填待确认选择。

## Risks / Trade-offs

已移除成员仍从原记录修订，避免重复建档。并发冲突沿用服务端拒绝与审计。无名称时确认需给出可区分的工程标识。
