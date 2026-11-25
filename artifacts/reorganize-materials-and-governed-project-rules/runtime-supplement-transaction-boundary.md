# 运行核查补充的事务边界（2026-11-11 已批准 A 方案）

## 已核实的接缝

- `packages/core/src/artifacts/store.ts` 的 `ArtifactStoreV1.put(command, content)` 自行完成工件登记，不接受调用方事务。
- `packages/adapters/src/artifacts/filesystem-artifact-store.ts` 的 `put` 先持久化内容对象，再调用 `PostgresArtifactRegistry.register`；后者开启自己的 `TransactionUnit.execute`，提交工件清单、工件审计及工件回执。
- `apps/worker/src/identification/graph/graph.ts` 的 `commitStage` 已是“C04 预写正文，C03 提交业务登记”模式；C03 回滚时保留无业务引用的预写工件。
- `apps/worker/src/identification/graph/runtime.ts` 的 `resume` 还会提前提交独立的恢复请求回执；该接收回执不能当作核查补充已接纳或运行已恢复的成功凭证。

因此，补充的“生成”与“被运行接纳”必须分开表达，不能宣称全部登记整体原子完成；也不通过删除工件、覆盖原快照、改用最新核查或捕获错误后返回成功来规避。

## 已批准的 A：沿用 C04 预写，C03 原子接纳业务事实

1. 用户只提交原必需清单、规则及精确核查引用；服务端从原输入和真实记录形成补充正文，登记人、时间、对象、空间及上一补充引用由服务端解析。
2. C04 按当前资格预写不可变正文与清单并独立提交。预写失败不接纳补充；预写成功也不代表业务恢复成功。
3. 同一 C03 业务事务内重新检查预期运行版本与原等待，原子接纳本次补充、更新运行游标、登记业务审计及恢复成功回执。阶段登记不得提前写成功回执；任一步失败这些业务事实全部回滚，不写业务成功。
4. C03 失败后允许保留原授权范围内、没有成功业务登记引用的预写工件。历史运行与模型上下文只消费原已接纳引用，不从工件目录自动发现残留工件；回收沿既有工件维护机制，不新增补偿删除或新服务。
5. 原输入快照、工作计划、规则/资料发布、适用性和任务预算保持不变。checkpoint 沿既有“业务提交后再写、失败按已提交游标恢复”机制恢复；不改 C04 公共接口或远程传输协议。

“整体回滚”的物理范围据此确定：补充接纳、游标、业务审计与成功回执原子；C04 内容对象及其预写清单不属于该次回滚。

## 执行事实

- 实施限定 IP-01/IP-07/IP-10～IP-12 的现有 contracts/project-rules/ports/workflows、core/project-rules/identification-graph、C24 adapter/Worker、部署组合、API、既有规则/监测 UI 及原测试。
- 不新增迁移、依赖、模型、数值预算、审批或服务；不修改 C04 接口与远程协议。
- 必验证：错误引用在接纳前拒绝；陈旧版本与并发恢复最多一次接纳；补充接纳、业务审计或成功回执故障无部分接纳且不写业务成功；允许残留的预写工件不改变旧运行、也不进入模型上下文；同键重投沿原输入、原用量和已接纳引用恢复；checkpoint 晚失败不重复业务副作用。
- 本文件不改动 `../../openspec/changes/reorganize-materials-and-governed-project-rules/tasks.md`，不勾选任务，不生成 verification。
