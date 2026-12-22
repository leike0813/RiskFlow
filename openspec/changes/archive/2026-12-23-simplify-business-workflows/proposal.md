## Why

项目管理员按页面指引选好日志后才发现范围不匹配。审查还发现跨范围风险缺名、授权对象难辨、待办与核查脱节。要让工程人员无需理解内部引用就能独立办理，并保持原有权限和审计。

## What Changes

执行根目录《业务可用性修复方案》01–26。以现场核查与处置证据为先，贯通准备、评估、决定与追溯。以各编号验收场景为完成判据，保留失败记录。

## Capabilities

### Modified Capabilities

- web/identification-and-review-ui
- web/assessment-warning-and-response-ui
- web/engineering-and-knowledge-ui
- web/agent-audit-and-operations-ui
- web/risk-overview-dashboard

## Impact

Web、API、部署组合与授权读面。RI-S1–S6、RA-S1–S7 仅改办理与呈现，不改计算和结果。06、17 接续已规划 rebuild-engineering-assistant-conversations IP-04，原变更负责对话运行时。无新增依赖、迁移或服务。用户已明确按方案修复，未授权提交、代决或修改现场数据。
