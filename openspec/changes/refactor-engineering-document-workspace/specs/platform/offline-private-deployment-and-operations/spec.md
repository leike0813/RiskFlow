## MODIFIED Requirements

### Requirement: 安装管理不得冒充业务运行就绪

无工程绑定时 Worker MUST 仅运行资料批次登记与解析，不加载业务图、模型任务或 checkpointer，只领取 engineering.source-import-processing-requested.v1 事件。存在工程绑定时 API 与 Worker MUST 使用原完整业务装配，对必需模型、策略、检索数据集和端口逐项验证；缺失或错版继续失败。无工程管理 API 的启动回执与安装说明 MUST 明确安装管理及基础工程维护的装配边界，不得声称完整业务链或最终离线交付已经就绪。

#### Scenario: 无工程 Worker 不启动后台业务

- **WHEN** 操作者以无工程绑定配置启动 Worker
- **THEN** 以资料处理能力启动，仅续办已确认批次，不 claim 模型任务或其它业务事件

#### Scenario: 已绑定工程不降级为管理启动

- **WHEN** 存在工程绑定但模型、工程策略、检索文件或完整端口不符合原契约
- **THEN** API 或 Worker 明确拒绝启动，不自动切换到管理能力来掩盖业务装配失败
