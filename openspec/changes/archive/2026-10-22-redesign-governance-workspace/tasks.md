## 1. IP-01 公共只读正文

- [x] 1.1 [IP-01] 在原治理只读联合补 D-03 九类安全正文及配置头，保全规则完整字段和版本，不新增分支/权限；验证：`pnpm exec vitest run packages/contracts/test/c32-read-surface.test.ts`。
- [x] 1.2 [IP-01] 同步原结果Schema/OpenAPI消费者和拒绝边界；验证：`pnpm exec vitest run apps/api/test/http-shell.test.ts apps/web/test/api-client-openapi.test.ts`。

## 2. IP-02 正式治理读取

- [x] 2.1 [IP-02] 在原reader用C17/C18/C19正式Schema解析九类正文，经精确登记manifest一次选择合法purpose和当前完整来源，修复错误/完成释放并同步全部正式与测试构造；验证：`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts packages/adapters/test/identification-knowledge/postgres-identification-knowledge-adapter.test.ts scripts/deployment/api-ports.test.mjs scripts/deployment/entrypoints.test.mjs`。
- [x] 2.2 [IP-02] 将治理目录限定在SQL元数据/有界页及精确count，按D-05绑定游标和筛选，覆盖真实多历史/停用、错筛选游标和不依赖目录的历史详情；验证：`pnpm exec vitest run packages/adapters/test/knowledge-governance/postgres-knowledge-governance-read.test.ts`。

## 3. IP-03 API 解码与精确选择

- [x] 3.1 [IP-03] 完整解码正文和规则版本，补统一release/knowledgeRevision/definitionType/entry选择与取消、清理/真实页，保全CH-5精确机理；验证：`pnpm exec vitest run apps/web/test/routing-context-actions.test.ts apps/web/test/business-routes.test.ts`。
- [x] 3.2 [IP-03] 提取真实工序正文供治理与识别共享，复用矩阵/证据/关联内容而不建第二事实源；验证：`pnpm typecheck`，并在后续browser核对历史工序与原识别页正文一致。

## 4. IP-04 治理页面

- [x] 4.1 [IP-04] 交付真实治理根、工序模型治理、规范标准库和类比案例库，目录/精确正文/证据与独立故障完整，保持知识只读；验证：`pnpm build && pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts`。
- [x] 4.2 [IP-04] 交付指标体系与量化标准七配置区域，保全量化实体/版本、字段单位、权重和两阈值/联合规则，不猜关联或新建发布；验证：同上 `read-only.spec.ts` 真实新增配置分支和局部失败场景。
- [x] 4.3 [IP-04] 就地迁移旧四知识页及检索结果呈现，规则阈值/区间/例外、成员精确引用、矩阵/措施与历史机理深链无损；验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/read-only.spec.ts apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts`。

## 5. IP-05 入口与审计报告归位

- [x] 5.1 [IP-05] 接通根及四新路由、统一标题/二级导航，审计报告归knowledge且保留原URL/审计别名，保全当前复核和未启用CH-9；验证：`pnpm exec vitest run apps/web/test/business-routes.test.ts apps/web/test/routing-context-actions.test.ts`。
- [x] 5.2 [IP-05] 沿原activities补齐三类时间/主体/命令与asOf分页；从总览已有queryResultRef/历史来源选择，接通原projection.export的冻结query信封和统一确认，补预览/历史真实续页与取消/撤权；验证：`pnpm exec playwright test -c playwright.config.ts --project=chromium apps/web/test/browser/agent-audit-operations.spec.ts` 及 `pnpm exec vitest run packages/adapters/test/workflow/postgres-report-export.test.ts apps/web/test/api-client-openapi.test.ts apps/web/test/confirmation.test.ts`。

## 6. IP-06 集成与真实验收

- [x] 6.1 [IP-06] 按施工图证据矩阵扩原fixture与consumer行为回归，完成contracts/PG/HTTP及真实HTTPS Cookie浏览器新旧链路、权限/历史/故障/竞态；验证：施工图第6节全部相关命令及 `pnpm typecheck`、`pnpm lint`、`pnpm format:check`、`pnpm deps:check`、`pnpm deps:policy`。
- [x] 6.2 [IP-06] 将native-zoom支架定位本change，实际运行三窗口×两原生缩放下的治理目录/正文/矩阵/错误/证据/报告确认和键盘焦点；验证：`node apps/web/test/browser/native-zoom.mjs`，保存实际证据，不覆盖归档记录。
- [x] 6.3 [IP-06] 实现形成审阅检查点后，由Finalizer核验/范围内修复/回归并完成最多一次限定审计，按CLI生成verification、回灌两处UI地图和未覆盖边界；验证：`openspec instructions verification --change redesign-governance-workspace --json`、`openspec validate redesign-governance-workspace --strict --no-interactive`，verification与实际最终对象和运行结果一致，不把planning或合成技术验收冒称甲方验收。
