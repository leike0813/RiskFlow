# 执行任务

```mermaid
flowchart TB
  G1["1 契约：工程侧工序与单元语义"] --> G2["2 契约：三类绑定与任务类型"]
  G2 --> G3["3 契约：风险记录双锚点与待归类"]
  G3 --> G4["4 契约：识别准备快照与工作项身份"]
  G4 --> G5["5 契约：评估准备快照改单元引用"]
  G1 --> G6["6 迁移与可空单元列"]
  G2 --> G6
  G3 --> G6
  G4 --> G6
  G5 --> G6
  G6 --> G7["7 工序维护与绑定采纳服务"]
  G2 --> G7
  G6 --> G8["8 识别侧取机理、读段与合并收窄"]
  G3 --> G8
  G4 --> G8
  G8 --> G9["9 按单元启动、在途闸门与预检"]
  G6 --> G10["10 预警与处置归集按单元"]
  G5 --> G10
  G6 --> G11["11 监测序列绑定与取值"]
  G2 --> G11
  G7 --> G12["12 绑定候选任务与存量补绑"]
  G9 --> G13["13 端口装配与路由条目"]
  G7 --> G13
  G10 --> G14["14 范围条与界面呈现"]
  G11 --> G14
  G13 --> G14
  G13 --> G15["15 整合与交付"]
  G14 --> G15
```

契约层五组共享 `packages/contracts/src/engineering-workspace/**`、`packages/contracts/src/ports/index.ts`、`packages/contracts/src/workflows/index.ts`、`packages/contracts/src/records/index.ts`，由同一负责人按 1 → 2 → 3 → 4 → 5 串行写入。core、adapters、worker 与 web 各组在对应契约与迁移冻结后并行，写入范围互不重叠（`packages/core/src/**`、`packages/adapters/src/**`、`apps/worker/src/**`、`apps/web/src/**` 各自独立）；IP-16 的适配器读写按识别、预警、监测三个目录分配给第 8、10、11 组。

## 1. 契约：工程侧工序与单元语义

- [ ] 1.1 按 IP-01 在 `packages/contracts/src/engineering-workspace/**` 新增工程侧工序契约（主表身份 + 只追加修订：工程级／空间内私有归属、自由名称、版本化工序种类引用、状态、生效期、审计列），空间修订新增工序引用列表及其顺序，并写明评估单元只由业务侧空间引用与工程侧工序引用组合表达、不建实体不设版本；工序种类不复用泛化工序节点的 `processKind`；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts packages/core/test/engineering-data` 与 `pnpm typecheck`。

## 2. 契约：三类绑定、候选草稿与任务类型扩充

- [ ] 2.1 按 IP-02 新增三类绑定契约（工序↔泛化工序节点、段落↔单元、监测序列↔单元；多对多、修订号、来源、依据、置信度、状态 `active`／`inactive`／`pending-review`）与候选草稿及采纳／撤销契约，`AgentTaskTypeV1Schema` 扩到十三类并为四类新任务登记工具白名单、增量契约与结果族；不复用 `ProjectRuleScopeV1`、不改规则可用范围、九类既有任务类型与白名单判定顺序不变；并补 `apps/worker/src/workflows/index.ts` 的 `modelPackages` 四项与提示词模块、`scripts/deployment/start.mjs` 的 `innerSteps` 模型步骤登记；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts packages/core/test/agent-runtime packages/adapters/test/agent-runtime` 与 `pnpm typecheck`。

## 3. 契约：风险记录双锚点与待归类

- [ ] 3.1 按 IP-03 在 `packages/contracts/src/records/index.ts` 为标准化风险记录信封新增工程侧工序引用与待归类状态，保持七字段 SSOT 唯一、正式规则运行快照仍由唯一契约声明；验证 `pnpm exec vitest run packages/contracts/test/contract-kernel.test.ts` 与 `pnpm typecheck`。

## 4. 契约：识别准备快照与工作项身份

- [ ] 4.1 按 IP-04 在 `packages/contracts/src/workflows/index.ts` 与 `packages/contracts/src/ports/index.ts` 为识别准备快照新增冻结项「本单元可读段落清单」（绑定段落 + 冻结时点无绑定行段落），按 design D-21 修订等长约束（两数组只覆盖本单元有可读段落的资料版本），计划与输入快照身份派生纳入单元引用，工作项身份键改为 `(projectId, workPlanRef, engineeringProcessRef)`；C15 清洗准备的等长约束与历史准备快照形状不变；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts` 与 `pnpm typecheck`。

## 5. 契约：评估准备快照改单元引用

- [ ] 5.1 按 IP-07 把评估准备快照的单值空间引用改为单值单元引用（契约与命令载荷两处一起改），准备投影仍只含六字段、公开快照字段集合除单元引用取代空间引用外不变；P/C、矩阵、阈值与规则集版本不改；验证 `pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts` 与 `pnpm typecheck`。

## 6. 迁移与可空单元列

- [ ] 6.1 按 IP-15 新增迁移 `packages/adapters/src/postgres/migrations/<domain>/establish-evaluation-units-and-bindings/*.ts`：工程侧工序主表 + 修订表、三类绑定表、候选草稿表，以及评估准备快照、预警记录、处置任务与版本、风险记录的可空单元列；GRANT 写在同一迁移文件内，序号取实施时全局下一个可用序号，只追加、不改写历史行与既有列；验证 `pnpm exec vitest run packages/adapters/test/engineering-data packages/adapters/test/agent-runtime` 与 `pnpm deps:check`。

## 7. 工序维护与绑定采纳服务

- [ ] 7.1 按 IP-12 在 `packages/core/src/engineering-data/context-source/**` 与新增绑定领域模块实现工序录入与维护（项目管理员增删改、操作员只读、仅在无记录且无在途运行时可删除）、三类绑定的业务校验与采纳／撤销、候选草稿仅管理员可见、跨侧判定不做比较；工序绑定的自动采纳门槛默认关闭；验证 `pnpm exec vitest run packages/core/test/engineering-data` 与 `pnpm typecheck`。
- [ ] 7.2 按 IP-15、IP-16 为工序与三类绑定补持久化适配器：只追加修订行、绑定行带版本与审计、撤销追加新版本并保留历史，保持既有授权复验、脱敏两态与游标上界；验证 `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts`。

## 8. 识别侧取机理、读段与合并收窄

- [ ] 8.1 按 IP-06、IP-13 在 `packages/core/src/identification/**` 与 `apps/worker/src/identification/graph/**` 实现「工程工序 → 绑定节点 → 机理条目」取链路与全未绑定回退（取该工程已发布工序模型的全部机理并标注，退役节点标待复核且不解除不阻塞）、按单元可读段落读段（绑到其它单元的段落不读、未绑定段落数在预检与结果标注）、节点级检索身份前缀不变且按节点分别派生与分别形成上下文、合并只在同一单元范围内、追溯按单元收窄；规则可用范围仍按泛化工序节点生效且不作评估门禁；验证 `pnpm exec vitest run packages/core/test/identification packages/core/test/identification-knowledge.test.ts apps/worker/test/identification packages/adapters/test/retrieval`。
- [ ] 8.2 按 IP-03、IP-16 在 `packages/adapters/src/identification/**` 写入与读出双锚点（工程侧工序 + 泛化工序节点）、待归类状态与绑定生效后的归位（追加新版本行并保留原运行来源）、按单元读段；记录表只授 `SELECT, INSERT`、不改写历史记录行；验证 `pnpm exec vitest run packages/adapters/test/identification packages/core/test/identification`。

## 9. 按单元启动、在途闸门与预检

- [ ] 9.1 按 IP-05、IP-13、IP-17 实现一次多选单元、每单元一个独立运行（各自冻结准备快照与输入快照、各自成败）、同单元在途拒绝再发起、同单元同一时间一个有效批次且旧批次作废并让下游标「依据已作废」、只读预检返回每单元可启动性／缺项／将读段落数／未绑定段落数且不创建任何业务事实；无可读段落的单元在预检标未启动且不产生准备快照；入口身份摘要的既有组成与历史运行行不改；验证 `pnpm exec vitest run apps/worker/test/identification packages/core/test/identification apps/api/test/http-shell.test.ts`。

## 10. 预警与处置归集按单元

- [ ] 10.1 按 IP-08、IP-14 把 `WarningAggregationKeyV1Schema` 第三项由空间实体标识改为单元引用（归集键为「工程 + 风险输入身份 + 单元」），预警与处置任务的单元由准备快照派生（空间列继续派生、工序作为新字段），预警目录与任务目录按单元过滤且存量未绑定照旧可见，预测、执行与反馈阶段继承已冻结的单元引用；存量归集键不拆分不重算、任务版本追加与关闭语义不变、五张处置下游表的空间两列不改；验证 `pnpm exec vitest run packages/core/test/warning packages/adapters/test/warning packages/adapters/test/recommendation packages/adapters/test/response-lifecycle`。
- [ ] 10.2 按 IP-07、IP-16 让评估准备快照读写带单元列（加可空单元列并保留原空间列供历史行只读）、评估入口绑定精确独立准备时匹配单元、评估侧单元过滤先裁剪可见性且下游单元事实只来自准备快照；存量留空即未绑定且不阻断、读侧区分未绑定与已绑定；验证 `pnpm exec vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts packages/adapters/test/risk-assessment packages/adapters/test/scoring-rules`。

## 11. 监测序列绑定与取值

- [ ] 11.1 按 IP-09、IP-14 在 `packages/core/src/engineering-data/monitoring/**` 与对应适配器实现序列与单元的多对多绑定、目录按单元过滤（先裁剪可见性再与单元条件取交集、未绑定序列照旧可见）、取值按序列归属解析单元且匹配键不变；样本、快照与交付不绑单元，测点不落库，序列既有单值空间列不改；验证 `pnpm exec vitest run packages/core/test/engineering-data packages/adapters/test/engineering-data/monitoring`。

## 12. 绑定候选任务与存量补绑

- [ ] 12.1 按 IP-10 让资料理解阶段可派生独立的段落绑定候选任务（候选只进草稿、不并入自动收口），存量资料补绑工作流复用同一套候选、草稿与采纳机制并顺带触发待归类归位；清洗增量契约不扩展、清洗结果自动生效不产生绑定效力；验证 `pnpm exec vitest run packages/core/test/engineering-data packages/adapters/test/engineering-data packages/core/test/agent-runtime`。

## 13. 端口装配与路由条目

- [ ] 13.1 按 IP-17 在 `apps/api/src/http.ts`、`apps/api/src/app.ts` 与 `apps/worker/src/**` 装配六项单元相关命令与工序／绑定读面的端口与路由条目（沿用 `03` 的动作声明形状与闭合目录）、按单元启动识别的运行编排；激活判定与 OpenAPI 同源、系统路由不带 `unit`、端口未注入即不注册；验证 `pnpm exec vitest run apps/api/test/http-shell.test.ts` 与 `pnpm build`。

## 14. 范围条与界面呈现

- [ ] 14.1 按 IP-11、IP-18 把范围条的评估单元与本次工序候选改接业务侧空间与工程侧工序读面（范围条仍是唯一常驻入口、切换原子），识别单元预检按单元呈现可启动性／缺项／段落数，风险记录详情与识别结果按冻结版本显示工序名并标注未绑定工序，预警与处置任务呈现单元引用并区分未绑定与已绑定，承载页按空间＋工序辨认单元并可设为当前范围；页面形态与信息架构不改（归 `06`），`ID-R2` 工序模型页保持只读；验证 `pnpm exec vitest run apps/web/test` 与 `pnpm build`。

## 15. 整合与交付

- [ ] 15.1 按 IP-19 核对实现与 25 份 delta、79 条 Requirement 一致，确认无第二套单元表达、无跨侧空间标识比较、无「未绑定即未绑本单元」的读法、delta 之外无规格改动，并跑全量验证 `pnpm typecheck && pnpm lint && pnpm test && pnpm build && openspec validate 04-establish-evaluation-units-and-bindings --strict --no-interactive`。
- [ ] 15.2 根据实际执行结果完成 delivery.md，核对本次完成判据及必要验证，再更新本项状态。

## 续做入口

当前下一步：任务 1.1（工程侧工序与单元语义契约）。前置条件是 `01`、`02`、`03` 已实现并归档（`03` 提供单元参数契约、六项单元相关命令的契约与路由条目、动作声明形状）。实施前先核对 `design.md` D-21 的「未绑定段落」口径与 `implementation-plan.md` §7 的升级条件（历史 `queryId` 与工作项引用的可比性、五张处置下游表是否按单元收窄、迁移序号与 `03` 的审批表迁移的先后）。相关入口：`openspec/changes/04-establish-evaluation-units-and-bindings/implementation-plan.md`（IP-01～IP-19）、`openspec/changes/04-establish-evaluation-units-and-bindings/specs/**`、`openspec instructions apply --change 04-establish-evaluation-units-and-bindings --json`。
