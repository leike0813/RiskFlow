# Implementation Plan

## 1. 实施基线与权威来源
2c2594bc05d8419e273d889dca18178aff18dcfe。以本 change 两份规格和 D-01～03 为准，沿用 C06 与识别图。

## 2. 复用与接缝
IP-01 复用 allSpatialScopesCovered 和成员授权。IP-02 复用 incomplete、failWorkItem。IP-03 复用 missing。

## 3. 代码变更映射
- IP-01 / 1.1 单区段任务使用共同依据、续办时重新过滤。packages/adapters/src/auth/postgres-local-identity-access.ts filterVisibleSources 只变更检索匹配。
- IP-02 / 2.1 选中成员不再可用。packages/core/src/identification/context/service.ts assembleContext 传当前工作项，apps/web/src/pages/IdentificationRunPage.tsx workItemFailureLabel 标明来源失效。
- IP-03 / 3.1 尚未绑定业务运行。packages/adapters/src/engineering-data/context-source/postgres-engineering-context-source-registry.ts unitPreflight 明示运维动作，references/acceptance/guangbai-acceptance-kit/README.md 补充重载检查。

## 4. 调用与副作用顺序
当前授权、冻结交集、来源匹配、装配。失效项按原 I3 阶段事务登记，保留其余项。管理模式预检只读。

## 5. Schema、状态与持久化落实
使用原错误与审计，不改数据库、事务、权限授予或重试。

## 6. 验收证据矩阵
逐项执行 node_modules/.bin/vitest run 加下列文件路径。
- IP-01 packages/adapters/test/auth/local-identity-project-authorization.test.ts 真实库多范围来源、部分权限及无匹配拒绝。
- IP-02 packages/core/test/identification/context.test.ts 已审阅成员消失有工作项；apps/worker/test/identification/graph/runtime.test.ts 既有局部失败用例。Web 类型检查。
- IP-03 packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts 管理模式仍禁启，完整绑定按原路径检查。

## 7. 文件清单与升级条件
仅修改第 3、6 节对应实现和测试，Worker 只验证。其他文件、依赖、公共契约与迁移先确认。

## 8. 验收 Agent 授权与限定审计
按 IP 范围复核，重点审计授权交集，不改资料授权、发布及模型预算。
