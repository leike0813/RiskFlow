# 实现设计

## 变更总览

限定首次准备的候选集合，复用原评分和知识版本。

## 方案与接口

D-01 在部署组合内共用 readRiskRecord，按原人、工程、精确风险版本授权查询。拒绝或错版停止。用 processNodeId 和原 projectRuleScopeCoversSpace 过滤每个范围，传当前唯一 releaseRef。外部风险继续沿区段匹配。

## 决策

D-02 当前满足条件的不同发布冲突时仍返回 project-rule-selection-required。历史快照由原引擎读取，不重新选取。

## 跨阶段公共契约

沿用 record-read 与 ProjectRuleRuntimePreparationV2。无新字段、依赖、迁移或人工决定。

## 文件变化

部署评估组合按节点选规则，准备续办的传输、授权、等待展示和回归范围见施工图 IP-02。

## 验证与风险

复测相邻工序、冲突、错版与外部事件，实机检查原运行恢复结果。无读权限不降级。

## 待办边界

不修改评分规则、已发布定义或正式历史。

D-03 仅新增 POST /api/v1/projects/:projectId/commands/risk-assessment.resume-preparation。按现有 workflow.resume-run 权限和 Cookie 身份检查，传输只接受 business-preparation-ready，准备引用限评估准备或原运行。内部沿用 ResumeWorkflowRunCommandV1 与原运行版本，按原等待核对。禁止其他原因或新增通用控制。等待为有效回执。助手按实际缺项显示知识库或评分配置。

续办授权由服务端按原运行引用读取登记单元，并以当前权限区段核验。缺失时停止，不用工程根或客户端范围替代。目录与详情以最新运行事实为准。
