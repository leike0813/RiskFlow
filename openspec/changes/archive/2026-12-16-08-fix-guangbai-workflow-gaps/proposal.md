## Why

广白 07 的 17 项业务判定已通过。六项网页抽查仍有一项失败、四项受阻。现场核查与部分续办依赖部署端口，资料整理和发布后页面还可能引导用户重复提交。

## What Changes

- 按原批引导缺口清单第 3～77 行、六项网页抽查和副本运行记录逐组核对，以现有产品继续办理。保留已有修复，修复剩余的权限提示、范围切换、信息缺失和错误入口。
- 让工程准备、资料登记、测点导入和知识治理按本次实际选择显示影响及处理结果。明确哪些资料和规则用于识别，在任务内核查、补充和继续。
- 让评估、处置、反馈与配置修订在网页中按原业务身份和版本办理，区分既有结果与尚待处理的后续事项。
- 保留 07 的原始结论，另记本次复验。独立数据质量评审、现场安装、硬件与论文不属于界面缺陷，不把合成演练写成现场效果。

## Capabilities

### Modified Capabilities

- `domain/engineering-context-source-registry` 负责区段修订后当前单元的外部事件检索。

- `web/engineering-and-knowledge-ui` 负责工程、资料、测点、编制和发布的办理反馈。
- `web/identification-and-review-ui` 负责识别实际来源、人工核查和原任务续办。
- `web/assessment-warning-and-response-ui` 负责外部事件、评估准备与处置结果。
- `platform/http-command-query-sse-shell` 负责精确核查上下文、续办、配置修订与结果传递。

## Impact

由 apps/web 承载交互，apps/api、packages/contracts 与现有部署组合根、领域适配器共同负责授权范围内的事实读取和原业务动作接线。沿用 RI-S1～S6、RA-S1～S7、三项处置校验、人工决定及审计。不引入依赖、第二套工作流、权限例外或数据库迁移。
