# Implementation Plan

基线 c97ebc6c226713059dda19b8cb9047315cf340a9。无新依赖、迁移或公共 Schema 修改。

IP-01 扩展至 packages/adapters/src/project-rules/postgres-project-rule-store.ts。将人工核查的区段授权查询提取为 resolveAccessScopes，供编制命令、清单回读和 checkRuntimeSources 共用。缺失或停用区段拒绝访问，授权不得改写历史业务修订。运行适配器构建和同库规则测试。

IP-01、IP-03 在同一验收宿主的 createPostgresEngineeringContextSourceRegistry、createStructuredDocumentConversionAdapter 与 createRiskFlowGraphComposition 共用部署工件授权接线。用工程范围上传、子区段登记的原件复验编制来源。无补充说明时，合成编制网关通过原文工具取一段可定位的工程资料，保留证据。检查重复预检能读取有权访问的原运行，未就绪时继续等待。

| IP-ID | 场景和文件 | 动作与证据 |
|---|---|---|
| IP-01 | 登记工序后准备会话。scripts/deployment/composition/project-rules.mjs createDeploymentProjectRulesV1、apps/web/test/browser/business-server.mjs startBusinessBrowserServer | 分离授权和业务引用，复用 identificationKnowledge。先授权再冻结，维持事务和审计。scripts/deployment/material-domain.test.mjs 验证错误范围与重试，apps/web/test/browser/page-migration.spec.ts 经页面新建和编制 |
| IP-02 | 中文表整理。apps/web/test/browser/business-server.mjs readSourceIngestionTable、buildSyntheticIngestionPlan | 复用合成来源列语义，apps/web/test/browser/engineering-workspace.spec.ts 验证分类和列映射，保留英文 CSV |
| IP-03 | 工程缺少已发布的识别策略。apps/web/src/pages/identification/UnitIdentificationControls.tsx | 按回执显示知识准备等待与续办指引，apps/web/test/browser/page-migration.spec.ts 核对运行身份与续办 |

验证使用 node_modules/.bin/vitest run scripts/deployment/material-domain.test.mjs 和 node_modules/.bin/playwright test --project=chromium page-migration.spec.ts engineering-workspace.spec.ts。
