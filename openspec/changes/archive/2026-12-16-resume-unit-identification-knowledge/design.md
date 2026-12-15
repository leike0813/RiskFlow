## Context

基线 3649cd3b。紧急修复既有知识等待无法从业务界面恢复的缺口。

## Decisions

- IP-01 在 contracts/ports 的预检结果和 start-unit 载荷增加可选 resumeKnowledge（VersionReference，父运行实体与当前状态版本）。缺省仍新启。OpenAPI 沿用 HTTP 目录动态生成。Worker risk-flow/runtime 按单元读最近登记和状态，只对原发起人、原修订、识别子图的知识等待提供续办。稳定父引用、等待对象和冻结来源只由服务端解析。
- IP-02 context-source 的单元预检和启动复用当前单元、权限、冻结来源校验，续办路径不进入创建快照事务。部署 start、composition/api-ports、risk-flow 和 browser/business-server 接线沿用受控 workflow.resume-run 及工作流状态版本、检查点与审计。并发或过期按已有运行约束拒绝。保持在途禁启。
- IP-03 Web api/unitIdentification、UnitIdentificationControls、IdentificationRunsPage、ScopedIdentificationPage、IdentificationRunPage、HistoryBatchList 中按需处理明确确认、回读与本地时间，使用已有组件和日期工具。回执不明时不得显示成功。
- IP-04 复用适配器、工作流、HTTP 和 Web 测试，核对生产构建与真实浏览器。

## Non-Goals

不开放通用恢复接口，不变更权限、数据库、依赖、模型或预算。
