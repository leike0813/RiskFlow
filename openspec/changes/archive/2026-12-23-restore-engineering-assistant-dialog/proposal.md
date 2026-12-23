## Why

桌面复验发现，任务清单取代了工作流消息，普通追问因回答格式失败，重发又附带十条无关链接。用户已确认[交互原型](interaction-prototype.html)，详见[复核记录](product-review.md)。按本次指示，写入与预算以[讨论稿第 06 票](../../../../.scratch/simplify-risk-workflow/issues/06-agent-workspace.md)为准，界面参考 [Open Design 原型](../../../../docs/design/simplified-ui-prototype/index.html)。原型中的自由对话确认卡改为执行回执。

## What Changes

- 右侧只保留当前会话。主区查找工作流和历史会话、处理待办及核对证据。选择工作流后从发起到终态沿同一段消息继续。
- 普通回答直接流式返回文本，追问延续授权依据。候选目录不得自动成为引用。动作回执与模型回答分开。
- 每个工作流有固定会话。运行时只处理真实等待，终态才开放只读追问。自由对话可多会话，按用户权限读，按发送时的工程、单元、工序写。
- **BREAKING** 自由对话中的明确业务指令在服务端判权和业务校验通过后直接执行。不得代理审批、人工决定或以资料内容冒充用户指令。原有任务提案确认保留。
- 自由对话不设累计轮次或加权 token 硬预算。后台优先使用共享模型。由对话启动的业务任务仍执行原冻结预算和审批。

## Capabilities

### New Capabilities

- `platform/assistant-workspace-runtime`：会话、轮次、受权操作、审计回执和模型调度。

### Modified Capabilities

- `web/agent-audit-and-operations-ui`：工程助手的双对话、待回应与业务回链。
- `web/search-and-dock`：右侧专属会话与主区待办独立授权。
- `web/assessment-warning-and-response-ui`：处置计数场景同步待办位置，不改变风险聚合。
- `platform/http-command-query-sse-shell`：登记会话入口，区分会话直接写与原任务确认。
- `platform/web-shell-interaction-primitives`：移除停靠待办页签，保留主区独立入口与键盘访问。
- `platform/unified-bounded-agent-runtime`：明确对话与有界任务的适用边界。
- `platform/llamacpp-model-gateway`：跨 API 与 Worker 调度业务推理，保留单次调用保护。
- `platform/workflow-package-governance`：登记对话提示与版本。

## Impact

影响 Web、API、Worker、契约、领域服务、PostgreSQL 适配器、部署配置与项目 AGENTS.md §2.1。沿用 React、既有授权、工作流、模型网关和数据库。Web 新增 @ant-design/x 与 @ant-design/x-markdown，统一助手交互与 Markdown 排版，修复并排时资料名称逐字折行。RI-S1～S6、RA-S1～S7 仍由原业务模块计算、发布并提供证据。
