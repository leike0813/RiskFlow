# Verification

## 验收对象

- Change：`unify-agent-turn-budgets-and-loop-guards`，schema：`orchestrated-delivery`。
- 核验时的输入实现 HEAD 与最终 HEAD 均为 `9bc170462ead049003c6e303950b80f923ebd78a`；当时预算实现尚未提交，以以下快照固定实际产品。核验完成后用户另行授权提交并推送，本次 Git 交付包含预算实现、收口修复、规格归档及验收记录，提交身份以 Git 历史为准。
- 固定输入实现：实机发布 `cw-round2-turn-budget-v2-c22df0fddb31`；工作树摘要 `c22df0fddb31cf92c45d0d8c40e2bd1c6a0cf59196f1a140d83a25d69101bb61`。产品差异及六个新增文件与该快照一致，server/web 制品已验证，见 `evidence/finalization-checkpoint.json`。
- 收口修复后的最终产品快照：`95d34e85cf221e85bfc322aea2aa1e617beb37aa2124b7f62b78d5bf8d728af7`，由产品差异及新增产品文件摘要固定，见 `evidence/finalization-fix-checkpoint.json`。其变化限于下述 W-01 修复与对应测试。
- 验收 Agent：主会话负责最终核验、修复和结论；原生辅助 Agent Euclid（`01a1b8bb-9b2b-7a90-a7dc-bffeca05ef5e`，沿用主模型）独立只读核对工件、代码与证据。未派发第二轮验收 Agent。

## 结论

**PASS**，边界为本 change 的 12 项要求、32 个场景及 IP-00–IP-08 的源码实现、确定性验证和指定真实网络功能证据。12/12 tasks 完成；发现的 W-01 已修复并通过定向回归，没有未处理的范围内缺陷或待执行必需审计。

2026-11-08 用户确认：“核验完毕，本轮change应该可以闭合并归档了。”这覆盖本轮可见 UI 智能整理成功路径；未将助手预算详情的人工展开、真实多 turn/熔断或本地 GPU 验收记为已执行。工作区业务状态仍为待人工核对，用户对软件的验收确认不代替保存/确认业务方案。

## Requirement / Scenario / IP-ID 证据

表中测试与运行结果的命令、范围和初次失败均见 `evidence/implementation-checks.md`；本次复核复用已经完成的证据，不重复计为新增测试总数。

| Requirement / IP-ID | 全部 Scenario | 实现与可运行证据 | 结果 |
| --- | --- | --- | --- |
| 版本化硬预算与原子预留 / IP-01、02、04 | 并发动作竞争最后预算；恢复后继续累计预算；尝试换模型或扩预算；turn 主控与累计 token 兜底；正常多 loop 不消耗额外 turn | core agent-runtime 的共享预留/结算、startAgentTurn；PostgresAgentTaskAdapter；core、adapter 与 Runner 对应参数化测试 | 通过 |
| 类型化增量与确定性校验收口 / IP-01、04、05 | 可修复格式错误；候选越过冻结集合；不可修正约束失败；结构错误在原任务修正；预算不足停止 | 共享失败分类、Runner 候选校验、领域 runtime；core 分类与 Runner 修正/拒绝测试 | 通过 |
| 可修复模型候选纠错使用独立行动 / IP-02、04 | 非法模型输出后在原任务内纠错；纠错预算不足或无关后续行动 | Runner 新 action sequence/priorActionId、adapter 失败动作保留；Runner 及 adapter 纠错测试 | 通过 |
| 行动按剩余额度执行并如实记录失败消耗 / IP-01、02、03、04 | 剩余额度不足；已发生超额或解释失败 | reserveAgentTokenQuota / settleAgentTokenQuota、网关完整协议计数、Runner 失败结算；超额及未知用量测试 | 通过 |
| 失败行动恢复必须有界收口 / IP-02、04、05 | 重复领取已失败行动；恢复证据不可读；恢复已完成工具读取进度；领域拒绝候选后有界纠错 | Runner 精确 action、transcript 与 projection 恢复，adapter 事务与租约，source-ingestion 游标分页；恢复/撤权/反馈测试 | 通过 |
| 任务 turn 与模型 loop 的耐久边界 / IP-01、02、04 | 领取与恢复不增加 turn；候选打回才启动下一 turn | startAgentTurn、saveExecution CAS、Runner 状态推进；多 loop、打回与恢复测试 | 通过 |
| 同任务对话续接和有界上下文投影 / IP-01、04、06 | 打回后保留理解过程；投影后恢复 | context.ts、Runner 追加式 transcript、RI-S57 历史 assistant 与反馈；摘要、投影及恢复测试 | 通过 |
| 单 loop 生成保险丝独立于任务累计额度 / IP-01、03、04、06 | 多个正常响应允许累计较大；单请求持续生成不结束 | 网关输出/超时界限、Runner 逐 loop 额度、RI-S57 失败收口；W-01 修复及新增初次/修正回归 | 通过 |
| 重复工具无进展独立熔断 / IP-01、04 | 相同读取与交替循环；正常分页不熔断 | tool-loop-guard.ts、持久化 guardState；连续/周期/错误阈值、分页及 50 次进展 loop 测试 | 通过 |
| 结构化模型请求受本行动token额度约束 / IP-03 | 行动额度小于部署窗口；服务返回超额usage | model-gateway-runtime.ts 与 network/llamacpp gateways；请求额度及真实超额测试 | 通过 |
| 模型端点计数与生成能力如实登记 / IP-03、07 | reasoning 为输出子集；usage 不可得 | tokenAccounting、reasoning 数字归一与未知 usage 保守结算；两网关和 Runner 对应测试 | 通过 |
| 专用风险候选节点共享双控与对话续接 / IP-06 | 大任务余额与小端点生成上限；修正和失败续接 | RI-S57 专用台账、066/067 迁移、共享预算算法、历史回答/反馈与已结算重放；core、worker、真实数据库测试 | 通过 |

IP-00 的前置实现与归档检查点见 `evidence/ip-00-preflight.md`。IP-05 各领域消费者、IP-07 配置/只读展示及 IP-08 集成证据见施工图与工程记录：V1 冻结语义保留，V2 不保留累计模型/工具次数硬门限；辅助评分仍按一次评估的全量判断指标共享 2 turns / 512K，RI-S57 为 3 turns / 512K。

真实服务证据包括网络结构化输出、Embedding、stream 三能力 smoke；隔离合成 V2 资料整理 completed、加权 30585；原实例从正常可见入口发起的新 V2 整理 completed、1 turn / 1 模型 loop / 4 工具动作、加权 35554，用户已核验。原实例结果对应 source-ingestion budget v4；旧任务及结果未改写。真实任务均首轮成功，修正/熔断/恢复分支由确定性测试证明。

## 核验期修复与回归

**W-01 已解决：RI-S57 生成上限失败的原响应关联缺失。** 辅助核验用带 rawResponseRef 的假网关错误复现：失败种类和用量保留，原响应引用被 runtime outcome 丢弃。

修复 `apps/worker/src/identification/candidate-finalization/runtime.ts`、`packages/core/src/identification/candidate-finalization/{ports,service}.ts`，将已有可选原响应引用传入专用结算台账，并通过既有 BUSINESS_BLOCKED.blockerRef 返回。复用已有 turn-finished 状态停止该执行，防止恢复时把失败响应当成正常候选重放；没有新增 C02 错误字段、迁移、工具或权限。

对应 worker 和 core 既有测试文件新增参数化行为用例，覆盖 loop/task 生成限制、首次生成/修正失败、用量结算、证据引用以及再次恢复不调用模型。新增四个用例在修复前均失败；修复及恢复保护完成后：

```sh
pnpm exec vitest run apps/worker/test/identification/candidate-finalization/runtime.test.ts packages/core/test/identification/candidate-finalization.test.ts
```

**2 文件、92 项通过**（worker 17，core 75）。新增与修改代码 scoped ESLint、Prettier 通过，`git diff --check` 通过。`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck` 通过，最后改动后另运行 `NODE_OPTIONS=--max-old-space-size=16384 pnpm exec tsc -b apps/worker --pretty false` 通过。

此前完整 lint 与依赖边界检查已通过；此次修复没有新增依赖或 import，不重跑无变化的全套测试。主规格同步后全部 50 份规格校验通过，当前 change 严格校验通过，三个 delta 的要求及场景与主规格逐块一致，原有场景没有遗漏。

## 限定审计

未触发额外限定审计。独立核验已检查共享计量、V1 保留、并发预留、恢复、未知 usage 及专用节点重放；唯一发现 W-01 在同一收口轮次修复并回归，没有待执行审计。

## 后续注意事项

- 本报告中的 HEAD 与未提交快照描述核验当时的状态；后续经用户授权的提交与推送不改变上述测试证据或产品快照。
- 原实例保留用户已验收的 c22df0fddb31 发布。W-01 收口补丁经过确定性回归与类型检查，未再次部署到该实例，不宣称其已获实机人工核验。下一次恢复业务验收前需使用最终发布。
- CW-UI-0034 英文疑点及内部代码呈现属于后续 UI 优化记录，不是本预算 change 引入的预算能力缺陷；未顺带修改。
- 未执行真实多 turn 熔断、本地 llama.cpp / GPU / 禁网交付；对应功能分支有确定性测试，硬件交付另行验收。网络端点无法精确报告 usage 时仍使用保守上界，可能提前耗尽累计任务预算。
