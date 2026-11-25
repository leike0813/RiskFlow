# 工程派生摘要共享契约补充（2026-11-13 已批准方案 A）

适用：当前 change 的 MAT-R05/MAT-S06、D-05/D-15、IP-01/IP-04/IP-12、任务4.2/11.1。已有采用、公共资料发布、事实补案与 RA 方案 A 的批准保持有效。

## 需要补齐的决定

现有 `MaterialCommandV1.action.share-derived` 只有 `artifactRef/evidence/name/visibility`。公共命令路径不含工程，而 C04 正文必须按真实工程和当前来源资格读取；该动作也没有携带用户拟公开的脱敏正文。直接把私有工件及其父引用复制给公共库，会改变原件权限或让公共成果继续依赖私有正文。现有实现尚未提供共享执行服务。

建议采用以下闭合方式，不自动摘要或自动脱敏，不改变原件权限。

## 建议方案 A

1. 在同一唯一 `share-derived` 分支增加 `sourceProjectId` 和 `sharedText`，其余已声明字段保持。
   - `sourceProjectId` 使用现有 Identifier；它仅用于选择待核验工程，不作为归属证明。
   - `sharedText` 为用户明确拟公开的 UTF-8 纯文本，非空，上限 256 KiB（按 UTF-8 字节校验）。服务端不从原工件自动摘录正文。
   - `artifactRef` 固定真实工程派生工件，服务端在该工程核对登记归属、可读取正文及已发布领域来源；不是文件原件的代号。
   - `evidence` 继续使用原共享证据联合，由服务端逐项验证真实来源；不把用户自报引用当成读取资格。
2. 当前提交者同时通过来源工程的治理/读取资格与系统公共资料维护资格。可以是同一人持有两类资格，不新增角色或能力。本方案不增加“仅工程管理员提交、由另一名维护者代为接收”的收件箱。
3. 共享命令只登记用户明确提交的脱敏文本为新的系统 `reference` 资料草稿。复用已有目录、原件、纯文本解析、幂等、审计与 Outbox；命令回原 `AtomicCommitReceiptV1` 的精确资料/原件引用。共享草稿不会因登记或解析成功自动发布。
4. 来源工程、派生工件和原证据清单保存在来源权限约束下的独立共享依据工件，原工程权限保持。公共文本原件不以私有原件为 C04 父工件，不继承开放私有原文的权限；共享审计关联双方精确引用。公共读结果只返回获确认的文本及公共原件/解析，不返回受限来源正文。
5. 维护者沿现有 `publish` 命令阅读并确认该精确文本、原件、实际解析与可见范围，复用真实 C07/C16 决定及事务。发布前检查共享依据仍有效；发布后原工程来源被撤回或撤权不静默改写已发布摘要，后续新共享与来源读取仍检查当前资格。公共摘要如需撤回，使用原公共撤回命令。
6. 同键同载荷返回原结果；异载荷冲突；来源或公共维护资格撤销后，重投仍拒绝。写入/解析/审计失败不能返回成功业务回执。预写工件可以保留，未登记或未发布内容不能从公共目录被普通读者读到。

## 文件与验证

- 唯一契约：`packages/contracts/src/materials/index.ts`，扩展现有 `share-derived` 分支，不增加平行命令 Schema。
- 协调与窄端口：`packages/core/src/materials/{ports,service,index}.ts`；存储与真实来源解析：`packages/adapters/src/materials/{postgres-material-store,material-reader,index}.ts`。只使用已批准表及 C04 工件、C03 回执/审计，不新增表、迁移或依赖。
- 正式入口：`apps/api/src/{app,http}.ts`、`scripts/deployment/composition/materials.mjs`、`scripts/deployment/start.mjs`，公共命令路由只在完整真实执行端口具备时激活。
- 界面沿 IP-11 原公共资料/工程资料页与确认控件实现，显示本次拟共享正文与可见范围，取消零业务写。
- 扩展原 contracts materials、core materials、PG materials、HTTP 和 deployment material-domain 测试：真实来源解析；两类当前权限；取消；同键重投/异载荷；来源受限正文不进入公共正文；两个工程不能借共享动作互读；摘要登记不自动发布；C07/C16 精确确认与事务失败；原件权限不变。

2026-11-13 用户已明确批准方案 A。本文件记录已定契约，不代表功能已实现；正式 design、implementation-plan、delta spec 与 tasks 已同步，实施与验收证据另行记录。
