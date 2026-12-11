# 执行任务

```mermaid
flowchart TD
  G1["1 地址表与路由体系<br/>IP-01、IP-02"] --> G2["2 壳层门禁、范围过滤与全部范围开关<br/>IP-03、IP-04"]
  G1 --> G3["3 导航、视图模式与呈现深度<br/>IP-05、IP-06"]
  G1 --> G4["4 简洁视图九页<br/>IP-07～IP-15"]
  G1 --> G5["5 完整视图八页<br/>IP-16～IP-23"]
  G2 --> G4
  G2 --> G5
  G3 --> G4
  G3 --> G5
  G4 --> G6["6 测试改写与回归<br/>IP-24"]
  G5 --> G6
  G6 --> G7["7 页面级实机验收<br/>IP-25"]
  G7 --> G8["8 整合与交付"]
```

## 1. 地址表与路由体系

- [ ] 1.1 新增十七页地址表模块，登记页面身份、页面根地址、页内地址模板、所属视图、门禁类型与导航归属（IP-01）。验证：`pnpm test apps/web/test/business-routes.test.ts`。
- [ ] 1.2 路由注册改为由地址表派生，删除 `applyWebPathAliasV1` 与全部旧别名常量、旧根特判、旧空间区段别名分支与重定向（IP-02）。验证：`pnpm test apps/web/test/business-routes.test.ts`。
- [ ] 1.3 删除被合并、移除或迁址页面的路由种子与页面组件，注销其原地址（IP-02）。验证：`pnpm test apps/web/test/business-routes.test.ts && pnpm typecheck`。

## 2. 壳层门禁、范围过滤与全部范围开关

- [ ] 2.1 壳层按地址表门禁类型判定：四页整页门禁、详情页不门禁，缺工程／缺评估单元／缺本次工序由壳层统一呈现（IP-03）。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [ ] 2.2 业务列表按当前范围三元组过滤并随请求下发范围参数，列表明示所按范围（IP-04）。验证：`pnpm test apps/web/test/routing-context-actions.test.ts`。
- [ ] 2.3 实现「全部范围」只读开关：状态写进地址、不改范围三元组、不解除门禁、写操作先落回具体范围（IP-04）。验证：`pnpm test apps/web/test/routing-context-actions.test.ts && pnpm test apps/web/test/scope-units.test.tsx`。

## 3. 导航、视图模式与呈现深度

- [ ] 3.1 导航条目改为引用页面身份：简洁视图「日常工作」组与范围条下四段阶段导航、完整视图「治理与管理」组七页、系统管理仍为辅助入口（IP-05）。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [ ] 3.2 视图模式只对系统管理员呈现开关，一般用户固定简洁视图，切换不改地址与未提交输入（IP-05）。验证：`pnpm test apps/web/test/view-mode.test.tsx`。
- [ ] 3.3 删除四件旧分层组件与 `theme/simple.css`，迁出 `.view-mode-switch` 与 `.data-table-options` 样式，清除未受控调色板 fallback（IP-06）。验证：`pnpm test apps/web/test/design-system.test.tsx`。

## 4. 简洁视图九页

- [ ] 4.1 S1 工程全局看板：首屏三段、单元×工序矩阵、历史运行区、风险态势摘要并入与工程概览读侧内容（IP-07）。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。
- [ ] 4.2 S2 资料与监测：三址合一到 `/projects/documents`，资料详情、监测序列与接入任务转页内地址，未绑定对象分列标注（IP-08）。验证：`pnpm test apps/web/test/document-workspace.test.tsx`。
- [ ] 4.3 S3 识别：按范围呈现风险记录、批次与任务历史、任务详情与等待项，补按范围启动识别与只读预检入口，检索结果查看迁为识别页深链视图（IP-09）。验证：`pnpm test apps/web/test/identification-scope.test.tsx`。
- [ ] 4.4 S4 评估：缺项、启动与冻结、评分与规则事实提交、运行与续办、记录与重评历史、等级解释（IP-10）。验证：`pnpm test apps/web/test/assessment-scope.test.tsx`。
- [ ] 4.5 S5 处置与预警：预警查看、处置任务与风险主线、执行与反馈登记、偏差与预测、处置建议与校准建议提交入口（IP-11）。验证：`pnpm test apps/web/test/response-risk-mainline.test.ts`。
- [ ] 4.6 S6 风险记录详情：识别侧正文、关联图谱分区与页签内追溯，不门禁并提供「切到该范围」（IP-12）。验证：`pnpm test apps/web/test/trace-inspector.test.tsx`。
- [ ] 4.7 S7 处置任务详情：任务与子记录双引用，子记录页内地址（IP-13）。验证：`pnpm test apps/web/test/response-mainline-paging.test.tsx`。
- [ ] 4.8 S8 报告导出：独立页面，来源固定并显示范围，来源三键不合法整页拒绝（IP-14）。验证：`pnpm test apps/web/test/confirmation.test.ts`。
- [ ] 4.9 S9 助手页：补取消任务提交入口，任务详情为页内地址（IP-15）。验证：`pnpm test apps/web/test/assistant-session.test.tsx`。

## 5. 完整视图八页

- [ ] 5.1 F1 决定队列：独立页 `/decisions` 与页内 `/decisions/:submissionId`，四类审批点分组、行多选与逐项批量、退回必填理由、预警确认单独成组（IP-16）。验证：`pnpm test apps/web/test/confirmation.test.ts`。
- [ ] 5.2 F2 机理与规则治理：九个二级入口、四个只读目录与工序模型目录，不注册已知别名（IP-17）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [ ] 5.3 F3 成员与授权：地址沿用，入口归治理与管理组（IP-18）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [ ] 5.4 F4 审计与追溯：台账行内核对与独立台账筛选，报告导出为独立页面，旧运行地址不再解析（IP-19）。验证：`pnpm test apps/web/test/governance-groups.test.ts`。
- [ ] 5.5 F5 风险详情与追溯：`/trace/:recordId` 同屏八段，简洁视图不呈现同屏检查器（IP-20）。验证：`pnpm test apps/web/test/trace-inspector.test.tsx`。
- [ ] 5.6 F6 工程准备：根 `/scope` 与页内 `/scope/context`、`/scope/rules`、`/scope/adoption`，承载单元与工序、工程业务事实与空间范围、工程规则编制、公共资料采用（IP-21）。验证：`pnpm test apps/web/test/scope-units.test.tsx && pnpm test apps/web/test/project-rule-compilation.test.tsx`。
- [ ] 5.7 F7 质量评估摘要：地址 `/assessment/quality` 沿用，入口归治理与管理组（IP-22）。验证：`pnpm test apps/web/test/quality.test.tsx`。
- [ ] 5.8 F8 系统管理：根 `/ops`、五个导航项与公共资料维护分区、工作流停用与回滚入口、备份与恢复整族移除、数据来源只呈现部署级连接定义事实（IP-23）。验证：`pnpm test apps/web/test/ssr-shells.test.tsx`。

## 6. 测试改写与回归

- [ ] 6.1 改写固化旧地址与旧页面集合的既有断言，含 `routing-context-actions.test.ts:566-760`、`scope-units.test.tsx:252-266`、`business-routes.test.ts:57-81`、`ssr-shells.test.tsx:992` 与 `apps/web/test/browser/**` 多处（IP-24）。验证：`pnpm test`。
- [ ] 6.2 新增地址表、门禁、全部范围开关、视图模式可见性与旧组件移除的断言（IP-24）。验证：`pnpm test`。
- [ ] 6.3 全量回归与静态检查（IP-24）。验证：`pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm openspec:validate`。

## 7. 页面级实机验收

- [ ] 7.1 新增 `apps/web/test/browser/page-migration.spec.ts` 并逐页执行十七页实机验收，旧地址、退役入口与四件旧分层组件的移除同样取证（IP-25）。验证：`pnpm test:browser apps/web/test/browser/page-migration.spec.ts`。
- [ ] 7.2 新增 `apps/web/test/browser/page-migration-native-zoom.mjs` 并在三种桌面外窗口的 100%／200% 原生缩放下取证（IP-25）。验证：`xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/page-migration-native-zoom.mjs`。
- [ ] 7.3 完成验收记录：浏览器版本、命令、场景、终态、失败 trace 与未覆盖项；宿主不可用的检查保持未完成并记录阻塞原因（IP-25）。验证：`pnpm test:browser`。

## 8. 整合与交付

- [ ] 8.1 按影响核对整体行为：十七页可达、门禁与开关语义、视图模式可见性、五处补齐入口可提交真实命令、退役三族与旧地址不再存在；必要时完成范围内修复与回归。验证：`pnpm build && pnpm typecheck && pnpm lint && pnpm test && pnpm openspec:validate`。
- [ ] 8.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 共享文件与串行点

- `apps/web/src/app/routes.ts`、`business-routes.ts`、`App.tsx` 由任务组 1 与 2 串行修改，组 1 先落地地址表与注册表派生，组 2 再改门禁与地址参数。
- `apps/web/src/shell/AppShell.tsx`、`navigation.ts`、`NavGroups.tsx` 由任务组 3 统一修改，组 4 与组 5 只消费其导出的条目与页面身份。
- 页面组件按页面分文件，任务组 4 与 5 的各任务可并行；同一页面的样式与组件由该任务独占。
- `apps/web/test/**` 的断言改写统一由任务组 6 执行，任务组 4 与 5 只提供可观察行为说明。
- 验收脚本与验收记录由任务组 7 独占，任务组 8 不改写验收证据。

## 续做入口

- 当前下一步：任务 1.1（新增十七页地址表模块）。前置是 `02`–`05` 已归档并提供命令与读面。
- 相关文件：`openspec/changes/06-migrate-pages-to-new-paradigm/`（proposal、investigation、specs、design、implementation-plan、tasks）。
- 相关命令：`openspec validate 06-migrate-pages-to-new-paradigm --strict --no-interactive`、`pnpm test`、`pnpm test:browser`。
- 执行后的结果与交接背景写入本 change 的 `delivery.md`。
