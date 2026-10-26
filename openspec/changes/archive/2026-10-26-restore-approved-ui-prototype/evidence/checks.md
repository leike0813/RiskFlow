# 技术核验记录

日期：2026-10-26。合成样本，待甲方复核。此记录不构成视觉或业务验收通过。

| 检查 | 结果 | 说明 |
|---|---|---|
| `NODE_OPTIONS=--max-old-space-size=16384 pnpm build` | 通过 | 最终产品代码正式构建；有既有大分块提示 |
| `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck` | 通过 | 最终工作树 TypeScript 项目引用检查；默认堆会 OOM，沿交接使用 16 GiB |
| Web／契约／部署接线 Vitest | 9 文件、161 项通过 | design-system、ssr-shells、confirmation、routing-context-actions、api-client-openapi、quality、c32-read-surface、c34-assessment-response-read、deployment/api-ports |
| API 与身份授权 Vitest | 2 文件、96 项通过 | 本轮重跑 http-shell、local-identity-project-authorization |
| 工程／资料／评估／预警／配置／总览 Vitest | 6 文件、178 项通过 | engineering-workspace、postgres-engineering-data-catalog、postgres-risk-assessment-engine、postgres-warning-lifecycle-adapter、assessment-config、risk-dashboard |
| 指标名称精确读取 Vitest | 2 文件、31 项通过 | postgres-assessment-configuration-adapter、postgres-knowledge-governance-read；唯一内容、同内容重复发布、歧义、精确版本、无权、历史缺名和技术故障 |
| 受影响 Playwright | 140 个不同用例分批通过 | 7 套件整批 137 通过、3 个旧定位器失败；修复后 3 项定向重跑全部通过。原失败批次仍为失败，不声称整批零失败 |
| 全站取证 Playwright | 27 入口、36 个滚动区 | 最终正式构建、真实 API 与隔离 PostgreSQL；脚本无 pageerror，visualReview 保持 pending；review.html 内嵌清单与本次索引同步 |
| 原生 Chrome 窗口／缩放 | 6 组合完成 | 三窗口 × 100%／200%，见 native-zoom.json；pageErrors 为空 |
| 集中审阅页 | 27 入口导航通过 | 内嵌生产清单与 production-pages.json 完全一致；逐项导航无 pageerror，检查时屏蔽图片请求 |
| `pnpm lint` | 通过 | 无新增 lint 错误 |
| `pnpm format:check` | 通过 | 最终产品、测试与 verification 等收口工件均通过；格式修正使用临时结果与 apply_patch |
| `git diff --check` | 通过 | 未提交、未切分支 |
| `openspec validate restore-approved-ui-prototype --strict --no-interactive` | 通过 | 规格工件语法校验，不表示全部任务完成 |

本轮执行的可复现命令：

```bash
pnpm exec vitest run apps/web/test/design-system.test.tsx apps/web/test/ssr-shells.test.tsx apps/web/test/confirmation.test.ts apps/web/test/routing-context-actions.test.ts apps/web/test/api-client-openapi.test.ts apps/web/test/quality.test.tsx packages/contracts/test/c32-read-surface.test.ts packages/contracts/test/c34-assessment-response-read.test.ts scripts/deployment/api-ports.test.mjs
pnpm exec vitest run apps/api/test/http-shell.test.ts packages/adapters/test/auth/local-identity-project-authorization.test.ts
pnpm exec vitest run packages/adapters/test/engineering-data/engineering-workspace.test.ts packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts packages/core/test/assessment-config/assessment-config.test.ts packages/core/test/risk-dashboard/risk-dashboard.test.ts
pnpm exec vitest run packages/adapters/test/assessment-config/postgres-assessment-configuration-adapter.test.ts packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts
pnpm test:browser apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/quality.spec.ts apps/web/test/browser/ui-restoration.spec.ts --workers=1 --retries=0 --output=test-results/ui-restoration-final
xvfb-run -a -s '-screen 0 2560x1440x24' node apps/web/test/browser/ui-restoration-native-zoom.mjs
```

本轮名称测试首次运行发现缺读取能力时触发 Schema 错误，已在新窄读入口收口为名称缺席；测试夹具用途码及连续发布命令时点已修正，最终 31 项通过。早期失败不计通过。

完整浏览器批次中的历史矩阵用例曾把新加入的 P/C 汇总表与等级分布表一起计数。已按业务表头收窄原定位器，并在同一用例增加 P/C 汇总随精确矩阵切换的计数验证；以下定向重跑 1 项通过，原失败 trace 保留在 `test-results/ui-restoration-final/assessment-warning-response-同一定义发布新矩阵后历史落点按两个冻结版本分组-chromium/trace.zip`，重跑使用独立输出目录，未覆盖失败证据：

```bash
pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts --workers=1 --retries=0 --grep '同一定义发布新矩阵后历史落点按两个冻结版本分组' --output=test-results/ui-restoration-matrix-recheck
```

只读套件另两项旧定位器仍假定资料名称是第一列；新增访问状态、类别后失效。已按业务列头取得列位置，窄视口用例从同次真实目录取得资料名，继续验证全部行、精确版本键盘导航、自身区域滚动及可见性。以下 2 项重跑通过，原 trace 保留于 `test-results/ui-restoration-final/read-only-共享表格保留当前页全部行与行身份，且不引入第二套客户端分页-chromium/` 与 `read-only-缩小视口时二维表格在自身区域滚动，操作控件不被裁掉-chromium/`：

```bash
pnpm test:browser apps/web/test/browser/read-only.spec.ts --workers=1 --retries=0 --grep '共享表格保留当前页全部行与行身份|缩小视口时二维表格' --output=test-results/ui-restoration-table-recheck
```

关联投影的无可证明结果与主体正文分开处理，不能把该区的不可用当成关联事实通过。

合计重跑 19 个 Vitest 文件、466 项通过；未全量重跑 `pnpm test` 或全部浏览器文件。按本轮用户要求以代码结构分析为主，主会话与 scout 均未读取图片；截图与原生缩放生成不等于视觉签收。27 页结构及正式事实限制见 page-comparison.md，用户集中视觉审阅与业务合成验收仍未完成。

未改写历史数据、未部署替换现场软件、未创建 Git 提交或归档 change。
