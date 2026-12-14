## 1. 修复

- [x] 1.1 IP-01 D-01 复现并修复跨区段样本引用，运行 node_modules/.bin/vitest run scripts/deployment/entrypoints.test.mjs -t 空白安装 和监测持久化、工作区回归。
- [x] 1.2 IP-02 D-02 调整中文提示并运行 node_modules/.bin/vitest run apps/web/test/source-ingestion.test.tsx 和生产构建。

## 2. 验收

- [x] 2.1 IP-03 D-03 从 Chrome 重试原失败项，核对原序列、来源、样本及审计，并运行 openspec validate fix-monitoring-sample-artifact-scope --strict --no-interactive。
