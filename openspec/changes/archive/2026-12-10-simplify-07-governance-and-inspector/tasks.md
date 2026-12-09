# 执行任务

```mermaid
flowchart LR
    T11["1.1 治理分组事实源"] --> T12["1.2 知识共享派生"]
    T12 --> T13["1.3 九个治理页入口条"]
    T12 --> T14["1.4 治理根三组索引"]
    T12 --> T15["1.5 审计与报告页入口条"]
    T12 --> T16["1.6 成员与账号权限页入口条"]
    T11 --> T21["2.1 追溯链单一构造点"]
    T21 --> T22["2.2 页签内追溯改用构造点"]
    T21 --> T23["2.3 同屏检查器组件"]
    T22 --> T24["2.4 风险详情挂载检查器"]
    T23 --> T24
    T23 --> T25["2.5 处置页挂载检查器"]
    T13 --> T31["3.1 分组单元与组件测试"]
    T15 --> T31
    T25 --> T32["3.2 检查器单元与组件测试"]
    T31 --> T33["3.3 浏览器规格修订"]
    T32 --> T33
    T33 --> T34["3.4 整合核对"]
    T34 --> T41["4.1 delivery 记录"]
```

## 1. 治理归组

- [x] 1.1 实施 IP-01：新增 `apps/web/src/pages/governanceGroups.tsx`，登记三个治理组（机理与规则治理、成员与授权、审计与追溯）的组根与组内入口（routeId、标签、规范地址、上下文语义），并实现只渲染不读写的 `GovernanceGroupNav`；完成依据为三个组根地址与 S01 的导航条目与路由契约表一致、组内入口按组归属且系统级入口不带工程选择器。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 1.2 实施 IP-02：把 `knowledgeShared.tsx` 的 `KNOWLEDGE_ROUTE_TITLES_V1` 与入口清单改为从分组事实源派生，删除重复的地址与文案定义；完成依据为导出名与字面量类型不变、仓库内不再有第二份治理入口地址定义。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 1.3 实施 IP-03：九个治理页的入口条改用本组入口条（含原本不渲染页签条的检索结果页，在其标题块之后补同一条入口条）；完成依据为九个页面呈现同一份机理与规则治理组入口、各自的目录、精确选择、版本与证据语义不变。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 1.4 实施 IP-04：治理根改为三组工作区索引，去掉重复的知识页签条、知识承载卡与计数，保留当前版本概览；完成依据为三个组分区列出各组根与组内入口、无权区域不披露条目数量。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 1.5 实施 IP-05：审计页与报告页的入口条改挂审计与追溯组，移除知识组入口条；完成依据为两页只呈现本组两个承载、审计筛选与续页、报告预览与确认下载语义不变。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 1.6 实施 IP-06：成员页与账号与权限页在既有族导航之上补本组入口条；完成依据为两页呈现成员与授权组入口、账号与权限入口不带工程选择器、成员修订命令与系统管理员身份判定不变。验证：`pnpm typecheck && pnpm test apps/web/test/governance-groups.test.ts`。

## 2. 同屏追溯检查器

- [x] 2.1 实施 IP-07：新增 `apps/web/src/pages/traceChain.ts`，把链边读取与八个环节拼装从页签内追溯组件移出为 `useRiskTraceChain` 与 `TraceChainNodeV1`；完成依据为环节顺序、链边判定规则、投影查询参数与缺席语义与迁移前一致。验证：`pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 2.2 实施 IP-08：`RiskTraceSection.tsx` 改用共享构造点，保留既有 props、卡片结构、说明文案与技术详情；完成依据为页签内追溯的地址、状态与重试语义不变、页面上不出现第二套链事实。验证：`pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 2.3 实施 IP-09：新增 `apps/web/src/pages/InspectorPanel.tsx`，props 为 `subject`、`chain`、`state`，根节点承载 `data-region-kind="inspector"`；完成依据为按固定八环节顺序渲染、未成立环节按既有结果说明缺席、组件不发起任何读取。验证：`pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 2.4 实施 IP-10：风险详情在完整模式渲染检查器并隐藏页签内追溯页签，简洁模式保持现状；完成依据为完整模式同屏可见、`tab=trace` 地址与状态不变、模式切换不改工程与精确引用。验证：`pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx`。
- [x] 2.5 实施 IP-11：处置页在完整模式基于其已读到的记录正文渲染检查器，简洁模式不渲染，既有精确引用清单保留；完成依据为检查器与宿主正文独立状态、预警确认与通知登记语义不变。验证：`pnpm typecheck && pnpm test apps/web/test/trace-inspector.test.tsx`。

## 3. 测试与整合

- [x] 3.1 实施 IP-12：新增 `apps/web/test/governance-groups.test.ts`，覆盖三组根地址、组内入口归属与上下文语义、派生标题与入口清单一致、组内入口条渲染归属、组间拒权与故障互不阻断；完成依据为断言只覆盖结构化字段与稳定属性，不断言完整文案或字段顺序。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [x] 3.2 实施 IP-13：新增 `apps/web/test/trace-inspector.test.tsx`，覆盖完整与简洁两种模式的挂载差异、环节顺序、未成立环节缺席、检查器失败不清空宿主正文；完成依据为断言不锁定内部实现细节。验证：`pnpm test apps/web/test/trace-inspector.test.tsx`。
- [ ] 3.3 实施 IP-14：修订 `apps/web/test/browser/engineering-workspace.spec.ts`、`apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/browser/read-only.spec.ts` 的入口条归属与检查器断言，保留 `read-only.spec.ts` 的导航宽度、停靠宽度与零跨 origin 断言；完成依据为断言按分组事实源计算而不写死条目数量。验证：`pnpm test:browser`（需真实 PostgreSQL、正式构建与 HTTPS 会话；宿主不可用时保持未完成并如实记录，不在 S08 验收范围）。
  - 状态：BLOCKED（断言已按分组事实源修订，规格可正常加载并收集到 105 条用例；本机无 Docker／PostgreSQL／xdotool 宿主，`pnpm test:browser` 不可运行，故本项保持未勾选，不以静态通过替代）。
  - 计划外补改：`apps/web/test/browser/identification-review.spec.ts`——完整模式隐藏页签内追溯页签后，既有「点击追溯链页签」断言失效，改为按正文既有「查看端到端追溯链」链接进入同一永久地址，并断言完整模式下该地址仍同屏呈现检查器（主调度复核后修订）。
- [x] 3.4 整合核对：确认受保护文件未被修改，S01 的导航条目与路由契约表、共享组件 props 与区域种类引用仍一致，运行 `pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`；发现漂移时按 design 的 D-13 升级。验证：`pnpm typecheck && pnpm lint && pnpm format:check && pnpm openspec:validate`。

## 4. 整合与交付

- [x] 4.1 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前状态：任务 1.1～3.2、3.4、4.1 已完成并勾选；3.3 只修订断言，因本机无浏览器验收宿主保持未完成并记为 BLOCKED。实现结果、与施工图的偏差、计划外文件与验证证据见 `delivery.md`；主调度可在归档前据此同步主规格。
