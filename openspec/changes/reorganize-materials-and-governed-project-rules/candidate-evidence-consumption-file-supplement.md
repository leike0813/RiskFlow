# 候选收口真实证据消费清单补充（2026-11-11 已批准）

用户已于2026-11-11采纳并授权继续实现。本补充落实已批准的 Evidence V2、V2 五项上下文及正式候选消费，不增加领域能力、模型、预算、迁移或审批。

## 已核实的直接阻塞

C21 的公共原文候选可以保留真实 `originalRef`、`parseResultRef` 和块/资料段定位，但 C22 在 `candidate-finalization/schema.ts` 的已校验候选与正式写入快照中仍只接受旧 `EvidenceReferenceSchema`。C22 的可见证据索引和去重也只读取 `sourceVersion`。若只拓宽输入快照和模型上下文，公共证据会在确定性收口处被拒绝；将原件引用填成旧来源版本，或只保留段 ID，均会丢失真实身份。

## 需要补入 IP-10 的既有文件

| 文件                                                                                                   | 实现动作                                                                                                |
| ------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `packages/core/src/identification/candidate-finalization/schema.ts`                                    | 两处证据列表复用 common 唯一 `PersistedEvidenceReferenceSchema`，完整保留 V1/V2，不增加第二套文件证据。 |
| `packages/core/test/identification/candidate-finalization.test.ts`                                     | 扩展现有确定性用例，验证公共原件/解析/段的可见性、证据去重与正式候选保存，旧来源键和计算保持。          |
| `packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts` | 复用真实 PG/C04/C06 回归，核对实际 V2 证据读写、旧运行及当前权限。                                      |
| `apps/worker/test/identification/candidate-finalization/runtime.test.ts`                               | 扩展原模型协议/候选收口回归，确认 V2 上下文与完整必需规则进入原模型调用，未添加 Agent 复审或重置预算。  |

C22 `ports.ts/service.ts`、Worker `candidate-finalization/composition.ts` 与 C21、C24、正式部署文件继续沿 IP-10/IP-12 已有允许集。实现只消费已登记的正式规则和真实证据；不让新原文成为工程强制规则，不改变原风险候选输出字段、置信度、P/C 或矩阵。

## 验证命令与边界

先同步 IP-10、§7 和任务10.2验证清单，再运行：

`pnpm exec vitest run packages/core/test/identification/candidate-finalization.test.ts packages/adapters/test/identification/candidate-finalization/postgres-risk-candidate-adapter.test.ts apps/worker/test/identification/candidate-finalization/runtime.test.ts`

旧 V1 证据身份和去重顺序保持；新文件证据保存真实原件、解析和定位，不产生伪 `SourceVersionRef`。被撤回或纠错来源在下一受控行动及正式提交前按已有来源门禁拒绝，不等待异步 impact 消费。模型、存储与 UI 实机仍分别取证，端口测试不代表整体交付完成。

## 实施进展（2026-11-11）

- C22可见证据、确定性校验、去重、分组和正式写入沿common唯一证据联合消费。相同原件的不同解析不合并；公共文件引用不进入旧工程来源版本键。合并阶段同时保留实际定位的文件依据和关联机理的证据，不因公共原文没有机理条目身份而丢失。
- C21按精确正式发布、文档和必需成员清单读取当前工序完整规则；Worker将规则正文、规则快照和原五项送入原一次模型调用，不增加Agent复审，不重置预算。规则正文引用和C19评分仍分别存于原事实源。
- C21读取器返回真实C04上下文工件；候选、验证、人工修订、合并嵌入、向量、分组及接受路线传递实际上游父引用。正式宿主先复验工程根权限，再按父manifest登记的资料范围取得当前材料决定。撤权不能因仅有工程权限而绕过，V2缺上下文工件时在生成前拒绝。
- C32结果读取及现有Web投影保留公共发布、原件、解析和块定位，不生成伪`sourceVersion`。相关前端26项、契约/核心4文件135项通过；全仓类型检查、相关ESLint和依赖边界检查通过。最终数据库/C04、Worker及正式部署串行合并回归10文件373项全部通过，使用隔离测试库；候选运行时另19项确认新规则指令及嵌入父引用，未调用真实LLM。
- 仍待正式I1冻结宿主、规则断言的确定性消费、完整正式提交来源门禁和逐步UI验收；本补案实施不使10.1/10.2自动完成，不提交、归档或创建verification。
