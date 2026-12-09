# 变更提议

## Why

治理相关承载今天散落在四类页面上：九个知识治理页各自带一条知识页签条，`/review-audit/audit` 与 `/report/export` 也挂着同一条知识页签条，`/projects/members` 则没有任何组内入口，用户无法从界面判断哪些治理页面属于同一件事、该从哪个入口进入。同时，全链路追溯目前只出现在风险记录详情的 `tab=trace` 里，以整块卡片向下滚动呈现；处置页虽然已经读取了风险记录正文，却只列出精确引用清单，用户无法在处置场景同屏核对这条链从哪里来、评估与预警是哪一版。本变更把治理承载按「机理与规则治理 / 成员与授权 / 审计与追溯」三组归组呈现，并在完整模式的风险详情与处置页提供同屏全链路追溯检查器，复用既有 `trace-chain` 投影读面，而不是另建第二套追溯事实。

## What Changes

- 治理分组单一事实源：新增 `apps/web/src/pages/governanceGroups.tsx`，唯一承载三个治理组、组根地址与组内入口的规范地址、标题、routeId 与上下文语义。
- 机理与规则治理组：以 `/knowledge` 为根，容纳风险源清单、评分规则、指标体系与量化标准、措施库、风险矩阵、工序模型治理、规范标准库、类比工程案例库、检索结果九个二级入口。
- 成员与授权组：以 `/projects/members` 为根，容纳账号与权限；账号与权限是系统级承载，入口不携带工程选择器。
- 审计与追溯组：以 `/review-audit/audit` 为根，容纳报告导出。
- 组内入口呈现：新增 `GovernanceGroupNav` 组件，组内页面统一渲染本组入口；审计页与报告页不再渲染知识组入口条；成员页与账号与权限页在既有工程／系统导航之上补本组入口条。
- 治理根改为三组工作区索引：按三个组分区列出各组根地址与组内入口。
- 同屏追溯检查器：新增 `apps/web/src/pages/traceChain.ts`（链的单一构造点）与 `apps/web/src/pages/InspectorPanel.tsx`；`RiskTraceSection` 改用同一构造点，页面不再各自拼装追溯事实。
- 完整模式在风险详情与处置页呈现检查器；简洁模式保持现状，风险详情既有页签内追溯仍然可达。
- 明确不交付：操作员可起草规则类别（已批准计划中列为保持不实现的事项）；角色扩展与按人员身份排除自批（后端缺口 B6，界面不得承诺防自批）。
- 不改动：`apps/api`、`apps/worker`、`packages/*`、识别与评估算法、专利步骤、既有写命令与统一确认原语。

## 完成判据

- 三个治理组按各自根地址分组呈现；九个治理二级入口、`/projects/members`、`/review-audit/audit`、`/report/export`、`/ops/access` 均在其规范地址可达。
- 审计页与报告页呈现本组（审计与追溯）入口，不再呈现知识组入口；成员与授权组页面呈现本组入口；三个组的入口条来自同一份分组事实源。
- 归组不改变任何承载的既有命令、权限判定、版本语义与审计语义；系统级入口不携带工程选择器。
- 完整模式在风险详情与处置页呈现同屏全链路追溯检查器，链按固定八个环节顺序呈现，内容与既有 `trace-chain` 投影读面一致；检查器失败或无权不清空宿主正文；简洁模式不呈现检查器。
- `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm openspec:validate` 与相关单元测试通过；`pnpm test:browser` 中相关断言按新规格同步修订。

## Capabilities

### Modified Capabilities

- `web/engineering-and-knowledge-ui`: 治理三组归组呈现与治理根索引；修正该规格中已过时的「六导航」表述。
- `web/agent-audit-and-operations-ui`: 审计与追溯组归组呈现；完整模式同屏全链路追溯检查器。

## 依赖与范围外

- 直接依赖：同批 `simplify-01-shell-scope-and-view-modes`（S01，已实现并归档 `00196c31`）——本变更引用其导航条目与路由契约表、共享组件契约与新增页面区域种类，不重新定义。S02–S06 已归档，本变更在它们落地的结构上做最小挂载改动。已归档承载：`2026-09-25-deliver-engineering-and-knowledge-ui`、`2026-10-08-deliver-agent-audit-and-operations-ui`、`2026-10-01-deliver-identification-and-review-ui`、`2026-10-07-deliver-assessment-warning-and-response-ui`。
- 规格修订归属：`web/engineering-and-knowledge-ui` 的工程准备与评估单元增量归 S02、资料库分区增量归 S06；`web/agent-audit-and-operations-ui` 的助手会话与确认卡增量归 S06。本变更只写治理归组与追溯检查器增量，不改动 `web/identification-and-review-ui` 与 `web/assessment-warning-and-response-ui`。
- 服务端能力缺口（不属本变更）：按人员身份排除自批与角色扩展（B6，`packages/core/src/review-audit/service.ts:96-121`）——本变更不依赖该缺口，界面不得承诺防自批。
- 明确不交付：操作员可起草规则类别；简报模式与完整模式之外的第三种视图；移动端与暗色；`pages/ops/*` 中除账号与权限外的系统管理承载（数据来源、健康、模型版本、备份、工作流）继续是系统管理辅助入口，不进入治理三组。

## RI / RA 追踪

本变更只改界面呈现与入口归组，不改变 RI-S1–RI-S6 与 RA-S1–RA-S7 的任何步骤、算法、Schema 字段或证据链。追溯检查器消费既有 `trace-chain` 投影读面，按既有链边与缺席原因呈现，不重算链、不跨权限拼接、不混用版本。既有确认原语、权限判定、版本发布与回滚语义保持不变。

## 决策与授权依据

- 依据用户已批准的《RiskFlow 简化操作流 UI 分阶段重构计划》S07 条目及其四项决定：先纯前端后端单列、简洁模式采用原型密度、每阶段一个带序号 change、四项能力保持不实现。
- 本轮已获授权：写入 `openspec/changes/simplify-07-governance-and-inspector/` 的规划工件。
- 后续已获授权：规划工件闭合后依次实现 `apps/web` 改动，每个 change 实现完成后归档并提交一次；依赖变更仍未获授权。
- S01–S06 已实现并归档：本变更的施工图以规划时的固定 base commit 与 S01 契约表为准；实施时若发现已落地的契约表或共享组件字段与引用不一致，按本变更 design 的升级条件回到讨论，不在实现阶段自行补设计。
