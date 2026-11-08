# IP-00 前置基线核验

记录日期：2026-11-08。目标change：unify-agent-turn-budgets-and-loop-guards。

## 结论

前置检查已完成；新预算实现尚未开始（0/12），IP-00未勾选。前置add-agent-assisted-source-ingestion已勾选12项任务，但没有固定Git检查点、verification或归档。现有HEAD为7dadf884aba5acbf63352bc75b745864f6b6eb27，不包含132个前置改动文件。

## 本轮实际核验

- `pnpm exec vitest run scripts/deployment/basic-read-ports.test.mjs scripts/deployment/source-ingestion.test.mjs apps/web/test/source-ingestion.test.tsx apps/worker/test/engineering-data/source-ingestion/runtime.test.ts packages/adapters/test/engineering-data/source-ingestion/service.test.ts packages/adapters/test/model/network-api-model-gateway.test.ts`：6文件82项通过。
- `pnpm exec vitest run apps/worker/test/agent-runtime/runner.test.ts packages/core/test/agent-runtime/agent-runtime.test.ts packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts packages/core/test/risk-assessment/scoring.test.ts`：4文件73项通过。
- `NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`：通过。
- 两个change各自的 `openspec validate <name> --strict --no-interactive`：通过。
- `git diff --check`：通过。
- 原生scout只读核对文件归属和收口状态，未修改文件、未重新开展独立审计。现有变更均可归属，暂存区为空。

以上检查不代表原实例用户核验通过，也不取代前置最终verification。未启动服务器、未调用业务模型、未操作验收库或可见UI、未安装依赖、未提交/切分支/归档。

## 需要的明确授权

在下面精确范围内，审阅并本地暂存/提交前置成果，形成后续核验与交接的固定基线；然后按原授权完成前置最终核验、规格同步与归档，更新本change施工图实际base commit。新的预算规划目录及references/research/不并入前置实现提交。当前请求不包含push、改写历史或改变用户验收结论。

规则来源：项目AGENTS.md §8禁止未经明确授权自行提交；本change任务1.1明确“不得自行提交”；前置targeted-audit.md最后一段明确未获该轮提交授权。用户本轮批准实施不被解释为覆盖这些显式Git边界。

## 待核验的状态边界

前置tasks.md保留较早失败记录与后续实施完成记录。最终核验必须区分任务实施证据、真实模型完成、页面恢复观察与尚待用户核验，不能将历史失败抹去或代签通过。独立审查未完成结论保持，后续仅按用户已有授权的主Agent补核验安排收口，不开第二次独立审计。

## 前置检查点文件清单

共132个文件：78个已跟踪修改、54个未跟踪新增。清单为本轮核对时状态，执行提交前必须重读Git状态并复核漂移；不得使用git add -A。

| Git状态 | 路径                                                                                                                                          |
| ------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| M       | `AGENTS.md`                                                                                                                                   |
| M       | `apps/api/src/app.ts`                                                                                                                         |
| M       | `apps/api/src/http.ts`                                                                                                                        |
| M       | `apps/api/test/http-shell.test.ts`                                                                                                            |
| M       | `apps/web/src/agent/agentShared.tsx`                                                                                                          |
| M       | `apps/web/src/api/client.ts`                                                                                                                  |
| M       | `apps/web/src/api/context.ts`                                                                                                                 |
| M       | `apps/web/src/api/engineering.ts`                                                                                                             |
| M       | `apps/web/src/api/http.ts`                                                                                                                    |
| M       | `apps/web/src/api/openapi.ts`                                                                                                                 |
| M       | `apps/web/src/app/App.tsx`                                                                                                                    |
| M       | `apps/web/src/main.tsx`                                                                                                                       |
| M       | `apps/web/src/pages/DocumentWorkspace.css`                                                                                                    |
| M       | `apps/web/src/pages/DocumentWorkspace.tsx`                                                                                                    |
| M       | `apps/web/src/pages/MonitoringDetailPage.css`                                                                                                 |
| M       | `apps/web/src/pages/MonitoringDetailPage.tsx`                                                                                                 |
| M       | `apps/web/src/pages/project/ProjectContextPage.tsx`                                                                                           |
| M       | `apps/web/src/pages/project/projectNavigation.ts`                                                                                             |
| M       | `apps/web/src/shell/AppShell.css`                                                                                                             |
| M       | `apps/web/src/shell/SearchPanel.tsx`                                                                                                          |
| M       | `apps/web/test/api-client-openapi.test.ts`                                                                                                    |
| M       | `apps/web/test/browser/business-server.mjs`                                                                                                   |
| M       | `apps/web/test/browser/engineering-workspace.spec.ts`                                                                                         |
| M       | `apps/web/test/document-workspace.test.tsx`                                                                                                   |
| M       | `apps/web/test/quality.test.tsx`                                                                                                              |
| M       | `apps/web/test/routing-context-actions.test.ts`                                                                                               |
| M       | `apps/worker/src/agent-runtime/runner.ts`                                                                                                     |
| M       | `apps/worker/src/index.ts`                                                                                                                    |
| M       | `apps/worker/test/agent-runtime/runner.test.ts`                                                                                               |
| M       | `deployment/config.example.json`                                                                                                              |
| M       | `deployment/release-manifest.example.json`                                                                                                    |
| M       | `docs/operations/deployment.md`                                                                                                               |
| M       | `openspec/specs/domain/monitoring-batches-snapshots-features/spec.md`                                                                         |
| M       | `openspec/specs/engineering-data/document-workspace/spec.md`                                                                                  |
| M       | `openspec/specs/web/engineering-and-knowledge-ui/spec.md`                                                                                     |
| M       | `packages/adapters/package.json`                                                                                                              |
| M       | `packages/adapters/src/agent-runtime/postgres-agent-task-adapter.ts`                                                                          |
| M       | `packages/adapters/src/deployment/policies.ts`                                                                                                |
| M       | `packages/adapters/src/deployment/schema.ts`                                                                                                  |
| M       | `packages/adapters/src/engineering-data/context-source/source-document-reader.ts`                                                             |
| M       | `packages/adapters/src/engineering-data/context-source/source-import-service.ts`                                                              |
| M       | `packages/adapters/src/engineering-data/context-source/source-processing.ts`                                                                  |
| M       | `packages/adapters/src/engineering-data/document-conversion/mineru/mineru-document-parser.ts`                                                 |
| M       | `packages/adapters/src/engineering-data/document-conversion/mineru/normalization.ts`                                                          |
| M       | `packages/adapters/src/engineering-data/document-conversion/mineru/official-normalization.ts`                                                 |
| M       | `packages/adapters/src/engineering-data/document-conversion/mineru/source.ts`                                                                 |
| M       | `packages/adapters/src/engineering-data/document-conversion/parsers.ts`                                                                       |
| M       | `packages/adapters/src/engineering-data/document-conversion/schema.ts`                                                                        |
| M       | `packages/adapters/src/engineering-data/document-conversion/structured-document-converter.ts`                                                 |
| M       | `packages/adapters/src/engineering-data/monitoring/index.ts`                                                                                  |
| M       | `packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts`                                                              |
| M       | `packages/adapters/src/postgres/types.ts`                                                                                                     |
| M       | `packages/adapters/test/agent-runtime/postgres-agent-task-adapter.test.ts`                                                                    |
| M       | `packages/adapters/test/engineering-data/context-source/source-document-reader.test.ts`                                                       |
| M       | `packages/adapters/test/engineering-data/context-source/source-import-service.test.ts`                                                        |
| M       | `packages/adapters/test/engineering-data/document-conversion.test.ts`                                                                         |
| M       | `packages/adapters/test/engineering-data/document-conversion/mineru/fixture.ts`                                                               |
| M       | `packages/adapters/test/engineering-data/document-conversion/mineru/protocol.test.ts`                                                         |
| M       | `packages/adapters/test/engineering-data/monitoring/postgres-monitoring-store.test.ts`                                                        |
| M       | `packages/adapters/test/model/network-api-model-gateway.test.ts`                                                                              |
| M       | `packages/contracts/src/engineering-workspace/document-workspace.ts`                                                                          |
| M       | `packages/contracts/src/engineering-workspace/index.ts`                                                                                       |
| M       | `packages/contracts/src/events/index.ts`                                                                                                      |
| M       | `packages/contracts/src/ports/index.ts`                                                                                                       |
| M       | `packages/contracts/src/vocabulary/index.ts`                                                                                                  |
| M       | `packages/core/package.json`                                                                                                                  |
| M       | `packages/core/src/agent-runtime/schema.ts`                                                                                                   |
| M       | `packages/core/src/engineering-data/document-conversion/schema.ts`                                                                            |
| M       | `packages/core/src/engineering-data/document-conversion/service.ts`                                                                           |
| M       | `packages/core/src/engineering-data/monitoring/features.ts`                                                                                   |
| M       | `packages/core/src/engineering-data/monitoring/schema.ts`                                                                                     |
| M       | `packages/core/test/agent-runtime/agent-runtime.test.ts`                                                                                      |
| M       | `packages/core/test/engineering-data/monitoring.test.ts`                                                                                      |
| M       | `references/acceptance/cw-v2-ui-round2-20261104/验收记录.md`                                                                                  |
| M       | `scripts/deployment/entrypoints.test.mjs`                                                                                                     |
| M       | `scripts/deployment/events.mjs`                                                                                                               |
| M       | `scripts/deployment/lifecycle.test.mjs`                                                                                                       |
| M       | `scripts/deployment/start.mjs`                                                                                                                |
| ??      | `apps/web/src/api/monitoringWorkspace.ts`                                                                                                     |
| ??      | `apps/web/src/api/sourceIngestion.ts`                                                                                                         |
| ??      | `apps/web/src/pages/MonitoringImport.css`                                                                                                     |
| ??      | `apps/web/src/pages/MonitoringImport.tsx`                                                                                                     |
| ??      | `apps/web/src/pages/SourceIngestionReview.css`                                                                                                |
| ??      | `apps/web/src/pages/SourceIngestionReview.tsx`                                                                                                |
| ??      | `apps/web/test/source-ingestion.test.tsx`                                                                                                     |
| ??      | `apps/worker/src/engineering-data/source-ingestion/index.ts`                                                                                  |
| ??      | `apps/worker/src/engineering-data/source-ingestion/runtime.ts`                                                                                |
| ??      | `apps/worker/test/engineering-data/source-ingestion/runtime.test.ts`                                                                          |
| ??      | `deployment/source-ingestion-policy.example.json`                                                                                             |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/.openspec.yaml`                                                                         |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/design.md`                                                                              |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/implementation-plan.md`                                                                 |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/proposal.md`                                                                            |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/domain/monitoring-batches-snapshots-features/spec.md`                             |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/engineering-data/document-workspace/spec.md`                                      |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/engineering-data/monitoring-workspace/spec.md`                                    |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/engineering-data/source-ingestion/spec.md`                                        |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/engineering-data/structured-document-conversion/spec.md`                          |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/platform/unified-bounded-agent-runtime/spec.md`                                   |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/specs/web/engineering-and-knowledge-ui/spec.md`                                         |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/targeted-audit.md`                                                                      |
| ??      | `openspec/changes/add-agent-assisted-source-ingestion/tasks.md`                                                                               |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/.openspec.yaml`                                             |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/design.md`                                                  |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/implementation-plan.md`                                     |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/proposal.md`                                                |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/specs/domain/monitoring-batches-snapshots-features/spec.md` |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/specs/engineering-data/document-workspace/spec.md`          |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/specs/engineering-data/monitoring-workspace/spec.md`        |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/specs/web/engineering-and-knowledge-ui/spec.md`             |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/tasks.md`                                                   |
| ??      | `openspec/changes/archive/2026-11-06-repair-engineering-ingestion-acceptance-gaps/verification.md`                                            |
| ??      | `openspec/specs/engineering-data/monitoring-workspace/spec.md`                                                                                |
| ??      | `packages/adapters/src/engineering-data/monitoring/monitoring-workspace-service.ts`                                                           |
| ??      | `packages/adapters/src/engineering-data/source-ingestion/index.ts`                                                                            |
| ??      | `packages/adapters/src/engineering-data/source-ingestion/service.ts`                                                                          |
| ??      | `packages/adapters/src/postgres/migrations/engineering-data/add-agent-assisted-source-ingestion/000065_source_ingestion.ts`                   |
| ??      | `packages/adapters/src/postgres/migrations/engineering-data/repair-engineering-ingestion-acceptance-gaps/000064_monitoring_workspace.ts`      |
| ??      | `packages/adapters/test/engineering-data/monitoring/monitoring-workspace-service.test.ts`                                                     |
| ??      | `packages/adapters/test/engineering-data/source-ingestion/service.test.ts`                                                                    |
| ??      | `packages/contracts/src/engineering-workspace/monitoring-workspace.ts`                                                                        |
| ??      | `packages/contracts/src/engineering-workspace/source-ingestion.ts`                                                                            |
| ??      | `packages/contracts/src/engineering-workspace/source-metadata.ts`                                                                             |
| ??      | `packages/core/src/engineering-data/source-ingestion/index.ts`                                                                                |
| ??      | `packages/core/src/engineering-data/source-ingestion/schema.ts`                                                                               |
| ??      | `packages/core/src/engineering-data/source-ingestion/service.ts`                                                                              |
| ??      | `packages/core/src/engineering-data/source-ingestion/transform.ts`                                                                            |
| ??      | `packages/core/test/engineering-data/source-ingestion.test.ts`                                                                                |
| ??      | `scripts/deployment/basic-read-ports.test.mjs`                                                                                                |
| ??      | `scripts/deployment/composition/basic-read-ports.mjs`                                                                                         |
| ??      | `scripts/deployment/composition/source-ingestion.mjs`                                                                                         |
| ??      | `scripts/deployment/source-ingestion.test.mjs`                                                                                                |
