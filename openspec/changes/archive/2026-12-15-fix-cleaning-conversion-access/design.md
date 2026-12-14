## Context

基线 9196832c。01:05 实机清洗在第一次读取时被拒，尚无模型调用。任务授权只包含子区段，所选 JSON-LD 还继承了原件的工程范围。

## Goals / Non-Goals

恢复已授权的子区段资料清洗。不变更成员、资料授权、工具集、业务空间、历史任务或公开协议。

## Decisions

- D-01 IP-01 在 packages/adapters/src/engineering-data/cleaning/postgres-data-cleaning-store.ts 中将选定的转换作为清单的父工件，复用 C04 合并访问要求，按登记结果经 C06 授权启动和复验完成。准备清单正文仍以原选定空间和来源为准。保持原事务、审计、幂等键与拒绝语义。
- D-02 IP-02 在 scripts/deployment/entrypoints.test.mjs 现有空白安装用例中，从子区段发起清洗，验证真实 Worker 读过转换并到达模拟不可用的模型端点。沿用现有越权与失败不产出快照断言。
- D-03 IP-01 在 packages/adapters/test/engineering-data/cleaning/postgres-data-cleaning-store.test.ts 的 V2 单份 CSV 场景核对未获正文授权时拒绝，获准后可启动。仅脱敏资格不能创建清洗任务。对转换缺失、歧义及监测等业务错误的用例，先授予测试账号读取资料的权限，仍断言原错误与无副作用。

## Risks / Trade-offs

父工件访问范围不等于业务输入范围。保留冻结来源白名单和当前成员复验。只验证合成样本，不根据模拟端点判定业务完成。
