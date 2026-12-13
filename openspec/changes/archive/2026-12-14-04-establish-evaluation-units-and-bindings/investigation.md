# 调查依据

> 本文件保留规划期事实调查。2026-12-13 的产品决策覆盖票据 20–22 中原有的 Agent 候选与草稿方案，现行行为以 `proposal.md`、`design.md` 和 `specs/**` 为准。

## 1. 空间与单元

实施核对发现 `SpatialRevisionRow`、`toSpatialRevision` 和 `spatialRevisionFromCommand` 都按列读写，既没有工序顺序，也没有可扩展的整份正文。000079 给空间修订追加可空的 `process_plan`，旧修订不回填。`KnowledgeDefinitionTypeValues` 缺少工程工序种类，沿现有系统发布链扩充一种定义。

- 业务侧 `business.engineering_spatial_segments` 与 `business.engineering_spatial_segment_revisions` 定义于 `packages/adapters/src/postgres/migrations/engineering-data/deliver-engineering-context-and-source-registry/000008_engineering_context_source_registry.ts`。主表与修订行只追加，父级是版本化引用。
- 授权侧 `business.access_spatial_scopes` 与修订位于本地身份与工程授权迁移。两侧没有外键或同步触发器，`versionId` 语义不同。
- 业务侧 `scopeIsCovered` 做精确实体与版本比较，授权侧覆盖判定包含 active 后代闭包。单元内判定只能使用业务侧身份，授权侧只裁剪可见性。
- `03` 已提供 `EvaluationUnitRefV1Schema` 与 `EngineeringProcessRefV1Schema`，单元是业务侧空间引用与工程侧工序引用的组合。

## 2. 工程侧工序与绑定缺口

- 工程侧工序的实体、修订、维护命令不存在。
- 工序↔泛化工序节点、资料段落↔单元、监测序列↔单元均没有版本化绑定实现。
- 既有 `ProjectRuleScopeV1Schema` 只表达规则范围，不承载绑定的名称、来源、理由或审计。
- 资料段落现有 `source_segments.spatial_scope_refs` 存授权侧空间身份且非空，不能改写为单元归属。
- 监测序列现有单值空间列不能承担工序维度，样本、批次、快照与交付没有独立单元字段。

## 3. 冻结与运行身份

- 识别准备快照 `IdentificationPreparationSnapshotV1Schema` 在 `packages/contracts/src/workflows/index.ts` 中要求 `sourceVersionRefs` 与 `includedSourceSegmentSetRefs` 等长，原语义按全部资料版本冻结。
- 识别输入快照、计划与工作项身份在 `packages/core/src/identification/graph/service.ts` 中派生。原工作项身份为 `(projectId, workPlanRef, nodeId)`，不含单元或工程侧工序。
- 节点级检索身份由 `packages/core/src/identification/context/service.ts` 的 `baselineQueryIdFor` 与 `relationshipQueryIdFor` 派生，现有前缀和 RRF 融合需保留。
- `executionBatchId` 只参与入口身份摘要，未实现同单元在途拒绝或单一有效批次。
- 只读预检与多单元启动没有实现。

## 4. 评估、预警与监测

- `AssessmentPreparationSnapshotV1Schema` 位于 `packages/contracts/src/workflows/index.ts`，现有单值 `spatialScopeRef` 没有工序。 `business.assessment_preparation_snapshots` 同样有单值 `spatial_scope_ref` 列，同时保存完整 `snapshot_payload`。
- 输入快照不设空间列，继续引用准备快照。
- `WarningAggregationKeyV1Schema` 位于 `packages/core/src/warning/schema.ts`，第三项是空间实体标识。预警与处置任务由准备快照派生空间，任务版本只追加。
- 监测取值匹配键为「监测指标 + 参数代码」，单元不得进入匹配键。
- 现有识别、评估、预警、监测与清洗自动收口能力可复用，本 change 不改其确定性规则。

## 5. 03 的落位基础设施

- 迁移 `packages/adapters/src/postgres/migrations/platform/reshape-command-and-read-surfaces/000078_evaluation_unit_placements.ts` 建立单表 `business.evaluation_unit_placements`，主键为工程、事实种类、实体与版本，并保存业务侧空间引用与工程侧工序引用。应用角色只授 `SELECT, INSERT`。
- `packages/adapters/src/evaluation-units/unit-placement.ts` 提供：
  - `registerUnitPlacement`：首次登记，已登记且一致时幂等，不一致返回冲突且不改写。
  - `registerCommandUnitPlacement`：在命令提交同一事务登记结果引用。
  - `placedOutsideUnitPredicate` 与 `placementsOutsideUnit`：排除登记在其它单元上的事实，未登记事实可见。
- `packages/adapters/src/postgres/transaction-unit.ts` 已接入命令落位。识别、预警、看板与投影读已部分接入谓词。
- 现行结论：下游事实的单元归属只走该登记与查询。`04` 不新增通用单元列或第二张归属表。预案冻结本次单元，后续只在派生事实的同一事务内调用同一 helper。

## 6. 风险记录与追溯

- `StandardizedRiskRecordSchema` 位于 `packages/contracts/src/records/index.ts`，七项内容字段为 SSOT，现有工序字段只有 `processNodeId`。
- `business.standardized_risk_records` 保存 JSONB 记录，读取与目录查询通过 `payload->'record'->>'processNodeId'` 取工序节点。工序名查不到时会静默留空。
- 追溯读面按资料段、工序节点、机理、风险记录闭合。增加工程侧工序引用时需要同步三处 SQL 与公开读契约，历史摘要不改写。
- 000042 的 `standardized_risk_records_pk` 仅含工程和风险记录标识，原适配器冲突处理依赖这两个字段，无法追加归位版本。没有外键依赖该主键。000079 加入版本号，初始验收按局部唯一索引去重。归位按前一版本唯一，精确历史读取仍带版本。
- 待归类容器不存在。现行决定用风险记录上的状态表达，由管理员显式归位并追加版本，不做自动归位。

## 7. 原票据中已被覆盖的历史建议

- 票据 20 曾建议 Agent 辅助空间与工序建立。现行决定由项目管理员手工维护。
- 票据 21 曾建议 Agent 提出工序绑定候选、按门槛自动采纳。现行决定全部手工建立、调整和撤销，不新增置信度或门槛。
- 票据 22 曾建议清洗阶段提段落候选和单独补绑工作流。现行决定由管理员手工维护绑定，删除候选草稿、自动采纳、模型辅助补绑和补绑工作流。
- 票据 23 曾建议存量下游表补可空单元列。现行决定复用 `03` 的落位登记，不新增平行列或第二张归属表。
- 上述覆盖只改绑定维护方式和单元归属存储，不改变既有清洗、识别、评估、预警与监测业务规则。

## 8. 能力缺口

| 缺口 | 证据 | 承接 |
| --- | --- | --- |
| 工程侧工序实体与维护不存在 | 全仓无对应表与服务 | 本 change |
| 三类版本化手工绑定不存在 | 规则范围只承载规则选择 | 本 change |
| 识别按单元启动、在途与预检不存在 | 原运行只按空间批次识别 | 本 change |
| 工作项身份不含工程侧工序 | 现有身份只看 `nodeId` | 本 change |
| 识别准备不按单元冻结可读段落 | 原等长约束按全部资料版本 | 本 change |
| 风险记录无双锚点与待归类 | 记录只有 `processNodeId` | 本 change |
| 评估准备只冻结空间 | 契约与表列均单值空间 | 本 change |
| 预警归集键只有空间 | 任务版本第三项为空间实体标识 | 本 change |
| 监测序列无单元绑定 | 目录与序列只有空间 | 本 change |
| 页面实现不在本 change | 页面归 `06` | `06` |

## 9. 未决与证据边界

- 段落绑定的强制时点留待甲方资料接入后由管理员决定，本 change 不设硬性截止。
- 历史识别 `queryId` 与改造后工作项引用的比较边界需在实施前复核，历史记录不得改写。
- 平面图辅助划分空间不在本 change。
- 当前结论来自代码与迁移静态阅读，没有连库、实机渲染或正式验收。`07` 负责早期开发验证和最终正式验收。

## 10. 结论

单元保持引用组合。工程侧工序新增实体和只追加修订。三类绑定由项目管理员手工维护并追加版本。`03` 的落位登记是下游事实唯一单元归属。准备快照冻结本次单元和来源，预警、处置与反馈从冻结依据派生。识别按单元启动与预检，工作项按工程工序成项，风险记录保留双锚点，待归类归位由管理员显式提交。既有清洗和识别能力保持原契约。
