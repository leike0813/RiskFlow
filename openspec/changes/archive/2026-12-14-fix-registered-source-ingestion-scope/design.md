## Context

基线 3ae70157。资料服务在读取冻结输入时已根据工件清单取得工程根范围与子区段，随后向部署组合传递 authorization。组合申请任务权限时传入空范围，得到成员默认根范围，Worker 打开输入时缺少子区段。

## Goals / Non-Goals

恢复已授权来源的读取。保留现有动作、工具限制、业务接口、事务、错误分类、审计和 RI/RA 输入边界。无迁移或新依赖。

## Decisions

- D-01 在 scripts/deployment/composition/source-ingestion.mjs 把服务端传入的空间范围交给现有任务授权，仍逐项使用冻结来源版本。重新检查当前成员与动作，无需重读清单或放宽 Worker 访问检查。初次启动和待绑定恢复共用该入口。
- D-02 在 scripts/deployment/source-ingestion.test.mjs 为显式联网分支选择独立的 DeepSeek-Flash 部署，报告保留精确版本。AGENTS.md 与 deployment/ACCEPTANCE.md 记录测试默认。沿用隔离测试、正式库只读核对及 Chrome 同一来源复验。广白工具包及现场记录归 07。
- D-03 仅重载生产 API 和 Worker。旧任务不续写，重新发起新工作区。回退时恢复原代码和服务，保留失败记录。

## Risks / Trade-offs

直接复用登记权限会混淆动作。只复用已核实的范围参数，由任务入口重新授权。测试证据分开记录调用、生成方案和用户确认。
