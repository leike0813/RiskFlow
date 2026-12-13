# 执行任务

```mermaid
flowchart TB
  G1["1 契约：工程侧工序与单元语义"] --> G2["2 契约：三类手工版本化绑定"]
  G2 --> G3["3 契约：风险记录双锚点与待归类"]
  G3 --> G4["4 契约：识别准备与工作项身份"]
  G4 --> G5["5 契约：评估准备冻结单元"]
  G1 --> G6["6 迁移"]
  G2 --> G6
  G6 --> G7["7 工序与绑定手工维护"]
  G3 --> G8
  G4 --> G8
  G6 --> G8["8 识别读段、机理与合并"]
  G4 --> G9
  G6 --> G9["9 B3、在途闸门与预检"]
  G5 --> G10
  G6 --> G10["10 预警、处置与评估派生"]
  G6 --> G11["11 监测序列绑定与取值"]
  G2 --> G12["12 复用 03 落位登记与查询"]
  G6 --> G12
  G1 --> G13A["13.1 工序与绑定命令装配"]
  G2 --> G13A
  G6 --> G13A
  G7 --> G13A
  G4 --> G13B["13.2 B3 与预检装配"]
  G8 --> G13B
  G9 --> G13B
  G8 --> G13C["13.3 下游读与命令装配"]
  G10 --> G13C
  G11 --> G13C
  G12 --> G13C
  G13A --> G14A["14.1 范围、工序与绑定切片"]
  G13B --> G14B["14.2 B3、预检与风险记录切片"]
  G13C --> G14C["14.3 评估、预警与监测切片"]
  G14A --> G15["15 整合与严格校验"]
  G14B --> G15
  G14C --> G15
```

契约层共享 `packages/contracts/src/**`，由同一负责人按 1 → 2 → 3 → 4 → 5 串行写入。各段依赖的契约与迁移可用后，core、adapters、worker 分开施工。任务 13 的各段含生产组合根真实注入，公用文件串行改。沿用已交付的契约和落位实现，主规格和历史列不改写。

## 1. 契约：工程侧工序与单元语义

- [x] 1.1 按 IP-01 新增工程侧工序主身份与只追加修订契约（工程级／空间内私有归属、自由名称、系统发布的 `engineering-process-kind` 种类引用、状态、生效期、审计），空间修订增加工序顺序引用及按工序登记的资料缺项（D-12）；评估单元继续只由 `03` 的业务侧空间引用与 `EngineeringProcessRefV1` 组合，不建实体、不设版本；验证 `pnpm exec vitest run packages/contracts/test/unit-parameter.test.ts packages/contracts/test/contract-kernel.test.ts packages/core/test/engineering-data` 与 `pnpm typecheck`。

## 2. 契约：三类手工版本化绑定

- [x] 2.1 按 IP-02 新增工序↔泛化工序、资料段落↔单元、监测序列↔单元三类绑定契约，均支持项目管理员手工建立、调整、撤销，按追加版本、状态、操作者、理由、时间与审计表达。读取契约明确“每个稳定关系取最新修订，最新为撤销即未绑定”，不回退旧修订。工序绑定保存精确节点和精确工序模型发布；不改 `AgentTaskTypeV1Schema`，不新增候选、草稿、置信度、自动采纳或模型辅助字段；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts packages/contracts/test/unit-parameter.test.ts` 与 `pnpm typecheck`。

## 3. 契约：风险记录双锚点与待归类

- [x] 3.1 按 IP-03 为标准化风险记录信封新增工程侧工序引用、泛化工序节点、待归类状态和显式归位版本字段，保持七项内容字段 SSOT 唯一；工序名按冻结发布解析的读字段一并声明；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts` 与 `pnpm typecheck`。

## 4. 契约：识别准备与工作项身份

- [x] 4.1 按 IP-04 为识别准备快照新增本单元可读段落清单，`sourceVersionRefs` 与 `includedSourceSegmentSetRefs` 只覆盖本单元有可读段落的资料版本并在该范围内等长；计划与输入快照身份纳入单元，工作项身份改为 `(projectId, workPlanRef, engineeringProcessRef)`；C15 清洗准备、节点级检索身份和既有准备快照形状不变；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts` 与 `pnpm typecheck`。

## 5. 契约：评估准备冻结单元

- [x] 5.1 按 IP-07 让 `AssessmentPreparationSnapshotV1` 在本次快照 payload 中冻结单值单元引用，命令载荷复用 `03` 的 `unit`；既有 `spatial_scope_ref` 列保留供历史读取且新快照空间投影取单元的业务侧空间引用，不新增通用单元列；准备投影仍只含既有六字段；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts packages/contracts/test/unit-parameter.test.ts` 与 `pnpm typecheck`。

## 6. 迁移

- [x] 6.1 按 IP-15 新增迁移 `packages/adapters/src/postgres/migrations/engineering-data/establish-evaluation-units-and-bindings/*.ts`：工程侧工序主表与只追加修订表、三类手工绑定表。编号取实施时全局下一可用序号，避让 `03` 的 `000078`。GRANT 写在同一迁移。更新未关闭任务唯一索引以区分同空间不同单元，在空间修订追加可空 `process_plan jsonb`，不给风险记录、评估准备、预警、处置任务、预测、执行、反馈或偏差表新增通用单元列；验证 `pnpm exec vitest run packages/adapters/test/engineering-data packages/adapters/test/postgres` 与 `pnpm deps:check`。

## 7. 工序与绑定手工维护

- [x] 7.1 按 IP-12 在 `packages/core/src/engineering-data/context-source/**` 与新增绑定领域模块实现工序维护和三类绑定建立、调整、撤销。项目管理员有权，操作员只读；调整与撤销追加版本并写审计；当前查询取最新修订，撤销修订不参与读取；跨侧空间只做可见性裁剪；不读取或创建绑定候选；验证 `pnpm exec vitest run packages/core/test/engineering-data` 与 `pnpm typecheck`。
- [x] 7.2 按 IP-15、IP-16 为工序与三类绑定补持久化适配器，提供首道工序所需的已发布种类分页读取，保持权限复验、事务、审计、历史版本与有界读；验证 `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts`。

## 8. 识别读段、机理与单元合并

- [x] 8.1 按 IP-06、IP-13 实现按手工工序绑定取机理和全未绑回退（取该工程已发布工序模型全部机理并标注，退役节点待复核且不解除不阻塞）；按冻结清单读本单元可读段落，绑到其它单元的段落不读；节点级检索身份与 RRF 不变；合并只在同一单元；验证 `pnpm exec vitest run packages/core/test/identification packages/core/test/identification-knowledge.test.ts apps/worker/test/identification packages/adapters/test/retrieval`。
- [x] 8.2 按 IP-03、IP-16 在识别适配器读写双锚点、待归类与管理员的显式归位命令。归位通过追加风险记录新版本并保留原运行来源，不自动归位；记录表只授 `SELECT, INSERT`；验证 `pnpm exec vitest run packages/adapters/test/identification packages/core/test/identification`。

## 9. B3、在途闸门与预检

- [x] 9.1 按 IP-05、IP-13、IP-17 按 03 D-17 支持一次多选，逐单元独立运行、各自冻结与成败；同单元在途拒绝；同单元单一有效批次，旧批次作废后下游标「依据已作废」；只读预检返回每单元可启动性、缺项、将读段落数与未绑定段落数且不创建业务事实；无可读段落或已有段落但仍有登记缺项的单元不产生准备快照；验证 `pnpm exec vitest run apps/worker/test/identification packages/core/test/identification apps/api/test/http-shell.test.ts`。

## 10. 预警、处置与评估派生

- [x] 10.1 按 IP-08、IP-10、IP-14 将 `WarningAggregationKeyV1Schema` 第三项改为单元引用，预警与处置任务的单元从评估准备快照派生并在同一事务复用 `registerUnitPlacement`；目录按单元查询复用落位谓词，未登记存量事实照旧可见；存量归集键不拆分不重算，关闭语义不变；验证 `pnpm exec vitest run packages/core/test/warning packages/adapters/test/warning packages/adapters/test/recommendation packages/adapters/test/response-lifecycle`。
- [x] 10.2 按 IP-07、IP-16 在评估准备读写中冻结与复验单元，评估读面先裁剪可见性再过滤；不新增通用单元列；存量准备按原空间字段读取；验证 `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts packages/adapters/test/risk-assessment packages/adapters/test/scoring-rules`。

## 11. 监测序列绑定与取值

- [x] 11.1 按 IP-09、IP-14 实现监测序列与评估单元的手工多对多绑定、调整、撤销和目录按单元过滤。一个序列可同时绑定多个单元，目录、看板监测来源与取值用当前有效绑定直接判定成员关系，并替换 `03` 的临时单值落位条件，不能与落位求交。取值匹配键仍为「监测指标 + 参数代码」，未绑定序列照旧参与；样本、快照与交付不绑单元，既有空间列不改；验证 `pnpm exec vitest run packages/core/test/engineering-data packages/adapters/test/engineering-data/monitoring`。

## 12. 复用 03 落位登记与查询

- [x] 12.1 按 IP-10 接入 `registerCommandUnitPlacement`、`registerUnitPlacement`、`placedOutsideUnitPredicate` 与 `placementsOutsideUnit`：首次命令登记、一致幂等、冲突不改写、未登记可见、单元缺省全部。该落位只用于命令产生事实，不替代三类多对多来源绑定，监测目录必须移除其临时单值条件。下游事实的单元取冻结依据，不建立第二张归属表或平行可写字段；验证落位与冲突测试、`pnpm exec vitest run packages/adapters/test/postgres packages/adapters/test/identification packages/adapters/test/warning`。

## 13. 命令与运行装配

- [x] 13.1 按 IP-17 在 `apps/api/src/http.ts` 与 `apps/api/src/app.ts` 装配工序维护和三类手工绑定命令/读面。前置是任务 1、2、6、7 的对应切片可用，不等待识别、评估、预警和监测任务。端口未注入即不注册，系统路由不带 `unit`；验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts` 与 `pnpm typecheck`。
- [x] 13.2 按 IP-05、IP-17 在 `apps/api/**` 与 `apps/worker/src/risk-flow/**` 装配 B3 启动、只读预检、在途拒绝和批次处理。前置是任务 4、8、9 的对应契约与运行逻辑可用，不等待任务 10～12；验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts apps/worker/test/identification/**`。
- [x] 13.3 按 IP-07、IP-08、IP-09、IP-10、IP-17 装配评估、预警、处置与监测的单元读参数和运行编排。前置是任务 8、10、11、12 的对应部分，按目录分别交接，不等待其它切片；验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts packages/adapters/test/warning packages/adapters/test/risk-assessment packages/adapters/test/engineering-data/monitoring`。

## 14. 分段供给 06 与页面规格交接

- [x] 14.1 按 IP-11、IP-18 向 `06` 交付范围条、工序与绑定读字段及 OpenAPI。`apps/web/src/app/scopeOptions.ts` 锁定由 `06` 使用这些读字段接入，`04` 不修改该文件。`06` 按本 change 已有的「范围条的评估单元与本次工序选项必须来自既有读面」「范围条必须是界面上下文的唯一常驻入口」「工程空间工序上下文必须原子切换」和「PJ-R6 评估单元必须以文字字段辨认并可直接设为当前范围」实现页面，无需另补同义 delta。此切片只依赖任务 1、2、13.1，可独立交接；验证契约和 OpenAPI。
- [x] 14.2 按 IP-11、IP-18 向 `06` 交付 B3 预检与风险记录双锚点读字段。`06` 按本 change 已有的「识别单元预检必须按单元呈现可启动性、缺项与段落数」「风险记录详情与识别结果必须按冻结版本显示工序名并标注未绑定工序」「风险记录列表与详情必须呈现识别侧记录事实」实现页面，无需另补同义 delta。此切片只依赖任务 3、4、8、9、13.2，可独立交接；验证契约和读面。
- [x] 14.3 按 IP-11、IP-18 向 `06` 交付评估、预警、处置与监测的单元读字段。`06` 按本 change 已有的「预警与处置任务必须呈现单元引用并区分未绑定与已绑定」实现页面，无需另补同义 delta。此切片只依赖任务 8、10、11、12、13.3，可独立交接；验证契约和读面。

## 15. 整合与严格校验

- [x] 15.1 按 IP-19 核对实现、剩余 delta、`design.md` D-01～D-22 与 `tasks.md` 一致，确认无新增 Agent 绑定任务、无候选草稿、无自动采纳、无第二套可写单元归属、无通用单元列、无 `000078` 编号复用；运行 `pnpm typecheck`、`pnpm lint`、`pnpm test`、`pnpm build` 与 `openspec validate 04-establish-evaluation-units-and-bindings --strict --no-interactive`。

- [x] 15.2 将各段实际验证结果、交付给 06 的接口与剩余限制记入 `delivery.md`，按完成判据核对后更新本项。

## 续做入口

后续页面按 `delivery.md` 的读写契约接入，实机与正式验收分别归 `06` 和 `07`。
