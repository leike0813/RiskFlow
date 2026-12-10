# 实际交付与交接

## 当前状态与成果

本 change 只补齐范围条两个选择器的选项来源，不新增业务能力、读面、写命令或依赖。已落地：

- `apps/web/src/app/scopeOptions.ts`（IP-01）：`spatialScopeOptionsFrom`、`processNodeOptionsFrom` 两个纯映射，`readProcessModelRelease` 读取组合，以及工程门禁内的 `useScopeRibbonOptions` 钩子。
- `apps/web/src/main.tsx`（IP-02）：在 `EngineeringGate` 内新增 `AppWithScopeOptions` 薄包装，把两个选项集合传给 `App`；`App`、`AppShell`、`ScopeRibbon` 的 props 与写入规则未改。
- `apps/web/test/scope-ribbon-options.test.ts`（IP-03）：映射与读取组合的 10 个用例。
- `apps/web/test/browser/simplified-workflow-acceptance.spec.ts`（IP-04）：范围条用例改为按真实选项取证——断言两个选择器提供既有读面返回的选项、经范围条选择写回地址栏、路径不变、换单元清工序、零写命令，并保留单元页动作与范围深链恢复断言。
- `docs/user-guide/risk-workflow.md`、`docs/user-guide/engineering-data.md`（IP-05）：范围条可直接选择评估单元与本次工序，读不到选项时只保留当前值。

与 proposal 完成判据的对应结论：

| 判据 | 结论 |
| --- | --- |
| 1. change 严格校验退出码 0 | 满足：`openspec validate simplify-09-wire-scope-ribbon-options --strict --no-interactive` 为 valid |
| 2. 已选工程下提供真实选项，选择写回 URL、pathname 不变、零写命令 | 部分满足：映射与读取组合有本机单元证据；实机终态未取证（宿主缺容器运行时） |
| 3. 无工程、无工序模型发布或读取失败时不呈现虚假选项 | 满足（单元测试覆盖空视图、无成员、非工序模型正文、非法引用与空标识） |
| 4. 迟到的旧选项读取不污染当前范围 | 依赖既有 `usePageQuery` 的取消与序列号语义，本 change 未新增第二套；本机未新增专门用例，实机未取证 |
| 5. 本机可运行检查通过，实机受阻时如实记录 | 满足：本机检查全部通过；实机命令如实记为未运行 |
| 6. 文档与验收规格与接线后的真实入口一致，无「待定」标签 | 满足 |

新增 Requirement 已同步到 `openspec/specs/platform/web-shell-interaction-primitives/spec.md`；既有 Requirement 的正文与场景未改写。设计图见 `design.md` 的「变更总览」，与实际接线一致：两个既有读面经新模块进入 `App`，`AppShell` 与 `ScopeRibbon` 只消费既有 props。

## 验收结论

本机可验证部分为 PASS；实机终态为 BLOCKED（宿主缺容器运行时），不以静态通过替代。

| Requirement / Scenario | IP-ID | 结论 | 依据 |
| --- | --- | --- | --- |
| 范围条的评估单元与本次工序选项必须来自既有读面／已选工程下提供真实选项 | IP-01、IP-02、IP-03、IP-04 | 本机 PASS／实机 BLOCKED | 单元测试覆盖映射与读取组合；实机命令 `pnpm test:browser …` 因 `Could not find a working container runtime strategy` 未运行 |
| 同上／读面缺失或失败时不呈现虚假选项 | IP-01、IP-03 | PASS | 单元测试：空视图、无工序模型成员、非工序模型正文、非法引用与空标识都不产生选项 |
| 同上／选项读取的迟到响应不污染当前范围 | IP-02 | 依赖既有契约／实机 BLOCKED | 复用 `usePageQuery` 的取消与序列号丢弃；本机未新增专门用例，实机未取证 |

结论边界：本 change 不新增读面、写命令与依赖；范围条写入规则、路由与别名、共享组件 props、确认原语均未改动。

## 实际验证

| Requirement / Scenario / IP-ID | 命令或操作 | 环境/版本/样本 | 结果 |
| --- | --- | --- | --- |
| IP-06／全部 | `pnpm build`（`tsc -b && vite build apps/web`） | Node 24 / pnpm，Windows 10.0.19045 x64，`NODE_OPTIONS=--max-old-space-size=12288` | 通过 |
| IP-03、IP-06／全部 | `pnpm test apps/web/test` | vitest 4.1.11 | 通过：23 个文件 / 373 个用例（新增 10 个） |
| IP-06／全部 | `npx eslint apps/web` | 仓库既有配置 | 0 问题 |
| IP-06／全部 | `npx prettier --check --end-of-line auto`（本轮 12 个文件） | 仓库既有配置 | 通过 |
| IP-06／全部 | `openspec validate simplify-09-wire-scope-ribbon-options --strict --no-interactive` | OpenSpec CLI | valid |
| IP-06／全部 | `openspec validate --specs --no-interactive` | OpenSpec CLI | 53 passed, 0 failed |
| IP-04 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --list apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | Playwright 1.63.0 | 通过：8 个用例被收集 |
| IP-04／实机 | `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts` | 需真实宿主；本机已装 `chromium-1243`，缺容器运行时 | 未运行：`startBusinessBrowserServer` 抛 `Could not find a working container runtime strategy` |
| IP-05 | 逐篇核对两篇用户指南与 `docs/user-guide` 禁用表述检索 | 本机 | 通过：无「待定」「即将支持」「占位」 |

样本与标注：验收使用既有合成工程，文档与证据沿用「合成样本，待甲方复核」标注；本 change 未复制资料正文或受限会话内容。

## 审查与问题处理

- **更正 S08 观察项的事实描述**：S08 归档证据把接线写成「壳层新增工序模型读面」，核对 `operations.ts` 与 `/scope` 页后确认两个读面都已存在，缺的只是壳层选项来源。已归档工件不改写，更正记录在本 change 的 proposal、investigation 与本文件。
- **更正 S08 验收规格中从未执行的错误断言**：范围条选项值按 `ScopeRibbon` 的 `scopeValue` 表达为 `实体:版本`，地址栏按 `context.ts` 表达为 `实体@版本`；原用例把地址栏值直接与选项值比较（两处），在真实宿主上会失败。本次改为双向转换后比较，并保留「同一份精确引用」的语义。
- **标签口径**：评估单元标签取工程上下文读的 `name`、缺项回落实体标识；工序标签取 `processKind`、缺项回落节点标识。已知限制：同名评估单元在范围条下拉中会显示同名，选项值仍是精确引用；`/scope` 页的 `spatialRevisionSelectionLabel` 需要完整业务修订（含里程与生效期），工程上下文读不提供这些字段，因此不在范围条复用，也不合并两套读面。
- **失败呈现边界**：选项读取失败、无工程或无工序模型发布时选项为空，范围条沿用既有当前值兜底；按 D-05 不新增状态标签或文案，该边界在此记录。
- **与施工图的偏差**：IP-03 的读取组合测试用 `vi.hoisted` 加 `importOriginal` 部分替换两个既有读函数（施工图只写 `vi.mock`）；IP-04 的断言按当前 `ScopeRibbon` 的选项值格式实现。两者都不改变公共契约。
- **未自行补设计**：未新增读面、写命令、依赖与迁移；未改 `App`、`AppShell`、`ScopeRibbon`、`packages/*`、`apps/api`、`apps/worker`、`playwright.config.ts` 与既有浏览器规格。

## 未完成事项与下一步

- 实机浏览器验收未运行：本机缺容器运行时（用户决定只安装 Playwright Chromium）。在具备容器运行时的宿主上重跑 `pnpm test:browser apps/web/test/browser/simplified-workflow-acceptance.spec.ts`，即可把范围条选项与选择写回的实机终态补齐。
- 原生缩放取证仍需 Linux Xvfb 与 `xdotool` 宿主，本机不可用。
- 范围条评估单元选项与 `/scope` 页单元列表来自不同读面，可能存在差异；本 change 按各自读面呈现，未合并，也未推断一致性。
- `docs/delivery/acceptance.md` 的证据分层索引不在本轮更新。
- S08 归档证据中的观察项描述已过时（接线不再需要新增读面）；归档工件保持原样，更正以本 change 为准。
