## Why

广白 v3 实机中，正式风险已验收但评估未启动，另有检索、区段校验、正式详情及页面交互问题。集中修复需保留既有现场证据和已提交人工决定。

## What Changes

- 修复已验收风险的评估串接、识别读取、适用性快照匹配及评估详情权限。
- 修复资料定位与预解析，提供跨批次实际观测趋势。
- 改善知识与配置复核正文、名称解析和识别详情状态更新。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `domain/module-interfaces-events-workflows`：正式风险续办和运行详情交互。
- `identification/versioned-dual-index-hybrid-retrieval`：冻结检索范围与空池。
- `risk-assessment/engine`：精确区段及正式详情读取。
- `engineering-data/document-workspace`：资料定位和预解析。
- `engineering-data/monitoring-workspace`：测点趋势。
- `knowledge/project-rule-compilation`：已发布工程规则的来源刷新。
- `web/assessment-warning-and-response-ui`：局域网 HTTP 验收下的浏览器业务编号生成。

## Impact

影响现有后台续办、业务窄读与 Web。现存版本、审批、业务数据和历史结果保持不可变。复用现有主机与依赖。
