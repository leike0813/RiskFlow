## Why

生产工作流的图、Agent 执行接线和提示词分散在 Worker 与部署组合中。A08-R3 复验还发现工程适用性原值依赖人工补入，旧失败上下文会累积到后续修订。

## What Changes

- 以仓库内工作流包声明可执行流程及严格输入输出契约，集中装配生产图、Agent 回调和提示词。
- 系统管理员可查看流程、发布全局提示词和已声明参数、查看历史并恢复包内默认。运行冻结版本，现有 HTTP/SSE、审批和追溯接口继续接入。
- 规则编制读取冻结适用性原值，修订按当前基线、意见、来源组装。以 B01 实机与各工作流的稳定领域场景验证执行质量。

## Capabilities

### New Capabilities

- `platform/workflow-package-governance`：工作流包宿主契约、版本治理与系统管理员操作。

### Modified Capabilities

- `platform/unified-bounded-agent-runtime`：精确冻结包内提示词与预算，规则编制修订上下文按本任务组装。
- `identification/versioned-dual-index-hybrid-retrieval`：识别查询的版本化 topK 及 V2 代际兼容。
- `web/agent-audit-and-operations-ui`：系统管理员工作流管理页面。

## Impact

- 基线为 `ab7a40cf2e6c37cd4d7b0f91da5c06d3dbfdb393`。用户批准基于该检查点并行于原资料治理和 A08 修复 change 实施，最终集成前核对共享契约。
- 使用现有 LangGraph、C03/C06/C08 和 Zod。工作流目录随 Worker 构建，宿主与 API 共同使用版本库。涉及 PostgreSQL 加法迁移及 Web 管理页面。
- 保持 RI/RA 已确定的确定性业务计算与审批。实机以原冻结证据和只读回放验收，A09 需要独立发布授权。
