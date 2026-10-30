# Verification

## 验收对象

- Change：`fix-visible-functional-acceptance-regressions`。
- 输入实现 HEAD、最终验收 HEAD：均为 `b2f58afdff196558edff20b898a04eeb3dbc93b9`；用户未授权 Git 提交，最终产品是该基线加本 change 未提交改动，不宣称 HEAD 已包含修复。
- 固定产品快照：`/home/joshua/.local/state/riskflow/acceptance/ui-visible-final-20261029/` 中的 `workspace.patch`、`AssessmentSourceFields.tsx`、000061 源文件、真实 runtime/web 制品、`manifest.json` 与 `provenance.json`。最终服务器制品 SHA-256 为 `d38ee657bf994e2daab0a10b73fb842f798ff24de086232efbf42afe69873f0f`，Web 为 `64c8774d15ff48dc5eb75161cec299c30821b88ca32e586d5154574408556f75`。
- 验收 Agent：本次主对话 Codex，负责设计、实施、集成、现场操作及最终核验；两名只读 scout 分别调查资料接缝及备份授权，不承担写入交接。
- 现场：当前桌面 DISPLAY=:0 的可见 Chrome，`https://localhost:19444`；19443/19444 API 和 Worker 同版，数据库 000061。

## 结论

**PASS**。边界为本 change 的六项原回归、资料字段初评/重评接线、实际初评评分、运行登记展示及合成宿主的正式逻辑备份/隔离恢复。原失败、新终态和历史记录均保留；没有以运行创建回执、历史成功或保护副本冒充新功能成功。

本结论不代替甲方业务输入审核、正式 TLS 信任或 C38 跨 VM/GPU 验收，也不声称运行了全仓测试。主规格同步与归档只改变文档，不改变本次固定产品。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| RGR-DP-01/S01/S02；IP-01 | C25 engine、deployment entrypoints 现有测试；原可见 `07-assessment-entry.json`；新运行 200 | 当前工程取父 riskFlow 图及 retry；多工程隔离、缺绑定拒绝；实际启动通过 |
| RGR-01/S01/S02/S03；IP-02 | workflow adapter/projection、core workflow 和迁移测试；原 `03-historical-trace.json` | 新查询冻结精确边；不同历史摘要可读，当前撤权/跨工程/溢出拒绝；新边不进入原查询，旧查询及同身份重放保留；实机返回 3 条已存在边 |
| RGR-02/S04/S05、RGR-UI-01/S01；IP-03 | C33 contract/read、API 与 identification-review 浏览器测试；原 `02-risk-evidence.json` | 12 项登记证据直接返回；无工程目录/无关段集扫描；抽屉仍走正式证据权限 |
| RGR-03/S06/S07、RGR-UI-03/S03；IP-04 | C33 read 与 identification-review；原 `01-completed-run.json` | 完成态无当前等待，8 项历史复核引用保留；真实 waiting 路径保持 |
| RGR-WR-01/S01/S02；IP-05 | warning lifecycle、assessment-warning-response；原 `05-acknowledged-warning.json` | 已确认动作业务不可用；无权不被业务状态覆盖；原确认不变，无二次确认 |
| RGR-UI-02/S02；IP-06 | RiskTraceSection 和浏览器拒绝场景 | 同形拒绝保持安全中性提示，技术失败不冒充空链 |
| RGR-DP-02/S03/S04；IP-02/IP-07 | postgres-foundation/config/entrypoints；原迁移保护副本及实际恢复；原 `04-task-detail.json`、`06-second-task-relations.json` | 仅追加 000060/000061，原 task 精确版本和关系均可读；旧查询不回填，不删除已冻结快照 |
| RGR-WR-02/S03/S04、修改后的独立准备/RGR-S08 与启动向导 Requirements；IP-08 | contracts/core workflow/API client/Worker/C11 共 5 文件 154 测试；4 个真实 PG/API 浏览器场景；实机两命令回执 | 人工资料字段和值、证据进入独立准备；初评/重评精确准备引用及前驱核对通过；取消无写入、冻结失败不启动、原身份原信封重试、空间切换清空选择均保持 |
| RGR-WR-03/S05；IP-09 | workflow adapter 31 测试；最终启动至记录目录浏览器回归；实机 `06-run-projection.json` | 父图 result-summary 正确展示；8 项实际阶段结果 state=recorded；无虚构 A7/A8；运行控制不展示内部权限码 |
| IP-08 实际评分与结果可达 | `ui-visible-source-fields-20261029/04-command-receipts.json`；最终 `07-record-projection.json`、`07-formal-assessment-record.json` 与原生桌面截图 | 单次用户确认，C11 与 workflow 均 200，父子运行真实完成；经已有记录目录进入本次精确记录 |
| D-11 正式备份 | `run-20261014-physical/visible-source-fields-formal-backup-20261029/{descriptor,restore-validation}.json` | 正式 LogicalBackupV1 六阶段完成、4408 条清单完整消费、全库导出、全部工件复制及 tar 比较通过，PG18.6 隔离恢复与快照事实一致 |
| 历史与配置保全 | `ui-visible-source-fields-20261029/{configuration-preservation,business-fact-preservation,preservation-after}.json` | 原历史评分、任务精确版本、确认、账号、来源、风险不变；新评估追加 1 条正式记录、1 个任务版本，无新确认；模型/预算/策略及凭据配置未改 |

上述“原”现场证据位于 `/home/joshua/.local/state/riskflow/acceptance/ui-visible-fixes-20261029/`。原始失败目录 `ui-visible-20261028/` 保留。完整安全状态汇总见 `evidence/verification-results.json`。

实际新评估：

- 父运行：`risk-flow-run:synthetic-station-tunnel-project:assess:b83cb0b9174a22d1dcc2c30a4748c6e5`。
- 独立准备：`assessment-preparation-5113d3b1f0ad90c4b598056fe803e5b02b89c05e@1`。
- 正式记录：`risk-assessment-record-70c52d9ab598ef6aecc20734b108896add2553cf69d6b61b371a985b9fd9d328@1`。
- 正式实际值为沉降 6.8 mm、压力 126 kPa、地层“粉质黏土”；P 贡献 2.4 + 1.2 = 3.6，C=2，等级 level-3。使用本记录冻结的矩阵发布 `knowledge-release-13c3047a-d994-42be-bea3-1de3e31aabd0@1`；未改写历史 3×2 矩阵结果。

可运行验证及实际结果：

```text
pnpm exec vitest run packages/contracts/test/module-interfaces-events-workflows.test.ts packages/core/test/workflow/service.test.ts apps/web/test/api-client-openapi.test.ts apps/worker/test/assessment/runtime.test.ts packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts
5 files / 154 passed / 0 failed

pnpm exec vitest run packages/adapters/test/workflow/postgres-workflow-adapter.test.ts
1 file / 31 passed / 0 failed

pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts --grep '启动向导以完整|启动向导响应|启动向导空间' --workers=1 --retries=0 --output=test-results/source-field-regressions-fixed
4 passed / 0 failed

pnpm test:browser apps/web/test/browser/assessment-warning-response.spec.ts --grep '启动向导以完整精确引用提交初评' --workers=1 --retries=0 --output=test-results/final-assessment-regressions
1 passed / 0 failed（最终代码，包含资料冻结及记录目录可达）

NODE_OPTIONS=--max-old-space-size=16384 pnpm build
passed；仅有既有大 chunk 提示
pnpm lint
passed
pnpm format:check
passed
pnpm deps:check
passed，759 modules / 2807 dependencies
git diff --check
passed
openspec validate fix-visible-functional-acceptance-regressions --strict --no-interactive
passed
```

初轮六项修复另有 11 文件 366 测试通过。原两套浏览器全跑首次 66/69，通过修复测试观察器和隔离历史修订影响后，补跑 dashboard 2 场景和 withdrawal/closure 顺序 3 场景通过；69 个原场景均有通过证据，但不是同一次命令全部绿，不计为最终版本全量重跑。对应日志分别为 `/tmp/riskflow-regressions-integrated.log`、`riskflow-regressions-dashboard-recheck.log`、`riskflow-regressions-closure-isolated.log`。

本轮日志：`/tmp/riskflow-source-fields-tests.log`、`riskflow-stage-display-tests.log`、`riskflow-source-fields-browser-fixed.log`、`riskflow-final-browser.log`、`riskflow-final-build.log`、`riskflow-stage-display-lint.log`、`riskflow-stage-display-format.log`、`riskflow-final-deps.log`。最终检查与规格同步记录在本 change 证据中。

核验期处理的缺陷均在本 change 先补 D-10～D-12/IP-08/IP-09 后实施：资料输入未进入准备、重评未支持准备引用、表单无障碍名称、C30 把阶段码当状态、父图标签遗漏及内部权限码外露。没有新增依赖、模型调用回退、评分规则、权限类别、事务旁路或第二个迁移。

初次追加浏览器回归还暴露了验收操作错误：回归途中重建前端导致旧页面动态模块 404；固定构建后重新通过。原失败 trace 保留。一次新增的直接结果链接验证发现运行结果集合是阶段引用，已按所属模块边界继续使用现有记录目录；没有将阶段身份强行转换为正式记录。

## 限定审计

未触发独立限定审计，无待执行审计任务。父 Agent 对当前权限、精确来源、追溯冻结、旧查询/迁移保全及真实终态作直接核对；辅助只读调查的结论由实际代码、正式备份和可见浏览器证据验证。

## 后续注意事项

- 现场仍为合成样本、待甲方复核。施工日志 DK12+300 与地质 DK12+380 的差异保留；显式合成组合不证明真实同位置。适用性与规则沿原已发布合成配置，未替甲方作业务修订。
- 本轮未新增现场重评写入；重评接线由真实 PostgreSQL/API 浏览器、Worker 与契约测试覆盖。正式跨 VM/GPU、TLS 信任和全仓测试不在本轮验证范围。
- 一部分合成指标没有显示名称，详情如实使用“名称未登记”并保留实际值、规则、证据及贡献，不从当前知识猜测历史名称。
- 数据库迁移保持 000061；不通过 down 删除已成立查询快照。当前代码未提交 Git。可见 Chrome 保留在新评估记录详情。
