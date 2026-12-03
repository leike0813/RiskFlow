# 分项阻断与评分依据验收

## 验收对象

- Change 为 `limit-workflow-blocking-to-affected-results`。
- 输入实现及最终验收的 Git HEAD 均为 `e08cfddd4d82be918d9ed47513def25ffd5f63b4`。本次实现位于未提交的工作树中。固定已验代码与项目约束的命令为 `git diff --binary HEAD -- AGENTS.md apps packages scripts | sha256sum`，摘要为 `a60ac6627dbc98c88cca53976f7478727b95e358a7083129530f85b9f1bd5bf1`。
- Codex 主会话核验，Turing 在独立数据库 `rf_a1_j3kjsq` 执行三例实机复验。

## 结论

**PASS**。分项等待、已完成结果的读取、受影响风险的定向续算，以及按冻结依据评分并生成预警，均已取得对应证据。三例合成验收使用已正式发布的规则与阈值。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 验证入口或证据 | 观察结果 |
|---|---|---|
| 按风险与动作收口，空间修订与规则用途，IP-01 | 工程规则领域和部署组合测试；独立 B01 区段修订 3、4 使用工程规则修订 12 | 同一区段能按用途取得发布，签认仍按对象与版本冻结。部署组合回归 89 项通过。 |
| 混合批次缺必要指标，IP-02、IP-03 | `apps/worker/test/{assessment,risk-flow}/runtime.test.ts`；实机首例的启动、续办及父子回执 | 缺项产生具体原因，混合批次保留九条可完成结果。仅所选子项接纳补充。子图 34 项、父图 70 项通过。 |
| 受限来源，IP-04 | `/tmp/rf-ip04-b01-APmgG8La/ip04-evidence.json`、`/tmp/rf-ip04-{registry-full,revoke}.log` | 三条风险各走显式与自动准备，六次均通过 A2。来源注册回归 50 项通过，另有定向撤权验证。 |
| 分项展示，部分结果可用，IP-05 | `/tmp/riskflow-ip05-consolidated-browser.log`、`/tmp/riskflow-ip05-db-final.log` | Chromium 两例和数据库分页三例通过，界面区分已有结果、缺项等待及预警待判定。 |
| 按风险收口，独立合成场景，IP-06 | 独立副本 `a1-synthetic-j3KJSq/ip06-c19-c25-lDh3kcRt/acceptance-receipt.json` 与每例原始读取回执 | 三份正式评估，九条监测预警。P/C 分别为 3.6/6、4.2/8、2.4/4，均为 3 级。首例补充后沿原父子运行从等待到 A9。 |
| 使用已裁决的精确规则，IP-07 | `packages/core/test/scoring-rules/scoring-rules.test.ts`、评分规则 PostgreSQL 适配器测试 | 同名规则的新旧版本有多项冲突时，逐关系应用已批准的保留方和排除方，未决关系保留阻断。核心 44 项、数据库 33 项通过。 |
| 仅对入选成员评分，IP-08 | `packages/core/test/risk-assessment/engine.test.ts`、`packages/adapters/test/risk-assessment/postgres-risk-assessment-engine.test.ts`、三例 `15-scoring-basis.json` | 客观取值、辅助评分准备与接纳、正式评分及预测使用同一入选清单。未入选规则不参与，缺少必需成员无法形成正式分值。核心 30 项、数据库 53 项通过。三例冻结与实评的发布、规则和版本双向一致。 |

验收中修复了两处规则选用缺陷。组装时曾使用与冲突决定登记时不同的键，评分时曾遍历整个发布。修复前的实际回执保存在同一副本的 `ip06-final-M5xtQ8bB/frozen-vs-scored.json`。本轮四组 Vitest 回归合计 160 项，日志为 `/tmp/rf-ip{07,08}-{core,adapter}.log`。`node_modules/.bin/tsc -b --pretty false`、变更代码的 ESLint、Prettier 及 `git diff --check` 均通过。

## 限定审计

Meitner 核验了来源权限、冻结事务及父子运行状态。发现多份候选发布会扩大等待范围，补充冻结失败会丢失上游可重试性。修复后仅该风险等待选择，撤权保留拒绝结果，可重试失败能用同键重试成功。证据见 `/tmp/rf-limited-audit-{assessment,bind}.log`。

## 后续注意事项

变更与界面主规格均通过 OpenSpec 严格校验。评估引擎主规格通过普通校验，严格校验仍报告两条既有的说明文字超过 500 字符，分别位于指标取值和 P/C 计算要求。与基线比对，这两段文字无变化。

三例在 A7 读取措施候选失败，跳过可选处置建议。本次结论覆盖评分、监测预警与定向续算。合成数据的工程适用性、现役库和旧库恢复均在此次功能验收范围之外。
