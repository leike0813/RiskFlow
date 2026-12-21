# Verification

## 验收对象

- Change 为 repair-rule-compilation-and-acceptance-flow
- 输入实现 HEAD 与归档前最终验收 HEAD 均为 c97ebc6c226713059dda19b8cb9047315cf340a9。按先归档再提交的顺序，修复和测试以 Git 暂存树 7578bccf438ea8fbf47973360a05f5928f32620a 固定，基线提交本身不含修复。归档和主规格随实现一次提交。
- 验收 Agent 为 Codex

## 结论

PASS。3 项任务和 2 个增量场景均通过。范围为区段授权、资料整理与编制接线、等待状态和原运行续办。浏览器测试使用生产 Web、隔离 PostgreSQL、Cookie 和合成模型。合成样本，待甲方复核。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| 编制范围区分业务修订与授权修订 / 登记工序后准备会话 / IP-01 | postgres-project-rule-store.ts 的 resolveAccessScopes、checkRuntimeSources 和清单回读，project-rules.mjs 的来源准备与冻结。node_modules/.bin/vitest run scripts/deployment/material-domain.test.mjs packages/adapters/test/project-rules/postgres-project-rule-store.test.ts | 25 项通过。范围按授权树复验，清单按业务版本核对。第一区段缺必需正文返回 422 |
| 子区段资料登记与编制 / IP-01、IP-02 | node_modules/.bin/playwright test --project=chromium --retries=0 page-migration.spec.ts engineering-workspace.spec.ts | 两组共 34 项通过。桌面 Chrome 核对第二区段的草稿，原文对照定位第 10 行。中文表映射和英文 CSV 入库分别核验 |
| 单元启动等待可查 / 工程缺少已发布的识别策略 / IP-03 | UnitIdentificationControls.tsx 与 page-migration.spec.ts 的原运行续办场景 | 显示知识准备等待，预检和续办保持同一主运行 |

验收中修复了资料登记、文档转换及识别主运行的工件授权接线。合成编制网关可读取带定位的原文。适配器构建、Web 类型检查和生产构建、ESLint、Prettier、git diff --check 均通过。

## 限定审计

无单独限定审计任务。核对了区段授权与业务版本分离、缺失资料阻断、原任务身份及权限收窄场景。

## 后续注意事项

未解析原件的提示仍较笼统。未发布识别策略时仍等待。此结论不覆盖真实模型或完整识别评估终态。
