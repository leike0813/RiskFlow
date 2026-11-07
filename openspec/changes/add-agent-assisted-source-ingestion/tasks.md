## 1. 契约与确定性处理

- [x] 1.1 实施IP-01公共来源/方案/更正/分类及任务契约；pnpm exec tsc -b packages/contracts。
- [x] 1.2 实施IP-02草稿正文解析及正式绑定复用；运行施工图解析及MinerU协议测试。
- [x] 1.3 实施IP-03有限整理执行与来源验证；pnpm exec vitest run packages/core/test/engineering-data/source-ingestion.test.ts。

## 2. Agent与耐久业务服务

- [x] 2.1 实施IP-04第七类Agent任务、只读工具及真实模型步骤；运行worker source-ingestion及共享Agent回归。
- [x] 2.2 实施IP-05迁移、草稿自动队列、workspace及确认续办；运行source-import与真实PG source-ingestion测试。
- [x] 2.3 实施IP-06精确整理来源监测导入及V3追溯；运行core及adapters monitoring回归。

## 3. 界面与生产组合

- [x] 3.1 实施IP-07分类/名称/返回修复及整理结果核对界面；运行Web组件与engineering-workspace浏览器场景。
- [x] 3.2 实施IP-08 HTTP、部署策略及Worker组合，更新操作文档和项目约束；运行HTTP及deployment回归。

## 4. 验证与原实例恢复

- [x] 4.3 按IP-04/08实施本地交付导向的宽松累计预算及独立单次输出，保留部署窗口和旧任务冻结策略，补多轮网关回归。
- [x] 4.4 按IP-05/07/08修复启动竞态、已成立任务续办、刷新来源、结果恢复入口及基础宿主助手任务读取，完成相关PG和浏览器回归。

- [x] 4.1 完成IP-01～08相关构建、依赖、lint/格式与严格规格校验，以及一次权限/事务限定审查；记录真实命令和结果。独立审查提前结束，用户于2026-11-07明确授权主Agent补做最终核验并保留原结论，补充核验已完成，见targeted-audit.md。
- [x] 4.2 完成IP-08原实例备份、升级及真实模型证据，保留11份资料；通过可见UI回到当前监测智能整理子步骤并暂停用户核验，不代签用户通过。

4.2已取得原实例备份、000065迁移及来源数量/引用一致证据；原Chrome已显式选择两份既有监测资料并发起真实模型任务。首次模型响应和目录工具完成，第二次模型请求触发request.context-quota预算检查，任务terminal-failure，未形成整理方案。新阻塞CW-UI-0030及UI恢复/阅读问题已记入验收记录；当前暂停用户核验，4.2保持未完成，不生成verification或归档。

2026-11-07后续：CW-UI-0030已修复并再次备份升级原实例。原Chrome一次显式提交创建v2任务，真实MiniMax终态completed，4次受权工具读取、1次模型调用、1个候选、累计上下文12946/32768，预算数值及模型保持不变。但该次UI响应HTTP409 IDEMPOTENCY_CONFLICT，页面清除了已实际创建的workspace入口，未展示结果；新阻塞CW-UI-0033已记录。未重复发起、确认整理或导入事实，4.2仍未完成。

本次预算修复的补充工程证据：完整实际输入经真实gateway和隔离fetch发送成功，输入上界加输出预留29249/32768；部署4项、Worker/Runner/PG/gateway定向100项通过；构建、lint/格式、依赖边界与严格change校验通过。本轮浏览器整组11/12通过，受影响资料/监测场景通过，历史URL场景单独复跑通过，不覆盖上轮整组12/12的既有记录。真实模型、升级与UI失败证据见验收记录的CW-UI-0030修复段及本轮根evidence下budget-repair文件。

## 已取得的工程证据（2026-11-07）

最新续修结果：上述4.2已完成，原Chrome经“恢复已有整理任务”打开先前真实MiniMax完成的v2方案；本次不重新分析、不保存方案或导入事实。v3额度已装配于新任务配置；旧v1失败/v2完成任务保持原引用和用量。原实例11份资料、101段及监测批次/快照0不变，详见验收记录最新段。

- `pnpm exec vitest run scripts/deployment/basic-read-ports.test.mjs scripts/deployment/source-ingestion.test.mjs apps/web/test/source-ingestion.test.tsx apps/worker/test/engineering-data/source-ingestion/runtime.test.ts packages/adapters/test/engineering-data/source-ingestion/service.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts`：最新6文件82项通过。包括实际C03/C08并发恢复、任务创建后中断复用、真实gateway两轮合成90000上下文/10000输出、宽松任务额度不能突破部署窗口、基础宿主HTTP助手任务读取。
- `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts --grep '监测导入经资料智能整理' --retries=0`：最新1场景通过，含多轮持续刷新、刷新后冻结来源、已有任务恢复及原监测导入/策略/快照流程；隔离合成实例，不代表原工程用户核验或本地GPU性能。该命令没有重跑全部12场景。
- 最新 `NODE_OPTIONS=--max-old-space-size=16384 pnpm build` 通过，日志 `/tmp/riskflow-si-round-repair-build.log`；相关ESLint、依赖边界/策略、格式、diff和严格change校验通过。中途直接tsc曾触及Node默认4GiB堆上限，未变更项目依赖。
- 本次未创建Git检查点或verification，未归档；最终工件需与获准提交后的固定实现检查点对应。原独立审查结论保持未完成，主Agent依原用户授权补核验，未重开审计。

- `NODE_OPTIONS=--max-old-space-size=16384 pnpm build`：通过，包含 contracts、core、adapters、API、Worker 和 Web。
- `pnpm exec vitest run packages/adapters/test/engineering-data/document-conversion.test.ts packages/adapters/test/engineering-data/document-conversion/mineru/protocol.test.ts`：69 项通过。
- `pnpm exec vitest run apps/worker/test/engineering-data/source-ingestion apps/worker/test/agent-runtime packages/core/test/agent-runtime/agent-runtime.test.ts`：59 项通过；使用合成模型响应验证运行契约，不代替真实 MiniMax 取证。
- `pnpm exec vitest run packages/adapters/test/engineering-data/source-ingestion/service.test.ts`：13 项通过，包含真实隔离 PostgreSQL、外部登记中断后的重试、同键变载荷拒绝、并发续办及单工作区失败隔离；另验证 Agent 未完成/失败不得保存、未读来源不得成为方案以及草稿原件错绑拒绝。
- `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs -t '空白安装经真实管理 HTTP'`：1 项通过，包含正式解析重复提交的幂等重放。
- `pnpm exec vitest run scripts/deployment/source-ingestion.test.mjs packages/adapters/test/engineering-data/source-ingestion/service.test.ts`：17 项通过，包含统一 Runner 的目录读取、切片读取、候选校验及完成结果持久化。
- `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/lifecycle.test.mjs packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/adapters/test/engineering-data/context-source/source-import-service.test.ts packages/adapters/test/engineering-data/monitoring/monitoring-workspace-service.test.ts`：174 项通过。
- `pnpm deps:check`、`pnpm deps:policy`、`openspec validate add-agent-assisted-source-ingestion --strict --no-interactive`：通过。
- `pnpm exec vitest run apps/web/test/source-ingestion.test.tsx apps/web/test/document-workspace.test.tsx apps/api/test/http-shell.test.ts packages/core/test/engineering-data/source-ingestion.test.ts packages/core/test/engineering-data/monitoring.test.ts`：107 项通过。
- `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts --retries=0`：最终整组 12 场景全部通过，含分类、草稿自动解析、元数据编辑、原件/正文、历史修订、资料理解及确认、区段选择、监测单位换算、V3 样本、计算策略与快照。
- 最终 `NODE_OPTIONS=--max-old-space-size=16384 pnpm build`：通过，日志 `/tmp/riskflow-si-final-build.log`。改动代码 ESLint、改动代码与文档 Prettier、`git diff --check`：通过。未带内存参数的中途构建曾因 Node 默认堆上限退出，最终命令使用项目施工图要求的内存参数。

权限与事务限定审查见 `targeted-audit.md`，独立审查结论仍为未完成；用户已明确授权主Agent补做本轮最终核验，补充核验已完成。原实例升级与真实模型、可见UI取证由4.2分别记录，不代签用户通过。
