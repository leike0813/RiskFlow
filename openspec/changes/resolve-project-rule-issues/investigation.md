## 当前事实与复用选择

原 confirm-and-publish 已冻结草稿、范围和理由并保存选择工件。ProjectRuleIssueV1 已有处理结果，复用该字段。

## 能力缺口与证据

见 rebuild-engineering-assistant-conversations/delivery.md 的 fe660e09。service.ts 继承问题，propose-resolution 不替人决定。ProjectRuleCompilationPage 只能查阅，postgres-project-rule-store 发布复验仍拒绝。

## 影响方案的未知项与实验

实机旧稿没有 readyScopeIds，新稿可能有空列表。只对当前修订确有缺项的范围开放核对，事务始终重查就绪。

## 结论与承接

不增加审批、写端口或迁移。原稿和正式版本各保留当时状态。
