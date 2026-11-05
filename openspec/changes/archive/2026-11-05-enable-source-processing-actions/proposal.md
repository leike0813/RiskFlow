## Why

CW-UI-0015 的可见复现为已登记 D01 却没有解析/清洗启动控件。现有基础实例已有转换服务，Web 和 HTTP 尚未接通；D01 的 UTF-8 文本仅支持登记，不能通过替换原件绕过。

## What Changes

- 对获准资料提供处理就绪视图、统一确认后的解析，以及已配置时清洗启动/完成准备操作。
- 为 UTF-8 纯文本（含按原文处理的 Markdown）增加确定性文本解析，保留真实行号和全部文字，复用 JSON-LD、资料段、权限及审计。
- 服务端按资料登记解析原件、类型、版本和部署策略；浏览器不提交内部工件、主体或模型配置。
- 缺 MinerU 或清洗策略/运行服务时展示实际缺项，不自动补齐配置、启动模型或产生假结果。
- 提交后更新同一实例及唯一新增数据库约束迁移，从 D01 当前步骤可见重验；原账号、工程、资料保留。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `engineering-data/structured-document-conversion`：UTF-8 纯文本确定性解析及真实行号定位。
- `web/engineering-and-knowledge-ui`：资料登记后的解析与清洗操作和缺项引导。
- `platform/http-command-query-sse-shell`：受会话和来源权限约束的处理视图/命令。
- `platform/offline-private-deployment-and-operations`：基础宿主独立解析与按真实装配呈现清洗就绪。

## Impact

Base `9f7bb7fe791bac5b6c5565268e3f46748d358280`。保留当前未提交验收记录并随规划形成检查点。涉及 contracts/core/adapters、API、Web、部署及现有测试；无新依赖、角色和权限扩大。新增 000062 仅扩展转换 input_kind 约束，不改历史资料。沿 RI-S11～S14、RI-S21～S23 与 RA-S1 的输入链；不扩展监测导入、知识发布、模型部署，不顺带修复其它验收问题。主 Agent 负责公开契约、服务装配、最终核验；辅助实现者仅在明确所有权中工作。
