# 执行任务

本件只跟踪顺序与完成状态；代码施工图、现有符号与验证证据见 [implementation-plan.md](implementation-plan.md)，技术决策见 [design.md](design.md)。

契约层改动会让全仓类型检查失败：第 1 组完成后 `pnpm typecheck` 预期不通过，直到第 2～4 组全部落地。第 1 组只以 `packages/contracts` 自身的测试验收，不把全仓类型检查当作本组门禁。

```mermaid
flowchart LR
  T11["1.1 动作与角色枚举"] --> T12["1.2 分支到动作表"]
  T12 --> T13["1.3 授权上下文与入口呈现契约"]
  T13 --> T21["2.1 策略 v8 与平表"]
  T21 --> T22["2.2 判权与来源裁剪"]
  T13 --> T23["2.3 授权范围摘要"]
  T22 --> T31["3.1 适配器判权与入口呈现"]
  T21 --> T32["3.2 成员单角色与迁移"]
  T21 --> T33["3.3 助手写命令判权"]
  T31 --> T41["4.1 API 边缘"]
  T31 --> T42["4.2 前端动作来源"]
  T42 --> T43["4.3 权限态分离"]
  T12 --> T51["5.1 契约镜像"]
  T23 --> T61["6.1 规格与回归核对"]
  T32 --> T61
  T33 --> T61
  T34["3.4 记录读与目录读口径"] --> T61
  T41 --> T61
  T43 --> T61
  T51 --> T61
  T61 --> T62["6.2 delivery"]
```

## 1. 契约层：动作、角色、分支到动作表与授权上下文

- [x] 1.1 按 IP-01 在 `packages/contracts/src/vocabulary/index.ts` 导出 27 个动作、两个工程角色与系统级授予常量，`PresetRoleV1` 保留为历史角色名。验证：`pnpm exec vitest run packages/contracts/test`。
- [x] 1.2 按 IP-02 在 `packages/contracts/src/ports/index.ts` 删除能力位枚举与 `MODULE_BRANCH_CAPABILITY_V1`，新增 `MODULE_BRANCH_ACTION_V1`，分支标识保持不变。验证：`pnpm exec vitest run packages/contracts/test`；断言 84 条分支各有动作数组且无能力位残留。与 1.3 同文件，串行执行。
- [x] 1.3 按 IP-05 与 IP-07 的契约前置，在 `packages/contracts/src/ports/index.ts` 新增授权上下文 V2 与入口呈现 V2，V1 只用于解析历史快照。验证：`pnpm exec vitest run packages/contracts/test`；断言 V1、V2 各一组解析，V2 拒绝重复动作与超长数组。

## 2. 核心层：策略、动作平表、判权与摘要

- [x] 2.1 按 IP-03 在 `packages/core/src/access/policy.ts` 升 `access-policy/v8`、用角色到动作平表取代分支白名单，并保留 v1–v7 可解析。验证：`pnpm exec vitest run packages/core/test/access.test.ts`；断言操作员 15、项目管理员 25、系统级 2，历史角色名 `system-administrator` 返回空集。
- [x] 2.2 按 IP-04 在 `packages/core/src/access/authorization.ts` 把判权与来源裁剪改为按动作，空间树校验与来源授权语义不变。验证：`pnpm exec vitest run packages/core/test/access.test.ts packages/core/test`。
- [x] 2.3 按 IP-06 在 `packages/core/src/retrieval/service.ts` 把策略版本移出授权范围摘要，入参同时接受 V1 与 V2 上下文。验证：`pnpm exec vitest run packages/core/test/retrieval`；断言换 actor、换顺序、换策略版本摘要不变，换来源授权摘要变化。可与 2.2 并行，写入范围不重叠；共享接口是 1.3 导出的上下文联合类型。

## 3. 适配器层：判权、迁移、助手写命令与读口径

- [x] 3.1 按 IP-07 在 `packages/adapters/src/auth/**` 把判权、签发、复验、入口呈现与历史快照解析改为按动作。验证：`pnpm exec vitest run packages/adapters/test`；判权、复验、入口呈现与历史快照四组断言。
- [x] 3.2 按 IP-08 落实成员单角色与存量修订迁移，写入范围为 `packages/core/src/access/administration.ts`、`packages/contracts/src/engineering-workspace/index.ts` 与 `packages/adapters/src/postgres/migrations/**`。验证：迁移在测试库连续执行两次结果一致；`pnpm exec vitest run packages/adapters/test packages/core/test/access.test.ts`；断言单角色约束、历史修订可读、仅含 `system-administrator` 的修订不被改写。可与 3.3、3.4 并行。
- [x] 3.3 按 IP-12 在 `packages/adapters/src/agent-runtime/**` 把助手写命令的硬编码能力字面量改为动作引用，保留「确认者必须是发起人」与审计 `actor_ref`。验证：`pnpm exec vitest run packages/adapters/test`；确认者非发起人拒绝、动作不足拒绝、审计记录提交人三组断言。可与 3.2、3.4 并行。
- [x] 3.4 按 IP-13 在 `packages/adapters/src/risk-assessment/**` 把评估记录目录读改用 `workspaceSpatialScopeRefs`。验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts` 全绿，含 `:2331` 场景。可与 3.2、3.3 并行。

## 4. API 边缘与前端

- [x] 4.1 按 IP-09 在 `apps/api/src/app.ts` 与 `apps/api/src/http.ts` 把路由条目的 `requiredCapability` 换成 `requiredActions`，边缘复查改为「持有全部声明动作」，骨架入口声明空动作数组。验证：`pnpm exec vitest run apps/api/test`；边缘复查、伪造字段拒绝、跨工程拒绝与骨架入口四组断言。
- [x] 4.2 按 IP-10 把前端能力来源改为动作清单，并把按能力字面量分支处改为按动作，写入范围为 `apps/web/src/api/http.ts`、`apps/web/src/api/engineering.ts`、`apps/web/src/api/operations.ts`、`apps/web/src/shell/navigation.ts`、`apps/web/src/shell/dock/RightDock.tsx`、`apps/web/src/main.tsx`、`apps/web/src/quality/QualityPage.tsx`、`apps/web/src/pages/ops/opsShared.tsx`、`apps/web/src/pages/RetrievalResultPage.tsx`。验证：`pnpm build` 与 `pnpm exec vitest run apps/web`；全仓检索不再出现能力位字面量。`pnpm build` 需第 1～4.1 组全部落地后才可通过。
- [x] 4.3 按 IP-11 把 `denied` 与 `business-unavailable` 分开呈现，写入范围为 `apps/web/src/pages/assessmentResponseShared.tsx`、`apps/web/src/shared/page-shells/PageFrame.tsx`、`apps/web/src/agent/agentShared.tsx`、`apps/web/src/pages/ReviewDetailPage.tsx`、`apps/web/src/pages/RuleFactsReview.tsx`。验证：`pnpm exec vitest run apps/web`；两类态各一组呈现断言。可与 4.2 并行，写入范围不重叠。

## 5. 契约镜像

- [x] 5.1 按 IP-14 把 `demo/v2/src/app/contract-mirror.ts` 与 `demo/v2/tools/check-contract-mirror.check.mjs` 同步到动作、分支到动作表与新角色表。验证：`node demo/v2/tools/check-contract-mirror.check.mjs`。

## 6. 整合与交付

- [x] 6.1 按 IP-15 核对实现与 28 份 delta 一致，确认无能力位与旧角色名残留，且未出现 delta 之外的规格改动。验证：`openspec validate 02-unify-authorization-on-actions --strict --no-interactive`、`pnpm exec vitest run`、`pnpm build && pnpm typecheck && pnpm lint && pnpm format:check`。
- [x] 6.2 根据实际执行结果完成 delivery.md，核对本次完成判据与必要验证，再更新本项状态。

## 未决项与升级

以下四项在 implementation-plan 与 investigation §9 中登记为实施前必须核对的事实，由对应任务在实施时闭合；核对结果与设计或 delta 冲突时停止并升级，不得自行补设计：

- 迁移在数据库迁移内完成还是作为受控部署动作执行，取决于成员修订表与安全审计表的必填列（§9.1）——由 3.2 闭合。
- 历史授权上下文的 `schemaVersion` 分布未统计（§9.2）——由 1.3 与 3.1 闭合。
- `review-audit.decide-review` 声明四个审批动作后与现有复验路径的兼容性未验证（§9.3）——由 1.2 与 3.1 闭合。
- 前端操作描述符缓存是否随动作清单失效（§9.4）——由 4.2 闭合。
- `workflow-management-command` 归动作 25 的判断需与 `03-reshape-command-and-read-surfaces` 对齐（design D-03）——由 4.1 记录结论，03 起草时确认。

## 续做入口

当前下一步是 1.1；实施前先运行 `openspec instructions apply --change 02-unify-authorization-on-actions --json` 读取全部 contextFiles，并按 IP-ID 实施。执行结果、验证记录与交接背景写入 delivery.md，本件只更新复选框。
