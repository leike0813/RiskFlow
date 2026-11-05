# Implementation Plan

## 1. 实施基线与权威来源

Base `9f7bb7fe791bac5b6c5565268e3f46748d358280`。直接依赖已归档首份文件上传、结构化转换、C15清洗、C06/C04/C11、减负change。用户授权修复、提交、同实例回当前步骤，不授权预置结果。原验收记录未提交增量保留。

## 2. 复用与接缝

| IP-ID | 现有接缝 | 复用方式 |
| --- | --- | --- |
| IP-01 | StructuredDocumentInput、parseStructuredDocument、convertParsedDocument、原迁移provider | D-01纯文本、原字节/分块/JSON-LD、追加类型约束 |
| IP-02 | SourceFileUpload窄port模式、C06 authorize、readSourceVersion、documentConverter.convert、contextSource.freeze | D-02/D-03处理服务组合，不复制权限/任务/版本逻辑 |
| IP-03 | HTTP_SYSTEM_ROUTE_CATALOG/runSystem、foundation/composition、workspace read | D-05真实装配、独立事实读取与OpenAPI |
| IP-04 | IngestionFacts/ConfirmButton/usePageQuery/postRaw | D-04处理入口与成功刷新，保留原确认器 |
| IP-05 | 正式release/migrator、验收记录 | D-06提交后续验，限定安全检查及归档 |

## 3. 文件映射

| IP-ID | Scenario | 新增或修改文件 | 动作 |
| --- | --- | --- | --- |
| IP-01 | SP-S01/02 | `packages/contracts/src/ports/index.ts`、`packages/core/src/engineering-data/document-conversion/schema.ts`、`packages/adapters/src/engineering-data/document-conversion/parsers.ts`及`structured-document-converter.ts` | text-plain输入与单一枚举、严格解析、record真实行定位、ConversionRow类型 |
| IP-01 | SP-S01/02/08 | 新 `packages/adapters/src/postgres/migrations/engineering-data/enable-source-processing-actions/000062_plain_text_conversion.ts`；`packages/adapters/test/engineering-data/document-conversion.test.ts` | 原schema约束扩展、parser失败/文本保留测试，原PG行为经IP-03覆盖 |
| IP-02 | SP-S03～06 | 新 `packages/contracts/src/engineering-workspace/source-processing.ts`、同目录`index.ts`；新 `packages/core/src/engineering-data/context-source/source-processing.ts`、同目录`index.ts`；新 `packages/adapters/src/engineering-data/context-source/source-processing.ts`、同目录`index.ts` | strict view/command契约、窄port、服务端原件/策略/权限解析、原转换和freeze结果 |
| IP-03 | SP-S05～08 | `apps/api/src/http.ts`、`app.ts`；`scripts/deployment/start.mjs`、`composition/api-ports.mjs`；`packages/adapters/src/engineering-data/workspace/postgres-engineering-workspace-adapter.ts` | optional port系统路由，基础/完整同装配；C15未装配仅不读取其阶段，已成立转换不被屏蔽 |
| IP-03 | SP-S05～08/IF-S03/04 | `scripts/deployment/entrypoints.test.mjs`、`apps/api/test/http-shell.test.ts`、`packages/adapters/test/engineering-data/engineering-workspace.test.ts`（如旧假设需调整）、`packages/adapters/test/deployment/config-operations.test.ts`；`deployment/release-manifest.example.json` | 扩展原空实例HTTP测试：上传→parse→segments、取消由browser、重放/冲突/无权/配置缺项/读事实，更新000062约束和初始化夹具基线 |
| IP-04 | SP-S03/04 | 新 `apps/web/src/api/sourceProcessing.ts`、`apps/web/src/pages/project/SourceProcessingActions.tsx`；`DocumentListPage.tsx`、`DocumentDetailPage.tsx`、`project/IngestionFacts.tsx`及需要时既有CSS | 视图/命令、统一确认、目录/详情刷新、清洗任务/完成入口，配置缺项业务指引 |
| IP-04 | SP-S03/04/07 | `apps/web/test/browser/business-server.mjs`、`engineering-workspace.spec.ts`、必要的`read-only.spec.ts` | 真实fixture装配及端到端首份上传→确认解析→资料段/原件，取消零写、只读与缺项边界 |
| IP-05 | 全部 | `docs/user-guide/engineering-data.md`、`docs/operations/deployment.md`、`deployment/ACCEPTANCE.md`、本轮`references/acceptance/cw-v2-ui-round2-20261104/验收记录.md`；本change及4主spec | 同步用户/运行边界、迁移与真实续验记录，不改其他问题 |

## 4. 调用及副作用

session/同源/strict→来源元数据定位→当前分支及来源授权→manifest媒体类型/部署配置→确认版本→原convert或freeze。解析写原C04/C11事务与审计；清洗只消费原C15/C08和既有BUSINESS_BLOCKED任务引用，未配置拒绝。视图不读正文；只读取精确来源和一条转换记录。原件、授权、角色、历史版本不覆盖。追加迁移只扩展合法类型。

## 5. 验证

| Scenario/IP-ID | 命令与证据 |
| --- | --- |
| SP-S01/02/IP-01 | `pnpm exec vitest run packages/adapters/test/engineering-data/document-conversion.test.ts`；原文行号/Unicode、非法UTF8/空/超限，原格式回归 |
| SP-S05～08/IP-02/03 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts`；真实PG/迁移/HTTP/当前来源权限/幂等/配置/原件及段读回 |
| SP-S03/04/IP-04 | `pnpm exec playwright test -c playwright.config.ts --project=chromium --output=/tmp/riskflow-processing-browser apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts`；与本轮隔离，无并行同输出目录 |
| 全部/IP-05 | `pnpm typecheck`、`pnpm build`、相关eslint/prettier、`git diff --check`、change strict；TS使用24576MiB，测试8192MiB |
| SP-S08/IP-05 | 固定产品提交→原实例正式migrator升000062→新清单/正式API→可见UI原D01确认解析→实际资料段/原件及清洗缺项→暂停用户核验→最终verification及归档 |

## 6. 升级及审计

仅上述allowlist及现有测试的机械前置。无新依赖/模型/策略/迁移外表；若需要新增权限、自由上传工件或重设计清洗生命周期，回design，不临时补丁。新增处理HTTP和迁移由主Agent做一次限定安全核对：当前来源权限、服务端类型/策略、同键异载荷、缺项无假成功、迁移保留历史、清洗任务不得被任意source认领；最终核验对批准范围普通缺陷可自修，不提前生成verification。
