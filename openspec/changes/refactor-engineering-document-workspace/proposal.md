## Why

CW-UI-0013～0022及真实D01～D04验收证明资料接入仍是表单堆砌，解析正文不可查看。用户已批准文件管理器式工作区、服务端待整理、批量后台解析、信息修订与原件/结果对照，并要求实施。

## What Changes

- 重构资料列表、阅读器与导入，保留工程和精确版本导航、统一确认、权限、审计及历史证据。
- 补齐耐久草稿、批次、版本信息修订和受权内容窄读，批次逐文件收口并可跨窗口续办。
- 修正语义分段、标题/顺序、DOCX结构预览、下载名、会话失效与刷新。

## Capabilities

### New Capabilities

- `engineering-data/document-workspace`：资料工作区、草稿、修订、批处理与内容阅读。

### Modified Capabilities

- `engineering-data/structured-document-conversion`：自然段及Markdown结构定位。
- `web/engineering-and-knowledge-ui`：资料列表与阅读器同屏、明确操作入口。
- `platform/offline-private-deployment-and-operations`：无工程模型绑定的资料处理 Worker。
- `platform/postgresql-outbox-checkpoint-foundation`：专用 Worker 在领取前按事件类型过滤。

## Impact

基线c17c6f7；复用C04/C06/C11、原上传/转换器、Outbox、WorkerLifecycle及apps/web。新增受限专用HTTP端口、追加迁移和markdown-it15.0.3(MIT)。RI-S11～S14、RI-S21～S23的来源及结构追溯不变；RA-S1不因导入而提前成立输入。主Agent负责公共契约、事务、权限、路由、界面集成和最终验收；辅助implementer只承担固定接缝内的解析、读取或持久化实现。
