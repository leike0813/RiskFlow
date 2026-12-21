# Implementation Plan

## 1. 实施基线与权威来源

910dca5f636b8f402761e37810cb2e0b456aaccb，工作区已有两个独立修复。以三个 delta 和 design 为准。

## 2. 复用与接缝

候选查询读取 record-read。续办沿用真实评估运行引用及 C08、C27 端口。

## 3. 代码变更映射

IP-01 新记录无单条绑定。packages/core/src/recommendation/{schema,service}.ts 定义映射，packages/adapters/src/recommendation/postgres-recommendation-adapter.ts 的 measureCandidates 应用映射，scripts/deployment/composition/assessment.mjs 注入 identificationRead。packages/core/test/recommendation/recommendation.test.ts 和 packages/adapters/test/recommendation/{fixture,postgres-recommendation-adapter.test}.ts 验证。
IP-02 已有预警补齐依据。packages/contracts/src/ports/index.ts 命令和结果，apps/api/src/{app,http}.ts 路由与授权，scripts/deployment/{start,composition/api-ports,composition/assessment,composition/recommendation}.mjs 接线和续办，packages/adapters/src/{warning/postgres-warning-lifecycle-adapter,recommendation/postgres-recommendation-adapter}.ts 精确读任务，apps/worker/src/assessment/graph.ts 保留原因。apps/api/test/http-shell.test.ts、scripts/deployment/{assessment-composition,api-ports}.test.mjs、packages/contracts/test/{unit-parameter,approval-contracts}.test.ts 做契约验证。
IP-03 尚无正式建议。apps/web/src/api/operations.ts、apps/web/src/pages/{WarningTaskPage,GenerateRecommendation}.tsx 接线，apps/web/test/response-mainline-paging.test.tsx 和实机验证。

IP-04 独立续办后追溯。packages/contracts/src/ports/index.ts 的 warning-read 返回可选建议引用。packages/adapters/src/{warning/postgres-warning-lifecycle-adapter,recommendation/postgres-recommendation-adapter}.ts 复用所属方精确过滤。apps/web/src/api/operations.ts 和 apps/web/src/pages/traceChain.tsx 读取并展示，apps/web/test/trace-inspector.test.tsx 和原副本两条预警验证，证据同第 6 节。

## 4. 调用与副作用顺序

先授权，按任务选已成立评估与现场，再由候选、模型和校验各自登记，最后刷新。

## 5. Schema、状态与持久化落实

按 design。使用既有回执和任务持久化。

## 6. 验收证据矩阵

IP-01～03 运行上述相关 vitest、tsc -b、生产 Web 构建和原副本两任务实测，记录 artifacts/acceptance-2026-12-21/README.md 与截图。

## 7. 文件清单与升级条件

见第 3、6 节。计划外文件升级。

## 8. 验收 Agent 授权与限定审计

复核精确绑定、授权、幂等和不重复评估。不得更改历史。
