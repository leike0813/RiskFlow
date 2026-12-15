# 联合清洗核验

| 维度 | 结果 |
| --- | --- |
| 完整性 | 3/3 任务，2/2 需求，3 个场景 |
| 正确性 | PostgreSQL 清洗测试 38/38。原 Chrome 完成整批选择、取消、发起、子集隔离、异序重选、刷新恢复和完成准备 |
| 一致性 | D-01～D-03 沿用原任务与事务。两份主规格已同步，53 份规格严格校验通过 |

## 证据

- IP-01。工程工作区 source-processing.ts:14 限制附加数量。编译后契约检查单份、2 份、50 份合法，51 份和多份解析无效。适配器 context-source/source-processing.ts:230、334、435、506 对所选来源整体授权，复核来源、解析和冻结清单。postgres-data-cleaning-store.ts:2169 读取完整输入，测试 postgres-data-cleaning-store.test.ts:2574 验证子集、不同来源或转换、主体、策略、并发完成与重放。
- IP-02。DocumentWorkspace.tsx:708、2397 稳定排序并列出目标，SourceProcessingActions.tsx:208 按实际处理状态启用确认。合成样本，待甲方复核。广白原批 2026-12-15 22:25～22:26，取消未增任务，6 份资料 89 段。去掉 1 份不恢复，再选并刷新恢复原任务，完成后撤下确认。清洗结果、准备快照、就绪事件各 1，模型 1 次，工具 0 次。见 07 验收批次 evidence/S03-gb-joint-clean.json 和 S03-gb-joint-*.png。
- 基线 6957e66e。全仓 tsc -b 默认堆不足，NODE_OPTIONS=--max-old-space-size=16384 重跑通过。Vite 生产构建通过，HTTPS 入口与构建输出一致。改动文件 ESLint、Prettier、git diff --check 通过。全仓 diff 检查另有两处既有 .scratch 尾部空行，未修改。

## 结论

可归档。未在实机另造越权或跨空间提交，未验证模型逐段阅读或操作员识别。正式验收结论由 07 单独记录。
