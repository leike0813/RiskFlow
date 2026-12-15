## Context

基线 22bc26b2。交付契约已有 correctionOf。实测查询按序列有界返回样本和来源。广白模拟 S05 同时刻原值与修订需要明确关系。

## Decisions

MonitoringDetailPage.tsx 从有权趋势明细中提取唯一匹配手工证据，沿用确认与监测交付，成功刷新本序列。MonitoringImport.tsx 复用交付计划，以实际请求构造确认摘要，回执按逐序列结果，编号可展开，复用本地时间。source-ingestion.test.tsx 核验精确更正输入和失败回执。无需新接口、依赖或迁移。

## Risks / Trade-offs

仅处理手工读数。原交付由服务端按工程、序列、时刻和记录键复验。失败不重投新记录，既有快照不改。
