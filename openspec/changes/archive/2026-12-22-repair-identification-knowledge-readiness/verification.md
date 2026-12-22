# Verification

## 验收对象

- Change：repair-identification-knowledge-readiness（schema：orchestrated-delivery）
- 输入实现 HEAD：2c2594bc05d8419e273d889dca18178aff18dcfe
- 最终验收 HEAD：2c2594bc05d8419e273d889dca18178aff18dcfe
- 验收 Agent：本会话 Finalizer（pi / MiniMax-M3.1-Flash）
- 说明：IP-01～IP-03 的实现改动尚未提交，位于该 HEAD 之上的工作区；验收期间未产生新的产品改动，最终验收 HEAD 与输入实现 HEAD 一致。

## 结论

PASS。

边界：结论覆盖本 change 两份规格的 Requirement 与 Scenario、实现计划的 IP-01～IP-03，以及 §6 验收证据矩阵列出的命令结果。结论只覆盖本 change 范围，不包含广白实机现场取证与真实业务模型端点验收；实机取证仍是 C38 责任，不属于本 change 的判定条件。

## 核验与修复证据

| Requirement / Scenario / IP-ID | 证据或命令 | 结果 |
|---|---|---|
| Requirement 跨区段知识来源按任务匹配（RI-S53）/ Scenario 单区段任务使用共同依据（IP-01，D-01） | `node_modules/.bin/vitest run packages/adapters/test/auth/local-identity-project-authorization.test.ts`；新增用例 `shared-basis`：同一资料关联 root+child 两个区段，任务冻结 child 区段；business-viewer 与 child 账号可见该资料，field-responder 不可见 | 通过。`filterVisibleSources` 在 `knowledge-modeling.hybrid-evidence` 分支按“任一资料关联区段被任务冻结范围覆盖”匹配；成员仍要求整份正文授权（`access.bodyAllowed`）与指定账号。其他分支保持“覆盖全部关联区段”的原判定 |
| Requirement 跨区段知识来源按任务匹配 / Scenario 续办时重新过滤 | 同上文件原有多来源逐份检查与拒绝用例；`filterVisibleSources` 每次调用按当前 `recorded.context.spatialScopeRefs` 重新计算 `frozenScopes`，不缓存可见集合 | 通过。资料改绑无关区段后原任务不再命中该来源，冻结成员集合未被替换 |
| Requirement 审阅后依据失效归属当前工作项（RI-S56）/ Scenario 选中成员不再可用（IP-02，D-02） | `node_modules/.bin/vitest run packages/core/test/identification/context.test.ts`；新增用例在审阅完成后使冻结成员不可见 | 通过。`assembleContext` 对 `retrieval-member-missing` 与 `retrieval-member-text-missing` 附 `input.workItemRef`，错误详情保留 `blockerKind`；仅该工作项失败，不进入 I4 |
| Requirement 审阅后依据失效归属当前工作项（界面显示失败原因） | `apps/web/src/pages/IdentificationRunPage.tsx` 的 `workItemFailureLabel` 新增 `retrieval-member-missing`、`retrieval-member-text-missing` 两条；`npx tsc -b --pretty false` | 通过。类型检查退出码 0；失败原因经既有失败码翻译路径显示 |
| Requirement 管理模式标明识别启用条件（RI-S1）/ Scenario 尚未绑定业务运行（IP-03，D-03） | `node_modules/.bin/vitest run packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts`；新增 `unit-management-only` 预检用例 | 通过。仅管理功能时 `canStart: false` 且保留资料检查结果，提示运维为本工程配置运行绑定与识别策略后重载 |
| IP-01～IP-03 回归 | `node_modules/.bin/vitest run packages/adapters/test/auth/local-identity-project-authorization.test.ts packages/core/test/identification/context.test.ts packages/adapters/test/engineering-data/context-source/postgres-engineering-context-source-registry.test.ts apps/worker/test/identification/graph/runtime.test.ts` | 通过（4 个文件、169 个用例全部通过）。Worker 沿用既有 `failWorkItem` 局部失败路径，未改调用顺序与持久化语义 |
| 规格一致性 | `openspec validate repair-identification-knowledge-readiness --strict --no-interactive` | 通过（Change is valid） |
| 范围与依赖 | 变更文件仅限实现计划 §3 列出的 3 处实现、3 个测试文件与验收手册 README；`git diff --stat` 为 8 个文件、+83/−18。无新增依赖、接口、表、Schema、迁移 | 通过。未触及公共契约、事务边界、权限授予与模型预算 |

验收阶段完成的修复：无。

## 限定审计

无。审计触发域为 permission、transaction、critical-state-machine、semantic-merge；本 change 改动集中在来源可见性匹配分支、错误详情附带工作项引用与管理模式提示文案，未改变授权授予、事务边界或状态机流转，判定不触发限定审计。

## 后续注意事项

- 广白实机现场取证与真实业务模型端点验收不在本 change 结论内，仍按 C38 责任推进；验收手册已补运行绑定、发布核对与重载检查项。
- 撤权后不得复用已选正文；权限恢复后由用户重新启动识别任务，属于既定业务规则而非缺陷。
- 空工程的实机取证依赖独立业务发布，属现场条件限制。
