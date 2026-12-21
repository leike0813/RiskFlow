## Context

startUnit 已核对等待版本、业务单元和冻结来源并签发 workflow.resume-run。部署层仅 knowledge-ready 切入该授权。

## Goals / Non-Goals

统一单元续办授权来源，保留原入口鉴权、等待校验、非单元调用和历史终态。

## Decisions

IP-01 在 scripts/deployment/composition/risk-flow.mjs 的 resumeRun 去掉原因过滤，沿用 authorizationScope.run。scripts/deployment/risk-flow-composition.test.mjs 扩展单元授权测试。基线 e4a6f670。无新接口、依赖、迁移或权限。

## Risks / Trade-offs

错误继承外层上下文会丢失资料授权。用不同续办原因核对运行内实际授权与因果引用。

## IP-02 同工程父工件

scripts/deployment/start.mjs 的 createDeploymentAuthorizedModelGatewayV1 在候选生成和嵌入时把同工程父工件所需空间与请求空间一并交给现有权限服务。仅传递服务端复验结果，不改变业务单元、公共资料判定或模型配置。扩展 scripts/deployment/entrypoints.test.mjs 的风险候选父工件允许与拒绝用例。
