## Context

基线 efc377db。工作台默认选第一页首项，侧栏和工作台共享单页读取。排序由适配器实现。

## Goals / Non-Goals

在原分页上限内找到近期任务，保留历史入口与失败技术详情。任务执行、取消、结果和权限不变。

## Decisions

1. PostgreSQL 列表按创建时间和标识双降序，翻页按相同复合键，排序纳入原游标绑定。原页大小、筛选、截止时点及授权不变。原升序游标需重新读取首页。
2. 手动刷新回到首屏，不改精确选择和定时刷新。侧栏、工作台、会话、详情标题和任务内容共用本地时间格式。简洁模式首屏保留可展开的冻结输入版本，完整模式可核查原错误码。失败原因给出已知含义，未知仅说明未完成，不猜测原因。
3. 调整 packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts、packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts、apps/web/src/agent/AgentTaskProvider.tsx、apps/web/src/agent/agentShared.tsx、apps/web/src/agent/AgentDock.tsx、apps/web/src/agent/AssistantSession.tsx、apps/web/src/agent/AgentTaskContent.tsx、apps/web/src/pages/AgentWorkbenchPage.tsx、apps/web/src/pages/AgentTaskDetailPage.tsx。扩展既有 PostgreSQL 测试，运行会话、外壳测试，生产构建后在本批 27 条记录上检查首尾页和失败详情。

## Risks / Trade-offs

切换版本后浏览器需要刷新以清空旧游标。历史记录保留原始时间和审计标识。
