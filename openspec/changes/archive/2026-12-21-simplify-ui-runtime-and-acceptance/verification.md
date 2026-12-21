# Verification

## 验收对象

- Change `simplify-ui-runtime-and-acceptance`，orchestrated-delivery
- 输入实现 HEAD `295c2f6185641a843effffbdce0c57c7ebdb3645`
- 最终验收 HEAD `7473b30e9b0561e3e8ae73dfd36c1843cb9e71e5`
- 验收 Agent 为 Codex，2026-12-21。合成样本，待甲方复核。

## 结论

**PASS**。12 项任务全部完成。SD-A1 的三个场景及 D-01 至 D-05 已按下表核对。输入提交上单轮执行 202 项 Chromium 功能用例，200 项首次通过，2 项重试通过。完成该轮和补验后修复两项问题，最终提交以相关模块测试、关闭重试的实机回归和三窗口原生缩放核验。未在最终提交上重跑全部 202 项。

## 核验与修复证据

详见[整合验收报告](../../../../ui-refactor-acceptance-report.md)。本地命令使用仓库已安装的工具，日志为 `logs/simplify-<批次>.log`。accept59 运行 `tsc -b && vite build apps/web && playwright test --project=chromium --output=test-results/simplify-accept59`，使用 Chromium 153、真实 PostgreSQL、正式迁移、HTTPS Cookie，单 worker 45 分钟。build64 重建并通过类型检查。checks64 的全仓 ESLint、Prettier、依赖边界、策略、OpenSpec 严格校验与差异检查均通过。

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| SD-A1、SD-A-S03、IP-01 | main.tsx 的会话身份、App.tsx 的 F8 路由和 AppShell.tsx 用户菜单。agent-audit-operations、page-migration、focus66 | 管理员统一入口可到达管理功能，普通成员被拒绝，纯管理员读取业务仍按无权返回。 |
| RA-S1、IP-02 | assessment-warning-response、simplified-workflow-acceptance，AssessmentStartSection 与 PendingAssessmentPage | 当前单元驱动输入，跨工程迟到响应隔离，全部范围只读，历史修订可读。 |
| RA-S1、IP-03 | ip67 的 assessment-config.test.ts 及 service.ts 的 resolveConfigurationSet | 正式动作及拒绝分类复用，配置校验通过。 |
| IF-S11/12、IP-04 | read-only 的 401、注销失败及重复提交，engineering-workspace 的确认中会话过期 | 主动注销不回跳，失败可重试，被动登录恢复目标且不重发写入。 |
| SD-A-S04、IP-05 | AgentTaskProvider.tsx 的 openTask、hasSelection 及代次判断，AgentWorkbenchPage.tsx 首项选择，extra60、extra65 | 延迟第二行真实详情，选第三行后释放旧响应。刷新后选中态与详情链接仍为第三行。 |
| IP-06 | engineering-workspace 的成员修订与页外空间 | 按名称选择，提交精确引用并读回。 |
| IP-07 | postgres-agent-task-adapter.ts 的 resumeAccess、resumeTask，ip67、focus66 | 续办沿用原任务，保留父工件授权与撤权检查。补充后用量增加，按人工修订继续不增加调用。 |
| SD-A-S02、IP-08 | AgentTaskProvider.tsx 的 continueList、continueActions、continueCandidates、continueValidation，AgentTaskContent.tsx 的分段读取，ip67、agent-audit-operations、search-dock | 代码核对四个独立游标，适配器核对任务、行动、候选、校验和错配拒绝。浏览器核对单在途、终态停刷、取消零写与原提案版本确认。 |
| 历史复核、资料登记、IP-09 | AuditLogPage.tsx 读取 historical-review 完整引用，DocumentWorkspace.tsx 两个登记入口，focus66、extra65 | 五类搜索穿透通过。正式资料正文与表格可读，信息窗直接登记保持原正文引用，刷新后可读，未选文件仍为草稿。 |
| 平台合法长游标续页、IP-09 | audit62、red63、suite64、extra65 | 修复前 HTTP 500 与结果校验失败均复现。修复后 6 种页大小共 60 次 HTTP 200，531 字符游标可续页，改筛选与撤权仍拒绝。 |
| RA-S2、IP-10 | assessment-warning-response 的真实目录分页和精确详情重试 | 51 条真实评估覆盖页外记录，切换输入重置，详情重试保持版本。 |
| RI-S6、IP-11 | ip67 的 graph/runtime 与 postgres-risk-candidate-adapter | 并发登记、幂等重放、冲突及回滚回归通过。 |
| IP-12 | accept59、focus66、extra65、zoom68，UI-01 至 UI-05 的 delivery.md | 按批次独立计数。CDP 回读 1280×720、1440×900、1920×1080，xdotool 原生 100% 和 200%，28 页共 168/168，零未覆盖、零页面异常、零布局缺陷。 |

### 验收期修复

- 活动标识较长时服务器签发的游标被自身长度上限拒绝。按平台既有规格去掉复核审计输入、活动和决定队列输出的 512 字符限制。编码、授权、时点、筛选、页大小与 HTTP 体积限制保持。首次 500 的请求号为 `6a873d0b-52db-40f0-b475-20deb12d100f`，未留内部栈，独立复现确认了同型故障。
- 续办测试曾在候选写入后立即读取用量，现等待第 2 版进入人工确认状态，保留用量增长和修订不增加调用两项断言。缩放工具默认写入独立测试目录。
- suite64 运行 `vitest run packages/adapters/test/review-audit packages/core/test/review-audit packages/contracts/test apps/api/test/http-shell.test.ts`，348/348。ip67 运行 `72260`，267/267。
- focus66 运行 `playwright test --project=chromium --workers=1 --retries=0 --output=test-results/simplify-focus66 agent-audit-operations.spec.ts:196 agent-audit-operations.spec.ts:257 agent-audit-operations.spec.ts:542 engineering-workspace.spec.ts:2147 identification-review.spec.ts:644 identification-review.spec.ts:769 search-dock.spec.ts:404 search-dock.spec.ts:648`，9/9。extra65 四项临时实机补验通过。zoom68 对每个宽度运行 `xvfb-run -a -s "-screen 0 2560x1440x24" node apps/web/test/browser/ui-refactor-native-zoom.mjs <宽度>`，逐页核对状态和截图。

## 限定审计

本次按施工图第 8 节复核管理撤权、注销、事务重放和任务切换，见 IP-01、04、05、07、11。未变更权限政策、事务或持久化结构，无另行触发的独立审计。

## 后续注意事项

四段续页使用分层证据，未构造同一任务四段同时跨页的端到端样本。候选修正使用合成候选验证确认与取消，不据此判定真实候选组正文或提交。分窗验收未复现上轮长时间共用实例的 404，未证明该现象成因。原始日志与 zoom68 截图保存在验收宿主，归档内的 zoom56 为前一轮取证。
