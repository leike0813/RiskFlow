## 已核实的事实

基于 d89c0696 与工作树。逐项触发条件、版本、岗位和证据定位见根目录《业务可用性审查》01–26，复查以生产文件为准。前次合成样本，待甲方复核。此次规划静态复核，未执行写入。

```mermaid
flowchart LR
  A[ManualChecks] --> B[SourceEvidencePicker]
  B --> C[listSourceCatalog]
  C --> D[登记时空间引用]
  A --> E[project-rules.mjs]
  E --> F[当前 material_placements]
  F --> G[合并拒绝码]
```

工程资料目录投影使用 source_versions.spatial_scope_refs，提交查当前归属，两者不能互替。必须按获权来源别名在服务端确认精确版本。处置共用组件但规则独立。PendingAssessmentPage 仅隐藏名称，启动链接仍在。治理目录已有 subjectKey，Web 未消费。待办遗漏范围和比较复用简略目录属于前一助手变更未完成接线。业务摘要缺口需要核对授权投影，不能靠读全库或客户端预取全页详情。未确认的知识追溯 404、个别助手详情故障及看板口径不计入修复承诺。

## 复用与验证

复用既有项目状态、领域枚举、精确读取、资料授权、确认与审计，不引入 UI 或模型依赖。识别等待测试主要覆盖暂停与失败读面，尚不足以证明现场提交。assessment-scope、document-workspace、assistant-dialog 与 browser 下现有场景可扩展，真实库与用户人工决定须单列取证。
