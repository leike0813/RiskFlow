## MODIFIED Requirements

### Requirement: 桌面验收独立绑定同次运行与导出查询

桌面验收 MUST 从同份functional配置观察的唯一正式发起评估命令回执（`risk-assessment.initial`／`reassessment`／`historical-backfill`，运行启动为其内部步骤）绑定运行，从共享URL精确绑定同次risk-overview查询，并核验下载export请求的sourceRef与该查询一致。run-view观察和risk-overview导出分别遵循既有DTO，不得要求risk-overview携带workflowRunRef或用其它查询导出回执替代。

当活动评估运行的正式事件不足时，SSE场景 MAY 显式绑定同工程已有识别运行的事件流身份与读取快照身份、来源版本。两个身份 MUST 属于同一运行实体；当前会话 MUST 经所属读取核对精确快照及completed，随后两次订阅 MUST 保持同一精确事件流身份、2+2事件、游标不重放及零写断言。该样例不得替代同次活动任务的关窗证明；失败及分别取证的边界 MUST 保留。

#### Scenario: 正式观察和报告导出均绑定同次运行材料

- **WHEN** 同次回执包含被functional配置观察的唯一启动、run-view观察及risk-overview导出来源，且下载来自该导出来源
- **THEN** 桌面预检接受该正式绑定，其它工程/发布/来源/秘密校验保持

#### Scenario: 非导出查询或异查询下载

- **WHEN** 共享URL对应非risk-overview查询，或下载回执的请求来源不等于该精确查询
- **THEN** 预检拒绝，不生成真实Electron通过记录

#### Scenario: 活动运行事件不足时显式绑定SSE样例

- **WHEN** 同次活动任务已完成关窗续接，活动运行只有一条正式事件，另有同工程可读的精确识别运行事件流及状态快照
- **THEN** 当前会话核对该精确快照completed后，以同一事件流身份完成2+2游标续读且零写，关窗证据仍引用原活动任务；错实体、错快照或当前拒权不计通过
