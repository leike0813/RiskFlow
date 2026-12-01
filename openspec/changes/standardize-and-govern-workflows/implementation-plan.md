## 基线与证据

基线 `ab7a40cf2e6c37cd4d7b0f91da5c06d3dbfdb393`。以本 change 的 specs、D-01～D-05、现有领域 Schema、生产接线和基线自动化结果为事实。A08 复验工件用于真实模型与只读回放对照。

| IP-ID | 承接要求与场景 | 现有入口与实施 |
| --- | --- | --- |
| IP-01 | D-01，宿主开始和恢复、专用模型步骤 | `packages/contracts/src/workflows/` 增加共用描述和读写 Schema。 `apps/worker/src/workflows/` 为图、任务、模型步骤声明与登记。消费到 `apps/worker/src/{risk-flow,identification/graph,assessment,project-rules}/graph.ts`、Worker 模型步骤和 `scripts/deployment/{start.mjs,composition/}` 的组合入口。保持原图节点、状态及端口。 |
| IP-02 | D-02，管理员发布、恢复、并发、拒权 | `packages/adapters/src/postgres/` 的现有迁移登记器、加法版本表和事务单元。 `packages/adapters/src/auth/postgres-local-identity-access.ts` 提供当前管理资格衔接。API 沿 `apps/api/src/{app,http}.ts` 的 HTTP 目录、Cookie 和系统权限接线。Web 用 `apps/web/src/{app,shell,api,pages/ops}/` 的管理菜单、路由及确认交互。 |
| IP-03 | D-03/D-04，运行发布并行、预算和识别检索数量 | `packages/core/src/agent-runtime/`、`packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts` 与 `apps/worker/src/agent-runtime/runner.ts` 精确消费冻结策略。 `packages/adapters/src/workflow/postgres-workflow-adapter.ts` 和图部署组合冻结可达包，保留原互操作协议。 `scripts/deployment/start.mjs`、`scripts/deployment/composition/{identification,assessment,source-ingestion,project-rules,governance-preparation,response-model-step,calibration-task}.mjs` 解析版本并保持队列、入口与事件身份。派生 topK 接入既有检索策略和 V2 索引相容检查。 |
| IP-04 | D-05，B01 及历史会话缺范围 | `packages/contracts/src/{project-rules,workflows}/index.ts` 的编制清单和快照加法读取，`scripts/deployment/composition/project-rules.mjs` 在 `prepare-session` 固定每个空间值。 `apps/worker/src/project-rules/{composition,runtime}.ts` 将其注入新快照，维持当次证据工具与历史审计。 |
| IP-05 | 全场景最终证据 | 运行协议、治理和回归。只在实机结果已具备时记录相应结论，按 OpenSpec 验收角色和当前 HEAD 生成后置证据。 |

## 顺序与验证

1. IP-01 先闭合合同和注册表。运行 `pnpm exec vitest run apps/worker/test/risk-flow apps/worker/test/identification/graph apps/worker/test/assessment apps/worker/test/project-rules`。
2. IP-02 与 IP-03 共用公开版本契约，验证首次迁移、系统权限、原子收据、重复和并发、运行内精确绑定。运行 `pnpm exec vitest run packages/adapters/test/agent-runtime packages/adapters/test/retrieval apps/worker/test/agent-runtime scripts/deployment`，及相应管理集成测试。
3. IP-04 按现有编制校验和来源读取回归。运行 `pnpm exec vitest run apps/worker/test/project-rules packages/core/test/project-rules.test.ts packages/adapters/test/project-rules apps/web/test/project-rule-compilation.test.tsx`。
4. IP-05 运行 `pnpm typecheck`、与范围对应的 lint、`pnpm deps:check`、`pnpm test:browser` 的管理与既有业务入口用例、`openspec validate standardize-and-govern-workflows --strict --no-interactive` 和 `git diff --check`。用 B01 原冻结输入真实复验、记录输入 token 并完成 13 个只读回放。

`AGENTS.md` 的工作流包入口和版本约束随 IP-05 对齐。事务、迁移和 Web 管理路径的针对性测试归 IP-02；编制收口适配器和部署等待回归归 IP-04。

同一发布事务按 D-02 校验资格和基线再追加记录及审计。恢复按 D-03 先读既有快照；既有业务检查点、事务、领域事实和批准记录保持。若确需变更已批准公共契约、授权、事务或依赖，先修正获批设计。
