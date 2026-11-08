# 实施检查记录

2026-11-08 收口状态：用户已核验 V2 整理结果并同意归档。12/12 tasks 完成，三份主规格同步，最终核验及 W-01 失败证据修复见 [verification](../verification.md)。归档后用户另行授权提交并推送，本次 Git 交付包含实现与归档，提交身份以 Git 历史为准。详见[实机续验记录](../../../../../references/acceptance/agent-budget-v2-20261108/验收记录.md)。下文保存实施结束时的工程证据与当时尚未切换实例的事实，不覆盖后续核验结论。

日期：2026-11-08。实施基线：`9bc170462ead049003c6e303950b80f923ebd78a`。本记录保存 apply 阶段工程证据，不替代 Finalizer 的 verification 或用户逐步 UI 核验。

## 实现范围

IP-01–IP-07 已落实：V1/V2 冻结预算并存，任务 turn 与累计加权 token 双控，共享 `input + 4 × output` 计量；每 loop 独立 128K 生成保险丝受实际端点能力收窄；V2 不以累计模型/工具次数限制正常 loop。跨 turn 保存公开对话及校验反馈，窗口压力下整理；重复工具保护与恢复游标持久化。

辅助评分仍以一次评估的全部判断指标为一个任务，2 turns / 512K；RI-S57 为 3 turns / 512K。RI-S57 使用专用执行台账，不另建同一 Agent 复审。066/067 迁移在隔离测试库执行，未在原验收实例执行。

部署示例使用新的不可变版本引用；新策略未激活到原验收实例。工具观察读取沿宿主既有受权工件接口，不向 Agent 暴露通用文件读取能力。

## 自动验证

下列为本轮实际执行结果；测试组有交叠，不相加为独立测试总数。

| 范围              | 命令或入口                                                                                                                                                                                                                                                                                                                                                                                                                                                                 | 结果                                                                      |
| ----------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- |
| IP-01/03/04/06/07 | `pnpm exec vitest run packages/core/test/agent-runtime/agent-runtime.test.ts packages/core/test/model.test.ts apps/worker/test/agent-runtime/runner.test.ts packages/core/test/identification/candidate-finalization.test.ts apps/worker/test/identification/candidate-finalization packages/adapters/test/model/network-api-model-gateway.test.ts packages/adapters/test/model/llamacpp-model-gateway.test.ts packages/adapters/test/deployment/policies-readers.test.ts` | 9 文件、269 项通过                                                        |
| IP-02/06          | `pnpm exec vitest run packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/adapters/test/agent-runtime/migration-idempotency.test.ts packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts`                                                                                                                                                                                                    | 3 文件、41 项通过；覆盖真实数据库角色及迁移重入                           |
| IP-05             | tasks 3.1、3.2 所列既有领域测试                                                                                                                                                                                                                                                                                                                                                                                                                                            | 7 文件、100 项通过                                                        |
| IP-07             | tasks 3.4 所列配置与部署测试                                                                                                                                                                                                                                                                                                                                                                                                                                               | 4 文件、97 项通过；最后修正示例版本引用后，策略 reader 单独复验 37 项通过 |
| IP-07/08          | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts`                                                                                                                                                                                                                                                                                                                                                | 16 项一次通过，1 项登录等待超时后自动重试通过；该项记为 flaky             |
| IP-08             | `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`                                                                                                                                                                                                                                                                                                                                                                                                                   | 通过；最后 Runner 接线后另运行 worker TypeScript build，通过              |
| IP-08             | `pnpm lint`、`pnpm deps:check`                                                                                                                                                                                                                                                                                                                                                                                                                                             | 通过；依赖检查 825 modules / 3064 dependencies                            |
| IP-08             | 本 change 的严格 OpenSpec 校验、`git diff --check`                                                                                                                                                                                                                                                                                                                                                                                                                         | 通过                                                                      |
| IP-08             | 本轮改动文件 Prettier 检查，不含原有 `references/research/`                                                                                                                                                                                                                                                                                                                                                                                                                | 78 文件通过；最后变更的三份部署 JSON 单独复验通过                         |

关键边界包括：同 turn 多 loop；可修复打回才新建 turn；恢复不增加 turn、不重复工具或已结算模型请求；未知 usage 保守结算；无重复调用仍可由累计预算终止；50 次有进展工具 loop 不被旧次数上限阻断；上下文与工具保护窗口有界。RI-S57 的结算后中断重放由 core、worker 和数据库测试覆盖。

## 真实服务证据

[网关与首次业务证据](runtime-evidence-20261108.json) 保存真实结构化输出、embedding、stream 三项 smoke 及首次 V2 业务运行。第一次网关测试因旧远端 embedding 不可用而失败（`MODEL_SERVICE_UNAVAILABLE`）；按既有运维记录使用获授权本机 Ollama 服务后，三项通过。Embedding 为 `qwen3-embedding:4b`、2560 维，实际服务版本 0.34.1。未将首次失败隐藏为通过。

最后实现状态下，使用真实 MiniMax 网关、隔离 PostgreSQL 生产组合与合成 CSV 执行资料整理：

```sh
RISKFLOW_SOURCE_INGESTION_LIVE=1 \
RISKFLOW_SOURCE_INGESTION_LIVE_REPORT=/tmp/riskflow-budget-smoke-8WhXxI/source-ingestion-v2-live-final.json \
pnpm exec vitest run scripts/deployment/source-ingestion.test.mjs -t '统一 Runner'
```

结果：1 项通过，3 项因名称过滤未运行；任务 `completed`，1 turn、1 模型 loop、2 工具动作。输入 26993、输出 898，加权累计 **30585**，质量 `reported`，剩余预留归零。[最终业务摘要](source-ingestion-v2-live-final.json) 保存结果引用与游标，作为最终用量依据。该次首轮成功，未发生修正反馈；跨 turn 反馈不宣称获得真实模型多轮证据。

网关 smoke 使用 `RISKFLOW_NETWORK_API_SMOKE=1`，配置、秘密和报告路径位于受限临时目录 `/tmp/riskflow-budget-smoke-8WhXxI/`。配置为 `models-local.json`，秘密为 `secrets.json`，通过报告为 `report-local.json`；调用 `pnpm exec vitest run packages/adapters/test/model/network-api-model-gateway.smoke.test.ts`。仓库证据不保存秘密或思维链正文。

## 尚未完成的验收与收口

任务完成度为 10/12。4.2 的自动浏览器部分已完成，但原验收实例未切换，未恢复逐步可见 UI 人工核验；4.3 的真实服务与业务证据已完成，尚未形成新的实现 Git 检查点并交由 Finalizer 正式核验。未创建 verification、未提交本轮预算代码、未同步主规格或归档本 change。

真实证据使用合成资料和隔离库，不证明原案例语义质量或生产授权。未进行 llama.cpp / GPU / 禁网本地交付取证。V2 模型请求预留剩余加权余额，网关再按实际协议收窄；若端点未提供可靠 usage，按预留上界结算，可能直接耗尽任务余额，不能当作精确计量。
