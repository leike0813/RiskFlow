## Context

工程知识命令支持人工确认和必填理由。现有治理目录能读到草稿，旧规格对未发布时的空态与精确修订展示要求相互矛盾。

## Goals / Non-Goals

用当前登录发布已登记的工序模型和风险源清单草稿。保留业务视图和精确发布、条目链接的只读行为。候选导入、其他知识类型和系统治理不在本次范围。

## Decisions

### D-01 工程发布与回执

IP-01 在 apps/web/src/api/operations.ts 使用 PublishApprovedReleasePayloadV1Schema 和 prepareCommand 冻结精确修订、理由与生效时间，发送 knowledge-modeling.publish-approved-release。仅从成功的 release 结果取得版本。apps/web/test/api-client-openapi.test.ts 验证工程路径、载荷、空理由与回执类型。系统治理客户端不适用工程权限。

### D-02 治理详情确认

IP-02 在 apps/web/src/pages/knowledgeShared.tsx 按精确修订状态、类型、工程权限和只读范围控制发布，复用 ConfirmButton。成功时替换选择参数，保留工程。ProcessModelGovernancePage.tsx 与 MechanismLibraryPage.tsx 更新只读提示。无草稿时不增加权限请求。用现有确认测试、类型检查、生产构建及实机打开和取消验证。

## Risks / Trade-offs

客户端状态可能过期，仍由服务端复核权限、基线与重复发布。只在 07 记录本人实际发布结果。可通过回退前端构建撤下入口，已发布事实保留。
