# Implementation Plan

## 1. 基线与权威来源

- **代码事实源**：03 归档提交 `ca8a06e`。实施时以符号名和实际行为复核，行号不作为契约。
- **直接前置**：`03` 先恢复构建，并保证本图依赖的 `EvaluationUnitRefV1Schema`、`EngineeringProcessRefV1Schema`、信封 `unit`、`000078_evaluation_unit_placements`、`registerCommandUnitPlacement`、`registerUnitPlacement`、`placedOutsideUnitPredicate` 与相关写读实际可用。`04` 不等待 `05`，也不等待 `03` 归档后才开始开发。
- **权威规格**：本 change `specs/**` 的全部剩余 delta。**权威设计**：`design.md` D-01～D-22。
- **范围**：工程侧工序、三类手工版本化绑定、单元落位复用、冻结快照、B3 启动与预检、识别工作项、评估与预警派生、监测序列绑定。
- **范围外**：页面实现归 `06`，助手归 `05`，正式实机验收归 `07`。归档顺序固定为 `03 → 04 → 05 → 06 → 07`。

## 2. 复用与接缝

| IP-ID | 现有文件与符号 | 复用方式 | 禁止复制的事实 |
| --- | --- | --- | --- |
| IP-01 | `packages/adapters/src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.ts` 的空间主表与修订表；`packages/contracts/src/common/index.ts` 的 `SpatialScopeRefV1Schema`、`EngineeringProcessRefV1Schema`、`EvaluationUnitRefV1Schema`；`packages/core/src/engineering-data/context-source/service.ts` 的空间修订 | 工序采用主表加只追加修订表，`ports` 和 `knowledge-governance` 复用系统发布管理 `engineering-process-kind`，空间修订按 D-12 保存 `process_plan`；单元继续复用 `03` 的引用组合 | 空间历史行、授权树与既有字段 |
| IP-02 | `packages/contracts/src/project-rules/index.ts` 的 `ProjectRuleScopeV1Schema` 作为不得复用对照；`business.material_adoptions` 的版本与审计形态 | 三类绑定各为独立版本化多对多事实，项目管理员手工建立、调整、撤销；读取只取每个稳定关系的最新修订，最新为撤销即未绑定 | `ProjectRuleScopeV1` 不承载绑定，不复制规则范围事实，不回退到旧修订 |
| IP-03 | `packages/contracts/src/records/index.ts` 的标准化风险记录 SSOT；`business.standardized_risk_records`；`packages/adapters/src/identification/**` 记录读写 | 记录信封追加工程侧工序引用、待归类与显式归位版本 | 七项内容字段保持唯一 SSOT，记录表仍只授 `SELECT, INSERT` |
| IP-04 | `packages/contracts/src/workflows/index.ts` 的 `IdentificationPreparationSnapshotV1Schema`；`packages/core/src/identification/graph/service.ts` 的输入快照、计划与工作项身份派生 | 新增本单元可读段落清单并调整等长范围；工作项按工程工序成项 | 节点级检索身份、合并规则与 C15 清洗准备整体冻结 |
| IP-05 | `packages/core/src/identification/graph/ports.ts`、`apps/worker/src/risk-flow/graph.ts`、`packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts`；`packages/core/src/workflow/service.ts` 的入口身份 | 调用层多选，逐单元独立运行，检查在途状态、单一有效批次和只读预检 | 入口身份摘要、历史运行行与 `executionBatchId` 既有语义 |
| IP-06 | `packages/core/src/identification/context/service.ts` 的节点级查询身份；`packages/core/src/engineering-data/context-source/service.ts` 与 C11 的段读路径 | 取机理走工序手工绑定，读段走本单元可读清单，合并只在同一单元 | 规则可用范围、检索前缀、RRF 与跨侧空间不比较 |
| IP-07 | `packages/contracts/src/workflows/index.ts` 的 `AssessmentPreparationSnapshotV1`；`packages/contracts/src/ports/index.ts` 的评估准备命令；`business.assessment_preparation_snapshots` 的 `snapshot_payload` | 冻结单值单元引用，保留原空间列供历史读取，不新增通用单元列 | P/C、矩阵、阈值、适用性元数据与历史行 |
| IP-08 | `packages/contracts/src/ports/index.ts` 的预警和任务精确详情与目录统一返回可选 `unit`，`packages/adapters/test/warning/postgres-warning-lifecycle-adapter.test.ts` 核对目录与详情，`packages/adapters/test/workflow/postgres-search-dock.test.ts` 同步规模样本归集键；`packages/core/src/warning/schema.ts` 的 `WarningAggregationKeyV1Schema`、任务版本；`packages/adapters/src/warning/postgres-warning-lifecycle-adapter.ts` | 归集键第三项改单元引用；预警和任务从准备快照派生并复用落位登记 | 存量归集键、关闭语义、既有空间两列 |
| IP-09 | `packages/core/src/engineering-data/monitoring/**`、`packages/adapters/src/engineering-data/monitoring/postgres-monitoring-store.ts`、监测目录读 | 序列与单元手工多对多绑定；`packages/adapters/src/engineering-data/catalog/postgres-engineering-data-catalog-adapter.ts` 中目录和看板按当前绑定直接判定成员关系并替换 03 临时单值落位条件，不与落位求交；取值匹配键不变 | 序列既有单值空间列、样本与快照不绑单元、第二及后续单元不得丢失 |
| IP-10 | `packages/adapters/src/postgres/migrations/platform/reshape-command-and-read-surfaces/000078_evaluation_unit_placements.ts`；`packages/adapters/src/evaluation-units/unit-placement.ts`；`packages/adapters/src/postgres/transaction-unit.ts` | 仅用于命令产生事实。首次命令登记，冲突不改写，未登记可见；下游事实在事务内用冻结单元调用同一 helper | 不新增第二张归属表，不新增各业务表通用单元列，不替代三类多对多业务绑定 |
| IP-11 | `03` 已交付的单元读参数与读面；C11、C22、C25、预警、监测与投影读实现 | 为 `06` 分段提供稳定的读字段、查询参数和 OpenAPI 条目，并保留范围条与页面 delta。`apps/web/src/app/scopeOptions.ts` 锁定由 `06` 用这些读字段接入 | 页面实现、范围条组件与页面路由归 `06`，`04` 不修改 `scopeOptions.ts` |
| IP-12 | `packages/core/src/engineering-data/context-source/**`、新增绑定领域模块、C11 工程数据适配器 | `contracts/src/engineering-workspace` 与 `engineering-data/workspace` 在 `engineering-workspace.read` 增加 `process-kinds`，C11 `unit-maintenance.ts` 复用写入时的发布资格查询，以 `afterSubjectKey` 续页。用真实发布的种类验证首道工序可选。工序维护与三类绑定手工服务复用既有授权、审计和事务接缝 | 不引入候选、置信度、自动采纳或 Agent 工具 |
| IP-13 | `packages/core/src/identification/graph/**`、`packages/core/src/identification/context/**`、`apps/worker/src/identification/graph/**` | 预检、在途、工作项、冻结读段、待归类与显式归位 | 既有识别检索、审阅与合并能力 |
| IP-14 | `packages/core/src/warning/**`、`packages/core/src/engineering-data/monitoring/**` | 冻结单元派生、归集键、监测序列绑定与按单元过滤 | 既有监测取值匹配键、预警关闭与处置事实 |
| IP-15 | `packages/adapters/src/postgres/migrations/provider.ts` 与既有迁移形态 | 新增工序主表与修订、三类绑定和空间修订的可空 `process_plan`；编号从实施时下一可用号起并避让 `000078` | 不改历史列、主规格或其他 change 的迁移 |
| IP-16 | C11、识别、预警、监测、评估、建议、处置反馈与校准适配器 | 读写手工绑定，三类成员查询按最新有效绑定；仅下游产生事实复用落位谓词；监测目录移除临时落位条件 | 授权复验、游标、脱敏与有界读取 |
| IP-17 | `apps/api/src/http.ts`、`apps/api/src/app.ts`、`apps/worker/**`、`scripts/deployment/start.mjs` 与 `scripts/deployment/composition/{api-ports,identification,risk-flow}.mjs` | 在生产组合根注入单元命令处理、预检读面和运行编排，沿用 `03` 的闭合路由和动作声明 | 不新建平行命令目录或第二套幂等缓存 |
| IP-18 | `03` 的 OpenAPI 和当前读面 | 按可用切片向 `06` 提供契约与 OpenAPI，不修改页面 | 页面与信息架构归 `06` |
| IP-19 | 本 change `specs/**`、`design.md`、`tasks.md` | 最终核对过时引用、delta 与实现一致 | 主规格只经归档同步 |

### 2.1 03 六个单元动作与 04 的分工

| 03 单元动作 | 03 定稿内容 | 04 实现内容 |
| --- | --- | --- |
| 按单元启动识别 | 命令契约、路由、动作、`unit` 信封 | 逐单元接收请求、每单元运行、在途闸门、单一有效批次与冻结 |
| 只读预检 | 命令契约、路由、动作 | 逐单元可启动性、缺项、段落计数，且不写业务事实 |
| 单元与工序录入 | 命令与读面形状、动作 | 工序修订、项目管理员维护与单元领域语义 |
| 工序↔泛化工序绑定 | 命令与读面形状、动作 | 当前有效版本、手工调整／撤销、历史冻结、识别取机理 |
| 资料段落↔单元绑定 | 命令与读面形状、动作 | 手工多对多绑定、冻结读段与未绑定口径 |
| 监测序列↔单元绑定 | 命令与读面形状、动作 | 手工多对多绑定、目录和取值成员关系，替换临时单值落位筛选 |

03 的 `000078` 落位服务命令产生事实的通用单元归属。04 的三类业务绑定是成员关系事实源，不能由单值落位代替。

IP-01、05、12、13、15～17 按 D-12 在空间修订中随工序列表保存按工序引用登记的资料缺项，复用该修订的提交、读取和版本校验。预检与启动共同核对该列表及实际可读来源。用同一空间两道工序验证有段落但缺专项资料的单元被单独拦下；不将样例名称写入生产规则。

## 3. 代码变更映射

| IP-ID | Task | 变化 | 不得改变 |
| --- | --- | --- | --- |
| IP-01 | 1.1 | 工序主表／修订、空间工序顺序、单元引用领域语义 | 空间历史与授权树 |
| IP-02 | 2.1 | 三类绑定版本化契约与手工命令载荷 | 规则范围与既有 Agent 任务枚举 |
| IP-03 | 3.1、8.2 | 风险记录双锚点、待归类、显式归位 | 七字段 SSOT 与记录表权限 |
| IP-04 | 4.1 | 识别准备冻结清单、计划身份与工作项身份 | 节点级检索身份、合并、C15 清洗准备 |
| IP-05 | 9.1、13.2 | B3 多单元启动、在途闸门、批次与预检 | 入口身份与历史运行 |
| IP-06 | 8.1 | 手工工序绑定取机理、按单元读段、单元内合并 | 规则门禁、检索前缀与 RRF |
| IP-07 | 5.1、10.2、13.3 | 评估快照冻结单元、下游派生与读取复验 | 评估确定性计算与历史行 |
| IP-08 | 10.1、13.3 | 预警与处置归集键、冻结单元与落位查询 | 存量键、关闭与既有空间两列 |
| IP-09 | 11.1、13.3 | 监测序列手工绑定、目录过滤与取值候选收窄 | 匹配键与既有空间列 |
| IP-10 | 10.1、12.1、13.3 | `03` 落位 helper 接入；首次登记、冲突与未登记可见 | 不新增平行归属 |
| IP-11 | 14.1～14.3 | 向 `06` 分段供给读契约与 OpenAPI | 不实现页面 |
| IP-12 | 7.1 | 工序维护与三类绑定手工服务 | 无候选、无自动采纳、无模型辅助 |
| IP-13 | 8.1、9.1 | 识别预检、工作项、读段与待归类归位 | 既有识别能力 |
| IP-14 | 10.1、11.1 | 预警、监测和下游单元派生 | 既有业务规则 |
| IP-15 | 6.1、7.2 | 工序与三类绑定迁移 | 不改既有列和历史行 |
| IP-16 | 7.2、8.2、10.2 | 绑定与落位适配器读写 | 授权、分页、脱敏 |
| IP-17 | 9.1、13.1～13.3 | 工序/绑定、B3/预检、下游读与命令按各自前置切片装配 | 闭合命令目录，不得等待全部 7～12 |
| IP-18 | 14.1～14.3 | 分别向 `06` 交接范围/工序/绑定、B3/风险记录、评估预警监测切片 | 页面形态，切片间不串行等待 |
| IP-19 | 15.1、15.2 | delta 核对与严格校验 | 主规格 |

共享的契约和生产组合根按 03 → 04 串行修改。13.1～13.3 各自在已有生产装配测试中核对实际注入和 OpenAPI，一段就绪即可交给 06。

## 4. 调用与副作用顺序

1. 项目管理员提交工序或绑定命令，服务端复验动作与工程范围，校验精确单元和来源。绑定调整或撤销追加新版本，业务行、审计和 outbox 在同一事务成立。
2. B3 预检只读工序绑定、段落绑定、清洗可用性与单元输入，不写业务事实。启动后每单元形成独立运行并冻结准备快照。同单元在途拒绝，重跑时旧批次作废。
3. 识别只读冻结清单，按手工工序绑定取机理。风险记录保留双锚点。越界产出待归类，管理员显式归位。
4. 评估准备冻结单值单元。评估阶段取冻结监测序列候选。预警和处置从准备快照派生单元，并在同一事务内复用 `registerUnitPlacement` 登记。
5. 所有业务读面先裁剪授权可见性。结果版本按 `03` 落位过滤，监测目录、看板监测来源及取值候选按当前有效序列绑定过滤。单元缺省返回全部获准结果，未登记事实可见。资料与治理读面不按单元过滤。
6. 任一事务失败整体回滚。幂等重放返回原结果。落位冲突返回稳定类型化失败，不改写已登记事实。

## 5. Schema、持久化与迁移

- `EvaluationUnitRefV1` 与 `EngineeringProcessRefV1` 继续由 `03` 的唯一导出提供。
- 工程侧工序、三类绑定和预检的新增契约各只有一个导出来源。
- `AssessmentPreparationSnapshotV1` 冻结单值单元，历史空间列保留。新增单元信息进入不可变快照 payload，不新增平行列。
- `WarningAggregationKeyV1Schema` 的第三项为单元引用。下游单元只从冻结依据派生，登记写入 `evaluation_unit_placements`。
- 迁移新增工序主表、修订表与三类绑定表，并给空间修订追加可空 `process_plan jsonb`。把 `warning_response_tasks_open_uidx` 改为工程和归集键正文的部分唯一索引，保留 `status = open` 条件。同步部署清单与入口测试的最终迁移号。编号从实施时全局下一可用号起，至少避让 `03` 的 `000078`。GRANT 写在同一迁移文件。
- 既有表不新增通用单元列，历史行不改写。绑定维护与归位使用追加版本。IP-03、IP-15 同步在 000079 扩展记录主键并保留原始记录唯一性。IP-13、IP-17 在识别命令目录接入带理由的 `reassign-record`，与既有项目管理动作共用权限和审计。

## 6. 验收证据

| 范围 | 主要验证 | 关键断言 |
| --- | --- | --- |
| 工序与单元 | `packages/contracts/test/unit-parameter.test.ts`、工程数据 core／adapter 测试 | 单元无自有实体与版本；工序只追加；权限与删除前置条件成立 |
| 三类手工绑定 | 工程数据 core／adapter 测试 | 建立、调整、撤销追加版本与审计；无候选与自动采纳；历史和在途按冻结引用 |
| 落位复用 | `packages/adapters/test/postgres/postgres-foundation.test.ts` 与落位相关测试 | 首次命令登记、一致幂等、冲突拒绝、未登记可见、单元缺省全部 |
| B3 与预检 | `apps/worker/test/identification/**`、`packages/core/test/identification/**`、API 壳层测试 | 每单元独立运行；在途拒绝；单一有效批次；预检无副作用 |
| 识别读段与机理 | core／worker／adapter 识别与检索测试 | 冻结段落、未绑定口径、全未绑工序取全部机理、跨单元不合并 |
| 评估与预警派生 | 评估、预警、处置、反馈 adapter 测试 | 单元从冻结依据派生；同一风险不同工序不同任务；历史未登记仍可见 |
| 监测绑定 | 监测 core／adapter 测试 | 序列多对多手工绑定；目录按单元过滤；取值匹配键不变 |
| 规格一致性 | `openspec validate 04-establish-evaluation-units-and-bindings --strict --no-interactive` | 无过时任务、delta 或引用 |

## 7. 文件清单与升级条件

**新增**：工序和三类绑定的契约模块、绑定领域服务、绑定持久化适配器、对应测试、迁移文件。

**修改**：`packages/contracts/src/engineering-workspace/**`、`packages/contracts/src/ports/index.ts`、`packages/contracts/src/workflows/index.ts`、`packages/contracts/src/records/index.ts`、`packages/core/src/engineering-data/context-source/**`、`packages/core/src/identification/**`、`packages/core/src/warning/**`、`packages/core/src/engineering-data/monitoring/**`、`packages/adapters/src/engineering-data/**`、`packages/adapters/src/identification/**`、`packages/adapters/src/warning/**`、`packages/adapters/src/risk-assessment/**`、`apps/api/**`、`apps/worker/**`、`CONTEXT.md`。

**涉及的调用方和验证**：
- IP-04、IP-06、IP-13 在 C17、C21 和 C24 传递冻结单元、工序名和未绑定段落。Worker 与 PostgreSQL 适配器共用 core 的登记端口，I1 以稳定子运行引用继承父批次单元。由识别图、候选、运行与风险读面测试验证。
- IP-10、IP-14、IP-16 在 `packages/adapters/src/{evaluation-units,recommendation,response-lifecycle,calibration}/` 按精确来源引用继承归属。执行和实际评估必须一致。监测来源、资料可见性与规则上下文复用 `auth/authorized-scopes.ts` 和既有工作区。由相应适配器与核心领域测试验证。
- IP-15、IP-17 同步迁移清单和 `deployment/release-manifest.example.json`。工程维护事件在 `scripts/deployment/events.mjs` 登记，无后台消费者。由 `lifecycle.test.mjs`、`entrypoints.test.mjs` 和 PostgreSQL 迁移测试验证。

**保留的 UI 与范围 delta**：`specs/platform/web-shell-interaction-primitives/spec.md`、`specs/web/engineering-and-knowledge-ui/spec.md`、`specs/web/identification-and-review-ui/spec.md`、`specs/web/assessment-warning-and-response-ui/spec.md`。`04` 负责行为契约与读字段切片，`06` 负责页面实现。

**受保护**：`openspec/specs/**`、`source_segments.spatial_scope_refs`、监测序列既有空间列、历史运行、历史快照、历史风险记录与主规格。

**升级条件**：

- `03` 的构建未恢复，或依赖的落位写读不可用。
- 历史 `queryId` 与工作项引用无法在不改写历史的前提下兼容。
- 任一要求新增第三方依赖、改变公共判权、事务边界或迁移既有历史列。
- `06` 要求页面实现进入 `04`，或已交付的读契约与 OpenAPI 不足以支撑其页面。
