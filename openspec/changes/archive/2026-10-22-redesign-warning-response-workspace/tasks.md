## 1. 公共契约、权限与迁移

- [x] 1.1 实施 IP-01：闭合 close 命令／结果／事件、正式任务 closure、精确定位／决定／单类关系读及附加来源结果，沿原能力登记唯一 HTTP 分支并同步 policy 当前分支授权。验证：`pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts packages/contracts/test/c34-assessment-response-read.test.ts packages/core/test/access.test.ts apps/api/test/http-shell.test.ts`。
- [x] 1.2 实施 IP-01：新增唯一000060两列／约束／自FK，旧数据不改写，同步迁移发现验收／release manifest／真实fixture。验证：`pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts packages/core/test/warning/warning.test.ts`。

## 2. 任务关闭与历史版本

- [x] 2.1 实施 IP-02：当前分支授权、同任务行锁及原C03回执下追加closed版本／指针／审计／事件，闭合重放、异载荷、陈旧、竞争与回滚，fixture不再裸SQL假关闭。验证：`pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts`。
- [x] 2.2 实施 IP-02：修复历史task精确读／resolve和预警成员数值版本边界，元数据与当前动作可用性分离，关闭后新同键预警新建任务且原ack／后续事实语义保持。验证：`pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`，覆盖版本1／2／10及关闭／归集竞态。

## 3. 所属精确定位、分页与正文

- [x] 3.1 实施 IP-03：按D-05所属链实现七kind精确定位、C41决定精确读／采纳与拒绝关系分页及独立来源正面证明；C27历史建议关系、单类关系中间锚点真实续页与全部装配闭合。验证：`pnpm exec vitest run packages/adapters/test/warning packages/adapters/test/recommendation packages/adapters/test/response-lifecycle packages/adapters/test/calibration packages/adapters/test/human-decision-feedback`。
- [x] 3.2 实施 IP-03：建议决定／反馈治理附加失败独立；校准理由、证据与冻结四策略复用原候选／input工件投影，保留整体决定与未发布草案语义。验证：上一项adapter命令及 `pnpm exec vitest run scripts/deployment/calibration-task.test.mjs scripts/deployment/assessment-composition.test.mjs`。

## 4. 统一处置工作区与原命令

- [x] 4.1 实施 IP-04：单标题／双入口、任务元数据、七类关系／八环事实和页内精确正文，独立来源状态／真实续页／长内容局部滚动；从原页面提取唯一共享Section。验证：正式构建后运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/read-only.spec.ts`。
- [x] 4.2 实施 IP-04：上下文选择及两来源执行／反馈共享表单、校准精确任务决定选择、采纳拒绝和高影响关闭确认，保全原identity／重试／取消／领域校验。验证：正式构建后运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/risk-level-response-verification.spec.ts`。
- [x] 4.3 实施 IP-04：覆盖工程／空间／对象／输入改变的取消与迟到响应、无关域权限／附加故障隔离、证据脱敏与原七态。验证：上一项browser命令及 `pnpm exec vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx`。

## 5. 双版本地址与原子切换

- [x] 5.1 实施 IP-05：五旧模板entry、strict双引用／三键选择、纯执行登记、无版本自身resolve和独立共享形态；工程／动作参数保真且不自动写。验证：`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`，并用真实browser刷新／前进后退／页外深链验证。
- [x] 5.2 实施 IP-05：迁移所有生产内部链接、task-read／附加来源结果消费者与部署／demo真实装配，同版删除五旧独立正文及死导出；保持CH9未启用。验证：`pnpm typecheck`；`pnpm exec vitest run scripts/deployment/api-ports.test.mjs scripts/deployment/assessment-composition.test.mjs apps/worker/test/assessment/runtime.test.ts apps/worker/test/risk-flow/runtime.test.ts`；正式构建后运行原C34／risk-level-response浏览器用例。

## 6. 最终证据、限定审计与回灌

- [x] 6.1 实施 IP-06：按施工图§6完整执行受影响contracts／core／真实PG／HTTP／部署／浏览器回归，覆盖关闭事务／竞态、>50锚点与关系、页外双版本、原完整闭环与独立行动。命令：施工图§6对应定向命令；浏览器前运行 `pnpm build`，最终运行 `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`、`pnpm deps:policy`，关键路径不以skip收口。
- [x] 6.2 实施 IP-06：将原native-zoom脚本改为本change的处置场景／证据根，真实三外窗口×两档原生缩放，完成页签、续页、表单、错误、关闭二次确认／取消、焦点及实际局部滚动。命令：`node apps/web/test/browser/native-zoom.mjs`，缺环境明确非PASS，不覆盖归档证据。
- [x] 6.3 实施 IP-06：Finalizer按最终检查点核验—范围内修复—回归；完成同轮唯一一次权限／事务／精确身份／语义切换限定审计，更新UI地图和票07，再按 `openspec instructions verification --change redesign-warning-response-workspace --json` 生成实际verification并运行 `openspec validate redesign-warning-response-workspace --strict --no-interactive`。Planning／Implementation不得提前创建verification，未闭合必要证据不得PASS。
