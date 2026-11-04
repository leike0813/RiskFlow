# Implementation Plan

## 1. 实施基线与权威来源

Base `2e73a3ee8bb951eaf27dd5043c95a74ed0d39884`；前置为已归档首次工程初始化、C04/C06/C11及MinerU转换边界。只使用本change设计和实际代码，不读取研究原件。既有未提交验收记录保留。

## 2. 复用与接缝

| IP-ID | 现有接缝 | 动作 |
| --- | --- | --- |
| IP-01 | contracts engineering-workspace、core context-source | 独立文件契约和窄上传port，不扩展通用工程数据分支 |
| IP-02 | LocalIdentityAccess.authorize、registry快照/apply、ArtifactStore.put | 服务端确定身份并组合真实不可变登记，不复制事务/版本实现 |
| IP-03 | HTTP_SYSTEM_ROUTE_CATALOG、runSystem、start/api-ports | 专用JSON路由及基础/完整装配、原件reader |
| IP-04 | DocumentListPage、workspace API、ConfirmButton、postRaw | 空目录外表单，精确区段，单次确认及目录刷新 |
| IP-05 | 安装文档、验收记录、现有本轮实例 | 明确登记层级、固定实现提交、核验归档后步骤4真实UI重验 |

## 3. 文件与变更映射

| IP-ID | Scenario | 新增/修改文件 | 精确动作 |
| --- | --- | --- | --- |
| IP-01 | FU-S04～06 | 新 `packages/contracts/src/engineering-workspace/source-upload.ts`；修改同目录 `index.ts` | 10MiB文件/14MiB路由请求常量、格式表、上传strict请求及结果Schema导出 |
| IP-01 | FU-S04～05 | 新 `packages/core/src/engineering-data/context-source/source-upload.ts`；修改同目录 `index.ts` | 定义Cookie/project注入后的服务窄port，返回原EngineeringDataApplyResult |
| IP-02 | FU-S01、03～05、07 | 新 `packages/adapters/src/engineering-data/context-source/source-file-upload.ts`；修改同目录 `index.ts` | D-02 顺序，复用当前修订/快照/C04/C11，错误向原HTTP映射透传 |
| IP-03 | FU-S04～07 | `apps/api/src/http.ts`、`app.ts` | optional port、唯一系统目录与OpenAPI、局部14MiB上限和strict输出 |
| IP-03 | FU-S07 | `scripts/deployment/start.mjs`、`composition/api-ports.mjs` | 两宿主同一服务，基础宿主装配原件reader；不放宽完整宿主校验 |
| IP-02、03 | FU-S01、03～07 | `scripts/deployment/entrypoints.test.mjs`、`apps/api/test/http-shell.test.ts` | 扩展空安装真实HTTP用例：同键/冲突、陈旧、匿名/非成员/管理员、坏输入、目录和原件字节；缺端口时路由与OpenAPI同时缺席 |
| IP-04 | FU-S01～03 | 新 `apps/web/src/pages/project/SourceUploadForm.tsx`、`apps/web/src/api/sourceUpload.ts`；修改 `pages/DocumentListPage.tsx` 及 `.css`（需要时） | D-04 表单、native FileReader、唯一客户端和确认，不引入第二传输状态机 |
| IP-04 | FU-S01～03 | `apps/web/test/browser/business-server.mjs`、`engineering-workspace.spec.ts`、必要的 `read-only.spec.ts` | 隔离测试宿主注入服务，真实浏览器首份上传、取消零写、原件读回；调整旧只读假设，不改既有正文测试语义 |
| IP-05 | FU-S07～08 | `AGENTS.md`、`docs/getting-started.md`、`docs/user-guide/engineering-data.md`、`docs/development/interfaces.md`、`docs/operations/deployment.md`、`deployment/ACCEPTANCE.md`、`deployment/OPERATIONS.md`、本轮 `references/acceptance/cw-v2-ui-round2-20261104/验收记录.md` | 用户与运维边界同步，保留历史，提交及续接步骤4 |

## 4. 调用与副作用顺序

HTTP检查同源/Cookie/strict/资源 → 服务对原写分支授权 → 当前工程和空间精确版本及状态 → 既有快照 → 原件工件 → strict元数据工件 → registry.apply → 原事务与C06默认指定可见收口 → 原成功引用。子命令从冻结idempotencyKey确定；错误不自动换键，不把中间工件说成资料成功。读原件沿现有reader，不添加文件系统旁路。

## 5. Schema与持久化

按D-01固定字段及限额，文件/扩展名/媒体类型对应。领域SourceMetadata由原Schema再次验证，不新增领域字段或第二事实源。无迁移、角色变化、依赖或后台状态机；来源登记的事务、幂等、访问授权和审计保持原所有者负责。

## 6. 可运行验证

| Scenario | IP-ID | 验证 |
| --- | --- | --- |
| FU-S01、03～07 | IP-01～03 | `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs scripts/deployment/api-ports.test.mjs apps/api/test/http-shell.test.ts`；真实PG/HTTP、OpenAPI激活和安全失败 |
| FU-S01～03 | IP-04 | `pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/engineering-workspace.spec.ts apps/web/test/browser/read-only.spec.ts`；现有隔离fixture，真实文件选择/取消/提交/详情 |
| 全部 | IP-05 | `pnpm typecheck`、`pnpm build`、相关eslint/prettier、change strict；全量TypeScript用NODE_OPTIONS=24576MiB，测试8192MiB |
| FU-S08 | IP-05 | 已有可见Chrome/profile及本轮工程继续，只在固定实现提交后沿UI上传T01首份资料、登记和原件查看后暂停；不重验前序，不重置库；实际证据取得后再出最终verification和归档 |

## 7. 文件与升级边界

仅上述文件、change与三项主规格；无依赖/迁移。若需要新增领域分支、权限、事务模型、自动解析/清洗或超出10MiB能力，先回design明确，不临时扩展。必要测试helper及文件格式修正可在上述既有测试内完成。

## 8. 最终核验

主Agent固定实现HEAD、工程核验、更新实例并取得可见步骤4证据，然后verify、归档同步和提交；普通实现问题范围内闭合，不隐藏证据。新增HTTP文件边界及授权组合需一次限定安全检查（当前请求授权、跨工程/区段、限额、同键冲突、原件读取），由主Agent明确逐项核验并在verification记录。可见步骤4不替代工程安全回归，之后不执行步骤5。
