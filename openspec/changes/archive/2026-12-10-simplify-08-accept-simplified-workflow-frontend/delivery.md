# 实际交付与交接

## 当前状态与成果

本 change 只交付验收与文档两类产出，不新增任何业务能力、读面、写命令、依赖、路由或共享组件。已落地：

- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（IP-01）：用 `startBusinessBrowserServer` 启动真实服务的实机验收规格，8 个用例覆盖六类前端可走通情形与三类负向条件。
- `apps/web/test/browser/simplified-workflow-native-zoom.mjs`（IP-02）：1280×720／1440×900／1920×1080 × 100%／200% 原生缩放取证 runner，CDP `Browser.setWindowBounds` 设真实外窗口、`xdotool` 发送 `Ctrl+0` 与五次 `Ctrl+plus`，工具不可用时非零退出并保留失败证据。
- `evidence/simplified-workflow-acceptance.json` 与 `evidence/native-zoom-failure.json`（IP-03／IP-04）：10 条 BLOCKED 结论、未覆盖项 B3／B5／B6／B7、观察项与替代静态检查。
- 四篇用户指南 `docs/user-guide/{risk-workflow,review-traceability,engineering-data,knowledge-configuration}.md`（IP-05）与根 `AGENTS.md` 的 §4.6、§6（IP-06）。

与 proposal 完成判据的对应结论：

| 判据 | 结论 |
| --- | --- |
| 1. change 严格校验退出码 0 | 满足：`openspec validate simplify-08-accept-simplified-workflow-frontend --strict --no-interactive` 为 valid |
| 2. 浏览器验收在真实宿主取得终态，宿主不可用时保持未完成 | 部分满足：规格已就绪并被 Playwright 收集，但宿主缺 Chromium 可执行文件与容器运行时，10 条结论全部 BLOCKED，2.1 保持未完成 |
| 3. 原生缩放覆盖三种窗口 × 100%／200%，宿主不可用时如实记录 | 部分满足：runner 已就绪，宿主缺 Chromium 与 `xdotool`，2.2 保持未完成并留失败证据 |
| 4. 未覆盖环节与缺口编号一一对应，文档不声称可用 | 满足：B3／B5／B6／B7 逐条登记，四篇用户指南与 `apps/web/src` 均无对应标签、占位或缺口编号 |
| 5. 四篇用户指南与根 `AGENTS.md` 更新完成，正文无开发思路、兼容性说明、专利原文或「待定」标签 | 满足 |
| 6. 合成数据标注「合成样本，待甲方复核」 | 满足：证据与文档统一使用该标注 |

本 change 的两条新增 Requirement 已同步到 `openspec/specs/quality/evaluation-and-browser-acceptance/spec.md`；既有 Requirement 的正文与场景未改写。

## 验收结论

全部实机结论为 **BLOCKED**，无一条 PASS：宿主缺 Playwright Chromium 可执行文件（`C:\Users\leike\AppData\Local\ms-playwright\chromium-1243\chrome-win64\chrome.exe`）、缺容器运行时（`docker` 与 `podman` 均不在 PATH，真实 PostgreSQL 容器与正式迁移无法执行）、缺 `xdotool`。生产构建已补做并通过，宿主阻塞原因据此收敛为上述三项。

| 情形 | Requirement / Scenario | IP-ID | 结论 |
| --- | --- | --- | --- |
| 准备与范围选择 | 逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态 | IP-01／IP-03 | BLOCKED |
| 评估缺项呈现与既有续办 | 同上 | IP-01／IP-03 | BLOCKED |
| 监测恶化的新旧并列与重评预填 | 同上 | IP-01／IP-03 | BLOCKED |
| 处置按风险聚合与待办 | 同上 | IP-01／IP-03 | BLOCKED |
| 现有权限下的可见性（只读角色与撤权） | 覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败 | IP-01 | BLOCKED |
| 页面与助手接续 | 逐项记录终态、证据与未覆盖项／前端可走通情形在真实宿主取得终态 | IP-01／IP-03 | BLOCKED |
| 负向：上下文切换造成的迟到响应 | 覆盖视口、原生缩放与资源边界／只读角色、撤权、迟到响应与独立来源失败 | IP-01 | BLOCKED |
| 负向：多来源独立失败 | 同上 | IP-01 | BLOCKED |
| 负向：不请求原型目录或外部 CDN | 覆盖视口、原生缩放与资源边界／不请求原型目录或外部 CDN 且数据标注合成样本 | IP-01／IP-03 | BLOCKED |
| 三种窗口尺寸与原生缩放组合取证 | 覆盖视口、原生缩放与资源边界／三种窗口尺寸与原生缩放组合取证 | IP-02／IP-03 | BLOCKED |

结论边界：静态通过、构建成功与未取得的截图都不充当功能终态证据；2.1 与 2.2 在 tasks 中保持未勾选。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-07／全部 | `pnpm build`（`tsc -b && vite build apps/web`） | Node 24 / pnpm，Windows 10.0.19045 x64，`NODE_OPTIONS=--max-old-space-size=12288` | 通过，`apps/web/dist/index.html` 生成 |
| IP-07／全部 | `pnpm test apps/web/test` | vitest 4.1.11 | 通过：22 个文件 / 363 个用例 |
| IP-07／全部 | `npx eslint apps/web` | 仓库既有配置 | 0 问题 |
| IP-07／全部 | `npx prettier --check --end-of-line auto`（本轮 10 个文件） | 仓库既有配置 | 通过 |
| IP-07／全部 | `openspec validate simplify-08-accept-simplified-workflow-frontend --strict --no-interactive` | OpenSpec CLI | valid |
| IP-07／全部 | `openspec validate --specs --no-interactive` | OpenSpec CLI | 53 passed, 0 failed |
| IP-01／IP-03 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | 需真实宿主；本机缺 Chromium 与容器运行时 | 未通过：8 个用例被收集，1 failed / 7 did not run，全部在 `beforeAll` 的 `startBusinessBrowserServer` 抛出同一错误 |
| IP-02／IP-03 | `node apps/web/test/browser/simplified-workflow-native-zoom.mjs` | 需原生缩放宿主；本机缺 Chromium 与 `xdotool` | 未通过：退出码 1，写出 `evidence/native-zoom-failure.json` |
| IP-04／IP-05 | 逐篇核对四篇用户指南与 `apps/web/src` 的禁用表述检索 | 本机 | 通过：无「待定」「即将支持」「占位」与缺口编号 |
| IP-01／IP-03 | 既有 10 份浏览器规格（`view-mode`、`ui-restoration`、`search-dock`、`risk-level-response-verification`、`read-only`、`quality`、`identification-review`、`engineering-workspace`、`assessment-warning-response`、`agent-audit-operations`） | 需真实宿主 | 未运行：同一宿主阻塞；本 change 按 D-08 不修改既有断言 |

环境与样本：宿主为 Windows 10.0.19045 x64；验收使用既有合成工程，证据与文档统一标注「合成样本，待甲方复核」；未复制资料正文或受限会话内容。失败 trace 位于 `test-results/quality-browser/simplified-workflow-accept-*/trace.zip`（本机运行产物，未纳入提交）。

## 审查与问题处理

- 规格断言口径：断言只落在语义化 `data-*` 钩子、路由与 URL、请求参数集合、请求计数与结构化字段，不锁定完整文案、字段顺序或 CSS 类名。
- 与施工图的偏差（以当前代码为准）：IP-01 施工图列举的钩子含 `data-nav` 与 `data-dock-tabs`，实际规格未使用这两个钩子，改用当前代码真实提供的语义钩子（如 `data-scope-ribbon`、`data-unit-action`、`data-missing-items-state`、`data-compare-side`／`data-compare-scale`、`data-response-mainline*`、`data-todo-source`／`data-todo-state`、`data-assistant-*`、`data-risk-detail-drawer-return-focus`）。未新增钩子，未修改 `apps/web/src/**`。
- 缺项种类比对采用「捕获页面自身 entry-context 响应」而非测试自造查询，避免信封形状漂移；助手「返回原位置」走客户端路由进入 `/agent/tasks/...`，因为整页 `goto` 会重置 `AgentTaskProvider` 的会话原位置状态。
- 观察项（不阻塞本 change，已登记在证据 `observations`）：范围条的评估单元与本次工序选项在生产宿主未接线——`apps/web/src/main.tsx` 未向 `App` 传 `spatialScopeOptions` 与 `processNodeOptions`，两个下拉只有上下文当前值。验收按真实接线取证：评估单元经单元页「设为当前范围」写入，本次工序经范围深链进入。接线需壳层新增工序模型读面，按 S01 D-12 属升级条件，待用户决定。
- 未自行补设计：本 change 未新增读面、写命令、依赖、路由或共享组件，未修改 `packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts` 与既有三份 `*-native-zoom.mjs`。

## 未完成事项与下一步

- tasks 2.1（真实宿主浏览器验收）与 2.2（原生缩放宿主取证）保持未完成，阻塞原因为 Chromium 可执行文件、容器运行时与 `xdotool` 缺失。
- 下一步：在具备真实 Chromium、容器化 PostgreSQL 与正式迁移、以及原生缩放输入（Linux Xvfb + `xdotool`）的宿主上重跑 `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts` 与 `node apps/web/test/browser/simplified-workflow-native-zoom.mjs`，据实际结果把 10 条 BLOCKED 结论改写为 PASS／FAIL 并落盘 `evidence/native-zoom.json` 与 `evidence/native-zoom/` 截图。
- 既有 10 份浏览器规格按改造前的入口清单断言，前序 change 落地后可能失效；其修订与实机取证归属各前序 change 与 `simplify-07-governance-and-inspector`，不在本 change 范围。
- 范围条评估单元与本次工序选项的接线需用户决定（壳层新增工序模型读面，按 S01 D-12 属升级条件）。
- `docs/delivery/acceptance.md` 的证据分层索引与 F-01～F-05 结论不在本轮更新，由后续交付类 change 承接。
