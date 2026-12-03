## ADDED Requirements

### Requirement: 等待对象的展示

识别列表 MUST 使用中性的等待状态，详情按正式等待对象区分知识、Agent 和人工任务。

#### Scenario: 知识准备等待

- **WHEN** 收到 knowledge-preparation 等待
- **THEN** 显示知识准备且不引导办理人工决定
