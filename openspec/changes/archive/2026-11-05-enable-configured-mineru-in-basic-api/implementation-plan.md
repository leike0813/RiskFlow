# Implementation Plan

Base `47d4eef`，显式 spec-driven 局部装配 drift。

| IP-ID | 场景 | 文件与操作 | 验证 |
| --- | --- | --- | --- |
| IP-01 | BM-S01/02 | start.mjs 的 foundation secret loading、documentServiceParser 装配与处理就绪；entrypoints.test.mjs 扩展原基础加载和真实HTTP用例 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`，原MinerU protocol/normalization测试 |
| IP-02 | BM-S01/02 | docs/operations/deployment.md；现有实例新配置/受限token文件、正式API重启；本轮验收记录 | node --check、eslint/prettier、change strict；原D02/D03经可见UI逐份确认及结果证据，按子步骤暂停 |

复用当前 MineruConfigV1、原secret loader/parser/converter/HTTP与 C04/C06/C11；不新增公开契约、依赖或迁移。D-01～03固定实施范围，产品之外未提交的验收记录保留。
