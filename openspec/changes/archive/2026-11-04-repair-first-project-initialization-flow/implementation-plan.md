# Implementation Plan

## 1. 实施基线与权威来源

Base `3d804139d3c08205513b08b349f3511db61ed162`；直接依赖已归档 `enable-project-free-administration-startup`、`redesign-engineering-workspace` 对应主规格及现有 C06/C11 公共接口。事实来自本 change specs、D-01～D-05、真实 UI 阻塞证据与当前生产代码。不读取研究原件或引入依赖。

## 2. 复用与接缝

| IP-ID | 现有符号 | 复用方式 | 保持 |
| --- | --- | --- | --- |
| IP-01 | createDeploymentApiV1、PostgresEngineeringWorkspaceAdapter | 无绑定装配真实工作区；仅清洗读取依赖可缺省 | C06 授权、C11 修订、事务、审计 |
| IP-02 | AccessPage、ProjectOpeningForm、ConfirmButton、CommandConfirmationDialog | 直接打开同一确认控制器，draft 提升到稳定父层 | 冻结命令、高影响确认、取消零请求 |
| IP-03 | App 无工程门禁、main onLogout、AppShell 工程状态 | 角色适用入口、主动退出清理旧 next、中性错误 | 匿名深链、失败不注销、目标隐匿 |
| IP-04 | 正式部署初始化、生产构建、可见 Chrome | 安装文档、核验、提交和新轮步骤 0 | 独立空库、逐步暂停、旧现场 |

## 3. 代码变更映射

| IP-ID | Scenario | 文件与符号 | 精确变化 |
| --- | --- | --- | --- |
| IP-01 | IF-S01～04、07 | `scripts/deployment/start.mjs` createDeploymentApiV1 | 无绑定分支注入现有 engineeringWorkspace 和 engineeringDataCatalog，后者承载 Web 壳层已有 context-read；均消费真实基础宿主 provider，完整分支不放宽 |
| IP-01 | IF-S01～04 | `packages/adapters/src/engineering-data/workspace/postgres-engineering-workspace-adapter.ts` options/readIngestion/readCleaningExclusions | cleaning 可选，需它的读取先返回原 TERMINAL_FAILURE；其它方法不造替身 |
| IP-01 | IF-S01～04、07 | `scripts/deployment/entrypoints.test.mjs` 空白安装真实管理 HTTP 用例 | 增加负责人修订工程、当前/历史读回、空间修订、同键重试、拒绝管理员/非成员，以及未配置处理失败 |
| IP-01 | IF-S03 | `packages/adapters/test/engineering-data/engineering-workspace.test.ts` | 扩展现有 fixture 验证无 cleaning 的基础读写可用、处理读取失败 |
| IP-02 | IF-S05～06 | `apps/web/src/pages/ops/AccessPage.tsx`、`pages/project/ProjectOpeningForm.tsx` | 工程 draft 父层持有，账号刷新保持，开通成功重置；pendingIntent 后自动进入唯一确认 |
| IP-02 | IF-S06 | `apps/web/src/components/ConfirmButton.tsx`、`shared/CommandConfirmationDialog.tsx` | 首次自动打开支持在原 invalidation effects 后生效且仅一次；成功态关闭不作取消 |
| IP-02 | IF-S05～06 | `apps/web/test/browser/agent-audit-operations.spec.ts`、`apps/web/test/confirmation.test.ts` | 调整旧三击路径并验证取消零请求、单次提交、标识稳定；只在需要时扩展对应确认测试 |
| IP-02 | IF-S06 | `apps/web/test/browser/engineering-workspace.spec.ts`、`identification-review.spec.ts`、`assessment-warning-response.spec.ts`、`risk-level-response-verification.spec.ts` | 共享确认的成功关闭 helper 适配“关闭”，失败/取消路径仍保持原动作；不改变业务用例范围 |
| IP-03 | IF-S08～10 | `apps/web/src/app/App.tsx`、`shell/AppShell.tsx` | 无工程门禁提供角色适用引导与真实入口；工程安全隐藏态不肯定断言缺权 |
| IP-03 | IF-S11～12 | `apps/web/src/main.tsx` onLogout | 只在实际登出成功后导航不带旧 next 的通用登录入口，失败维持原状态 |
| IP-03 | IF-S08～12 | `apps/web/test/ssr-shells.test.tsx`、`browser/read-only.spec.ts`、`browser/view-mode.spec.ts` | 复用现有断言验证无工程引导、显式退出与匿名深链分别成立 |
| IP-04 | 全部 | `docs/getting-started.md`、`docs/operations/deployment.md`、`deployment/OPERATIONS.md`、`deployment/ACCEPTANCE.md`、`AGENTS.md` | 基础工程维护与完整运行前置的准确边界及首次流程 |
| IP-04 | 新轮起点 | `references/acceptance/cw-v2-ui-20261104/验收记录.md`、新轮同级记录 | 旧轮阻塞与修复引用保留，新轮只初始化管理员并打开可见登录页 |

## 4. 调用与副作用顺序

IP-01 / IF-S01、IF-S07 还联动 `packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts` 的 readContext：原 C06 授权成功且无首修订身份时返回现有 preparing 缺项投影；坏当前引用仍失败。由 entrypoints 真实 HTTP 用例覆盖初始读取及修订后真实引用，不新增协议。

工程命令：Cookie 会话 → 原 C06 当前资格 → C11 reviseContext → 原事务、版本与幂等、审计及事件 → 原工作区读回。任何失败保留已有事实，不自动换预期版本。UI 确认只冻结一次身份与载荷，输入/路由/认证变化令未提交确认失效，成功结果只关闭展示。

## 5. Schema、状态与持久化落实

不改 DTO、HTTP 错误码、路由激活、角色或数据表。完整工作区装配仍严格；只将已有内部 cleaning reader 可选化。缺依赖用原技术失败，不输出伪造成功。404 继续隐匿目标，文案不推断角色不足。主动退出成功才替换导航，异常恢复仍走原会话流程。

## 6. 验收证据矩阵

| Scenario | IP-ID | 证据与关键断言 | 可运行命令 |
| --- | --- | --- | --- |
| IF-S01～04、07 | IP-01 | 独立 PostgreSQL，零模型启动，负责人保存并读回工程/空间；历史/幂等/无权失败；未配置处理不成功 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/engineering-data/engineering-workspace.test.ts scripts/deployment/api-ports.test.mjs` |
| IF-S05～06 | IP-02 | 真实浏览器现有管理用例，直接确认、取消零请求、目录刷新标识保持 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts` |
| IF-S08～10 | IP-03 | SSR 角色引导与安全状态，不写脆弱整段文案断言 | `pnpm exec vitest run apps/web/test/ssr-shells.test.tsx apps/web/test/confirmation.test.ts apps/web/test/business-routes.test.ts` |
| IF-S11～12 | IP-03 | 登出不带旧 next；匿名深链恢复；注销失败维持页面 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/view-mode.spec.ts` |
| 全部 | IP-04 | 类型、生产构建、相关格式/lint、strict；旧轮不改写，新轮零业务基线及可见登录页 | `pnpm typecheck`、`pnpm build`、`openspec validate repair-first-project-initialization-flow --strict --no-interactive` |

TypeScript 全量命令沿本机既有取证使用 `NODE_OPTIONS=--max-old-space-size=24576`；测试 8192 MiB。不将测试临时库数据算为新轮 UI 产出。

## 7. 文件清单与升级条件

允许修改仅为第 3 节文件及本 change/对应三项主规格；新轮验收记录可新建。若发现需新增公开契约、迁移、权限或推理配置/上传能力，回到 design 明确并升级，不夹带实施。不覆盖用户改动、不装依赖、不启动开发服务器。对已批准语义内普通问题在本任务内修复回归。

## 8. 验收 Agent 授权与限定审计

主 Agent 负责收尾 verify、范围内回归和 verification；辅助实现者只处理 IP-02，不承担最终验收。无新增权限、迁移或依赖，不触发额外专项审计。完成后同步主规格、归档并提交，不推送。新轮只执行步骤 0，之后依用户逐步确认推进。
