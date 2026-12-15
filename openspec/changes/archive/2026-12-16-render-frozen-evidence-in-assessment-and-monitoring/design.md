## Context

原件、解析和定位引用已在契约中定义。实机快照保留三笔观测，截止点网格无对齐点，实际评分来自冻结成员。

## Goals / Non-Goals

读取既有数据，不重算或放宽条件，不向文件以外的证据填入虚构原件或资料段。

## Decisions

- D-01 operations 的监测与评估读面复用 PersistedEvidenceReferenceSchema，按原顺序解码。复用 EvidenceLink、观测明细的文件定位和当前权限，手工、接口、条款保留对应身份。保留仅接受旧证据的独立写入路径。
- D-02 MonitoringDetailPage、AssessmentStartSection、AssessmentRecordPage 使用同一证据展示与现有本地时间格式。网格可用性与原因使用业务文案，明示缺测含义。

## Risks / Trade-offs

对未知形状保留错误，不吞错或删减证据。用原实机数据复测并检查既有用例。
