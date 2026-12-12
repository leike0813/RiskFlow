# 实际交付与交接

## 交付状态

判权已从「角色 → 分支白名单 + 能力位」整体迁到「角色 → 动作平表」，分支标识保留为过渡期接缝。tasks.md 的 16 项全部落地；本轮另完成判权错配审计与修复、能力位与旧角色名残留核对，以及 demo 浏览器验收件的同口径迁移。

## 实现范围

| 层 | 关键变化 |
| --- | --- |
| 契约 | 27 个动作（`ACTION_V1_VALUES`）与展示名；两个工程角色 `project-administrator`／`operator` 与系统级授予常量；删除能力位枚举与 `MODULE_BRANCH_CAPABILITY_V1`，新增 `MODULE_BRANCH_ACTION_V1`（84 条分支 → 动作数组）；授权上下文升 V2（`grantedActions`），V1 只用于解析历史快照；入口呈现升 V2（返 `actions`） |
| 核心 | `access-policy/v8` 用角色到动作平表取代分支白名单（操作员 15、项目管理员 25、系统级 2），v1–v7 仍可解析；判权与来源裁剪按动作；授权范围摘要把策略版本移出 |
| 适配器 | 签发、复验、入口呈现、历史快照解析、助手写命令判权按动作；成员改单角色；迁移 `000076` |
| API 边缘与前端 | 路由条目声明 `requiredActions`，边缘复查「持有全部声明动作」；前端门控消费动作清单；`denied` 与 `business-unavailable` 分离呈现 |
| Worker 与脚本 | 识别图、评估图、清洗与部署组合、`scripts/quality` 的判权点全部按动作 |
| 契约镜像 | `demo/v2` 同步到 27 动作、84 分支与新角色表 |

## 验证记录

| 命令 | 结果 |
| --- | --- |
| `NODE_OPTIONS=--max-old-space-size=24576 pnpm exec tsc -b --pretty false` | exit 0（含本轮全部修复） |
| `NODE_OPTIONS=--max-old-space-size=24576 pnpm build` | 成功（两次，第二次在适配器与 worker 修复之后） |
| `pnpm exec eslint packages/adapters/src packages/core/src packages/contracts/src apps/api/src apps/web/src apps/worker/src scripts` | 无输出，exit 0 |
| `pnpm exec prettier --check <本轮全部改动文件>` | All matched files use Prettier code style |
| `openspec validate 02-unify-authorization-on-actions --strict --no-interactive` | Change '02-unify-authorization-on-actions' is valid |
| `node demo/v2/tools/check-contract-mirror.check.mjs` | 通过（动作 27、branch 84、阶段 I0–I9/A0–A9、两个工程角色与历史角色映射一致） |
| `pnpm exec vitest run apps/worker/test/identification/candidate-finalization packages/adapters/test/calibration packages/adapters/test/response-lifecycle packages/contracts/test` | 通过 |
| `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/source-import-service.test.ts` | 14 passed |
| `NODE_OPTIONS=--max-old-space-size=24576 pnpm build`（追加修复后重建） | 成功 |
| `pnpm exec vitest run <6 个受影响文件>`（追加修复后定向复跑） | 6 文件 209 passed |
| `pnpm exec vitest run apps scripts --reporter=dot` | 78 文件 1562 passed |
| `pnpm exec vitest run packages --reporter=dot`（最终全量） | 10 failed / 2398 passed / 3 skipped（2411）；10 例全部为清洗存储的 HEAD 既有失败，其余 2401 例通过 |
| HEAD 基线 `pnpm exec vitest run packages`（detached `88ce4ee`） | 12 failed / 2393 passed / 3 skipped（2408）；清洗 10 例与本轮同名 |
| `pnpm exec prettier --check <450 个存在的改动文件>` | All matched files use Prettier code style |
| `pnpm format:check`（全仓） | 13 个文件不合格，全部在改动集之外（`apps/web/src/charts/TrendLine.tsx` 与 `artifacts/acceptance-2026-12-10/**`），属既有状态 |
| `pnpm exec playwright test --project=chromium <7 个浏览器验收件>`（与 packages 全量并发） | 150 passed / 13 failed |
| 同上，脱离负载复跑失败的 3 个文件 | 74 passed / 12 failed |
| HEAD（`88ce4ee`，补构建后）同口径三文件整跑 | `agent-audit` 5 例与评估 3 例失败清单与本轮逐条一致 |
| `pnpm exec playwright test --project=demo-chromium`（首轮） | 75 passed / 4 failed |
| HEAD（`88ce4ee`，补 demo 依赖与产物后）同口径整跑 | 5 个规格文件全部在 `beforeAll` 失败（夹具传 `parentRunRef: undefined`，规范化 JSON 拒收），75 例未运行 |
| `pnpm exec playwright test --project=demo-chromium`（补夹具 `access` 后复跑） | 75 passed / 4 failed：3 例为 `demo/src` 执行登记缺口，1 例为并发偶发 |
| 单例复跑 `同一定义发布新矩阵后历史落点按两个冻结版本分组` | 1 passed |

## 实施中的偏差与生产缺陷修复

### 判权错配

授权上下文只携带入口分支声明的动作（`postgres-local-identity-access.ts` 的 `grantedActions: [...branchActions(branch)]`），因此任何「用传入上下文判权」或「连同传入上下文读写工件」的地方，动作必须落在入口分支内。旧能力位把多条分支映射到同一能力位，迁移后动作分化即暴露。

| 位置 | 问题 | 修法 |
| --- | --- | --- |
| `packages/adapters/src/identification/candidate-finalization/postgres-risk-record-trace-reader.ts` | 准入门按分支名白名单误拒 `projection.result-read`／`dashboard-read`／`search`，结果读取整批 `AUTHORIZATION_DENIED` | 改为按动作集合判定 |
| `packages/adapters/src/engineering-data/context-source/source-document-reader.ts`、`postgres-engineering-context-source-registry.ts` | 资料元数据读按目录分支签发、却按原件读分支复验 | 复验跟随签发分支；注册表读复验前置按被复验分支动作判断 |
| `packages/adapters/src/engineering-data/monitoring/monitoring-workspace-service.ts` | 遗留能力位字面量 | 按旧映射改为 `read-project-business-facts` |
| `packages/adapters/src/assessment-config`、`scoring-rules`、`risk-assessment/engine`、`response-lifecycle`、`scripts/deployment/composition/project-rules.mjs` | 评估基础上下文读已发布配置成员按读动作复验，而签发分支是组装动作 | 新增可选入参 `requiredAction`，由调用方按签发分支显式声明 |
| `packages/contracts/src/ports/index.ts` `AssessmentScoringCommandV1Schema` 的 `revise-scoring` | 声明 `review-audit.decide-review` 的四动作，而路由按 `risk-assessment.revise-scoring` 签发，改判评分整条 400 `CONTRACT_INVALID` | 改为 `branchActions("risk-assessment.revise-scoring")` |
| `packages/core/src/scoring-rules/schema.ts` | `dataCleaningAuthorization` 要求 `read-project-business-facts`，而该字段是 `engineering-data.evidence-access` 上下文 | 改为按该分支动作逐项要求 |
| `packages/adapters/src/response-lifecycle/postgres-response-lifecycle-adapter.ts` `#readArtifactDocument` | 硬编码读动作，而调用点上下文由 `knowledge-modeling.measure-candidates` 重新签发 | 改为 `MODULE_BRANCH_ACTION_V1[CONFIGURATION_BRANCH_V1][0]` |
| `packages/adapters/src/response-lifecycle/forecast-model-reader.ts` | 两处读动作与 `knowledge-modeling.assessment-basis` 签发的上下文不符 | 新增 `FORECAST_MODEL_READ_ACTION_V1` 常量，两处统一引用 |
| `packages/adapters/src/calibration/postgres-calibration-adapter.ts` `#readArtifact` | 默认动作与四个调用点的 `downstream.basis` 上下文不符 | 删除隐藏默认值，四个调用点显式传动作 |
| `apps/worker/src/identification/candidate-finalization/runtime.ts` | 向量嵌入与向量工件写用 `accept-identification-results`，而入口是 `risk-identification.merge-run-candidates` | 合并到 `RISK_CANDIDATE_REQUIRED_ACTION_V1`（`start-identification`） |

核对方法：把 `HTTP_ROUTE_CATALOG_V1` 的 77 条路由与契约 53 个命令／查询 schema 成员的声明动作逐条机械比对（命中 1 处）；core/contracts 与 adapters/worker/scripts 各一轮只读审计；42 条系统路由的请求 schema 非命令／查询派生，无动作声明可核对。

### 能力位与旧角色名残留核对

按字面量边界全仓检索（能力位与分支同名，需排除 `xxx-yyy` 形式的分支名）：

- 生产判权点无能力位残留。19 处注释与测试标题改为动作口径；02 delta 正文 1 处由 `engineering-data.freeze` 改为「冻结识别与评估输入」动作签发的上下文；delta 的场景标题不改（OpenSpec 按标题匹配场景，改名会被判为漏场景）。
- `packages/adapters/test/engineering-data/context-source/source-import-service.test.ts` 的夹具仍传 `engineering-data.write`，已改为 `register-source-and-monitoring`（该字面量已不在 27 项枚举内，V2 上下文解析会拒绝）。
- 保留的同名字面量都不参与判权：两处读适配器的 `STAGE_CODE_V1 = "risk-identification.read"`（及其测试）、`#mapError` 的 `stage` 诊断标签与 `readCausalRunId` 回退标识、`command_kind: "knowledge-modeling.govern.v1"`、`scripts/deployment/entrypoints.test.mjs:391` 的既有夹具 `branch: "workflow.start"`（与 HEAD 相同）。
- 主规格 6 份共 12 处能力位措辞全部落在本 change 的 MODIFIED 条目内，归档同步后即被替换。
- 旧角色名只出现在历史解析、标签映射、迁移与夹具种子中；`demo/v2` 保留 5 个历史角色名作为评审预设。
- `demo/src`（v1 独立原型，自带契约副本，不参与根 lint／typecheck／test）未迁移；`demo/v2/docs/gap-inbox/**` 是历史缺口提案原件，其裁定结果已在 `docs/gaps/GAP-*`（台账单一维护点）更新。

### 重建产物后全量复跑暴露的判权错配（追加修复）

首轮 packages 全量复跑 19 例失败，其中 10 例为清洗存储的 HEAD 既有失败（见下）。其余 9 例逐条定位后修复：

| 位置 | 问题 | 修法 |
| --- | --- | --- |
| `packages/contracts/src/ports/index.ts` `StructuredDocumentConversionQueryV1Schema` | 动作门只要求 `read-source-content-and-originals`，而端口内部按上下文动作派生复验分支，登记来源交付分支签发的上下文被拒 | 改为持有 `read-project-business-facts` 或 `read-source-content-and-originals` 任一即可，与 C11 读门一致，忠实于旧单一 `engineering-data.read` 能力的语义 |
| `packages/adapters/src/knowledge-governance/postgres-knowledge-governance-adapter.ts` `reviewContextMatches` | 子集判定使多带动作的上下文通过，违反 D-11「只携带该分支声明的动作」 | 改为精确集合判定（长度相等且逐项命中） |
| `packages/adapters/test/retrieval/hybrid-retrieval-service.test.ts` `expectAuthorizationDenied` | 迁移时把拒绝动作写成 `read-project-business-facts`，而服务统一按 `MODULE_BRANCH_ACTION_V1["knowledge-modeling.hybrid-evidence"]` 回报 | 按生产口径改为 `start-identification` |
| `deployment/release-manifest.example.json`、`scripts/deployment/entrypoints.test.mjs` | `finalMigrationVersion` 仍为 `000075`，与新增迁移 `000076` 不符 | 两处同步到 `000076` |
| `packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts` C34 | 规则对象核验端口按 `riskInputFacts`（= `engineering-data.evidence-access`）复验，目录入口分支签发的上下文不适用；改用事件登记的业务空间修订签发授权又因成员范围覆盖判定失败 | 改按 `evidence-access` 分支签发，空间用 C06 入口空间、来源用事件已登记版本，由端口内按 entityId 归一后复验 |

### HEAD 既有失败（非本 change 回归）

在干净 detached worktree（`88ce4ee`）上实测 HEAD 基线：清洗存储 `postgres-data-cleaning-store.test.ts` 为 10 failed / 28 passed，失败用例名与本轮完全一致；HEAD 全量 packages 为 12 failed / 2393 passed（清洗 10、检索 1、识别图持久化 1）。本轮修复后定向复跑 6 个受影响文件 209 例全绿，其中检索与识别图持久化两例在本工作区通过。

清洗 10 例根因：监测冻结在事务内二次复验时，冻结人对监测证据来源只有裁剪读权（来源访问策略 `restricted`、仅允许上传人），被 `redacted` 判定拒绝。判权逻辑、夹具数据、来源访问策略写入与迁移 `000076` 均未改变。用户裁决：登记为既有失败，不改夹具，不纳入本 change 范围。

### 浏览器验收失败分类（无本轮回归）

浏览器验收在并发负载下偶发超时，因此每条失败都在脱离负载的条件下复跑，并在 HEAD（`88ce4ee`，补齐 vite 产物后）按同样命令取基线：

| 失败用例 | 归类 |
| --- | --- |
| `agent-audit-operations` 5 例（纯系统管理员同形失败、深链重试、助手会话返回原业务位置、Agent 终态停止自动刷新、Agent 段读取中隐藏后结束 loading） | HEAD 整跑同样失败，既有失败 |
| `assessment-warning-response` 3 例（仪表盘来源 assessments 失败、启动向导按精确引用门控、启动向导以完整精确引用提交重评） | HEAD 整跑同样失败，既有失败 |
| `search-dock` 3 例（五类搜索精确穿透、单域角色、六导航、修正候选取上游精确引用） | HEAD 针对性复跑同样失败，既有失败 |
| `assessment-warning-response` 矩阵等级图例、`agent-audit-operations` 非系统管理员在系统管理面、评估件另两例 | 偶发：并发负载下失败、脱离负载通过，HEAD 亦通过 |

结论：13 条并发失败与 12 条脱离负载失败中，没有一条能归因于本 change；未因这些失败改动任何用例或生产代码。

### demo 浏览器验收失败归因

首轮 demo-chromium 为 75 passed / 4 failed。HEAD 无法提供逐条基线：在干净 worktree（`88ce4ee`，补 demo 依赖与产物后）同口径整跑，5 个规格文件全部在 `beforeAll` 失败——夹具 `seedRiskOverviewRun` 显式传 `parentRunRef: undefined`，正文摘要的规范化 JSON 拒收 undefined，75 例未运行。本分支已按 `apps/web` 夹具写法改为「有值才带键」，demo 验收因此从「整体不可运行」变为可运行。

| 失败用例 | 归因 | 处置 |
| --- | --- | --- |
| `assessment-warning-response` 独立行动使用真实已发布措施（`登记执行` 恒不可用） | `demo/src` 执行登记页要求 `task-read` 的 `actions` 含 `warning-response.record-execution`，而服务端 `#taskActions` 只返回 `acknowledge` 与 `close-task`（HEAD 完全相同，两侧本轮均未改）。授权签发本身成功：夹具下游签发无一次抛错 | 登记为已知缺口，交 03 读面重塑处理（用户裁决）；不改 `demo/src`，不改服务端读面 |
| `assessment-warning-response` 采纳、执行与反馈成立真实事实后…；`risk-level-response-verification` 单独风险等级预警…采纳 | 采纳链路在 `readRecommendationContext` 读 `this.#access.workspaceSpatialScopeRefs` 时 `#access` 为 undefined，被引擎收口为 `human-decision-feedback-frozen-input-unavailable`。根因是 demo 夹具构造 `createPostgresResponseLifecycleContextReader` 时漏传必填 `access`（生产组合根 `scripts/deployment/composition/assessment.mjs` 与 `apps/web` 夹具都传）；HEAD 同样漏传，只是被夹具启动失败掩盖 | 本 change 内补传 `access`（用户裁决），登记为计划外改动。补传后采纳成立，两例继续推进到执行登记步骤，落在上一行的同一缺口 |
| `assessment-warning-response` 同一定义发布新矩阵后历史落点按两个冻结版本分组 | `TERMINAL_FAILURE` + `workflow-graph-error:checkpoint_inconsistent`，整跑负载下偶发 | 单例复跑通过，不改用例与生产代码 |

补传 `access` 后复跑仍为 75 passed / 4 failed，但失败面已收敛：3 例同属第一行的 `demo/src` 执行登记缺口（两例采纳链路已成立，止步于同一按钮），1 例为上表第三行的并发偶发。夹具补传前被掩盖的采纳缺陷已消除，demo 验收从「整体不可运行」推进到「仅剩一个已登记的原型契约缺口」。

### demo 浏览器验收随角色塌缩的同口径改写

夹具 `demo/test/browser/server.mjs` 用旧角色名建成员（`roles: ["business-viewer"]`），新契约下被 `ProjectAccessCommandV1Schema` 拒绝，5 个 demo 规格在 `beforeAll` 全部失败。已按 `apps/web` 夹具的写法迁移：

- 夹具：3 处成员种子与 `setViewerMembershipStatus` 改单角色字段 `role`（viewer 与 restricted 为 `project-administrator`，responder 为 `operator`）。
- `read-only.spec.ts`：2 例改写（检索结果深链标题、非发起账号读取他人检索结果呈现权限骨架），1 例改为操作员口径（追溯投影只属项目管理员）。
- `assessment-warning-response.spec.ts`：2 例改为操作员口径。
- `identification-review.spec.ts`：删除「viewer 可读复核队列但决定失败闭合」（项目管理员已持有决定动作）。
- `agent-audit-operations.spec.ts`：成员修订改 `role: "project-administrator"` 并按 `role` 回读。

## 计划外改动登记

- `readPublishedConfigurationMember` 与 `readStagePolicy` 新增可选 `requiredAction`；C18 读接缝同样新增可选 `requiredAction`。这是「调用方声明本次读凭哪个动作授权」的唯一入口，未新增命令、依赖、页面形态或助手对话形态。
- 核心新增导出 `grantsBranchActions`；评估引擎 `#authorizeFor` 删除第二参数；`ActionGate` 删除 `deniedReason` prop。
- 分支反查改为「动作集合 → 分支表内首个完全一致分支」；分支声明多动作而工件请求需单动作时取 `[0]`。
- 保留 `SYSTEM_ACCESS_ACTIONS_V1`，删除 `PROJECT_MANAGER_ACCESS_ACTIONS_V1`；开通工程不再为系统管理员写历史角色成员修订。
- `scripts/deployment/composition/quality-gate.mjs` 的基准授权只解析 V2（用户裁决），失败码改名 `authorization-action-missing`。
- `AccessAuthorizationContextV1` 保留为 V1 别名（当前无消费者）。
- IP-11 计划文件 `PageFrame.tsx` 未改动，权限态分离在既有承载内完成。
- demo 夹具 `createPostgresResponseLifecycleContextReader` 补传必填 `access`（用户裁决）。这是测试夹具接线，与生产组合根一致，不改生产代码、契约或 `demo/src`。

## 验收口径调整

- 只读角色按方案一收口：`apps/web/test/browser/read-only.spec.ts` 8 处改写、2 处删除；不新增第三角色，主规格 `quality/evaluation-and-browser-acceptance` 的「只读角色」条款交 07 修订。
- 浏览器夹具：资料访问登记人改为在册成员，受限资料 B 的登记人取 `restricted` 账号，恢复系统管理员账号查询块。
- 运维页与前端 API 层成员角色改单值；`PRESET_ROLE_LABEL` 增加两个工程角色标签。

## 未决项闭合

- 迁移在数据库迁移内完成（`000076`）。
- 历史授权上下文按 V1 宽松字符串数组解析（用户裁决），旧授予字段只用于识别历史登记，不参与当前判权。
- `review-audit.decide-review` 的四动作声明在自身两处引用保持不变；`revise-scoring` 的误用已改。
- 前端门控直接消费入口呈现返回的动作清单，没有独立的能力描述符缓存。
- `workflow-management-command` 归动作 25（`manage-system`），03 起草时确认。

## 待收敛项（交 03 / 05 / 07）

- 42 条系统路由的 `requiredActions` 目前只是声明，本 change 不做边缘强制。
- 分支标识与 `MODULE_BRANCH_ACTION_V1` 作为过渡期接缝在 03 删除。
- 主规格「只读角色」条款修订归 07。
- 迁移 `000076` 的 `down` 在迁移后已有新修订时会失败（可接受回滚边界）。
- `packages/adapters/src/engineering-data/source-ingestion/service.ts:1074`：`source-original` 分支的工件读用 `read-project-business-facts`，与 `register-source-delivery` 上下文不符；HEAD 同样不匹配，且该分支仅测试可达。
- 角色塌缩（`reviewer`／`field-responder`／`business-viewer` → `operator`，design D-07）相对 HEAD 分支白名单扩大了存量成员的授权面。
- `packages/core/src/engineering-data/context-source/service.ts` 的内存实现 `createApplicabilitySnapshot` 要求写动作，而生产读入口走适配器的 `freezeApplicabilitySnapshot`；内存实现当前无生产调用方。
- 诊断字段 `ModuleErrorV1.requiredActions` 有 5 处与实际入口分支不符（不参与判权）。
- 5 处用 `grantedActions[0]` 当工件动作：不会误拒，但多动作分支下记录值与实际操作无关。
- 动作 `manage-assistant-session` 已授予两个工程角色，但没有任何分支声明它。
- 识别图与工作流适配器的分支反查在多分支共享同一动作集合时，审计行写入首个同动作集合分支。
- 校准适配器 `!("kind" in command)` 疑似死代码分支的动作收窄。
- `openspec/changes/05-rework-assistant-workspace/implementation-plan.md` 仍把 `packages/core/src/search-dock/service.ts:81-93` 描述为「来源分支与能力位表」，05 实施时按动作口径更新。
- `demo/src`（v1 独立原型）未迁移。
- `demo/src` 执行登记页要求 `task-read` 的 `actions` 含 `warning-response.record-execution`，服务端 `#taskActions` 只返回 `acknowledge` 与 `close-task`（HEAD 相同），按钮恒不可用；交 03 读面重塑时一并处理（用户裁决）。

## 核验结论

按 `openspec-verify-change` 核对三个维度，均无 CRITICAL：

- 完整性：tasks.md 16/16 勾选；28 份 delta 共 110 条 Requirement、333 个 Scenario，7 项 ADDED 与 5 项 REMOVED 均已在实现中落地（`ACTION_V1_VALUES` 27 项、`access-policy/v8` 与历史版本解析、授权上下文 V2、入口呈现 `actions`、`authorizationScopeDigest` 只取工程与空间与来源授权引用）。
- 正确性：类型检查、构建、lint、格式、packages／apps／scripts 单测与两套浏览器验收的证据见上表；剩余失败逐条归因，无一条指向本 change 的生产改动。
- 一致性：design D-06（角色到动作平表）、D-07（角色塌缩与历史角色名解析）、D-11（上下文只携带分支声明动作、摘要不含策略版本）在实现中逐条对应；实施中的偏差与计划外改动已在本文登记。

## 提交范围

- 不纳入：`.scratch/**`（既有未提交改动）。
- 一并纳入（用户裁决）：工作区里未提交的 `fix-simplified-workflow-acceptance-defects` 归档——`openspec/changes/fix-simplified-workflow-acceptance-defects/**` 的删除、`openspec/changes/archive/2026-12-11-fix-simplified-workflow-acceptance-defects/**` 的新增，以及该归档已同步进 `openspec/specs/**` 的 5 份主规格改动。02 归档时 4 份 web 主规格会再次被修改，无法按文件分开暂存，故合并提交。
