## Context

实机外部事件与适用性目录均获授权，后续 knowledge-resolve 两次拒绝。assessment-basis 与手动命令误用同一动作。

## Goals / Non-Goals

操作员在原范围使用发布配置。保留版本、证据、审批、规则冲突和来源检查。

## Decisions

- D-01 ports 仅将 knowledge-modeling.assessment-basis 映射至 start-assessment。评估引擎、配置、评分及治理适配器使用该分支。部署的工程规则、评估及措施读取使用同一分支动作，清理过时注释及夹具。
- D-02 沿用原确定性筛选和派生事务，不改变手动组装、资料采用或发布命令。沿用签发、复验与工件范围验证，缺发起动作仍拒绝。

## Risks / Trade-offs

共享读取分支涉及多个调用方。验证管理员和操作员差异、下游缺动作拒绝、实际评分配置读取，独立记录后续缺项。
