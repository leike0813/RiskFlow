# 实机核验

2026 年 12 月 6 日，广白 v3 独立模拟事件的采纳已生效。原预测子运行 A2 以 `AUTHORIZATION_DENIED` 终止。只读对照改用包含建议子区段的授权后，5.6 mm 可重算为 P=2.6、C=8、风险 3 级。

评估子图的新增回归在修前复现终止，修后通过。子图、预测执行器及 C28 三组共 79 项通过。C28 正文改用空间覆盖后重跑 6 项窄读回归通过。Worker 与 API 构建、最终 Adapters 构建、变更文件 ESLint 与 Prettier、OpenSpec 严格校验及差异检查通过。最终 Adapters 构建用 `node --max-old-space-size=16384 node_modules/typescript/bin/tsc -b packages/adapters --pretty false` 完成。

局域网实例已加载修复。补算沿原采纳决定、原 A2 子运行登记的预测输入、原基线评估和北京时间 09:15 沉降快照，使用原冻结趋势策略。补算正式登记 5.6 mm、P=2.6、C=8、风险 3 级。原父运行仍可审计为终止失败。数据库计数为一条采纳、一条预测、一条补算回执。再次运行补算脚本读到同一结果。

Chrome 从处置任务点击「效果预测 1」打开正文，刷新后仍可读，通过带精确版本的独立预测地址亦可打开。无工程读取权限账号请求同一预测返回 404。局域网复验覆盖这次已成立的采纳补算和预测正文。新采纳自动预测经过子图与适配器回归验证，执行与反馈待续。

实例证据位于 `evidence/46-N11-risk-projection-readonly.json`、`evidence/47-N11-forecast-recovery.json`、`evidence/47-N11-forecast-readback.json`、`evidence/47-N11-forecast-result.png`。一次性补算脚本为实例目录中的 `recover-n11-adopted-forecast.mjs`。
