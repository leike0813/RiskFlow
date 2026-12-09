# 执行任务

```mermaid
flowchart LR
    T11["1.1 范围只读读面"] --> T12["1.2 工序与批次收窄"]
    T11 --> T13["1.3 评估单元如实呈现"]
    T12 --> T21["2.1 批次列表"]
    T12 --> T22["2.2 批次选择联动"]
    T21 --> T22
    T22 --> T23["2.3 风险卡片"]
    T13 --> T31["3.1 详情抽屉与正文共享"]
    T23 --> T31
    T31 --> T32["3.2 依据抽屉"]
    T23 --> T33["3.3 内部编号辅助详情"]
    T32 --> T34["3.4 简洁模式分层"]
    T33 --> T34
    T13 --> T41["4.1 单元与组件测试"]
    T34 --> T41
    T41 --> T42["4.2 浏览器规格修订"]
    T42 --> T43["4.3 整合核对"]
    T43 --> T44["4.4 delivery 记录"]
```

## 1. 范围读面与清单收窄

- [x] 1.1 实施 IP-01：新增 `pages/identification/ScopedIdentificationPage.tsx` 并让 `RiskRecordListPage.tsx` 承载它，读面只读 `useEngineering().context` 的工程、评估单元与本次工序，删除页面内工序节点下拉与工序选项收集，保留验收方式筛选与既有七态；完成依据为页面上没有工程、评估单元或工序选择器且上下文变化后重新读取。验证：`pnpm typecheck && pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 1.2 实施 IP-02：清单请求条件只用读面支持的 `processNodeId`（来自上下文）与 `identificationRunRef`（来自批次选择），条件变化即回到首屏并清空旧游标；完成依据为请求参数与批次、工序一一对应且不出现未支持的过滤条件。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 1.3 实施 IP-03：把当前评估单元呈现为阅读范围并显式说明记录清单未按该单元收窄，不新增空间范围请求参数、不做客户端按单元归组；完成依据为请求参数不含空间范围且界面不作已收窄表述。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。

## 2. 批次与风险卡片

- [x] 2.1 实施 IP-04：新增 `components/HistoryBatchList.tsx`，经 `listIdentificationRuns` 有界读取批次并区分本次批次与历史批次，字段沿 S01 D-14 契约并追加 `currentRef`；完成依据为批次条目只来自运行目录读面且状态与阶段沿既有标签。验证：`pnpm typecheck && pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 2.2 实施 IP-05：批次选择为页面局部状态，选中后清单按该批次引用收窄，切换批次回到首屏，不写 URL、不写范围上下文、不触发重算；完成依据为切换批次后范围条状态不变且请求带所选批次引用。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 2.3 实施 IP-06：新增 `components/RiskCard.tsx`，按业务摘要、工序、验收方式、置信度与当前效力呈现，`level` 传 `undefined` 且不由前端推算等级；完成依据为首列是业务事实、内部标识不作主标题。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。

## 3. 抽屉、依据与辅助详情

- [x] 3.1 实施 IP-07：新增 `components/RiskDetailDrawer.tsx`，把 `RiskDetailPage.tsx` 的识别侧正文抽成共享组件供抽屉与详情页共用，抽屉按精确引用读取、给出精确地址链接、关闭后归还焦点到原卡片；完成依据为抽屉正文与详情页同源且评估域下游目录仍只在详情页。验证：`pnpm typecheck && pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 3.2 实施 IP-08：从 `EvidenceDrawer.tsx` 抽出并导出 `useEvidenceAccess(target)`，既有证据抽屉与新增 `components/ExcerptDrawer.tsx` 共用同一读取与三态；完成依据为无授权只呈现定位摘要与固定脱敏提示且任何情况不呈现段正文原文。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 3.3 实施 IP-09：把内部编号、精确版本与工序节点标识收进 `TechnicalDetails` 与 `ViewDisclosure`，可复制且不改变精确链接指向；完成依据为业务标题与首列不出现内部标识。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [x] 3.4 实施 IP-10：简洁视图保留清单、批次列表与详情入口可达，被隐藏的内部编号与版本保留在辅助详情，历史与已取代状态不折叠消失；完成依据为简洁模式下范围读面与批次切换仍可用。验证：`pnpm test apps/web/test/identification-scope.test.tsx apps/web/test/view-mode.test.tsx`。

## 4. 测试、整合与交付

- [x] 4.1 实施 IP-11：新增 `apps/web/test/identification-scope.test.tsx` 覆盖范围只读、工序与批次收窄、评估单元如实呈现、本次与历史分组、批次选择、抽屉开关与焦点归还、依据抽屉两态，并复核 `business-routes.test.ts` 与 `ssr-shells.test.tsx` 断言不变；完成依据为断言只覆盖稳定可观察行为且既有地址与壳层断言未失效。验证：`pnpm test apps/web/test/identification-scope.test.tsx apps/web/test/business-routes.test.ts apps/web/test/ssr-shells.test.tsx`。
- [ ] 4.2 实施 IP-12：修订 `apps/web/test/browser/identification-review.spec.ts` 的工序筛选与行点击用例为范围收窄与侧滑抽屉行为，新增批次分组、依据脱敏与返回原位用例，保留既有失败关闭与版本切换用例；完成依据为断言与本变更规格一致且零跨 origin 请求。验证：`pnpm test:browser`（需真实 PostgreSQL、正式构建与 HTTPS 会话；宿主不可用或 S01 未落地时保持未完成并由 S08 承接）。
- [x] 4.3 实施 IP-13：按 design D-12 核对升级条件未触发，核对 S01 D-14 固定字段未被改名或删除，确认受保护文件未改动；发现漂移时按 D-12 升级而不是自行补设计。验证：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`。
- [x] 4.4 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：实现已按 IP-01～IP-11 与 IP-13 完成，实际结果与交接背景见 `delivery.md`。剩余项只有任务 4.2（IP-12 浏览器规格实机取证）：`apps/web/test/browser/identification-review.spec.ts` 已按本变更规格修订，但 `pnpm test:browser` 需要真实 PostgreSQL、正式构建与 HTTPS 会话，本机无容器运行时与 Docker/xdotool，无法执行，因此保持未完成并按约定交 S08 承接。其余任务已按实际证据勾选。
