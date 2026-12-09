# 执行任务

```mermaid
flowchart TB
    T11["1.1 风险主线分组契约（IP-01）"] --> T12["1.2 处置任务目录按风险主线呈现（IP-02）"]
    T11 --> T13["1.3 风险主线面板（IP-03）"]
    T13 --> T14["1.4 任务工作区分列与面板挂载（IP-04）"]
    T11 --> T21["2.1 待办四来源并列与风险主线标识（IP-05）"]
    T12 --> T31["3.1 分组与分列单元断言（IP-06）"]
    T14 --> T31
    T21 --> T32["3.2 单元回归（IP-06）"]
    T31 --> T32
    T32 --> T33["3.3 规格校验"]
    T32 --> T41["4.1 处置域浏览器规格（IP-07）"]
    T32 --> T42["4.2 待办浏览器规格（IP-07）"]
    T41 --> T51["5.1 整体整合核对"]
    T42 --> T51
    T51 --> T52["5.2 完成 delivery.md"]
```

## 1. 风险主线聚合呈现

- [x] 1.1 在 `apps/web/src/pages/responseShared.tsx` 落地风险主线契约（IP-01）：新增风险主线键（kind + entityId + versionId）、只作用于当前页的分组函数与措施状态／最新风险等级的字段标签常量；既有七类关系、八环步骤、记录种类与规范地址语义保持不变。验证：`pnpm typecheck`、`pnpm lint`。
- [x] 1.2 在 `apps/web/src/pages/ResponseTasksPage.tsx` 把目录改为按风险主线分组的呈现（IP-02）：主标题「处置任务」与「预警／处置任务」二级入口不变；每条主线给出风险输入摘要、空间范围与该主线下的任务条目，每条任务保留自身精确引用、措施状态与关联预警计数；筛选与续页沿用既有目录读面与页内口径。验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。
- [x] 1.3 新增 `apps/web/src/pages/ResponseRiskMainlineSection.tsx` 风险主线面板（IP-03）：按 `riskInput` 精确引用分别读取同风险任务、同风险已登记预警与该风险输入最新已登记评估记录；三段独立呈现、独立失败；等级取自评估记录冻结的 `matrixPlot` 并用既有 `RiskBadge` 呈现，不重算、不跨来源合并计数、不产生写命令。验证：`pnpm typecheck`、`pnpm lint`。
- [x] 1.4 在 `apps/web/src/pages/WarningTaskPage.tsx` 把措施状态与最新风险等级分列（IP-04）：任务概览卡新增独立的「最新风险等级」行，不可读时该行单独收口，措施状态、八环导航、子记录三键与关闭确认流程不变；概览卡下方挂载 1.3 的风险主线面板。验证：`pnpm typecheck`、`pnpm lint`。

## 2. 待办聚合呈现

- [x] 2.1 在 `apps/web/src/shell/dock/TodoPanel.tsx` 调整待办呈现（IP-05）：四来源仍按两个语义组并列并各自独立授权、独立计数、独立分页与独立失败，保留全部 `data-todo-*` 属性且不给出跨来源合计；条目补风险主线标识；warnings 与 recommendations 两个来源的详情链接改用 `buildResponseWorkspacePath` 构造的规范承载地址并保留精确版本，等级标识只按原配置身份显示。验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`。

## 3. 单元测试与规格校验

- [x] 3.1 新增 `apps/web/test/response-risk-mainline.test.ts`（IP-06）：断言风险主线键区分、分组保留每个任务自身引用与状态、不合并不同风险输入、组内计数不被相加、措施状态与最新风险等级取自各自来源。验证：`pnpm test apps/web/test/response-risk-mainline.test.ts`。
- [x] 3.2 回归既有 Web 单元测试，确认处置域与待办的既有行为断言仍成立（IP-06）。验证：`pnpm test apps/web/test`。
- [x] 3.3 校验规格与工件结构，确认两份 delta 与已归档主规格一致（IP-01～IP-05 的规格落点）。验证：`pnpm openspec:validate`。

## 4. 浏览器验收

- [ ] 4.1 修订 `apps/web/test/browser/assessment-warning-response.spec.ts` 的处置域断言（IP-07）：覆盖风险主线分组、措施状态与最新风险等级分列、等级不可读的独立收口，并保留既有主标题、二级入口与深链断言。验证：`pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts`。
- [ ] 4.2 修订 `apps/web/test/browser/search-dock.spec.ts` 的待办断言（IP-07）：覆盖四来源并列且不合并计数、处置类条目的风险主线标识与规范承载链接，并保留全部 `data-todo-*` 断言。验证：`pnpm test:browser apps/web/test/browser/search-dock.spec.ts`。
- [ ] 4.3 回归既有处置闭环浏览器规格，确认确认、关闭、八环关系与子记录定位行为未变（IP-07）。验证：`pnpm test:browser apps/web/test/browser/risk-level-response-verification.spec.ts`。

## 5. 整合与交付

- [x] 5.1 按本变更完成判据整体核对处置域与待办行为，确认未引入范围条之外的上下文写入入口、未新增服务端能力、未出现伪造等级、合并状态或占位标签（IP-01～IP-07）。验证：`pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm test apps/web/test`、`pnpm openspec:validate`。
- [x] 5.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

- 当前状态：1.1～3.3 与 5.1～5.2 已完成并勾选；实现范围、验证结果与偏离见 `delivery.md`。
- 未完成：4.1～4.3 浏览器验收因本机无真实 PostgreSQL／Docker／xdotool 宿主保持未勾选，已在 `delivery.md` 记为 BLOCKED。
- 下一步：由具备真实 PostgreSQL、正式构建与 HTTPS 会话的实机阶段执行三项浏览器规格并据实回填结果。
- 相关文件：`openspec/changes/simplify-05-response-by-risk/` 下的 proposal、investigation、specs、design、implementation-plan、delivery 与本文件。
- 升级条件见 `design.md` 的 D-12 与 `implementation-plan.md` 第 7 节；浏览器宿主不可用时相关任务保持未完成并如实记录，不得以静态通过替代。
