## Context

基线 7b81e140。整工程角色的当前授权包含根范围。监测目录把历次业务修订当授权树，观测读面又要求授权直接列出目标区段。两者都会漏掉首层业务区段。

## Goals / Non-Goals

恢复已获授权的监测读回，防止单元绑定扩大权限。保留现有来源资格、审计和当前安全上下文，不改写历史。

## Decisions

- D-01 在 packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts 删除业务父子推导，使用已有 workspaceVisibility 对序列范围过滤，复用同一单元谓词。按当前修订分页，只汇总页内序列批次及最近快照。详情按精确修订。
- D-02 在同层 monitoring/series-observations-reader.ts 与 postgres-monitoring-store.ts 以同一可见性读取序列定义和实际观测，按目标区段及基准来源复验。复用 scripts/deployment/entrypoints.test.mjs 空白安装用例，覆盖根授权与无业务父级的子区段。
- D-03 运行目录、监测持久化及部署回归，重载生产角色，在 07 原工程读取 32 条序列和精确样本。验收材料归 07。

## Risks / Trade-offs

只按当前成员授权可能扩大已收窄的上下文。复用现有可见性谓词，保留请求范围、单元与来源校验。无新依赖或持久化变动。
