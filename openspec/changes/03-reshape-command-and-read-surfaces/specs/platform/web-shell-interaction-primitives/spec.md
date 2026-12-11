## MODIFIED Requirements

### Requirement: 右侧停靠区必须按独立权限组合所属贡献

Web shell MUST 提供可收起的待办／助手工作双页签停靠区，分别沿「读审计与追溯」和「读工程业务事实」动作独立判断入口权；待办页签的入口资格 MUST 由读动作判据推导，MUST NOT 依赖已删除的独立待办端点；一方拒绝不隐藏另一方，两者均拒绝才收起。技术不可用须保留获权位置及安全原因，不解释为零事项。停靠只保存开合与活动位置，不缓存业务正文或建立第二套 Agent 会话；聚合入口不替代来源授权。原上下文、证据、版本审计和关联对象 MUST 移至所属页面的可访问贡献，不因移除旧上下文页签丢失；证据定位与脱敏两态不变，任何时候不得经停靠绕取原文。

#### Scenario: SH-S04 两类入口权相互独立
- **WHEN** 当前用户仅有待办或仅有助手入口权
- **THEN** 对应获权页签可用，另一受限页签不渲染；能力读取故障保持可重试故障，不假造空能力

#### Scenario: 跨页面保持停靠状态
- **WHEN** 用户打开停靠页签并切换同工程合法业务页
- **THEN** 继续同一页签及所属共享精确选择，页面上下文按新位置重读；切工程或注销清空旧正文与待处理请求

#### Scenario: 无资料正文权限的证据脱敏
- **WHEN** 用户只能查看证据定位而不能读取来源正文
- **THEN** 所属证据入口只显示获准名称、章节、资料段及固定脱敏说明，不展示原文、监测正文、相邻片段或误报加载失败

#### Scenario: 未接入 Agent 功能
- **WHEN** 用户无助手读权或获权贡献技术不可用
- **THEN** 分别隐藏受限位置或显示不可用原因；不提供假对话、任务启动／写命令，不调用模型或维护伪会话

#### Scenario: Agent 只展示获准的可审计内容
- **WHEN** 助手贡献已接通真实任务
- **THEN** 仅呈现冻结上下文、策略／版本、工具、预算、类型化增量、校验、证据及领域结果；原模型响应、思维链及第二套结果字段不披露

### Requirement: 浏览器适配必须只消费 C09 公共传输契约

Web app MUST 通过同源原生 HTTP 消费 C09 会话、闭合 command/query 与 OpenAPI 3.1 路径，并通过原生 `EventSource` 消费运行事件。HTTP 请求 MUST 让浏览器发送 `__Host-riskflow_session` Cookie，不得从 JavaScript 读取 token 或使用 Authorization header/body/query 替代；command/query branch 必须来自 C01/C02 的闭合集合，响应由 owning feature 的共享 Schema 解码。Web app MUST NOT 导入 `apps/api`、直读数据库/Outbox、建立通用 RPC、生产 Mock 数据源或客户端事实缓存。

#### Scenario: C09 JSON 请求保持闭合

- **WHEN** owning feature 通过 Web 适配器提交一个已登记 branch
- **THEN** 适配器按 C09 `/api/v1/projects/:projectId/{commands|queries}/:branch` 形状发送 JSON、同源 Cookie、工程/空间/资料引用、按命令或读面要求携带的单元参数和调用方提供的身份字段
- **AND** 单元参数 MUST 与空间/资料引用分开表达且 MUST NOT 扩大当前可见范围；未知 branch、空工程、额外授权字段、开放 patch、URL 或文件路径在网络调用前失败

#### Scenario: OpenAPI 用作兼容性检查

- **WHEN** Web 构建或集成验证读取 `/api/v1/openapi.json`
- **THEN** 所消费的会话、command/query 和 SSE operation 必须在当前 C09 文档中存在且媒体类型/认证/状态族一致
- **AND** Web 不从 OpenAPI 动态生成任意调用器或维护第二套领域 Schema

#### Scenario: 原生 EventSource 处理运行事件

- **WHEN** 页面订阅一个 canonical 精确运行引用
- **THEN** 原生 EventSource 只监听 `domain-event-ref.v1` 与安全错误事件，把事件引用交给 owning feature 重新查询投影
- **AND** 浏览器负责标准重连和 `Last-Event-ID`，Web 不发明进程内序号、自有重连协议、事件事实缓存或 SSE 反向命令

#### Scenario: SSE 权限或流错误安全收口

- **WHEN** 连接因撤权、游标冲突、终止错误或网络关闭结束
- **THEN** 页面停止展示实时状态并通过结构化错误/重新查询入口恢复
- **AND** 不跳过事件、不切换工程、不取消运行、不显示内部错误正文
