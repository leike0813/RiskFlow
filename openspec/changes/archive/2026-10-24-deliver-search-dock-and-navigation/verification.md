# Verification

## 验收对象

- Change：`deliver-search-dock-and-navigation`（`orchestrated-delivery`，施工基线 `366242a84c6b7d4731be7f384a4fa7c768c145ad`）
- 输入实现 HEAD：`f99280fd7a79fbd2380854505160845c3435ff13`
- 最终验收 HEAD：仍为 `f99280fd7a79fbd2380854505160845c3435ff13`；结论针对当前工作树，其中包含本轮**未提交**的验收修复与新证据，不把该工作区冒充已形成的 Git 交接检查点。
- 验收 Agent：主会话 Finalizer；限定审计由 `TargetedAudit`、`BackendBoundaryReview`、`FrontendLifecycleReview` 三个只读审计活动执行，缺陷由 Finalizer 在 allowlist 内修复并回归。
- 环境：Node.js 24、pnpm、真实 PostgreSQL（testcontainers）+ 生产迁移、正式 `apps/web/dist` 构建、HTTPS loopback + Secure Cookie、Chromium 153、Xvfb 1920×1080 以上。业务输入为隔离合成样本，待甲方复核；未连接现场数据库、模型或正式部署环境。

## 结论

**PASS**，范围限于本 change 的 17 条 Requirement、47 个 Scenario 与 IP-01～IP-07 的当前实现。

最终运行结果：C-01～C-04／C-08 合并回归 **34 个测试文件、699 项全部通过**；C-05 五份正式浏览器规格 **132 项行为断言全部通过**（整组首跑的 1 次失败是残留旧文案断言，改为结构化空态断言后该用例单独复跑通过）；C-06 六组原生缩放再次完成；C-07 类型、lint、格式、依赖边界与依赖政策、OpenSpec strict 全部通过。无关键跳过、无待执行审计、无已知未解决缺陷。

边界：合成样本不等于甲方验收或正式部署；本轮未提交、未切分支、未归档、未操作部署；`C-06` 与 `C-08` 只按设计上限与既有规模取证，不构成生产 SLA。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| SD-I1：SD-I-S01、SD-I-S02（IP-01/02/03/07） | `pnpm exec vitest run packages/contracts/test packages/core/test/search-dock.test.ts`；`packages/adapters/test/{identification,engineering-data,risk-assessment,review-audit,warning,agent-runtime,recommendation}`；C-05 五类搜索／四来源待办／撤权／独立故障 | PASS：strict DTO 与精确引用由所属读面返回，来源裁剪在排序与 LIMIT 前成立，助手关联单独判权 |
| SD-I2：SD-I-S03、SD-I-S04（IP-01/02/03/07） | `packages/core/test/search-dock.test.ts`；`packages/adapters/test/workflow/postgres-search-dock.test.ts`；C-05「后续页」「撤权」「独立故障与迟到响应」「待办原位重试」 | PASS：同刻 Unicode 与历史版本稳定续页，非法游标与错工程安全失败，故障保留原位置重试，撤权项不再披露 |
| SD-AC1：SD-AC-S01、SD-AC-S02（IP-01/03/07） | `packages/core/test/access.test.ts`；`packages/adapters/test/auth/local-identity-project-authorization.test.ts`；C-05「单域角色」「撤权」 | PASS：策略 v5 只为四工程角色追加搜索分支，v1～v4 仍可解析，当前撤权立即生效 |
| SD-H1：SD-H-S01、SD-H-S02（IP-03/07） | `apps/api/test/http-shell.test.ts`；`scripts/deployment/api-ports.test.mjs`、`entrypoints.test.mjs`；C-05 全程走正式 HTTP 分支 | PASS：两个只读查询分支与 OpenAPI 同源，缺端口装配失败，伪造输入与跨工程被原错误边界拒绝 |
| SD-R1：SD-S01、SD-S02、SD-S03（IP-02/03/04/07） | C-05「五类搜索精确穿透」「单域角色」「搜索空结果与键盘退出」；C-08 固定规模真实 PG | PASS：五类中文／编号命中页外历史版本，无权对象不参与结果与计数，空关键词不发起业务搜索、输入不成为命令 |
| SD-R2：SD-S04、SD-S05（IP-02/03/04/07） | C-05「后续页」「独立故障与迟到响应」「撤权」；C-08 200 次首屏／续页／重试采样 | PASS：跨类型全序续页不漏不重，失败来源保留原因与原位置，迟到响应不复活旧结果 |
| SD-R3：SD-S06、SD-S07（IP-02/03/04/07） | C-05「四来源真实未决」「单域角色」；`packages/adapters/test/{warning,agent-runtime,recommendation,human-decision-feedback}` | PASS：四来源只收真实未决，命令携带精确提案且需当前可确认，建议读取失败不成为未决 |
| SD-R4：SD-S08、SD-S09（IP-02/03/04/07） | C-05「四来源真实未决」「单域角色」；`packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`；C-01 access | PASS：无可信等级序时不伪造等级（`comparability:"unavailable"`），reviewer 无 Agent 权仍可读并决定复核 |
| SD-R5：SD-S10、SD-S11（IP-04/05/07） | C-05 双页签；`apps/web/test/ssr-shells.test.tsx`；`agent-audit-operations.spec.ts` 四段续页／隐藏恢复／终态停止刷新 | PASS：待办与助手页签独立门控，助手四段共享唯一 Provider 且有界续页，隐藏／终态／切工程停止旧请求 |
| SD-R6：SD-S12、SD-S13（IP-06/07） | C-05 全组 132 项；C-06 六组原生缩放；C-08 固定规模采样；C-07 全部工程门禁 | PASS：真实 HTTPS／PG／Cookie 主路径与六导航可用，200% 缩放下正文折行与二维局部滚动成立，操作可聚焦 |
| Web shell 六导航（SH-S01、SH-S02、七项导航一一对应、SH9-S01、SH9-S02、未交付根页面不伪装、未登记路径安全失败） | 前三项以 CH-2 归档 verification 及固定基线原入口核对（`openspec/changes/archive/2026-10-19-prepare-web-shell-route-and-access-seams/verification.md`）；其余 C-05「六导航与辅助入口」「单域角色」 | PASS：六导航均指向已交付承载，复核／审计不是一级入口，单域授权不被导航交集阻断，未知路径统一安全失败 |
| 右侧停靠区（SH-S04、跨页面保持、证据脱敏、未接入 Agent、仅展示获准可审计内容） | `ssr-shells.test.tsx`；C-05「单域角色」「历史复核直达」；`read-only.spec.ts` 证据脱敏与无 Agent 权用例 | PASS：两资格独立，受限页签不渲染，关联不可用不抹业务正文，不展示原模型响应或思维链 |
| SH9-R1：SH9-S03、SH9-S04、SH9-S05（IP-04/06/07） | C-05「搜索空结果与键盘退出」「历史复核直达」「修正候选…取消不提交」；C-06 键盘／焦点六组合；`App.tsx`／`ReviewOverlay`／`CommandConfirmationDialog` 的 libcheck | PASS：Ctrl/Meta+K 与 Escape 焦点归还成立，输入法组合期间不提交，覆盖层失败保持视图，确认作为最上层模态不关闭下层复核 |
| 复核队列（队列呈现真实任务、决定提交带确认与幂等、陈旧版本决定被拒） | C-05「识别分组复核」；`identification-review.spec.ts` 队列与批量用例；`postgres-review-audit-adapter.test.ts` | PASS：主区保留类型／状态筛选与逐项批量命令，过期任务禁决定，同键同载荷不重复决定，陈旧版本由服务端拒绝 |
| SD-RV1：SD-RV-S01、SD-RV-S02（IP-05/06/07） | `identification-review.spec.ts` 旧根、旧识别复核、审计／追溯／运行；`routes.ts` 完整模板特判 | PASS：旧根永久 replace 到 `/overview?tab=todo`，两旧识别模板解析到同任务同身份版本，审计／追溯／运行未被吞掉 |
| 统一复核详情（五类任务按类型决定、修正并通过使用候选、陈旧任务与部分批量失败、SD-A-S01） | C-05「识别分组复核」「历史复核直达」「修正候选取上游精确引用进入确认，取消不提交」；`packages/adapters/test/review-audit/postgres-review-audit-adapter.test.ts` 修订候选决定用例；`packages/adapters/test/identification/postgres-risk-identification-read.test.ts` run-read 候选集用例 | PASS：五类决定按类型呈现，识别六分支与上游精确候选完整进入确认，校准为整体决定＋逐项只读校验，历史与部分失败不覆盖已成立决定 |
| SD-A1：SD-A-S02、SD-A-S03（IP-05/06/07） | C-05 Agent 任务详情／预算／原提案确认／终态与隐藏；`agent-audit-operations.spec.ts` 管理员与无工程管理入口 | PASS：四段事实共享同一任务与累计预算，目录与段读取均实际续页，取消零写、确认绑定原提案版本，纯管理员经用户菜单到达五条管理地址 |

### 本轮直接修复

1. **所属可见性**：资料搜索、命令待办与正式建议在排序／LIMIT 前按当前成员、空间与登记来源裁剪；技术故障保留原技术分类，不降级为拒权。
2. **游标与重试**：消费 `retryCursor` 并保持原分页上界；同时携带不同正常／重试游标按契约拒绝；待办原位重试可连续点击并保留前页。
3. **确认与来源资格**：命令待办独立取得当前 `agent-task.confirm` 资格；推荐与复核的 Agent 关联在独立 Agent 读权成立后才有界读取。
4. **Agent 段生命周期**：同任务状态版本变化与显式刷新重读段，首段失败可重试，页面隐藏中止时结束 loading，候选切换使用独立请求代次。
5. **界面生命周期**：搜索／复核改用原生 `showModal()`，输入变化当下作废旧代次，空结果仍呈现来源状态与重试；页内跳转改用 Router 并绑定背景的工程与会话；待办分页状态随工程重建。
6. **修正候选接线**：`run-read` 解码保留 `revisedCandidateRefs`；统一复核页对 pending 识别任务按等待运行与任务身份窄读上游精确候选，失败局部可重试且不影响原决定；决定命令的 `inputVersions` 带上被选候选。
7. **测试断言**：`agent-audit-operations` 移除对旧界面文案的精确断言，改断结构化空态（`data-review-candidates-state="empty"`、无自造候选、分支禁用）。

### 命令与结果

| C-ID | 命令 | 结果 |
|---|---|---|
| C-01／C-02／C-03／C-04／C-08 | `pnpm exec vitest run packages/contracts/test packages/core/test/access.test.ts packages/core/test/search-dock.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts packages/adapters/test/review-audit packages/adapters/test/warning packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/adapters/test/recommendation/postgres-recommendation-adapter.test.ts packages/adapters/test/human-decision-feedback packages/adapters/test/workflow/postgres-search-dock.test.ts apps/api/test/http-shell.test.ts scripts/deployment/api-ports.test.mjs scripts/deployment/entrypoints.test.mjs apps/web/test` | 34 文件 / 699 项通过，exit 0 |
| 候选与复核补充 | `pnpm exec vitest run packages/adapters/test/identification/postgres-risk-identification-read.test.ts apps/web/test/ssr-shells.test.tsx packages/core/test/identification/candidate-finalization.test.ts` | 3 文件 / 118 项通过，exit 0 |
| C-05 | `pnpm build` + `pnpm exec playwright test -c playwright.config.ts --project=chromium --retries=0 apps/web/test/browser/{search-dock,read-only,identification-review,assessment-warning-response,agent-audit-operations}.spec.ts` | 132 项全通过；整组首跑 131/132，唯一失败为旧文案断言，修正后该用例复跑通过（exit 0） |
| C-06 | `xvfb-run -a -s '-screen 0 2200x1400x24' node apps/web/test/browser/search-dock-native-zoom.mjs` | 六组窗口／缩放全部完成，结果写入 `evidence/native-zoom.json` |
| C-07 | `pnpm typecheck`；`pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`pnpm deps:policy`；`openspec validate deliver-search-dock-and-navigation --strict --no-interactive` | 全部通过，进入复核的 `verification.md` 写入后 strict 仍为 valid |
| C-08 | `pnpm exec vitest run packages/adapters/test/workflow/postgres-search-dock.test.ts` | 8 项通过；固定规模性能汇总见 `evidence/fixed-scale-performance.json` |
| 五类搜索／四来源待办 | `evidence/browser-acceptance.json`（本 change） | 12 项真实行为断言通过 |

## 限定审计

本轮唯一限定审计的五个维度均由独立只读活动执行，结论与处置：

| 维度 | 审计结论 | 处置 |
|---|---|---|
| SOURCE-VISIBILITY | 资料搜索未在分页前执行真实来源可见性，命令待办缺少冻结空间／来源谓词 | 已在所属 adapter 与 C06 窄接缝内修复，C-02／C-08 与浏览器撤权场景回归通过 |
| POLICY-HISTORY | 未发现新增历史策略放权 | 保持原样，v1～v4 注册与当前判权回归通过 |
| CURSOR-COMPLETENESS | 待办重试丢失前页、同位置无法连续重试、Agent 段中止后卡在 loading | 三项均在 UI 修复并有对应浏览器断言；重试逻辑另补 `retryCursor` 消费与互斥校验 |
| PROPOSAL-CONFIRMATION | 命令待办未独立取得当前确认资格；推荐／复核关联在单能力上下文下永远不可用 | 已改为独立业务动作授权与独立 Agent 读权，原提案确认浏览器用例回归通过 |
| MODAL-LIFECYCLE | 搜索／复核不是真实模态、输入变化后旧响应可复活、页内导航整页重载丢背景、切工程不清背景与分页、Agent 段／候选代次不足 | 全部修复；C-05 与 C-06 的双层模态、Escape 优先级、零写取消与背景恢复断言通过 |

审计发现的缺陷均属本计划 allowlist 内普通实现问题，按手册由 Finalizer 直接修复并回归，未回派首轮实现角色；未触发公共契约、权限模型、持久化或迁移变更，因此不构成需升级的范围扩张。按“同一收尾轮次最多一次限定审计”，未追加新审计轮次。

## 后续注意事项

1. 本结论针对未提交工作区；形成 Git 交接检查点、合并 main、归档与回收 worktree 属后续独立动作，未在本轮执行。
2. `修正候选` 的浏览器用例只覆盖“上游精确引用进入确认、取消零写入”这一段；候选登记、来源约束与正式修订记录由 C33／C07 的 PostgreSQL 用例覆盖，`approve-revised-candidate` 的端到端提交仍以该层证据为准。
3. C-06 与 C-08 的数值是合成规模下的可观测上限与延迟，不构成生产 SLA；甲方样本到位后应按真实规模复测。
4. 环境依赖真实 PostgreSQL 容器、Chromium、Xvfb 与 xdotool；这些缺失时命令应失败而不是跳过，后续复验不得改为容忍缺失。
