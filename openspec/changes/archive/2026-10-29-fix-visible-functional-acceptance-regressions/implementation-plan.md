# Implementation Plan

## 1. 实施基线与权威来源

Base commit：`b2f58afdff196558edff20b898a04eeb3dbc93b9`。调查开始时无既有 dirty；当前仅新增本 change 的规划工件。权威输入为 proposal、四份 delta specs、design D-01～D-09，以及 proposal 中列出的已归档直接依赖。没有待选择的运行策略、DTO、查询冻结、权限或迁移决定。

现场证据目录：`/home/joshua/.local/state/riskflow/acceptance/ui-visible-20261028/`。临时复现脚本 `/tmp/riskflow-fix-repro-20261028.mjs` 和调试器已证明原四个功能症状；诊断原始异常仅保留列名/安全堆栈，不保存秘密。

## 2. 复用与接缝

| IP-ID | 现有文件与符号                                                                                              | 复用方式                                         | 禁止复制的事实               |
| ----- | ----------------------------------------------------------------------------------------------------------- | ------------------------------------------------ | ---------------------------- |
| IP-01 | C25 entryRunPolicy、#readEntryDirectory、createDeploymentAssessmentV1.projects                              | 按请求工程解析一次既有绑定                       | 图版本、重试策略             |
| IP-02 | WorkflowQueryRegistrationV1Schema、registerQuery、WorkflowGraphProjection、authorizeResource、C22 readBatch | 冻结边身份，入口和分页当前判权，原事务登记与重放 | 链边正文、权限快照、领域结果 |
| IP-03 | RiskRecordReadSuccessV1Schema、#catalogItem、#recordVisibility、#recordRead、RiskDetailPage                 | 返回已有证据元数据并直接消费                     | 标准化风险正文、来源推断     |
| IP-04 | C33 #runRead、runState.status/lastWaitingRef                                                                | waiting 才投影当前等待                           | 状态机、历史复核事实         |
| IP-05 | C26 #readWarning、#readActions、acknowledgement、actionAvailability                                         | 已确认仅把允许动作变为业务不可用                 | 确认事实、权限判定           |
| IP-06 | RiskTraceSection、PageStateView                                                                             | 使用同形安全说明                                 | 全局 HTTP 错误分类           |
| IP-07 | 000060、runPostgresMigrations、assertCompatibleMigrationVersion、mainDeploymentV1                           | 已有迁移、备份及兼容生命周期                     | 数据库版本、真实验收证据     |

## 3. 代码变更映射

以下均为拟实施文件，尚未修改生产代码。

| IP-ID | Task | Requirement/Scenario                    | 文件与符号                                                                                                                                                                                                                                                    | 精确变化                                                                                                                                                   | 不得改变                                         |
| ----- | ---- | --------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| IP-01 | 1    | RGR-DP-01/S01/S02；D-01                 | `packages/adapters/src/risk-assessment/engine/postgres-risk-assessment-engine.ts`；`scripts/deployment/composition/assessment.mjs`                                                                                                                            | entryRunPolicy 改同步工程解析函数；同次读解析一次；生产取 projects.get(projectId).binding 的 riskFlow/retry                                                | 缺策略拒绝、公共启动载荷和父图校验               |
| IP-01 | 1    | 同上                                    | `apps/web/test/browser/business-server.mjs`；`demo/test/browser/server.mjs`；`packages/adapters/test/risk-assessment/fixture.ts`；`packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`；`scripts/deployment/entrypoints.test.mjs` | 同步内部注入；扩展现有 entry-context/生产装配用例，覆盖双工程不同策略及缺绑定                                                                              | 不用测试默认值补生产缺项                         |
| IP-02 | 2    | RGR-01/S01/S02/S03；D-02/D-07           | `packages/core/src/workflow/schema.ts`；`packages/adapters/src/workflow/postgres-workflow-adapter.ts`；`packages/adapters/src/workflow/postgres-workflow-projection.ts`                                                                                       | 可选 traceLinkIds；DB映射；新 trace 查询按精确主题获取有界候选、按登记来源当前授权，首次冻结身份；分页只读快照；字段缺席保留旧规则；同身份重放保留首次集合 | 旧查询范围、原事务/审计、其它投影类型、拒权同形  |
| IP-02 | 2    | RGR-01/S01/S02/S03、RGR-DP-02/S03；D-07 | 新增 `packages/adapters/src/postgres/migrations/workflow/fix-visible-functional-acceptance-regressions/000061_trace_query_link_snapshot.ts`                                                                                                                   | 添加可空 trace_link_ids；旧行不回填；down 保护已存在快照                                                                                                   | 000060、领域记录与关闭原因                       |
| IP-02 | 2    | 同上                                    | `packages/core/test/workflow/service.test.ts`；`packages/adapters/test/workflow/postgres-workflow-adapter.test.ts`；`packages/adapters/test/workflow/postgres-workflow-projection.test.ts`；`packages/adapters/test/postgres/postgres-foundation.test.ts`     | 扩展原Schema/迁移/真实PG查询测试；不同摘要、撤权、冻结后新边、旧查询、空且已证主体、越界、重放                                                             | 不以假授权或静态图代替正式读路径                 |
| IP-03 | 3    | RGR-02/S04/S05、RGR-UI-01/S01；D-03     | `packages/contracts/src/ports/index.ts`；`packages/adapters/src/identification/read/postgres-risk-identification-read.ts`；`apps/web/src/api/operations.ts`；`apps/web/src/pages/RiskDetailPage.tsx`                                                          | 详情返回已授权 evidenceReferences；Web 解码并直接建来源Map；删除 locateSegmentSources 及两处调用，不删其它用途目录和段集接口                               | 风险七字段、证据点击判权、历史版本               |
| IP-03 | 3    | 同上                                    | `packages/contracts/test/c33-identification-review-read.test.ts`；`packages/adapters/test/identification/postgres-risk-identification-read.test.ts`；`apps/web/test/api-client-openapi.test.ts`；`apps/web/test/browser/identification-review.spec.ts`        | 同步严格夹具；覆盖目录首屏以外来源、来源撤权、当前详情不读无关目录/段集，抽屉仍定位精确来源                                                                | 不断言不稳定文案、内部 Map 或请求先后顺序        |
| IP-04 | 4    | RGR-03/S06/S07、RGR-UI-03/S03；D-04     | `packages/adapters/src/identification/read/postgres-risk-identification-read.ts`；`packages/adapters/test/identification/postgres-risk-identification-read.test.ts`；`apps/web/test/browser/identification-review.spec.ts`                                    | waitingRef 仅在 waiting 输出；扩展现有已结束和活动等待用例                                                                                                 | 保存的 lastWaitingRef 与历史关联                 |
| IP-05 | 5    | RGR-WR-01/S01/S02；D-05                 | `packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts`；`packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`；`apps/web/test/browser/assessment-warning-response.spec.ts`                                               | 精确预警已确认时 acknowledge allowed→business-unavailable；读后刷新禁用验证与未确认/拒权对照                                                               | 原写服务、关闭任务及幂等                         |
| IP-06 | 6    | RGR-UI-02/S02；D-06                     | `apps/web/src/pages/RiskTraceSection.tsx`；`apps/web/test/browser/identification-review.spec.ts`                                                                                                                                                              | 中性拒绝说明；验证拒绝状态不泄露、正文可用、真正技术错误非空态                                                                                             | 全局NOT_FOUND分类、AssociatedObjects已有安全提示 |
| IP-07 | 7    | RGR-DP-02/S03/S04；D-07/D-09            | `deployment/release-manifest.example.json`；`packages/adapters/test/deployment/config-operations.test.ts`；`scripts/deployment/entrypoints.test.mjs`                                                                                                          | 对使用完整当前迁移树的清单/夹具声明000061，保留专门旧版本不匹配测试                                                                                        | 不降低兼容性检查或自动DDL                        |
| IP-07 | 7    | 全部场景；D-08/D-09                     | 本 change 的 `tasks.md`、`evidence/diagnosis.json`、后续 `evidence/verification-results.json` 与最终 `verification.md`；宿主状态目录的真实构建/清单/备份/安全回执                                                                                             | 逐项记录工程与现场证据；原失败不覆盖；实现后才生成verification                                                                                             | 不提交秘密，不把创建运行或历史成功算新终态       |

## 4. 调用与副作用顺序

1. 先在既有测试接缝证明缺陷，再按 IP-01/IP-02/IP-03 实现；IP-04/IP-05/IP-06 在同一读模型与 UI 契约上收口。
2. 新 trace：当前查询入口判权 → 精确主体有界候选/主体证明 → 去重登记来源的当前权限 → 原事务首次写入查询与冻结身份/审计 → 返回引用。分页按查询快照只读，并复验当前所需资源；拒权/溢出不得产生伪完整页。
3. 详情证据在 C33 已有 recordVisibility 之后返回；客户端不为展示定位而另外扫描工程目录。
4. 先完成隔离库验证及构建，再按 D-09 备份、排空、停写、迁移、启动兼容服务和可见复验。用户确认前仅规划与只读诊断，不执行此步。

## 5. Schema、状态与持久化落实

仅两项数据契约扩展：C33 record-read 增加复用原 Schema 的 evidenceReferences；内部 WorkflowQueryRegistration 增加可选 traceLinkIds。数据库仅新增000061的一列，000060按原迁移应用。既有查询缺字段继续旧范围；新查询空数组与字段缺席不同。不同类型的领域记录及事件不变。

权限沿原主体/工程、空间、来源及当前动作校验；历史引用用于定位资源，不当作授权。waiting 与确认可用性只改读投影，历史状态和写幂等不变。生产内部策略选项的所有调用方同版同步。

## 6. 验收证据矩阵

| Requirement/Scenario                          | IP-ID        | 测试文件                                            | Fixture/前置条件                         | 关键断言                                          | 可运行命令                                                                                                                                                                                                                                                |
| --------------------------------------------- | ------------ | --------------------------------------------------- | ---------------------------------------- | ------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| RGR-DP-01/S01/S02                             | IP-01        | C25 engine、entrypoints                             | 现有PG/生产装配；两工程策略不同          | 精确本工程策略；缺项不可用；父图引用合法          | `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts scripts/deployment/entrypoints.test.mjs`                                                                                                             |
| RGR-01/S01/S02/S03                            | IP-02        | workflow adapter/projection、core workflow          | 实际PG+正式注册；不同历史来源摘要        | 合法新查询、撤权、范围冻结、旧查询、重放及越界    | `pnpm exec vitest run packages/core/test/workflow/service.test.ts packages/adapters/test/workflow/postgres-workflow-adapter.test.ts packages/adapters/test/workflow/postgres-workflow-projection.test.ts`                                                 |
| RGR-DP-02/S03/S04                             | IP-02/IP-07  | postgres-foundation、config-operations、entrypoints | 完整迁移目录及000059旧结构               | 000060/61追加、旧行保留、禁止不匹配启动           | `pnpm exec vitest run packages/adapters/test/postgres/postgres-foundation.test.ts packages/adapters/test/deployment/config-operations.test.ts scripts/deployment/entrypoints.test.mjs`                                                                    |
| RGR-02/S04/S05、RGR-UI-01/S01、RGR-03/S06/S07 | IP-03/IP-04  | c33 contracts、C33 read、Web decoder                | 既有来源/授权/历史运行夹具               | 精确证据、来源撤权、无关资料不读、waiting状态互斥 | `pnpm exec vitest run packages/contracts/test/c33-identification-review-read.test.ts packages/adapters/test/identification/postgres-risk-identification-read.test.ts apps/web/test/api-client-openapi.test.ts`                                            |
| RGR-WR-01/S01/S02                             | IP-05        | C26 warning                                         | 已确认/未确认/拒权                       | 已确认不可再次发起；拒权不被覆盖                  | `pnpm exec vitest run packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts`                                                                                                                                                          |
| 全部UI场景与原失败路径                        | IP-03～IP-07 | identification-review、assessment-warning-response  | 当前生产Web、真实PG/API/会话及原合成宿主 | 来源、追溯、完成态、确认刷新、任务关系、评估入口  | `pnpm test:browser apps/web/test/browser/identification-review.spec.ts apps/web/test/browser/assessment-warning-response.spec.ts --workers=1 --retries=0 --output=test-results/visible-functional-regressions`；现场经现有Chrome CDP19333逐项保存安全回执 |
| 工程与规格集成                                | IP-01～IP-07 | 全部变更                                            | 不安装依赖                               | 类型/构建、lint、格式、依赖边界、严格规格         | `NODE_OPTIONS=--max-old-space-size=16384 pnpm build`；`pnpm lint`；`pnpm format:check`；`pnpm deps:check`；`git diff --check`；`openspec validate fix-visible-functional-acceptance-regressions --strict --no-interactive`                                |

## 7. 文件清单与升级条件

新增：本 change 的规划与证据文件、000061迁移。修改：第3节逐项列出的生产文件、既有测试/夹具和部署清单示例。删除：仅 operations.ts 内无其它生产调用方的 locateSegmentSources，不删除整文件。不修改依赖或锁文件、原000060、归档工件、业务配置、模型预算和 Git 历史。

第3节即实现文件允许集。同文件多个 IP 由主 Agent 串行处理。确有同语义严格夹具需同步时先更新本计划后实施；涉及新增公共接口、不同权限或事务、其它迁移、历史数据回填、扩大图规模、改变评分或新依赖时停止并向用户升级，不暗中扩大范围。

## 8. 验收 Agent 授权与限定审计

验收以最终工作区及本 change 核对全部 IP；可在已批准文件和行为范围内修复测试或读实现普通缺陷。不因预算或时间将缺证据写成通过。追溯来源检查、查询冻结、撤权及迁移由父 Agent 独立复核；如实际触发独立限定审计，仅一次，结论补同一verification，不重复新开收尾轮次。未获 Git 授权时明确基线加未提交工作区，不宣称已经提交检查点。

## 9. 已授权接续范围（IP-08）

基线与前七项保持。2026-10-29 用户授权继续修复，新评估真实 A3 缺字段终态与备份失败均保留。D-10/D-11 为本次补充设计。

| 文件                                                                                                                | 变化与证据                                                                                                |
| ------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| 新增 `apps/web/src/pages/AssessmentSourceFields.tsx`                                                                | 现有分页资料目录→单资料段集→人工字段声明；当前空间/已解析资料资格、Schema验证、可访问标签、无自动原文读取 |
| `apps/web/src/pages/AssessmentStartSection.tsx`                                                                     | 受控字段状态、范围变化清空、确认身份/效果/来源纳入、无效编辑门控                                          |
| `apps/web/src/api/operations.ts`                                                                                    | 既有准备冻结与启动两个固定命令，同一次确认；原身份重试与明确失败                                          |
| `packages/contracts/src/ports/index.ts`                                                                             | reassess 可选准备引用，与 assess 相同语义                                                                 |
| `packages/core/src/workflow/service.ts`                                                                             | 初评/重评的准备引用进入原冻结集合                                                                         |
| `apps/worker/src/assessment/graph.ts`                                                                               | 同一独立准备读取接缝支持重评，核对前驱再绑定本运行因果                                                    |
| `apps/web/test/api-client-openapi.test.ts`                                                                          | 双命令真实传输、失败不启动、重试信封不变、无字段旧路径                                                    |
| `apps/web/test/browser/assessment-warning-response.spec.ts`                                                         | 复用登记资料测试选择/类型/编辑/取消/范围清空及正式准备链，不断言文案细节                                  |
| `apps/worker/test/assessment/runtime.test.ts`                                                                       | 参数化初评/重评准备的字段透传与错绑定拒绝                                                                 |
| `packages/core/test/workflow/service.test.ts`、`packages/contracts/test/module-interfaces-events-workflows.test.ts` | 精确准备引用和身份传播，旧输入保持                                                                        |
| 本 change 的工件、证据；宿主状态目录                                                                                | 如实记录实际恢复、副本和正式备份区别；新制品与可见浏览器终态                                              |

先扩展相关既有测试，再实现；运行上述 Vitest、聚焦新增浏览器场景及原启动/重评回归，完成 build/lint/format/deps/strict/diff。用原合成资料核对取值后在可见 Chrome 正式确认一次新评估，追踪真实终态。无新数据库迁移、依赖、评分配置或历史改写。仅主 Agent 写入。

## 10. 运行结果页接续修复（IP-09）

依据 D-12 与 RGR-WR-03。修改 `packages/adapters/src/workflow/postgres-workflow-adapter.ts` 的 #runStages，使阶段结果行的 state 为 recorded；同步 `packages/adapters/test/workflow/postgres-workflow-adapter.test.ts` 的实际 PG 读面预期。修改 `apps/web/src/pages/assessmentShared.tsx` 补齐父图标签，`AssessmentRunPage.tsx` 用业务状态说明替换内部权限码；扩展 `apps/web/test/browser/assessment-warning-response.spec.ts` 已有启动用例验证既有记录目录可达。无需公共 Schema、权限、迁移或领域事实变化。

运行 `pnpm exec vitest run packages/adapters/test/workflow/postgres-workflow-adapter.test.ts` 与聚焦启动浏览器场景，重新 build/lint/format/strict/diff。更新同一合成宿主的真实制品，复读已完成运行和本次评分；不再次发起评估，不修改历史结果。

## 11. 规格与归档收口

产品实现固定后生成 verification，按项目规则通过 openspec-sync-specs 和 openspec-archive-change 收口同一 change。主规格允许变更限定为 `openspec/specs/domain/module-interfaces-events-workflows/spec.md`、`openspec/specs/platform/offline-private-deployment-and-operations/spec.md`、`openspec/specs/web/assessment-warning-and-response-ui/spec.md`、`openspec/specs/web/identification-and-review-ui/spec.md`，仅同步本 change 的四份 delta；保留所有未提及的既有 Requirement/Scenario。归档目的地为 CLI 确认的本项目 archive，使用 CLI 移动 change，不提交 Git。同步后运行 `openspec validate --specs` 和本 change 严格验证。
