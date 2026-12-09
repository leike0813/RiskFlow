# 执行任务

```mermaid
flowchart LR
    T11["1.1 范围绑定与范围化候选"] --> T12["1.2 缺项说明区"]
    T11 --> T13["1.3 并列区"]
    T11 --> T14["1.4 评估批次列表"]
    T12 --> T21["2.1 启动表单范围接线"]
    T13 --> T22["2.2 重评预填"]
    T14 --> T22
    T21 --> T23["2.3 补充证据引用核对"]
    T21 --> T24["2.4 补充准备辅助输入"]
    T12 --> T41["4.1 整合核对"]
    T13 --> T41
    T14 --> T41
    T22 --> T41
    T23 --> T41
    T24 --> T41
    T11 --> T31["3.1 单元与组件测试"]
    T12 --> T31
    T13 --> T31
    T14 --> T31
    T22 --> T31
    T24 --> T31
    T31 --> T32["3.2 浏览器规格修订"]
    T32 --> T41
    T41 --> T42["4.2 delivery 记录"]
```

## 1. 范围化评估页

- [x] 1.1 实施 IP-01：把待评估页与启动表单的候选目录改为两类风险输入都携带同一 `spatialScopeRef`，区分「当前页条目」与「范围内总量」两种口径，当页无范围内条目但仍有游标时保留续页入口；完成依据为范围外候选不进入当前页、缺项区与并列区尚未接线时页面仍可读。验证：`pnpm typecheck && pnpm test apps/web/test/routing-context-actions.test.ts apps/web/test/ssr-shells.test.tsx`。
- [x] 1.2 实施 IP-02：新增 `apps/web/src/components/MissingItemsNotice.tsx`（按 S01 D-14 契约实现 `kinds`／`state`），在待评估页接入缺项读区，标签映射集中到 `assessmentShared.tsx`；完成依据为缺项区只出现既有读面返回的种类、无缺项时不渲染该区、读取失败只在该区闭合。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [x] 1.3 实施 IP-03：新增 `apps/web/src/components/ObservationCompare.tsx`（按 S01 D-14 契约实现 `previous`／`latest`／`state`），在待评估页并列呈现范围内最近一次评估结论与最新未确认预警；完成依据为两侧各自标注自己的冻结版本、等级不落在同一严重度刻度上、任一侧失败不抹掉另一侧正文。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [x] 1.4 实施 IP-04：复用 S03 交付的 `apps/web/src/components/HistoryBatchList.tsx`（按 design「文件变化」「待办边界」与 S01 D-14，S03 已实现该组件，本变更只追加可选字段，不新建第二份），在待评估页接入按范围的评估批次列表；完成依据为批次条目与评估记录目录当前页一一对应、选中进入该记录版本精确详情、无跨读面拼接与客户端重算。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。

## 2. 启动与续办

- [x] 2.1 实施 IP-05：在 `AssessmentStartSection.tsx` 接入范围引用与按种类呈现的缺项区，移除只渲染单一缺项种类的旧文案；完成依据为缺项区复用 `MissingItemsNotice`、缺项为空时不显示、既有范围选择语义与 URL 参数不变。验证：`pnpm typecheck && pnpm test apps/web/test/routing-context-actions.test.ts`。
- [x] 2.2 实施 IP-06：重评入口按精确风险输入预填前驱、原因与监测类变化引用候选，并允许逐项改写或删除；完成依据为预填值均来自已登记事实、未确认不进入提交载荷、改写后旧确认失效、不自动选择最新监测。验证：`pnpm test apps/web/test/routing-context-actions.test.ts`。
- [x] 2.3 实施 IP-07：核对并保持 `AssessmentSourceFields.tsx` 的补充证据引用只取当前空间范围内已登记的资料段；完成依据为空间外资料段不可加入、补充引用带来源版本与段定位、准备冻结载荷结构不变。验证：`pnpm typecheck && pnpm test apps/web/test/routing-context-actions.test.ts`。
- [x] 2.4 实施 IP-08：在 `AssessmentRunPage.tsx` 把补充准备快照的标识与版本标注为已登记辅助输入，并写明例外范围与到期条件；完成依据为提交载荷与既有结构一致、服务端复验不变、例外说明与规格 delta 一致。验证：`pnpm test apps/web/test/routing-context-actions.test.ts`。

## 3. 测试与验收断言

- [x] 3.1 实施 IP-09：修订 `apps/web/test/routing-context-actions.test.ts`、`ssr-shells.test.tsx` 等既有断言，并为范围绑定、缺项区、并列区、批次区与预填补充稳定可观察行为的断言；完成依据为断言按读面返回的结构化事实组织，不断言完整文案、字段顺序或 CSS。验证：`pnpm test apps/web/test`。
- [ ] 3.2 实施 IP-10：修订 `apps/web/test/browser/assessment-warning-response.spec.ts` 的范围绑定、缺项区、并列区与批次区断言，保持零跨 origin 与不请求原型目录的断言；完成依据为断言与新规格一致。验证：`pnpm test:browser`（需真实 PostgreSQL、正式构建与 HTTPS 会话；宿主不可用时保持未完成并由 S08 承接）。

## 4. 整合与交付

- [x] 4.1 实施 IP-11 与 IP-12：确认范围切换后的迟到响应按既有守卫丢弃、页面未新增评估单元或工序选择器，并运行 `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`；完成依据为受保护文件未被修改、design 的跨阶段契约字段未被改写、发现漂移时按 D-10 升级。
- [x] 4.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：任务 1.1～4.2 已完成，实现范围覆盖 IP-01～IP-11；任务 3.2（IP-10 浏览器规格实机取证）因宿主不可用保持未完成，由 S08 承接。执行结果、验证证据与计划外文件记录见 `delivery.md`。后续阶段只引用本 change 的跨阶段契约：并列区两侧各自冻结版本、不得混画严重度；评估批次条目 1:1 对应已登记的评估记录版本，不跨读面拼接。
