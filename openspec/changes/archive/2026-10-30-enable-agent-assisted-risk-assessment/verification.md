# Verification

## 验收对象

- Change：`enable-agent-assisted-risk-assessment`，`orchestrated-delivery`。
- 输入实现 HEAD：`b2f58afdff196558edff20b898a04eeb3dbc93b9`。
- 最终验收 HEAD：同上。用户未授权 Git 提交，本轮未提交、切分支或改写历史。
- 固定实现检查点：`/home/joshua/.local/state/riskflow/acceptance/agent-scoring-20261029/final-source-checkpoint2/`，含 142 个变更/新增文件、`tracked.patch` 和清单。它保存最终源码和原有工作区差异，不代表这些差异均属于本 change；本报告在源码冻结和必要回归完成后形成。
- 验收 Agent：主会话 Codex，负责最终规格对照、范围内修复、真实模型与可见浏览器验收；不接管既有 Orca 工作项。

## 结论

**PASS**：本 change 的 8/8 项实施任务、25 项 Requirement 和 72 个 Scenario 已完成实现与相应核验。已发布准则要求的单项判断由真实 `MiniMax-M3.1-Flash` 执行；完整评分接受后，P/C、矩阵、预警与正式入库继续由确定性模块完成。人工改判、退回补资料、新上下文重评及不重新调用模型的历史重放均有证据。

结论限定于本 change。规格中保留的处置、反馈等既有场景通过相关回归核验，不表示本轮完成真实工程的全部处置闭环、其它 change 的识别检索验收或 C38 离线实机交付。全量主规格 strict 校验存在 5 个既存失败能力，详见后文。

## 核验与修复证据

### 规格覆盖

以下按完整 Requirement 分组；每行覆盖对应 delta 中该 Requirement 下的全部 Scenario。AS-S1～AS-S10 的真实调用、组件、自动测试和浏览器证据分别标明，避免将组件检查等同于正式链路验收。

| Requirement / Scenario / IP-ID                                                                     | 实现与证据                                                                                                                    | 结果                                                                                     |
| -------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------- |
| AS-R1 按已发布逐指标准则进行判断；AS-S1/S2；IP-01/02/05                                            | contracts 唯一 rubric；core `scoring/service.ts`、既有 `evaluateScoringRule`；contracts、规则、评分与评估测试                 | 混合指标、非法档位/分数、估计权限及数值映射一致性受校验                                  |
| AS-R2 使用获准冻结证据和真实有界任务；AS-S3/S4；IP-03/04/06                                        | C04 上下文、工程数据窄读、C08 定义和生产模型步骤；来源权限/跨输入/策略错配及 Worker 失败测试；`evidence/model-responses.json` | 正文、模型及策略固定；失败不产生正式结果；四次真实任务各调用一次                         |
| AS-R3 合规自动接受与疑义人工复核；AS-S5/S6/S7；IP-03/06/07                                         | C25 评分分支、C07 决定、追加式修订、工作流恢复；浏览器评分复核测试；自动/改判/退回/补资料真实运行                             | 保留原候选；人审不能越过分数和证据要求；补资料生成新上下文                               |
| AS-R4 完整评分集驱动确定性终态；AS-S8/S9；IP-05                                                    | core 评估引擎、C25 接受证明与预测投影；真实正式记录及 `live-final-{auto,human}-replay.json`                                   | 未接受/伪造/跨输入评分被阻断；重放引用、正文、记录数及模型调用数不变；预测边界有自动测试 |
| AS-R5 可见验收记录真实模型效果；AS-S10；IP-08                                                      | `evidence/acceptance.md`、`real-model-results.json`、`model-responses.json`、`supplement-after-return.json`                   | 定性评分有正式链路；数值估计有真实模型组件证据；材料标注合成且待甲方复核                 |
| 评估工作流具有 A0 至 A9 的版本化阶段契约；无预警/预警/处置约束/反馈场景；IP-01/06                  | contracts workflows、Worker assessment graph/runtime；25 项 Worker assessment 测试及处置回归                                  | A3 等待评分；既有阶段、副作用顺序和有限反馈入口保持                                      |
| 评估子图按有限入口组合已成立的领域事实；完整评估/处置链/重评补算/反馈场景；IP-06                   | Worker assessment/risk-flow；运行时、响应生命周期和部署测试                                                                   | 既有有限入口、精确版本和旧记录保留有回归证据                                             |
| 评分判断在 A3 先于正式确定性评估完成；事件恢复场景；IP-06                                          | A3 状态及恢复事件、`resumeScoringParentV1`；真实人工批准后原运行 A9 完成                                                      | 原任务/候选/父运行匹配；接受评分后才推进正式评估                                         |
| 判断指标不要求伪造客观字段映射；定性指标发布场景；IP-02                                            | assessment-config 校验、scoring-rules 和配置兼容测试                                                                          | 无客观映射的判断规则可用；客观指标仍要求原映射                                           |
| 结构化评分规则唯一内容契约；完整/非法规则、边界求值等全部场景；IP-01/02                            | contracts records、core `scoring-rules/validation.ts`；contracts/规则测试                                                     | rubric 与版本保留；客观端点及发布语义复用既有模块                                        |
| 冲突与重叠确定性检测；检测发布、重复身份、冲突、重叠及关系归属等全部场景；IP-02                    | 同一规则校验与冲突检测；scoring-rules 回归                                                                                    | 比较完整 rubric，阈值相同不能掩盖不同判断准则                                            |
| 判断准则与客观映射使用同一规则事实源；随治理发布场景；IP-02                                        | 规则导入/验证/组装及 assessment-config 测试                                                                                   | 准则内容和精确版本贯穿发布与评估消费                                                     |
| 人工复核运行时不得越界承担 Agent 或交付界面职责；候选/校验失败/评分裁决场景；IP-01/03              | contracts、review-audit adapter；C07 和评分集验证测试                                                                         | C07 保存决定引用，评分正文与 P/C 仍归领域所有者                                          |
| 评分复核绑定精确候选及修订；逐项修订场景；IP-03/07                                                 | C25 revise-scoring、C07 联合类型、`AssessmentScoringReview`；可见改判 3→3.2                                                   | 原候选不变，修订及批准绑定精确版本与依据                                                 |
| 统一版本化 Agent 任务信封；内嵌/交互/未知策略场景；IP-01/03/06                                     | Agent contracts、任务注册、C08 现有状态机；Agent runtime 和部署回归                                                           | 登记第六类任务，冻结身份、策略及幂等契约                                                 |
| 必经 Agent 失败不得静默降级；耗尽预算/配置导入/确定性评分场景；IP-03/05/06                         | C08 硬预算、A3 失败处理、客观路径测试                                                                                         | 无切模型、默认分数或预算重置；客观计算不依赖模型                                         |
| 下游只通过稳定公共引用接入；结果族/人工审阅场景；IP-01/03/06                                       | AgentTaskPort、评分 content-artifact 结果族、C07                                                                              | 复用公共任务与审阅契约，无第二套模型运行时                                               |
| 统一运行时登记指标评分任务；生产执行场景；IP-06/08                                                 | 部署组合、生产 C05/C08 Worker、四次真实模型任务                                                                               | MiniMax、原始响应引用、资源消耗及终态可追溯                                              |
| 指标实际取值使用唯一映射和精确单位；cutoff、文档监测、判断、单位/缺值/序列失败等全部场景；IP-04/05 | core 引擎、C25、工程数据窄读及评估/来源测试                                                                                   | 判断与量测区分，缺失或非法输入不形成部分正式评分                                         |
| 结构化规则与权重确定性计算 P/C；精度/maximum/覆盖/端点/判断基础分场景；IP-05                       | 既有 Decimal 聚合、规则求值、接受集消费；core/C25 测试及真实记录                                                              | 自动 P=3.2、人工修订 P=3.68；C=1，均按冻结矩阵得到第 3 级                                |
| 预测风险状态使用冻结评分依据进行纯计算；预测重放/判断目标/不相容/无正式副作用场景；IP-05           | C25 `projectForecastRiskState`、core 评估/处置测试                                                                            | 客观变化沿用固定判断；缺少新的必要判断时明确不可计算                                     |
| 确定性评估计算链不得创建 Agent 任务；无运行时/缺事实场景；IP-05/06                                 | core 计算链和客观 A3 路径；评估/Worker 测试                                                                                   | 已有完整事实可直接计算，缺失事实不使用模型伪降级                                         |
| 未接受判断不得参与正式评估；直接调用场景；IP-03/05                                                 | C25 正式接受证明、完整性及上下文校验；50 项完整适配器回归                                                                     | 伪造、跨输入、策略错配和缺评分均被拒绝                                                   |
| 评估记录与矩阵必须解释冻结评分依据；历史、缺解释、精确分组、同页证据、矩阵独立故障场景；IP-07      | `record-read` 有界候选投影、AssessmentRecordPage、原矩阵读取；Web/浏览器回归与最终可见记录                                    | 原候选/最终分数/接受方式/证据/贡献可读；不重算历史矩阵                                   |
| 评估页面展示评分依据与人工裁决；浏览器复核场景；IP-07/08                                           | 补充资料选择、评分复核页、运行恢复、正式记录及导出；两项评分浏览器测试及真实浏览器操作                                        | 评分修订、退回、新评估和正式解释可用，等待/缺资料不冒充完成                              |

### 验证命令与结果

完整日志保留在 `/home/joshua/.local/state/riskflow/acceptance/agent-scoring-20261029/verification-checks/`。各批次存在重叠，不相加为全仓测试覆盖数。

| 命令或检查                                                                                                                        | 结果                                                                                                                                       |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| contracts、scoring-rules、assessment-config；评估/处置；来源/复核；Worker/部署的四组定向 Vitest                                   | 分别 244、150、90、445 项通过，见 `riskflow-scoring-regression-20261029-next.log`                                                          |
| 最终冻结回归批次                                                                                                                  | 23 个文件通过；另 1 个文件的非法证据候选测试失败，已修复并完成下面整文件复验；原失败日志保留                                               |
| `pnpm exec vitest run packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`                             | 最终 50/50 通过，含非法证据可修正拒绝、人审证据门禁、完整评分、重复接受及原候选解释；`riskflow-scoring-frozen-engine-confirm-20261029.log` |
| `pnpm exec vitest run apps/worker/test/assessment`                                                                                | 25 项通过，含补充证据重新冻结、等待及恢复                                                                                                  |
| `pnpm exec vitest run scripts/deployment/entrypoints.test.mjs`                                                                    | 93 项通过                                                                                                                                  |
| Web 单元测试                                                                                                                      | 139 项通过；随后对记录解释和缺证据字段完成相关 core/SSR 定向复验                                                                           |
| `pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts apps/web/test/browser/identification-review.spec.ts` | 72 项通过；测试中的业务夹具与真实模型验收证据分开记录                                                                                      |
| `pnpm test:browser apps/web/test/browser/identification-review.spec.ts -g '评分复核'`                                             | 最终 2 项通过                                                                                                                              |
| `NODE_OPTIONS=--max-old-space-size=12288 pnpm typecheck`                                                                          | 通过                                                                                                                                       |
| `NODE_OPTIONS=--max-old-space-size=12288 pnpm build`                                                                              | 最终生产构建通过；Vite 提示既有大 chunk，不影响本轮构建                                                                                    |
| 相关文件 `pnpm exec eslint …`、`pnpm exec prettier --check …`                                                                     | 通过；日志分别为 `riskflow-scoring-last-eslint-20261029.log`、`riskflow-scoring-last-format-20261029.log`                                  |
| `pnpm deps:check`                                                                                                                 | 765 模块、2839 依赖，无边界违规                                                                                                            |
| `openspec validate enable-agent-assisted-risk-assessment --strict --no-interactive`                                               | 通过；8 个 delta 已同步至主规格                                                                                                            |
| 全量主规格 strict                                                                                                                 | 42 个能力通过、5 个既存失败；未声明全仓通过                                                                                                |
| `git diff --check`                                                                                                                | 通过；HEAD 未变                                                                                                                            |
| 最终生产服务与可见浏览器                                                                                                          | API/Worker 使用最终构建重启并就绪；自动/人工正式记录再次读取通过，见 `final-services.json`、`final-service-browser-proof.json`             |

### 真实模型结果与重放

- 自动接受：模型给 `stable`、2 分；A9 完成，P=3.2、C=1、第 3 级，正式评估与预警已登记。真实模型 1 次，5269 tokens，C08 行动墙钟 3147ms。
- 人工修订：模型给 `moderate`、3 分并报告资料冲突；浏览器保存有依据的 3.2 分修订后批准，原运行恢复至 A9，P=3.68、C=1、第 3 级。真实模型 1 次，6009 tokens，行动墙钟 3742ms。
- 缺资料：模型报告证据不足；浏览器退回，旧运行正式记录为 0。对同一事件补资料并冻结新上下文后，新模型候选 `stable`、1 分，经人工接受形成新正式记录，P=2.8、C=1；旧候选与旧运行保持不变。
- 两条自动/人工正式记录重放均保持相同记录引用、正文及单行记录，模型调用数仍为 1。可见浏览器展示原始和最终分数、自动或人工接受、证据、P/C 及冻结版本。
- 四项预先固定的模型组件语义检查均满足：不完整准备归 partial、估计沉降 7～9mm、矛盾记录标记冲突、无孔压证据则不评分。数值估计是组件证据，本轮未声称其完成正式 C08 评估入库。

仓库中的具体引用与可审查结果见 [验收说明](evidence/acceptance.md) 及其链接工件。原始响应由 C04 引用追溯；仓库证据不保存凭据或模型内部思维链。

### 验收阶段修复

修复均限于已批准范围，没有新增依赖或数据库迁移：

1. 评分工件省略未定义可选字段，校验工件使用 `agent-validation` 用途；来源授权沿实际读取授权传递，监测上下文使用有界投影。
2. 同事务等待查询保留相同运行版本；C07 事件取正确 actor；恢复在父运行因果授权作用域内执行，避免子运行身份误触旧版本拒绝。
3. 同内容重复接受可读取既有工件；补充资料在 A0 重新冻结时继续传递。
4. 正式记录有界读取并展示原始候选；缺证据输出附带的占位档位/分数不成为候选评分或界面事实。
5. 人工批准不能绕过未覆盖的证据要求；短选项或证据映射错误返回稳定、可修正的候选拒绝，不作为通用工具异常。
6. 注册第六类任务、修订权限与复核导航，并同步有效规格和说明。

## 限定审计

未触发额外限定审计，无待执行的必需审计。本 change 的最终核验由主会话完成；评分接受证明、跨工程/跨输入引用、人工决定、幂等、恢复和正式入库门禁均在规格对照及相应测试范围内。

## 后续注意事项

- 合成样本待甲方复核，不代表真实工程准确率；模型在新旧资料同时存在时偏保守，可能仍要求人工处理冲突。结构和分数范围校验不能证明语义必然正确。
- 全量主规格 strict 的 5 个失败能力均含超长 Requirement：`domain/module-interfaces-events-workflows`、`knowledge/structured-scoring-rules-and-applicable-rule-sets`、`risk-assessment/engine` 在基线 HEAD 已存在；`platform/http-command-query-sse-shell`、`web/identification-and-review-ui` 来自本轮开始前的工作区改动。未扩大范围修复。
- 独立 Embedding 未参与本轮精确正文评分通路；其它 change 的识别检索阻断、完整处置反馈及 C38 离线实机验收保持各自状态。本 change 已验证并同步主规格，仍保留在活动目录供审查，未归档或提交 Git。
