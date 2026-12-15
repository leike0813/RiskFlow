# Design

## Context

识别使用一份准备快照。C15 已支持多文档，单份处理适配器遗漏了这一路径。

## Goals / Non-Goals

补齐 RI-S1～S2 正式入口，保留单份协议。不合并历史快照，不改 RA、模型和预算。

## Decisions

- D-01 工程工作区 source-processing 契约沿用主资料。查询及完成可带 additionalSourceVersionRefs，视图与启动可带 additionalDocuments（来源与转换对），至多 49 个附加项。Web 按精确引用排序。API 和部署沿现有 Schema 与端口转发。
- D-02 资料处理适配器按全组授权，拒绝重复来源、不可读来源与不一致的工程修订、业务空间。每份转换须成功并归属于所选版本。使用原冻结事务、错误、审计和幂等。完成复验任务主体、全部授权与输入。PostgresDataCleaningStore 按完整有序来源、转换、输入数和原主体策略查最近结果，已有快照不回退。无迁移。
- D-03 DocumentWorkspace 复用已选元数据和 SourceProcessingActions，以选择重置组件，确认目标展示文件清单、数量。Web API 只增加选择参数。复用原确认、任务链接、刷新、回执，不提供批量解析。

## Risks / Trade-offs

读取和授权以目录选择上限为界。调用方须保持来源顺序以接续同一任务。扩展清洗存储集成测试覆盖子集和转换错误，实机检查回执。
