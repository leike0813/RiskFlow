# Proposal

## Why

项目管理员选定正式处置建议后，还得先提出建议、打开决定队列、再批准同一版本。验收工具包把问题描述成禁止提交者自批，实际需求是管理员无需自批，操作员办关键事项才需送审。

## What Changes

统一四类关键动作的判定。管理员对同一业务决定只确认一次，操作员保留已有送审路径。正式处置建议可在详情直接选监测快照并采纳。保留对新生成结果的人工判断和已有待办。

## Capabilities

### New Capabilities

无。

### Modified Capabilities

- `platform/review-and-audit-runtime` 区分直接办理与操作员送审。
- `domain/response-recommendation` 正式建议允许管理员直接采纳。
- `web/assessment-warning-and-response-ui` 依当前动作呈现采纳或送审。

## Impact

RI-S6、RA-S3、RA-S7。复用审批事务、既有采纳命令、预测和监测选择器，更新验收依据。不新增依赖、数据表或审批点。
