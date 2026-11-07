# Verification

## 验收对象

- Change：add-agent-assisted-source-ingestion。
- 输入实现及最终产品HEAD：8c8ce5d（本地132文件检查点，后续归档提交只包含规格与核验文档）。
- 验收Agent：主Agent，按用户2026-11-07批准的补充核验安排及2026-11-08的本地提交/收口授权执行。

## 结论

PASS。范围为本change工程实施、网络模型通路及恢复到约定的可见UI核验暂停点。12项实施义务完成，代码已固定；并非整轮业务功能验收或C38本地模型/GPU交付通过。原实例用户核验继续沿验收记录进行，未代签。原独立审查未完成的结论保留，用户已明确选择由主Agent补核验收口，而非要求重开独立审查。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
| --- | --- | --- |
| SI-R01、SI-S01/S02；DC-I01；IP-01/02/05 | source-import与document-conversion/MinerU既有行为回归及tasks.md记录 | 草稿解析、正式绑定、原件错配与历史保持已有证据 |
| SI-R02、SI-S03/S04/S11；统一信封；IP-04/05/08 | 本轮重跑source-ingestion Worker、真实PG服务、deployment/source-ingestion及network gateway共6文件82项 | 通过；真实模型与隔离响应证据分开保留 |
| SI-R03/R04、SI-S05～S08；MW-I01、MI-S01；IP-03/06 | core/source-ingestion、monitoring及PG工作台历史定向回归，见tasks.md和targeted-audit.md | 有限结构、基准、单位、证据更正及原始/有效值追溯通过；无自由脚本 |
| SI-R05、SI-S09～S11；IP-05/06 | 同一132文件检查点的PG故障回归，本轮服务用例复跑 | 并发恢复、创建后中断、已成立任务复用及不同载荷冲突通过 |
| SI-R06、SI-S12；IP-04/08 | 本轮真实NetworkApiModelGateway配隔离HTTP响应、多轮预算与部署窗口拒绝用例 | 通过；旧任务及策略冻结，新策略不伪装旧任务 |
| DW/UI/MW全部场景；IP-07 | tasks.md中最终12/12隔离浏览器场景及后续持续刷新/历史恢复单场景；验收记录真实Chrome恢复观察 | 工程证据完整；本轮不重新操作原实例或代签用户核验 |
| HTTP与基础宿主任务读；IP-08 | 本轮basic-read-ports、source-ingestion及Web组件回归 | 通过；无模型时原件/解析/已有助手事实可读 |
| 共享C08、评分不回归；IP-04/08 | 本轮runner、core agent-runtime、PostgreSQL adapter、scoring共4文件73项 | 通过 |
| 构建/契约/规格；IP-01～08 | 本轮NODE_OPTIONS=--max-old-space-size=16384 pnpm typecheck；两个change严格校验；git diff --check；此前最终build/lint/依赖/格式记录 | 本轮检查通过，既有完整构建证据见tasks.md，不把未重跑项目记为本轮执行 |

本轮未修改产品；仅固定既有成果并补充核验及规格同步。155项本轮回归结果载于预算change的evidence/ip-00-preflight.md；原记录中的早期失败与后续修复均保留。

规格同步后全库非strict校验通过；全库strict检查有5份未修改规格因既有长Requirement警告返回非零。本次7份受影响主规格检查通过，未为消除无关文档警告修改其它领域契约。

## 限定审计

唯一独立审查因共享领取边界问题提前结束，原结论不改写。其问题已经由主Agent在获批范围内修复，用户批准主Agent补充最终核验；详见targeted-audit.md“用户授权后的本轮补充核验”及后续续修段。本次未派发第二次独立审计，无待执行的再次审计要求。

## 后续注意事项

原验收工程保留11份资料、101段及先前任务；本轮未调用模型、确认整理、导入监测或改动实例。逐步用户核验继续沿references/acceptance/cw-v2-ui-round2-20261104/验收记录.md，旧失败不复活。新预算三层职责调整由unify-agent-turn-budgets-and-loop-guards独立实施，不能以本change的V3额度声称已实现新turn/loop机制。
