## Why

工程已能准备评估配置，但首版结构化评分包仍需在网页外拆成两个工件，评分规则页只能查看。复用现有工程知识登记及发布操作。

## What Changes

- 支持无基线的工程首版评分包提交，服务端派生精确工件引用。
- 允许授权用户在当前工程核对草稿并人工发布。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/http-command-query-sse-shell` 工程评分包提交。
- `web/engineering-and-knowledge-ui` 评分规则页的首版导入和人工发布。

## Impact

沿用工程权限和 C19 原校验，不改持久化结构及依赖。
