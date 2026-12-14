## Context

c9ab8c18 的首道工序要求系统先发布工序种类，广白案例只有现场工序名称。基础宿主漏接 unitMaintenance，未请求具体授权空间时整工程成员仅得到根范围。

## Goals / Non-Goals

让项目管理员从空白工程登记区段与工序。保留已有分类与校验、成员边界、确认、历史版本及审计。不自动发布知识或绑定泛化节点。

## Decisions

- IP-01 在 contracts/ports 的工序定义允许省略 kindRef。unit-maintenance.ts 仅对提供的版本查现行发布；非空 JSON 对象列用空对象表示未分类，postgres-engineering-context-source-registry.ts 在查询时只省略该空对象对应的字段。旧行不变。基础 start.mjs 使用已有 contextSource.unitMaintenance。
- IP-02 SpatialScopeUnits.tsx 将所选授权空间的真实引用传给 ScopeBindings.tsx，unitMaintenance.ts 在请求信封中带上授权空间，业务载荷仍传独立区段修订。未取得授权范围时不写。新增工序用已有表单样式，名称、归属（默认工程，可选仅本区段）、理由与缺项同组，种类有选项时可选。新建与维护分开输入，同一套缺项解析；确认框显示登记对象。保留后台权限复验。
- IP-03 扩展 engineering-workspace.spec.ts、相关单测，在独立库通过真实浏览器检查未选分类的登记、缺项与修订读回，覆盖已分类和无效分类。真实验收库只预览。

## Risks / Trade-offs

旧读端要求 kindRef，需与服务一起更新。不得将已选但过期的种类吞掉。工序业务生效时间沿用登记时刻。
