# 实机核验

2026 年 12 月 6 日，北京时间。核验对象为广白 v3 资源齐备组已登记正式建议的精确版本。

- 修前，工程负责人通过浏览器提交采纳返回 HTTP 422，显式指定子区段后返回 HTTP 404。C06 已签发该子区段的当前修订，C41 仍按业务版本判断。未出现采纳记录。
- 修后，沿 Chrome 会话重放原确认命令。审计记录一条终局采纳、一条相应领域决定和一个预测父运行。父运行通过人工采纳等待点，正式建议读回和 Chrome 页面均显示已采纳。决定保存原业务区段版本，预测等待绑定保存获准的当前修订。
- 预测子运行到 A2 后因同目标策略冲突终止。提交返回 HTTP 500，人工决定仍可读。冻结预测发布和该发布内两个模型工件缺失另见实例取证，当前修复验收边界为正式采纳及预测细分流程启动。
- C41 与 C28 两组 PostgreSQL 回归 45 项通过，涵盖授权修订变化、原决定重放和错配拒绝。评估及工作流部署装配测试 72 项通过。Core 与 Adapters TypeScript 构建、格式和规格检查通过。

原始证据位于广白 v3 实例 `evidence/40-N11-adoption-replay-*.json`、`evidence/40-N11-adoption-browser-verified-*.json`、`evidence/41-N11-adoption-audit-*.json` 和 `evidence/41-N11-forecast-configuration-audit.json`。回归与构建输出位于实例 `logs/41-adoption-scope-*.log`。
