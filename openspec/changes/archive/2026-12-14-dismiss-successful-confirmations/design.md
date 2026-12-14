## Context

48829835 中 ConfirmButton 的控制器成功后保留结果，CommandConfirmationDialog 仍展示模态框。多个页面依赖 onClosed 刷新或跳转。

## Goals / Non-Goals

成功即释放页面，保留状态提示。提交前确认、授权、控制器、批次失败、原幂等请求、事务和审计不变。

## Decisions

- D-01 / IP-01 在 ConfirmButton 的首次提交与重试共用出口，只有控制器已确认成功才传递结果并走既有关闭路径一次。成功回调先于关闭回调。CommandConfirmationDialog 与样式移除成功分支。DesignSystemProvider 在 ConfigProvider 下提供无额外布局的 Ant Design App，短时消息使用通用成功提示，不含账号、口令或资料内容。
- D-02 / IP-02 更新 agent-audit-operations、engineering-workspace、identification-review、assessment-warning-response、risk-level-response-verification 五个浏览器用例文件，等待确认框自行退出，保留业务事实验证。覆盖普通成功与失败后重试。

## Risks / Trade-offs

关闭时宿主可能卸载。成功提示挂在应用层。以实际回执与读回验证，提示不等同于业务工作流完成。
