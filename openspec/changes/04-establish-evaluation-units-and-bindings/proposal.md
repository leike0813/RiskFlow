# 变更提议

## Why

评估单元是「工程 × 空间 × 工序」三项选定的组合，但代码里只有空间这一维：业务侧空间区段与授权侧空间范围是两套树、没有工序维度；工程侧工序无处录入；工序与泛化工序没有绑定，单元取不到机理；资料段落只按空间授权、没有按单元的业务绑定；监测序列、预警与处置任务只绑空间，同一风险在同一空间的不同工序会被归集成一条任务；评估准备快照只有单值 `spatialScopeRef`，下游空间事实都从它派生；识别计划身份不含范围，多单元并行会撞身份；按范围启动识别（B3）在代码中完全缺失。`03-reshape-command-and-read-surfaces` 已定死单元参数与命令契约形状，本 change 补上领域语义与实现：实体、版本、冻结、采纳机制、存量口径与识别启动规则。

## What Changes

- **单元与空间**：空间沿用业务侧 `business.engineering_spatial_segments`，不引入第二套单元模型；授权侧 `access_spatial_scopes` 只决定可见性；单元本身不建实体，只存空间引用与工序引用的组合，单元不设自己的版本。「落在单元内」只用业务侧身份判定，授权侧只做可见性裁剪，两者不做跨侧 id 或版本比较；读面按单元过滤时先裁剪可见性再与单元条件取交集。
- **工程侧工序**：新增工序录入能力（工程级清单为主、空间内可建私有工序并可提升为工程级、同一空间内工序按施工先后有序）；工序种类词表由系统级授予者扩充；项目管理员增删改、操作员只读；停用沿用现有 `status`，仅在无记录且无在途运行时可删除。
- **工序↔泛化工序绑定**：独立多对多实体，自带版本与审计；Agent 提出候选并附依据，置信度由语义判断给出，门槛由系统级授予者配置且默认关闭；高于门槛自动采纳、其余进草稿由管理员逐条采纳；未绑定不阻塞，全未绑时按该工程已发布工序模型的全部机理并标注；改绑产生新版本，历史与在途运行按原绑定保留；节点退役标为待复核且不阻塞运行。
- **段落↔单元绑定**：独立多对多实体，自带版本与审计；现有 `source_segments.spatial_scope_refs` 不动，继续只承担授权侧可见性；没有绑定行即未绑定，不设硬性截止；未绑定段落照旧全读并在预检与结果标注段落数；越界产出只留本范围、另存为风险记录上的待归类状态，绑定生效后自动归位并保留原运行来源。
- **监测序列↔单元绑定**：多对多，绑在序列上；样本、快照、交付不绑单元，归属经序列推导；未绑定照旧按监测指标与参数代码取值。
- **准备快照与下游派生**：评估准备快照的单一 `spatialScopeRef` 改为单元引用（业务侧空间 + 工程侧工序），仍是单值；预警与处置任务的单元由准备快照派生；处置任务归集键改为「工程 + 风险输入身份 + 单元」；存量加可空单元列，留空即未绑定、不阻断、读侧明确区分未绑定与已绑定。
- **按单元启动识别（B3）**：一次可多选单元，每单元一个独立运行、各自冻结与成败；同单元已有在途运行时拒绝再发起；同单元同一时间只允许一个有效批次，旧批次作废且下游标「依据已作废」；新增只读预检，返回每个单元的可启动性、缺什么资料、将读哪些段落；缺资料的单元标为未启动并列明缺项；禁止跨范围合并候选；启动时冻结范围版本，运行按冻结值跑完。
- **识别工作项与风险记录**：工作项身份由「一个节点一个工作项」改为「一个工程工序一个工作项、内部覆盖它绑定的多个节点」，节点级检索身份与合并规则保留；风险记录同时带工程侧工序引用与泛化工序节点，工序名按冻结版本显示、查不到时显示节点 id 并标注未登记。
- **Agent 任务类型**：新增四个独立任务类型——单元建立辅助、工序绑定候选、段落绑定候选、监测序列绑定候选——各自带独立工具白名单与增量契约，九类封闭枚举扩到十三类；绑定不随清洗结果自动生效，候选进草稿由管理员采纳。

范围外：页面形态与范围条呈现（`06`）、助手对话形态与写绑单元的执行方式（`05`）、单元参数与命令契约形状（`03`）、判权单位与角色（`02`）。

## 完成判据

- 工程可以划分空间单元并录入工序，单元随之产生；工序可绑定泛化工序节点，绑定有版本与审计，改绑不改动历史与在途运行。
- 识别按单元启动：多选单元各自成运行，同单元在途拒绝再发起，只读预检能列出每个单元的可启动性与缺项，缺资料单元标未启动且不阻塞其余单元。
- 识别只读绑到该单元的段落；未绑定段落照旧全读并在预检与结果标注；越界产出另存待归类，绑定生效后自动归位并保留原运行来源。
- 评估准备快照冻结单元引用；预警与处置任务的单元由它派生；同一风险在同一空间的不同工序是不同任务；存量未关闭任务留空即未绑定且照旧按空间服务。
- 监测序列可绑多个单元；未绑定序列照旧取值；监测、预警与处置任务目录按当前单元过滤。
- 风险记录同时带工程侧工序与泛化工序节点；单元经工序取绑定节点的机理；未绑定不阻塞并标注。
- 术语表补齐「评估单元」「泛化工序」「具体工序」三个词条；`openspec validate 04-establish-evaluation-units-and-bindings --strict` 通过。

## Capabilities

### New Capabilities

无。本次不新增 capability 路径，单元、工序与三类绑定落在既有工程上下文、识别、评估与监测 capability 内。

### Modified Capabilities

- `domain/engineering-context-source-registry`：空间单元划分、工程侧工序、工序↔泛化工序绑定、段落↔单元绑定与冻结口径。
- `engineering-data/document-workspace`、`engineering-data/source-ingestion`、`data/agent-cleaning-and-partial-availability`：段落绑定的候选、草稿与采纳；按单元取绑定段落的读路径。
- `engineering-data/monitoring-workspace`、`domain/monitoring-batches-snapshots-features`：监测序列与单元的绑定及按单元取值。
- `identification/graph`、`identification/risk-candidate-validation-merge-and-acceptance`、`identification/process-model-mechanism-and-evidence-governance`、`identification/versioned-dual-index-hybrid-retrieval`：按单元启动识别、预检、工作项身份、范围冻结、跨范围禁止合并、待归类与归位。
- `risk-assessment/engine`：准备快照改单元引用、评估输入与取值的单元口径。
- `domain/warning-tasks-and-in-app-notification`、`domain/response-recommendation`、`domain/execution-forecast-feedback-and-deviation`：预警与处置任务的单元派生、归集键变更与存量口径。
- `knowledge/structured-scoring-rules-and-applicable-rule-sets`：准备投影条文里「公开 `AssessmentPreparationSnapshotV1` 的字段集合保持不变」与单值单元引用取代单值空间引用冲突，按单元引用调整。
- `domain/contract-kernel`：标准化风险记录字段契约新增工程侧工序引用；正式规则运行快照「不制造独立测点实体」的口径需要为工程侧工序与三类绑定划出边界。
- `domain/module-interfaces-events-workflows`：识别工作流阶段契约里的段集合等长约束、识别规划接口与 C33 只读端口的范围口径、评估准备入口的冻结语义。
- `identification/relationship-context-and-retrieval-agent-review`：工作项身份改造后关系检索与混合检索基线的身份派生、RI-S56 五项上下文里的工作项口径。
- `platform/unified-bounded-agent-runtime`：新增四个任务类型及其工具白名单与增量契约；必经任务失败条文改为覆盖全部已登记内嵌任务。
- `platform/workflow-package-governance`：任务类型扩到十三类后，工作流包接入条文不再写死「现有九类」，四类新任务同样经统一宿主协议登记。
- `platform/web-shell-interaction-primitives`：范围条的评估单元与本次工序选项来源。
- `web/engineering-and-knowledge-ui`、`web/identification-and-review-ui`、`web/assessment-warning-and-response-ui`：单元与工序的呈现入口、按单元过滤与缺项提示。

## 依赖与范围外

- 直接依赖：`02-unify-authorization-on-actions`（动作与判权）、`03-reshape-command-and-read-surfaces`（单元参数与六项新增命令的契约与路由、读面按单元过滤的接线、审批提交与决定）。
- 同文件改写边界：本 change 与 `03` 都改 `domain/module-interfaces-events-workflows`；`03` 改端点存废与读面归并，本 change 只改范围冻结、工作项身份与按单元取段，两份 delta 不得命中同一条 Requirement。
- 被依赖：`05-rework-assistant-workspace`（助手写绑单元）、`06-migrate-pages-to-new-paradigm`（范围条与单元工序页）、`07-accept-with-guangbai-case-package`（验收以单元维度取数）。
- 规则可用范围维持现状：`knowledge/project-rule-compilation` 无规格级改动；「绑定只决定识别取哪些机理、不作为评估门禁」的声明落在 `identification/graph` 与 `identification/process-model-mechanism-and-evidence-governance`。
- 段落可读口径：「未绑定段落」指没有任何绑定行的段落，绑到其它单元的段落只由被绑单元读取（design D-21）。
- 范围条条文归属：范围条「评估单元」与「本次工序」的候选来源条文由本 change 改写；`03` 只改停靠双页签判据与单元参数在信封与读面参数上的接线，不动候选来源条文。
- 任务类型扩充的连带登记：`AgentTaskTypeV1Schema` 扩到十三类会触及 `apps/worker/src/workflows/index.ts` 的穷尽映射（`modelPackages`）与部署侧模型步骤登记（`scripts/deployment/start.mjs` 的 `innerSteps`），本 change 一并补齐；助手侧的任务类型标签表归 `05`。
- 同批约束：2–6 必须在同一次发布里全量切换；切换前排空在途运行。
- 已知约束：业务侧空间树与授权侧空间树无外键、`versionId` 语义不同，`scopeIsCovered` 只做精确 id 加版本比较，因此单元内判定不做跨侧比较；段落绑定的强制时点不设，留待甲方资料接入后由管理员决定。
- 范围外：页面形态与旧地址移除（`06`）、助手对话与排队（`05`）、命令与读面的接口形态（`03`）、实机验收（`07`）。

## RI / RA 追踪

识别取机理的链路改为「工程工序 → 绑定的泛化工序节点 → 该节点的机理条目」，未绑定时按该工程已发布工序模型的全部机理并标注。RI-S1–RI-S6 的阶段契约与节点级检索身份不变，但工作项身份与检索身份派生需按「一个工程工序一个工作项、内部覆盖多节点」调整。评估侧 RA-S1–RA-S7 的准备快照改冻结单元引用，P/C 计算、风险矩阵映射、阈值判断、适用性元数据与规则集版本不变；规则可用范围继续按泛化工序节点在识别侧生效，不新增评估侧工序判据。

## 决策与授权依据

- 票据 13（B3 按范围启动识别）：`.scratch/simplify-risk-workflow/issues/13-b3-scope-start-identification.md`。
- 票据 20（单元的建立：空间划分与工序录入）：`.scratch/simplify-risk-workflow/issues/20-unit-establishment.md`。
- 票据 21（工程工序与泛化工序的绑定）：`.scratch/simplify-risk-workflow/issues/21-process-binding-to-generalized.md`。
- 票据 22（资料段落级范围绑定与越界归位）：`.scratch/simplify-risk-workflow/issues/22-segment-scope-binding.md`。
- 票据 23（监测与预警按单元绑定）：`.scratch/simplify-risk-workflow/issues/23-monitoring-warning-unit-binding.md`。
- 票据 12（范围三元组落地）与票据 15（迁移次序与存量口径）：`.scratch/simplify-risk-workflow/issues/12-scope-triple-landing.md`、`.scratch/simplify-risk-workflow/issues/15-migration-order.md`。
- [交接稿](../../.scratch/simplify-risk-workflow/handoff.md) §1.3、§3 切分、§6.1（段落绑定不设强制时点）、§6.4（归集键存量不拆分不重算）。
- 用户 2026-12-11 决定：单元相关六项新增命令由 `03` 定契约形状与路由，本 change 定领域语义并实现。
- 用户 2026-12-11 决定：「落在单元内」只用业务侧空间身份判定，授权侧只做可见性裁剪。
- 用户 2026-12-11 决定：三类绑定候选各新增独立任务类型（另加单元建立辅助），不扩展 `data-cleaning` 的增量契约。
- 用户 2026-12-11 决定：范围条候选来源条文由本 change 改写，`03` 不动。
- 尚需确认：无。实施前需核对的事实（存量单元列回填、处置下游五张表是否按单元收窄、检索身份派生的历史可比性）登记在 investigation 与 design。
