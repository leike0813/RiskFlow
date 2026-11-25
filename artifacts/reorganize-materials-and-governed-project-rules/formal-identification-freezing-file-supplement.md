# 正式识别输入冻结接线清单补充（2026-11-11 已批准）

用户已于2026-11-11采纳本清单并授权继续实施。本补充补齐 IP-10 已批准的公共检索与正式规则消费所需的直接调用方，不新增领域能力、模型、预算、审批、依赖或迁移。

## 已核实的接缝

正式路径为 `stageIdentification → stageI1 → resolveIdentificationInputSnapshot → IdentificationGraphContextInputReader.readExact → IdentificationContextService.prepareReview/queryInputReader → C20 → 正式结果读取 → 模型上下文`。

目前 C20 可以消费 V2，但 C24 输入快照构造、持久化读取、C21 查询输入、审阅候选及模型上下文仍固定 V1。只修改已列入清单的 C21 文件，会让正式 RI 无法产生 V2 查询；若在每次查询时重新选择公共资料，还会违反新发布不得扩张旧任务的已批准约束。

## 需要补入 IP-10 的既有文件

| 文件                                                                                        | 实现动作                                                                                  |
| ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| `packages/core/src/identification/graph/service.ts`                                         | 唯一输入快照构造器接收已批准的冻结检索成员和正式规则依据；旧 V1 构造和历史解释保持。      |
| `packages/core/src/identification/graph/ports.ts`                                           | 在既有 C24 公开端口接线冻结所需的精确引用，内部不越层读取资料或规则私表。                 |
| `packages/adapters/src/identification/graph/postgres-identification-graph-adapter.ts`       | C24 登记与 C04 精确读取支持同一快照联合，并把固定引用交给 C21；不查询 latest 替换冻结值。 |
| `packages/core/test/identification/graph.test.ts`                                           | 扩展现有输入快照行为用例，验证新运行冻结及旧 V1 保持。                                    |
| `packages/adapters/test/identification/graph/postgres-identification-graph-adapter.test.ts` | 扩展真实 PG/C04 登记与读取用例，验证恢复沿同一引用及新公共版本不扩张旧运行。              |

`packages/contracts/src/workflows/index.ts` 已在 IP-01 中明确允许；输入快照及其版本联合继续在那里唯一声明。C21、候选收口、Worker、部署接线和原规则运行快照继续使用 IP-10/IP-12 已有允许集。必要的同模块导出与直接 fixture 按施工图 §7 的既有许可同步。

## 验证与边界

- 先同步 IP-10、§7 与任务 10.1/10.2 的验证清单，再实施，不修改旧迁移或历史工件。
- 运行 `pnpm exec vitest run packages/core/test/identification/graph.test.ts packages/adapters/test/identification/graph/postgres-identification-graph-adapter.test.ts packages/core/test/identification/context.test.ts apps/worker/test/identification/graph/runtime.test.ts`。
- 新运行在准备时固定公共/工程检索集合与逐范围正式规则；恢复、补搜、模型上下文和候选提交沿同一引用。公共新发布不扩张旧运行，明确撤回和解析纠错仍按当前来源门禁阻断受影响行动。
- 原五项上下文含义、V1 历史运行、C19 评分、P/C、矩阵和 Agent 任务预算保持已批准行为；不增加 Agent 复审或人工审批。
- 端口回归、真实索引/模型接线及最终 UI/业务验收分别记录，不能互相代替。

## 实施进展（2026-11-11，尚未闭环）

- 已在 contracts/workflows 唯一声明输入快照 V2 与 V1/V2 联合；V2 固定检索可见成员工件和正式规则快照，不把原件、解析或检索片段登记成新的资料版本。
- C24 构造、工作计划正文、持久化类型和 Worker I1 接入同一联合；I1 支持受控冻结端口及未就绪等待，已有快照不重新选择资料。新冻结端口的正式宿主实现仍未完成，不以端口声明代替生产接线。
- C21 已加入 V2 冻结查询、候选/审阅结果及模型上下文联合，V2 文件证据保留真实原件/解析/块定位。查询的可见范围摘要来自实际冻结点集合，后继行动和上下文读取接当前规则来源门禁；原五项含义和 V1 分支保持。
- `pnpm exec vitest run packages/core/test/identification/graph.test.ts packages/core/test/identification/context.test.ts`：2 文件、72 项通过，包含新快照和新查询输入行为；其余编制/模型和 UI 验收未执行。
- V2真实PG/C04往返及Worker旧图回归已运行；C32测试的错误嵌套修正后，最终数据库/C04、核心、Worker和正式部署10文件373项串行合并回归全部通过。默认部署测试在全仓构建通过后运行，不消费旧dist冒充新代码。
- `candidate-evidence-consumption-file-supplement.md`已获用户批准并实施；C22改用同一持久化证据/模型上下文联合，全仓`NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck`已通过。真实原件、解析与定位不转换为工程来源版本；完整必需规则经精确manifest进入原一次模型调用及原预算。
- C21/C22派生工件和模型请求已接真实C04父引用，V2缺少真实上下文工件时生成前拒绝，合并保留公共文件依据。正式I1 `governedInput.prepare`宿主实现、完整规则确定性约束及正式提交来源门禁仍未闭环。
- 1.2契约与导出完成，当前23/41；10.1/10.2 与整体功能验收保持未勾选。未提交、未归档、未启动开发服务器或修改原验收库。
