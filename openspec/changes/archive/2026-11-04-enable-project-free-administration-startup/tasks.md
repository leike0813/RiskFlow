# Tasks

## 1. 空白安装管理启动

- [x] 1.1 IP-01：实现空工程配置解析、API 最小真实管理装配和无绑定 Worker 拒绝；保持完整业务装配检查。验证：`pnpm typecheck`。
- [x] 1.2 IP-02：新增真实 PostgreSQL 首次改密/账号/开通与拒权回归，运行 `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs packages/adapters/test/deployment/config-operations.test.ts packages/adapters/test/deployment/policies-readers.test.ts scripts/deployment/api-ports.test.mjs`。

## 2. 安装说明与实际验收

- [x] 2.1 IP-03：更新部署/首次使用文档和安装配置示例，运行相关 prettier、eslint 与 change strict 校验。
- [x] 2.2 IP-03：构建当前实现，建立独立数据库和工件根，只初始化管理员；核对零业务数据并打开可见登录页，更新验收记录，暂停等待用户核验。

## Workflow follow-up

- 实现后使用 openspec-verify-change 验证，再使用 openspec-archive-change 同步归档；不提交 Git。
