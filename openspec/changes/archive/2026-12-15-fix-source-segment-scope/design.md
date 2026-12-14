## Context

基线 1da6b79c。原库中台账已有一段，授权修订后签发上下文已含新来源权限。C11 在登记查询前只查空间身份相等，整工程根身份与业务区段身份不同。

## Goals / Non-Goals

恢复 RI-S13、RI-S14 资料段定位与可理解的失败反馈。保持原始资料、角色与历史授权引用不变。

## Decisions

- D-01 packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts 的读取校验在直接范围不覆盖时复用 C06 workspaceSpatialScopeRefs。授权范围以当前成员和已签发上下文交集为限。按解析出的目标及精确来源再验证，拒绝仅可脱敏访问的来源。保留现有查询、回执、错误类别与事务。
- D-02 apps/web/src/pages/scope/ScopeBindings.tsx 用现有查询状态显示加载、不可访问、失败和空段集，允许重试，切换资料时清除选择。段落选项和保存摘要共用本次返回的段序、页码和文档标题，表格只显示类型与段序。复用确认组件呈现资料及选中工序，保持命令不变。
- D-03 scripts/deployment/entrypoints.test.mjs 复用空白安装已登记的子区段 CSV，在根范围会话查询并读回定位。复跑登记测试和生产 Web 构建，实机检查授权前后两类资料。

## Risks / Trade-offs

仅按当前成员重验可能放宽请求的空间限制。复用授权服务计算的交集，无法解析范围时拒绝。无新依赖、接口、持久化或迁移。
