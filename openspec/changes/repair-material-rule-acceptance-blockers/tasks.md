## 1. 基线与问题复现

- [x] 1.1 实施 IP-01：核对父change工作区、固定已审阅输入及RAB-01～10现场证据，为待定根因建立最小复现并记录运行输出；`git diff --check`，可观察检查为原失败、配置缺失及取证缺口逐项可追溯，无虚假通过。

## 2. 采用与编制界面

- [x] 2.1 实施 IP-02：修复采用范围、列表、详情、确认摘要的业务名称及技术信息分层；`pnpm exec vitest run apps/web/test/document-workspace.test.tsx`，验证当前/历史标签、分页、拒权及原引用保持。
- [x] 2.2 实施 IP-03：闭合缺路由/隐匿404/缺工序配置/空会话的状态，修复编制窗口布局与可操作性，并按D-13补齐编制业务名称；`pnpm exec vitest run apps/web/test/api-client-openapi.test.ts apps/web/test/project-rule-compilation.test.tsx apps/web/test/ssr-shells.test.tsx scripts/deployment/material-domain.test.mjs` 及名称补案原契约/存储测试，验证取消/缺项无写及原编制回归。

- [x] 2.3 实施 IP-03/D-14：规则正文、精确来源、覆盖缺项和冻结基线差异的审阅；`pnpm exec vitest run apps/web/test/project-rule-compilation.test.tsx` 20 项通过，`pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts -g '工程规则编制读取精确来源' --retries=0` 1 项通过。桌面 Chrome 核对原文高亮、Escape 关闭、100% 双列和原生 200% 单列，保留截图及视口读回。

## 3. 基础实例接续业务

- [x] 3.1 实施 IP-04：完成可审阅的部署接续记录、实际工程绑定/服务/策略及基础包准备清单，说明原治理HTTP及真实复核发布顺序；`pnpm exec vitest run scripts/deployment/composition.test.mjs scripts/deployment/material-domain.test.mjs scripts/deployment/basic-read-ports.test.mjs`。现场输入与批准不足保持待办，不能只以文档完成记此项通过。

## 4. 原件预览与真实解析

- [x] 4.1 实施 IP-05：判定A06 PDF有效性并复现生产资源/渲染失败，修复实际根因；`pnpm exec vitest run apps/web/test/document-workspace.test.tsx`，并按IP-09资料浏览器用例核对有效/损坏PDF、翻页、缩放与下载同原件。
- [x] 4.2 实施 IP-05：在批准真实服务及实例配置更新后沿UI重试原PDF/DOCX；可观察检查为真实MinerU成果、原始响应工件、资料段与审计齐备，原件和历史失败/成功表格不变；缺服务不勾选。

## 5. 并发命令与来源影响

- [ ] 5.1 实施 IP-06：共享命令身份及确认冻结重试回归，独立验证陈旧版本与幂等冲突；`pnpm exec vitest run apps/web/test/api-client-openapi.test.ts apps/web/test/confirmation.test.ts packages/adapters/test/materials/postgres-material-store.test.ts`，跨标签/跨区段实机沿IP-09补验。
- [ ] 5.2 实施 IP-07：完整消费者沿原pending事件接续，修复经复现证实的注册/调度/事务缺陷；`pnpm exec vitest run scripts/deployment/lifecycle.test.mjs packages/adapters/test/project-rules/postgres-project-rule-store.test.ts packages/adapters/test/materials/postgres-material-store.test.ts`，实机须有实际被引用旧解析、影响及原回执，空引用不通过。

## 6. 登录恢复

- [ ] 6.1 实施 IP-08：复现并修复账号切换白屏/认证竞态或明确未复现限制，验证正常过期安全返回；`pnpm exec vitest run apps/web/test/routing-context-actions.test.ts apps/web/test/confirmation.test.ts`，可见Chrome登录、目标与当前权限真实读回，不延长TTL或自动重放写入。

## 7. 回归与逐问题复验

- [ ] 7.1 实施 IP-09：运行 `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts`，覆盖采用/预览/身份/编制及会话；三桌面尺寸、100%/200%原生缩放记录实际结果，失败trace保留。
- [ ] 7.2 实施 IP-09：用户当前可见Chrome逐项复验RAB-01～10和A08真实来源冻结/编制/反馈，同一步结束按D-19等用户核验；最终运行 `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`、`openspec validate repair-material-rule-acceptance-blockers --strict --no-interactive` 与 `git diff --check`，记录原有失败及本次限制，不提前创建verification、归档或勾父任务。
- [ ] 7.3 实施 IP-09/D-14：核对四份合成工程原件与成功解析，在持久实例沿真实模型编制首稿和反馈修订。逐条核对工程条件、量值边界、适用范围、原文追溯和缺项，留存实机读回、截图及持久备份，等待用户核验。

## 8. 工程规则编制质量复验

- [x] 8.1 实施 IP-10/D-15，验证版本提示、精确证据、逐范围覆盖、可执行判定和审阅就绪。施工图 §11 的聚焦测试、浏览器回归和生产构建通过。
- [x] 8.2 在持久实例冻结已采用的 GB 55033-2022 与五份拟真工程原件，真实 MiniMax 生成首稿和两次反馈修订。以正式选取器及求值器完成 13 个只读回放，核对条款与原文定位、缺项、跨区段和边界，保存持久备份和可见浏览器证据。用户于 2026-11-30 完成 A08-R3 草稿核验，认为规则较前一版有明显进步，希望进一步优化。

任务 7.3 的原样本复验保留两处语义不符合。任务 8.2 的正式规范、B01 草稿及用户核验结论见[复验记录](../../../artifacts/reorganize-materials-and-governed-project-rules/acceptance-checklist.md#a08-正式规范与工程规则编制复验2026-11-25)。A09 待发布授权。
