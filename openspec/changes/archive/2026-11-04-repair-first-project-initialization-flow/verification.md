# Verification

## 验收对象

- Change：`repair-first-project-initialization-flow`，schema `orchestrated-delivery`。
- 输入实现 HEAD：`360a9714ab5f71af5b499f07889ab8eb153c49e2`。
- 最终产品验收 HEAD：`360a9714ab5f71af5b499f07889ab8eb153c49e2`。之后的规格同步、归档和新轮步骤 0 记录仅为交付文档，不改变产品代码。
- 验收 Agent：主 Agent，承担本任务 Finalizer；辅助实现者只负责 IP-02，未代替最终核验。
- 已读取 proposal、三个 delta specs、design、implementation-plan、tasks 和实际实现及测试证据。`openspec instructions apply --json` 确认 5/5 task 完成。

## 结论

**PASS**。本次首次工程初始化修复覆盖 8 项 Requirement、17 个 Scenario（IF-S01～12 及保留的 5 个安装场景）、IP-01～04。基础维护可独立使用，权限和完整运行前置保持；工程测试及独立生产 UI 组合回归已完成。

本结论只覆盖修复及第二轮空白环境准备，不代表澄湾完整业务链或第二轮用户验收通过。第二轮在提交归档后从可见登录页开始，步骤 0 暂停，登录和后续业务必须逐步获得用户继续指示。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 实现及可观察证据 | 结果 |
| --- | --- | --- |
| 首次工程维护不依赖推理运行配置 / IF-S01 / IP-01 | `start.mjs` 无绑定分支装配真实 workspace/catalog；entrypoints 空白安装 HTTP 用例验证负责人改密后建立工程、空间修订并读回；独立生产 UI 从空安装经表单完成相同链路 | 通过；models、bindings、datasets 为空，无模型调用 |
| 同上 / IF-S02 / IP-01 | entrypoints 验证纯系统管理员读取 404、陈旧修订拒绝、同键重放、精确历史保留；workspace/api-ports 既有非成员和空间授权用例 | 通过；未增加角色或工程权限 |
| 基础维护就绪不代表处理运行就绪 / IF-S03 / IP-01 | workspace 缺 cleaning 时 ingestion 明确失败；真实 HTTP cleaning-exclusions 返回 500 / TERMINAL_FAILURE；原未装配业务路由和无绑定 Worker 拒绝用例保留 | 通过；不造空处理成功 |
| 同上 / IF-S04 / IP-01 | entrypoints 完整绑定缺模型、策略及数据集等失败用例；完整端口工厂保持原必需依赖 | 通过；不自动降级 |
| 首次工程初始化操作应连续且身份稳定 / IF-S05 / IP-02 | agent-audit-operations 浏览器用例先填写手工工程 ID/负责人，再创建账号；账号目录刷新后两项仍一致，新账号可选，成功开通才重置 | 通过 |
| 同上 / IF-S06 / IP-02 | 同一浏览器用例直接打开统一确认，分别取消账号/工程确认并验证零新增命令；每项确认只发送一次；成功结果提供关闭；confirmation 单测及高影响管理场景保留 | 通过 |
| 工程维护页面应区分缺项和读取故障 / IF-S07 / IP-01、03 | 真实 HTTP 初始 context-read 返回 preparing、3 个缺项且无伪造版本，修订后读取真实引用；独立生产 UI 经工程上下文菜单进入完整表单，保存工程和空间后刷新读回 | 通过 |
| 同上 / IF-S08 / IP-03 | AppShell 保留 forbidden/error 分支和原 HTTP 安全码；纯系统管理员浏览器用例验证中性无法访问；未向其展示工程正文 | 通过 |
| 无工程时提供按角色适用的真实下一步 / IF-S09、10 / IP-03 | SSR 验证服务端确认管理员有真实 `/ops/access` 链接、普通成员无管理动作；独立生产 UI 实际点击该链接完成初始化 | 通过 |
| 主动退出不继承旧账号工作落点 / IF-S11 / IP-03 | main 只在 logout 成功后 replace 到通用 login；read-only 和 view-mode 浏览器用例及独立生产 UI 角色切换验证不带旧 next | 通过 |
| 同上 / IF-S12 / IP-03 | read-only 保留匿名深链、强制改密深链、会话恢复、注销失败重试和延迟重复提交用例 | 通过 |
| 无工程安装先开放真实管理能力 / 空白安装可先登录和开通工程、无工程权限的管理员不能执行业务、工程开通与业务启用分别成立 / IP-01、04 | entrypoints 空白安装真实 HTTP 全链；独立生产 UI 组合回归；开通命令仍仅创建原访问事实，工程/空间业务修订为后续独立命令 | 通过 |
| 安装管理不得冒充业务运行就绪 / 无工程 Worker 不启动后台业务、已绑定工程不降级为管理启动 / IP-01、04 | 原 entrypoints Worker 拒绝及完整宿主失败测试；stage 保留 administration-api；四份安装/运维文档和 AGENTS 明确包含基础工程维护及完整运行边界 | 通过 |
| 安装文档、质量检查与新轮准备 / IP-04 | 完成下列检查；新独立 PostgreSQL/卷/工件目录/profile，只运行正式初始化；只读 122 表基线通过 | 通过；新轮尚未登录 |

### 可运行检查

测试命令使用 `NODE_OPTIONS=--max-old-space-size=8192`，全量类型/构建使用 24576 MiB。

| 命令 | 结果 |
| --- | --- |
| `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs` | 最新构建后 97/97 通过 |
| `pnpm exec vitest run packages/adapters/test/engineering-data/engineering-workspace.test.ts scripts/deployment/api-ports.test.mjs` | 17/17 通过 |
| `pnpm exec vitest run apps/web/test/confirmation.test.ts apps/web/test/ssr-shells.test.tsx apps/web/test/business-routes.test.ts packages/adapters/test/engineering-data/postgres-engineering-data-catalog.test.ts` | 4 文件，68/68 通过 |
| `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts apps/web/test/browser/read-only.spec.ts apps/web/test/browser/view-mode.spec.ts apps/web/test/browser/engineering-workspace.spec.ts` | 4 文件，67/67 通过，8.3 分钟 |
| `pnpm typecheck` | 通过；最新 `pnpm build` 也完成 TypeScript 编译 |
| `pnpm build` | 通过；Vite 提示大于 500 kB 的 chunk，不阻断本次构建 |
| `git diff --name-only -z -- '*.ts' '*.tsx' '*.mjs' \| xargs -0 pnpm exec eslint`（实现提交前） | 通过 |
| `git diff --name-only -z \| xargs -0 pnpm exec prettier --check`（实现提交前） | 通过；最后修改的 delta spec/tasks 另行检查也通过 |
| `openspec validate repair-first-project-initialization-flow --strict --no-interactive` | 通过 |
| 三项受影响主规格分别 `openspec validate <capability> --type spec --strict --no-interactive` | 全部通过；8 个 delta Requirement 块与同步后主规格逐块一致 |
| `openspec validate --specs --no-interactive` | 47/47 通过；无关规格存在原有 Requirement 长度警告 |
| `git diff --check` | 通过 |

工程证据根：`/home/joshua/.local/state/riskflow/acceptance/first-project-engineering-check-20261104-QyWbxN/evidence/`。保存 `regression-*-final.log`、`regression-build.log`、`regression-tests.log` 和首次失败日志；`unbound-ui-project-form.json/.png`、`unbound-ui-saved-readback.json/.png` 证明生产入口表单及刷新后正式读回。该组合回归使用独立 headless Chrome，仅属工程测试，绝不记为第二轮可见 UI 验收。

新轮证据根：`/home/joshua/.local/state/riskflow/acceptance/cw-v2-ui-round2-20261104-cDXTdK/evidence/`。`initialization.json` 与 `initial-empty-baseline.json` 证明只创建安装管理员：122 表中仅迁移 39、迁移锁 1、管理员 1、凭据 1、初始化安全审计 1；其余业务表、会话和登录尝试均 0。

### 核验中发现的问题与处理

实现检查点固定后无产品修复。固定检查点之前，真实 UI 组合回归暴露首次无工程业务修订时 catalog 的读取失败，已按 D-01 补齐获准用户的 preparing 投影并增加真实 HTTP 初始/修订后断言；没有创建假工程修订。

首次合跑有 1 个 entrypoints 失败，原因是当时构建未完成仍加载旧 dist；最新构建后独立重跑 97 项全部通过。首轮浏览器回归包含两个旧测试假设：肯定式缺权文案及普通用户默认完整视图；已按既有稳定行为调整断言/helper，最终 67 项全部通过。成功关闭 helper 同步改为接受关闭，真正取消路径保持。独立生产 UI 首次过快填写空间表单时被初始读取清空，未发提交；等待读取完成后填写、保存及刷新读回成功，保留 `unbound-ui-save-failure.*`，不将观察超时说成保存失败。

同步前核对旧主规格时，发现“仅管理”用语与批准的基础工程维护边界不一致，已在实现检查点的 delta 中完整修改原两项 Requirement，保留全部 5 个既有场景；未扩大代码范围或降低验收标准。

## 限定审计

无。此次未新增公开协议、角色、权限、事务、持久化结构、迁移或依赖，不触发额外限定审计。原安全校验由真实 PostgreSQL/HTTP、SSR 和浏览器回归共同核对；主 Agent 保留最终责任。

## 后续注意事项

- 第二轮在新实例执行步骤 0 后暂停；每个业务步骤仍须真实可见 UI 操作并待用户核验，工程回归不能替代。
- 资料上传、转换/清洗、规则发布和完整识别评估未在本 change 扩展；后续缺入口或配置时如实记录，不能后台代办。
- 本机工作区构建和 HTTPS 组合回归不证明签名发行、跨 VM、禁网、桌面客户端或 C38 本地 GPU 交付。
- 未运行全库浏览器套件。无关主规格的 strict 长度告警不在本次修复范围；受影响主规格 strict 及全库普通规格校验均已通过。
